import { defineStore } from 'pinia'
import { TIME } from '@/constants'

export type RealtimeRangeKey = '1H' | '1D' | '1W' | '1M' | '3M' | '6M' | '1Y' | 'All-time'

/**
 * Raw data point structure from useNetWorthRealtime
 */
export interface RawSeriesPoint {
  t: string // ISO timestamp
  v: number | null // value in primary currency
}

/**
 * Chart series structure (derived from raw data)
 */
export interface ChartSeries {
  labels: string[]
  values: (number | null)[]
}

/**
 * Raw data container for a specific range
 */
export interface RawRangeData {
  netWorthPoints: RawSeriesPoint[] // Raw net worth series
  investmentPoints: RawSeriesPoint[] // Raw investment series
  baselineValue: number | null // Investment baseline for alignment
  fetchedAt: number // Timestamp when data was fetched
}

// Module-level cache Maps (not reactive, but persistent)
const rawDataByRange = new Map<RealtimeRangeKey, RawRangeData>()
const inflightRequests = new Map<RealtimeRangeKey, Promise<RawRangeData>>()
const rangeAccessOrder: RealtimeRangeKey[] = [] // Track LRU order

// LocalStorage persistence (survives tab close, unlike sessionStorage)
const STORAGE_KEY = 'finzen.realtime.cache.v1'
const STORAGE_TTL_MS = TIME.FIVE_MINUTES

// Memory limits for realtime cache
const MAX_CACHED_RANGES = 3 // Only keep 3 most recently used ranges in memory
const CACHE_TTL_BY_RANGE: Record<RealtimeRangeKey, number> = {
  '1H': TIME.MINUTE * 2,      // 1H data refreshes frequently, short TTL
  '1D': TIME.MINUTE * 5,      // 5 minutes
  '1W': TIME.MINUTE * 10,     // 10 minutes
  '1M': TIME.MINUTE * 30,     // 30 minutes
  '3M': TIME.HOUR,            // 1 hour
  '6M': TIME.HOUR * 2,        // 2 hours
  '1Y': TIME.HOUR * 4,        // 4 hours
  'All-time': TIME.HOUR * 4   // 4 hours
}

/**
 * Mark a range as recently accessed (for LRU tracking)
 */
function touchRange(range: RealtimeRangeKey): void {
  const idx = rangeAccessOrder.indexOf(range)
  if (idx > -1) {
    rangeAccessOrder.splice(idx, 1)
  }
  rangeAccessOrder.push(range) // Most recent at end
}

/**
 * Evict LRU ranges if exceeding limit
 */
function evictExcessRanges(): void {
  while (rangeAccessOrder.length > MAX_CACHED_RANGES) {
    const oldest = rangeAccessOrder.shift()
    if (oldest) {
      rawDataByRange.delete(oldest)
    }
  }
}

/**
 * Check if cached data is still valid based on TTL
 */
function isCacheValid(range: RealtimeRangeKey): boolean {
  const data = rawDataByRange.get(range)
  if (!data) return false
  
  const ttl = CACHE_TTL_BY_RANGE[range]
  const age = Date.now() - data.fetchedAt
  return age < ttl
}

/**
 * Purge expired entries from cache
 */
function purgeExpiredEntries(): void {
  const now = Date.now()
  for (const [range, data] of rawDataByRange.entries()) {
    const ttl = CACHE_TTL_BY_RANGE[range]
    if (now - data.fetchedAt > ttl) {
      rawDataByRange.delete(range)
      const idx = rangeAccessOrder.indexOf(range)
      if (idx > -1) rangeAccessOrder.splice(idx, 1)
    }
  }
}

function hydrateFromLocalStorage() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return

    const parsed = JSON.parse(raw) as {
      timestamp: number
      ranges: Record<string, RawRangeData>
    }

    if (!parsed || typeof parsed.timestamp !== 'number') return
    
    if (Date.now() - parsed.timestamp > STORAGE_TTL_MS) {
      localStorage.removeItem(STORAGE_KEY)
      return
    }

    // Restore cached data
    for (const [range, data] of Object.entries(parsed.ranges)) {
      rawDataByRange.set(range as RealtimeRangeKey, data)
    }
  } catch {}
}

