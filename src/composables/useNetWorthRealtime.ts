import { ref, computed } from 'vue'
import { supabase } from '@/supabase/client'
import { getFxMinuteSeries as sharedGetFxMinuteSeries, getFxHourlySeries, getFxDailySeries as sharedGetFxDailySeries, priceRepository, getLastPriceBefore } from '@/utils/pricing'
import { useAccounts } from '@/composables/useAccounts'
import { getNormalizedRange, normalizeToMinute, normalizeTo10Minute, normalizeToHour, normalizeToDayUTC, type RealtimeRange, type Resolution } from '@/utils/timeRanges'
import { useRealtimeStore, type RealtimeRangeKey } from '@/stores/realtime'
import { useMetadataStore } from '@/stores/metadata'
import { TIME, COMMODITY_UNITS, CACHE_TTL } from '@/constants'
import { TRANSACTION_REALTIME_FIELDS } from '@/utils/transactionQueries'
import { encryption, type EncryptableField } from '@/utils/encryption'

interface SeriesPoint {
  t: string // ISO timestamp for bucket start
  v: number | null // net worth in primary currency (null to omit pre-history buckets)
}

// UTC-aware time helpers (no local timezone shifts)
const startOfUTCDay = (d: Date): Date => new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()))
const addMinutes = (d: Date, m: number) => new Date(d.getTime() + m * TIME.MINUTE)
const addHours = (d: Date, h: number) => new Date(d.getTime() + h * TIME.HOUR)
const addDays = (d: Date, delta: number) => new Date(d.getTime() + delta * TIME.DAY)

// Monthly overview series cache (prevents expensive recomputation)
const monthlyOverviewCache = new Map<string, { points: SeriesPoint[], fetchedAt: number }>()

/**
 * OPTIMIZED: Now uses normalized time ranges to ensure consistent cache keys
 * All components calling this for the same range will get identical timestamps
 */
function rangeWindow(range: RealtimeRange): { from: Date; to: Date; step: Resolution } {
  const normalized = getNormalizedRange(range)

  return {
    from: normalized.from,
    to: normalized.to,
    step: normalized.resolution
  }
}

function buildBuckets(from: Date, to: Date, step: Resolution): string[] {
  const buckets: string[] = []
  if (step === '1m') {
    // Align to the next 1-minute boundary at or after `from`
    const stepMs = TIME.MINUTE
    const startMs = from.getTime()
    let curMs = Math.ceil(startMs / stepMs) * stepMs
    const toMs = to.getTime()
    // Only include buckets up to current minute (rounded down from current time)
    // This ensures new minute datapoint appears at :15 refresh, not before
    const endMs = Math.floor(toMs / stepMs) * stepMs
    while (curMs <= endMs) {
      buckets.push(new Date(curMs).toISOString())
      curMs += stepMs
    }
  } else if (step === '10m') {
    // Align to the next 10-minute boundary at or after `from`
    const stepMs = TIME.TEN_MINUTES
    const startMs = from.getTime()
    let curMs = Math.ceil(startMs / stepMs) * stepMs
    while (curMs <= to.getTime()) {
      buckets.push(new Date(curMs).toISOString())
      curMs += stepMs
    }
  } else if (step === '1h') {
    const stepMs = TIME.HOUR
    const startMs = from.getTime()
    let curMs = Math.ceil(startMs / stepMs) * stepMs
    while (curMs <= to.getTime()) {
      buckets.push(new Date(curMs).toISOString())
      curMs += stepMs
    }
  } else if (step === '4h') {
    const stepMs = TIME.FOUR_HOURS
    const startMs = from.getTime()
    let curMs = Math.ceil(startMs / stepMs) * stepMs
    while (curMs <= to.getTime()) {
      buckets.push(new Date(curMs).toISOString())
      curMs += stepMs
    }
  } else if (step === '1d') {
    let cur = startOfUTCDay(from)
    while (cur <= to) {
      buckets.push(cur.toISOString())
      cur = addDays(cur, 1)
    }
  } else {
    // 1w - weekly buckets starting on the first day in range
    let cur = startOfUTCDay(from)
    while (cur <= to) {
      buckets.push(cur.toISOString())
      cur = addDays(cur, 7)
    }
  }
  return buckets
}

// Pre-window buffer helper: widen only minute-based fetch windows to ensure a prior
// price/FX exists for the oldest bucket. Other resolutions keep existing offsets.
function fromIsoWithBuffer(fromNormalized: Date, step: Resolution): string {
  if (step === '1m') return addMinutes(fromNormalized, -5).toISOString() // 1H view
  if (step === '10m') return addMinutes(fromNormalized, -30).toISOString() // 24H view
  if (step === '1h') return addHours(fromNormalized, -1).toISOString()
  if (step === '4h') return addHours(fromNormalized, -4).toISOString()
  if (step === '1d') return addDays(fromNormalized, -1).toISOString()
  if (step === '1w') return addDays(fromNormalized, -7).toISOString()
  return fromNormalized.toISOString()
}

/**
 * PHASE 5: Shared data structure for raw asset price data
 * Used by both net worth and investment series calculations
 */
export interface RawAssetData {
  perAssetSeries: Array<{ key: string; points: Array<{ t: number; p: number }> }>
  assetMetaByKey: Map<string, { assetType: 'stock'|'crypto'|'commodity'|'forex'; symbol: string }>
}

/**
 * Fetch transactions with pagination support
 * Used for building investment series that need transaction history
 */
async function fetchTransactionsPaginated(
  fromIso: string,
  toIso: string,
  chunkSize: number = 1000
): Promise<Array<{ id?: string; created_at: string; transaction_type: 'inflow'|'outflow'|'transfer'|'investment'; from_account_id: string | null; to_account_id: string | null; asset_quantity: number | null }>> {
  const allRows: Array<{ id?: string; created_at: string; transaction_type: 'inflow'|'outflow'|'transfer'|'investment'; from_account_id: string | null; to_account_id: string | null; asset_quantity: number | null }> = []
  let offset = 0
  let hasMore = true

  while (hasMore) {
    const { data, error } = await supabase
      .from('transactions')
      .select(TRANSACTION_REALTIME_FIELDS)
      .gte('created_at', fromIso)
      .lte('created_at', toIso)
      .order('created_at', { ascending: true })
      .range(offset, offset + chunkSize - 1) as any

    if (error) {
      console.error('[useNetWorthRealtime] Failed to fetch transactions:', error)
      break
    }

    const rows = (data || []) as Array<{ id?: string; created_at: string; transaction_type: 'inflow'|'outflow'|'transfer'|'investment'; from_account_id: string | null; to_account_id: string | null; asset_quantity: number | null }>

    if (rows.length === 0) {
      hasMore = false
    } else {
      allRows.push(...rows)
      // If we got fewer rows than requested, we've reached the end
      hasMore = rows.length === chunkSize
      offset += chunkSize
    }
  }

  // Decrypt results
  if (allRows.length > 0) {
    try {
      const { useAuthStore } = await import('@/stores/auth')
      const userId = useAuthStore().user?.id
      if (userId) {
        const fieldsToDecrypt: EncryptableField[] = ['asset_quantity']
        const decrypted = await encryption.decryptBatch(
          allRows as unknown as Record<string, unknown>[],
          fieldsToDecrypt,
          userId
        ) as unknown as typeof allRows
        return decrypted
      }
    } catch (e) {
      console.error('[Encryption] Failed to decrypt realtime transactions, falling back to plaintext:', e)
    }
  }

  return allRows
}

/**
 * Binary search to find the nearest FX timestamp in a sorted array
 * @param sortedTimes - Sorted array of timestamps (ascending)
 * @param targetTime - Target timestamp to find nearest match for
 * @param tolerance - Optional tolerance in milliseconds. If provided, only returns matches within tolerance
 * @param ignoreToleranceForStep - Optional step that should ignore tolerance (e.g., '1m' for 1H view)
 * @returns Nearest timestamp or null if not found (or outside tolerance)
 */
function findNearestFxTime(
  sortedTimes: number[],
  targetTime: number,
  tolerance?: number,
  ignoreToleranceForStep?: string
): number | null {
  if (sortedTimes.length === 0) return null
  
  // Binary search for the closest timestamp
  let left = 0
  let right = sortedTimes.length - 1
  let closest = sortedTimes[0]
  let closestDiff = Math.abs(sortedTimes[0] - targetTime)
  
  while (left <= right) {
    const mid = Math.floor((left + right) / 2)
    const midTime = sortedTimes[mid]
    const diff = Math.abs(midTime - targetTime)
    
    if (diff < closestDiff) {
      closestDiff = diff
      closest = midTime
    }
    
    if (midTime < targetTime) {
      left = mid + 1
    } else {
      right = mid - 1
    }
  }
  
  // Check tolerance if provided (unless ignored for specific step)
  if (tolerance !== undefined && ignoreToleranceForStep === undefined) {
    if (closestDiff > tolerance) return null
  }
  
  return closest
}

