import { defineStore } from 'pinia'
import { priceCacheDB, type CachedEntry, type CachedFxSeries, isCacheEntryValid, isFxSeriesValid } from '@/utils/indexedDB'
import { populateFxCachesFromStore } from '@/utils/pricing'
import { CACHE_TTL, TIME } from '@/constants'

// Type definitions
type Row = { bucket: string; avg: number; currency?: string }
type CacheEntry = { fromIso: string; toIso: string; rows: Row[] }
type PriceTable = 'price_history_minute' | 'price_history_10min' | 'price_history_hourly' | 'price_history_daily'
type ResolutionKey = 'minute' | '10min' | 'hourly' | 'daily'

// Cache bounding + TTL controls
const PRICE_CACHE_TTL_MS = TIME.TWELVE_HOURS
const FX_CACHE_TTL_MS = TIME.TWELVE_HOURS
const PRICE_CACHE_MAX_ENTRIES = 250
const FX_CACHE_MAX_ENTRIES = 150
const CACHE_PURGE_INTERVAL_MS = TIME.MINUTE

// Row-based memory limits (prevents unbounded memory growth)
const PRICE_CACHE_MAX_TOTAL_ROWS = 50000 // Max rows across all price caches
const PRICE_CACHE_MAX_ROWS_PER_ENTRY = 3000 // Max rows per individual cache entry
const FX_CACHE_MAX_TOTAL_ENTRIES_PER_MAP = 5000 // Max entries per FX map

/**
 * Centralized Price Data Store
 * 
 * Single source of truth for all historical price data across the application.
 * This store eliminates redundant network requests by maintaining persistent
 * caches that survive component unmounts and page navigation.
 * 
 * NOTE: Using non-reactive Maps for performance (no need for deep reactivity on cache data)
 */

const tableToResolution = (table: PriceTable): ResolutionKey => {
  switch (table) {
    case 'price_history_minute': return 'minute'
    case 'price_history_10min': return '10min'
    case 'price_history_hourly': return 'hourly'
    default: return 'daily'
  }
}

const buildTouchKey = (scope: string, key: string) => `${scope}|${key}`

const cacheTouchedAt = new Map<string, number>()
let lastCachePurgeAt = 0

const touchCache = (scope: string, key: string, timestamp?: number): void => {
  cacheTouchedAt.set(buildTouchKey(scope, key), timestamp ?? Date.now())
}

const clearTouch = (scope: string, key: string): void => {
  cacheTouchedAt.delete(buildTouchKey(scope, key))
}

const deleteCacheEntry = <T>(scope: string, map: Map<string, T>, key: string): void => {
  map.delete(key)
  clearTouch(scope, key)
}

/**
 * Count total rows across all price cache entries
 */
const countTotalRows = (): number => {
  let total = 0
  for (const cache of Object.values(priceCacheMapByResolution)) {
    for (const entry of cache.values()) {
      total += entry.rows.length
    }
  }
  return total
}

/**
 * Trim rows in an entry to the most recent N rows
 * Returns true if trimming occurred
 */
const trimEntryRows = (entry: CacheEntry, maxRows: number): boolean => {
  if (entry.rows.length <= maxRows) return false
  
  // Keep the most recent rows (sorted by bucket ascending, so keep the end)
  const trimmed = entry.rows.slice(-maxRows)
  entry.rows = trimmed
  entry.fromIso = trimmed[0]?.bucket || entry.fromIso
  return true
}

/**
 * Purge price cache entries based on TTL, entry count, and row limits
 */
