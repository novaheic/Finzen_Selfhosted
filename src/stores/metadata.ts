import { defineStore } from 'pinia'
import { ref } from 'vue'
import type { AccountType, Currency } from '@/types'
import { appCacheGet, appCacheSet, type AppCacheKey } from '@/utils/appCache'
import { TIME } from '@/constants'
import { supabaseRequest } from '@/supabase/request'

/**
 * Centralized cache for expensive metadata queries
 * Prevents duplicate requests for first transaction date, first account date, etc.
 * Also caches static data (account types, currencies) with 24h TTL
 */

interface CachedData<T> {
  data: T
  timestamp: number
}

const CACHE_TTL = TIME.DAY
const ACCOUNT_TYPES_KEY = 'metadata:account_types.v1'
const CURRENCIES_KEY = 'metadata:currencies.v1'
const FIRST_TX_KEY = 'metadata:first_tx.v1'
const FIRST_ACCOUNT_KEY = 'metadata:first_account.v1'

// Module-level promise tracking (plain variables, not refs, to avoid race conditions)
let firstTxDatePromiseCache: Promise<Date | null> | null = null
let firstAccountDatePromiseCache: Promise<Date | null> | null = null
let accountTypesPromiseCache: Promise<AccountType[]> | null = null
let currenciesPromiseCache: Promise<Currency[]> | null = null

const loadCached = async <T>(key: AppCacheKey): Promise<CachedData<T> | null> => {
  try {
    return await appCacheGet<CachedData<T>>(key)
  } catch {
    return null
  }
}

const persistCached = async <T>(key: AppCacheKey, data: T): Promise<void> => {
  await appCacheSet(key, { data, timestamp: Date.now() } as CachedData<T>)
}

const isCacheValid = <T>(cache: CachedData<T> | null): cache is CachedData<T> => {
  if (!cache) return false
  return Date.now() - cache.timestamp < CACHE_TTL
}

