import { supabaseRequest } from '@/supabase/request'
import { normalizeToMinute, normalizeToHour, normalizeToDayUTC } from '@/utils/timeRanges'
import { usePriceDataStore } from '@/stores/priceData'

// ✅ PHASE 2: Using centralized Pinia store instead of module-level Maps
// This ensures cache persists across component lifecycles and eliminates duplicate requests

// Global price repository: cached loaders with two-sided range merging and coalescing for 1m/10m/1h/1d series
// Key = `${assetType}|${symbol}` scoped by resolution
export type Row = { bucket: string; avg: number; currency?: string }
export type CacheEntry = { fromIso: string; toIso: string; rows: Row[]; refreshedAt?: number }

// Helper to get store instance (call at runtime, not module level)
const getStore = () => usePriceDataStore()

const resolutionFromTable = (
  table: 'price_history_minute'|'price_history_10min'|'price_history_hourly'|'price_history_daily'
): 'minute' | '10min' | 'hourly' | 'daily' => {
  if (table.includes('minute') && !table.includes('10min')) return 'minute'
  if (table.includes('10min')) return '10min'
  if (table.includes('hourly')) return 'hourly'
  return 'daily'
}

// ✅ PHASE 2 COMPLETE: All caches now in Pinia store
// Old module-level Maps have been removed

// 🐛 DEBUG: Track request counts to identify duplicates
// const requestCounts = new Map<string, number>()

// In-flight tracking for getLastPriceBefore (to prevent duplicate concurrent queries)
const inflightLastPrice = new Map<string, Promise<{ bucket: string; avg: number; currency?: string } | null>>()

function normKeySingle(table: string, assetType: string, symbol: string, fromIso: string, toIso: string): string {
  return `${table}|${assetType}|${symbol}|${fromIso}|${toIso}`
}

/**
 * Helper to update cache AND persist to IndexedDB
 * This ensures all cache updates are automatically persisted
 */
function setCacheWithPersistence(
  table: 'price_history_minute'|'price_history_10min'|'price_history_hourly'|'price_history_daily',
  cache: Map<string, CacheEntry>,
  key: string,
  assetType: string,
  symbol: string,
  entry: CacheEntry
): void {
  // Update in-memory cache
  cache.set(key, entry)
  
  const store = getStore()
  const resolution = resolutionFromTable(table)
  store.touchCacheKey(resolution, key)
  store.purgeCaches()

  // Persist to IndexedDB (async, non-blocking)
  store.persistToIndexedDB(resolution, assetType, symbol, entry)
}

async function appendOrMerge(
  table: 'price_history_minute'|'price_history_10min'|'price_history_hourly'|'price_history_daily',
  cache: Map<string, CacheEntry>,
  key: string,
  assetType: string,
  symbol: string,
  fromIso: string,
  toIso: string,
  _ascending: boolean
): Promise<Row[]> {
  const prev = cache.get(key)
  // Case 1: right-side append only
  if (prev && prev.fromIso <= fromIso && prev.toIso < toIso) {
    const append = await supabaseRequest<Row[]>(
      client => client
        .from(table)
        .select('bucket, avg, currency')
        .eq('asset_type', assetType)
        .eq('symbol', symbol)
        .gt('bucket', prev.toIso)
        .lte('bucket', toIso)
        .order('bucket', { ascending: true }),
      { context: `pricing.${table}.appendRight`, retries: 1 }
    )
    const rows = [...prev.rows, ...(append || [])]
    setCacheWithPersistence(table, cache, key, assetType, symbol, { fromIso: prev.fromIso, toIso, rows })
    return rows
  }
  // Case 2: left-side prepend only
  if (prev && fromIso < prev.fromIso && toIso <= prev.toIso) {
    const prepend = await supabaseRequest<Row[]>(
      client => client
        .from(table)
        .select('bucket, avg, currency')
        .eq('asset_type', assetType)
        .eq('symbol', symbol)
        .gte('bucket', fromIso)
        .lt('bucket', prev.fromIso)
        .order('bucket', { ascending: true }),
      { context: `pricing.${table}.prependLeft`, retries: 1 }
    )
    const rows = [...(prepend || []), ...prev.rows]
    setCacheWithPersistence(table, cache, key, assetType, symbol, { fromIso, toIso: prev.toIso, rows })
    return rows
  }
  // Case 3: fully covered
  if (prev && prev.fromIso <= fromIso && prev.toIso >= toIso) {
    return prev.rows.filter(r => r.bucket >= fromIso && r.bucket <= toIso)
  }
  // Case 4: need both sides or no cache
  if (prev && fromIso < prev.fromIso && toIso > prev.toIso) {
    // OPTIMIZATION: Fetch only the gaps on both sides instead of entire range
    const [leftRows, rightRows] = await Promise.all([
      supabaseRequest<Row[]>(
        client => client
          .from(table)
          .select('bucket, avg, currency')
          .eq('asset_type', assetType)
          .eq('symbol', symbol)
          .gte('bucket', fromIso)
          .lt('bucket', prev.fromIso)
          .order('bucket', { ascending: true }),
        { context: `pricing.${table}.gapLeft`, retries: 1 }
      ),
      supabaseRequest<Row[]>(
        client => client
          .from(table)
          .select('bucket, avg, currency')
          .eq('asset_type', assetType)
          .eq('symbol', symbol)
          .gt('bucket', prev.toIso)
          .lte('bucket', toIso)
          .order('bucket', { ascending: true }),
        { context: `pricing.${table}.gapRight`, retries: 1 }
      )
    ])
    const merged = [...(leftRows || []), ...prev.rows, ...(rightRows || [])]
    setCacheWithPersistence(table, cache, key, assetType, symbol, { fromIso, toIso, rows: merged })
    return merged.filter(r => r.bucket >= fromIso && r.bucket <= toIso)
  }
  // Case 5: no cache at all — fetch full window
  const rows = await supabaseRequest<Row[]>(
    client => client
      .from(table)
      .select('bucket, avg, currency')
      .eq('asset_type', assetType)
      .eq('symbol', symbol)
      .gte('bucket', fromIso)
      .lte('bucket', toIso)
      .order('bucket', { ascending: true }),
    { context: `pricing.${table}.fullWindow`, retries: 1 }
  ) || []
  const merged = prev
    ? [
        ...prev.rows.filter(r => r.bucket < fromIso),
        ...rows,
        ...prev.rows.filter(r => r.bucket > toIso)
      ]
    : rows
  const newFrom = prev ? (prev.fromIso < fromIso ? prev.fromIso : fromIso) : fromIso
  const newTo = prev ? (prev.toIso > toIso ? prev.toIso : toIso) : toIso
  setCacheWithPersistence(table, cache, key, assetType, symbol, { fromIso: newFrom, toIso: newTo, rows: merged })
  return rows
}