const purgePriceCacheMap = (scope: ResolutionKey, map: Map<string, CacheEntry>, maxEntries: number, ttlMs: number): void => {
  const now = Date.now()

  // Step 1: Remove expired entries
  for (const key of Array.from(map.keys())) {
    const touchedAt = cacheTouchedAt.get(buildTouchKey(scope, key))
    if (!touchedAt || now - touchedAt > ttlMs) {
      map.delete(key)
      clearTouch(scope, key)
    }
  }

  // Step 2: Trim individual entries that exceed per-entry row limit
  for (const [key, entry] of map.entries()) {
    if (trimEntryRows(entry, PRICE_CACHE_MAX_ROWS_PER_ENTRY)) {
      // Update the map with trimmed entry
      map.set(key, entry)
    }
  }

  // Step 3: Evict LRU entries if exceeding entry count
  if (map.size > maxEntries) {
    const ordered = Array.from(map.keys())
      .map(key => ({ key, touchedAt: cacheTouchedAt.get(buildTouchKey(scope, key)) ?? 0 }))
      .sort((a, b) => a.touchedAt - b.touchedAt)

    for (const item of ordered) {
      if (map.size <= maxEntries) break
      map.delete(item.key)
      clearTouch(scope, item.key)
    }
  }
}

/**
 * Purge FX cache entries based on TTL and entry count
 */
const purgeFxCacheMap = (scope: string, map: Map<string, Map<number, number>>, maxEntries: number, ttlMs: number): void => {
  const now = Date.now()

  // Remove expired entries
  for (const key of Array.from(map.keys())) {
    const touchedAt = cacheTouchedAt.get(buildTouchKey(scope, key))
    if (!touchedAt || now - touchedAt > ttlMs) {
      map.delete(key)
      clearTouch(scope, key)
    }
  }

  // Trim oversized FX maps
  for (const [key, fxMap] of map.entries()) {
    if (fxMap.size > FX_CACHE_MAX_TOTAL_ENTRIES_PER_MAP) {
      // Convert to array, sort by timestamp, keep most recent
      const entries = Array.from(fxMap.entries())
        .sort((a, b) => a[0] - b[0])
        .slice(-FX_CACHE_MAX_TOTAL_ENTRIES_PER_MAP)
      map.set(key, new Map(entries))
    }
  }

  // Evict LRU entries if exceeding entry count
  if (map.size > maxEntries) {
    const ordered = Array.from(map.keys())
      .map(key => ({ key, touchedAt: cacheTouchedAt.get(buildTouchKey(scope, key)) ?? 0 }))
      .sort((a, b) => a.touchedAt - b.touchedAt)

    for (const item of ordered) {
      if (map.size <= maxEntries) break
      map.delete(item.key)
      clearTouch(scope, item.key)
    }
  }
}

/**
 * Enforce global row limit across all price caches
 * Evicts LRU entries until under limit
 */
const enforceGlobalRowLimit = (): void => {
  let totalRows = countTotalRows()
  if (totalRows <= PRICE_CACHE_MAX_TOTAL_ROWS) return

  // Build list of all entries across all caches with their metadata
  const allEntries: Array<{
    scope: ResolutionKey
    key: string
    rowCount: number
    touchedAt: number
  }> = []

  for (const [scope, cache] of Object.entries(priceCacheMapByResolution) as Array<[ResolutionKey, Map<string, CacheEntry>]>) {
    for (const [key, entry] of cache.entries()) {
      allEntries.push({
        scope,
        key,
        rowCount: entry.rows.length,
        touchedAt: cacheTouchedAt.get(buildTouchKey(scope, key)) ?? 0
      })
    }
  }

  // Sort by touchedAt (LRU first)
  allEntries.sort((a, b) => a.touchedAt - b.touchedAt)

  // Evict LRU entries until under limit
  for (const item of allEntries) {
    if (totalRows <= PRICE_CACHE_MAX_TOTAL_ROWS) break
    
    const cache = priceCacheMapByResolution[item.scope]
    cache.delete(item.key)
    clearTouch(item.scope, item.key)
    totalRows -= item.rowCount
  }
}

// Module-level Maps (non-reactive, for performance)
// These are accessed through the store but don't need Vue's reactivity system
const minuteData = new Map<string, CacheEntry>()
const tenMinData = new Map<string, CacheEntry>()
const hourlyData = new Map<string, CacheEntry>()
const dailyData = new Map<string, CacheEntry>()
const fxMinuteSeries = new Map<string, Map<number, number>>()
const fxHourlySeries = new Map<string, Map<number, number>>()
const fxDailySeries = new Map<string, Map<number, number>>()
const inflightSingle = new Map<string, Promise<Row[]>>()
const inflightBatch = new Map<string, Promise<Map<string, Row[]>>>()
const inflightBatchLatest = new Map<string, Promise<Map<string, Row>>>() // For loadDailyLatestBatch
const inflightFxMinute = new Map<string, Promise<Map<number, number>>>()
const inflightFxDaily = new Map<string, Promise<Map<number, number>>>()