function persistToLocalStorage() {
  try {
    const ranges: Record<string, RawRangeData> = {}
    for (const [range, data] of rawDataByRange.entries()) {
      ranges[range] = data
    }

    localStorage.setItem(STORAGE_KEY, JSON.stringify({
      timestamp: Date.now(),
      ranges
    }))
  } catch {}
}

// Hydrate on module load
hydrateFromLocalStorage()

export const useRealtimeStore = defineStore('realtime', {
  state: () => ({
    // Legacy: Keep for backward compatibility with existing charts
    lastSeriesByRange: new Map<RealtimeRangeKey, ChartSeries>(),
    lastInvestmentSeriesByRange: new Map<RealtimeRangeKey, ChartSeries>(),
    lastUpdatedAt: 0 as number,
    
    // New: Loading state tracking
    loadingRanges: new Set<RealtimeRangeKey>(),
    
    // Reactive trigger for cache updates
    _cacheVersion: 0
  }),
  
  getters: {
    /**
     * Get net worth chart series for a specific range
     */
    getNetWorthSeries: (state) => (range: RealtimeRangeKey): ChartSeries | null => {
      // Trigger reactivity
      state._cacheVersion

      const rawData = rawDataByRange.get(range)
      if (!rawData) return null

      return {
        labels: rawData.netWorthPoints.map(p => p.t),
        values: rawData.netWorthPoints.map(p => p.v)
      }
    },
    
    /**
     * Get investment chart series for a specific range
     */
    getInvestmentSeries: (state) => (range: RealtimeRangeKey): ChartSeries | null => {
      // Trigger reactivity
      state._cacheVersion
      
      const rawData = rawDataByRange.get(range)
      if (!rawData) return null

    return {
        labels: rawData.investmentPoints.map(p => p.t),
        values: rawData.investmentPoints.map(p => p.v)
      }
    },
    
    /**
     * Get investment baseline value for a specific range
     */
    getBaselineValue: (state) => (range: RealtimeRangeKey): number | null => {
      // Trigger reactivity
      state._cacheVersion
      
      const rawData = rawDataByRange.get(range)
      return rawData?.baselineValue ?? null
    },
    
    /**
     * Check if a range is currently loading
     */
    isRangeLoading: (state) => (range: RealtimeRangeKey): boolean => {
      return state.loadingRanges.has(range)
    },
    
    /**
     * Check if a range has cached data
     */
    hasRangeData: (state) => (range: RealtimeRangeKey): boolean => {
      // Trigger reactivity
      state._cacheVersion
      
      return rawDataByRange.has(range)
    },
    
    /**
     * Get the last fetch time for a range
     */
    getLastFetchTime: (state) => (range: RealtimeRangeKey): number | null => {
      // Trigger reactivity
      state._cacheVersion
      
      const rawData = rawDataByRange.get(range)
      return rawData?.fetchedAt ?? null
    },
    
    /**
     * Get cache statistics for debugging
     */
    cacheStats: (state) => {
      // Trigger reactivity
      state._cacheVersion
      
      let totalPoints = 0
      for (const data of rawDataByRange.values()) {
        totalPoints += data.netWorthPoints.length + data.investmentPoints.length
      }
      
      return {
        cachedRanges: rawDataByRange.size,
        maxRanges: MAX_CACHED_RANGES,
        totalPoints,
        rangeAccessOrder: [...rangeAccessOrder]
      }
    }
  },
  
  actions: {
    /**
     * Load and cache data for a specific range
     * This is the main entry point that orchestrates fetching both net worth and investment series
     */
    async loadRangeData(
      range: RealtimeRangeKey,
      buildSeriesFn: (range: RealtimeRangeKey, sharedData?: any) => Promise<{points: RawSeriesPoint[], baseline: number | null}>,
      buildInvestmentSeriesFn: (range: RealtimeRangeKey, sharedData?: any) => Promise<{points: RawSeriesPoint[], baseline: number | null}>,
      fetchSharedDataFn?: (range: RealtimeRangeKey) => Promise<any>,
      forceRefresh = false
    ): Promise<RawRangeData> {
      // Purge expired entries on every access
      purgeExpiredEntries()
      
      // Check if data is already cached, not forcing refresh, and still valid
      if (!forceRefresh) {
        const cached = rawDataByRange.get(range)
        if (cached && isCacheValid(range)) {
          touchRange(range) // Mark as accessed for LRU
          return cached
        }
      }

      // Check if request is already in-flight
      const inflight = inflightRequests.get(range)
      if (inflight) {
        return inflight
      }
      
      // Create new request and set it in-flight SYNCHRONOUSLY
      const promise = (async () => {
        try {
          this.loadingRanges.add(range)
          
          // PHASE 5: If shared data fetching function is provided, fetch ONCE and pass to both
          let sharedData: any = undefined
          if (fetchSharedDataFn) {
            sharedData = await fetchSharedDataFn(range)
          }
          
          // Fetch both series in parallel (or sequentially if using shared data)
          const [netWorthResult, investmentResult] = await Promise.all([
            buildSeriesFn(range, sharedData),
            buildInvestmentSeriesFn(range, sharedData)
          ])
          
          const data: RawRangeData = {
            netWorthPoints: netWorthResult.points,
            investmentPoints: investmentResult.points,
            baselineValue: investmentResult.baseline, // Use baseline from investment series
            fetchedAt: Date.now()
          }
          
          // Cache the data
          this.setRawData(range, data)
          
          return data
        } finally {
          this.loadingRanges.delete(range)
        }
      })()
      
      // Set in-flight promise SYNCHRONOUSLY
      inflightRequests.set(range, promise)
      
      // Clean up after completion
      promise.finally(() => {
        inflightRequests.delete(range)
      })
      
      return promise
    },
    
    /**
     * Store raw data for a specific range
     */
    setRawData(range: RealtimeRangeKey, data: RawRangeData) {
      // Purge expired entries first
      purgeExpiredEntries()
      
      rawDataByRange.set(range, data)
      touchRange(range) // Mark as most recently used
      evictExcessRanges() // Enforce MAX_CACHED_RANGES limit
      
      this._cacheVersion++
      this.lastUpdatedAt = Date.now()

      // Persist to localStorage for instant subsequent loads (survives tab close)
      persistToLocalStorage()
    },
    
    /**
     * Get raw data for a specific range (if cached and valid)
     */
    getRawData(range: RealtimeRangeKey): RawRangeData | null {
      purgeExpiredEntries()
      const data = rawDataByRange.get(range)
      if (data && isCacheValid(range)) {
        touchRange(range)
        return data
      }
      return null
    },
    
    /**
     * Check if a request is currently in-flight
     */
    getInflightRequest(range: RealtimeRangeKey): Promise<RawRangeData> | null {
      return inflightRequests.get(range) ?? null
    },
    
    /**
     * Set an in-flight request
     */
    setInflightRequest(range: RealtimeRangeKey, promise: Promise<RawRangeData>) {
      inflightRequests.set(range, promise)
      this.loadingRanges.add(range)
      
      // Clean up after completion
      promise.finally(() => {
        inflightRequests.delete(range)
        this.loadingRanges.delete(range)
      })
    },
    
    /**
     * Invalidate cache for a specific range or all ranges
     */
    invalidateCache(range?: RealtimeRangeKey) {
      if (range) {
        rawDataByRange.delete(range)
        inflightRequests.delete(range)
        this.loadingRanges.delete(range)
      } else {
        rawDataByRange.clear()
        inflightRequests.clear()
        this.loadingRanges.clear()
      }

      this._cacheVersion++

      // Update localStorage to reflect invalidation
      persistToLocalStorage()
    },
    
    /**
     * Smart invalidation: only invalidate ranges affected by a transaction/account change
     * @param affectedDate - ISO date string of the transaction/change
     */
    invalidateAffectedRanges(affectedDate?: string) {
      if (!affectedDate) {
        // No date info, invalidate all
        this.invalidateCache()
        return
      }
      
      const changeTime = new Date(affectedDate).getTime()
      const now = Date.now()
      const oneHourAgo = now - TIME.HOUR
      const oneDayAgo = now - TIME.DAY
      const oneWeekAgo = now - TIME.WEEK
      const oneMonthAgo = now - TIME.THIRTY_DAYS
      const threeMonthsAgo = now - TIME.NINETY_DAYS
      const sixMonthsAgo = now - TIME.ONE_HUNDRED_EIGHTY_DAYS
      const oneYearAgo = now - TIME.ONE_YEAR
      
      // Determine which ranges are affected based on transaction date
      const affectedRanges: RealtimeRangeKey[] = []
      
      if (changeTime >= oneHourAgo) affectedRanges.push('1H')
      if (changeTime >= oneDayAgo) affectedRanges.push('1D')
      if (changeTime >= oneWeekAgo) affectedRanges.push('1W')
      if (changeTime >= oneMonthAgo) affectedRanges.push('1M')
      if (changeTime >= threeMonthsAgo) affectedRanges.push('3M')
      if (changeTime >= sixMonthsAgo) affectedRanges.push('6M')
      if (changeTime >= oneYearAgo) affectedRanges.push('1Y')
      
      // Always invalidate All-time
      affectedRanges.push('All-time')
      
      // Invalidate only affected ranges
      for (const range of affectedRanges) {
        this.invalidateCache(range)
      }
    },
    
    /**
     * LEGACY: Set series (for backward compatibility)
     * @deprecated Use loadRangeData instead
     */
    setSeriesLegacy(range: RealtimeRangeKey, labels: string[], values: (number | null)[]) {
      this.lastSeriesByRange.set(range, { labels: labels.slice(), values: values.slice() })
      this.lastUpdatedAt = Date.now()
    },
    
    /**
     * LEGACY: Get series (for backward compatibility)
     * @deprecated Use getNetWorthSeries getter instead
     */
    getSeriesLegacy(range: RealtimeRangeKey): ChartSeries | null {
      const v = this.lastSeriesByRange.get(range)
      return v ? { labels: v.labels.slice(), values: v.values.slice() } : null
    },
    
    /**
     * LEGACY: Set investment series (for backward compatibility)
     * @deprecated Use loadRangeData instead
     */
    setInvestmentSeriesLegacy(range: RealtimeRangeKey, labels: string[], values: (number | null)[]) {
      this.lastInvestmentSeriesByRange.set(range, { labels: labels.slice(), values: values.slice() })
      this.lastUpdatedAt = Date.now()
    },
    
    /**
     * LEGACY: Get investment series (for backward compatibility)
     * @deprecated Use getInvestmentSeries getter instead
     */
    getInvestmentSeriesLegacy(range: RealtimeRangeKey): ChartSeries | null {
      const v = this.lastInvestmentSeriesByRange.get(range)
      return v ? { labels: v.labels.slice(), values: v.values.slice() } : null
    },

    /**
     * Reset all state and caches (called on logout)
     */
    $reset() {
      // Clear module-level caches
      rawDataByRange.clear()
      inflightRequests.clear()
      rangeAccessOrder.length = 0

      // Clear all reactive state
      this.lastSeriesByRange.clear()
      this.lastInvestmentSeriesByRange.clear()
      this.lastUpdatedAt = 0
      this.loadingRanges.clear()
      this._cacheVersion = 0

      // Clear localStorage
      try {
        localStorage.removeItem(STORAGE_KEY)
      } catch {}
    }
  }
})

/**
 * CRITICAL: Clear all module-level caches before page unload
 * This prevents memory leaks when the page is reloaded - without this,
 * old Maps remain in memory because global references prevent garbage collection.
 */
function clearAllModuleCaches(): void {
  rawDataByRange.clear()
  inflightRequests.clear()
  rangeAccessOrder.length = 0
  
  // DON'T clear localStorage on tab close - we want to keep the cache for instant reload!
  // It will be cleared explicitly on logout instead
  // localStorage.removeItem(STORAGE_KEY)
}

if (typeof window !== 'undefined') {
  window.addEventListener('beforeunload', clearAllModuleCaches)
  
  // Also clear on pagehide (for bfcache scenarios)
  window.addEventListener('pagehide', clearAllModuleCaches)
}

// Export for external cleanup calls (e.g., logout)
export { clearAllModuleCaches as clearRealtimeModuleCaches }

