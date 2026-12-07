import { defineStore } from 'pinia'
import { ref, computed } from 'vue'
import { supabaseRequest } from '@/supabase/request'
import { useAccountsStore } from '@/stores/accounts'
import type { Transaction, TransactionType, CreateTransactionInput, TransactionFilters, SortConfig, Account, AccountCategory } from '@/types'
import { appCacheGet, appCacheSet } from '@/utils/appCache'
import { TIME } from '@/constants'
import { TRANSACTION_LIST_FIELDS, TRANSACTION_FULL_FIELDS } from '@/utils/transactionQueries'
import { encryption, type EncryptableField } from '@/utils/encryption'
import { useTransactionTags } from '@/composables/useTransactionTags'
import { useDemoMode } from '@/composables/useDemoMode'

// Local broadcast channel for super-low-latency cross-tab sync (free)
const TRANSACTION_BC = 'transactions-bc'
const SNAPSHOT_KEY = 'transactions:v1'

const PAGE_SIZE = 50

export const useTransactionsStore = defineStore('transactions', () => {
  const transactions = ref<Transaction[]>([])
  const loading = ref(false)
  const loadingMore = ref(false)
  const error = ref<string | null>(null)
  const hasMore = ref(true)
  const allTransactionsLoaded = ref(false) // Track if all pages have been loaded

  const sort = ref<SortConfig>({ key: 'date', direction: 'desc' })
  const filters = ref<TransactionFilters>({})
  const hydrated = ref(false)
  const hydrationComplete = ref(false)
  const hydratePromise = ref<Promise<void> | null>(null)

  // Version counter to trigger reactive updates in views (incremented on add/update)
  const transactionsVersion = ref(0)

  interface TransactionsSnapshot {
    rows: Transaction[]
    latestCreatedAtIso: string | null
    lastFetchKey: string
    timestamp: number
  }

  // Helper: Decrypt transaction fields
  const decryptTransactions = async (rows: Transaction[]): Promise<Transaction[]> => {
    if (rows.length === 0) {
      return rows
    }

    try {
      const { useAuthStore } = await import('@/stores/auth')
      const userId = useAuthStore().user?.id
      if (!userId) return rows

      const fieldsToDecrypt: EncryptableField[] = ['amount', 'fiat_amount', 'payee', 'asset_quantity']
      const decrypted = await encryption.decryptBatch(rows as unknown as Record<string, unknown>[], fieldsToDecrypt, userId) as unknown as Transaction[]

      // Decrypt nested joined objects (budget_category, from_account, to_account)
      const key = await encryption.getUserKey(userId)
      for (const tx of decrypted) {
        // Decrypt budget_category.name
        if (tx.budget_category && (tx.budget_category as any).name_encrypted) {
          try {
            const decryptedName = await encryption.decrypt((tx.budget_category as any).name_encrypted, key)
            ;(tx.budget_category as any).name = decryptedName
          } catch {}
        }
        // Decrypt from_account.name
        if (tx.from_account && (tx.from_account as any).name_encrypted) {
          try {
            const decryptedName = await encryption.decrypt((tx.from_account as any).name_encrypted, key)
            ;(tx.from_account as any).name = decryptedName
          } catch {}
        }
        // Decrypt to_account.name
        if (tx.to_account && (tx.to_account as any).name_encrypted) {
          try {
            const decryptedName = await encryption.decrypt((tx.to_account as any).name_encrypted, key)
            ;(tx.to_account as any).name = decryptedName
          } catch {}
        }
      }

      return decrypted
    } catch (e) {
      console.error('[Encryption] Failed to decrypt transactions, falling back to plaintext:', e)
      return rows // Fall back to plaintext on error
    }
  }

  const updateTagUsageFromTransaction = async (
    tx: Transaction,
    previous?: Transaction
  ) => {
    if (!tx) return
    if (tx.transaction_type !== 'inflow' && tx.transaction_type !== 'outflow') return
    if (!tx.payee) return

    // Only update if payee/type changed or this is a new transaction
    if (previous && previous.transaction_type === tx.transaction_type && previous.payee === tx.payee) {
      return
    }

    try {
      const { addOrUpdateTag } = useTransactionTags()
      await addOrUpdateTag(tx.payee, tx.transaction_type)
    } catch (e) {
      console.warn('[Tags] Failed to update tag usage:', e)
    }
  }
  const computePayeeHash = async (
    userId: string | undefined,
    payee: string | undefined,
    transactionType: TransactionType
  ): Promise<string | undefined> => {
    if (!userId || !payee) return undefined
    if (transactionType !== 'inflow' && transactionType !== 'outflow') return undefined
    try {
      return await encryption.computeNameHash(payee, userId)
    } catch (e) {
      console.warn('[Encryption] Failed to compute payee hash:', e)
      return undefined
    }
  }

  // Derived
  const sortedFiltered = computed(() => {
    let data = [...transactions.value]

    // Client-side filtering as a fallback; server queries will do most filtering
    if (filters.value.accountIds && filters.value.accountIds.length > 0) {
      // Filter by multiple account IDs
      const accountIdSet = new Set(filters.value.accountIds)
      data = data.filter(t => 
        (t.from_account_id && accountIdSet.has(t.from_account_id)) ||
        (t.to_account_id && accountIdSet.has(t.to_account_id))
      )
    } else if (filters.value.accountId) {
      const id = filters.value.accountId
      data = data.filter(t => t.from_account_id === id || t.to_account_id === id)
    }
    if (filters.value.categoryId) {
      data = data.filter(t => t.budget_category_id === filters.value.categoryId)
    }
    if (filters.value.categoryIds && filters.value.categoryIds.length > 0) {
      const set = new Set(filters.value.categoryIds)
      data = data.filter(t => t.budget_category_id && set.has(t.budget_category_id))
    }
    if (filters.value.transactionTypes && filters.value.transactionTypes.length > 0) {
      const typeSet = new Set(filters.value.transactionTypes)
      data = data.filter(t => typeSet.has(t.transaction_type))
    }
    if (filters.value.payee) {
      const search = filters.value.payee.toLowerCase()
      data = data.filter(t => t.payee?.toLowerCase().includes(search))
    }
    if (filters.value.isStarred !== undefined) {
      data = data.filter(t => t.is_starred === filters.value.isStarred)
    }
    if (filters.value.dateFrom) {
      data = data.filter(t => new Date(t.date) >= new Date(filters.value.dateFrom!))
    }
    if (filters.value.dateTo) {
      data = data.filter(t => new Date(t.date) <= new Date(filters.value.dateTo!))
    }

    // Sorting
    const { key, direction } = sort.value
    data.sort((a: any, b: any) => {
      const av = a[key]
      const bv = b[key]
      if (av == null && bv == null) {
        // If both primary values are null, sort by created_at (newest first)
        const aCreated = new Date(a.created_at || 0).getTime()
        const bCreated = new Date(b.created_at || 0).getTime()
        return bCreated - aCreated
      }
      if (av == null) return direction === 'asc' ? -1 : 1
      if (bv == null) return direction === 'asc' ? 1 : -1
      if (av < bv) return direction === 'asc' ? -1 : 1
      if (av > bv) return direction === 'asc' ? 1 : -1
      
      // If primary values are equal, use created_at as secondary sort
      const aCreated = new Date(a.created_at || 0).getTime()
      const bCreated = new Date(b.created_at || 0).getTime()
      // For date sorting (desc), newer created_at should come first
      // For other fields, maintain the same secondary sort (newest first)
      return bCreated - aCreated
    })

    return data
  })

  const setSort = (key: string) => {
    if (sort.value.key === key) {
      sort.value.direction = sort.value.direction === 'asc' ? 'desc' : 'asc'
    } else {
      sort.value.key = key
      sort.value.direction = key === 'date' ? 'desc' : 'asc'
    }
    // Reset pagination when sort changes
    hasMore.value = true
    allTransactionsLoaded.value = false
  }

  // Request versioning to prevent race conditions
  let fetchVersion = 0

  // Debounce timers for different filter types
  let tagDebounceTimer: any = null
  let categoryDebounceTimer: any = null

  const setFilters = (
    partial: Partial<TransactionFilters>,
    options?: { debounce?: number; debounceKey?: 'tag' | 'category'; force?: boolean; skipFetch?: boolean }
  ) => {
    filters.value = { ...filters.value, ...partial }
    hasMore.value = true
    allTransactionsLoaded.value = false // Reset since we're refetching

    // Reset incremental loading state to prevent stale state from causing issues
    // This ensures the next fetch will be a full replace, not an incremental append
    lastFetchKey.value = ''
    latestCreatedAtIso.value = null

    // If skipFetch is true, don't clear data or trigger fetch
    // Used when unmounting to avoid unnecessary network requests
    if (options?.skipFetch) {
      return
    }

    // Clear existing data to show we're refetching
    transactions.value = []

    // Handle debouncing based on filter type
    if (options?.debounce && options?.debounceKey) {
      if (options.debounceKey === 'tag') {
        clearTimeout(tagDebounceTimer)
        tagDebounceTimer = setTimeout(() => {
          void triggerRefetch(options?.force)
        }, options.debounce)
      } else if (options.debounceKey === 'category') {
        clearTimeout(categoryDebounceTimer)
        categoryDebounceTimer = setTimeout(() => {
          void triggerRefetch(options?.force)
        }, options.debounce)
      }
    } else {
      // Instant refetch for dropdowns and other filters
      void triggerRefetch(options?.force)
    }
  }

  const triggerRefetch = async (force?: boolean) => {
    fetchVersion++
    const myVersion = fetchVersion

    try {
      await fetchTransactions(undefined, { requestVersion: myVersion, force })
    } catch (e) {
      // Error already handled in fetchTransactions
      console.error('Filter refetch failed:', e)
    }
  }

  // Append-only caching across identical filter keys
  const lastFetchKey = ref<string>('')
  const latestCreatedAtIso = ref<string | null>(null)
  const lastFetchTimestamp = ref<number>(0)
  const inflightByKey = new Map<string, Promise<void>>()

  // Check if any filters are active
  const hasActiveFilters = () => {
    const f = filters.value
    return !!(
      f.accountId ||
      f.categoryId ||
      (f.categoryIds && f.categoryIds.length > 0) ||
      (f.transactionTypes && f.transactionTypes.length > 0) ||
      f.payee ||
      f.dateFrom ||
      f.dateTo ||
      f.isStarred !== undefined
    )
  }

  const persistSnapshot = (latestKey: string = lastFetchKey.value) => {
    if (typeof window === 'undefined') return

    // Don't cache filtered results to avoid confusion on page reload
    if (hasActiveFilters()) {
      return
    }

    const timestamp = Date.now()
    lastFetchTimestamp.value = timestamp
    const payload: TransactionsSnapshot = {
      rows: transactions.value,
      latestCreatedAtIso: latestCreatedAtIso.value ?? null,
      lastFetchKey: latestKey,
      timestamp
    }
    void appCacheSet(SNAPSHOT_KEY, payload)
  }

  const hydrateSnapshot = async () => {
    if (typeof window === 'undefined' || hydrationComplete.value) return
    if (!hydratePromise.value) {
      hydratePromise.value = (async () => {
        try {
          const snap = await appCacheGet<TransactionsSnapshot>(SNAPSHOT_KEY)
          if (snap && Array.isArray(snap.rows) && !hydrated.value) {
            transactions.value = snap.rows
            latestCreatedAtIso.value = snap.latestCreatedAtIso || null
            lastFetchKey.value = snap.lastFetchKey || ''
            lastFetchTimestamp.value = snap.timestamp || 0
            hydrated.value = true
          }
        } catch {
          // ignore hydration failures
        } finally {
          hydrationComplete.value = true
          hydratePromise.value = null
        }
      })()
    }
    await hydratePromise.value
  }

  void hydrateSnapshot()

  const buildFetchKey = (f: TransactionFilters) => JSON.stringify({
    accountId: f.accountId || null,
    categoryId: f.categoryId || null,
    categoryIds: (f.categoryIds || []).slice().sort(),
    transactionTypes: (f.transactionTypes || []).slice().sort(),
    payee: f.payee || null,
    isStarred: f.isStarred ?? null,
    dateFrom: f.dateFrom || null,
    dateTo: f.dateTo || null,
    transactionType: f.transactionType || null
  })

  const fetchTransactions = async (
    incoming?: Partial<TransactionFilters>,
    options?: { persistFilters?: boolean; force?: boolean; requestVersion?: number }
  ) => {
    let fetchKey: string | null = null
    try {
      await hydrateSnapshot()
      const hasSnapshot = hydrated.value && transactions.value.length > 0
      const shouldForce = options?.force === true

      // Merge incoming with current filters for this fetch call to determine effective filters
      const shouldPersist = options?.persistFilters !== false
      const effectiveFilters: TransactionFilters = incoming
        ? { ...(filters.value || {}), ...(incoming as TransactionFilters) }
        : (filters.value || {})
      
      fetchKey = buildFetchKey(effectiveFilters)

      if (hasSnapshot && !shouldForce) {
        const snap = await appCacheGet<TransactionsSnapshot>(SNAPSHOT_KEY)
        const isFresh = snap?.timestamp ? (Date.now() - snap.timestamp) < TIME.FIVE_MINUTES : false
        const snapshotMatchesFilters = snap?.lastFetchKey === fetchKey
        
        // Only use snapshot if it's fresh AND matches current filter state
        // This prevents using a snapshot from a previous filtered view
        if (isFresh && snapshotMatchesFilters) {
          // Background refresh but serve snapshot instantly
          void fetchTransactions(incoming, { ...(options || {}), force: true })
          return
        }
        // Snapshot exists but stale or filter mismatch: continue with foreground fetch
      }

      loading.value = true
      error.value = null
      
      if (incoming && shouldPersist) setFilters(incoming)
      // Coalesce concurrent same-key fetches (skip for forced refresh)
      const allowCoalesce = !shouldForce
      if (allowCoalesce && inflightByKey.has(fetchKey)) {
        await inflightByKey.get(fetchKey)!
        return
      }

      const fetchTask = (async () => {
        const payeeFilter = effectiveFilters.payee?.trim()
        let payeeHash: string | null = null
        if (payeeFilter) {
          try {
            const { useAuthStore } = await import('@/stores/auth')
            const userId = useAuthStore().user?.id
            if (userId) {
              payeeHash = await encryption.computeNameHash(payeeFilter, userId)
            }
          } catch (e) {
            console.warn('[Encryption] Failed to compute payee hash for filter:', e)
          }
        }

        const buildQuery = (client: any) => {
          let query = client
            .from('transactions')
            .select(TRANSACTION_LIST_FIELDS)
            .order(sort.value.key, { ascending: sort.value.direction === 'asc' })

          const f = effectiveFilters
          if (f.accountId) {
            // match either from or to
            query = query.or(`from_account_id.eq.${f.accountId},to_account_id.eq.${f.accountId}`)
          }
          if (f.categoryId) {
            query = query.eq('budget_category_id', f.categoryId)
          }
          if (f.categoryIds && f.categoryIds.length > 0) {
            query = query.in('budget_category_id', f.categoryIds)
          }
          if (f.transactionTypes && f.transactionTypes.length > 0) {
            query = query.in('transaction_type', f.transactionTypes)
          }
          if (payeeFilter) {
            if (payeeHash) {
              query = query.eq('payee_hash', payeeHash)
            }
          }
          if (f.dateFrom) {
            query = query.gte('date', f.dateFrom)
          }
          if (f.dateTo) {
            query = query.lte('date', f.dateTo)
          }
          if (f.isStarred !== undefined) {
            query = query.eq('is_starred', f.isStarred)
          }
          if (f.transactionType) {
            query = query.eq('transaction_type', f.transactionType)
          }
          return query
        }

        // Incremental mode: if same key as last fetch and we know the latest created_at, only fetch new rows
        const isIncremental = lastFetchKey.value === fetchKey && !!latestCreatedAtIso.value
        let rows: Transaction[] = []
        if (isIncremental) {
          // Newer than the latest we have
          const incRows = await supabaseRequest<Transaction[] | null>(
            client => buildQuery(client)
              .gt('created_at', latestCreatedAtIso.value as string)
              .order('created_at', { ascending: true }),
            { context: 'transactions.fetch.incremental', retries: 1 }
          )
          rows = (incRows || []) as Transaction[]
        } else {
          // Add pagination: limit to PAGE_SIZE for initial load
          const initialRows = await supabaseRequest<Transaction[] | null>(
            client => buildQuery(client).limit(PAGE_SIZE),
            { context: 'transactions.fetch.initial', retries: 1 }
          )
          rows = (initialRows || []) as Transaction[]
          // Update hasMore based on whether we got a full page
          hasMore.value = rows.length === PAGE_SIZE
        }

        // Decrypt results
        rows = await decryptTransactions(rows)

        // Normalize legacy Starting Balance rows BEFORE committing to state to avoid flicker
        const toPersist: Array<{ id: string; updates: Partial<Transaction> }> = []
        const normalized = await Promise.all(rows.map(async (t) => {
          if (
            String(t.payee || '').toLowerCase() === 'starting balance' &&
            t.transaction_type === 'inflow' &&
            !t.from_account_id && !!t.to_account_id &&
            Number(t.amount || 0) > 0 && Number(t.fiat_amount || 0) > 0
          ) {
            // Encrypt the updated values
            const updatesToEncrypt = {
              amount: 0,
              fiat_amount: t.fiat_amount || t.amount || 0
            }
            const encrypted = await encryption.encryptRecord(updatesToEncrypt, ['amount', 'fiat_amount'], t.user_id)
            
            const updates: any = {
              from_account_id: t.to_account_id,
              to_account_id: undefined,
              amount_encrypted: encrypted.amount_encrypted,
              fiat_amount_encrypted: encrypted.fiat_amount_encrypted
            }
            toPersist.push({ id: t.id, updates })
            return { ...t, ...updates, amount: 0, fiat_amount: updatesToEncrypt.fiat_amount }
          }
          return t
        }))

        // Check if this request is still valid before modifying state
        if (options?.requestVersion !== undefined && options.requestVersion !== fetchVersion) {
          // A newer request has started, discard these results
          return
        }

        if (isIncremental) {
          // Append only the new set; avoid duplicates by id
          const have = new Set(transactions.value.map(t => t.id))
          for (const t of normalized) {
            if (!have.has(t.id)) transactions.value.push(t)
          }
        } else {
          transactions.value = normalized
        }

        // Persist corrections in background (best-effort)
        if (toPersist.length > 0) {
          void Promise.all(
            toPersist.map(({ id, updates }) =>
              supabaseRequest(
                client => client.from('transactions').update(updates).eq('id', id),
                { context: 'transactions.normalizePersist', retries: 1 }
              ).catch(err => console.warn('Failed to normalize starting balance transaction', err))
            )
          )
        }

        // Update append-only cursor
        const latest = [...transactions.value].reduce<string | null>((acc, t) => {
          const c = t.created_at ? String(t.created_at) : null
          if (!c) return acc
          if (!acc) return c
          return new Date(c) > new Date(acc) ? c : acc
        }, latestCreatedAtIso.value)
        latestCreatedAtIso.value = latest
        lastFetchKey.value = fetchKey ?? ''
        persistSnapshot(fetchKey ?? '')
      })()

      inflightByKey.set(fetchKey, fetchTask)
      await fetchTask
    } catch (e) {
      error.value = e instanceof Error ? e.message : 'Failed to fetch transactions'
    } finally {
      loading.value = false
      if (fetchKey) inflightByKey.delete(fetchKey)
    }
  }

  const loadMore = async () => {
    if (!hasMore.value || loadingMore.value) return

    try {
      loadingMore.value = true
      error.value = null

      const currentCount = transactions.value.length
      const effectiveFilters = filters.value
      const payeeFilter = effectiveFilters.payee?.trim()
      let payeeHash: string | null = null
      if (payeeFilter) {
        try {
          const { useAuthStore } = await import('@/stores/auth')
          const userId = useAuthStore().user?.id
          if (userId) {
            payeeHash = await encryption.computeNameHash(payeeFilter, userId)
          }
        } catch (e) {
          console.warn('[Encryption] Failed to compute payee hash for filter:', e)
        }
      }

      const buildQuery = (client: any) => {
        let query = client
          .from('transactions')
          .select(TRANSACTION_LIST_FIELDS)
          .order(sort.value.key, { ascending: sort.value.direction === 'asc' })

        // Apply same filters as fetchTransactions
        const f = effectiveFilters
        if (f.accountId) {
          query = query.or(`from_account_id.eq.${f.accountId},to_account_id.eq.${f.accountId}`)
        }
        if (f.categoryId) {
          query = query.eq('budget_category_id', f.categoryId)
        }
        if (f.categoryIds && f.categoryIds.length > 0) {
          query = query.in('budget_category_id', f.categoryIds)
        }
        if (f.transactionTypes && f.transactionTypes.length > 0) {
          query = query.in('transaction_type', f.transactionTypes)
        }
        if (payeeFilter) {
          if (payeeHash) {
            query = query.eq('payee_hash', payeeHash)
          }
        }
        if (f.dateFrom) {
          query = query.gte('date', f.dateFrom)
        }
        if (f.dateTo) {
          query = query.lte('date', f.dateTo)
        }
        if (f.isStarred !== undefined) {
          query = query.eq('is_starred', f.isStarred)
        }
        if (f.transactionType) {
          query = query.eq('transaction_type', f.transactionType)
        }

        return query
      }

      // Paginate: skip current count, fetch next PAGE_SIZE
      const fetchedRows = await supabaseRequest<Transaction[] | null>(
        client => buildQuery(client).range(currentCount, currentCount + PAGE_SIZE - 1),
        { context: 'transactions.loadMore', retries: 1 }
      )

      let rows = (fetchedRows || []) as Transaction[]

      // Decrypt results
      rows = await decryptTransactions(rows)

      // Normalize legacy Starting Balance rows
      const normalized = rows.map((t) => {
        if (
          String(t.payee || '').toLowerCase() === 'starting balance' &&
          t.transaction_type === 'inflow' &&
          !t.from_account_id && !!t.to_account_id &&
          Number(t.amount || 0) > 0 && Number(t.fiat_amount || 0) > 0
        ) {
          return {
            ...t,
            from_account_id: t.to_account_id,
            to_account_id: undefined,
            amount: 0,
            fiat_amount: t.fiat_amount || t.amount || 0,
            // Note: encrypted fields will be updated by the persistence code above
          }
        }
        return t
      })

      // Append to existing transactions
      transactions.value.push(...normalized)

      // Update hasMore based on whether we got a full page
      hasMore.value = rows.length === PAGE_SIZE

      // Update snapshot
      persistSnapshot()
    } catch (e) {
      error.value = e instanceof Error ? e.message : 'Failed to load more transactions'
    } finally {
      loadingMore.value = false
    }
  }

  /**
   * Fetch transactions for specific accounts with pagination support.
   * Used by portfolio metrics to get only investment-related transactions.
   *
   * SCALABILITY: Fetches in chunks to handle unlimited transaction counts.
   * If user has 10k transactions but only 100 touch investment accounts,
   * we only fetch those 100. For active investors with many transactions,
   * we paginate to avoid hitting Supabase query limits.
   *
   * @param accountIds - Array of account IDs to fetch transactions for
   * @param chunkSize - Number of rows to fetch per request (default: 1000, safe for Supabase)
   * @returns Transactions that touch any of the specified accounts, sorted chronologically
   */
  const fetchTransactionsForAccounts = async (
    accountIds: string[],
    chunkSize: number = 1000
  ): Promise<Transaction[]> => {
    if (!accountIds.length) return []

    try {
      // Build OR filter for from_account_id and to_account_id
      const orFilter = accountIds
        .flatMap(id => [`from_account_id.eq.${id}`, `to_account_id.eq.${id}`])
        .join(',')

      const allRows: Transaction[] = []
      let offset = 0
      let hasMore = true

      // Fetch in chunks until we get all transactions
      while (hasMore) {
        const chunk = await supabaseRequest<Transaction[] | null>(
          client => client
            .from('transactions')
            .select(TRANSACTION_LIST_FIELDS)
            .or(orFilter)
            .order('date', { ascending: true }) // Oldest first for cost basis calculation
            .range(offset, offset + chunkSize - 1) as any,
          { context: 'transactions.fetchForAccounts', retries: 1 }
        )

        let rows = (chunk || []) as Transaction[]

        if (rows.length === 0) {
          hasMore = false
        } else {
          // Decrypt each chunk
          rows = await decryptTransactions(rows)
          allRows.push(...rows)
          // If we got fewer rows than requested, we've reached the end
          hasMore = rows.length === chunkSize
          offset += chunkSize
        }
      }

      return allRows
    } catch (e) {
      console.error('Failed to fetch transactions for accounts:', e)
      return []
    }
  }

  /**
   * @deprecated Use fetchTransactionsForAccounts for better scalability
   * Fetch ALL transactions (no pagination) - not recommended for large datasets.
   */
  const fetchAllTransactions = async (): Promise<Transaction[]> => {
    if (allTransactionsLoaded.value && !hasMore.value && transactions.value.length > 0) {
      return transactions.value
    }

    try {
      await fetchTransactions()
      while (hasMore.value) {
        await loadMore()
      }
      allTransactionsLoaded.value = true
      return transactions.value
    } catch (e) {
      console.error('Failed to fetch all transactions:', e)
      return transactions.value
    }
  }

  const addTransaction = async (input: CreateTransactionInput) => {
    // Block writes in demo mode
    const { guardWrite } = useDemoMode()
    if (guardWrite()) return

    // Reset "all loaded" flag since we're adding a transaction
    allTransactionsLoaded.value = false

    // Invalidate metadata cache since we're adding a transaction
    const { useMetadataStore } = await import('@/stores/metadata')
    useMetadataStore().invalidateFirstTxDate()

    // Invalidate portfolio snapshots since we're adding a transaction
    const { invalidatePortfolioSnapshots } = await import('@/composables/usePortfolioMetrics')
    void invalidatePortfolioSnapshots()

    // Invalidate cashflow checkpoints since we're adding a transaction
    const { invalidateCashflowCheckpoints } = await import('@/composables/useCashflow')
    void invalidateCashflowCheckpoints()

    // Invalidate budget spent cache since we're adding a transaction
    const { useBudgetStore } = await import('@/stores/budget')
    useBudgetStore().invalidateSpentCache()

    // If this is a qualifying transfer (on-budget cash -> off-budget/investment),
    // auto-assign budget category based on destination account type and balance:
    // - Investment accounts → "Investments"
    // - Off-budget accounts with negative balance → "Debts"
    // - Off-budget accounts with zero or positive balance → "Savings"
    try {
      if ((input.transaction_type === 'transfer' || input.transaction_type === 'investment') && input.from_account_id && input.to_account_id) {
        const from = getAccountById(input.from_account_id)
        const to = getAccountById(input.to_account_id)
        const fromCat = getCategoryForAccount(from)
        const toCat = getCategoryForAccount(to)
        const fromIsOnBudget = fromCat === 'on_budget'
        const toIsOffBudget = toCat === 'off_budget_main_currency'
        const toIsInvestment = toCat ? isInvestmentCategory(toCat) : false

        if (fromIsOnBudget && (toIsOffBudget || toIsInvestment)) {
          const { useBudgetCategories } = await import('@/composables/useBudgetCategories')
          const bc = useBudgetCategories()
          await bc.fetchCategories()
          await bc.ensureDefaultBalanceCategory?.()

          let targetCategoryName: string
          if (toIsInvestment) {
            // Transfer to investment account → "Investments"
            await bc.ensureInvestmentsSub?.()
            targetCategoryName = 'investments'
          } else if (toIsOffBudget && to && to.current_balance < 0) {
            // Transfer to off-budget account with negative balance → "Debts"
            await bc.ensureDebtsSub?.()
            targetCategoryName = 'debts'
          } else {
            // Transfer to off-budget account with zero or positive balance → "Savings"
            await bc.ensureSavingsSub?.()
            targetCategoryName = 'savings'
          }

          const targetCategory = bc.categories.value.find((c: any) =>
            c.parent_id && String(c.name).toLowerCase() === targetCategoryName
          )
          if (targetCategory?.id) {
            input.budget_category_id = targetCategory.id
          }
        }
      }
    } catch (e) {
      console.warn('Failed to auto-assign budget category for transfer:', e)
    }
    // Fetch current user for RLS check on inserts
    const { useAuthStore } = await import('@/stores/auth')
    const a = useAuthStore()
    const userId = a.user?.id

    // Invalidate Statistics.vue overview caches (net worth change, spending trends)
    // Note: We invalidate based on the input date (transaction being added)
    if (userId && input.date) {
      const txDate = new Date(input.date)
      const year = txDate.getFullYear()
      const month = txDate.getMonth()
      const monthKeyStr = `${year}-${String(month + 1).padStart(2, '0')}`

      // Clear localStorage cache (overview income/outflows for net worth change card)
      const overviewCacheKey = `overview_month_txs_v2_${userId}_${monthKeyStr}`
      try {
        localStorage.removeItem(overviewCacheKey)
      } catch {}

      // Clear sessionStorage cache (spending trends chart)
      const spendingCacheKey = `overview_spending_${userId}_${year}_${month}`
      try {
        sessionStorage.removeItem(spendingCacheKey)
      } catch {}
    }

    const payeeHash = await computePayeeHash(userId, input.payee, input.transaction_type)
    const inputWithHash = payeeHash ? { ...input, payee_hash: payeeHash } : { ...input }

    // Optimistic insert
    const tempId = `temp-${Date.now()}`
    const optimistic: Transaction = {
      ...(inputWithHash as any),
      id: tempId,
      user_id: userId || 'self',
      is_starred: Boolean(input.is_starred),
      is_cleared: Boolean(input.is_cleared),
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString()
    }
    transactions.value.unshift(optimistic)
    broadcast('insert', optimistic)
    persistSnapshot()

    if (!userId) {
      throw new Error('User must be authenticated to create transactions')
    }

    const payload: any = { ...inputWithHash, user_id: userId }

    // Always encrypt - plaintext columns have been dropped
    try {
      const fieldsToEncrypt: EncryptableField[] = ['amount', 'fiat_amount', 'payee', 'memo', 'asset_quantity']
      const encrypted = await encryption.encryptRecord(payload, fieldsToEncrypt, userId)
      Object.assign(payload, {
        amount_encrypted: encrypted.amount_encrypted,
        fiat_amount_encrypted: encrypted.fiat_amount_encrypted,
        payee_encrypted: encrypted.payee_encrypted,
        memo_encrypted: encrypted.memo_encrypted,
        asset_quantity_encrypted: encrypted.asset_quantity_encrypted
      })
      // Remove plaintext - columns have been dropped
      delete payload.amount
      delete payload.fiat_amount
      delete payload.payee
      delete payload.memo
      delete payload.asset_quantity
    } catch (e) {
      console.error('[Encryption] Failed to encrypt transaction fields:', e)
      throw new Error('Encryption is required but failed')
    }

    let data: Transaction | null = null
    try {
      data = await supabaseRequest<Transaction>(
        client => client
          .from('transactions')
          .insert(payload)
          .select(TRANSACTION_FULL_FIELDS)
          .single(),
        { context: 'transactions.add', retries: 1 }
      )
    } catch (err) {
      // Rollback
      transactions.value = transactions.value.filter(t => t.id !== tempId)
      broadcast('rollback', { id: tempId })
      persistSnapshot()
      throw err
    }

    // Decrypt the response (needed for balance calculations)
    if (data) {
      const decrypted = await decryptTransactions([data])
      data = decrypted[0]
    }

    // Replace optimistic with real
    const idx = transactions.value.findIndex(t => t.id === tempId)
    if (idx !== -1 && data) transactions.value[idx] = data as Transaction
    if (data) broadcast('confirm', { tempId, transaction: data })
    persistSnapshot()
    await updateTagUsageFromTransaction(data as Transaction)
    
    // Smart invalidation: only invalidate affected ranges based on transaction date
    const { useRealtimeStore } = await import('@/stores/realtime')
    useRealtimeStore().invalidateAffectedRanges((data as Transaction).date)

    // Adjust account balances according to the new transaction
    try {
      await applyTransactionEffects(data as Transaction, 'apply')

      // Validate that balances were updated correctly
      const affectedAccountIds = [
        (data as Transaction).from_account_id,
        (data as Transaction).to_account_id
      ].filter(Boolean) as string[]
      
      if (affectedAccountIds.length > 0) {
        // Quick validation: check that accounts still exist and have valid balances
        for (const accountId of affectedAccountIds) {
          const account = getAccountById(accountId)
          if (!account) {
            console.warn(`Account ${accountId} not found after transaction effects - may need reconciliation`)
          } else if (account.current_balance === null || account.current_balance === undefined) {
            console.warn(`Account ${account.name} has null balance after transaction - may need reconciliation`)
          }
        }
      }

      // Check if we should generate a new checkpoint (every 50 transactions after 500 total)
      if (userId) {
        const { checkAndGenerateCheckpoint } = await import('@/utils/checkpoints')
        void checkAndGenerateCheckpoint(userId)
      }
    } catch (e) {
      const errorMessage = e instanceof Error ? e.message : 'Unknown error'
      console.error('Failed to apply transaction effects:', e)
      console.error('Transaction data:', {
        id: data?.id,
        type: data?.transaction_type,
        from_account_id: data?.from_account_id,
        to_account_id: data?.to_account_id,
        asset_quantity: data?.asset_quantity,
        amount: data?.amount,
        fiat_amount: data?.fiat_amount
      })
      
      // Show user-friendly error notification
      // Note: If you have a toast/notification system, import it here
      // For now, we log the error and attempt automatic reconciliation
      console.warn(
        'Transaction added, but balance update failed. ' +
        'Your balance may be incorrect. Automatic reconciliation will be attempted.'
      )
      
      // Schedule automatic reconciliation attempt
      setTimeout(async () => {
        try {
          const affectedAccountIds = [
            (data as Transaction).from_account_id,
            (data as Transaction).to_account_id
          ].filter(Boolean) as string[]
          
          if (affectedAccountIds.length > 0) {
            console.log('[TransactionEffects] Attempting automatic reconciliation for affected accounts')
            for (const accountId of affectedAccountIds) {
              await recalculateAccountBalances(accountId)
            }
          }
        } catch (reconcileError) {
          console.error('[TransactionEffects] Automatic reconciliation failed:', reconcileError)
        }
      }, 2000)
      
      // In development, still throw to help debug
      if (import.meta.env.DEV) {
        throw new Error(`Transaction effects failed: ${errorMessage}`)
      }
    }

    // Increment version to trigger reactive updates in views
    transactionsVersion.value++

    return data as Transaction
  }

  const updateTransaction = async (id: string, updates: Partial<Transaction>) => {
    // Block writes in demo mode
    const { guardWrite } = useDemoMode()
    if (guardWrite()) return

    const before = transactions.value.find(t => t.id === id)
    if (!before) return

    // Invalidate portfolio snapshots since we're updating a transaction
    const { invalidatePortfolioSnapshots } = await import('@/composables/usePortfolioMetrics')
    void invalidatePortfolioSnapshots()

    // Invalidate cashflow checkpoints since we're updating a transaction
    const { invalidateCashflowCheckpoints } = await import('@/composables/useCashflow')
    void invalidateCashflowCheckpoints()

    // Invalidate budget spent cache since we're updating a transaction
    const { useBudgetStore } = await import('@/stores/budget')
    useBudgetStore().invalidateSpentCache()

    // Invalidate net worth checkpoints on or after this transaction date
    if (before.user_id && before.date) {
      const { invalidateCheckpointsAfter } = await import('@/utils/checkpoints')
      void invalidateCheckpointsAfter(before.user_id, new Date(before.date))
    }

    // Invalidate Statistics.vue overview caches (net worth change, spending trends)
    // Invalidate both old and new month if date is changing
    if (before.user_id) {
      const datesToInvalidate = [before.date]
      if (updates.date && updates.date !== before.date) {
        datesToInvalidate.push(updates.date)
      }

      for (const date of datesToInvalidate) {
        if (!date) continue
        const txDate = new Date(date)
        const year = txDate.getFullYear()
        const month = txDate.getMonth()
        const monthKeyStr = `${year}-${String(month + 1).padStart(2, '0')}`

        // Clear localStorage cache (overview income/outflows for net worth change card)
        const overviewCacheKey = `overview_month_txs_v2_${before.user_id}_${monthKeyStr}`
        try {
          localStorage.removeItem(overviewCacheKey)
        } catch {}

        // Clear sessionStorage cache (spending trends chart)
        const spendingCacheKey = `overview_spending_${before.user_id}_${year}_${month}`
        try {
          sessionStorage.removeItem(spendingCacheKey)
        } catch {}
      }
    }

    const merged = { ...before, ...updates }
    transactions.value = transactions.value.map(t => (t.id === id ? (merged as Transaction) : t))
    broadcast('update', { id, updates })
    persistSnapshot()

    if (!before.user_id) {
      throw new Error('Cannot update transaction without user_id')
    }

    // Encrypt updated fields
    const encryptedUpdates: any = { ...updates }
    const nextType = updates.transaction_type ?? before.transaction_type
    const nextPayee = updates.payee ?? before.payee
    const shouldBackfillHash = updates.budget_category_id !== undefined && !before.payee_hash && !!nextPayee

    if (updates.payee !== undefined || updates.transaction_type !== undefined || shouldBackfillHash) {
      if ((nextType === 'inflow' || nextType === 'outflow') && nextPayee) {
        const hash = await computePayeeHash(before.user_id, nextPayee, nextType)
        if (hash) {
          encryptedUpdates.payee_hash = hash
        }
      } else {
        encryptedUpdates.payee_hash = null
      }
    }
    
    // Always encrypt - plaintext columns have been dropped
    try {
      const encryptableFields: EncryptableField[] = ['amount', 'fiat_amount', 'payee', 'memo', 'asset_quantity']
      const fieldsToEncrypt = encryptableFields.filter(f => f in updates)
      if (fieldsToEncrypt.length > 0) {
        const encrypted = await encryption.encryptRecord(updates as Record<string, unknown>, fieldsToEncrypt, before.user_id)
        // Only add encrypted versions of fields that were actually updated
        for (const field of fieldsToEncrypt) {
          const encryptedField = `${field}_encrypted`
          if (encryptedField in encrypted) {
            encryptedUpdates[encryptedField] = encrypted[encryptedField]
          }
        }
        // Remove plaintext - columns have been dropped
        for (const field of fieldsToEncrypt) {
          delete encryptedUpdates[field]
        }
      }
    } catch (e) {
      console.error('[Encryption] Failed to encrypt transaction update fields:', e)
      throw new Error('Encryption is required but failed')
    }

    let data: Transaction | null = null
    try {
      data = await supabaseRequest<Transaction>(
        client => client
          .from('transactions')
          .update(encryptedUpdates)
          .eq('id', id)
          .select(TRANSACTION_FULL_FIELDS)
          .single(),
        { context: 'transactions.update', retries: 1 }
      )
    } catch (err) {
      // Rollback
      const idx = transactions.value.findIndex(t => t.id === id)
      if (idx !== -1 && before) transactions.value[idx] = before
      broadcast('rollbackUpdate', { id, before })
      persistSnapshot()
      throw err
    }

    // Decrypt the response (needed for balance calculations)
    if (data) {
      const decrypted = await decryptTransactions([data])
      data = decrypted[0]
    }

    const idx = transactions.value.findIndex(t => t.id === id)
    if (idx !== -1 && data) transactions.value[idx] = data as Transaction
    if (data) broadcast('confirmUpdate', data)
    persistSnapshot()
    await updateTagUsageFromTransaction(data as Transaction, before)

    // Smart invalidation: invalidate affected ranges for both old and new dates
    const { useRealtimeStore } = await import('@/stores/realtime')
    useRealtimeStore().invalidateAffectedRanges(before.date)
    useRealtimeStore().invalidateAffectedRanges((data as Transaction).date)

    // Revert previous effects and apply new ones
    try {
      await applyTransactionEffects(before, 'revert')
      await applyTransactionEffects(data as Transaction, 'apply')
    } catch (e) {
      console.warn('Failed to reconcile transaction effects on update:', e)
    }

    // Increment version to trigger reactive updates in views
    transactionsVersion.value++

    return data as Transaction
  }

  const deleteTransaction = async (id: string) => {
    // Block writes in demo mode
    const { guardWrite } = useDemoMode()
    if (guardWrite()) return

    // Invalidate metadata cache since we're deleting a transaction
    const { useMetadataStore } = await import('@/stores/metadata')
    useMetadataStore().invalidateFirstTxDate()

    // Invalidate portfolio snapshots since we're deleting a transaction
    const { invalidatePortfolioSnapshots } = await import('@/composables/usePortfolioMetrics')
    void invalidatePortfolioSnapshots()

    // Invalidate cashflow checkpoints since we're deleting a transaction
    const { invalidateCashflowCheckpoints } = await import('@/composables/useCashflow')
    void invalidateCashflowCheckpoints()

    // Invalidate budget spent cache since we're deleting a transaction
    const { useBudgetStore } = await import('@/stores/budget')
    useBudgetStore().invalidateSpentCache()

    const beforeList = transactions.value
    const tx = transactions.value.find(t => t.id === id) || null

    // Invalidate net worth checkpoints on or after this transaction date
    if (tx?.user_id && tx.date) {
      const { invalidateCheckpointsAfter } = await import('@/utils/checkpoints')
      void invalidateCheckpointsAfter(tx.user_id, new Date(tx.date))
    }

    // Invalidate Statistics.vue overview caches (net worth change, spending trends)
    if (tx?.user_id && tx.date) {
      const txDate = new Date(tx.date)
      const year = txDate.getFullYear()
      const month = txDate.getMonth()
      const monthKeyStr = `${year}-${String(month + 1).padStart(2, '0')}`

      // Clear localStorage cache (overview income/outflows for net worth change card)
      const overviewCacheKey = `overview_month_txs_v2_${tx.user_id}_${monthKeyStr}`
      try {
        localStorage.removeItem(overviewCacheKey)
      } catch {}

      // Clear sessionStorage cache (spending trends chart)
      const spendingCacheKey = `overview_spending_${tx.user_id}_${year}_${month}`
      try {
        sessionStorage.removeItem(spendingCacheKey)
      } catch {}
    }

    transactions.value = transactions.value.filter(t => t.id !== id)
    broadcast('delete', { id, transaction: tx })
    persistSnapshot()

    try {
      await supabaseRequest(
        client => client
          .from('transactions')
          .delete()
          .eq('id', id),
        { context: 'transactions.delete', retries: 1 }
      )
    } catch (err) {
      transactions.value = beforeList
      broadcast('rollbackDelete', { id, transaction: tx })
      persistSnapshot()
      throw err
    }

    broadcast('confirmDelete', { id })

    // Smart invalidation: only invalidate affected ranges based on transaction date
    const { useRealtimeStore } = await import('@/stores/realtime')
    useRealtimeStore().invalidateAffectedRanges(tx?.date)

    // Revert the effects of the deleted transaction
    if (tx) {
      try {
        await applyTransactionEffects(tx, 'revert')
      } catch (e) {
        console.warn('Failed to revert transaction effects on delete:', e)
      }
    }
    persistSnapshot()
  }

  // BroadcastChannel helpers
  let bc: BroadcastChannel | null = null
  const ensureBC = () => {
    if (typeof window === 'undefined') return
    if (!bc) {
      try {
        bc = new BroadcastChannel(TRANSACTION_BC)
        bc.onmessage = (event: MessageEvent) => {
          const { type, payload } = event.data || {}
          switch (type) {
            case 'insert':
              transactions.value.unshift(payload)
              persistSnapshot()
              break
            case 'confirm': {
              const { tempId, transaction } = payload || {}
              const row = transaction as Transaction | undefined
              if (!row?.id) break
              let idx = transactions.value.findIndex(t => t.id === row.id)
              if (idx !== -1) {
                transactions.value[idx] = row
              } else if (tempId) {
                const tempIdx = transactions.value.findIndex(t => t.id === tempId)
                if (tempIdx !== -1) transactions.value[tempIdx] = row
                else transactions.value.unshift(row)
              } else {
                transactions.value.unshift(row)
              }
              persistSnapshot()
              break
            }
            case 'update': {
              const { id, updates } = payload || {}
              if (!id || !updates) break
              transactions.value = transactions.value.map(t => (t.id === id ? { ...t, ...updates } : t))
              persistSnapshot()
              break
            }
            case 'confirmUpdate': {
              const row = payload as Transaction | undefined
              if (row?.id) {
                const idx = transactions.value.findIndex(t => t.id === row.id)
                if (idx !== -1) transactions.value[idx] = row
                else transactions.value.unshift(row)
                persistSnapshot()
              }
              break
            }
            case 'delete': {
              const { id } = payload || {}
              if (!id) break
              transactions.value = transactions.value.filter(t => t.id !== id)
              persistSnapshot()
              break
            }
            case 'confirmDelete': {
              const { id } = payload || {}
              if (!id) break
              transactions.value = transactions.value.filter(t => t.id !== id)
              persistSnapshot()
              break
            }
            case 'rollback': {
              const { id } = payload || {}
              if (!id) break
              transactions.value = transactions.value.filter(t => t.id !== id)
              persistSnapshot()
              break
            }
            case 'rollbackUpdate': {
              const { id, before } = payload || {}
              if (!id) break
              if (before) {
                const idx = transactions.value.findIndex(t => t.id === id)
                if (idx !== -1) transactions.value[idx] = before
                else transactions.value.unshift(before)
              }
              persistSnapshot()
              break
            }
            case 'rollbackDelete': {
              const { transaction } = payload || {}
              if (transaction?.id) {
                const exists = transactions.value.some(t => t.id === transaction.id)
                if (!exists) transactions.value.unshift(transaction)
                else transactions.value = transactions.value.map(t => (t.id === transaction.id ? transaction : t))
              }
              persistSnapshot()
              break
            }
            default:
              break
          }
        }
      } catch {
        bc = null
      }
    }
  }

  const broadcast = (type: string, payload: any) => {
    ensureBC()
    try {
      bc?.postMessage({ type, payload })
    } catch {
      // ignore
    }
  }

  // Initialize BC eagerly
  ensureBC()

  // ----- Helpers for balance updates -----
  const isInvestmentCategory = (category: AccountCategory) =>
    ['stocks', 'crypto', 'commodities', 'forex', 'real_estate'].includes(category)

  const isCashLikeCategory = (category: AccountCategory) =>
    ['on_budget', 'off_budget_main_currency'].includes(category)

  const getAccountById = (id?: string): Account | null => {
    if (!id) return null
    const aStore = useAccountsStore()
    const account = aStore.accounts.find(a => a.id === id) || null
    return account
  }

  const getCategoryForAccount = (account?: Account | null): AccountCategory | null => {
    if (!account) return null
    const aStore = useAccountsStore()
    const type = aStore.accountTypes.find(t => t.id === account.account_type_id)
    return type?.category || null
  }

  const getDecimalsForAccount = (account?: Account | null): number => {
    const category = getCategoryForAccount(account)
    if (!category) return 2
    if (category === 'stocks') return 4
    if (category === 'crypto') return 8
    if (category === 'commodities') return 3
    if (category === 'forex') return 2
    return 2
  }

  const roundTo = (value: number, decimals: number) => {
    const factor = Math.pow(10, decimals)
    return Math.round(value * factor) / factor
  }

  const applyTransactionEffects = async (tx: Transaction, mode: 'apply' | 'revert') => {
    const aStore = useAccountsStore()
    const sign = mode === 'apply' ? 1 : -1

    const from = getAccountById(tx.from_account_id)
    const to = getAccountById(tx.to_account_id)
    const fromCat = getCategoryForAccount(from)
    const toCat = getCategoryForAccount(to)

    const updateAccount = async (account: Account, delta: number, retries = 3): Promise<void> => {
      // Retry logic to handle race conditions and account loading delays
      for (let attempt = 0; attempt < retries; attempt++) {
        try {
          // Get fresh account from store to ensure we have the latest balance
          // This is critical when processing multiple transactions in sequence
          const freshAccount = getAccountById(account.id)
          if (!freshAccount) {
            if (attempt < retries - 1) {
              // Account might still be loading, wait and retry
              await new Promise(resolve => setTimeout(resolve, 100 * (attempt + 1)))
              continue
            }
            throw new Error(`Account ${account.id} not found when applying transaction effects after ${retries} attempts`)
          }
          
          const decimals = getDecimalsForAccount(freshAccount)
          const oldBalance = freshAccount.current_balance || 0
          const newBalance = roundTo(oldBalance + delta, decimals)
          
          // Update balance
          await aStore.refreshAccountBalance(freshAccount.id, newBalance)
          
          // Verify the update succeeded by checking the account again
          const updated = getAccountById(account.id)
          if (!updated) {
            throw new Error(`Account ${account.id} disappeared after balance update`)
          }
          
          // Verify balance was actually updated (within rounding tolerance)
          const actualBalance = updated.current_balance || 0
          if (Math.abs(actualBalance - newBalance) > Math.pow(10, -decimals)) {
            if (attempt < retries - 1) {
              // Balance mismatch, retry
              await new Promise(resolve => setTimeout(resolve, 100 * (attempt + 1)))
              continue
            }
            throw new Error(`Balance update verification failed for ${updated.name}: expected ${newBalance}, got ${actualBalance}`)
          }
          
          // Ensure fiat is recalculated for investment types
          if (isInvestmentCategory(getCategoryForAccount(updated) as AccountCategory)) {
            await aStore.refreshAccountFiatValue(updated)
          }
          
          return // Success
        } catch (error) {
          if (attempt === retries - 1) {
            // Last attempt failed, throw the error
            throw error
          }
          // Wait before retrying
          await new Promise(resolve => setTimeout(resolve, 100 * (attempt + 1)))
        }
      }
    }

    if (tx.transaction_type === 'inflow') {
      if (from) {
        const fromCategory = getCategoryForAccount(from)
        if (fromCategory && isInvestmentCategory(fromCategory)) {
          // For investment accounts, use asset_quantity (primary amount only for now)
          const delta = tx.asset_quantity || 0
          await updateAccount(from, sign * delta)
        } else {
          // For regular accounts, calculate net effect: +inflow - outflow
          const outflow = tx.amount || 0          // Outflow amount (always in 'amount' field)
          const inflow = tx.fiat_amount || 0      // Inflow amount (always in 'fiat_amount' field)  
          const netDelta = inflow - outflow       // Net effect: +inflow - outflow
          await updateAccount(from, sign * netDelta)
        }
      }
      return
    }

    if (tx.transaction_type === 'outflow') {
      if (from) {
        const fromCategory = getCategoryForAccount(from)
        if (fromCategory && isInvestmentCategory(fromCategory)) {
          // For investment accounts, use asset_quantity (primary amount only for now)  
          const delta = tx.asset_quantity || 0
          await updateAccount(from, sign * -delta)
        } else {
          // For regular accounts, calculate net effect: +inflow - outflow
          const outflow = tx.amount || 0          // Outflow amount (always in 'amount' field)
          const inflow = tx.fiat_amount || 0      // Inflow amount (always in 'fiat_amount' field)
          const netDelta = inflow - outflow       // Net effect: +inflow - outflow (same calculation for both types!)
          await updateAccount(from, sign * netDelta)
        }
      }
      return
    }

    if (tx.transaction_type === 'transfer') {
      const amountFiat = tx.amount || 0
      const qtyNative = tx.asset_quantity || 0

      const fromIsInv = !!fromCat && isInvestmentCategory(fromCat)
      const toIsInv = !!toCat && isInvestmentCategory(toCat)
      const fromIsCash = !!fromCat && isCashLikeCategory(fromCat)
      const toIsCash = !!toCat && isCashLikeCategory(toCat)

      // Apply native units for investment sides, fiat for cash sides
      if (from && to) {
        if (fromIsCash && toIsInv) {
          // Buy: cash -> investment
          await updateAccount(from, sign * -amountFiat)
          if (qtyNative && qtyNative !== 0) {
            await updateAccount(to, sign * qtyNative)
          }
        } else if (fromIsInv && toIsCash) {
          // Sell: investment -> cash
          if (qtyNative && qtyNative !== 0) await updateAccount(from, sign * -qtyNative)
          const inflowFiat = tx.fiat_amount || amountFiat
          await updateAccount(to, sign * inflowFiat)
        } else if (fromIsInv && toIsInv) {
          // Move between investment accounts (same asset units)
          if (qtyNative && qtyNative !== 0) {
            await updateAccount(from, sign * -qtyNative)
            await updateAccount(to, sign * qtyNative)
          }
        } else {
          // Default: fiat-to-fiat or unclassified
          await updateAccount(from, sign * -amountFiat)
          await updateAccount(to, sign * (tx.fiat_amount || amountFiat))
        }
      } else {
        // One-sided
        if (from) {
          if (fromIsInv && qtyNative && qtyNative !== 0) await updateAccount(from, sign * -qtyNative)
          else await updateAccount(from, sign * -amountFiat)
        }
        if (to) {
          if (toIsInv && qtyNative && qtyNative !== 0) await updateAccount(to, sign * qtyNative)
          else await updateAccount(to, sign * (tx.fiat_amount || amountFiat))
        }
      }
      return
    }

    if (tx.transaction_type === 'investment') {
      const amount = tx.amount || 0 // fiat
      const qty = tx.asset_quantity || 0 // native

      // Determine buy vs sell based on categories
      const fromIsInv = !!fromCat && isInvestmentCategory(fromCat)
      const toIsInv = !!toCat && isInvestmentCategory(toCat)
      const fromIsCash = !!fromCat && isCashLikeCategory(fromCat)
      const toIsCash = !!toCat && isCashLikeCategory(toCat)

      if (from && to) {
        if (fromIsCash && toIsInv) {
          // Buy: cash -> investment
          await updateAccount(from, sign * -amount)
          if (qty && qty !== 0) await updateAccount(to, sign * qty)
        } else if (fromIsInv && toIsCash) {
          // Sell: investment -> cash
          if (qty && qty !== 0) await updateAccount(from, sign * -qty)
          await updateAccount(to, sign * amount)
        } else {
          // Fallback: treat like transfer in native where possible
          if (from && fromIsCash) await updateAccount(from, sign * -amount)
          if (to && toIsCash) await updateAccount(to, sign * amount)
          if (from && fromIsInv && qty && qty !== 0) await updateAccount(from, sign * -qty)
          if (to && toIsInv && qty && qty !== 0) await updateAccount(to, sign * qty)
        }
      } else if (to) {
        // One-sided receive
        if (toIsInv) {
          if (qty && qty !== 0) await updateAccount(to, sign * qty)
        } else if (toIsCash) {
          await updateAccount(to, sign * amount)
        }
      } else if (from) {
        // One-sided send
        if (fromIsInv) {
          if (qty && qty !== 0) await updateAccount(from, sign * -qty)
        } else if (fromIsCash) {
          await updateAccount(from, sign * -amount)
        }
      }
      return
    }
  }

  const isFresh = () => {
    const fresh = lastFetchTimestamp.value > 0 && (Date.now() - lastFetchTimestamp.value) < TIME.FIVE_MINUTES
    return fresh
  }

  /**
   * Recalculate account balances from all transactions.
   * This is useful for fixing discrepancies when balances get out of sync.
   * 
   * @param accountId - Optional account ID to recalculate. If not provided, recalculates all accounts.
   */
  const recalculateAccountBalances = async (accountId?: string, cancellationSignal?: { value: boolean }) => {
    const aStore = useAccountsStore()
    console.log('[TransactionEffects] Recalculating account balances', accountId ? `for account ${accountId}` : 'for all accounts')
    
    // Get all accounts to recalculate
    const accountsToRecalculate = accountId 
      ? aStore.accounts.filter(a => a.id === accountId)
      : aStore.accounts
    
    if (accountsToRecalculate.length === 0) {
      console.warn('[TransactionEffects] No accounts found to recalculate')
      return
    }

    // Get account IDs
    const accountIds = accountsToRecalculate.map(a => a.id)
    
    // Check for cancellation before starting
    if (cancellationSignal?.value) {
      throw new Error('Recalculation was cancelled')
    }
    
    // Fetch all transactions for these accounts
    const allTransactions = await fetchTransactionsForAccounts(accountIds)
    
    // Store initial transaction snapshot to detect changes
    const initialTxIds = new Set(allTransactions.map(tx => tx.id))
    const initialTxCount = allTransactions.length
    
    // Sort transactions by date and created_at to process in chronological order
    const sortedTransactions = [...allTransactions].sort((a, b) => {
      const dateA = new Date(a.date || a.created_at)
      const dateB = new Date(b.date || b.created_at)
      if (dateA.getTime() !== dateB.getTime()) {
        return dateA.getTime() - dateB.getTime()
      }
      // If same date, use created_at for consistent ordering
      return new Date(a.created_at).getTime() - new Date(b.created_at).getTime()
    })

    console.log(`[TransactionEffects] Processing ${sortedTransactions.length} transactions for ${accountsToRecalculate.length} account(s)`)

    // Initialize balances to 0 - we'll build them up from transactions
    const balances = new Map<string, number>()
    for (const account of accountsToRecalculate) {
      balances.set(account.id, 0)
    }

    // Process each transaction to build up balances
    for (const tx of sortedTransactions) {
      // Check for cancellation during processing
      if (cancellationSignal?.value) {
        // Check if transactions changed during processing
        const currentTransactions = await fetchTransactionsForAccounts(accountIds)
        const addedTxs = currentTransactions.filter(tx => !initialTxIds.has(tx.id))
        
        if (addedTxs.length > 0) {
          throw new Error(
            `Recalculation cancelled. ${addedTxs.length} new transaction(s) were added during processing. ` +
            `Please wait for all transactions to complete, then run the check again to ensure consistency.`
          )
        }
        throw new Error('Recalculation was cancelled. No changes were made.')
      }
      
      // Skip if this transaction doesn't affect any of our accounts
      const affectsFrom = tx.from_account_id && accountIds.includes(tx.from_account_id)
      const affectsTo = tx.to_account_id && accountIds.includes(tx.to_account_id)
      if (!affectsFrom && !affectsTo) continue

      console.log(`[Recalc] Processing transaction ${tx.id}:`, {
        type: tx.transaction_type,
        date: tx.date,
        from: tx.from_account_id,
        to: tx.to_account_id,
        asset_quantity: tx.asset_quantity,
        amount: tx.amount,
        fiat_amount: tx.fiat_amount,
        payee: tx.payee
      })

      // Apply transaction effects (but don't update database, just track in memory)
      const from = getAccountById(tx.from_account_id)
      const to = getAccountById(tx.to_account_id)
      const fromCat = getCategoryForAccount(from)
      const toCat = getCategoryForAccount(to)

      const fromIsInv = !!fromCat && isInvestmentCategory(fromCat)
      const toIsInv = !!toCat && isInvestmentCategory(toCat)
      const fromIsCash = !!fromCat && isCashLikeCategory(fromCat)
      const toIsCash = !!toCat && isCashLikeCategory(toCat)

      if (tx.transaction_type === 'transfer') {
        const amountFiat = tx.amount || 0
        const qtyNative = tx.asset_quantity || 0

        if (from && to) {
          if (fromIsCash && toIsInv) {
            // Buy: cash -> investment
            // Update cash account if it's in our list
            if (affectsFrom) {
              const fromCurrent = balances.get(from.id) || 0
              balances.set(from.id, fromCurrent - amountFiat)
            }
            // Always update investment account if it's in our list
            if (affectsTo && qtyNative && qtyNative !== 0) {
              const toCurrent = balances.get(to.id) || 0
              balances.set(to.id, toCurrent + qtyNative)
            }
          } else if (fromIsInv && toIsCash) {
            // Sell: investment -> cash
            // Always update investment account if it's in our list
            if (affectsFrom && qtyNative && qtyNative !== 0) {
              const fromCurrent = balances.get(from.id) || 0
              balances.set(from.id, fromCurrent - qtyNative)
            }
            // Update cash account if it's in our list
            if (affectsTo) {
              const inflowFiat = tx.fiat_amount || amountFiat
              const toCurrent = balances.get(to.id) || 0
              balances.set(to.id, toCurrent + inflowFiat)
            }
          } else if (fromIsInv && toIsInv) {
            // Move between investment accounts
            if (qtyNative && qtyNative !== 0) {
              if (affectsFrom) {
                const fromCurrent = balances.get(from.id) || 0
                balances.set(from.id, fromCurrent - qtyNative)
              }
              if (affectsTo) {
                const toCurrent = balances.get(to.id) || 0
                balances.set(to.id, toCurrent + qtyNative)
              }
            }
          } else {
            // Default: fiat-to-fiat
            if (affectsFrom) {
              const fromCurrent = balances.get(from.id) || 0
              balances.set(from.id, fromCurrent - amountFiat)
            }
            if (affectsTo) {
              const toCurrent = balances.get(to.id) || 0
              balances.set(to.id, toCurrent + (tx.fiat_amount || amountFiat))
            }
          }
        } else if (to && affectsTo) {
          if (toIsInv && qtyNative && qtyNative !== 0) {
            balances.set(to.id, (balances.get(to.id) || 0) + qtyNative)
          } else {
            balances.set(to.id, (balances.get(to.id) || 0) + (tx.fiat_amount || amountFiat))
          }
        } else if (from && affectsFrom) {
          if (fromIsInv && qtyNative && qtyNative !== 0) {
            balances.set(from.id, (balances.get(from.id) || 0) - qtyNative)
          } else {
            balances.set(from.id, (balances.get(from.id) || 0) - amountFiat)
          }
        }
      } else if (tx.transaction_type === 'investment') {
        const amount = tx.amount || 0
        const qty = tx.asset_quantity || 0

        if (from && to) {
          if (fromIsCash && toIsInv) {
            // Buy: cash -> investment
            if (affectsFrom) {
              const fromCurrent = balances.get(from.id) || 0
              balances.set(from.id, fromCurrent - amount)
            }
            if (affectsTo && qty && qty !== 0) {
              const toCurrent = balances.get(to.id) || 0
              balances.set(to.id, toCurrent + qty)
            }
          } else if (fromIsInv && toIsCash) {
            // Sell: investment -> cash
            if (affectsFrom && qty && qty !== 0) {
              const fromCurrent = balances.get(from.id) || 0
              balances.set(from.id, fromCurrent - qty)
            }
            if (affectsTo) {
              const toCurrent = balances.get(to.id) || 0
              balances.set(to.id, toCurrent + amount)
            }
          }
        } else if (to && affectsTo && toIsInv && qty && qty !== 0) {
          const toCurrent = balances.get(to.id) || 0
          balances.set(to.id, toCurrent + qty)
        } else if (from && affectsFrom && fromIsInv && qty && qty !== 0) {
          const fromCurrent = balances.get(from.id) || 0
          balances.set(from.id, fromCurrent - qty)
        }
      } else if (tx.transaction_type === 'inflow') {
        // For inflow: from_account receives the value
        // Starting balance: from_account_id = investment account, to_account_id = null
        if (from && affectsFrom) {
          if (fromIsInv) {
            const delta = tx.asset_quantity || 0
            const current = balances.get(from.id) || 0
            balances.set(from.id, current + delta)
          } else {
            const outflow = tx.amount || 0
            const inflow = tx.fiat_amount || 0
            const netDelta = inflow - outflow
            const current = balances.get(from.id) || 0
            balances.set(from.id, current + netDelta)
          }
        }
      } else if (tx.transaction_type === 'outflow') {
        if (from && affectsFrom) {
          if (fromIsInv) {
            const delta = tx.asset_quantity || 0
            balances.set(from.id, (balances.get(from.id) || 0) - delta)
          } else {
            const outflow = tx.amount || 0
            const inflow = tx.fiat_amount || 0
            const netDelta = inflow - outflow
            balances.set(from.id, (balances.get(from.id) || 0) + netDelta)
          }
        }
      }
    }

    // Final check for cancellation before updating balances
    if (cancellationSignal?.value) {
      // Check if transactions changed during processing
      const currentTransactions = await fetchTransactionsForAccounts(accountIds)
      const addedTxs = currentTransactions.filter(tx => !initialTxIds.has(tx.id))
      
      if (addedTxs.length > 0) {
        throw new Error(
          `Recalculation cancelled. ${addedTxs.length} new transaction(s) were added during processing. ` +
          `Please wait for all transactions to complete, then run the check again to ensure consistency.`
        )
      }
      throw new Error('Recalculation was cancelled before updating balances. No changes were made.')
    }
    
    // Verify transaction set hasn't changed
    const finalTransactions = await fetchTransactionsForAccounts(accountIds)
    if (finalTransactions.length !== initialTxCount) {
      const addedTxs = finalTransactions.filter(tx => !initialTxIds.has(tx.id))
      if (addedTxs.length > 0) {
        throw new Error(
          `${addedTxs.length} new transaction(s) were added during recalculation. ` +
          `This could cause inconsistent balances. Please run the check again after all transactions are complete.`
        )
      }
    }
    
    // Update account balances in the store and database
    const updates: Array<{ account: Account; oldBalance: number; newBalance: number }> = []
    for (const account of accountsToRecalculate) {
      // Check for cancellation before each update
      if (cancellationSignal?.value) {
        throw new Error(
          `Recalculation cancelled. ${updates.length} account(s) were already updated. ` +
          `Please run the check again to ensure all balances are consistent.`
        )
      }
      
      const calculatedBalance = balances.get(account.id) || 0
      const currentBalance = account.current_balance || 0
      
      if (Math.abs(calculatedBalance - currentBalance) > 0.0001) {
        updates.push({ account, oldBalance: currentBalance, newBalance: calculatedBalance })
        await aStore.refreshAccountBalance(account.id, calculatedBalance)
        // Recalculate fiat value for investment accounts
        if (isInvestmentCategory(getCategoryForAccount(account) as AccountCategory)) {
          const updated = getAccountById(account.id)
          if (updated) await aStore.refreshAccountFiatValue(updated)
        }
      }
    }
    
    if (updates.length > 0) {
      console.log(`[TransactionEffects] Recalculated ${updates.length} account balance(s):`, 
        updates.map(u => `${u.account.name}: ${u.oldBalance} → ${u.newBalance}`).join(', '))
    }
  }

  /**
   * Check data integrity by comparing calculated balances with stored balances
   * Returns list of accounts with discrepancies
   * @param cancellationSignal - Optional ref to check for cancellation
   */
  const checkDataIntegrity = async (cancellationSignal?: { value: boolean }): Promise<Array<{ account: Account; expected: number; actual: number; difference: number }>> => {
    const aStore = useAccountsStore()
    const issues: Array<{ account: Account; expected: number; actual: number; difference: number }> = []
    
    // Get all accounts and their transactions
    for (const account of aStore.accounts) {
      // Check for cancellation
      if (cancellationSignal?.value) {
        throw new Error('Data integrity check was cancelled')
      }
      
      // Get all transactions for this account
      const accountTransactions = await fetchTransactionsForAccounts([account.id])
      
      if (accountTransactions.length === 0) {
        // No transactions, balance should be 0 (or starting balance if it's an investment account)
        const expectedBalance = account.current_balance || 0
        const actualBalance = account.current_balance || 0
        if (Math.abs(expectedBalance - actualBalance) > 0.01) {
          issues.push({ account, expected: expectedBalance, actual: actualBalance, difference: Math.abs(expectedBalance - actualBalance) })
        }
        continue
      }
      
      // Calculate expected balance from transactions using the same logic as recalculateAccountBalances
      const tempBalances = new Map<string, number>()
      tempBalances.set(account.id, 0)
      
      const sortedTransactions = [...accountTransactions].sort((a, b) => {
        const dateA = new Date(a.date || a.created_at)
        const dateB = new Date(b.date || b.created_at)
        if (dateA.getTime() !== dateB.getTime()) {
          return dateA.getTime() - dateB.getTime()
        }
        return new Date(a.created_at).getTime() - new Date(b.created_at).getTime()
      })
      
      // Process transactions (reuse the same logic from recalculateAccountBalances)
      const accountIds = [account.id]
      for (const tx of sortedTransactions) {
        const affectsFrom = tx.from_account_id && accountIds.includes(tx.from_account_id)
        const affectsTo = tx.to_account_id && accountIds.includes(tx.to_account_id)
        if (!affectsFrom && !affectsTo) continue
        
        const from = getAccountById(tx.from_account_id)
        const to = getAccountById(tx.to_account_id)
        const fromCat = getCategoryForAccount(from)
        const toCat = getCategoryForAccount(to)
        const fromIsInv = !!fromCat && isInvestmentCategory(fromCat)
        const toIsInv = !!toCat && isInvestmentCategory(toCat)
        const fromIsCash = !!fromCat && isCashLikeCategory(fromCat)
        const toIsCash = !!toCat && isCashLikeCategory(toCat)
        
        if (tx.transaction_type === 'transfer') {
          const qtyNative = tx.asset_quantity || 0
          const amountFiat = tx.amount || 0
          
          if (from && to) {
            if (fromIsCash && toIsInv && affectsTo && qtyNative !== 0) {
              tempBalances.set(account.id, (tempBalances.get(account.id) || 0) + qtyNative)
            } else if (fromIsInv && toIsCash && affectsFrom && qtyNative !== 0) {
              tempBalances.set(account.id, (tempBalances.get(account.id) || 0) - qtyNative)
            } else if (fromIsInv && toIsInv && qtyNative !== 0) {
              if (affectsFrom) tempBalances.set(account.id, (tempBalances.get(account.id) || 0) - qtyNative)
              if (affectsTo) tempBalances.set(account.id, (tempBalances.get(account.id) || 0) + qtyNative)
            } else {
              if (affectsFrom) tempBalances.set(account.id, (tempBalances.get(account.id) || 0) - amountFiat)
              if (affectsTo) tempBalances.set(account.id, (tempBalances.get(account.id) || 0) + (tx.fiat_amount || amountFiat))
            }
          }
        } else if (tx.transaction_type === 'inflow' && affectsFrom) {
          if (fromIsInv) {
            tempBalances.set(account.id, (tempBalances.get(account.id) || 0) + (tx.asset_quantity || 0))
          } else {
            const netDelta = (tx.fiat_amount || 0) - (tx.amount || 0)
            tempBalances.set(account.id, (tempBalances.get(account.id) || 0) + netDelta)
          }
        } else if (tx.transaction_type === 'outflow' && affectsFrom) {
          if (fromIsInv) {
            tempBalances.set(account.id, (tempBalances.get(account.id) || 0) - (tx.asset_quantity || 0))
          } else {
            const netDelta = (tx.fiat_amount || 0) - (tx.amount || 0)
            tempBalances.set(account.id, (tempBalances.get(account.id) || 0) + netDelta)
          }
        } else if (tx.transaction_type === 'investment') {
          const qty = tx.asset_quantity || 0
          if (fromIsCash && toIsInv && affectsTo && qty !== 0) {
            tempBalances.set(account.id, (tempBalances.get(account.id) || 0) + qty)
          } else if (fromIsInv && toIsCash && affectsFrom && qty !== 0) {
            tempBalances.set(account.id, (tempBalances.get(account.id) || 0) - qty)
          }
        }
      }
      
      const expectedBalance = tempBalances.get(account.id) || 0
      const actualBalance = account.current_balance || 0
      const difference = Math.abs(expectedBalance - actualBalance)
      
      // Check if difference is significant (more than 0.01 or 0.1% of balance, whichever is larger)
      const threshold = Math.max(0.01, Math.abs(actualBalance) * 0.001)
      if (difference > threshold) {
        issues.push({ account, expected: expectedBalance, actual: actualBalance, difference })
      }
    }
    
    return issues
  }

  return {
    // state
    transactions,
    transactionsVersion,
    loading,
    loadingMore,
    hasMore,
    error,
    sort,
    filters,
    sortedFiltered,
    // actions
    setSort,
    setFilters,
    fetchTransactions,
    fetchTransactionsForAccounts,
    fetchAllTransactions,
    loadMore,
    addTransaction,
    updateTransaction,
    deleteTransaction,
    recalculateAccountBalances,
    checkDataIntegrity,
    hydrateSnapshot,
    isFresh,

    // Reset all state (called on logout)
    $reset: () => {
      transactions.value = []
      transactionsVersion.value = 0
      loading.value = false
      error.value = null
      sort.value = { key: 'date', direction: 'desc' }
      filters.value = {}
      hydrated.value = false
      hydrationComplete.value = false
      hydratePromise.value = null
      allTransactionsLoaded.value = false
    }
  }
})

export const hydrateTransactionsSnapshot = async () => {
  const store = useTransactionsStore()
  await store.hydrateSnapshot()
}