const priceCacheMapByResolution: Record<ResolutionKey, Map<string, CacheEntry>> = {
  minute: minuteData,
  '10min': tenMinData,
  hourly: hourlyData,
  daily: dailyData
}

// Cache for minute_first_last_since RPC results
type MinuteFirstLast = { first: Row | null; last: Row | null }
const minuteFirstLastCache = new Map<string, { data: Map<string, MinuteFirstLast>; timestamp: number }>()
const inflightMinuteFirstLast = new Map<string, Promise<Map<string, MinuteFirstLast>>>()

const purgeAllCaches = (force = false): void => {
  const now = Date.now()
  if (!force && now - lastCachePurgeAt < CACHE_PURGE_INTERVAL_MS) return

  // Purge price caches with row-aware logic
  purgePriceCacheMap('minute', minuteData, PRICE_CACHE_MAX_ENTRIES, PRICE_CACHE_TTL_MS)
  purgePriceCacheMap('10min', tenMinData, PRICE_CACHE_MAX_ENTRIES, PRICE_CACHE_TTL_MS)
  purgePriceCacheMap('hourly', hourlyData, PRICE_CACHE_MAX_ENTRIES, PRICE_CACHE_TTL_MS)
  purgePriceCacheMap('daily', dailyData, PRICE_CACHE_MAX_ENTRIES, PRICE_CACHE_TTL_MS)
  
  // Purge FX caches with map size limits
  purgeFxCacheMap('fx_minute', fxMinuteSeries, FX_CACHE_MAX_ENTRIES, FX_CACHE_TTL_MS)
  purgeFxCacheMap('fx_hourly', fxHourlySeries, FX_CACHE_MAX_ENTRIES, FX_CACHE_TTL_MS)
  purgeFxCacheMap('fx_daily', fxDailySeries, FX_CACHE_MAX_ENTRIES, FX_CACHE_TTL_MS)
  
  // Enforce global row limit across all price caches
  enforceGlobalRowLimit()

  lastCachePurgeAt = now
}