export const priceRepository = {
  async loadMinute(assetType: string, symbol: string, fromIso: string, toIso: string): Promise<Row[]> {
    const store = getStore()
    const key = `${assetType}|${symbol}`
    const cache = store.minuteData
    const resolution = resolutionFromTable('price_history_minute')
    
    // Check if data is fully cached - but only use cache if data is recent enough
    const cached = cache.get(key)
    if (cached && cached.fromIso <= fromIso && cached.toIso >= toIso) {
      // For minute data, check if the cached data is recent (within last 3 minutes)
      // If stale, force a refresh to get updated prices
      const now = new Date()
      const cachedToTime = new Date(cached.toIso).getTime()
      const minutesSinceCached = (now.getTime() - cachedToTime) / (60 * 1000)
      
      // If cached data is more than 3 minutes old, don't use it - force refresh
      if (minutesSinceCached <= 3) {
        const filteredRows = cached.rows.filter(r => r.bucket >= fromIso && r.bucket <= toIso)
        store.touchCacheKey(resolution, key)
        store.purgeCaches()
        return filteredRows
      }
      // Cache is stale - fall through to fetch fresh data
    }
    
    const inflightKey = normKeySingle('price_history_minute', assetType, symbol, fromIso, toIso)
    
    // Check in-flight requests from store
    const inflightPromise = store.getInflightSingle(inflightKey)
    if (inflightPromise) {
      return inflightPromise
    }
    
    // Create promise and set it in-flight IMMEDIATELY to prevent race conditions
    // CRITICAL: We must set the in-flight promise in the store BEFORE any async operations
    const p = (async () => {
      return await appendOrMerge('price_history_minute', cache, key, assetType, symbol, fromIso, toIso, true)
    })()
    
    // Set in-flight SYNCHRONOUSLY before any await
    store.setInflightSingle(inflightKey, p)
    
    // Clean up after completion
    p.finally(() => store.clearInflightSingle(inflightKey))
    
    return p
  },
  async loadMinuteBatch(assetType: string, symbols: string[], fromIso: string, toIso: string): Promise<Map<string, Row[]>> {
    const store = getStore()
    const cache = store.minuteData
    const resolution = resolutionFromTable('price_history_minute')
    const result = new Map<string, Row[]>()
    if (!symbols || symbols.length === 0) return result
    const batchKey = `price_history_minute|${assetType}|[${symbols.slice().sort().join(',')}]|${fromIso}|${toIso}`
    const inflightPromise = store.getInflightBatch(batchKey)
    if (inflightPromise) {
      return inflightPromise
    }
    const missing: string[] = []
    for (const s of symbols) {
      const key = `${assetType}|${s}`
      const entry = cache.get(key)
      if (entry && entry.fromIso <= fromIso && entry.toIso >= toIso) {
        store.touchCacheKey(resolution, key)
        result.set(s, entry.rows.filter(r => r.bucket >= fromIso && r.bucket <= toIso))
      } else {
        missing.push(s)
      }
    }
    if (missing.length === 0) return result
    const p = (async () => {
      const rows = await supabaseRequest<Array<Row & { symbol: string }>>(
        client => client
          .from('price_history_minute')
          .select('symbol, bucket, avg, currency')
          .eq('asset_type', assetType)
          .in('symbol', missing)
          .gte('bucket', fromIso)
          .lte('bucket', toIso)
          .order('symbol, bucket', { ascending: true })
          .limit(10000), // Increase from default 1000 (1hr = 60 rows × ~30 symbols = ~1800 max)
        { context: 'pricing.minuteBatch', retries: 1 }
      ) || []
      const grouped = new Map<string, Row[]>()
      for (const r of rows) {
        const arr = grouped.get(r.symbol) || []
        arr.push({ bucket: r.bucket, avg: r.avg, currency: r.currency })
        grouped.set(r.symbol, arr)
      }
      for (const s of missing) {
        const key = `${assetType}|${s}`
        const arr = grouped.get(s) || []
        const prev = cache.get(key)
        if (!prev) {
          setCacheWithPersistence('price_history_minute', cache, key, assetType, s, { fromIso, toIso, rows: arr.slice() })
        } else {
          setCacheWithPersistence('price_history_minute', cache, key, assetType, s, { 
            fromIso: prev.fromIso <= fromIso ? prev.fromIso : fromIso, 
            toIso, 
            rows: [...prev.rows.filter(r => r.bucket < fromIso), ...arr, ...prev.rows.filter(r => r.bucket > toIso)] 
          })
        }
        result.set(s, arr.slice())
      }
      return result
    })()
    
    store.setInflightBatch(batchKey, p)
    p.finally(() => store.clearInflightBatch(batchKey))
    return p
  },
  async loadTenMinute(assetType: string, symbol: string, fromIso: string, toIso: string): Promise<Row[]> {
    const store = getStore()
    const key = `${assetType}|${symbol}`
    const cache = store.tenMinData
    const resolution = resolutionFromTable('price_history_10min')
    
    // Check if data is fully cached - return immediately without network request
    const cached = cache.get(key)
    if (cached && cached.fromIso <= fromIso && cached.toIso >= toIso) {
      const filteredRows = cached.rows.filter(r => r.bucket >= fromIso && r.bucket <= toIso)
      store.touchCacheKey(resolution, key)
      store.purgeCaches()
      return filteredRows
    }
    
    const inflightKey = normKeySingle('price_history_10min', assetType, symbol, fromIso, toIso)
    
    // Check in-flight requests from store
    const inflightPromise = store.getInflightSingle(inflightKey)
    if (inflightPromise) {
      return inflightPromise
    }
    
    // Create promise and set it in-flight IMMEDIATELY to prevent race conditions
    const p = (async () => {
      return await appendOrMerge('price_history_10min', cache, key, assetType, symbol, fromIso, toIso, true)
    })()
    
    store.setInflightSingle(inflightKey, p)
    p.finally(() => store.clearInflightSingle(inflightKey))
    return p
  },
  async loadTenMinuteBatch(assetType: string, symbols: string[], fromIso: string, toIso: string): Promise<Map<string, Row[]>> {
    const store = getStore()
    const cache = store.tenMinData
    const resolution = resolutionFromTable('price_history_10min')
    const result = new Map<string, Row[]>()
    if (!symbols || symbols.length === 0) return result
    const batchKey = `price_history_10min|${assetType}|[${symbols.slice().sort().join(',')}]|${fromIso}|${toIso}`
    const inflightPromise = store.getInflightBatch(batchKey)
    if (inflightPromise) {
      return inflightPromise
    }
    const missing: string[] = []
    for (const s of symbols) {
      const key = `${assetType}|${s}`
      const entry = cache.get(key)
      if (entry && Date.now() - (entry.refreshedAt || 0) < 5 * 60_000
          && entry.fromIso <= fromIso && entry.toIso >= toIso) {
        store.touchCacheKey(resolution, key)
        result.set(s, entry.rows.filter((r: Row) => r.bucket >= fromIso && r.bucket <= toIso))
      } else {
        missing.push(s)
      }
    }
    
    if (missing.length === 0) return result
    const p = (async () => {
      const rows = await supabaseRequest<Array<Row & { symbol: string }>>(
        client => client
          .from('price_history_10min')
          .select('symbol, bucket, avg, currency', { count: 'exact' })
          .eq('asset_type', assetType)
          .in('symbol', missing)
          .gte('bucket', fromIso)
          .lte('bucket', toIso)
          .order('symbol, bucket', { ascending: true })
          .range(0, 4999), // Request first 5000 rows (0-indexed, so 0-4999 = 5000 rows)
        { context: 'pricing.tenMinuteBatch', retries: 1 }
      ) || []
      const grouped = new Map<string, Row[]>()
      for (const r of rows) {
        const arr = grouped.get(r.symbol) || []
        arr.push({ bucket: r.bucket, avg: r.avg, currency: r.currency })
        grouped.set(r.symbol, arr)
      }
      for (const s of missing) {
        const key = `${assetType}|${s}`
        const arr = grouped.get(s) || []
        const prev = cache.get(key)
        if (!prev) {
          setCacheWithPersistence('price_history_10min', cache, key, assetType, s, { fromIso, toIso, rows: arr.slice(), refreshedAt: Date.now() })
        } else {
          setCacheWithPersistence('price_history_10min', cache, key, assetType, s, { 
            fromIso: prev.fromIso <= fromIso ? prev.fromIso : fromIso, 
            toIso,
            refreshedAt: Date.now(),
            rows: [...prev.rows.filter((r: Row) => r.bucket < fromIso), ...arr, ...prev.rows.filter((r: Row) => r.bucket > toIso)] 
          })
        }
        result.set(s, arr.slice())
      }
      
      return result
    })()
    
    store.setInflightBatch(batchKey, p)
    p.finally(() => store.clearInflightBatch(batchKey))
    return p
  },
  async loadHourly(assetType: string, symbol: string, fromIso: string, toIso: string): Promise<Row[]> {
    const store = getStore()
    const key = `${assetType}|${symbol}`
    const cache = store.hourlyData
    const resolution = resolutionFromTable('price_history_hourly')
    
    // Check if data is fully cached - return immediately without network request
    const cached = cache.get(key)
    if (cached && cached.fromIso <= fromIso && cached.toIso >= toIso) {
      const filteredRows = cached.rows.filter(r => r.bucket >= fromIso && r.bucket <= toIso)
      store.touchCacheKey(resolution, key)
      store.purgeCaches()
      return filteredRows
    }
    
    const inflightKey = normKeySingle('price_history_hourly', assetType, symbol, fromIso, toIso)
    
    // Check in-flight requests from store
    const inflightPromise = store.getInflightSingle(inflightKey)
    if (inflightPromise) {
      return inflightPromise
    }
    
    // Create promise and set it in-flight IMMEDIATELY to prevent race conditions
    const p = (async () => {
      return await appendOrMerge('price_history_hourly', cache, key, assetType, symbol, fromIso, toIso, true)
    })()
    
    store.setInflightSingle(inflightKey, p)
    p.finally(() => store.clearInflightSingle(inflightKey))
    return p
  },
  async loadHourlyBatch(assetType: string, symbols: string[], fromIso: string, toIso: string): Promise<Map<string, Row[]>> {
    const store = getStore()
    const cache = store.hourlyData
    const resolution = resolutionFromTable('price_history_hourly')
    const result = new Map<string, Row[]>()
    if (!symbols || symbols.length === 0) return result
    const batchKey = `price_history_hourly|${assetType}|[${symbols.slice().sort().join(',')}]|${fromIso}|${toIso}`
    const inflightPromise = store.getInflightBatch(batchKey)
    if (inflightPromise) {
      return inflightPromise
    }
    const missing: string[] = []
    for (const s of symbols) {
      const key = `${assetType}|${s}`
      const entry = cache.get(key)
      if (entry && entry.fromIso <= fromIso && entry.toIso >= toIso) {
        store.touchCacheKey(resolution, key)
        result.set(s, entry.rows.filter((r: Row) => r.bucket >= fromIso && r.bucket <= toIso))
      } else {
        missing.push(s)
      }
    }

    if (missing.length === 0) return result
    const p = (async () => {
      const rows = await supabaseRequest<Array<Row & { symbol: string }>>(
        client => client
          .from('price_history_hourly')
          .select('symbol, bucket, avg, currency')
          .eq('asset_type', assetType)
          .in('symbol', missing)
          .gte('bucket', fromIso)
          .lte('bucket', toIso)
          .order('symbol, bucket', { ascending: true })
          .limit(10000), // 1 month = ~720 hours × ~15 symbols = ~10,800 max (use .limit() not .range())
        { context: 'pricing.hourlyBatch', retries: 1 }
      ) || []
      const grouped = new Map<string, Row[]>()
      for (const r of rows) {
        const arr = grouped.get(r.symbol) || []
        arr.push({ bucket: r.bucket, avg: r.avg, currency: r.currency })
        grouped.set(r.symbol, arr)
      }
      for (const s of missing) {
        const arr = grouped.get(s) || []
        result.set(s, arr)
        const key = `${assetType}|${s}`
        setCacheWithPersistence('price_history_hourly', cache, key, assetType, s, { fromIso, toIso, rows: arr })
      }
      return result
    })()
    store.setInflightBatch(batchKey, p)
    p.finally(() => store.clearInflightBatch(batchKey))
    return p
  },
  async loadDaily(assetType: string, symbol: string, fromIso: string, toIso: string): Promise<Row[]> {
    const store = getStore()
    const key = `${assetType}|${symbol}`
    const cache = store.dailyData
    const resolution = resolutionFromTable('price_history_daily')
    
    // Check if data is fully cached - return immediately without network request
    const cached = cache.get(key)
    if (cached && cached.fromIso <= fromIso && cached.toIso >= toIso) {
      const filteredRows = cached.rows.filter(r => r.bucket >= fromIso && r.bucket <= toIso)
      store.touchCacheKey(resolution, key)
      store.purgeCaches()
      return filteredRows
    }
    
    const inflightKey = normKeySingle('price_history_daily', assetType, symbol, fromIso, toIso)
    
    // Check in-flight requests from store
    const inflightPromise = store.getInflightSingle(inflightKey)
    if (inflightPromise) {
      return inflightPromise
    }
    
    // Create promise and set it in-flight IMMEDIATELY to prevent race conditions
    const p = (async () => {
      return await appendOrMerge('price_history_daily', cache, key, assetType, symbol, fromIso, toIso, true)
    })()
    
    store.setInflightSingle(inflightKey, p)
    p.finally(() => store.clearInflightSingle(inflightKey))
    return p
  },
  // Batched daily loader: returns a Map<symbol, Row[]> for all requested symbols
  async loadDailyBatch(assetType: string, symbols: string[], fromIso: string, toIso: string): Promise<Map<string, Row[]>> {
    const store = getStore()
    const cache = store.dailyData
    const resolution = resolutionFromTable('price_history_daily')
    const result = new Map<string, Row[]>()
    if (!symbols || symbols.length === 0) return result
    
    // Check in-flight batch requests
    const batchKey = `price_history_daily|${assetType}|[${symbols.slice().sort().join(',')}]|${fromIso}|${toIso}`
    const inflightPromise = store.getInflightBatch(batchKey)
    if (inflightPromise) {
      return inflightPromise
    }
    
    // Create and register in-flight promise IMMEDIATELY
    const p = (async () => {
      const localResult = new Map<string, Row[]>()
      // First, try to satisfy from cache (fully covered windows)
      const missing: string[] = []
      for (const s of symbols) {
        const key = `${assetType}|${s}`
        const entry = cache.get(key)
        if (entry && entry.fromIso <= fromIso && entry.toIso >= toIso) {
          const rows = entry.rows.filter((r: Row) => r.bucket >= fromIso && r.bucket <= toIso)
          store.touchCacheKey(resolution, key)
          localResult.set(s, rows)
        } else {
          missing.push(s)
        }
      }
      store.purgeCaches()
      if (missing.length === 0) return localResult

      // Fetch missing symbols in one call
      const rows = await supabaseRequest<Array<Row & { symbol: string }>>(
        client => client
          .from('price_history_daily')
          .select('symbol, bucket, avg, currency')
          .eq('asset_type', assetType)
          .in('symbol', missing)
          .gte('bucket', fromIso)
          .lte('bucket', toIso)
          .order('symbol, bucket', { ascending: true } as any)
          .limit(5000), // Increase from default 1000 (1 year = 365 days A- ~15 symbols = ~5500 max)
        { context: 'pricing.dailyBatch', retries: 1 }
      ) || []

      // Group by symbol and update caches append-only for each symbol
      const grouped = new Map<string, Row[]>()
      for (const r of rows) {
        const arr = grouped.get(r.symbol) || []
        arr.push({ bucket: r.bucket, avg: r.avg, currency: r.currency })
        grouped.set(r.symbol, arr)
      }

      for (const s of missing) {
        const key = `${assetType}|${s}`
        const arr = grouped.get(s) || []
        // Merge/append into cache window for this symbol
        const prev = cache.get(key)
        if (!prev) {
          setCacheWithPersistence('price_history_daily', cache, key, assetType, s, { fromIso, toIso, rows: arr.slice() })
        } else {
          const merged = prev.rows
            .filter((r: Row) => r.bucket < fromIso)
            .concat(arr)
            .filter((_r: Row, i: number, a: Row[]) => i === 0 || a[i - 1].bucket !== _r.bucket)
          setCacheWithPersistence('price_history_daily', cache, key, assetType, s, { fromIso: prev.fromIso <= fromIso ? prev.fromIso : fromIso, toIso, rows: merged })
        }
        localResult.set(s, arr.slice())
      }

      return localResult
    })()
    
    store.setInflightBatch(batchKey, p)
    p.finally(() => store.clearInflightBatch(batchKey))
    return p
  },

  // Latest-per-symbol daily buckets via RPC (single call)
  async loadDailyLatestBatch(assetType: string, symbols: string[]): Promise<Map<string, Row>> {
    const store = getStore()
    const cache = store.dailyData
    const result = new Map<string, Row>()
    if (!symbols || symbols.length === 0) return result
    
    // Check in-flight batch requests
    const batchKey = `latest_daily|${assetType}|[${symbols.slice().sort().join(',')}]`
    const inflightPromise = store.getInflightBatchLatest(batchKey)
    if (inflightPromise) {
      return inflightPromise
    }
    
    // Create and register in-flight promise IMMEDIATELY
    const p = (async () => {
      const localResult = new Map<string, Row>()
      try {
        // Use RPC to fetch latest bucket per symbol in a single pass
        const data = await supabaseRequest<Array<{ symbol: string; bucket: string; avg: number; currency: string }>>(
          client => client.rpc('latest_daily_buckets', {
            p_asset_type: assetType,
            p_symbols: symbols
          }),
          { context: 'pricing.latestDailyBuckets', retries: 1 }
        )

        for (const r of (data || [])) {
          localResult.set(r.symbol, { bucket: r.bucket, avg: r.avg, currency: r.currency })
          // Update cache window for symbol with at least the latest bucket
          const key = `${assetType}|${r.symbol}`
          const prev = cache.get(key)
          if (!prev) {
            setCacheWithPersistence('price_history_daily', cache, key, assetType, r.symbol, { fromIso: r.bucket, toIso: r.bucket, rows: [{ bucket: r.bucket, avg: r.avg, currency: r.currency }] })
          } else if (prev && r.bucket > prev.toIso) {
            setCacheWithPersistence('price_history_daily', cache, key, assetType, r.symbol, { fromIso: prev.fromIso, toIso: r.bucket, rows: [...prev.rows, { bucket: r.bucket, avg: r.avg, currency: r.currency }] })
          }
        }
      } catch (error) {
        console.error('[Pricing] Failed to fetch latest daily buckets:', error)
      }
      return localResult
    })()
    
    store.setInflightBatchLatest(batchKey, p)
    p.finally(() => store.clearInflightBatchLatest(batchKey))
    return p
  },
  // Minute first/last since a timestamp via RPC (single call for many symbols)
  async loadMinuteFirstLastBatch(assetType: string, symbols: string[], sinceIso: string): Promise<Map<string, { first: Row | null; last: Row | null }>> {
    const result = new Map<string, { first: Row | null; last: Row | null }>()
    if (!symbols || symbols.length === 0) return result

    const store = getStore()

    // Check cache first (2 minute TTL)
    const cached = store.getMinuteFirstLastCache(assetType, symbols, sinceIso)
    if (cached) {
      return cached
    }

    // Check for in-flight request
    const inflight = store.getInflightMinuteFirstLast(assetType, symbols, sinceIso)
    if (inflight) {
      return inflight
    }

    // Make the request
    const p = (async () => {
      try {
        const data = await supabaseRequest<Array<{ symbol: string; first_bucket: string | null; first_avg: number | null; last_bucket: string | null; last_avg: number | null; currency: string | null }>>(
          client => client.rpc('minute_first_last_since', {
            p_asset_type: assetType,
            p_symbols: symbols,
            p_since: sinceIso
          }),
          { context: 'pricing.minuteFirstLastSince', retries: 1 }
        )

        for (const r of (data || [])) {
          const first = (r.first_bucket && r.first_avg != null) ? { bucket: r.first_bucket, avg: Number(r.first_avg), currency: r.currency || undefined } : null
          const last = (r.last_bucket && r.last_avg != null) ? { bucket: r.last_bucket, avg: Number(r.last_avg), currency: r.currency || undefined } : null
          result.set(r.symbol, { first, last })
        }

        // Cache the result
        store.setMinuteFirstLastCache(assetType, symbols, sinceIso, result)
      } catch (error) {
        console.error('[Pricing] Failed to fetch minute first/last:', error)
      }

      return result
    })()

    // Track in-flight request
    store.setInflightMinuteFirstLast(assetType, symbols, sinceIso, p)
    p.finally(() => store.clearInflightMinuteFirstLast(assetType, symbols, sinceIso))

    return p
  }
}