export const useNetWorthRealtime = () => {
  const accountsComposable = useAccounts()
  const { accounts, accountTypes, userPrimaryCurrency } = accountsComposable
  const realtimeStore = useRealtimeStore()
  const metadataStore = useMetadataStore()

  const loading = ref(false)
  const error = ref<string | null>(null)
  const investmentBaselineRef = ref<number | null>(null) // Canonical first investment AUM for baseline alignment

  const ensureFirstTxDate = async (): Promise<Date | null> => {
    // Use centralized cache instead of local ref
    return await metadataStore.getFirstTxDate()
  }

  // Ensure account types are loaded (critical for filtering investment accounts)
  const ensureAccountTypes = async () => {
    if (accountTypes.value.length === 0) {
      // Account types not loaded yet, use accounts store to fetch
      // This will populate accountTypes.value via the store
      const { useAccountsStore } = await import('@/stores/accounts')
      const accountsStore = useAccountsStore()
      await accountsStore.fetchAccountTypes()
      
      // CRITICAL: Wait for accountTypes.value to actually be populated
      // The store fetch updates the reactive ref, but we need to ensure it's available
      // Increased from 10*50ms to 30*100ms (3 seconds max) to handle initial load delays
      let attempts = 0
      while (accountTypes.value.length === 0 && attempts < 30) {
        await new Promise(resolve => setTimeout(resolve, 100))
        attempts++
      }
      
      if (accountTypes.value.length === 0) {
        console.warn('[useNetWorthRealtime] Failed to load account types after waiting')
      }
    }
  }

  // Identify investment accounts
  const investmentAccounts = computed(() => {
    // Treat only market-priced assets as investment for real-time (priced via price_history)
    const categories = new Set(['stocks','crypto','commodities','forex'])
    const result = accounts.value.filter(a => {
      const t = accountTypes.value.find(tt => tt.id === a.account_type_id)
      const cat = t?.category || a.account_type?.category
      return !!cat && categories.has(cat)
    })

    return result
  })

  const nonInvestmentBaseline = computed(() => {
    const invSet = new Set(['stocks','crypto','commodities','forex'])
    return accounts.value.reduce((sum, a) => {
      const t = accountTypes.value.find(tt => tt.id === a.account_type_id)
      const cat = t?.category || a.account_type?.category
      if (!cat || !invSet.has(cat)) return sum + (Number(a.current_balance_fiat || 0))
      return sum
    }, 0)
  })

  const primary = computed(() => userPrimaryCurrency.value || 'USD')

  // Map an investment account to a canonical asset key used in price tables
  const toAssetKeyForAccount = (a: any): { assetType: 'stock'|'crypto'|'commodity'|'forex'; symbol: string } | null => {
    const t = accountTypes.value.find(tt => tt.id === a.account_type_id)
    const cat = t?.category || a.account_type?.category
    if (!cat) return null
    if (cat === 'stocks' && a.asset_symbol) return { assetType: 'stock', symbol: a.asset_symbol }
    if (cat === 'crypto' && a.asset_symbol) return { assetType: 'crypto', symbol: a.asset_symbol }
    if (cat === 'commodities' && a.currency_code) return { assetType: 'commodity', symbol: a.currency_code }
    if (cat === 'forex' && a.currency_code) return { assetType: 'forex', symbol: `${String(a.currency_code).toUpperCase()}USD` }
    return null
  }

  const getFxMinuteSeries = async (fromCurr: string, toCurr: string, fromIso: string, toIso: string) =>
    sharedGetFxMinuteSeries(fromCurr, toCurr, fromIso, toIso)

  const getFxDailySeries = async (fromCurr: string, toCurr: string, fromIso: string, toIso: string) =>
    sharedGetFxDailySeries(fromCurr, toCurr, fromIso, toIso)

  // Build non-investment baseline per bucket from transaction deltas within the range
  const buildNonInvestmentBaselinePerBucket = async (
    buckets: string[],
    step: '1m' | '10m' | '1h' | '4h' | '1d' | '1w',
    fromIso: string,
    toIso: string
  ): Promise<{ baselines: number[]; baselineAtStart: number; baselineNow: number }> => {
    // Current non-investment baseline (now)
    const baselineNow = Number(nonInvestmentBaseline.value || 0)

    // Collect non-investment and investment account ids for quick lookup
    const invSet = new Set(['stocks','crypto','commodities','forex'])
    const nonInvAccountIds = new Set<string>()
    const invAccountIds = new Set<string>()
    for (const a of accounts.value) {
      const t = accountTypes.value.find(tt => tt.id === a.account_type_id)
      const cat = t?.category || a.account_type?.category
      if (!cat || !invSet.has(cat)) nonInvAccountIds.add(a.id)
      else invAccountIds.add(a.id)
    }

    type TxRow = {
      id?: string
      transaction_type: 'inflow'|'outflow'|'transfer'|'investment'
      from_account_id: string | null
      to_account_id: string | null
      amount?: number | null
      currency_code: string | null
      fiat_amount?: number | null
      created_at: string
      asset_quantity?: number | null
    }

    // CHECKPOINT OPTIMIZATION: Try to use checkpoint for wide ranges (6M+)
    let checkpointBaseline: number | null = null
    let fetchFromDate = fromIso
    
    // Parse date range to determine if we should use checkpoints
    const fromDate = new Date(fromIso)
    const toDate = new Date(toIso)
    
    // Only use checkpoints for ranges that benefit from them (6M, 1Y, All-time)
    const wideRanges = new Set(['6M', '1Y', 'All-time'])
    const rangeFromWindow = (() => {
      // Determine which range we're in based on time span
      const spanMs = toDate.getTime() - fromDate.getTime()
      const days = spanMs / (24 * 60 * 60 * 1000)
      if (days >= 150) return '6M' // 6+ months
      return null
    })()
    
    if (rangeFromWindow && wideRanges.has(rangeFromWindow)) {
      try {
        const { useAuthStore } = await import('@/stores/auth')
        const { getCheckpointBefore } = await import('@/utils/checkpoints')
        const userId = useAuthStore().user?.id
        
        if (userId) {
          const checkpoint = await getCheckpointBefore(userId, fromDate)
          if (checkpoint) {
            // Use checkpoint as baseline starting point
            checkpointBaseline = checkpoint.cash_balance
            // Only fetch transactions since checkpoint
            fetchFromDate = new Date(checkpoint.checkpoint_date).toISOString()
            console.log(`[Checkpoints] Using checkpoint from ${checkpoint.checkpoint_date} (${checkpoint.transaction_count} txs)`)
          }
        }
      } catch (e) {
        console.warn('[Checkpoints] Failed to load checkpoint, using full transaction history:', e)
      }
    }

    // Fetch transactions in the time window ordered by event time (created_at)
    // Include encrypted fields for decryption
    const { data: txsRaw } = await supabase
      .from('transactions')
      .select('id, transaction_type, from_account_id, to_account_id, currency_code, created_at, amount_encrypted, fiat_amount_encrypted, asset_quantity_encrypted')
      .gte('created_at', fetchFromDate) // Optimized: fetch from checkpoint if available
      .lte('created_at', toIso)
      .order('created_at', { ascending: true })

    // Decrypt results
    let txsDecrypted = (txsRaw || []) as TxRow[]
    if (txsDecrypted.length > 0) {
      try {
        const { useAuthStore } = await import('@/stores/auth')
        const userId = useAuthStore().user?.id
        if (userId) {
          const fieldsToDecrypt: EncryptableField[] = ['amount', 'fiat_amount', 'asset_quantity']
          txsDecrypted = await encryption.decryptBatch(
            txsDecrypted as unknown as Record<string, unknown>[],
            fieldsToDecrypt,
            userId
          ) as unknown as TxRow[]
        }
      } catch (e) {
        console.error('[Encryption] Failed to decrypt baseline transactions, falling back to plaintext:', e)
      }
    }

    const primaryCurr = String(primary.value || 'USD').toUpperCase()

    // Convert to signed deltas affecting non-investment baseline
    const deltas: Array<{ t: number; d: number }> = []
    for (const r of txsDecrypted) {
      const fromId = r.from_account_id || undefined
      const toId = r.to_account_id || undefined
      const fromNonInv = !!(fromId && nonInvAccountIds.has(fromId))
      const toNonInv = !!(toId && nonInvAccountIds.has(toId))
      const fromInv = !!(fromId && invAccountIds.has(fromId))
      const toInv = !!(toId && invAccountIds.has(toId))

      // Determine amount in primary currency
      const amtFiat = (typeof r.fiat_amount === 'number' && r.fiat_amount > 0)
        ? Number(r.fiat_amount)
        : ((r.currency_code && r.currency_code.toUpperCase() === primaryCurr && typeof r.amount === 'number') ? Number(r.amount) : 0)
      
      if (!(amtFiat > 0)) continue

      let delta = 0
      switch (r.transaction_type) {
        case 'inflow':
          if (fromNonInv) delta += amtFiat
          break
        case 'outflow':
          if (fromNonInv) delta -= amtFiat
          break
        case 'transfer':
          if (fromNonInv && toInv) delta -= amtFiat
          else if (fromInv && toNonInv) delta += amtFiat
          // nonInv -> nonInv nets to 0
          break
        case 'investment':
          if (fromNonInv && toInv) delta -= amtFiat
          else if (fromInv && toNonInv) delta += amtFiat
          else if (fromNonInv && !toId) {
            // Heuristic: buy if positive quantity, sell if negative
            if (typeof r.asset_quantity === 'number') {
              if (r.asset_quantity > 0) delta -= amtFiat
              else if (r.asset_quantity < 0) delta += amtFiat
            }
          }
          break
      }
      if (delta !== 0) {
        const t = new Date(r.created_at).getTime()
        deltas.push({ t, d: delta })
      }
    }

    deltas.sort((a, b) => a.t - b.t)

    // Compute baseline at start of window
    let baselineAtStart: number
    if (checkpointBaseline !== null) {
      // CHECKPOINT PATH: Start from checkpoint baseline, add deltas up to window start
      const deltasBeforeWindow = deltas.filter(d => d.t < fromDate.getTime())
      const deltaSum = deltasBeforeWindow.reduce((s, x) => s + x.d, 0)
      baselineAtStart = checkpointBaseline + deltaSum
      console.log(`[Checkpoints] Baseline at start: ${baselineAtStart} (checkpoint: ${checkpointBaseline}, delta: ${deltaSum})`)
    } else {
      // ORIGINAL PATH: baselineNow minus all deltas within the window
      const totalDelta = deltas.reduce((s, x) => s + x.d, 0)
      baselineAtStart = baselineNow - totalDelta
    }

    // no debug logging in production

    // Accumulate baseline per bucket end
    const baselines: number[] = []
    let i = 0
    let acc = 0
    for (const b of buckets) {
      const nextBt = (() => {
        const date = new Date(b)
        if (step === '1m') return addMinutes(date, 1).getTime()
        if (step === '10m') return addMinutes(date, 10).getTime()
        if (step === '1h') return addHours(date, 1).getTime()
        if (step === '4h') return addHours(date, 4).getTime()
        if (step === '1d') return addDays(date, 1).getTime()
        return addDays(date, 7).getTime()
      })()
      // Apply deltas strictly before the bucket end
      while (i < deltas.length && deltas[i].t < nextBt) {
        acc += deltas[i].d
        i++
      }
      baselines.push(baselineAtStart + acc)
    }

    return { baselines, baselineAtStart, baselineNow }
  }

  const last1DExactDeltaRef = ref<number | null>(null)

  /**
   * Calculate the exact delta for the last data point vs first data point
   * Used for change indicators
   */
  const calculateDelta = (points: SeriesPoint[]): number | null => {
    if (!points || points.length < 2) return null
    const firstPoint = points[0]
    const lastPoint = points[points.length - 1]
    if (firstPoint.v == null || lastPoint.v == null) return null
    return lastPoint.v - firstPoint.v
  }

  /**
   * PHASE 5: Shared data fetching layer
   * Fetches all raw asset price data ONCE for a given range
   * Both net worth and investment series calculations consume this shared data
   */
  const _fetchRawAssetData = async (
    range: RealtimeRange,
    fromIso: string,
    toIso: string,
    stepAdj: Resolution,
    invAccountsAll: unknown[],
    transactions: unknown[]
  ): Promise<RawAssetData> => {
    const primaryCurr = String(userPrimaryCurrency.value || 'USD').toUpperCase()
    
    //Build asset metadata and events (same logic as before)
    type AssetKeyStr = string
   
    const keyForAccount = (a: any): AssetKeyStr | null => {
      const k = toAssetKeyForAccount(a)
      return k ? `${k.assetType}|${k.symbol}` : null
    }
   
    const eventsByAsset = new Map<AssetKeyStr, Array<{ t: number; d: number }>>()
    const deltaSinceFromByAccount = new Map<string, number>()
    
    // Calculate time range parameters
    const { from: _from, to, step: _step } = rangeWindow(range)
    const fromAdj = new Date(fromIso)
    const fromIsoSeries = fromIsoWithBuffer(fromAdj, stepAdj)

    // Parse transaction events (similar to _buildSeriesInternal logic)
    const isInvCat = (c: string | null) => !!c && ['stocks','crypto','commodities','forex'].includes(c)
    const catById = (id?: string | null): string | null => {
      if (!id) return null
      const a = accounts.value.find(x => x.id === id)
      if (!a) return null
      const t = accountTypes.value.find(tt => tt.id === a.account_type_id)
      return t?.category || a.account_type?.category || null
    }
    
    for (const tRow of transactions) {
      const qty = Number((tRow as any).asset_quantity || 0)
      if (!qty) continue
      const when = new Date((tRow as any).created_at).getTime()
      const fromCat = catById((tRow as any).from_account_id)
      const toCat = catById((tRow as any).to_account_id)

      const isInflow = (tRow as any).transaction_type === 'inflow'
      const isOutflow = (tRow as any).transaction_type === 'outflow'

      if (isInvCat(fromCat) && (tRow as any).from_account_id) {
        const acc = invAccountsAll.find(a => (a as any).id === (tRow as any).from_account_id)
        if (acc) {
          const k = keyForAccount(acc)
          if (k) {
            let delta = -qty
            if (isInflow) delta = +qty
            
            if (!eventsByAsset.has(k)) eventsByAsset.set(k, [])
            eventsByAsset.get(k)!.push({ t: when, d: delta })
            deltaSinceFromByAccount.set((acc as any).id, (deltaSinceFromByAccount.get((acc as any).id) || 0) + delta)
          }
        }
      }
      if (isInvCat(toCat) && (tRow as any).to_account_id) {
        const acc = invAccountsAll.find(a => (a as any).id === (tRow as any).to_account_id)
        if (acc) {
          const k = keyForAccount(acc)
          if (k) {
            let delta = +qty
            if (isOutflow) delta = -qty
            
            if (!eventsByAsset.has(k)) eventsByAsset.set(k, [])
            eventsByAsset.get(k)!.push({ t: when, d: delta })
            deltaSinceFromByAccount.set((acc as any).id, (deltaSinceFromByAccount.get((acc as any).id) || 0) + delta)
          }
        }
      }
    }

    // Starting units at range start
    const startUnitsByAsset = new Map<AssetKeyStr, number>()
    for (const a of invAccountsAll) {
      const k = keyForAccount(a)
      if (!k) continue
      const createdAtMs = (a as any).created_at ? new Date((a as any).created_at).getTime() : -Infinity
      const fromMs = new Date(fromIso).getTime()
      const nowUnits = Number((a as any).current_balance || 0)
      const deltaInWindow = deltaSinceFromByAccount.get((a as any).id) || 0

      if (createdAtMs >= fromMs) {
        const unitsAtCreation = nowUnits - deltaInWindow
        if (!eventsByAsset.has(k)) eventsByAsset.set(k, [])
        eventsByAsset.get(k)!.push({ t: createdAtMs, d: unitsAtCreation })
        if (!startUnitsByAsset.has(k)) startUnitsByAsset.set(k, 0)
      } else {
        const unitsAtStart = nowUnits - deltaInWindow
        startUnitsByAsset.set(k, (startUnitsByAsset.get(k) || 0) + unitsAtStart)
      }
    }

    // Asset metadata universe
    const assetMetaByKey = new Map<AssetKeyStr, { assetType: 'stock'|'crypto'|'commodity'|'forex'; symbol: string }>()
    for (const a of invAccountsAll) {
      const k = toAssetKeyForAccount(a)
      if (k) assetMetaByKey.set(`${k.assetType}|${k.symbol}`, k)
    }
    for (const k of eventsByAsset.keys()) {
      if (!assetMetaByKey.has(k)) {
        const [type, symbol] = k.split('|')
        assetMetaByKey.set(k, { assetType: type as "crypto" | "forex" | "stock" | "commodity", symbol })
      }
    }

    const perAssetSeries: Array<{ key: string; points: Array<{ t: number; p: number }> }> = []
    const keys = Array.from(assetMetaByKey.entries())


    // PHASE 5: Fetch price data based on resolution
    if (stepAdj === '1m' || stepAdj === '10m') {
      await _fetchMinuteTenMinData(keys, stepAdj, fromIsoSeries, toIso, fromAdj, to, primaryCurr, perAssetSeries)
    } else if (stepAdj === '1h' || stepAdj === '4h') {
      await _fetchHourlyData(keys, stepAdj, fromIsoSeries, toIso, fromAdj, to, primaryCurr, perAssetSeries)
    } else {
      await _fetchDailyData(keys, stepAdj, fromIsoSeries, toIso, fromAdj, to, primaryCurr, perAssetSeries)
    }

    return { perAssetSeries, assetMetaByKey }
  }
  
  /**
   * Fetch minute/10-minute price data (PHASE 5 batch optimized)
   */
  const _fetchMinuteTenMinData = async (
    keys: Array<[string, any]>,
    stepAdj: Resolution,
    fromIsoSeries: string,
    toIso: string,
    fromAdj: Date,
    to: Date,
    primaryCurr: string,
    perAssetSeries: Array<{ key: string; points: Array<{ t: number; p: number }> }>
  ) => {
    // Group assets by type for batch fetching
    const assetsByType = new Map<string, Array<{ key: string; meta: { assetType: string; symbol: string } }>>()
    const forexAssets: Array<{ key: string; meta: { assetType: string; symbol: string } }> = []
    
    for (const [k, meta] of keys) {
      if (meta.assetType === 'forex') {
        forexAssets.push({ key: k, meta })
      } else {
        if (!assetsByType.has(meta.assetType)) assetsByType.set(meta.assetType, [])
        assetsByType.get(meta.assetType)!.push({ key: k, meta })
      }
    }
    
    // Batch fetch "last price before window"
    const guaranteedPriorPrices = new Map<string, { t: number; p: number }>()
    for (const [assetType, assets] of assetsByType.entries()) {
      try {
        const symbols = assets.map(a => a.meta.symbol)
        const table = stepAdj === '1m' ? 'price_history_minute' : 'price_history_10min'
        
        const { data } = await supabase
          .from(table)
          .select('symbol, bucket, avg, currency')
          .eq('asset_type', assetType)
          .in('symbol', symbols)
          .lt('bucket', fromIsoSeries)
          .order('bucket', { ascending: false })
          .limit(100)
        
        if (data && data.length > 0) {
          const bySymbol = new Map<string, any>()
          for (const row of data) {
            if (!bySymbol.has(row.symbol)) bySymbol.set(row.symbol, row)
          }
          
          for (const asset of assets) {
            const r = bySymbol.get(asset.meta.symbol)
            if (r) {
              const base = Number(r.avg || 0)
              if (base > 0) {
                const curr = (r.currency || 'USD').toUpperCase()
                let pricePrimary = base
                if (curr !== primaryCurr) {
                  const fxPts = await getFxDailySeries(curr, primaryCurr, r.bucket, r.bucket)
                  const fxVal = Array.from(fxPts.values())[0]
                  if (typeof fxVal === 'number' && fxVal > 0) pricePrimary = base * fxVal
                  else continue
                }
                if (asset.meta.assetType === 'commodity') pricePrimary = pricePrimary / COMMODITY_UNITS.GRAMS_PER_TROY_OUNCE
                guaranteedPriorPrices.set(asset.key, { t: new Date(r.bucket).getTime(), p: pricePrimary })
              }
            }
          }
        }
      } catch {}
    }
    
    // Handle forex assets
    for (const { key: k, meta } of forexAssets) {
      try {
        const fromCurr = String((meta.symbol || '').toUpperCase()).endsWith('USD')
          ? String(meta.symbol).toUpperCase().replace('USD', '')
          : String(meta.symbol || '').slice(0, 3).toUpperCase()
        const pts: Array<{ t: number; p: number }> = []
        if (fromCurr === primaryCurr) {
          const times = buildBuckets(fromAdj, to, stepAdj).map(b => new Date(b).getTime())
          for (const t of times) pts.push({ t, p: 1 })
        } else {
          const fxMinMap = await getFxMinuteSeries(fromCurr, primaryCurr, fromIsoSeries, toIso)
          const fxHourlyMap = await getFxHourlySeries(fromCurr, primaryCurr, fromIsoSeries, toIso)
          const fxDayMap = await getFxDailySeries(fromCurr, primaryCurr, fromIsoSeries, toIso)
          const fxMinTimes = Array.from(fxMinMap.keys()).sort((a, b) => a - b)
          const fxHourlyTimes = Array.from(fxHourlyMap.keys()).sort((a, b) => a - b)
          const fxDayTimes = Array.from(fxDayMap.keys()).sort((a, b) => a - b)

          const tolMin = stepAdj === '1m' ? TIME.FOUR_MINUTES : TIME.SIX_MINUTES
          const tolHourly = TIME.TWO_HOURS
          const tolDay = TIME.FORTY_EIGHT_HOURS

          let liveFxRate: number | null = null
          if (fxMinTimes.length === 0 && fxHourlyTimes.length === 0 && fxDayTimes.length === 0) {
            try {
              const { CurrencyService } = await import('@/services/currencyService')
              const currencyService = CurrencyService.getInstance()
              liveFxRate = await currencyService.convertCurrency(1, fromCurr, primaryCurr)
            } catch {}
          }

          const bucketTimes = buildBuckets(fromAdj, to, stepAdj).map(b => new Date(b).getTime())
          for (const bucketTime of bucketTimes) {
            let rate = 0

            if (fxMinTimes.length > 0) {
              const nearest = findNearestFxTime(fxMinTimes, bucketTime, tolMin)
              if (nearest !== null) {
                const v = fxMinMap.get(nearest)
                if (typeof v === 'number' && v > 0) rate = v
              }
            }
            if (!(rate > 0) && fxHourlyTimes.length > 0) {
              const nearest = findNearestFxTime(
                fxHourlyTimes,
                bucketTime,
                stepAdj === '1m' ? undefined : tolHourly,
                stepAdj === '1m' ? '1m' : undefined
              )
              if (nearest !== null) {
                const v = fxHourlyMap.get(nearest)
                if (typeof v === 'number' && v > 0) rate = v
              }
            }
            if (!(rate > 0) && fxDayTimes.length > 0) {
              const nearest = findNearestFxTime(
                fxDayTimes,
                bucketTime,
                stepAdj === '1m' ? undefined : tolDay,
                stepAdj === '1m' ? '1m' : undefined
              )
              if (nearest !== null) {
                const v = fxDayMap.get(nearest)
                if (typeof v === 'number' && v > 0) rate = v
              }
            }

            if (!(rate > 0)) {
              if (fxMinTimes.length > 0) {
                const nearestAny = findNearestFxTime(fxMinTimes, bucketTime)
                if (nearestAny !== null) {
                  const v = fxMinMap.get(nearestAny)
                  if (typeof v === 'number' && v > 0) rate = v
                }
              } else if (fxHourlyTimes.length > 0) {
                const nearestAny = findNearestFxTime(fxHourlyTimes, bucketTime)
                if (nearestAny !== null) {
                  const v = fxHourlyMap.get(nearestAny)
                  if (typeof v === 'number' && v > 0) rate = v
                }
              } else if (fxDayTimes.length > 0) {
                const nearestAny = findNearestFxTime(fxDayTimes, bucketTime)
                if (nearestAny !== null) {
                  const v = fxDayMap.get(nearestAny)
                  if (typeof v === 'number' && v > 0) rate = v
                }
              } else if (liveFxRate && liveFxRate > 0) {
                rate = liveFxRate
              }
            }

            if (rate > 0) {
              pts.push({ t: bucketTime, p: rate })
            }
          }
        }
        perAssetSeries.push({ key: k, points: pts })
      } catch {}
    }
    
    // Batch load for each asset type
    for (const [assetType, assets] of assetsByType.entries()) {
      try {
        const symbols = assets.map(a => a.meta.symbol)
        const batchResults = stepAdj === '1m'
          ? await priceRepository.loadMinuteBatch(assetType, symbols, fromIsoSeries, toIso)
          : await priceRepository.loadTenMinuteBatch(assetType, symbols, fromIsoSeries, toIso)

        for (const { key: k, meta } of assets) {
          try {
            let rows = batchResults.get(meta.symbol) || []
            // NOTE: Fallback removed - minute data doesn't exist for full 24h window due to rollup retention
            const curr = (rows.find(x => x.currency)?.currency || 'USD').toUpperCase()
            const pts: Array<{ t: number; p: number }> = []
            const priorPrice = guaranteedPriorPrices.get(k)
            if (priorPrice) pts.push(priorPrice)
            
            const useFx = curr !== primaryCurr
            const fxMinPts = useFx ? await getFxMinuteSeries(curr, primaryCurr, fromIsoSeries, toIso) : null
            const fxHourlyPts = useFx ? await getFxHourlySeries(curr, primaryCurr, fromIsoSeries, toIso) : null
            const fxDayPts = useFx ? await getFxDailySeries(curr, primaryCurr, addDays(new Date(fromIsoSeries), -3).toISOString(), toIso) : null
            const fxMinTimes = fxMinPts ? Array.from(fxMinPts.keys()).sort((a, b) => a - b) : []
            const fxHourlyTimes = fxHourlyPts ? Array.from(fxHourlyPts.keys()).sort((a, b) => a - b) : []
            const fxDayTimes = fxDayPts ? Array.from(fxDayPts.keys()).sort((a, b) => a - b) : []

            const tolMin = stepAdj === '1m' ? TIME.FOUR_MINUTES : TIME.SIX_MINUTES
            const tolHourly = TIME.TWO_HOURS // 2 hours
            const tolDay = TIME.FORTY_EIGHT_HOURS

            // CRITICAL FIX: If no historical FX data exists at all, fetch a live rate
            // and use it for all data points (better than dropping all crypto values)
            let liveFxRate: number | null = null
            if (useFx && fxMinTimes.length === 0 && fxHourlyTimes.length === 0 && fxDayTimes.length === 0) {
              try {
                const { CurrencyService } = await import('@/services/currencyService')
                const currencyService = CurrencyService.getInstance()
                // Convert 1 unit to get the exchange rate
                liveFxRate = await currencyService.convertCurrency(1, curr, primaryCurr)
              } catch (error) {
                console.error(`Failed to fetch live FX rate for ${curr}->${primaryCurr}:`, error)
              }
            }

            for (const r of rows) {
              const base = Number(r.avg || 0)
              if (!(base > 0)) continue
              let pricePrimary = base
              if (useFx) {
                const rt = new Date(r.bucket).getTime()
                let fNum = 0
                // Try minute FX
                if (fxMinTimes.length > 0) {
                  const nearest = findNearestFxTime(fxMinTimes, rt, tolMin)
                  if (nearest !== null) {
                    const v = fxMinPts!.get(nearest)
                    if (typeof v === 'number' && v > 0) fNum = v
                  }
                }
                // Fallback to hourly FX (no tolerance for 1H view - always use nearest)
                if (!(fNum > 0) && fxHourlyTimes.length > 0) {
                  const nearestHourly = findNearestFxTime(
                    fxHourlyTimes, 
                    rt, 
                    stepAdj === '1m' ? undefined : tolHourly,
                    stepAdj === '1m' ? '1m' : undefined
                  )
                  if (nearestHourly !== null) {
                    const v = fxHourlyPts!.get(nearestHourly)
                    if (typeof v === 'number' && v > 0) fNum = v
                  }
                }
                // Fallback to daily FX (no tolerance for 1H view - always use nearest)
                if (!(fNum > 0) && fxDayTimes.length > 0) {
                  const nearestDay = findNearestFxTime(
                    fxDayTimes, 
                    rt, 
                    stepAdj === '1m' ? undefined : tolDay,
                    stepAdj === '1m' ? '1m' : undefined
                  )
                  if (nearestDay !== null) {
                    const v = fxDayPts!.get(nearestDay)
                    if (typeof v === 'number' && v > 0) fNum = v
                  }
                }
                // Absolute nearest fallback (minute → hourly → daily) - always active
                if (!(fNum > 0)) {
                  if (fxMinTimes.length > 0) {
                    const nearestAny = findNearestFxTime(fxMinTimes, rt)
                    if (nearestAny !== null) {
                      const v = fxMinPts!.get(nearestAny)
                      if (typeof v === 'number' && v > 0) fNum = v
                    }
                  } else if (fxHourlyTimes.length > 0) {
                    const nearestAny = findNearestFxTime(fxHourlyTimes, rt)
                    if (nearestAny !== null) {
                      const v = fxHourlyPts!.get(nearestAny)
                      if (typeof v === 'number' && v > 0) fNum = v
                    }
                  } else if (fxDayTimes.length > 0) {
                    const nearestAny = findNearestFxTime(fxDayTimes, rt)
                    if (nearestAny !== null) {
                      const v = fxDayPts!.get(nearestAny)
                      if (typeof v === 'number' && v > 0) fNum = v
                    }
                  }
                }
                // Final fallback: Use earliest/latest available FX rate if data point is outside FX coverage
                if (!(fNum > 0)) {
                  // Try hourly first
                  if (fxHourlyTimes.length > 0) {
                    const earliestFxTime = fxHourlyTimes[0]
                    const latestFxTime = fxHourlyTimes[fxHourlyTimes.length - 1]

                    if (rt < earliestFxTime) {
                      const v = fxHourlyPts!.get(earliestFxTime)
                      if (typeof v === 'number' && v > 0) fNum = v
                    } else if (rt > latestFxTime) {
                      const v = fxHourlyPts!.get(latestFxTime)
                      if (typeof v === 'number' && v > 0) fNum = v
                    }
                  }
                  // Fall back to daily
                  if (!(fNum > 0) && fxDayTimes.length > 0) {
                    const earliestFxTime = fxDayTimes[0]
                    const latestFxTime = fxDayTimes[fxDayTimes.length - 1]

                    if (rt < earliestFxTime) {
                      const v = fxDayPts!.get(earliestFxTime)
                      if (typeof v === 'number' && v > 0) fNum = v
                    } else if (rt > latestFxTime) {
                      const v = fxDayPts!.get(latestFxTime)
                      if (typeof v === 'number' && v > 0) fNum = v
                    }
                  }
                }

                if (fNum > 0) {
                  pricePrimary = base * fNum
                } else if (liveFxRate && liveFxRate > 0) {
                  // Use live FX rate as final fallback when no historical data exists
                  pricePrimary = base * liveFxRate
                } else {
                  // Skip point if FX conversion fails - better than showing incorrect data
                  continue
                }
              }
              if (meta.assetType === 'commodity') pricePrimary = pricePrimary / COMMODITY_UNITS.GRAMS_PER_TROY_OUNCE
              pts.push({ t: new Date(r.bucket).getTime(), p: pricePrimary })
            }

            // Fallback: if no price points at all (e.g. stocks after market close where
            // minute/10min data has been purged), try hourly then daily tables to get
            // at least one price point. The chart will forward-fill it across all buckets.
            if (pts.length === 0) {
              const fallbackTables = ['price_history_hourly', 'price_history_daily'] as const
              for (const fbTable of fallbackTables) {
                const fbResult = await getLastPriceBefore(fbTable, meta.assetType, meta.symbol, toIso)
                if (fbResult && Number(fbResult.avg) > 0) {
                  const base = Number(fbResult.avg)
                  const fbCurr = (fbResult.currency || 'USD').toUpperCase()
                  let pricePrimary = base
                  if (fbCurr !== primaryCurr) {
                    const fbFx = await getFxDailySeries(fbCurr, primaryCurr, fbResult.bucket, fbResult.bucket)
                    const fbFxVal = Array.from(fbFx.values())[0]
                    if (typeof fbFxVal === 'number' && fbFxVal > 0) {
                      pricePrimary = base * fbFxVal
                    } else if (liveFxRate && liveFxRate > 0) {
                      pricePrimary = base * liveFxRate
                    } else {
                      continue // try next table
                    }
                  }
                  if (meta.assetType === 'commodity') pricePrimary = pricePrimary / COMMODITY_UNITS.GRAMS_PER_TROY_OUNCE
                  pts.push({ t: new Date(fbResult.bucket).getTime(), p: pricePrimary })
                  break // got a price, stop trying tables
                }
              }
            }

            perAssetSeries.push({ key: k, points: pts })
          } catch {}
        }
      } catch {}
    }
  }

  /**
   * PHASE 5-2: Fetch hourly price data using batch queries
   */
  const _fetchHourlyData = async (
    keys: Array<[string, any]>,
    stepAdj: Resolution,
    fromIsoSeries: string,
    toIso: string,
    fromAdj: Date,
    to: Date,
    primaryCurr: string,
    perAssetSeries: Array<{ key: string; points: Array<{ t: number; p: number }> }>
  ) => {
    // Group assets by type for batch fetching
    const assetsByType = new Map<string, Array<{ key: string; meta: { assetType: string; symbol: string } }>>()
    const forexAssets: Array<{ key: string; meta: { assetType: string; symbol: string } }> = []
    
    for (const [k, meta] of keys) {
      if (meta.assetType === 'forex') {
        forexAssets.push({ key: k, meta })
      } else {
        if (!assetsByType.has(meta.assetType)) assetsByType.set(meta.assetType, [])
        assetsByType.get(meta.assetType)!.push({ key: k, meta })
      }
    }
    
    // Batch fetch "last price before window" to ensure continuous series
    const guaranteedPriorPrices = new Map<string, { t: number; p: number }>()
    for (const [assetType, assets] of assetsByType.entries()) {
      try {
        const symbols = assets.map(a => a.meta.symbol)
        
        const { data } = await supabase
          .from('price_history_hourly')
          .select('symbol, bucket, avg, currency')
          .eq('asset_type', assetType)
          .in('symbol', symbols)
          .lt('bucket', fromIsoSeries)
          .order('bucket', { ascending: false })
          .limit(100)

        if (data && data.length > 0) {
          const bySymbol = new Map<string, any>()
          for (const row of data) {
            if (!bySymbol.has(row.symbol)) bySymbol.set(row.symbol, row)
          }

          // Find the widest date range needed for FX data (earliest to latest prior price bucket)
          let earliestPriorMs = Infinity
          let latestPriorMs = -Infinity
          for (const asset of assets) {
            const r = bySymbol.get(asset.meta.symbol)
            if (r) {
              const bucketMs = new Date(r.bucket).getTime()
              earliestPriorMs = Math.min(earliestPriorMs, bucketMs)
              latestPriorMs = Math.max(latestPriorMs, bucketMs)
            }
          }
          
          // Fetch FX data ONCE for the widest range
          // Use a very early start date to ensure we capture any available FX data (even if prior prices are earlier)
          const fxFromWide = Number.isFinite(earliestPriorMs) ? addDays(new Date(earliestPriorMs), -30).toISOString() : fromIsoSeries
          const fxToWide = Number.isFinite(latestPriorMs) ? addDays(new Date(latestPriorMs), 30).toISOString() : toIso
          
          // Pre-fetch FX data for USD (most common case)
          // Only fetch if primary currency is not USD
          let fxMinMapUSD = new Map<number, number>()
          let fxDayMapUSD = new Map<number, number>()
          let fxMinTimesUSD: number[] = []
          let fxDayTimesUSD: number[] = []
          
          if (primaryCurr !== 'USD') {
            fxMinMapUSD = await getFxMinuteSeries('USD', primaryCurr, fxFromWide, fxToWide)
            fxDayMapUSD = await getFxDailySeries('USD', primaryCurr, fxFromWide, fxToWide)
            fxMinTimesUSD = Array.from(fxMinMapUSD.keys()).sort((a, b) => a - b)
            fxDayTimesUSD = Array.from(fxDayMapUSD.keys()).sort((a, b) => a - b)
          }

          for (const asset of assets) {
            const r = bySymbol.get(asset.meta.symbol)
            if (r) {
              const base = Number(r.avg || 0)
              if (base > 0) {
                const curr = (r.currency || 'USD').toUpperCase()
                let pricePrimary = base
                if (curr !== primaryCurr) {
                  const rt = new Date(r.bucket).getTime()
                  const tolMin = TIME.FOUR_HOURS // 4-hour tolerance
                  const tolDay = TIME.FORTY_EIGHT_HOURS // 48-hour tolerance
                  let fEff: number | undefined = undefined
                  
                  // Use pre-fetched FX data
                  const fxMinTimes = fxMinTimesUSD
                  const fxDayTimes = fxDayTimesUSD
                  const fxMinMap = fxMinMapUSD
                  const fxDayMap = fxDayMapUSD

                  // Try minute FX first
                  if (fxMinTimes.length > 0) {
                    const nearest = findNearestFxTime(fxMinTimes, rt, tolMin)
                    if (nearest !== null) {
                      const v = fxMinMap.get(nearest)
                      if (typeof v === 'number' && v > 0) fEff = v
                    }
                  }

                  // Fallback to daily FX
                  if (!(typeof fEff === 'number' && fEff > 0) && fxDayTimes.length > 0) {
                    const nearest = findNearestFxTime(fxDayTimes, rt, tolDay)
                    if (nearest !== null) {
                      const v = fxDayMap.get(nearest)
                      if (typeof v === 'number' && v > 0) fEff = v
                    }
                  }

                  // Final fallback: Use nearest available FX rate if prior price is outside FX data coverage
                  if (!(typeof fEff === 'number' && fEff > 0) && fxDayTimes.length > 0) {
                    const earliestFxTime = fxDayTimes[0]
                    const latestFxTime = fxDayTimes[fxDayTimes.length - 1]

                    if (rt < earliestFxTime) {
                      // Prior price is before FX data coverage, use earliest available rate
                      const v = fxDayMap.get(earliestFxTime)
                      if (typeof v === 'number' && v > 0) fEff = v
                    } else if (rt > latestFxTime) {
                      // Prior price is after FX data coverage, use latest available rate
                      const v = fxDayMap.get(latestFxTime)
                      if (typeof v === 'number' && v > 0) fEff = v
                    }
                  }

                  if (typeof fEff === 'number' && fEff > 0) {
                    pricePrimary = base * fEff
                  } else {
                    // Skip this asset if no FX conversion available
                    continue
                  }
                }
                if (asset.meta.assetType === 'commodity') pricePrimary = pricePrimary / COMMODITY_UNITS.GRAMS_PER_TROY_OUNCE

                guaranteedPriorPrices.set(asset.key, { t: new Date(r.bucket).getTime(), p: pricePrimary })
              }
            }
          }
        }
      } catch (err) {
        // Silent fail - prior prices are optional for forward-filling
      }
    }
    
    // Handle forex assets
    for (const { key: k, meta } of forexAssets) {
      try {
        const fromCurr = String((meta.symbol || '').toUpperCase()).endsWith('USD')
          ? String(meta.symbol).toUpperCase().replace('USD', '')
          : String(meta.symbol || '').slice(0, 3).toUpperCase()
        const pts: Array<{ t: number; p: number }> = []
        if (fromCurr === primaryCurr) {
          const times = buildBuckets(fromAdj, to, stepAdj).map(b => new Date(b).getTime())
          for (const t of times) pts.push({ t, p: 1 })
        } else {
          const fxMinMap = await getFxMinuteSeries(fromCurr, primaryCurr, fromIsoSeries, toIso)
          const fxHourlyMap = await getFxHourlySeries(fromCurr, primaryCurr, fromIsoSeries, toIso)
          const fxDayMap = await getFxDailySeries(fromCurr, primaryCurr, fromIsoSeries, toIso)
          const fxMinTimes = Array.from(fxMinMap.keys()).sort((a, b) => a - b)
          const fxHourlyTimes = Array.from(fxHourlyMap.keys()).sort((a, b) => a - b)
          const fxDayTimes = Array.from(fxDayMap.keys()).sort((a, b) => a - b)

          const tolMin = TIME.SIX_MINUTES
          const tolHourly = TIME.TWO_HOURS
          const tolDay = TIME.FORTY_EIGHT_HOURS

          let liveFxRate: number | null = null
          if (fxMinTimes.length === 0 && fxHourlyTimes.length === 0 && fxDayTimes.length === 0) {
            try {
              const { CurrencyService } = await import('@/services/currencyService')
              const currencyService = CurrencyService.getInstance()
              liveFxRate = await currencyService.convertCurrency(1, fromCurr, primaryCurr)
            } catch {}
          }

          const bucketTimes = buildBuckets(fromAdj, to, stepAdj).map(b => new Date(b).getTime())
          for (const bucketTime of bucketTimes) {
            let rate = 0

            if (fxMinTimes.length > 0) {
              const nearest = findNearestFxTime(fxMinTimes, bucketTime, tolMin)
              if (nearest !== null) {
                const v = fxMinMap.get(nearest)
                if (typeof v === 'number' && v > 0) rate = v
              }
            }
            if (!(rate > 0) && fxHourlyTimes.length > 0) {
              const nearest = findNearestFxTime(fxHourlyTimes, bucketTime, tolHourly)
              if (nearest !== null) {
                const v = fxHourlyMap.get(nearest)
                if (typeof v === 'number' && v > 0) rate = v
              }
            }
            if (!(rate > 0) && fxDayTimes.length > 0) {
              const nearest = findNearestFxTime(fxDayTimes, bucketTime, tolDay)
              if (nearest !== null) {
                const v = fxDayMap.get(nearest)
                if (typeof v === 'number' && v > 0) rate = v
              }
            }

            if (!(rate > 0)) {
              if (fxMinTimes.length > 0) {
                const nearestAny = findNearestFxTime(fxMinTimes, bucketTime)
                if (nearestAny !== null) {
                  const v = fxMinMap.get(nearestAny)
                  if (typeof v === 'number' && v > 0) rate = v
                }
              } else if (fxHourlyTimes.length > 0) {
                const nearestAny = findNearestFxTime(fxHourlyTimes, bucketTime)
                if (nearestAny !== null) {
                  const v = fxHourlyMap.get(nearestAny)
                  if (typeof v === 'number' && v > 0) rate = v
                }
              } else if (fxDayTimes.length > 0) {
                const nearestAny = findNearestFxTime(fxDayTimes, bucketTime)
                if (nearestAny !== null) {
                  const v = fxDayMap.get(nearestAny)
                  if (typeof v === 'number' && v > 0) rate = v
                }
              } else if (liveFxRate && liveFxRate > 0) {
                rate = liveFxRate
              }
            }

            if (rate > 0) {
              pts.push({ t: bucketTime, p: rate })
            }
          }
        }
        perAssetSeries.push({ key: k, points: pts })
      } catch {}
    }
    
    // Batch load hourly data for each asset type
    for (const [assetType, assets] of assetsByType.entries()) {
      try {
        const symbols = assets.map(a => a.meta.symbol)
        const batchResults = await priceRepository.loadHourlyBatch(assetType, symbols, fromIsoSeries, toIso)

        for (const { key: k, meta } of assets) {
          try {
            const rows = batchResults.get(meta.symbol) || []
            const curr = (rows.find(x => x.currency)?.currency || 'USD').toUpperCase()
            const pts: Array<{ t: number; p: number }> = []
            
            // Add guaranteed prior price if available
            const priorPrice = guaranteedPriorPrices.get(k)
            if (priorPrice) pts.push(priorPrice)
            
            // Get FX series if needed - fetch wider range to ensure we have FX data for all buckets
            const useFx = curr !== primaryCurr
            // Find the actual earliest and latest price bucket timestamps
            let earliestBucket = fromAdj.getTime()
            let latestBucket = new Date(toIso).getTime()
            if (rows.length > 0) {
              earliestBucket = Math.min(earliestBucket, new Date(rows[0].bucket).getTime())
              latestBucket = Math.max(latestBucket, new Date(rows[rows.length - 1].bucket).getTime())
            }
            if (priorPrice) {
              earliestBucket = Math.min(earliestBucket, priorPrice.t)
            }
            // Extend FX range by 30 days to ensure we capture available FX data even if price data is earlier
            const fxFromIso = useFx ? addDays(new Date(earliestBucket), -30).toISOString() : fromIsoSeries
            const fxToIso = useFx ? addDays(new Date(latestBucket), 30).toISOString() : toIso
            // For hourly price data, use hourly FX data (most accurate)
            const fxHourlyPts = useFx ? await getFxHourlySeries(curr, primaryCurr, fxFromIso, fxToIso) : null
            const fxDayPts = useFx ? await getFxDailySeries(curr, primaryCurr, fxFromIso, fxToIso) : null
            const fxHourlyTimes = fxHourlyPts ? Array.from(fxHourlyPts.keys()).sort((a, b) => a - b) : []
            const fxDayTimes = fxDayPts ? Array.from(fxDayPts.keys()).sort((a, b) => a - b) : []

            // HARDENING: Fetch live FX rate if no historical data exists
            let liveFxRate: number | null = null
            if (useFx && fxHourlyTimes.length === 0 && fxDayTimes.length === 0) {
              try {
                const { CurrencyService } = await import('@/services/currencyService')
                const currencyService = CurrencyService.getInstance()
                liveFxRate = await currencyService.convertCurrency(1, curr, primaryCurr)
              } catch {}
            }

            for (const r of rows) {
              const base = Number(r.avg || 0)
              if (!(base > 0)) continue
              let pricePrimary = base

              if (useFx) {
                const rt = new Date(r.bucket).getTime()
                const tolHourly = TIME.TWO_HOURS // 2-hour tolerance for hourly FX
                const tolDay = TIME.FORTY_EIGHT_HOURS // 48-hour tolerance for daily FX
                let fEff: number | undefined = undefined

                // Try hourly FX first (most accurate for hourly price data)
                if (fxHourlyPts && fxHourlyTimes.length > 0) {
                  const nearest = findNearestFxTime(fxHourlyTimes, rt, tolHourly)
                  if (nearest !== null) {
                    const v = fxHourlyPts.get(nearest)
                    if (typeof v === 'number' && v > 0) {
                      fEff = v
                    }
                  }
                }
                
                // Fallback to daily FX if hourly not found
                if (!(typeof fEff === 'number' && fEff > 0) && fxDayPts && fxDayTimes.length > 0) {
                  const nearest = findNearestFxTime(fxDayTimes, rt, tolDay)
                  if (nearest !== null) {
                    const v = fxDayPts.get(nearest)
                    if (typeof v === 'number' && v > 0) {
                      fEff = v
                    }
                  }
                }
                
                // Edge fallback: Use earliest/latest FX rate if data point is outside FX coverage
                if (!(typeof fEff === 'number' && fEff > 0)) {
                  // Try hourly first
                  if (fxHourlyTimes.length > 0) {
                    const earliestFxTime = fxHourlyTimes[0]
                    const latestFxTime = fxHourlyTimes[fxHourlyTimes.length - 1]

                    if (rt < earliestFxTime) {
                      const v = fxHourlyPts!.get(earliestFxTime)
                      if (typeof v === 'number' && v > 0) {
                        fEff = v
                      }
                    } else if (rt > latestFxTime) {
                      const v = fxHourlyPts!.get(latestFxTime)
                      if (typeof v === 'number' && v > 0) {
                        fEff = v
                      }
                    }
                  }

                  // If still no FX, try daily edge fallback
                  if (!(typeof fEff === 'number' && fEff > 0) && fxDayTimes.length > 0) {
                    const earliestFxTime = fxDayTimes[0]
                    const latestFxTime = fxDayTimes[fxDayTimes.length - 1]

                    if (rt < earliestFxTime) {
                      const v = fxDayPts!.get(earliestFxTime)
                      if (typeof v === 'number' && v > 0) {
                        fEff = v
                      }
                    } else if (rt > latestFxTime) {
                      const v = fxDayPts!.get(latestFxTime)
                      if (typeof v === 'number' && v > 0) {
                        fEff = v
                      }
                    }
                  }
                }

                // HARDENING: Absolute nearest fallback (find closest FX regardless of tolerance)
                if (!(typeof fEff === 'number' && fEff > 0)) {
                  if (fxHourlyTimes.length > 0) {
                    const nearestAny = findNearestFxTime(fxHourlyTimes, rt)
                    if (nearestAny !== null) {
                      const v = fxHourlyPts!.get(nearestAny)
                      if (typeof v === 'number' && v > 0) {
                        fEff = v
                      }
                    }
                  } else if (fxDayTimes.length > 0) {
                    const nearestAny = findNearestFxTime(fxDayTimes, rt)
                    if (nearestAny !== null) {
                      const v = fxDayPts!.get(nearestAny)
                      if (typeof v === 'number' && v > 0) {
                        fEff = v
                      }
                    }
                  }
                }

                // HARDENING: Live FX rate final fallback
                if (!(typeof fEff === 'number' && fEff > 0) && liveFxRate && liveFxRate > 0) {
                  fEff = liveFxRate
                }
                
                if (typeof fEff === 'number' && fEff > 0) {
                  pricePrimary = base * fEff
                } else {
                  // No FX data available - skip this data point to avoid incorrect 1:1 conversion
                  continue
                }
              }

              if (meta.assetType === 'commodity') pricePrimary = pricePrimary / COMMODITY_UNITS.GRAMS_PER_TROY_OUNCE
              pts.push({ t: new Date(r.bucket).getTime(), p: pricePrimary })
            }

            perAssetSeries.push({ key: k, points: pts })
          } catch {}
        }
      } catch {}
    }
  }
  
  /**
   * PHASE 5-3: Fetch daily price data using batch queries
   */
  const _fetchDailyData = async (
    keys: Array<[string, any]>,
    stepAdj: Resolution,
    fromIsoSeries: string,
    toIso: string,
    fromAdj: Date,
    to: Date,
    primaryCurr: string,
    perAssetSeries: Array<{ key: string; points: Array<{ t: number; p: number }> }>
  ) => {
    
    // Group assets by type for batch fetching
    const assetsByType = new Map<string, Array<{ key: string; meta: { assetType: string; symbol: string } }>>()
    const forexAssets: Array<{ key: string; meta: { assetType: string; symbol: string } }> = []
    
    for (const [k, meta] of keys) {
      if (meta.assetType === 'forex') {
        forexAssets.push({ key: k, meta })
      } else {
        if (!assetsByType.has(meta.assetType)) assetsByType.set(meta.assetType, [])
        assetsByType.get(meta.assetType)!.push({ key: k, meta })
      }
    }
    
    // Handle forex assets
    for (const { key: k, meta } of forexAssets) {
      try {
        const fromCurr = String((meta.symbol || '').toUpperCase()).endsWith('USD')
          ? String(meta.symbol).toUpperCase().replace('USD', '')
          : String(meta.symbol || '').slice(0, 3).toUpperCase()
        const pts: Array<{ t: number; p: number }> = []
        if (fromCurr === primaryCurr) {
          const times = buildBuckets(fromAdj, to, stepAdj).map(b => new Date(b).getTime())
          for (const t of times) pts.push({ t, p: 1 })
        } else {
          const fxMap = await getFxDailySeries(fromCurr, primaryCurr, fromIsoSeries, toIso)
          const times = Array.from(fxMap.keys()).sort((a, b) => a - b)
          for (const t of times) {
            const v = fxMap.get(t)
            if (typeof v === 'number' && v > 0) pts.push({ t, p: v })
          }
        }
        perAssetSeries.push({ key: k, points: pts })
      } catch {}
    }
    
    // Batch load daily data for each asset type
    for (const [assetType, assets] of assetsByType.entries()) {
      try {
        const symbols = assets.map(a => a.meta.symbol)
        const batchResults = await priceRepository.loadDailyBatch(assetType, symbols, fromIsoSeries, toIso)
        
        for (const { key: k, meta } of assets) {
          try {
            const rows = batchResults.get(meta.symbol) || []
            const curr = (rows.find(x => x.currency)?.currency || 'USD').toUpperCase()
            const pts: Array<{ t: number; p: number }> = []
            
            // Get FX series if needed
            const useFx = curr !== primaryCurr
            const fxPts = useFx ? await getFxDailySeries(curr, primaryCurr, fromIsoSeries, toIso) : null
            const fxTimes = fxPts ? Array.from(fxPts.keys()).sort((a, b) => a - b) : []

            // CRITICAL FIX: If no FX data exists, fetch live rate (same as 1H view fix)
            let liveFxRate: number | null = null
            if (useFx && fxTimes.length === 0) {
              try {
                const { CurrencyService } = await import('@/services/currencyService')
                const currencyService = CurrencyService.getInstance()
                liveFxRate = await currencyService.convertCurrency(1, curr, primaryCurr)
              } catch {}
            }

            for (const r of rows) {
              const base = Number(r.avg || 0)
              if (!(base > 0)) continue
              let pricePrimary = base

              if (useFx) {
                const rt = new Date(r.bucket).getTime()
                let fNum = 0

                // For daily data, use 12-hour tolerance (daily buckets are 24h apart)
                const tol = TIME.TWELVE_HOURS // 12-hour tolerance for daily data
                const nearest = findNearestFxTime(fxTimes, rt, tol)
                if (nearest !== null) {
                  const v = fxPts!.get(nearest)
                  if (typeof v === 'number' && v > 0) fNum = v
                }

                // Fallback: find absolute nearest if within tolerance fails
                if (!(fNum > 0) && fxTimes.length > 0) {
                  const nearestAny = findNearestFxTime(fxTimes, rt)
                  if (nearestAny !== null) {
                    const v = fxPts!.get(nearestAny)
                    if (typeof v === 'number' && v > 0) fNum = v
                  }
                }

                // Final fallback: use live FX rate
                if (!(fNum > 0) && liveFxRate && liveFxRate > 0) {
                  fNum = liveFxRate
                }

                if (fNum > 0) {
                  pricePrimary = base * fNum
                } else {
                  continue // Skip if no FX conversion available
                }
              }
              
              if (meta.assetType === 'commodity') pricePrimary = pricePrimary / COMMODITY_UNITS.GRAMS_PER_TROY_OUNCE
              pts.push({ t: new Date(r.bucket).getTime(), p: pricePrimary })
            }
            perAssetSeries.push({ key: k, points: pts })
          } catch {}
        }
      } catch {}
    }
  }

  // Simple in-memory cache to reuse the same transactions queries per window within a session
  const txWindowCache = new Map<string, Array<{ created_at: string; transaction_type: 'inflow'|'outflow'|'transfer'|'investment'; from_account_id: string | null; to_account_id: string | null; amount?: number | null; fiat_amount?: number | null; asset_quantity?: number | null }>>()

  // Internal function - does the actual net worth calculation
  const _buildSeriesInternal = async (range: RealtimeRange, sharedData?: RawAssetData): Promise<SeriesPoint[]> => {
    loading.value = true
    error.value = null
    // CRITICAL FIX: Clear cached baseline to prevent stale currency-mismatched values
    // from being used in first bucket override (fixes 1W view double-conversion bug)
    investmentBaselineRef.value = null
    try {
      const { from, to, step } = rangeWindow(range)
      // CRITICAL: Ensure account types are loaded before filtering investment accounts
      await ensureAccountTypes()
      // ensure first tx date (not used directly for clamping anymore)
      await ensureFirstTxDate()
      // Earliest account creation across all accounts (created_at exact, not startOfDay)
      let earliestAccMs: number | null = (() => {
        let min = Infinity
        for (const a of accounts.value) {
          const t = a && a.created_at ? new Date(a.created_at).getTime() : NaN
          if (Number.isFinite(t)) min = Math.min(min, t)
        }
        return Number.isFinite(min) ? min : null
      })()
      if (earliestAccMs == null) {
        // Use centralized cache instead of direct query
        try {
          const firstAccDate = await metadataStore.getFirstAccountDate()
          if (firstAccDate) {
            const t = firstAccDate.getTime()
            if (Number.isFinite(t)) earliestAccMs = t
          }
        } catch {}
      }
      // Hard clamp to earliest account creation only (ignore transactions earlier than first account)
      const firstDataMs = earliestAccMs ?? null
      // Clamp from for ALL ranges to avoid any buckets before we have data
      const fromAdj = (firstDataMs !== null) ? new Date(Math.max(from.getTime(), firstDataMs)) : from

      // For All-time, always use daily buckets regardless of actual data span
      const stepAdj = (range === 'All-time') ? '1d' : step
      
      // Normalize timestamps based on resolution to ensure consistent cache keys
      let fromNormalized: Date
      let toNormalized: Date
      const now = new Date()
      switch (stepAdj) {
        case '1m':
          fromNormalized = normalizeToMinute(fromAdj)
          toNormalized = normalizeToMinute(now)  // Use now to avoid timezone shifts
          break
        case '10m':
          fromNormalized = normalizeTo10Minute(fromAdj)
          toNormalized = normalizeTo10Minute(now)
          break
        case '1h':
        case '4h':
          fromNormalized = normalizeToHour(fromAdj)
          toNormalized = normalizeToHour(now)
          break
        case '1d':
        case '1w':
          fromNormalized = normalizeToDayUTC(fromAdj)
          toNormalized = normalizeToDayUTC(now)  // Use now to ensure toNormalized >= fromNormalized
          break
        default:
          fromNormalized = fromAdj
          toNormalized = now
      }
      
      const fromIso = fromNormalized.toISOString()
      const toIso = toNormalized.toISOString()

      // Extend series window by one step for ALL resolutions to allow
      // the first bucket to forward-fill from the immediately prior price
      const fromIsoSeries = fromIsoWithBuffer(fromNormalized, stepAdj)
      const buckets = buildBuckets(fromNormalized, toNormalized, stepAdj)

      const invs = investmentAccounts.value

      const primaryCurr = String(primary.value || 'USD').toUpperCase()
      const nowMs = Date.now()

      // ----- Build historical units (events) per asset and starting units at range start -----
      const isInvCat = (c: string | null) => !!c && ['stocks','crypto','commodities','forex'].includes(c)
      const catById = (id?: string | null): string | null => {
        if (!id) return null
        const a = accounts.value.find(x => x.id === id)
        if (!a) return null
        const t = accountTypes.value.find(tt => tt.id === a.account_type_id)
        return t?.category || a.account_type?.category || null
      }

      type TxRowUnits = { created_at: string; transaction_type: 'inflow'|'outflow'|'transfer'|'investment'; from_account_id: string | null; to_account_id: string | null; asset_quantity: number | null }
      const txKey = `units|${fromIso}|${toIso}`
      let txsUnits: TxRowUnits[]
      if (txWindowCache.has(txKey)) {
        txsUnits = txWindowCache.get(txKey)! as TxRowUnits[]
      } else {
        txsUnits = await fetchTransactionsPaginated(fromIso, toIso) as TxRowUnits[]
        txWindowCache.set(txKey, txsUnits)
      }

      type AssetKeyStr = string // `${assetType}|${symbol}`
      const keyForAccount = (a: any): AssetKeyStr | null => {
        const k = toAssetKeyForAccount(a)
        return k ? `${k.assetType}|${k.symbol}` : null
      }

      const eventsByAsset = new Map<AssetKeyStr, Array<{ t: number; d: number }>>()
      const deltaSinceFromByAccount = new Map<string, number>()
      const invAccountsAll = invs.slice() // include zero-unit accounts too

      for (const tRow of txsUnits) {
        const qty = Number(tRow.asset_quantity || 0)
        if (!qty) continue
        const when = new Date(tRow.created_at).getTime()
        const fromCat = catById(tRow.from_account_id)
        const toCat = catById(tRow.to_account_id)

        // For inflow/outflow, determine delta based on transaction type, not account position
        // Inflow: assets entering from_account_id should be positive
        // Outflow: assets leaving from_account_id should be negative
        const isInflow = tRow.transaction_type === 'inflow'
        const isOutflow = tRow.transaction_type === 'outflow'

        if (isInvCat(fromCat) && tRow.from_account_id) {
          const acc = invAccountsAll.find(a => a.id === tRow.from_account_id)
          if (acc) {
            const k = keyForAccount(acc)
            if (k) {
              // Determine delta based on transaction type
              let delta = -qty // default: assets leaving (transfer/investment sell)
              if (isInflow) delta = +qty // inflow: assets entering
              // outflow already -qty
              
              if (!eventsByAsset.has(k)) eventsByAsset.set(k, [])
              eventsByAsset.get(k)!.push({ t: when, d: delta })
              deltaSinceFromByAccount.set(acc.id, (deltaSinceFromByAccount.get(acc.id) || 0) + delta)
            }
          }
        }
        if (isInvCat(toCat) && tRow.to_account_id) {
          const acc = invAccountsAll.find(a => a.id === tRow.to_account_id)
          if (acc) {
            const k = keyForAccount(acc)
            if (k) {
              // Determine delta based on transaction type
              let delta = +qty // default: assets arriving (transfer/investment buy)
              if (isOutflow) delta = -qty // outflow to an account is negative (shouldn't happen normally)
              // inflow to an account already +qty
              
              if (!eventsByAsset.has(k)) eventsByAsset.set(k, [])
              eventsByAsset.get(k)!.push({ t: when, d: delta })
              deltaSinceFromByAccount.set(acc.id, (deltaSinceFromByAccount.get(acc.id) || 0) + delta)
            }
          }
        }
      }

      // Starting units at range start
      const startUnitsByAsset = new Map<AssetKeyStr, number>()
      for (const a of invAccountsAll) {
        const k = keyForAccount(a)
        if (!k) continue
        const createdAtMs = a.created_at ? new Date(a.created_at).getTime() : -Infinity
        const fromMs = new Date(fromIso).getTime()
        const nowUnits = Number(a.current_balance || 0)
        const deltaInWindow = deltaSinceFromByAccount.get(a.id) || 0

        if (createdAtMs >= fromMs) {
          // Synthetic creation event with units at creation
          const unitsAtCreation = nowUnits - deltaInWindow
          if (!eventsByAsset.has(k)) eventsByAsset.set(k, [])
          eventsByAsset.get(k)!.push({ t: createdAtMs, d: unitsAtCreation })
          if (!startUnitsByAsset.has(k)) startUnitsByAsset.set(k, 0)
        } else {
          const unitsAtStart = nowUnits - deltaInWindow
          startUnitsByAsset.set(k, (startUnitsByAsset.get(k) || 0) + unitsAtStart)
        }
      }


      // Asset metadata universe = union of accounts and events
      const assetMetaByKey = new Map<AssetKeyStr, { assetType: 'stock'|'crypto'|'commodity'|'forex'; symbol: string }>()
      for (const a of invAccountsAll) {
        const k = toAssetKeyForAccount(a)
        if (k) assetMetaByKey.set(`${k.assetType}|${k.symbol}`, k)
      }
      for (const k of eventsByAsset.keys()) {
        if (!assetMetaByKey.has(k)) {
          // Try to infer from any account with same mapping
          const [type, symbol] = k.split('|')
          assetMetaByKey.set(k, { assetType: type as "crypto" | "forex" | "stock" | "commodity", symbol })
        }
      }

      // PHASE 5: Use shared data if provided, otherwise fetch inline
      let perAssetSeries: Array<{ key: string; points: Array<{ t: number; p: number }> }> = []
      // @ts-expect-error - variable assigned but not used yet, kept for future enhancement
      let assetMetaByKeyToUse = assetMetaByKey

      if (sharedData) {
        // PHASE 5: Use pre-fetched shared data (all resolutions now supported)
        perAssetSeries = sharedData.perAssetSeries
        assetMetaByKeyToUse = sharedData.assetMetaByKey
      } else {
        // Fetch inline (fallback only when shared data not provided)
        // Prepare per-asset iteration
      const keys = Array.from(assetMetaByKey.entries())

      if (stepAdj === '1m' || stepAdj === '10m') {
        // PHASE 5: Batch loading for minute/10-min data
        // Group assets by type for batch fetching
        const assetsByType = new Map<string, Array<{ key: string; meta: { assetType: string; symbol: string } }>>()
        const forexAssets: Array<{ key: string; meta: { assetType: string; symbol: string } }> = []
        
        for (const [k, meta] of keys) {
            if (meta.assetType === 'forex') {
            forexAssets.push({ key: k, meta })
          } else {
            if (!assetsByType.has(meta.assetType)) assetsByType.set(meta.assetType, [])
            assetsByType.get(meta.assetType)!.push({ key: k, meta })
          }
        }
        
        // PHASE 5: Batch fetch "last price before window" for guaranteed forward-fill
        const guaranteedPriorPrices = new Map<string, { t: number; p: number }>()
        
        // Group non-forex assets by type for batch "last price before" query
        for (const [assetType, assets] of assetsByType.entries()) {
          try {
            const symbols = assets.map(a => a.meta.symbol)
            const table = stepAdj === '1m' ? 'price_history_minute' : 'price_history_10min'
            
            // Fetch all rows before window, then group by symbol client-side
            const { data } = await supabase
              .from(table)
              .select('symbol, bucket, avg, currency')
              .eq('asset_type', assetType)
              .in('symbol', symbols)
              .lt('bucket', fromIsoSeries)
              .order('bucket', { ascending: false })
              .limit(100) // Generous limit to ensure we get at least one per symbol
            
            if (data && data.length > 0) {
              // Group by symbol and take the most recent (first due to desc order)
              const bySymbol = new Map<string, any>()
              for (const row of data) {
                if (!bySymbol.has(row.symbol)) bySymbol.set(row.symbol, row)
              }
              
              for (const asset of assets) {
                const r = bySymbol.get(asset.meta.symbol)
                if (r) {
                  const base = Number(r.avg || 0)
                  if (base > 0) {
                    const curr = (r.currency || 'USD').toUpperCase()
                    let pricePrimary = base
                    if (curr !== primaryCurr) {
                      const fxPts = await getFxDailySeries(curr, primaryCurr, r.bucket, r.bucket)
                      const fxVal = Array.from(fxPts.values())[0]
                      if (typeof fxVal === 'number' && fxVal > 0) pricePrimary = base * fxVal
                      else continue
                    }
                    if (asset.meta.assetType === 'commodity') pricePrimary = pricePrimary / COMMODITY_UNITS.GRAMS_PER_TROY_OUNCE
                    guaranteedPriorPrices.set(asset.key, { t: new Date(r.bucket).getTime(), p: pricePrimary })
                  }
                }
              }
            }
          } catch {}
        }
        
        // Handle forex assets (no batch needed, FX series already optimized)
        for (const { key: k, meta } of forexAssets) {
          try {
              const fromCurr = String((meta.symbol || '').toUpperCase()).endsWith('USD')
                ? String(meta.symbol).toUpperCase().replace('USD', '')
                : String(meta.symbol || '').slice(0, 3).toUpperCase()
              const pts: Array<{ t: number; p: number }> = []
              if (fromCurr === primaryCurr) {
                // Price per unit in primary is 1
                const times = buildBuckets(fromAdj, to, stepAdj).map(b => new Date(b).getTime())
                for (const t of times) pts.push({ t, p: 1 })
              } else {
                const fxMinMap = await getFxMinuteSeries(fromCurr, primaryCurr, fromIsoSeries, toIso)
                const fxHourlyMap = await getFxHourlySeries(fromCurr, primaryCurr, fromIsoSeries, toIso)
                const fxDayMap = await getFxDailySeries(fromCurr, primaryCurr, fromIsoSeries, toIso)
                const fxMinTimes = Array.from(fxMinMap.keys()).sort((a, b) => a - b)
                const fxHourlyTimes = Array.from(fxHourlyMap.keys()).sort((a, b) => a - b)
                const fxDayTimes = Array.from(fxDayMap.keys()).sort((a, b) => a - b)

                const tolMin = stepAdj === '1m' ? TIME.FOUR_MINUTES : TIME.SIX_MINUTES
                const tolHourly = TIME.TWO_HOURS
                const tolDay = TIME.FORTY_EIGHT_HOURS

                let liveFxRate: number | null = null
                if (fxMinTimes.length === 0 && fxHourlyTimes.length === 0 && fxDayTimes.length === 0) {
                  try {
                    const { CurrencyService } = await import('@/services/currencyService')
                    const currencyService = CurrencyService.getInstance()
                    liveFxRate = await currencyService.convertCurrency(1, fromCurr, primaryCurr)
                  } catch {}
                }

                const bucketTimes = buildBuckets(fromAdj, to, stepAdj).map(b => new Date(b).getTime())
                for (const bucketTime of bucketTimes) {
                  let rate = 0

                  if (fxMinTimes.length > 0) {
                    const nearest = findNearestFxTime(fxMinTimes, bucketTime, tolMin)
                    if (nearest !== null) {
                      const v = fxMinMap.get(nearest)
                      if (typeof v === 'number' && v > 0) rate = v
                    }
                  }
                  if (!(rate > 0) && fxHourlyTimes.length > 0) {
                    const nearest = findNearestFxTime(
                      fxHourlyTimes,
                      bucketTime,
                      stepAdj === '1m' ? undefined : tolHourly,
                      stepAdj === '1m' ? '1m' : undefined
                    )
                    if (nearest !== null) {
                      const v = fxHourlyMap.get(nearest)
                      if (typeof v === 'number' && v > 0) rate = v
                    }
                  }
                  if (!(rate > 0) && fxDayTimes.length > 0) {
                    const nearest = findNearestFxTime(
                      fxDayTimes,
                      bucketTime,
                      stepAdj === '1m' ? undefined : tolDay,
                      stepAdj === '1m' ? '1m' : undefined
                    )
                    if (nearest !== null) {
                      const v = fxDayMap.get(nearest)
                      if (typeof v === 'number' && v > 0) rate = v
                    }
                  }

                  if (!(rate > 0)) {
                    if (fxMinTimes.length > 0) {
                      const nearestAny = findNearestFxTime(fxMinTimes, bucketTime)
                      if (nearestAny !== null) {
                        const v = fxMinMap.get(nearestAny)
                        if (typeof v === 'number' && v > 0) rate = v
                      }
                    } else if (fxHourlyTimes.length > 0) {
                      const nearestAny = findNearestFxTime(fxHourlyTimes, bucketTime)
                      if (nearestAny !== null) {
                        const v = fxHourlyMap.get(nearestAny)
                        if (typeof v === 'number' && v > 0) rate = v
                      }
                    } else if (fxDayTimes.length > 0) {
                      const nearestAny = findNearestFxTime(fxDayTimes, bucketTime)
                      if (nearestAny !== null) {
                        const v = fxDayMap.get(nearestAny)
                        if (typeof v === 'number' && v > 0) rate = v
                      }
                    } else if (liveFxRate && liveFxRate > 0) {
                      rate = liveFxRate
                    }
                  }

                  if (rate > 0) {
                    pts.push({ t: bucketTime, p: rate })
                  }
                }
              }
              perAssetSeries.push({ key: k, points: pts })
          } catch {}
        }
        
        // PHASE 5: Batch load for each asset type
        for (const [assetType, assets] of assetsByType.entries()) {
          try {
            const symbols = assets.map(a => a.meta.symbol)
            const batchResults = stepAdj === '1m'
              ? await priceRepository.loadMinuteBatch(assetType, symbols, fromIsoSeries, toIso)
              : await priceRepository.loadTenMinuteBatch(assetType, symbols, fromIsoSeries, toIso)
            
            // Process each asset from batch results
            for (const { key: k, meta } of assets) {
              try {
                let rows = batchResults.get(meta.symbol) || []
                // NOTE: Fallback removed - minute data doesn't exist for full 24h window due to rollup retention
            const curr = (rows.find(x => x.currency)?.currency || 'USD').toUpperCase()
            const pts: Array<{ t: number; p: number }> = []
                // Prepend guaranteed prior price if available (for first bucket forward-fill)
                const priorPrice = guaranteedPriorPrices.get(k)
                if (priorPrice) pts.push(priorPrice)
            let kept = 0
            // Build FX per asset (coalesced/cached under the hood)
            const useFx = curr !== primaryCurr
                const fxMinPts = useFx ? await getFxMinuteSeries(curr, primaryCurr, fromIsoSeries, toIso) : null
            const fxHourPts = useFx ? await getFxHourlySeries(curr, primaryCurr, fromIsoSeries, toIso) : null
            const fxDayPts = useFx ? await getFxDailySeries(curr, primaryCurr, addDays(new Date(fromIsoSeries), -3).toISOString(), toIso) : null
            const fxMinTimes = fxMinPts ? Array.from(fxMinPts.keys()).sort((a, b) => a - b) : []
            const fxHourTimes = fxHourPts ? Array.from(fxHourPts.keys()).sort((a, b) => a - b) : []
            const fxDayTimes = fxDayPts ? Array.from(fxDayPts.keys()).sort((a, b) => a - b) : []
            const tolMin = stepAdj === '1m' ? TIME.FOUR_MINUTES : TIME.SIX_MINUTES
            const tolDay = TIME.FORTY_EIGHT_HOURS
            for (const r of rows) {
              const base = Number(r.avg || 0)
              if (!(base > 0)) continue
              let pricePrimary = base
              if (useFx) {
                const rt = new Date(r.bucket).getTime()
                let fNum = 0
                // Try minute FX within tolerance first
                if (fxMinTimes.length > 0) {
                  const nearest = findNearestFxTime(fxMinTimes, rt, tolMin)
                  if (nearest !== null) {
                    const v = fxMinPts!.get(nearest)
                    if (typeof v === 'number' && v > 0) fNum = v
                  }
                }
                if (!(fNum > 0) && fxHourTimes.length > 0) {
                  const nearestHour = findNearestFxTime(fxHourTimes, rt, TIME.TWO_HOURS)
                  const hourlyRate = nearestHour !== null ? fxHourPts?.get(nearestHour) : undefined
                  if (typeof hourlyRate === 'number' && hourlyRate > 0) fNum = hourlyRate
                }
                // Fallback to nearest daily FX within wide tolerance
                if (!(fNum > 0) && fxDayTimes.length > 0) {
                  const nearestDay = findNearestFxTime(fxDayTimes, rt, tolDay)
                  if (nearestDay !== null) {
                    const v = fxDayPts!.get(nearestDay)
                    if (typeof v === 'number' && v > 0) fNum = v
                  }
                }
                // Absolute nearest fallback to avoid dropping entire early window if retention pruned minute FX
                if (!(fNum > 0)) {
                  if (fxMinTimes.length > 0) {
                    const nearestAny = findNearestFxTime(fxMinTimes, rt)
                    if (nearestAny !== null) {
                      const v = fxMinPts!.get(nearestAny)
                      if (typeof v === 'number' && v > 0) fNum = v
                    }
                  } else if (fxDayTimes.length > 0) {
                    const nearestAny = findNearestFxTime(fxDayTimes, rt)
                    if (nearestAny !== null) {
                      const v = fxDayPts!.get(nearestAny)
                      if (typeof v === 'number' && v > 0) fNum = v
                    }
                  }
                }
                if (fNum > 0) pricePrimary = base * fNum
                else { continue }
              }
              if (meta.assetType === 'commodity') pricePrimary = pricePrimary / COMMODITY_UNITS.GRAMS_PER_TROY_OUNCE
              pts.push({ t: new Date(r.bucket).getTime(), p: pricePrimary })
              kept++
            }
            perAssetSeries.push({ key: k, points: pts })
              } catch {}
            }
          } catch {}
        }
      } else {
        await Promise.all(Array.from(assetMetaByKey.entries()).map(async ([k, meta]) => {
        try {
          // Determine which table to query based on step size
          // 1m: use minute table (last 25 hours)
          // 10m: use 10-minute rollup table (last ~3 days)
          // 1h, 4h: use hourly table (last 100 days)
          // 1d, 1w: use daily table (forever)
          const useHourlyTable = (stepAdj === '1h' || stepAdj === '4h')

          if (false) {
            const fxFromIso = fromIso
            const rows = await priceRepository.loadMinute(meta.assetType, meta.symbol, fromIso, toIso)
            const fxPts = await getFxMinuteSeries((rows.find(r => r.currency)?.currency || 'USD').toUpperCase(), primaryCurr, fxFromIso, toIso)
            const fxTimes = Array.from(fxPts.keys()).sort((a, b) => a - b)
            const pts: Array<{ t: number; p: number }> = []
            const curr = (rows.find(x => x.currency)?.currency || 'USD').toUpperCase()
            const tol = (stepAdj === '1m') ? TIME.FOUR_MINUTES : ((stepAdj === '10m') ? TIME.FIVE_MINUTES : TIME.THIRTY_MINUTES)
            let kept = 0, droppedNoFx = 0
            for (const r of rows) {
              const base = Number(r.avg || 0)
              if (!(base > 0)) continue
              let pricePrimary = base
              if (curr !== primaryCurr) {
                const rt = new Date(r.bucket).getTime()
                // Use binary search to find closest within tolerance
                const nearestTime = findNearestFxTime(fxTimes, rt, tol)
                let fValAny = 0
                if (nearestTime !== null) {
                  if ((nearestTime as number) >= 0) {
                    const safeTime = nearestTime as number
                    fValAny = fxPts.get(safeTime) ?? 0
                  }
                }
                const fNum = (typeof fValAny === 'number' && fValAny > 0) ? (fValAny as number) : 0
                if (fNum > 0) pricePrimary = base * fNum
                else { droppedNoFx++; continue } // require FX within tolerance
              }
              // Commodity: convert oz -> gram
              if (meta.assetType === 'commodity') pricePrimary = pricePrimary / COMMODITY_UNITS.GRAMS_PER_TROY_OUNCE
              pts.push({ t: new Date(r.bucket).getTime(), p: pricePrimary })
              kept++
            }
            perAssetSeries.push({ key: k, points: pts })
          } else if (false) {
            const fxFromIso = fromIso
            const rows = await priceRepository.loadTenMinute(meta.assetType, meta.symbol, fromIso, toIso)
            // Prefer daily FX for 10m buckets to avoid heavy minute FX
            const fxPts = await getFxDailySeries((rows.find(r => r.currency)?.currency || 'USD').toUpperCase(), primaryCurr, fxFromIso, toIso)
            const fxTimes = Array.from(fxPts.keys()).sort((a, b) => a - b)
            const pts: Array<{ t: number; p: number }> = []
            const curr = (rows.find(x => x.currency)?.currency || 'USD').toUpperCase()
            const tol = TIME.FORTY_EIGHT_HOURS // 48h tolerance similar to hourly
            let kept = 0, droppedNoFx = 0
            for (const r of rows) {
              const base = Number(r.avg || 0)
              if (!(base > 0)) continue
              let pricePrimary = base
              if (curr !== primaryCurr) {
                const rt = new Date(r.bucket).getTime()
                const nearestTime = findNearestFxTime(fxTimes, rt, tol)
                let fValAny = 0
                if (nearestTime !== null) {
                  if ((nearestTime as number) >= 0) {
                    const safeTime = nearestTime as number
                    fValAny = fxPts.get(safeTime) ?? 0
                  }
                }
                const fNum = (typeof fValAny === 'number' && fValAny > 0) ? (fValAny as number) : 0
                if (fNum > 0) pricePrimary = base * fNum
                else { droppedNoFx++; continue }
              }
              if (meta.assetType === 'commodity') pricePrimary = pricePrimary / COMMODITY_UNITS.GRAMS_PER_TROY_OUNCE
              pts.push({ t: new Date(r.bucket).getTime(), p: pricePrimary })
              kept++
            }
            perAssetSeries.push({ key: k, points: pts })
            // no debug logging in production
          } else if (useHourlyTable) {
            // Special handling for forex: derive price from FX directly (no asset price table needed)
            if (meta.assetType === 'forex') {
              const fromCurr = String((meta.symbol || '').toUpperCase()).endsWith('USD')
                ? String(meta.symbol).toUpperCase().replace('USD', '')
                : String(meta.symbol || '').slice(0, 3).toUpperCase()
              const pts: Array<{ t: number; p: number }> = []
              if (fromCurr === primaryCurr) {
                // Price per unit in primary is 1
                const times = buildBuckets(fromAdj, to, stepAdj).map(b => new Date(b).getTime())
                for (const t of times) pts.push({ t, p: 1 })
              } else {
                const fxMap = await getFxDailySeries(fromCurr, primaryCurr, fromIsoSeries, toIso)
                const times = Array.from(fxMap.keys()).sort((a, b) => a - b)
                for (const t of times) {
                  const v = fxMap.get(t)
                  if (typeof v === 'number' && v > 0) pts.push({ t, p: v })
                }
              }
              perAssetSeries.push({ key: k, points: pts })
              return
            }
            const rows = await priceRepository.loadHourly(meta.assetType, meta.symbol, fromIsoSeries, toIso)
            // Use daily FX series for hourly asset data (FX doesn't change dramatically hour-to-hour)
            const fxPts = await getFxDailySeries((rows.find(r => r.currency)?.currency || 'USD').toUpperCase(), primaryCurr, fromIsoSeries, toIso)
            const fxTimes = Array.from(fxPts.keys()).sort((a, b) => a - b)
            const pts: Array<{ t: number; p: number }> = []
            const curr = (rows.find(x => x.currency)?.currency || 'USD').toUpperCase()
            const tol = TIME.FORTY_EIGHT_HOURS // 48 hours tolerance to handle current day without FX rollup
            let kept = 0, droppedNoFx = 0
            for (const r of rows) {
              const base = Number(r.avg || 0)
              if (!(base > 0)) continue
              let pricePrimary = base
              if (curr !== primaryCurr) {
                const rt = new Date(r.bucket).getTime()
                let nearest = findNearestFxTime(fxTimes, rt, tol)
                if (nearest === null && fxTimes.length > 0) {
                  // Absolute nearest fallback to avoid under-valued historical buckets
                  nearest = findNearestFxTime(fxTimes, rt)
                }
                const fEff = (nearest !== null) ? fxPts.get(nearest) : undefined
                if (typeof fEff === 'number' && fEff > 0) {
                  pricePrimary = base * fEff
                } else { droppedNoFx++; continue }
              }
              if (meta.assetType === 'commodity') pricePrimary = pricePrimary / COMMODITY_UNITS.GRAMS_PER_TROY_OUNCE
              pts.push({ t: new Date(r.bucket).getTime(), p: pricePrimary })
              kept++
            }
            perAssetSeries.push({ key: k, points: pts })
          } else {
            // Special handling for forex: derive price from FX directly (no asset price table needed)
            if (meta.assetType === 'forex') {
              const fromCurr = String((meta.symbol || '').toUpperCase()).endsWith('USD')
                ? String(meta.symbol).toUpperCase().replace('USD', '')
                : String(meta.symbol || '').slice(0, 3).toUpperCase()
              const pts: Array<{ t: number; p: number }> = []
              if (fromCurr === primaryCurr) {
                // Price per unit in primary is 1
                const times = buildBuckets(fromAdj, to, stepAdj).map(b => new Date(b).getTime())
                for (const t of times) pts.push({ t, p: 1 })
              } else {
                const fxMap = await getFxDailySeries(fromCurr, primaryCurr, fromIso, toIso)
                const times = Array.from(fxMap.keys()).sort((a, b) => a - b)
                for (const t of times) {
                  const v = fxMap.get(t)
                  if (typeof v === 'number' && v > 0) pts.push({ t, p: v })
                }
              }
              perAssetSeries.push({ key: k, points: pts })
              return
            }
            
            const rows = await priceRepository.loadDaily(meta.assetType, meta.symbol, fromIsoSeries, toIso)
            const fxPts = await getFxDailySeries((rows.find(r => r.currency)?.currency || 'USD').toUpperCase(), primaryCurr, fromIsoSeries, toIso)
            const fxTimes = Array.from(fxPts.keys()).sort((a, b) => a - b)
            const pts: Array<{ t: number; p: number }> = []
            const curr = (rows.find(x => x.currency)?.currency || 'USD').toUpperCase()
            let kept = 0, droppedNoFx = 0
            for (const r of rows) {
              const base = Number(r.avg || 0)
              if (!(base > 0)) continue
              let pricePrimary = base
              if (curr !== primaryCurr) {
                const rt = new Date(r.bucket).getTime()
                const tol = TIME.FORTY_EIGHT_HOURS // wide tolerance for daily alignment
                let nearest = findNearestFxTime(fxTimes, rt, tol)
                if (nearest === null && fxTimes.length > 0) {
                  // Absolute nearest fallback
                  nearest = findNearestFxTime(fxTimes, rt)
                }
                const fEff = (nearest !== null) ? fxPts.get(nearest) : undefined
                if (typeof fEff === 'number' && fEff > 0) pricePrimary = base * fEff
                else { droppedNoFx++; continue }
              }
              if (meta.assetType === 'commodity') pricePrimary = pricePrimary / COMMODITY_UNITS.GRAMS_PER_TROY_OUNCE
              pts.push({ t: new Date(r.bucket).getTime(), p: pricePrimary })
              kept++
            }
            perAssetSeries.push({ key: k, points: pts })
            // no debug logging in production
          }
        } catch {
          // skip asset on error
        }
      }))
      }
      } // End of inline fetching (else block)

      // Build bucketed net worth using last-known price at or before bucket time (forward-fill within range)
      const points: SeriesPoint[] = []
      // Sort per asset points; compute only values that occur within each bucket (no forward-fill)
      for (const s of perAssetSeries) s.points.sort((a, b) => a.t - b.t)

      // Compute non-investment baseline per bucket end
      const baselineObj = await buildNonInvestmentBaselinePerBucket(buckets, stepAdj, fromIso, toIso)
      let srcInBucket = 0, srcPrior = 0, srcNone = 0
      // Canonical store-based "now" values for last bucket alignment
      const storeInvAumNow = invs.reduce((s: number, a: any) => s + Number(a.current_balance_fiat || 0), 0)
      const storeNonInvNow = Number(nonInvestmentBaseline.value || 0)


      // Prepare per-asset cursors and units
      const eventCursors = new Map<string, number>()
      const unitsByAsset = new Map<string, number>()
      for (const s of perAssetSeries) {
        eventCursors.set(s.key, 0)
        unitsByAsset.set(s.key, startUnitsByAsset.get(s.key) || 0)
      }
      // Ensure we also include keys that have events but no price series yet
      for (const k of eventsByAsset.keys()) {
        if (!eventCursors.has(k)) {
          eventCursors.set(k, 0)
          unitsByAsset.set(k, startUnitsByAsset.get(k) || 0)
        }
      }

      // Track first bucket for baseline alignment (only for daily+ resolution)
      const isFirstBucket = (idx: number) => idx === 0
      
      for (let idx = 0; idx < buckets.length; idx++) {
        const b = buckets[idx]
        const bt = new Date(b).getTime()
        const isPastBucket = bt < nowMs
        const isLastBucket = (b === buckets[buckets.length - 1])
        const nextBt = (() => {
          const date = new Date(b)
          if (stepAdj === '1m') return addMinutes(date, 1).getTime()
          if (stepAdj === '10m') return addMinutes(date, 10).getTime()
          if (stepAdj === '1h') return addHours(date, 1).getTime()
          if (stepAdj === '4h') return addHours(date, 4).getTime()
          if (stepAdj === '1d') return addDays(date, 1).getTime()
          return addDays(date, 7).getTime()
        })()
        // Apply unit events up to bucket end
        for (const [k, evs] of eventsByAsset.entries()) {
          let idx = eventCursors.get(k) || 0
          while (idx < evs.length && evs[idx].t < nextBt) {
            unitsByAsset.set(k, (unitsByAsset.get(k) || 0) + evs[idx].d)
            idx++
          }
          eventCursors.set(k, idx)
        }

        // Sum AUM from units * price
        let aum = 0

        for (const s of perAssetSeries) {
          // Determine effective price in this bucket
          let pEff: number | null = null
          for (let i = s.points.length - 1; i >= 0; i--) {
            const t = s.points[i].t
            if (t >= bt && t < nextBt) { pEff = s.points[i].p; break }
            if (t < bt) break
          }
          if ((pEff == null || !(pEff > 0)) && isPastBucket) {
            let prior: number | null = null
            for (let i = s.points.length - 1; i >= 0; i--) {
              if (s.points[i].t <= bt) { prior = s.points[i].p; break }
            }
            if (prior && prior > 0) pEff = prior
          }
          
          const units = unitsByAsset.get(s.key) || 0
          // If still missing and this is the very first bucket in a minutes range, try to use the last known price BEFORE the window
          if (pEff == null && (stepAdj === '1m' || stepAdj === '10m') && isFirstBucket(idx)) {
            let prior: number | null = null
            for (let i = s.points.length - 1; i >= 0; i--) {
              if (s.points[i].t < bt) { prior = s.points[i].p; break }
            }
            if (prior && prior > 0) pEff = prior
          }
          // Use already declared units variable from line 1711
          if (typeof pEff === 'number' && pEff > 0) {
            const aumContribution = pEff * units
            aum += aumContribution
          }
          if (typeof pEff === 'number' && pEff > 0) {
            if (pEff === s.points.find(pt => pt.t >= bt && pt.t < nextBt)?.p) srcInBucket++
            else srcPrior++
          } else srcNone++
        }
        // If before first recorded transaction, omit value to avoid stretching scale
        const baselineEff = baselineObj.baselines[points.length] ?? 0
        let total = (firstDataMs !== null && bt < firstDataMs) ? null : (baselineEff + aum)
        
        // Adjust first bucket investment baseline (for hourly/daily+ resolution)
        // This ensures net worth delta matches Net Income calculation
        if (isFirstBucket(idx) && (stepAdj === '1h' || stepAdj === '4h' || stepAdj === '1d') && total !== null && investmentBaselineRef.value !== null) {
          total = baselineEff + investmentBaselineRef.value
        }
        
        if (isLastBucket) {
          // Snap last bucket to canonical store values for consistency across UI
          total = (firstDataMs !== null && bt < firstDataMs) ? null : (storeNonInvNow + storeInvAumNow)
        }

        points.push({ t: b, v: total })
      }
      // Note: Delta calculation moved to buildSeries wrapper to ensure it runs even with cached data
      return points
    } catch (e) {
      error.value = e instanceof Error ? e.message : 'Failed to load real-time net worth'
      return []
    } finally {
      loading.value = false
    }
  }

  // Investment series function (internal - accepts shared data)
  const _buildInvestmentSeriesInternal = async (range: RealtimeRange, sharedData?: RawAssetData): Promise<SeriesPoint[]> => {
      loading.value = true
      error.value = null
      try {
        const { from, step } = rangeWindow(range)
        // CRITICAL: Ensure account types are loaded before filtering investment accounts
        await ensureAccountTypes()
        // ensure first tx date (not used directly here)
        await ensureFirstTxDate()
        // Earliest creation among ALL accounts (for consistency with net worth chart)
        let earliestAccMs: number | null = (() => {
          let min = Infinity
          for (const a of accounts.value) {
            const t = a && a.created_at ? new Date(a.created_at).getTime() : NaN
            if (Number.isFinite(t)) min = Math.min(min, t)
          }
          return Number.isFinite(min) ? min : null
        })()
        if (earliestAccMs == null) {
          try {
            const { data: accRow } = await supabase
              .from('accounts')
              .select('created_at')
              .eq('is_active', true)
              .order('created_at', { ascending: true })
              .limit(1)
            if (accRow && accRow.length > 0) {
              const t = new Date(accRow[0].created_at).getTime()
              if (Number.isFinite(t)) earliestAccMs = t
            }
          } catch {}
        }
        // For All-time, always use daily buckets regardless of actual data span
        const stepAdj = (range === 'All-time') ? '1d' : step
        
        // IMPORTANT: For price data, use the ACTUAL chart range (from/to)
        // NOT clamped to earliest account date - we only fetch what we need to display
        // The baseline calculation will handle the full history internally
        
        // Normalize timestamps for the CHART RANGE ONLY (same as shared data fetch)
        let fromNormalized: Date
        let toNormalized: Date
        const now = new Date()
        switch (stepAdj) {
          case '1m':
            fromNormalized = normalizeToMinute(from) // Use 'from' NOT clamped
            toNormalized = normalizeToMinute(now)  // Use now to avoid timezone shifts
            break
          case '10m':
            fromNormalized = normalizeTo10Minute(from)
            toNormalized = normalizeTo10Minute(now)
            break
          case '1h':
          case '4h':
            fromNormalized = normalizeToHour(from)
            toNormalized = normalizeToHour(now)
            break
          case '1d':
          case '1w':
            fromNormalized = normalizeToDayUTC(from)
            toNormalized = normalizeToDayUTC(now)  // Use now to ensure toNormalized >= fromNormalized
            break
          default:
            fromNormalized = from
            toNormalized = now
        }
        
        const fromIso = fromNormalized.toISOString()
        const toIso = toNormalized.toISOString()
        
        // For baseline calculation, we still need to know the earliest account date
        const firstDataMs = earliestAccMs ?? null
        const fromAdj = (firstDataMs !== null) ? new Date(Math.max(from.getTime(), firstDataMs)) : from

        // Re-normalize fromAdj after clamping to ensure buckets align with resolution boundaries
        let fromAdjNormalized: Date
        switch (stepAdj) {
          case '1m':
            fromAdjNormalized = normalizeToMinute(fromAdj)
            break
          case '10m':
            fromAdjNormalized = normalizeTo10Minute(fromAdj)
            break
          case '1h':
          case '4h':
            fromAdjNormalized = normalizeToHour(fromAdj)
            break
          case '1d':
          case '1w':
            fromAdjNormalized = normalizeToDayUTC(fromAdj)
            break
          default:
            fromAdjNormalized = fromAdj
        }

        // Extend series window by one step for ALL resolutions to allow
        // the first bucket to forward-fill from the immediately prior price
        const fromIsoSeries = fromIsoWithBuffer(fromNormalized, stepAdj)
        const buckets = buildBuckets(fromAdjNormalized, toNormalized, stepAdj)

        const invs = investmentAccounts.value
        const primaryCurr = String(primary.value || 'USD').toUpperCase()
        const nowMs = Date.now()

        // Build historical units by asset using transactions
        const isInvCat = (c: string | null) => !!c && ['stocks','crypto','commodities','forex'].includes(c)
        const catById = (id?: string | null): string | null => {
          if (!id) return null
          const a = accounts.value.find(x => x.id === id)
          if (!a) return null
          const t = accountTypes.value.find(tt => tt.id === a.account_type_id)
          return t?.category || a.account_type?.category || null
        }

        type TxRowUnits = { created_at: string; transaction_type: 'inflow'|'outflow'|'transfer'|'investment'; from_account_id: string | null; to_account_id: string | null; asset_quantity: number | null }
        const txsUnits = await fetchTransactionsPaginated(fromIso, toIso) as TxRowUnits[]

        type AssetKeyStr = string
        const keyForAccount = (a: any): AssetKeyStr | null => {
          const k = toAssetKeyForAccount(a)
          return k ? `${k.assetType}|${k.symbol}` : null
        }

        const eventsByAsset = new Map<AssetKeyStr, Array<{ t: number; d: number }>>()
        const deltaSinceFromByAccount = new Map<string, number>()
        const invAccountsAll = invs.slice()

        for (const tRow of txsUnits) {
          const qty = Number(tRow.asset_quantity || 0)
          if (!qty) continue
          const when = new Date(tRow.created_at).getTime()
          const fromCat = catById(tRow.from_account_id)
          const toCat = catById(tRow.to_account_id)

          // For inflow/outflow, determine delta based on transaction type, not account position
          // Inflow: assets entering from_account_id should be positive
          // Outflow: assets leaving from_account_id should be negative
          const isInflow = tRow.transaction_type === 'inflow'
          const isOutflow = tRow.transaction_type === 'outflow'

          if (isInvCat(fromCat) && tRow.from_account_id) {
            const acc = invAccountsAll.find(a => a.id === tRow.from_account_id)
            if (acc) {
              const k = keyForAccount(acc)
              if (k) {
                // Determine delta based on transaction type
                let delta = -qty // default: assets leaving (transfer/investment sell)
                if (isInflow) delta = +qty // inflow: assets entering
                // outflow already -qty
                
                if (!eventsByAsset.has(k)) eventsByAsset.set(k, [])
                eventsByAsset.get(k)!.push({ t: when, d: delta })
                deltaSinceFromByAccount.set(acc.id, (deltaSinceFromByAccount.get(acc.id) || 0) + delta)
              }
            }
          }
          if (isInvCat(toCat) && tRow.to_account_id) {
            const acc = invAccountsAll.find(a => a.id === tRow.to_account_id)
            if (acc) {
              const k = keyForAccount(acc)
              if (k) {
                // Determine delta based on transaction type
                let delta = +qty // default: assets arriving (transfer/investment buy)
                if (isOutflow) delta = -qty // outflow to an account is negative (shouldn't happen normally)
                // inflow to an account already +qty
                
                if (!eventsByAsset.has(k)) eventsByAsset.set(k, [])
                eventsByAsset.get(k)!.push({ t: when, d: delta })
                deltaSinceFromByAccount.set(acc.id, (deltaSinceFromByAccount.get(acc.id) || 0) + delta)
              }
            }
          }
        }

        const startUnitsByAsset = new Map<AssetKeyStr, number>()
        for (const a of invAccountsAll) {
          const k = keyForAccount(a)
          if (!k) continue
          const createdAtMs = a.created_at ? new Date(a.created_at).getTime() : -Infinity
          const fromMs = new Date(fromIso).getTime()
          const nowUnits = Number(a.current_balance || 0)

          if (createdAtMs >= fromMs) {
            const unitsAtCreation = nowUnits - (deltaSinceFromByAccount.get(a.id) || 0)
            if (!eventsByAsset.has(k)) eventsByAsset.set(k, [])
            eventsByAsset.get(k)!.push({ t: createdAtMs, d: unitsAtCreation })
            if (!startUnitsByAsset.has(k)) startUnitsByAsset.set(k, 0)
          } else {
            const unitsAtStart = nowUnits - (deltaSinceFromByAccount.get(a.id) || 0)
            startUnitsByAsset.set(k, (startUnitsByAsset.get(k) || 0) + unitsAtStart)
          }
        }

        // Asset universe from accounts + events
        const assetMetaByKey = new Map<AssetKeyStr, { assetType: 'stock'|'crypto'|'commodity'|'forex'; symbol: string }>()
        for (const a of invAccountsAll) {
          const k = toAssetKeyForAccount(a)
          if (k) assetMetaByKey.set(`${k.assetType}|${k.symbol}`, k)
        }
        for (const k of eventsByAsset.keys()) {
          if (!assetMetaByKey.has(k)) {
            const [type, symbol] = k.split('|')
            assetMetaByKey.set(k, { assetType: type as "crypto" | "forex" | "stock" | "commodity", symbol })
          }
        }

        // If no assets at all, return zeros
        if (assetMetaByKey.size === 0) {
          return buckets.map(b => ({ t: b, v: 0 }))
        }

        // PHASE 5: Use shared data if provided, otherwise fetch inline
        let perAssetSeries: Array<{ key: string; points: Array<{ t: number; p: number }> }> = []
        // @ts-expect-error - variable assigned but not used yet, kept for future enhancement
        let assetMetaByKeyToUse = assetMetaByKey

        if (sharedData) {
          // PHASE 5: Use pre-fetched shared data (all resolutions now supported)
          perAssetSeries = sharedData.perAssetSeries
          assetMetaByKeyToUse = sharedData.assetMetaByKey
        } else {
          // Fetch inline (fallback only when shared data not provided)
          const useMinuteTable = (stepAdj === '1m')
          const useTenMinTable = (stepAdj === '10m')
          
          // PHASE 5: Batch fetch "last price before window" for buildInvestmentSeries
          const guaranteedPriorMap = new Map<string, { t: number; p: number }>()
        
          if (useMinuteTable || useTenMinTable) {
          const table = useMinuteTable ? 'price_history_minute' : 'price_history_10min'
          const assetsByType = new Map<string, Array<{ key: string; meta: { assetType: string; symbol: string } }>>()
          
          for (const [k, meta] of assetMetaByKey.entries()) {
            if (!assetsByType.has(meta.assetType)) assetsByType.set(meta.assetType, [])
            assetsByType.get(meta.assetType)!.push({ key: k, meta })
          }
          
          for (const [assetType, assets] of assetsByType.entries()) {
            try {
              const symbols = assets.map(a => a.meta.symbol)
              
              const { data } = await supabase
                .from(table)
                .select('symbol, bucket, avg, currency')
                .eq('asset_type', assetType)
                .in('symbol', symbols)
                .lt('bucket', fromIsoSeries)
                .order('bucket', { ascending: false })
                .limit(100)
              
              if (data && data.length > 0) {
                const bySymbol = new Map<string, any>()
                for (const row of data) {
                  if (!bySymbol.has(row.symbol)) bySymbol.set(row.symbol, row)
                }
                
                for (const asset of assets) {
                  const r = bySymbol.get(asset.meta.symbol)
                  if (r) {
                    const base = Number(r.avg || 0)
                    if (base > 0) {
                      const curr = (r.currency || 'USD').toUpperCase()
                      let pricePrimary = base
                      if (curr !== primaryCurr) {
                        const fxPts = await getFxDailySeries(curr, primaryCurr, r.bucket, r.bucket)
                        const fxVal = Array.from(fxPts.values())[0]
                        if (typeof fxVal === 'number' && fxVal > 0) pricePrimary = base * fxVal
                        else continue
                      }
                      if (asset.meta.assetType === 'commodity') pricePrimary = pricePrimary / COMMODITY_UNITS.GRAMS_PER_TROY_OUNCE
                      guaranteedPriorMap.set(asset.key, { t: new Date(r.bucket).getTime(), p: pricePrimary })
                    }
                  }
                }
              }
            } catch {}
          }
          }
        
        await Promise.all(Array.from(assetMetaByKey.entries()).map(async ([k, meta]) => {
          try {
            // Determine which table to query based on step size
            const useMinuteTable = (stepAdj === '1m')
            const useTenMinTable = (stepAdj === '10m')
            const useHourlyTable = (stepAdj === '1h' || stepAdj === '4h')
              
              // Get guaranteed prior from batch results
              const guaranteedPrior = guaranteedPriorMap.get(k) || null

            if (useMinuteTable) {
                const rows = await priceRepository.loadMinute(meta.assetType, meta.symbol, fromIsoSeries, toIso)
                const fxPts = await getFxMinuteSeries((rows.find(r => r.currency)?.currency || 'USD').toUpperCase(), primaryCurr, fromIsoSeries, toIso)
              const fxTimes = Array.from(fxPts.keys()).sort((a, b) => a - b)
              const pts: Array<{ t: number; p: number }> = []
                if (guaranteedPrior) pts.push(guaranteedPrior)
              const curr = (rows.find(x => x.currency)?.currency || 'USD').toUpperCase()
              const tol = (stepAdj === '1m') ? TIME.FOUR_MINUTES : ((stepAdj === '10m') ? TIME.FIVE_MINUTES : TIME.THIRTY_MINUTES)
              for (const r of rows) {
                const base = Number(r.avg || 0)
                if (!(base > 0)) continue
                let pricePrimary = base
                if (curr !== primaryCurr) {
                  const rt = new Date(r.bucket).getTime()
                  const nearest = findNearestFxTime(fxTimes, rt, tol)
                  const fEff = (nearest !== null) ? fxPts.get(nearest) : undefined
                  if (typeof fEff === 'number' && fEff > 0) pricePrimary = base * fEff
                  else { continue }
                }
                if (meta.assetType === 'commodity') pricePrimary = pricePrimary / COMMODITY_UNITS.GRAMS_PER_TROY_OUNCE
                pts.push({ t: new Date(r.bucket).getTime(), p: pricePrimary })
              }
              perAssetSeries.push({ key: k, points: pts })
            } else if (useTenMinTable) {
              // ✅ Use cached 10-minute data via priceRepository
              const rows = await priceRepository.loadTenMinute(meta.assetType, meta.symbol, fromIsoSeries, toIso)
              const curr = (rows.find(x => x.currency)?.currency || 'USD').toUpperCase()
              const pts: Array<{ t: number; p: number }> = []
              if (guaranteedPrior) pts.push(guaranteedPrior)
              const useFx = curr !== primaryCurr
              const fxMinPts = useFx ? await getFxMinuteSeries(curr, primaryCurr, fromIsoSeries, toIso) : null
              const fxDayPts = useFx ? await getFxDailySeries(curr, primaryCurr, fromIsoSeries, toIso) : null
              const fxMinTimes = fxMinPts ? Array.from(fxMinPts.keys()).sort((a, b) => a - b) : []
              const fxDayTimes = fxDayPts ? Array.from(fxDayPts.keys()).sort((a, b) => a - b) : []
              const tolMin = TIME.SIX_MINUTES
              const tolDay = TIME.FORTY_EIGHT_HOURS
              for (const r of rows) {
                const base = Number(r.avg || 0)
                if (!(base > 0)) continue
                let pricePrimary = base
                if (useFx) {
                  const rt = new Date(r.bucket).getTime()
                  let fNum = 0
                  if (fxMinTimes.length > 0) {
                    const nearest = findNearestFxTime(fxMinTimes, rt, tolMin)
                    if (nearest !== null) {
                      const v = fxMinPts!.get(nearest)
                      if (typeof v === 'number' && v > 0) fNum = v
                    }
                  }
                  if (!(fNum > 0) && fxDayTimes.length > 0) {
                    const nearestDay = findNearestFxTime(fxDayTimes, rt, tolDay)
                    if (nearestDay !== null) {
                      const v = fxDayPts!.get(nearestDay)
                      if (typeof v === 'number' && v > 0) fNum = v
                    }
                  }
                  if (!(fNum > 0)) {
                    if (fxMinTimes.length > 0) {
                      const nearestAny = findNearestFxTime(fxMinTimes, rt)
                      if (nearestAny !== null) {
                        const v = fxMinPts!.get(nearestAny)
                        if (typeof v === 'number' && v > 0) fNum = v
                      }
                    } else if (fxDayTimes.length > 0) {
                      const nearestAny = findNearestFxTime(fxDayTimes, rt)
                      if (nearestAny !== null) {
                        const v = fxDayPts!.get(nearestAny)
                        if (typeof v === 'number' && v > 0) fNum = v
                      }
                    }
                  }
                  if (fNum > 0) pricePrimary = base * fNum
                  else { continue }
                }
                if (meta.assetType === 'commodity') pricePrimary = pricePrimary / COMMODITY_UNITS.GRAMS_PER_TROY_OUNCE
                pts.push({ t: new Date(r.bucket).getTime(), p: pricePrimary })
              }
              perAssetSeries.push({ key: k, points: pts })
            } else if (useHourlyTable) {
              const rows = await priceRepository.loadHourly(meta.assetType, meta.symbol, fromIsoSeries, toIso)
              // Use daily FX series for hourly asset data (FX doesn't change dramatically hour-to-hour)
              const fxPts = await getFxDailySeries((rows.find(r => r.currency)?.currency || 'USD').toUpperCase(), primaryCurr, fromIsoSeries, toIso)
              const fxTimes = Array.from(fxPts.keys()).sort((a, b) => a - b)
              const pts: Array<{ t: number; p: number }> = []
              const curr = (rows.find(x => x.currency)?.currency || 'USD').toUpperCase()
              const tol = TIME.FORTY_EIGHT_HOURS // 48 hours tolerance to handle current day without FX rollup
              for (const r of rows) {
                const base = Number(r.avg || 0)
                if (!(base > 0)) continue
                let pricePrimary = base
                if (curr !== primaryCurr) {
                  const rt = new Date(r.bucket).getTime()
                  const nearest = findNearestFxTime(fxTimes, rt, tol)
                  const fEff = (nearest !== null) ? fxPts.get(nearest) : undefined
                  if (typeof fEff === 'number' && fEff > 0) pricePrimary = base * fEff
                  else { continue }
                }
                if (meta.assetType === 'commodity') pricePrimary = pricePrimary / COMMODITY_UNITS.GRAMS_PER_TROY_OUNCE
                pts.push({ t: new Date(r.bucket).getTime(), p: pricePrimary })
              }
              perAssetSeries.push({ key: k, points: pts })
            } else {
              // ✅ Use cached daily data via priceRepository
              const rows = await priceRepository.loadDaily(meta.assetType, meta.symbol, fromIso, toIso)
              const fxPts = await getFxDailySeries((rows.find(r => r.currency)?.currency || 'USD').toUpperCase(), primaryCurr, fromIso, toIso)
              const fxTimes = Array.from(fxPts.keys()).sort((a, b) => a - b)
              const pts: Array<{ t: number; p: number }> = []
              const curr = (rows.find(x => x.currency)?.currency || 'USD').toUpperCase()
              for (const r of rows) {
                const base = Number(r.avg || 0)
                if (!(base > 0)) continue
                let pricePrimary = base
                if (curr !== primaryCurr) {
                  const rt = new Date(r.bucket).getTime()
                  const tol = TIME.FIVE_MINUTES
                  const nearest = findNearestFxTime(fxTimes, rt, tol)
                  const fEff = (nearest !== null) ? fxPts.get(nearest) : undefined
                  if (typeof fEff === 'number' && fEff > 0) pricePrimary = base * fEff
                  else { continue }
                }
                if (meta.assetType === 'commodity') pricePrimary = pricePrimary / COMMODITY_UNITS.GRAMS_PER_TROY_OUNCE
                pts.push({ t: new Date(r.bucket).getTime(), p: pricePrimary })
              }
              perAssetSeries.push({ key: k, points: pts })
              // no debug logging in production
            }
          } catch {
            // skip asset on error
          }
        }))
        } // End of inline fetching (else block)

        for (const s of perAssetSeries) s.points.sort((a, b) => a.t - b.t)

        const points: SeriesPoint[] = []
        let srcInBucket = 0, srcPrior = 0, srcNone = 0
        const storeInvAumNow = invs.reduce((s: number, a: any) => s + Number(a.current_balance_fiat || 0), 0)

        // Prepare event cursors and units map
        const eventCursors = new Map<string, number>()
        const unitsByAsset = new Map<string, number>()
        for (const s of perAssetSeries) {
          eventCursors.set(s.key, 0)
          unitsByAsset.set(s.key, startUnitsByAsset.get(s.key) || 0)
        }
        for (const k of eventsByAsset.keys()) {
          if (!eventCursors.has(k)) {
            eventCursors.set(k, 0)
            unitsByAsset.set(k, startUnitsByAsset.get(k) || 0)
          }
        }

        for (const b of buckets) {
          const bt = new Date(b).getTime()
          const isPastBucket = bt < nowMs
          const isLastBucket = (b === buckets[buckets.length - 1])
          const nextBt = (() => {
            const date = new Date(b)
            if (stepAdj === '1m') return addMinutes(date, 1).getTime()
            if (stepAdj === '10m') return addMinutes(date, 10).getTime()
            if (stepAdj === '1h') return addHours(date, 1).getTime()
            if (stepAdj === '4h') return addHours(date, 4).getTime()
            if (stepAdj === '1d') return addDays(date, 1).getTime()
            return addDays(date, 7).getTime()
          })()

          // Apply unit events before bucket end
          for (const [k, evs] of eventsByAsset.entries()) {
            let idx = eventCursors.get(k) || 0
            while (idx < evs.length && evs[idx].t < nextBt) {
              unitsByAsset.set(k, (unitsByAsset.get(k) || 0) + evs[idx].d)
              idx++
            }
            eventCursors.set(k, idx)
          }

          // Sum AUM = Σ units(t) × price(t)
          let aum = 0
          for (const s of perAssetSeries) {
            let pEff: number | null = null
            for (let i = s.points.length - 1; i >= 0; i--) {
              const t = s.points[i].t
              if (t >= bt && t < nextBt) { pEff = s.points[i].p; break }
              if (t < bt) break
            }
            if ((pEff == null || !(pEff > 0)) && isPastBucket) {
              let prior: number | null = null
              for (let i = s.points.length - 1; i >= 0; i--) {
                if (s.points[i].t <= bt) { prior = s.points[i].p; break }
              }
              if (prior && prior > 0) pEff = prior
            }
            const units = unitsByAsset.get(s.key) || 0
            if (typeof pEff === 'number' && pEff > 0) aum += pEff * units
            if (typeof pEff === 'number' && pEff > 0) {
              if (pEff === s.points.find(pt => pt.t >= bt && pt.t < nextBt)?.p) srcInBucket++
              else srcPrior++
            } else srcNone++
          }
          let total = (firstDataMs !== null && bt < firstDataMs) ? null : aum
          if (isLastBucket) {
            total = (firstDataMs !== null && bt < firstDataMs) ? null : storeInvAumNow
          }
          points.push({ t: b, v: total })
        }
        
        // Store first non-null point as canonical baseline for net worth alignment
        const firstPoint = points.find(p => p.v !== null && typeof p.v === 'number')
        if (firstPoint && typeof firstPoint.v === 'number') {
          investmentBaselineRef.value = firstPoint.v
        }
        
        return points
      } catch (e) {
        error.value = e instanceof Error ? e.message : 'Failed to load investment real-time series'
        return []
      } finally {
        loading.value = false
      }
    }
  
  // Public API: Use realtime store for caching and deduplication
  const buildSeries = async (range: RealtimeRange): Promise<SeriesPoint[]> => {
    try {
      const data = await realtimeStore.loadRangeData(
        range as RealtimeRangeKey,
        async (r, sharedData) => {
          const points = await _buildSeriesInternal(r, sharedData)
          return { points, baseline: investmentBaselineRef.value }
        },
        async (r, sharedData) => {
          const points = await _buildInvestmentSeriesInternal(r, sharedData)
          return { points, baseline: investmentBaselineRef.value }
        },
        async (r) => {
          // PHASE 5: Fetch shared raw asset data ONCE for both net worth and investment calculations
          const { from, to, step } = rangeWindow(r)
          // CRITICAL: Ensure account types are loaded before filtering investment accounts
          await ensureAccountTypes()
          await ensureFirstTxDate()
          
          // Get earliest account
          let earliestAccMs: number | null = (() => {
            let min = Infinity
            for (const a of accounts.value) {
              const t = a && a.created_at ? new Date(a.created_at).getTime() : NaN
              if (Number.isFinite(t)) min = Math.min(min, t)
            }
            return Number.isFinite(min) ? min : null
          })()
          
          if (earliestAccMs == null) {
            try {
              const { data: accRow } = await supabase
                .from('accounts')
                .select('created_at')
                .eq('is_active', true)
                .order('created_at', { ascending: true })
                .limit(1)
              if (accRow && accRow.length > 0) {
                const t = new Date(accRow[0].created_at).getTime()
                if (Number.isFinite(t)) earliestAccMs = t
              }
            } catch {}
          }
          
  // // const firstDataMs = earliestAccMs ?? null
          const stepAdj = step // Use the resolution from rangeWindow
          
          // IMPORTANT: For price data, use the ACTUAL chart range (from/to)
          // NOT clamped to earliest account date - we only fetch what we need to display
          // The baseline calculation will handle the full history internally
          
          // Normalize timestamps for the CHART RANGE ONLY
          let fromNormalized: Date
          let toNormalized: Date
          switch (stepAdj) {
            case '1m':
              fromNormalized = normalizeToMinute(from) // Use 'from' NOT 'fromAdj'
              toNormalized = normalizeToMinute(to)
              break
            case '10m':
              fromNormalized = normalizeTo10Minute(from)
              toNormalized = normalizeTo10Minute(to)
              break
            case '1h':
            case '4h':
              fromNormalized = normalizeToHour(from)
              toNormalized = normalizeToHour(to)
              break
            case '1d':
            case '1w':
              fromNormalized = normalizeToDayUTC(from)
              toNormalized = normalizeToDayUTC(to)
              break
            default:
              fromNormalized = from
              toNormalized = to
          }
          
          const fromIso = fromNormalized.toISOString()
          const toIso = toNormalized.toISOString()
          
          // CRITICAL: Wait for accounts to be loaded before proceeding
          // This prevents race conditions where the realtime store tries to fetch data
          // before the accounts are populated from the database
          if (!accounts.value || accounts.value.length === 0) {
            // Wait a bit for accounts to load (they should be fetched on mount)
            await new Promise(resolve => setTimeout(resolve, 100))
            
            // If still empty after waiting, return empty data
            if (!accounts.value || accounts.value.length === 0) {
              return { perAssetSeries: [], assetMetaByKey: new Map() }
            }
          }
          
          // CRITICAL FIX: Verify accountTypes is loaded before filtering investment accounts
          // This prevents the race condition where invs=[] due to missing account type data
          if (accountTypes.value.length === 0) {
            console.warn('[useNetWorthRealtime] accountTypes not loaded in shared data fetch, attempting reload')
            await ensureAccountTypes()
            
            // If still empty after ensure, log error and invalidate any cached data
            if (accountTypes.value.length === 0) {
              console.error('[useNetWorthRealtime] Failed to load accountTypes - investment accounts will be excluded!')
              // Invalidate this range's cache to force recompute on next call
              realtimeStore.invalidateCache(r as RealtimeRangeKey)
            }
          }
          
          // Get investment accounts - filter directly from accounts to avoid timing issues
          const invs = accounts.value.filter((a: any) => {
            const t = accountTypes.value.find(tt => tt.id === a.account_type_id)
            const cat = t?.category || a.account_type?.category || null
            return cat && ['stocks','crypto','commodities','forex'].includes(cat)
          })
          
          // Log warning if we have accounts but no investment accounts (might indicate filtering issue)
          if (accounts.value.length > 0 && invs.length === 0 && accountTypes.value.length === 0) {
            console.warn('[useNetWorthRealtime] No investment accounts found but accountTypes still empty - this is likely a race condition!')
          }
          
          // CRITICAL FIX: Fetch ALL transactions from earliest account creation
          // Not just the window, because we need full history to calculate starting units correctly
          // Reuse earliestAccMs that was already calculated above (line 2194)
          const txFromIso = earliestAccMs !== null ? new Date(earliestAccMs).toISOString() : fromIso
          
          // Get transactions from earliest account (not just window)
          const txKey = `units|${txFromIso}|${toIso}`
          let txsUnits: any[]
          if (txWindowCache.has(txKey)) {
            txsUnits = txWindowCache.get(txKey)!
          } else {
            txsUnits = await fetchTransactionsPaginated(txFromIso, toIso)
            txWindowCache.set(txKey, txsUnits)
          }
          
          // Fetch raw asset data ONCE
          return await _fetchRawAssetData(r, fromIso, toIso, stepAdj as Resolution, invs, txsUnits)
        }
      )
      
      // Update local baseline from cached data
      if (data.baselineValue !== null) {
        investmentBaselineRef.value = data.baselineValue
      }

      // Calculate delta for change indicator (runs whether data is cached or fresh)
      if (range === '1D') {
        last1DExactDeltaRef.value = calculateDelta(data.netWorthPoints)
      } else {
        last1DExactDeltaRef.value = null
      }

      return data.netWorthPoints
    } catch (e) {
      error.value = e instanceof Error ? e.message : 'Failed to load net worth series'
      return []
    }
  }
  
  // Public API: Investment series (also uses realtime store)
  const buildInvestmentSeries = async (range: RealtimeRange): Promise<SeriesPoint[]> => {
    try {
      const data = await realtimeStore.loadRangeData(
        range as RealtimeRangeKey,
        async (r, sharedData) => {
          const points = await _buildSeriesInternal(r, sharedData)
          return { points, baseline: investmentBaselineRef.value }
        },
        async (r, sharedData) => {
          const points = await _buildInvestmentSeriesInternal(r, sharedData)
          return { points, baseline: investmentBaselineRef.value }
        },
        async (r) => {
          // Same shared data fetch as buildSeries
          const { from, to, step } = rangeWindow(r)
          // CRITICAL: Ensure account types are loaded before filtering investment accounts
          await ensureAccountTypes()
          await ensureFirstTxDate()
          
          let earliestAccMs: number | null = (() => {
            let min = Infinity
            for (const a of accounts.value) {
              const t = a && a.created_at ? new Date(a.created_at).getTime() : NaN
              if (Number.isFinite(t)) min = Math.min(min, t)
            }
            return Number.isFinite(min) ? min : null
          })()
          
          if (earliestAccMs == null) {
            try {
              const { data: accRow } = await supabase
                .from('accounts')
                .select('created_at')
                .eq('is_active', true)
                .order('created_at', { ascending: true })
                .limit(1)
              if (accRow && accRow.length > 0) {
                const t = new Date(accRow[0].created_at).getTime()
                if (Number.isFinite(t)) earliestAccMs = t
              }
            } catch {}
          }
          
  // // const firstDataMs = earliestAccMs ?? null
          const stepAdj = step
          
          let fromNormalized: Date
          let toNormalized: Date
          switch (stepAdj) {
            case '1m':
              fromNormalized = normalizeToMinute(from)
              toNormalized = normalizeToMinute(to)
              break
            case '10m':
              fromNormalized = normalizeTo10Minute(from)
              toNormalized = normalizeTo10Minute(to)
              break
            case '1h':
            case '4h':
              fromNormalized = normalizeToHour(from)
              toNormalized = normalizeToHour(to)
              break
            case '1d':
            case '1w':
              fromNormalized = normalizeToDayUTC(from)
              toNormalized = normalizeToDayUTC(to)
              break
            default:
              fromNormalized = from
              toNormalized = to
          }
          
          const fromIso = fromNormalized.toISOString()
          const toIso = toNormalized.toISOString()
          
          // CRITICAL: Wait for accounts to be loaded before proceeding
          if (!accounts.value || accounts.value.length === 0) {
            await new Promise(resolve => setTimeout(resolve, 100))
            
            if (!accounts.value || accounts.value.length === 0) {
              return { perAssetSeries: [], assetMetaByKey: new Map() }
            }
          }
          
          // CRITICAL FIX: Verify accountTypes is loaded before filtering investment accounts (same fix as net worth)
          if (accountTypes.value.length === 0) {
            console.warn('[useNetWorthRealtime] accountTypes not loaded in investment series shared data fetch, attempting reload')
            await ensureAccountTypes()
            
            if (accountTypes.value.length === 0) {
              console.error('[useNetWorthRealtime] Failed to load accountTypes in investment series - investment accounts will be excluded!')
              realtimeStore.invalidateCache(r as RealtimeRangeKey)
            }
          }
          
          // Get investment accounts - filter directly from accounts to avoid timing issues
          const invs = accounts.value.filter((a: any) => {
            const t = accountTypes.value.find(tt => tt.id === a.account_type_id)
            const cat = t?.category || a.account_type?.category || null
            return cat && ['stocks','crypto','commodities','forex'].includes(cat)
          })
          
          // Log warning if filtering issue detected
          if (accounts.value.length > 0 && invs.length === 0 && accountTypes.value.length === 0) {
            console.warn('[useNetWorthRealtime] Investment series: No investment accounts found but accountTypes still empty!')
          }
          
          // CRITICAL FIX: Fetch ALL transactions from earliest account creation
          // Not just the window, because we need full history to calculate starting units correctly
          // Reuse earliestAccMs that was already calculated above (line 2323)
          const txFromIso = earliestAccMs !== null ? new Date(earliestAccMs).toISOString() : fromIso
          
          const txKey = `units|${txFromIso}|${toIso}`
          let txsUnits: any[]
          if (txWindowCache.has(txKey)) {
            txsUnits = txWindowCache.get(txKey)!
          } else {
            txsUnits = await fetchTransactionsPaginated(txFromIso, toIso)
            txWindowCache.set(txKey, txsUnits)
          }
          
          return await _fetchRawAssetData(r, fromIso, toIso, stepAdj as Resolution, invs, txsUnits)
        }
      )
      
      if (data.baselineValue !== null) {
        investmentBaselineRef.value = data.baselineValue
      }
      
      return data.investmentPoints
    } catch (e) {
      error.value = e instanceof Error ? e.message : 'Failed to load investment series'
      return []
    }
  }
  
  /**
   * Build monthly overview series: one data point per day of the month
   * - First day: 00:00:01 local time (first available value)
   * - Other days: 23:59:59 local time (last available value, day-end)
   * - Current day: returns null (to be replaced with live value)
   */
  const buildMonthlyOverviewSeries = async (year: number, month: number): Promise<SeriesPoint[]> => {
    try {
      loading.value = true
      error.value = null

      await ensureAccountTypes()

      // Get current user ID for data isolation
      const { useAuthStore } = await import('@/stores/auth')
      const auth = useAuthStore()
      const userId = auth.user?.id
      if (!userId) {
        console.warn('[NetWorth] No user authenticated, returning empty data')
        loading.value = false
        return []
      }

      const primaryCurr = String(userPrimaryCurrency.value || 'USD').toUpperCase()
      
      // CRITICAL: Pre-warm daily price cache for all investment accounts for this month
      // This ensures we have fresh data from price_history_daily before calculating
      const monthStartIso = new Date(Date.UTC(year, month, 1, 0, 0, 0)).toISOString()
      const monthEndIso = new Date(Date.UTC(year, month + 1, 0, 23, 59, 59)).toISOString()
      
      // Collect all unique symbols needed
      const cryptoSymbols = new Set<string>()
      const stockSymbols = new Set<string>()
      const commoditySymbols = new Set<string>()
      const forexSymbols = new Set<string>()
      
      for (const acc of accounts.value) {
        const t = accountTypes.value.find(tt => tt.id === acc.account_type_id)
        const cat = t?.category
        if (!cat) continue
        
        if (cat === 'crypto' && acc.asset_symbol) {
          cryptoSymbols.add(String(acc.asset_symbol).toLowerCase())
        } else if (cat === 'stocks' && acc.asset_symbol) {
          stockSymbols.add(String(acc.asset_symbol).toUpperCase())
        } else if (cat === 'commodities' && acc.currency_code) {
          commoditySymbols.add(String(acc.currency_code).toUpperCase())
        } else if (cat === 'forex' && acc.currency_code) {
          forexSymbols.add(String(acc.currency_code).toUpperCase())
        }
      }
      
      // Batch load daily prices for all assets
      const preloadPromises: Promise<any>[] = []
      if (cryptoSymbols.size > 0) {
        preloadPromises.push(priceRepository.loadDailyBatch('crypto', Array.from(cryptoSymbols), monthStartIso, monthEndIso))
      }
      if (stockSymbols.size > 0) {
        preloadPromises.push(priceRepository.loadDailyBatch('stock', Array.from(stockSymbols), monthStartIso, monthEndIso))
      }
      if (commoditySymbols.size > 0) {
        preloadPromises.push(priceRepository.loadDailyBatch('commodity', Array.from(commoditySymbols), monthStartIso, monthEndIso))
      }
      if (forexSymbols.size > 0) {
        preloadPromises.push(priceRepository.loadDailyBatch('forex', Array.from(forexSymbols), monthStartIso, monthEndIso))
      }
      
      await Promise.all(preloadPromises)

      // Generate day timestamps for the entire month
      // Use local time, not UTC, so charts update at midnight local time
      const daysInMonth = new Date(year, month + 1, 0).getDate()
      const today = new Date()
      const isCurrentMonth = today.getFullYear() === year && today.getMonth() === month
      const currentDayOfMonth = isCurrentMonth ? today.getDate() : daysInMonth

      // Cache key includes day-of-month so it auto-refreshes after local midnight
      const cacheKey = `${year}-${month}-${isCurrentMonth ? currentDayOfMonth : daysInMonth}`
      const cached = monthlyOverviewCache.get(cacheKey)
      if (cached && (Date.now() - cached.fetchedAt < CACHE_TTL.MONTHLY_DATA)) {
        loading.value = false
        return cached.points
      }

      // Determine earliest day to start showing data (avoid phantom data before accounts existed)
      let earliestDayInMonth = 1
      const firstAccountDate = await metadataStore.getFirstAccountDate()
      if (firstAccountDate) {
        const firstAccYear = firstAccountDate.getFullYear()
        const firstAccMonth = firstAccountDate.getMonth()
        const firstAccDay = firstAccountDate.getDate()

        // If first account was created in this month/year, start from that day
        if (firstAccYear === year && firstAccMonth === month) {
          earliestDayInMonth = firstAccDay
        }
        // If first account was created after this month, skip entire month (return empty)
        else if (firstAccYear > year || (firstAccYear === year && firstAccMonth > month)) {
          loading.value = false
          const emptyResult: SeriesPoint[] = []
          monthlyOverviewCache.set(cacheKey, { points: emptyResult, fetchedAt: Date.now() })
          return emptyResult
        }
      }

      // Always show full month (future days in current month will have null values)
      const lastDayToShow = daysInMonth

      const dayBuckets: Array<{ dayNum: number; timestamp: Date; isoString: string }> = []
      for (let day = earliestDayInMonth; day <= lastDayToShow; day++) {
        let timestamp: Date

        // For today specifically, use current time (NOW) to capture current balances
        if (isCurrentMonth && day === currentDayOfMonth) {
          timestamp = new Date() // Use current time for today
        } else if (day === earliestDayInMonth) {
          // First day shown: 00:00:01 local time
          timestamp = new Date(year, month, day, 0, 0, 1)
        } else {
          // Other days: 23:59:59 local time (end of day)
          timestamp = new Date(year, month, day, 23, 59, 59)
        }
        dayBuckets.push({
          dayNum: day,
          timestamp,
          isoString: timestamp.toISOString()
        })
      }

      // Optimize: Only query transactions within the month (plus a small buffer before for boundary cases)
      // We'll work backwards from current account balances instead of replaying all history
      const monthStart = new Date(year, month, 1, 0, 0, 0)
      const monthEnd = new Date(year, month + 1, 0, 23, 59, 59)

      // Load transactions from month start (or first account date if later)
      const fetchFromDate = firstAccountDate && firstAccountDate > monthStart ? firstAccountDate : monthStart

      // Fetch transactions with pagination (monthly overview needs all transaction fields)
      const fetchFromIso = fetchFromDate.toISOString()
      const monthEndIsoLocal = monthEnd.toISOString()
      const allRows: any[] = []
      let offset = 0
      let hasMore = true
      const chunkSize = 1000

      while (hasMore) {
        const { data, error } = await supabase
          .from('transactions')
          .select('id, user_id, date, transaction_type, from_account_id, to_account_id, amount_encrypted, fiat_amount_encrypted, asset_quantity_encrypted, payee_encrypted, memo_encrypted, created_at, updated_at')
          .eq('user_id', userId)
          .gte('created_at', fetchFromIso)
          .lte('created_at', monthEndIsoLocal)
          .order('created_at', { ascending: true })
          .range(offset, offset + chunkSize - 1)

        if (error) {
          console.error('[useNetWorthRealtime] Failed to fetch monthly transactions:', error)
          break
        }

        const rows = data || []
        if (rows.length === 0) {
          hasMore = false
        } else {
          allRows.push(...rows)
          hasMore = rows.length === chunkSize
          offset += chunkSize
        }
      }

      // Decrypt transactions
      let allTransactions = allRows
      if (allRows.length > 0) {
        try {
          const fieldsToDecrypt: EncryptableField[] = ['amount', 'fiat_amount', 'asset_quantity', 'payee']
          allTransactions = await encryption.decryptBatch(
            allRows as unknown as Record<string, unknown>[],
            fieldsToDecrypt,
            userId
          ) as unknown as typeof allRows
        } catch (e) {
          console.error('[Encryption] Failed to decrypt monthly transactions, falling back to plaintext:', e)
        }
      }

      // Identify investment vs non-investment accounts
      const invSet = new Set(['stocks', 'crypto', 'commodities', 'forex'])
      const invAccountIds = new Set<string>()
      const nonInvAccountIds = new Set<string>()
      for (const a of accounts.value) {
        const t = accountTypes.value.find(tt => tt.id === a.account_type_id)
        const cat = t?.category || a.account_type?.category
        if (cat && invSet.has(cat)) {
          invAccountIds.add(a.id)
        } else {
          nonInvAccountIds.add(a.id)
        }
      }

      // Build investment account metadata
      const invAccounts = accounts.value.filter(a => invAccountIds.has(a.id))
      const assetMetaMap = new Map<string, { assetType: 'stock'|'crypto'|'commodity'|'forex'; symbol: string }>()
      
      const keyForAccount = (a: any): string | null => {
        const t = accountTypes.value.find(tt => tt.id === a.account_type_id)
        const cat = t?.category
        if (!cat) return null
        
        let assetType: 'stock'|'crypto'|'commodity'|'forex' | null = null
        let symbol = ''
        
        if (cat === 'stocks') {
          assetType = 'stock'
          symbol = String(a.asset_symbol || '').toUpperCase()
        } else if (cat === 'crypto') {
          assetType = 'crypto'
          // Crypto uses CoinGecko IDs (lowercase) NOT uppercased symbols
          symbol = String(a.asset_symbol || a.currency_code || '').toLowerCase()
        } else if (cat === 'commodities') {
          assetType = 'commodity'
          symbol = String(a.currency_code || '').toUpperCase()
        } else if (cat === 'forex') {
          assetType = 'forex'
          symbol = String(a.currency_code || '').toUpperCase()
        }
        
        if (!assetType || !symbol) return null
        const key = `${assetType}|${symbol}`
        assetMetaMap.set(key, { assetType, symbol })
        return key
      }

      // Build asset keys for all investment accounts
      const accountToAssetKey = new Map<string, string>()
      for (const a of invAccounts) {
        const key = keyForAccount(a)
        if (key) accountToAssetKey.set(a.id, key)
      }

      // PERF: Pre-warm FX cache for the entire month in parallel
      // Most assets are USD-priced, so pre-fetch USD->primaryCurr for all day buckets
      if (primaryCurr !== 'USD') {
        const fxDates = dayBuckets
          .filter(b => !isCurrentMonth || b.dayNum <= currentDayOfMonth)
          .map(b => b.timestamp.toISOString().split('T')[0] + 'T00:00:00.000Z')
        const uniqueFxDates = [...new Set(fxDates)]
        // Fire all FX lookups in parallel to warm the cache
        await Promise.all(uniqueFxDates.map(d => getFxDailySeries('USD', primaryCurr, d, d)))
      }

      // PERF: Process ALL days in PARALLEL for maximum performance
      const processDayBucket = async (bucket: typeof dayBuckets[0]): Promise<SeriesPoint> => {
        // Skip future days in current month (but NOT today - we want to calculate today's value)
        if (isCurrentMonth && bucket.dayNum > currentDayOfMonth) {
          return { t: bucket.isoString, v: null }
        }

        // Day-level FX cache (avoids repeated lookups per asset within same day)
        const dayFxCache = new Map<string, number | null>()
        const getDayFxRate = async (fromCurr: string, toCurr: string, priceBucket: string): Promise<number | null> => {
          if (fromCurr === toCurr) return 1
          const fxKey = `${fromCurr}->${toCurr}@${priceBucket}`
          if (dayFxCache.has(fxKey)) {
            return dayFxCache.get(fxKey) ?? null
          }

          // Try to get FX for the price bucket's date
          let fxPts = await getFxDailySeries(fromCurr, toCurr, priceBucket, priceBucket)
          let fxVal = Array.from(fxPts.values())[0]

          // If no FX data for this date (common when price bucket is "today UTC" and FX hasn't been published yet),
          // use previous day's FX rate. Daily FX rates are published at end of UTC day, so "today" won't exist
          // until after midnight UTC. Using yesterday's rate is standard practice for intraday conversions.
          if (!(typeof fxVal === 'number' && fxVal > 0)) {
            const priceBucketDate = new Date(priceBucket)
            const prevDay = new Date(priceBucketDate.getTime() - 24 * 60 * 60 * 1000)
            const prevDayIso = prevDay.toISOString()
            fxPts = await getFxDailySeries(fromCurr, toCurr, prevDayIso, prevDayIso)
            fxVal = Array.from(fxPts.values())[0]
          }

          const rate = (typeof fxVal === 'number' && fxVal > 0) ? fxVal : null
          dayFxCache.set(fxKey, rate)
          return rate
        }

        // Calculate non-investment balance by working BACKWARDS from current balances
        let nonInvBalance = 0
        for (const a of accounts.value) {
          if (nonInvAccountIds.has(a.id)) {
            nonInvBalance += Number(a.current_balance || 0)
          }
        }

        // Subtract net deltas from transactions AFTER this bucket timestamp
        for (const tx of allTransactions) {
          const txTime = new Date(tx.created_at).getTime()
          if (txTime <= bucket.timestamp.getTime()) continue

          const fromId = tx.from_account_id
          const toId = tx.to_account_id
          const fromNonInv = !!(fromId && nonInvAccountIds.has(fromId))
          const toNonInv = !!(toId && nonInvAccountIds.has(toId))
          const fromInv = !!(fromId && invAccountIds.has(fromId))
          const toInv = !!(toId && invAccountIds.has(toId))

          const amtFiat = (typeof tx.fiat_amount === 'number' && tx.fiat_amount > 0)
            ? Number(tx.fiat_amount)
            : ((tx.currency_code && tx.currency_code.toUpperCase() === primaryCurr && typeof tx.amount === 'number') ? Number(tx.amount) : 0)

          if (!(amtFiat > 0)) continue

          let delta = 0
          switch (tx.transaction_type) {
            case 'inflow':
              if (fromNonInv) delta -= amtFiat
              break
            case 'outflow':
              if (fromNonInv) delta += amtFiat
              break
            case 'transfer':
              if (fromNonInv && toInv) delta += amtFiat
              else if (fromInv && toNonInv) delta -= amtFiat
              break
            case 'investment':
              if (fromNonInv && toInv) delta += amtFiat
              else if (fromInv && toNonInv) delta -= amtFiat
              else if (fromNonInv && !toId) {
                if (typeof tx.asset_quantity === 'number') {
                  if (tx.asset_quantity > 0) delta += amtFiat
                  else if (tx.asset_quantity < 0) delta -= amtFiat
                }
              }
              break
          }
          nonInvBalance += delta
        }

        // Calculate investment positions
        let investmentsValue = 0
        const bucketIso = bucket.timestamp.toISOString()
        const isTodayBucket = isCurrentMonth && bucket.dayNum === currentDayOfMonth

        // Pre-calculate units for all accounts (sync)
        type AssetTask = { acc: typeof invAccounts[0]; unitsAtBucket: number; meta: { assetType: string; symbol: string } }
        const assetTasks: AssetTask[] = []

        for (const acc of invAccounts) {
          const assetKey = accountToAssetKey.get(acc.id)
          if (!assetKey) continue
          const nowUnits = Number(acc.current_balance || 0)
          if (nowUnits === 0) continue

          let deltaAfterBucket = 0
          for (const tx of allTransactions) {
            const txTime = new Date(tx.created_at).getTime()
            if (txTime <= bucket.timestamp.getTime()) continue
            const fromId = tx.from_account_id
            const toId = tx.to_account_id
            const qty = typeof tx.asset_quantity === 'number' ? tx.asset_quantity : 0
            if (toId === acc.id && qty !== 0) deltaAfterBucket += qty
            if (fromId === acc.id && qty !== 0) deltaAfterBucket -= qty
          }

          const unitsAtBucket = nowUnits - deltaAfterBucket
          if (unitsAtBucket === 0) continue
          const meta = assetMetaMap.get(assetKey)
          if (!meta) continue
          assetTasks.push({ acc, unitsAtBucket, meta })
        }

        // Fetch all prices in PARALLEL within this day
        const getPriceWithCascade = async (meta: { assetType: string; symbol: string }): Promise<{ result: any; source: string }> => {
          if (isTodayBucket) {
            let result = await getLastPriceBefore('price_history_10min', meta.assetType, meta.symbol, bucketIso)
            if (result) return { result, source: '10min' }
            result = await getLastPriceBefore('price_history_hourly', meta.assetType, meta.symbol, bucketIso)
            if (result) return { result, source: 'hourly' }
            result = await getLastPriceBefore('price_history_daily', meta.assetType, meta.symbol, bucketIso)
            if (result) return { result, source: 'daily' }
          } else {
            let result = await getLastPriceBefore('price_history_hourly', meta.assetType, meta.symbol, bucketIso)
            if (result) return { result, source: 'hourly' }
            result = await getLastPriceBefore('price_history_daily', meta.assetType, meta.symbol, bucketIso)
            if (result) return { result, source: 'daily' }
          }
          return { result: null, source: '' }
        }

        const priceResults = await Promise.all(assetTasks.map(task => getPriceWithCascade(task.meta)))

        // Process results with cached FX rates
        for (let i = 0; i < assetTasks.length; i++) {
          const { unitsAtBucket, meta } = assetTasks[i]
          const { result: priceResult } = priceResults[i]

          if (priceResult) {
            const base = priceResult.avg
            const curr = (priceResult.currency || 'USD').toUpperCase()
            let priceInPrimary = base

            if (curr !== primaryCurr) {
              const fxRate = await getDayFxRate(curr, primaryCurr, priceResult.bucket)
              if (fxRate !== null) {
                priceInPrimary = base * fxRate
              } else {
                continue // Skip if FX conversion fails
              }
            }

            if (meta.assetType === 'commodity' && ['XAU', 'XAG', 'XPT', 'XPD'].includes(meta.symbol)) {
              const ozQuantity = unitsAtBucket / COMMODITY_UNITS.GRAMS_PER_TROY_OUNCE
              investmentsValue += ozQuantity * priceInPrimary
            } else {
              investmentsValue += unitsAtBucket * priceInPrimary
            }
          }
        }

        return { t: bucket.isoString, v: nonInvBalance + investmentsValue }
      }

      // Process ALL days in parallel
      const results = await Promise.all(dayBuckets.map(processDayBucket))

      // Store in cache before returning (reusing cacheKey from top of function)
      monthlyOverviewCache.set(cacheKey, { points: results, fetchedAt: Date.now() })

      return results
    } catch (e) {
      console.error('Error building monthly overview series:', e)
      error.value = e instanceof Error ? e.message : 'Failed to load monthly overview'
      return []
    } finally {
      loading.value = false
    }
  }

  const reset = () => {
    loading.value = false
    error.value = null
    last1DExactDeltaRef.value = null
    monthlyOverviewCache.clear()
  }

  return {
    loading: computed(() => loading.value),
    error: computed(() => error.value),
    buildSeries,
    buildInvestmentSeries,
    buildMonthlyOverviewSeries,
    last1DExactDelta: computed(() => last1DExactDeltaRef.value),
    reset
  }
}

// Export reset function for logout
export const resetNetWorthRealtime = () => {
  monthlyOverviewCache.clear()
}

/**
 * CRITICAL: Clear module-level caches before page unload
 * This prevents memory leaks when the page is reloaded.
 */
if (typeof window !== 'undefined') {
  window.addEventListener('beforeunload', () => {
    monthlyOverviewCache.clear()
  })
  window.addEventListener('pagehide', () => {
    monthlyOverviewCache.clear()
  })
}