export const useMetadataStore = defineStore('metadata', () => {
  // First transaction date (expensive query, called ~4 times per load)
  const firstTxDate = ref<Date | null>(null)
  const firstTxDateLoading = ref(false)

  // First account date (expensive query, called ~3 times per load)
  const firstAccountDate = ref<Date | null>(null)
  const firstAccountDateLoading = ref(false)

  // Static data caches (24h TTL)
  const accountTypesCache = ref<CachedData<AccountType[]> | null>(null)
  const accountTypesLoading = ref(false)

  const currenciesCache = ref<CachedData<Currency[]> | null>(null)
  const currenciesLoading = ref(false)

  const hydrationReady = ref(false)
  let hydrationPromise: Promise<void> | null = null

  const ensureHydrated = async () => {
    if (hydrationReady.value) return
    if (!hydrationPromise) {
      hydrationPromise = (async () => {
        try {
          const [accountTypesSnap, currenciesSnap, firstTxSnap, firstAccountSnap] = await Promise.all([
            loadCached<AccountType[]>(ACCOUNT_TYPES_KEY),
            loadCached<Currency[]>(CURRENCIES_KEY),
            loadCached<string | null>(FIRST_TX_KEY),
            loadCached<string | null>(FIRST_ACCOUNT_KEY)
          ])

          if (accountTypesSnap && isCacheValid(accountTypesSnap)) {
            accountTypesCache.value = accountTypesSnap
          }
          if (currenciesSnap && isCacheValid(currenciesSnap)) {
            currenciesCache.value = currenciesSnap
          }
          if (firstTxSnap && isCacheValid(firstTxSnap) && firstTxSnap.data) {
            const dt = new Date(firstTxSnap.data)
            if (!isNaN(dt.getTime())) firstTxDate.value = dt
          }
          if (firstAccountSnap && isCacheValid(firstAccountSnap) && firstAccountSnap.data) {
            const dt = new Date(firstAccountSnap.data)
            if (!isNaN(dt.getTime())) firstAccountDate.value = dt
          }
        } finally {
          hydrationReady.value = true
          hydrationPromise = null
        }
      })()
    }
    await hydrationPromise
  }

  /**
   * Get the date of the first transaction (cached)
   * Uses promise coalescing to prevent duplicate concurrent requests
   */
  const getFirstTxDate = async (): Promise<Date | null> => {
    await ensureHydrated()
    if (firstTxDate.value) return firstTxDate.value
    if (firstTxDatePromiseCache) return firstTxDatePromiseCache

    firstTxDateLoading.value = true
    const promise = (async () => {
      try {
        const cached = await loadCached<string | null>(FIRST_TX_KEY)
        if (cached && isCacheValid(cached) && cached.data) {
          const dt = new Date(cached.data)
          if (!isNaN(dt.getTime())) {
            firstTxDate.value = dt
            return dt
          }
        }

        const rows = await supabaseRequest<Array<{ created_at: string }> | null>(
          client => client
            .from('transactions')
            .select('created_at')
            .order('created_at', { ascending: true })
            .limit(1),
          { context: 'metadata.getFirstTxDate', retries: 1 }
        )

        if (rows && rows.length > 0) {
          const r = rows[0]
          const dt = r.created_at ? new Date(r.created_at) : null
          if (dt && !isNaN(dt.getTime())) {
            firstTxDate.value = dt
            await persistCached(FIRST_TX_KEY, dt.toISOString())
            return dt
          }
        }
      } catch (error) {
        console.warn('Failed to fetch first transaction date:', error)
      }
      firstTxDate.value = null
      await persistCached(FIRST_TX_KEY, null)
      return null
    })()

    firstTxDatePromiseCache = promise

    try {
      return await promise
    } finally {
      firstTxDateLoading.value = false
      firstTxDatePromiseCache = null
    }
  }

  /**
   * Get the date of the first active account (cached)
   * Uses promise coalescing to prevent duplicate concurrent requests
   */
  const getFirstAccountDate = async (): Promise<Date | null> => {
    await ensureHydrated()
    if (firstAccountDate.value) return firstAccountDate.value
    if (firstAccountDatePromiseCache) return firstAccountDatePromiseCache

    firstAccountDateLoading.value = true

    const promise = (async () => {
      try {
        const cached = await loadCached<string | null>(FIRST_ACCOUNT_KEY)
        if (cached && isCacheValid(cached) && cached.data) {
          const dt = new Date(cached.data)
          if (!isNaN(dt.getTime())) {
            firstAccountDate.value = dt
            return dt
          }
        }

        const rows = await supabaseRequest<Array<{ created_at: string }> | null>(
          client => client
            .from('accounts')
            .select('created_at')
            .eq('is_active', true)
            .order('created_at', { ascending: true })
            .limit(1),
          { context: 'metadata.getFirstAccountDate', retries: 1 }
        )

        if (rows && rows.length > 0) {
          const r = rows[0]
          const dt = r.created_at ? new Date(r.created_at) : null
          if (dt && !isNaN(dt.getTime())) {
            firstAccountDate.value = dt
            await persistCached(FIRST_ACCOUNT_KEY, dt.toISOString())
            return dt
          }
        }
      } catch (error) {
        console.warn('Failed to fetch first account date:', error)
      }
      firstAccountDate.value = null
      await persistCached(FIRST_ACCOUNT_KEY, null)
      return null
    })()

    firstAccountDatePromiseCache = promise

    try {
      return await promise
    } finally {
      firstAccountDateLoading.value = false
      firstAccountDatePromiseCache = null
    }
  }

  /**
   * Get account types (cached for 24h)
   * Uses promise coalescing to prevent duplicate concurrent requests
   */
  const getAccountTypes = async (): Promise<AccountType[]> => {
    await ensureHydrated()
    if (accountTypesCache.value && isCacheValid(accountTypesCache.value)) {
      return accountTypesCache.value.data
    }

    if (accountTypesPromiseCache) return accountTypesPromiseCache

    accountTypesLoading.value = true
    const promise = (async () => {
      try {
        const cached = await loadCached<AccountType[]>(ACCOUNT_TYPES_KEY)
        if (cached && isCacheValid(cached)) {
          accountTypesCache.value = cached
          return cached.data
        }

        const data = await supabaseRequest<AccountType[] | null>(
          client => client
            .from('account_types')
            .select('*')
            .order('id', { ascending: true }),
          { context: 'metadata.getAccountTypes', retries: 1 }
        )

        const mapped = (data || []).map(type => ({
          ...type,
          affects_budget: type.category === 'on_budget',
          supports_multi_currency: ['forex', 'other'].includes(type.category)
        })) as AccountType[]

        accountTypesCache.value = {
          data: mapped,
          timestamp: Date.now()
        }
        await persistCached(ACCOUNT_TYPES_KEY, mapped)
        return mapped
      } catch (error) {
        console.warn('Failed to fetch account types:', error)
        if (accountTypesCache.value) {
          return accountTypesCache.value.data
        }
        throw error
      }
    })()

    accountTypesPromiseCache = promise

    try {
      return await promise
    } finally {
      accountTypesLoading.value = false
      accountTypesPromiseCache = null
    }
  }

  /**
   * Get currencies (cached for 24h)
   * Uses promise coalescing to prevent duplicate concurrent requests
   */
  const getCurrencies = async (): Promise<Currency[]> => {
    await ensureHydrated()
    if (currenciesCache.value && isCacheValid(currenciesCache.value)) {
      return currenciesCache.value.data
    }

    if (currenciesPromiseCache) return currenciesPromiseCache

    currenciesLoading.value = true
    const promise = (async () => {
      try {
        const cached = await loadCached<Currency[]>(CURRENCIES_KEY)
        if (cached && isCacheValid(cached)) {
          currenciesCache.value = cached
          return cached.data
        }

        const data = await supabaseRequest<Currency[] | null>(
          client => client
            .from('currencies')
            .select('*')
            .order('code', { ascending: true }),
          { context: 'metadata.getCurrencies', retries: 1 }
        )

        const list = (data || []) as Currency[]

        currenciesCache.value = {
          data: list,
          timestamp: Date.now()
        }
        await persistCached(CURRENCIES_KEY, list)
        return list
      } catch (error) {
        console.warn('Failed to fetch currencies:', error)
        if (currenciesCache.value) {
          return currenciesCache.value.data
        }
        throw error
      }
    })()

    currenciesPromiseCache = promise

    try {
      return await promise
    } finally {
      currenciesLoading.value = false
      currenciesPromiseCache = null
    }
  }

  /**
   * Invalidate cached metadata (call after adding/deleting transactions or accounts)
   */
  const invalidateFirstTxDate = () => {
    firstTxDate.value = null
    void persistCached(FIRST_TX_KEY, null)
  }

  const invalidateFirstAccountDate = () => {
    firstAccountDate.value = null
    void persistCached(FIRST_ACCOUNT_KEY, null)
  }

  const invalidateStaticCaches = () => {
    accountTypesCache.value = null
    currenciesCache.value = null
    void persistCached(ACCOUNT_TYPES_KEY, [])
    void persistCached(CURRENCIES_KEY, [])
  }

  const invalidateAll = () => {
    invalidateFirstTxDate()
    invalidateFirstAccountDate()
    invalidateStaticCaches()
  }

  return {
    // State
    firstTxDate,
    firstTxDateLoading,
    firstAccountDate,
    firstAccountDateLoading,
    accountTypesCache,
    accountTypesLoading,
    currenciesCache,
    currenciesLoading,

    // Actions
    getFirstTxDate,
    getFirstAccountDate,
    getAccountTypes,
    getCurrencies,
    invalidateFirstTxDate,
    invalidateFirstAccountDate,
    invalidateStaticCaches,
    invalidateAll,
    ensureHydrated,

    // Reset all state and caches (called on logout)
    $reset: () => {
      // Clear module-level promise caches
      firstTxDatePromiseCache = null
      firstAccountDatePromiseCache = null
      accountTypesPromiseCache = null
      currenciesPromiseCache = null
      hydrationPromise = null

      // Clear all reactive state
      firstTxDate.value = null
      firstTxDateLoading.value = false
      firstAccountDate.value = null
      firstAccountDateLoading.value = false
      accountTypesCache.value = null
      accountTypesLoading.value = false
      currenciesCache.value = null
      currenciesLoading.value = false
      hydrationReady.value = false
    }
  }
})