// Simple in-memory caches for FX series to avoid duplicate fetches across modules
// Key format: FROM->TO|FROM_ISO|TO_ISO
const fxMinuteCache = new Map<string, Map<number, number>>()
const fxHourlyCache = new Map<string, Map<number, number>>()
const fxDailyCache = new Map<string, Map<number, number>>()
const inflightFxMinute = new Map<string, Promise<Map<number, number>>>()
const inflightFxDaily = new Map<string, Promise<Map<number, number>>>()

// FX store entry type with TTL support
type FxStoreEntry = { fromIso: string; toIso: string; map: Map<number, number>; cachedAt: number }

// TTL for FX range stores (12 hours - same as price caches)
const FX_STORE_TTL_MS = 12 * 60 * 60 * 1000 // 12 hours

/**
 * Check if an FX store entry is stale (older than TTL)
 * Returns true if the entry should be discarded and refetched
 */
const isFxStoreStale = (entry: FxStoreEntry): boolean => {
  return Date.now() - entry.cachedAt > FX_STORE_TTL_MS
}

// Range-aware stores to enable two-sided merging for FX series
const fxMinuteStore = new Map<string, FxStoreEntry>()
const fxHourlyStore = new Map<string, FxStoreEntry>()
const fxDailyStore = new Map<string, FxStoreEntry>()
const makeFxKey = (fromCurr: string, toCurr: string, fromIso: string, toIso: string): string => {
  const f = String(fromCurr || 'USD').toUpperCase()
  const t = String(toCurr || 'USD').toUpperCase()
  return `${f}->${t}|${fromIso}|${toIso}`
}