export const usePriceDataStore = defineStore('priceData', {
  state: () => ({
    // Just a trigger for reactivity - we use module-level Maps for actual storage
    _cacheVersion: 0
  }),

  getters: {
    /**
     * Get cache statistics for debugging
     */
    cacheStats(): {
      minute: number
      tenMin: number
      hourly: number
      daily: number
      fxMinute: number
      fxHourly: number
      fxDaily: number
      totalEntries: number
      totalRows: number
      minuteRows: number
      tenMinRows: number
      hourlyRows: number
      dailyRows: number
    } {
      purgeAllCaches()
      
      // Count rows per cache
      let minuteRows = 0
      let tenMinRows = 0
      let hourlyRows = 0
      let dailyRows = 0
      
      for (const entry of minuteData.values()) minuteRows += entry.rows.length
      for (const entry of tenMinData.values()) tenMinRows += entry.rows.length
      for (const entry of hourlyData.values()) hourlyRows += entry.rows.length
      for (const entry of dailyData.values()) dailyRows += entry.rows.length
      
      return {
        minute: minuteData.size,
        tenMin: tenMinData.size,
        hourly: hourlyData.size,
        daily: dailyData.size,
        fxMinute: fxMinuteSeries.size,
        fxHourly: fxHourlySeries.size,
        fxDaily: fxDailySeries.size,
        totalEntries: minuteData.size + tenMinData.size + hourlyData.size + 
                      dailyData.size + fxMinuteSeries.size + fxHourlySeries.size + fxDailySeries.size,
        totalRows: minuteRows + tenMinRows + hourlyRows + dailyRows,
        minuteRows,
        tenMinRows,
        hourlyRows,
        dailyRows
      }
    },
    
    // Expose Maps as getters for access
    minuteData: () => {
      purgeAllCaches()
      return minuteData
    },
    tenMinData: () => {
      purgeAllCaches()
      return tenMinData
    },
    hourlyData: () => {
      purgeAllCaches()
      return hourlyData
    },
    dailyData: () => {
      purgeAllCaches()
      return dailyData
    }
  },

  actions: {
    /**
     * Manually mark a cache entry as touched (used by pricing helpers)
     */
    touchCacheKey(resolution: ResolutionKey, key: string): void {
      touchCache(resolution, key)
    },

    /**
     * Expose purge for external callers (throttled internally)
     */
    purgeCaches(force = false): void {
      purgeAllCaches(force)
    },

    /**
     * Get cache for a specific resolution
     */
    getCache(table: PriceTable): Map<string, CacheEntry> {
      purgeAllCaches()
      const resolution = tableToResolution(table)
      return priceCacheMapByResolution[resolution]
    },

    /**
     * Check if data is fully cached
     */
    isCached(table: PriceTable, assetType: string, symbol: string, fromIso: string, toIso: string): boolean {
      purgeAllCaches()
      const resolution = tableToResolution(table)
      const cache = this.getCache(table)
      const key = `${assetType}|${symbol}`
      const cached = cache.get(key)
      const isHit = !!(cached && cached.fromIso <= fromIso && cached.toIso >= toIso)
      if (isHit) {
        touchCache(resolution, key)
      }
      return isHit
    },

    /**
     * Get cached data if available
     */
    getCachedData(table: PriceTable, assetType: string, symbol: string, fromIso: string, toIso: string): Row[] | null {
      purgeAllCaches()
      const resolution = tableToResolution(table)
      const cache = this.getCache(table)
      const key = `${assetType}|${symbol}`
      const cached = cache.get(key)
      
      if (cached && cached.fromIso <= fromIso && cached.toIso >= toIso) {
        touchCache(resolution, key)
        return cached.rows.filter(r => r.bucket >= fromIso && r.bucket <= toIso)
      }
      
      return null
    },

    /**
     * Update cache with new data
     */
    updateCache(
      table: PriceTable,
      assetType: string,
      symbol: string,
      fromIso: string,
      toIso: string,
      rows: Row[]
    ): void {
      purgeAllCaches()
      const resolution = tableToResolution(table)
      const cache = this.getCache(table)
      const key = `${assetType}|${symbol}`
      const prev = cache.get(key)
      
      let finalEntry: CacheEntry
      
      if (prev) {
        // Merge with existing cache
        const merged = [
          ...prev.rows.filter(r => r.bucket < fromIso),
          ...rows,
          ...prev.rows.filter(r => r.bucket > toIso)
        ]
        const newFrom = prev.fromIso < fromIso ? prev.fromIso : fromIso
        const newTo = prev.toIso > toIso ? prev.toIso : toIso
        finalEntry = { fromIso: newFrom, toIso: newTo, rows: merged }
        cache.set(key, finalEntry)
      } else {
        // New entry
        finalEntry = { fromIso, toIso, rows }
        cache.set(key, finalEntry)
      }
      
      // Update timestamp for LRU/TTL enforcement
      touchCache(resolution, key)
      
      // Persist to IndexedDB (async, non-blocking)
      this.persistToIndexedDB(resolution, assetType, symbol, finalEntry)

      // Enforce bounds after insert
      purgeAllCaches()
    },

    /**
     * Store in-flight promise for deduplication
     */
    setInflightSingle(key: string, promise: Promise<Row[]>): void {
      inflightSingle.set(key, promise)
    },

    /**
     * Get in-flight promise if exists
     */
    getInflightSingle(key: string): Promise<Row[]> | undefined {
      return inflightSingle.get(key)
    },
    
    /**
     * Get all in-flight single request keys
     */
    inflightSingleKeys(): string[] {
      return Array.from(inflightSingle.keys())
    },

    /**
     * Clear in-flight promise after completion
     */
    clearInflightSingle(key: string): void {
      inflightSingle.delete(key)
    },

    /**
     * Store in-flight batch promise
     */
    setInflightBatch(key: string, promise: Promise<Map<string, Row[]>>): void {
      inflightBatch.set(key, promise)
    },

    /**
     * Get in-flight batch promise if exists
     */
    getInflightBatch(key: string): Promise<Map<string, Row[]>> | undefined {
      return inflightBatch.get(key)
    },

    /**
     * Clear in-flight batch promise
     */
    clearInflightBatch(key: string): void {
      inflightBatch.delete(key)
    },
    
    /**
     * Manage in-flight "latest" batch requests (for loadDailyLatestBatch)
     */
    setInflightBatchLatest(key: string, promise: Promise<Map<string, Row>>): void {
      inflightBatchLatest.set(key, promise)
    },
    
    getInflightBatchLatest(key: string): Promise<Map<string, Row>> | undefined {
      return inflightBatchLatest.get(key)
    },
    
    clearInflightBatchLatest(key: string): void {
      inflightBatchLatest.delete(key)
    },

    /**
     * Manage minute_first_last_since cache and in-flight requests
     */
    getMinuteFirstLastCache(assetType: string, symbols: string[], sinceIso: string): Map<string, MinuteFirstLast> | null {
      const key = `${assetType}|${symbols.sort().join(',')}|${sinceIso}`
      const cached = minuteFirstLastCache.get(key)

      // Cache for 2 minutes (since this is variance calculation data that doesn't change frequently)
      if (cached && Date.now() - cached.timestamp < CACHE_TTL.PRICE_DATA) {
        return cached.data
      }

      // Expired - remove it
      if (cached) {
        minuteFirstLastCache.delete(key)
      }

      return null
    },

    setMinuteFirstLastCache(assetType: string, symbols: string[], sinceIso: string, data: Map<string, MinuteFirstLast>): void {
      const key = `${assetType}|${symbols.sort().join(',')}|${sinceIso}`
      minuteFirstLastCache.set(key, { data, timestamp: Date.now() })
    },

    setInflightMinuteFirstLast(assetType: string, symbols: string[], sinceIso: string, promise: Promise<Map<string, MinuteFirstLast>>): void {
      const key = `${assetType}|${symbols.sort().join(',')}|${sinceIso}`
      inflightMinuteFirstLast.set(key, promise)
    },

    getInflightMinuteFirstLast(assetType: string, symbols: string[], sinceIso: string): Promise<Map<string, MinuteFirstLast>> | undefined {
      const key = `${assetType}|${symbols.sort().join(',')}|${sinceIso}`
      return inflightMinuteFirstLast.get(key)
    },

    clearInflightMinuteFirstLast(assetType: string, symbols: string[], sinceIso: string): void {
      const key = `${assetType}|${symbols.sort().join(',')}|${sinceIso}`
      inflightMinuteFirstLast.delete(key)
    },

    /**
     * Invalidate cache for a specific asset or all assets
     */
    invalidateCache(criteria?: {
      assetType?: string
      symbol?: string
      resolution?: 'minute' | '10min' | 'hourly' | 'daily' | 'all'
    }): void {
      if (!criteria || criteria.resolution === 'all') {
        // Clear everything
        minuteData.clear()
        tenMinData.clear()
        hourlyData.clear()
        dailyData.clear()
        fxMinuteSeries.clear()
        fxHourlySeries.clear()
        fxDailySeries.clear()
        inflightSingle.clear()
        inflightBatch.clear()
        inflightFxMinute.clear()
        inflightFxDaily.clear()
        minuteFirstLastCache.clear()
        inflightMinuteFirstLast.clear()
        cacheTouchedAt.clear()
        return
      }

      // Selective invalidation
      const targetCaches = criteria.resolution
        ? [[criteria.resolution, priceCacheMapByResolution[criteria.resolution]] as const]
        : (Object.entries(priceCacheMapByResolution) as Array<[ResolutionKey, Map<string, CacheEntry>]>)

      for (const [scope, cache] of targetCaches) {
        if (criteria.assetType && criteria.symbol) {
          const key = `${criteria.assetType}|${criteria.symbol}`
          deleteCacheEntry(scope, cache, key)
        } else if (criteria.assetType) {
          // Clear all symbols for this asset type
          for (const key of Array.from(cache.keys())) {
            if (key.startsWith(criteria.assetType + '|')) {
              deleteCacheEntry(scope, cache, key)
            }
          }
        }
      }
    },

    /**
     * Get FX minute series cache key
     */
    getFxMinuteKey(fromCurr: string, toCurr: string, fromIso: string, toIso: string): string {
      return `${fromCurr}/${toCurr}|${fromIso}|${toIso}`
    },

    /**
     * Get FX daily series cache key
     */
    getFxDailyKey(fromCurr: string, toCurr: string, fromIso: string, toIso: string): string {
      return `${fromCurr}/${toCurr}|${fromIso}|${toIso}`
    },

    /**
     * Get cached FX minute series
     */
    getCachedFxMinute(fromCurr: string, toCurr: string, fromIso: string, toIso: string): Map<number, number> | null {
      purgeAllCaches()
      const key = this.getFxMinuteKey(fromCurr, toCurr, fromIso, toIso)
      const cached = fxMinuteSeries.get(key) || null
      if (cached) {
        touchCache('fx_minute', key)
      }
      return cached
    },

    /**
     * Store FX minute series in cache
     */
    cacheFxMinute(fromCurr: string, toCurr: string, fromIso: string, toIso: string, data: Map<number, number>): void {
      const key = this.getFxMinuteKey(fromCurr, toCurr, fromIso, toIso)
      fxMinuteSeries.set(key, data)
      touchCache('fx_minute', key)
      purgeAllCaches()
    },

    /**
     * Get cached FX daily series
     */
    getCachedFxDaily(fromCurr: string, toCurr: string, fromIso: string, toIso: string): Map<number, number> | null {
      purgeAllCaches()
      const key = this.getFxDailyKey(fromCurr, toCurr, fromIso, toIso)
      const cached = fxDailySeries.get(key) || null
      if (cached) {
        touchCache('fx_daily', key)
      }
      return cached
    },

    /**
     * Store FX daily series in cache
     */
    cacheFxDaily(fromCurr: string, toCurr: string, fromIso: string, toIso: string, data: Map<number, number>): void {
      const key = this.getFxDailyKey(fromCurr, toCurr, fromIso, toIso)
      fxDailySeries.set(key, data)
      touchCache('fx_daily', key)
      purgeAllCaches()
    },

    /**
     * Debug: Log cache contents
     */
    logCacheState(): void {
      // Cache state available via this.cacheStats
    },

    /**
     * ==========================================
     * IndexedDB Persistence Methods
     * ==========================================
     */

    /**
     * Hydrate in-memory cache from IndexedDB on app startup
     * This dramatically improves performance by eliminating redundant fetches
     */
    async hydrateFromIndexedDB(): Promise<void> {
      let loadedCount = 0
      let fxLoadedCount = 0

      try {
        // CRITICAL: Run cleanup BEFORE loading to prevent memory bloat
        await priceCacheDB.startupCleanup()

        const keys = await priceCacheDB.getAllKeys()

        if (keys.length === 0) {
          return
        }

        // Load each cached entry
        for (const key of keys) {
          // Check if this is an FX series key
          if (key.startsWith('fx_minute|') || key.startsWith('fx_hourly|') || key.startsWith('fx_daily|')) {
            const fxEntry = await priceCacheDB.getFxSeries(key)
            
            if (!fxEntry) continue
            
            // Skip entries older than 24 hours
            if (!isFxSeriesValid(fxEntry)) {
              await priceCacheDB.delete(key)
              continue
            }
            
            // Convert array back to Map
            const fxMap = new Map<number, number>(fxEntry.data)
            
            // Populate appropriate FX cache
            if (key.startsWith('fx_minute|')) {
              const fxKey = key.substring('fx_minute|'.length) // Remove prefix
              fxMinuteSeries.set(fxKey, fxMap)
              touchCache('fx_minute', fxKey, fxEntry.cachedAt)
              fxLoadedCount++
            } else if (key.startsWith('fx_hourly|')) {
              const fxKey = key.substring('fx_hourly|'.length) // Remove prefix
              fxHourlySeries.set(fxKey, fxMap)
              touchCache('fx_hourly', fxKey, fxEntry.cachedAt)
              fxLoadedCount++
            } else if (key.startsWith('fx_daily|')) {
              const fxKey = key.substring('fx_daily|'.length) // Remove prefix
              fxDailySeries.set(fxKey, fxMap)
              touchCache('fx_daily', fxKey, fxEntry.cachedAt)
              fxLoadedCount++
            }
            continue
          }
          
          // Regular price data entry
          const entry = await priceCacheDB.get(key)
          
          if (!entry) continue

          // Skip entries older than 24 hours
          if (!isCacheEntryValid(entry)) {
            await priceCacheDB.delete(key)
            continue
          }

          // Determine which cache to populate based on key format
          // Key format: "resolution|assetType|symbol"
          const [resolution, ...assetParts] = key.split('|')
          const assetKey = assetParts.join('|') // Rejoin in case symbol contains |

          const cacheEntry: CacheEntry = {
            fromIso: entry.fromIso,
            toIso: entry.toIso,
            rows: entry.rows
          }

          // Populate appropriate cache
          switch (resolution) {
            case 'minute':
              minuteData.set(assetKey, cacheEntry)
              touchCache('minute', assetKey, entry.cachedAt)
              loadedCount++
              break
            case '10min':
              tenMinData.set(assetKey, cacheEntry)
              touchCache('10min', assetKey, entry.cachedAt)
              loadedCount++
              break
            case 'hourly':
              hourlyData.set(assetKey, cacheEntry)
              touchCache('hourly', assetKey, entry.cachedAt)
              loadedCount++
              break
            case 'daily':
              dailyData.set(assetKey, cacheEntry)
              touchCache('daily', assetKey, entry.cachedAt)
              loadedCount++
              break
          }
        }

        purgeAllCaches(true)

        // Populate the module-level caches in pricing.ts with hydrated FX data
        // This bridges the gap between store caches and the FX functions
        populateFxCachesFromStore(
          Array.from(fxMinuteSeries.entries()),
          Array.from(fxHourlySeries.entries()),
          Array.from(fxDailySeries.entries())
        )

        // CRITICAL: Invalidate realtimeStore cache so charts refetch with hydrated data
        // BUT: Don't invalidate if sessionStorage already has valid chart data (page reload scenario)
        // The cached charts were computed with the same price data that's in IndexedDB
        if (loadedCount > 0) {
          const { useRealtimeStore } = await import('@/stores/realtime')
          const realtimeStore = useRealtimeStore()

          // Check if we have cached chart data from sessionStorage hydration
          const hasHydratedCharts = realtimeStore.hasRangeData('1D') || realtimeStore.hasRangeData('1Y')

          if (!hasHydratedCharts) {
            // No cached charts - invalidate so they refetch with fresh price data
            realtimeStore.invalidateCache()
          }
          // Have cached charts from sessionStorage - keep them, they're valid
        }

        // Trigger reactivity
        this._cacheVersion++
      } catch (error) {
        console.error('[PriceDataStore] Hydration failed:', error)
      }
    },

    /**
     * Persist a cache entry to IndexedDB
     */
    async persistToIndexedDB(
      resolution: 'minute' | '10min' | 'hourly' | 'daily',
      assetType: string,
      symbol: string,
      entry: CacheEntry
    ): Promise<void> {
      try {
        const key = `${resolution}|${assetType}|${symbol}`
        
        const cachedEntry: CachedEntry = {
          key,
          fromIso: entry.fromIso,
          toIso: entry.toIso,
          rows: entry.rows,
          cachedAt: Date.now()
        }

        await priceCacheDB.set(cachedEntry)
      } catch (error) {
        // Fail silently - don't break app if IndexedDB fails
        console.error('[PriceDataStore] Persist failed:', error)
      }
    },

    /**
     * Persist an FX minute series to IndexedDB
     */
    async persistFxMinuteToIndexedDB(
      fromCurr: string,
      toCurr: string,
      fromIso: string,
      toIso: string,
      fxMap: Map<number, number>
    ): Promise<void> {
      try {
        const fxKey = `${fromCurr}->${toCurr}|${fromIso}|${toIso}`
        const key = `fx_minute|${fxKey}`
        
        // Convert Map to array for IndexedDB storage
        const data = Array.from(fxMap.entries())
        
        const cachedEntry: CachedFxSeries = {
          key,
          data,
          cachedAt: Date.now()
        }

        await priceCacheDB.setFxSeries(cachedEntry)
      } catch (error) {
        // Fail silently - don't break app if IndexedDB fails
        console.error('[PriceDataStore] Persist FX minute failed:', error)
      }
    },

    /**
     * Persist an FX hourly series to IndexedDB
     */
    async persistFxHourlyToIndexedDB(
      fromCurr: string,
      toCurr: string,
      fromIso: string,
      toIso: string,
      fxMap: Map<number, number>
    ): Promise<void> {
      try {
        const fxKey = `${fromCurr}->${toCurr}|${fromIso}|${toIso}`
        const key = `fx_hourly|${fxKey}`
        
        // Convert Map to array for IndexedDB storage
        const data = Array.from(fxMap.entries())
        
        const cachedEntry: CachedFxSeries = {
          key,
          data,
          cachedAt: Date.now()
        }

        await priceCacheDB.setFxSeries(cachedEntry)
      } catch (error) {
        // Fail silently - don't break app if IndexedDB fails
        console.error('[PriceDataStore] Persist FX hourly failed:', error)
      }
    },

    /**
     * Persist an FX daily series to IndexedDB
     */
    async persistFxDailyToIndexedDB(
      fromCurr: string,
      toCurr: string,
      fromIso: string,
      toIso: string,
      fxMap: Map<number, number>
    ): Promise<void> {
      try {
        const fxKey = `${fromCurr}->${toCurr}|${fromIso}|${toIso}`
        const key = `fx_daily|${fxKey}`
        
        // Convert Map to array for IndexedDB storage
        const data = Array.from(fxMap.entries())
        
        const cachedEntry: CachedFxSeries = {
          key,
          data,
          cachedAt: Date.now()
        }

        await priceCacheDB.setFxSeries(cachedEntry)
      } catch (error) {
        // Fail silently - don't break app if IndexedDB fails
        console.error('[PriceDataStore] Persist FX daily failed:', error)
      }
    },

    /**
     * Clear both in-memory and IndexedDB caches
     */
    async clearAllCaches(): Promise<void> {
      // Clear in-memory
      this.invalidateCache({ resolution: 'all' })
      
      // Clear IndexedDB
      await priceCacheDB.clear()
    },

    /**
     * Get IndexedDB statistics
     */
    async getIndexedDBStats(): Promise<{ totalEntries: number; estimatedSize: number }> {
      return await priceCacheDB.getStats()
    }
  }
})

/**
 * CRITICAL: Clear all module-level caches before page unload
 * This prevents memory leaks when the page is reloaded - without this,
 * old Maps remain in memory because global references prevent garbage collection.
 */
function clearAllModuleCaches(): void {
  minuteData.clear()
  tenMinData.clear()
  hourlyData.clear()
  dailyData.clear()
  fxMinuteSeries.clear()
  fxHourlySeries.clear()
  fxDailySeries.clear()
  cacheTouchedAt.clear()
  inflightSingle.clear()
  inflightBatch.clear()
  inflightBatchLatest.clear()
  inflightFxMinute.clear()
  inflightFxDaily.clear()
  minuteFirstLastCache.clear()
  inflightMinuteFirstLast.clear()
}

if (typeof window !== 'undefined') {
  window.addEventListener('beforeunload', clearAllModuleCaches)
  
  // Also clear on pagehide (for bfcache scenarios)
  window.addEventListener('pagehide', clearAllModuleCaches)
}

// Export for external cleanup calls (e.g., logout)
export { clearAllModuleCaches as clearPriceDataModuleCaches }