// Shared FX helpers for realtime and portfolio modules

/**
 * Populate FX caches from hydrated store data
 * Called by the store after IndexedDB hydration to bridge the gap between
 * store caches and module-level caches used by the FX functions
 */
export const populateFxCachesFromStore = (
  fxMinuteEntries: Array<[string, Map<number, number>]>,
  fxHourlyEntries: Array<[string, Map<number, number>]>,
  fxDailyEntries: Array<[string, Map<number, number>]>
): void => {
  // Populate simple caches
  for (const [key, value] of fxMinuteEntries) {
    fxMinuteCache.set(key, value)
  }
  for (const [key, value] of fxHourlyEntries) {
    fxHourlyCache.set(key, value)
  }
  for (const [key, value] of fxDailyEntries) {
    fxDailyCache.set(key, value)
  }
  
  // Populate range-aware stores for proper range merging
  // Key format from IndexedDB: "USD->EUR|fromIso|toIso"
  // We need to extract the pair key "USD->EUR" and the time range
  
  // Use current time for cachedAt - data has already been validated as <24 hours old by IndexedDB
  // This gives us a fresh 12-hour TTL window from app startup/hydration
  const now = Date.now()

  for (const [key, value] of fxMinuteEntries) {
    const parts = key.split('|')
    if (parts.length >= 3) {
      const pairKey = parts[0] // "USD->EUR"
      const fromIso = parts[1]
      const toIso = parts[2]

      const existing = fxMinuteStore.get(pairKey)
      if (!existing) {
        fxMinuteStore.set(pairKey, { fromIso, toIso, map: new Map(value), cachedAt: now })
      } else {
        // Merge with existing - extend range and merge maps
        const newFromIso = fromIso < existing.fromIso ? fromIso : existing.fromIso
        const newToIso = toIso > existing.toIso ? toIso : existing.toIso
        // Merge maps
        value.forEach((v, k) => existing.map.set(k, v))
        existing.fromIso = newFromIso
        existing.toIso = newToIso
        existing.cachedAt = now // Refresh timestamp on merge
      }
    }
  }

  for (const [key, value] of fxHourlyEntries) {
    const parts = key.split('|')
    if (parts.length >= 3) {
      const pairKey = parts[0] // "USD->EUR"
      const fromIso = parts[1]
      const toIso = parts[2]

      const existing = fxHourlyStore.get(pairKey)
      if (!existing) {
        fxHourlyStore.set(pairKey, { fromIso, toIso, map: new Map(value), cachedAt: now })
      } else {
        // Merge with existing - extend range and merge maps
        const newFromIso = fromIso < existing.fromIso ? fromIso : existing.fromIso
        const newToIso = toIso > existing.toIso ? toIso : existing.toIso
        // Merge maps
        value.forEach((v, k) => existing.map.set(k, v))
        existing.fromIso = newFromIso
        existing.toIso = newToIso
        existing.cachedAt = now // Refresh timestamp on merge
      }
    }
  }

  for (const [key, value] of fxDailyEntries) {
    const parts = key.split('|')
    if (parts.length >= 3) {
      const pairKey = parts[0] // "USD->EUR"
      const fromIso = parts[1]
      const toIso = parts[2]

      const existing = fxDailyStore.get(pairKey)
      if (!existing) {
        fxDailyStore.set(pairKey, { fromIso, toIso, map: new Map(value), cachedAt: now })
      } else {
        // Merge with existing - extend range and merge maps
        const newFromIso = fromIso < existing.fromIso ? fromIso : existing.fromIso
        const newToIso = toIso > existing.toIso ? toIso : existing.toIso
        // Merge maps
        value.forEach((v, k) => existing.map.set(k, v))
        existing.fromIso = newFromIso
        existing.toIso = newToIso
        existing.cachedAt = now // Refresh timestamp on merge
      }
    }
  }
}

export const getFxMinuteSeries = async (
  fromCurr: string,
  toCurr: string,
  fromIso: string,
  toIso: string
): Promise<Map<number, number>> => {
  // OPTIMIZED: Use centralized normalization to ensure consistent cache keys across all consumers
  const f = String(fromCurr || 'USD').toUpperCase()
  const t = String(toCurr || 'USD').toUpperCase()
  const fromIsoN = normalizeToMinute(new Date(fromIso)).toISOString()
  const toIsoN = normalizeToMinute(new Date(toIso)).toISOString()
  const cacheKey = makeFxKey(f, t, fromIsoN, toIsoN)
  const cached = fxMinuteCache.get(cacheKey)
  if (cached) {
    return new Map(cached)
  }
  if (inflightFxMinute.has(cacheKey)) return inflightFxMinute.get(cacheKey)!
  const p = (async () => {
    const fxMap = new Map<number, number>()
    try {
    if (f === t) return fxMap
    const direct = f === 'USD' ? `USD${t}` : (t === 'USD' ? `${f}USD` : null)
    if (direct) {
      // Range-aware store by pair key "f->t"
      const pairKey = `${f}->${t}`
      let store = fxMinuteStore.get(pairKey)

      // TTL check: if store entry is stale, delete it and fetch fresh
      if (store && (isFxStoreStale(store) || store.map.size === 0)) {
        fxMinuteStore.delete(pairKey)
        store = undefined
      }

      // Helper to fetch and merge a window
      const fetchWindow = async (lo: string, hi: string, _inclusiveLower: boolean) => {
        const arr = await supabaseRequest<Array<{ bucket: string; avg: number }>>(
          client => client
            .from('price_history_minute')
            .select('bucket, avg')
            .eq('asset_type', 'forex')
            .eq('symbol', direct!)
            .gte('bucket', lo)
            .lte('bucket', hi)
            .order('bucket', { ascending: true }),
          { context: 'pricing.fxMinuteWindow', retries: 1 }
        ) || []
        return arr
      }

      if (!store) {
        const arr = await fetchWindow(fromIsoN, toIsoN, true)
        const map = new Map<number, number>()
        for (const r of arr) map.set(new Date(r.bucket).getTime(), Number(r.avg))
        fxMinuteStore.set(pairKey, { fromIso: fromIsoN, toIso: toIsoN, map, cachedAt: Date.now() })

        // Cache and persist before returning
        fxMinuteCache.set(cacheKey, new Map(map))
        const storeInstance = getStore()
        storeInstance.persistFxMinuteToIndexedDB(f, t, fromIsoN, toIsoN, map)

        return map
      }
      // Merge left side if needed
      if (fromIsoN < store.fromIso) {
        const arrLeft = await fetchWindow(fromIsoN, store.fromIso, true)
        for (const r of arrLeft) store.map.set(new Date(r.bucket).getTime(), Number(r.avg))
        store.fromIso = fromIsoN
      }
      // Merge right side if needed
      if (toIsoN > store.toIso) {
        const arrRight = await fetchWindow(store.toIso, toIsoN, false)
        for (const r of arrRight) store.map.set(new Date(r.bucket).getTime(), Number(r.avg))
        store.toIso = toIsoN
      }
      // Return slice
      const out = new Map<number, number>()
      const loMs = new Date(fromIsoN).getTime()
      const hiMs = new Date(toIsoN).getTime()
      store.map.forEach((v, k) => { if (k >= loMs && k <= hiMs) out.set(k, v) })

      // Cache and persist the slice before returning
      fxMinuteCache.set(cacheKey, new Map(out))
      const storeInstance = getStore()
      storeInstance.persistFxMinuteToIndexedDB(f, t, fromIsoN, toIsoN, out)

      return out
    }

    // Cross via USD
    const [usdToRows, usdFromRows] = await Promise.all([
      supabaseRequest<Array<{ bucket: string; avg: number }>>(
        client => client
          .from('price_history_minute')
          .select('bucket, avg')
          .eq('asset_type', 'forex')
          .eq('symbol', `USD${t}`)
          .gte('bucket', fromIsoN)
          .lte('bucket', toIsoN)
          .order('bucket', { ascending: false })
          .limit(10000),
        { context: 'pricing.fxMinuteCrossTo', retries: 1 }
      ),
      supabaseRequest<Array<{ bucket: string; avg: number }>>(
        client => client
          .from('price_history_minute')
          .select('bucket, avg')
          .eq('asset_type', 'forex')
          .eq('symbol', `USD${f}`)
          .gte('bucket', fromIsoN)
          .lte('bucket', toIsoN)
          .order('bucket', { ascending: false })
          .limit(10000),
        { context: 'pricing.fxMinuteCrossFrom', retries: 1 }
      )
    ])
    const usdTo = new Map((usdToRows || []).map(r => [new Date(r.bucket).getTime(), Number(r.avg)]))
    const usdFrom = new Map((usdFromRows || []).map(r => [new Date(r.bucket).getTime(), Number(r.avg)]))
    const setDates = new Set<number>([...usdTo.keys(), ...usdFrom.keys()])
    for (const d of setDates) {
      const a = usdTo.get(d)
      const b = usdFrom.get(d)
      if (typeof a === 'number' && typeof b === 'number' && b !== 0) fxMap.set(d, a / b)
    }
    } catch (err) {
      console.error(`[getFxMinuteSeries] Error fetching ${f}->${t} from ${fromIsoN} to ${toIsoN}:`, err)
    }
    
    // DEBUG: Log FX data availability
    console.log(`[getFxMinuteSeries] ${f}->${t}: fetched ${fxMap.size} data points from ${fromIsoN} to ${toIsoN}`)
    if (fxMap.size === 0) {
      console.warn(`[getFxMinuteSeries] ⚠️ NO FX DATA FOUND for ${f}->${t} in the requested time range!`)
    } else {
      const timestamps = Array.from(fxMap.keys()).sort((a, b) => a - b)
      console.log(`[getFxMinuteSeries] FX range: ${new Date(timestamps[0]).toISOString()} to ${new Date(timestamps[timestamps.length - 1]).toISOString()}`)
    }
    
    // Store in cache even if empty to prevent thundering herd
    fxMinuteCache.set(cacheKey, new Map(fxMap))

    // Persist to IndexedDB (async, non-blocking)
    const store = getStore()
    store.persistFxMinuteToIndexedDB(f, t, fromIsoN, toIsoN, fxMap)

    return fxMap
  })().finally(() => inflightFxMinute.delete(cacheKey))
  inflightFxMinute.set(cacheKey, p)
  return p
}

// In-flight tracking for hourly FX requests
const inflightFxHourly = new Map<string, Promise<Map<number, number>>>()

/**
 * Get hourly FX rate series for a currency pair (with range-aware caching)
 */
export const getFxHourlySeries = async (
  fromCurr: string,
  toCurr: string,
  fromIso: string,
  toIso: string
): Promise<Map<number, number>> => {
  const f = String(fromCurr || 'USD').toUpperCase()
  const t = String(toCurr || 'USD').toUpperCase()
  if (f === t) return new Map()
  
  const fromIsoN = normalizeToHour(new Date(fromIso)).toISOString()
  const toIsoN = normalizeToHour(new Date(toIso)).toISOString()
  const cacheKey = makeFxKey(f, t, fromIsoN, toIsoN)
  
  // Check in-flight requests
  if (inflightFxHourly.has(cacheKey)) return inflightFxHourly.get(cacheKey)!
  
  const p = (async () => {
    const fxMap = new Map<number, number>()
    try {
      const direct = f === 'USD' ? `USD${t}` : (t === 'USD' ? `${f}USD` : null)
      if (direct) {
        // Range-aware store by pair key "f->t"
        const pairKey = `${f}->${t}`
        let store = fxHourlyStore.get(pairKey)

        // TTL check: if store entry is stale, delete it and fetch fresh
        if (store && (isFxStoreStale(store) || store.map.size === 0)) {
          fxHourlyStore.delete(pairKey)
          store = undefined
        }

        // Helper to fetch a window
        const fetchWindow = async (lo: string, hi: string) => {
          return await supabaseRequest<Array<{ bucket: string; avg: number }>>(
            client => client
              .from('price_history_hourly')
              .select('bucket, avg')
              .eq('asset_type', 'forex')
              .eq('symbol', direct!)
              .gte('bucket', lo)
              .lte('bucket', hi)
              .order('bucket', { ascending: true }),
            { context: 'pricing.fxHourlyWindow', retries: 1 }
          ) || []
        }

        if (!store) {
          // No cached data - fetch full range
          const arr = await fetchWindow(fromIsoN, toIsoN)
          const map = new Map<number, number>()
          for (const r of arr) map.set(new Date(r.bucket).getTime(), Number(r.avg))
          fxHourlyStore.set(pairKey, { fromIso: fromIsoN, toIso: toIsoN, map, cachedAt: Date.now() })

          // Cache and persist
          fxHourlyCache.set(cacheKey, new Map(map))
          const storeInstance = getStore()
          storeInstance.persistFxHourlyToIndexedDB(f, t, fromIsoN, toIsoN, map)

          return map
        }

        // Merge left side if needed
        if (fromIsoN < store.fromIso) {
          const arrLeft = await fetchWindow(fromIsoN, store.fromIso)
          for (const r of arrLeft) store.map.set(new Date(r.bucket).getTime(), Number(r.avg))
          store.fromIso = fromIsoN
        }

        // Merge right side if needed
        if (toIsoN > store.toIso) {
          const arrRight = await fetchWindow(store.toIso, toIsoN)
          for (const r of arrRight) store.map.set(new Date(r.bucket).getTime(), Number(r.avg))
          store.toIso = toIsoN
        }

        // Return slice
        const out = new Map<number, number>()
        const loMs = new Date(fromIsoN).getTime()
        const hiMs = new Date(toIsoN).getTime()
        store.map.forEach((v, k) => { if (k >= loMs && k <= hiMs) out.set(k, v) })

        // Cache and persist the slice
        fxHourlyCache.set(cacheKey, new Map(out))
        const storeInstance = getStore()
        storeInstance.persistFxHourlyToIndexedDB(f, t, fromIsoN, toIsoN, out)

        return out
      }

      // Cross rate: fetch both USD pairs (no range-aware caching for cross rates - they're rare)
      const [usdToRows, usdFromRows] = await Promise.all([
        supabaseRequest<Array<{ bucket: string; avg: number }>>(
          client => client
            .from('price_history_hourly')
            .select('bucket, avg')
            .eq('asset_type', 'forex')
            .eq('symbol', `USD${t}`)
            .gte('bucket', fromIsoN)
            .lte('bucket', toIsoN)
            .order('bucket', { ascending: true }),
          { context: 'pricing.fxHourlyCrossTo', retries: 1 }
        ),
        supabaseRequest<Array<{ bucket: string; avg: number }>>(
          client => client
            .from('price_history_hourly')
            .select('bucket, avg')
            .eq('asset_type', 'forex')
            .eq('symbol', `USD${f}`)
            .gte('bucket', fromIsoN)
            .lte('bucket', toIsoN)
            .order('bucket', { ascending: true }),
          { context: 'pricing.fxHourlyCrossFrom', retries: 1 }
        )
      ])

      const usdTo = new Map((usdToRows || []).map((r: any) => [new Date(r.bucket).getTime(), Number(r.avg)]))
      const usdFrom = new Map((usdFromRows || []).map((r: any) => [new Date(r.bucket).getTime(), Number(r.avg)]))
      const setDates = new Set<number>([...usdTo.keys(), ...usdFrom.keys()])
      
      for (const d of setDates) {
        const a = usdTo.get(d)
        const b = usdFrom.get(d)
        if (typeof a === 'number' && typeof b === 'number' && b !== 0) {
          fxMap.set(d, a / b)
        }
      }
      
      // Cache and persist
      fxHourlyCache.set(cacheKey, new Map(fxMap))
      const storeInstance = getStore()
      storeInstance.persistFxHourlyToIndexedDB(f, t, fromIsoN, toIsoN, fxMap)
    } catch {}
    
    return fxMap
  })().finally(() => inflightFxHourly.delete(cacheKey))
  
  inflightFxHourly.set(cacheKey, p)
  return p
}

export const getFxDailySeries = async (
  fromCurr: string,
  toCurr: string,
  fromIso: string,
  toIso: string
): Promise<Map<number, number>> => {
  // OPTIMIZED: Use centralized normalization for consistent cache keys
  const f = String(fromCurr || 'USD').toUpperCase()
  const t = String(toCurr || 'USD').toUpperCase()
  const fromIsoN = normalizeToDayUTC(new Date(fromIso)).toISOString()
  const toIsoN = normalizeToDayUTC(new Date(toIso)).toISOString()
  const cacheKey = makeFxKey(f, t, fromIsoN, toIsoN)

  const cached = fxDailyCache.get(cacheKey)
  if (cached && cached.size > 0) {
    return new Map(cached)
  }
  if (inflightFxDaily.has(cacheKey)) {
    return inflightFxDaily.get(cacheKey)!
  }

  const p = (async () => {
    const fxMap = new Map<number, number>()
    try {
    if (f === t) return fxMap
    const direct = f === 'USD' ? `USD${t}` : (t === 'USD' ? `${f}USD` : null)
    if (direct) {
      const pairKey = `${f}->${t}`
      let store = fxDailyStore.get(pairKey)

      // TTL check: if store entry is stale, delete it and fetch fresh
      if (store && (isFxStoreStale(store) || store.map.size === 0)) {
        fxDailyStore.delete(pairKey)
        store = undefined
      }

      const fetchWindow = async (lo: string, hi: string) => {
        const result = await supabaseRequest<Array<{ bucket: string; avg: number }>>(
          client => client
            .from('price_history_daily')
            .select('bucket, avg')
            .eq('asset_type', 'forex')
            .eq('symbol', direct!)
            .gte('bucket', lo)
            .lte('bucket', hi)
            .order('bucket', { ascending: true }),
          { context: 'pricing.fxDailyWindow', retries: 1 }
        ) || []
        return result
      }
      if (!store || store.map.size === 0) {
        // No store OR store has empty data - fetch fresh
        const arr = await fetchWindow(fromIsoN, toIsoN)
        const map = new Map<number, number>()
        for (const r of arr) map.set(new Date(r.bucket).getTime(), Number(r.avg))

        // Only cache and persist if we got data - don't cache empty results
        if (map.size > 0) {
          fxDailyStore.set(pairKey, { fromIso: fromIsoN, toIso: toIsoN, map, cachedAt: Date.now() })
          fxDailyCache.set(cacheKey, new Map(map))
          const storeInstance = getStore()
          storeInstance.persistFxDailyToIndexedDB(f, t, fromIsoN, toIsoN, map)
        }

        return map
      }
      if (fromIsoN < store.fromIso) {
        const arrLeft = await fetchWindow(fromIsoN, store.fromIso)
        for (const r of arrLeft) store.map.set(new Date(r.bucket).getTime(), Number(r.avg))
        store.fromIso = fromIsoN
      }
      if (toIsoN > store.toIso) {
        const arrRight = await fetchWindow(store.toIso, toIsoN)
        for (const r of arrRight) store.map.set(new Date(r.bucket).getTime(), Number(r.avg))
        store.toIso = toIsoN
      }
      const out = new Map<number, number>()
      const loMs = new Date(fromIsoN).getTime()
      const hiMs = new Date(toIsoN).getTime()
      store.map.forEach((v, k) => { if (k >= loMs && k <= hiMs) out.set(k, v) })

      // Cache and persist the slice before returning
      fxDailyCache.set(cacheKey, new Map(out))
      const storeInstance = getStore()
      storeInstance.persistFxDailyToIndexedDB(f, t, fromIsoN, toIsoN, out)

      return out
    }

    const [usdToRows, usdFromRows, usdToPre, usdFromPre] = await Promise.all([
      supabaseRequest<Array<{ bucket: string; avg: number }>>(
        client => client
          .from('price_history_daily')
          .select('bucket, avg')
          .eq('asset_type', 'forex')
          .eq('symbol', `USD${t}`)
          .gte('bucket', fromIsoN)
          .lte('bucket', toIsoN)
          .order('bucket', { ascending: true }),
        { context: 'pricing.fxDailyCrossTo', retries: 1 }
      ),
      supabaseRequest<Array<{ bucket: string; avg: number }>>(
        client => client
          .from('price_history_daily')
          .select('bucket, avg')
          .eq('asset_type', 'forex')
          .eq('symbol', `USD${f}`)
          .gte('bucket', fromIsoN)
          .lte('bucket', toIsoN)
          .order('bucket', { ascending: true }),
        { context: 'pricing.fxDailyCrossFrom', retries: 1 }
      ),
      supabaseRequest<Array<{ bucket: string; avg: number }>>(
        client => client
          .from('price_history_daily')
          .select('bucket, avg')
          .eq('asset_type', 'forex')
          .eq('symbol', `USD${t}`)
          .lt('bucket', fromIsoN)
          .order('bucket', { ascending: false })
          .limit(1),
        { context: 'pricing.fxDailyCrossToPre', retries: 1 }
      ),
      supabaseRequest<Array<{ bucket: string; avg: number }>>(
        client => client
          .from('price_history_daily')
          .select('bucket, avg')
          .eq('asset_type', 'forex')
          .eq('symbol', `USD${f}`)
          .lt('bucket', fromIsoN)
          .order('bucket', { ascending: false })
          .limit(1),
        { context: 'pricing.fxDailyCrossFromPre', retries: 1 }
      )
    ])
    const usdTo = new Map((usdToRows || []).map(r => [new Date(r.bucket).getTime(), Number(r.avg)]))
    const usdFrom = new Map((usdFromRows || []).map(r => [new Date(r.bucket).getTime(), Number(r.avg)]))
    const preTo = (usdToPre || [])[0]
    const preFrom = (usdFromPre || [])[0]
    if (preTo) usdTo.set(new Date(preTo.bucket).getTime(), Number(preTo.avg))
    if (preFrom) usdFrom.set(new Date(preFrom.bucket).getTime(), Number(preFrom.avg))
    const setDates = new Set<number>([...usdTo.keys(), ...usdFrom.keys()])
    for (const d of setDates) {
      const a = usdTo.get(d)
      const b = usdFrom.get(d)
      if (typeof a === 'number' && typeof b === 'number' && b !== 0) fxMap.set(d, a / b)
    }
    } catch {}
    fxDailyCache.set(cacheKey, new Map(fxMap))
    
    // Persist to IndexedDB (async, non-blocking)
    const store = getStore()
    store.persistFxDailyToIndexedDB(f, t, fromIsoN, toIsoN, fxMap)
    
    return fxMap
  })().finally(() => inflightFxDaily.delete(cacheKey))
  inflightFxDaily.set(cacheKey, p)
  return p
}

/**
 * Get the last available price BEFORE a given timestamp (for forward-fill)
 * Uses cache if available, otherwise queries Supabase
 */
export const getLastPriceBefore = async (
  table: 'price_history_minute' | 'price_history_10min' | 'price_history_hourly' | 'price_history_daily',
  assetType: string,
  symbol: string,
  beforeIso: string
): Promise<{ bucket: string; avg: number; currency?: string } | null> => {
  const store = getStore()
  const key = `${assetType}|${symbol}`
  
  // Check cache first from store
  const cache = store.getCache(table)
  const cached = cache.get(key)
  
  if (cached) {
    // Find the last row before the timestamp in cached data
    const beforeRows = cached.rows.filter((r: Row) => r.bucket < beforeIso)
    if (beforeRows.length > 0) {
      const lastRow = beforeRows[beforeRows.length - 1]
      return lastRow
    }
  }
  
  // Check if query is already in-flight (prevents duplicate concurrent queries)
  const inflightKey = `${table}|${key}|${beforeIso}`
  const inflightPromise = inflightLastPrice.get(inflightKey)
  if (inflightPromise) {
    return inflightPromise
  }
  
  // CRITICAL FIX: Check if a range load is in-flight that will include this data
  // This prevents duplicate queries when loadTenMinute/loadDaily is already fetching
  const rangeInflightPrefix = `${table}|${key}|`
  const rangeInFlight = Array.from(store.inflightSingleKeys()).find((k: string) => k.startsWith(rangeInflightPrefix))
  
  if (rangeInFlight) {
    const rangePromise = store.getInflightSingle(rangeInFlight)
    if (rangePromise) {
      // Wait for range load to complete, then retry cache
      await rangePromise
      
      // Retry cache lookup after range data is loaded
      const retryCache = store.getCache(table).get(key)
      if (retryCache) {
        const retryRows = retryCache.rows.filter((r: Row) => r.bucket < beforeIso)
        if (retryRows.length > 0) {
          const lastRow = retryRows[retryRows.length - 1]
          return lastRow
        }
      }
    }
  }
  
  // Cache miss or no data before timestamp - query Supabase
  const promise = (async () => {
    const data = await supabaseRequest<Array<{ bucket: string; avg: number; currency?: string }>>(
      client => client
        .from(table)
        .select('bucket, avg, currency')
        .eq('asset_type', assetType)
        .eq('symbol', symbol)
        .lt('bucket', beforeIso)
        .order('bucket', { ascending: false })
        .limit(1),
      { context: `pricing.${table}.lastPriceBefore`, retries: 1 }
    )

    if (data && data.length > 0) {
      return data[0] as { bucket: string; avg: number; currency?: string }
    }
    
    return null
  })().finally(() => inflightLastPrice.delete(inflightKey))
  
  inflightLastPrice.set(inflightKey, promise)
  return promise
}

/**
 * CRITICAL: Clear all module-level caches before page unload
 * This prevents memory leaks when the page is reloaded - without this,
 * old Maps remain in memory because global references prevent garbage collection.
 */
function clearAllPricingCaches(): void {
  inflightLastPrice.clear()
  fxMinuteCache.clear()
  fxHourlyCache.clear()
  fxDailyCache.clear()
  inflightFxMinute.clear()
  inflightFxDaily.clear()
  fxMinuteStore.clear()
  fxHourlyStore.clear()
  fxDailyStore.clear()
  inflightFxHourly.clear()
}

if (typeof window !== 'undefined') {
  window.addEventListener('beforeunload', clearAllPricingCaches)
  window.addEventListener('pagehide', clearAllPricingCaches)
}

// Export for external cleanup calls
export { clearAllPricingCaches }

