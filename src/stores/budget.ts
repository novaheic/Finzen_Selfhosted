import { defineStore } from 'pinia'
import { ref, computed } from 'vue'
import { supabaseRequest } from '@/supabase/request'
import type { BudgetCategory, BudgetEntry, BudgetLedgerRow } from '@/types'
import { appCacheGet, appCacheSet } from '@/utils/appCache'
import { TIME } from '@/constants'
import { encryption, type EncryptableField } from '@/utils/encryption'
import { useDemoMode } from '@/composables/useDemoMode'

interface BudgetSnapshot {
  ledger: BudgetLedgerRow[]
  entries: BudgetEntry[]
  categories: BudgetCategory[]
  timestamp?: number
}

const firstOfMonth = (d: Date) => {
  return new Date(d.getFullYear(), d.getMonth(), 1)
}

const pad2 = (n: number) => (n < 10 ? `0${n}` : `${n}`)
const localYMD = (d: Date) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`
const EPSILON = 0.0001
const previousMonthKeyFrom = (monthKeyStr: string): string => {
  const [year, month] = monthKeyStr.split('-').map(Number)
  const d = new Date(year, month - 1, 1)
  d.setMonth(d.getMonth() - 1)
  return localYMD(firstOfMonth(d))
}

export const useBudgetStore = defineStore('budget', () => {
  const selectedMonth = ref<Date>(firstOfMonth(new Date()))
  const categories = ref<BudgetCategory[]>([])
  const ledger = ref<BudgetLedgerRow[]>([])
  const entries = ref<BudgetEntry[]>([])
  const loading = ref(false)
  const error = ref<string | null>(null)
  const collapsed = ref<Set<string>>(new Set())
  const categoriesWithTransactions = ref<Set<string>>(new Set())
  // Cached monthly net income by month key 'YYYY-MM-01'
  const netIncomeByMonth = ref<Record<string, { inflows: number; outflows: number }>>({})

  const hydratedMonths = ref<Set<string>>(new Set())
  const lastFetchTimestamp = ref<number>(0)
  
  // Map for O(1) lookup of budget entries by category_id:month
  const entryMap = new Map<string, BudgetEntry>()

  const SNAPSHOT_KEY = (mk: string) => `budget:${mk}:v1` as const
  const SNAPSHOT_META_KEY = (mk: string) => `budgetMeta:${mk}:v1` as const

  const persistSnapshot = async (mk: string) => {
    if (typeof window === 'undefined') return
    const timestamp = Date.now()
    lastFetchTimestamp.value = timestamp
    const snapshot: BudgetSnapshot = {
      ledger: ledger.value,
      entries: entries.value,
      categories: categories.value,
      timestamp
    }
    await appCacheSet(SNAPSHOT_KEY(mk), snapshot)
    await appCacheSet(SNAPSHOT_META_KEY(mk), {
      categoriesWithTransactions: Array.from(categoriesWithTransactions.value)
    })
  }

  const hydrateForMonth = async (mk: string) => {
    if (typeof window === 'undefined') return
    if (hydratedMonths.value.has(mk)) return
    hydratedMonths.value.add(mk)
    try {
      const snap = await appCacheGet<BudgetSnapshot | null>(SNAPSHOT_KEY(mk))
      if (snap) {
        ledger.value = snap.ledger || []
        entries.value = snap.entries || []
        if (snap.categories && snap.categories.length > 0) {
          categories.value = snap.categories
        }
        if (snap.timestamp) {
          lastFetchTimestamp.value = snap.timestamp
        }
      }
    } catch {}
    try {
      const meta = await appCacheGet<{ categoriesWithTransactions: string[] }>(SNAPSHOT_META_KEY(mk))
      if (meta && Array.isArray(meta.categoriesWithTransactions)) {
        categoriesWithTransactions.value = new Set(meta.categoriesWithTransactions)
      }
    } catch {}
  }

  const monthKey = computed(() => localYMD(firstOfMonth(selectedMonth.value)))

  // In-flight request tracking to prevent duplicate concurrent fetches
  let categoriesFetchPromise: Promise<void> | null = null
  let ledgerFetchPromise: Promise<void> | null = null
  let ledgerFetchMonthKey: string | null = null
  let latestLedgerRequestId = 0

  const setMonth = (d: Date) => {
    selectedMonth.value = firstOfMonth(d)
    void hydrateForMonth(monthKey.value)
  }
  const prevMonth = () => {
    const d = new Date(selectedMonth.value)
    d.setMonth(d.getMonth() - 1)
    selectedMonth.value = firstOfMonth(d)
    void hydrateForMonth(monthKey.value)
  }
  const nextMonth = () => {
    const d = new Date(selectedMonth.value)
    d.setMonth(d.getMonth() + 1)
    selectedMonth.value = firstOfMonth(d)
    void hydrateForMonth(monthKey.value)
  }

  const fetchCategories = async () => {
    // Use the shared composable to ensure only one fetch across all systems
    const { useBudgetCategories } = await import('@/composables/useBudgetCategories')
    const budgetCategoriesComposable = useBudgetCategories()
    
    // If already fetching via composable, await that
    if (categoriesFetchPromise) {
      return categoriesFetchPromise
    }

    const promise = (async () => {
      try {
        // Fetch via composable which has module-level deduplication
        await budgetCategoriesComposable.fetchCategories()
        // Sync the store's categories with the composable's shared state
        categories.value = budgetCategoriesComposable.categories.value
      } finally {
        categoriesFetchPromise = null
      }
    })()

    categoriesFetchPromise = promise
    return promise
  }

  const fetchLedger = async (
    options?: { force?: boolean }
  ): Promise<void> => {
    const mk = monthKey.value
    const shouldForce = options?.force === true

    // Reuse in-flight fetch only for the same month
    if (!shouldForce && ledgerFetchPromise && ledgerFetchMonthKey === mk) {
      return ledgerFetchPromise
    }
    const requestId = ++latestLedgerRequestId
    const isLatestRequest = () => requestId === latestLedgerRequestId
    
    // Only hydrate from cache if not forcing a fresh fetch
    if (!shouldForce) {
      await hydrateForMonth(mk)
      const hasSnapshot = ledger.value.length > 0 || entries.value.length > 0
      if (hasSnapshot) {
        return fetchLedger({ force: true })
      }
    }

    let currentPromise: Promise<void> | null = null
    const promise = (async () => {
      // Skip fetch if we just updated (within 500ms) and not forcing
      const timeSinceLastFetch = Date.now() - lastFetchTimestamp.value
      if (!shouldForce && timeSinceLastFetch < 500) {
        return
      }

      if (isLatestRequest()) {
        loading.value = true
        error.value = null
      }
      try {
        await fetchCategories()
        if (!isLatestRequest()) return

        // PHASE 1 OPTIMIZATION: Incremental loading - only fetch current + previous month
        // Previous month needed for carry-over calculation
        const currentMonth = mk
        const prevMonth = previousMonthKeyFrom(currentMonth)
        
        // Fetch budget entries for current + previous month (incremental loading)
        // Add order by updated_at to force fresh data (avoid Supabase caching)
        let entryRows = await supabaseRequest<any>(
          client => client
            .from('budget_entries')
            .select('id, user_id, category_id, month, budgeted_amount_encrypted, balance_encrypted, prefill_source_month, created_at, updated_at')
            .in('month', [currentMonth, prevMonth])
            .order('updated_at', { ascending: false }),  // Force fresh query
          { context: 'budget.fetchLedger.entries', retries: 1 }
        ) as BudgetEntry[] | null

        // Decrypt budget entries
        if (entryRows && entryRows.length > 0) {
          try {
            const { useAuthStore } = await import('@/stores/auth')
            const userId = useAuthStore().user?.id
            if (userId) {
              const fieldsToDecrypt: EncryptableField[] = ['budgeted_amount', 'balance']
              entryRows = await encryption.decryptBatch(
                entryRows as unknown as Record<string, unknown>[],
                fieldsToDecrypt,
                userId
              ) as unknown as BudgetEntry[]
            }
          } catch (e) {
            console.error('[Encryption] Failed to decrypt budget entries, falling back to plaintext:', e)
          }
        }

        if (!isLatestRequest()) return
        entries.value = (entryRows || []) as BudgetEntry[]

        // PHASE 1 OPTIMIZATION: Build ledger using Map for O(1) lookups
        entryMap.clear()
        for (const entry of entryRows || []) {
          const key = `${entry.category_id}:${normalizeDate(entry.month)}`
          entryMap.set(key, entry)
        }

        // Build ledger rows for all categories × [current, previous] months
        const ledgerRows: BudgetLedgerRow[] = []
        for (const category of categories.value) {
          for (const month of [prevMonth, currentMonth]) {
            const key = `${category.id}:${month}`
            const entry = entryMap.get(key)
            const budgeted = entry?.budgeted_amount || 0
            
            // Calculate prior_carry: carry from month before this one
            let prior_carry = 0
            if (month === currentMonth) {
              // Current month: use previous month's stored balance as prior_carry
              const prevKey = `${category.id}:${prevMonth}`
              const prevEntry = entryMap.get(prevKey)
              // Use stored balance if available (will be null/0 for new categories or before backfill)
              prior_carry = prevEntry?.balance || 0
            }
            // Previous month's prior_carry will be set correctly after recalculateSpentAmounts

            ledgerRows.push({
              user_id: category.user_id,
              category_id: category.id,
              month: month,
              budgeted: budgeted,
              spent: 0, // Will be filled by recalculateSpentAmounts
              prior_carry: prior_carry,
              balance: budgeted + prior_carry // Will be recalculated after spent
            })
          }
        }

        const usedRows = await supabaseRequest<Array<{ budget_category_id: string | null }> | null>(
          client => client
            .from('transactions')
            .select('budget_category_id')
            .not('budget_category_id', 'is', null),
          { context: 'budget.fetchLedger.used', retries: 1 }
        )
        const used = new Set<string>()
        ;(usedRows || []).forEach(r => { if (r.budget_category_id) used.add(r.budget_category_id) })
        if (!isLatestRequest()) return
        categoriesWithTransactions.value = used

        // Recalculate spent amounts and fix balances client-side
        // This function now also recalculates balance = budgeted + prior_carry - spent
        const finalLedger = await recalculateSpentAmounts(ledgerRows)

        // PHASE 1 OPTIMIZATION: Fix prior_carry for current month using actual spent from previous month
        const ledgerMap = new Map<string, BudgetLedgerRow>()
        for (const row of finalLedger) {
          ledgerMap.set(`${row.category_id}:${normalizeDate(row.month)}`, row)
        }

        // Calculate and save balances for both months
        // This ensures we always have accurate balances stored for use as next month's prior_carry
        const balancesToSave: Array<{ categoryId: string; month: string; balance: number; entryId?: string }> = []

        for (const row of finalLedger) {
          const monthKey = normalizeDate(row.month)
          const entryKey = `${row.category_id}:${monthKey}`
          const entry = entryMap.get(entryKey)

          if (monthKey === prevMonth) {
            // Previous month: prefer stored balance (it already includes earlier-month carry chain).
            // Only calculate when balance is missing (legacy/new data).
            if (entry && entry.balance != null) {
              row.balance = entry.balance
            } else {
              row.balance = (row.budgeted || 0) + (row.prior_carry || 0) - (row.spent || 0)
              if (entry) {
                balancesToSave.push({
                  categoryId: row.category_id,
                  month: monthKey,
                  balance: row.balance,
                  entryId: entry.id
                })
              }
            }
          } else if (monthKey === currentMonth) {
            // Current month: Use previous month's calculated balance as prior_carry
            const prevRow = ledgerMap.get(`${row.category_id}:${prevMonth}`)
            if (prevRow) {
              row.prior_carry = prevRow.balance || 0
            }
            // Calculate current month's balance
            row.balance = (row.budgeted || 0) + row.prior_carry - (row.spent || 0)

            // Save if we have an entry and balance has changed
            if (entry && (entry.balance == null || Math.abs((entry.balance || 0) - row.balance) > EPSILON)) {
              balancesToSave.push({
                categoryId: row.category_id,
                month: monthKey,
                balance: row.balance,
                entryId: entry.id
              })
            }
          }
        }

        // Save updated balances to database (fire and forget - don't block UI)
        if (balancesToSave.length > 0) {
          void saveBalances(balancesToSave)
        }

        if (!isLatestRequest()) return
        // Single assignment to reactive state - UI only sees the final, correct values
        ledger.value = finalLedger

        // Auto-prefill budget entries for categories that don't have them yet
        // Must run after ledger.value is set since it reads spent via spentForCategoryInMonth()
        await autoPrefillMonth(currentMonth, prevMonth)

        if (!isLatestRequest()) return
        await persistSnapshot(mk)
      } catch (e: unknown) {
        if (isLatestRequest()) {
          error.value = e instanceof Error ? e.message : 'Failed to load budget'
        }
      } finally {
        if (isLatestRequest()) {
          loading.value = false
        }
        if (ledgerFetchPromise === currentPromise) {
          ledgerFetchPromise = null
          ledgerFetchMonthKey = null
        }
      }
    })()

    currentPromise = promise
    ledgerFetchPromise = promise
    ledgerFetchMonthKey = mk
    return promise
  }

  // Compute and cache net income (Inflows/Outflows) for a specific month (local month boundaries)
  const prefetchNetIncome = async (month?: Date) => {
    try {
      const target = month ? new Date(month) : new Date(selectedMonth.value)
      const start = firstOfMonth(target)
      const end = new Date(start.getFullYear(), start.getMonth() + 1, 1)

      // Get current user ID for data isolation
      const { useAuthStore } = await import('@/stores/auth')
      const auth = useAuthStore()
      const userId = auth.user?.id
      if (!userId) throw new Error('User not authenticated')

      // Identify on-budget accounts for inflows
      const { useAccounts } = await import('@/composables/useAccounts')
      const acc = useAccounts()
      try { await acc.initialize?.({ silent: true }) } catch {}
      const onBudgetIds = new Set((acc.accountsByCategory?.value?.on_budget || []).map(a => a.id))

      // Inflows: sum inflow transactions on on-budget accounts (exclude Starting Balance)
      let inflows = 0
      {
        let inflowRows = await supabaseRequest<Array<{ from_account_id: string; fiat_amount?: number; date: string; payee?: string; fiat_amount_encrypted?: string; payee_encrypted?: string }>>(
          client => client
            .from('transactions')
            .select('from_account_id, date, fiat_amount_encrypted, payee_encrypted')
            .eq('user_id', userId)
            .gte('date', `${start.getFullYear()}-${pad2(start.getMonth() + 1)}-01`)
            .lt('date', `${end.getFullYear()}-${pad2(end.getMonth() + 1)}-01`)
            .eq('transaction_type', 'inflow'),
          { context: 'budget.prefetchNetIncome.inflows', retries: 1 }
        )
        // Decrypt inflow rows
        if (inflowRows && inflowRows.length > 0) {
          try {
            const fieldsToDecrypt: EncryptableField[] = ['fiat_amount', 'payee']
            inflowRows = await encryption.decryptBatch(
              inflowRows as unknown as Record<string, unknown>[],
              fieldsToDecrypt,
              userId
            ) as unknown as typeof inflowRows
          } catch (e) {
            console.error('[Budget] Failed to decrypt inflow transactions:', e)
          }
        }
        ;(inflowRows || []).forEach(t => {
          if (!onBudgetIds.has(t.from_account_id)) return
          if (String(t.payee || '').toLowerCase() === 'starting balance') return
          inflows += Number(t.fiat_amount || 0)
        })
      }

      // Outflows: query transactions directly (not spent_by_month view) to support encrypted-only mode
      await fetchCategories()
      const investmentIds = (categories.value || [])
        .filter(c => c.parent_id && String(c.name || '').toLowerCase() === 'investments')
        .map(c => c.id)

      let outflows = 0
      {
        let outflowRows = await supabaseRequest<Array<{ budget_category_id: string; amount?: number; from_account_id: string; amount_encrypted?: string }>>(
          client => client
            .from('transactions')
            .select('budget_category_id, from_account_id, amount_encrypted')
            .eq('user_id', userId)
            .gte('date', `${start.getFullYear()}-${pad2(start.getMonth() + 1)}-01`)
            .lt('date', `${end.getFullYear()}-${pad2(end.getMonth() + 1)}-01`)
            .eq('transaction_type', 'outflow'),
          { context: 'budget.prefetchNetIncome.outflows', retries: 1 }
        )
        // Decrypt outflow rows
        if (outflowRows && outflowRows.length > 0) {
          try {
            const fieldsToDecrypt: EncryptableField[] = ['amount']
            outflowRows = await encryption.decryptBatch(
              outflowRows as unknown as Record<string, unknown>[],
              fieldsToDecrypt,
              userId
            ) as unknown as typeof outflowRows
          } catch (e) {
            console.error('[Budget] Failed to decrypt outflow transactions:', e)
          }
        }
        ;(outflowRows || []).forEach(r => {
          // Only count transactions from on-budget accounts
          if (!onBudgetIds.has(r.from_account_id)) return
          // Exclude Investments category
          if (investmentIds.includes(r.budget_category_id)) return
          outflows += Number(r.amount || 0)
        })
      }

      const key = `${start.getFullYear()}-${pad2(start.getMonth() + 1)}-01`
      netIncomeByMonth.value[key] = {
        inflows: Number(inflows.toFixed(2)),
        outflows: Number(outflows.toFixed(2))
      }
    } catch {
      // Non-fatal; leave cache empty for this month
    }
  }

  const getNetIncomeForMonth = (month?: Date): { inflows: number; outflows: number } | null => {
    const d = month ? firstOfMonth(month) : firstOfMonth(selectedMonth.value)
    const key = `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-01`
    return netIncomeByMonth.value[key] || null
  }

  const budgetForCategory = (categoryId: string): number => {
    const mk = monthKey.value
    const row = entries.value.find(e => e.category_id === categoryId && normalizeDate(e.month) === mk)
    return row?.budgeted_amount || 0
  }

  const normalizeDate = (v: unknown): string => {
    if (!v) return ''
    if (typeof v === 'string') return v.slice(0, 10)
    try { return localYMD(new Date(v as any)) } catch { return '' }
  }

  const spentForCategory = (categoryId: string): number => {
    const mk = monthKey.value
    for (const r of ledger.value) {
      if (r.category_id === categoryId && normalizeDate(r.month) === mk) return r.spent || 0
    }
    return 0
  }

  const priorForCategory = (categoryId: string): number => {
    // Carryover is the PREVIOUS month's balance
    // We use the stored/calculated balance from the ledger instead of recalculating
    const prevKey = previousMonthKey()
    let prevRow: BudgetLedgerRow | null = null
    for (const r of ledger.value) {
      if (r.category_id !== categoryId) continue
      const m = normalizeDate(r.month)
      if (m === prevKey) { prevRow = r; break }
    }
    if (prevRow) {
      // Use the stored balance directly (calculated during fetchLedger)
      return Number(prevRow.balance || 0)
    }
    // Fallback: latest balance before selected month (if no exact previous row exists)
    const mk = monthKey.value
    let latestBefore: BudgetLedgerRow | null = null
    for (const r of ledger.value) {
      if (r.category_id !== categoryId) continue
      const m = normalizeDate(r.month)
      if (m < mk) {
        if (!latestBefore || m > normalizeDate(latestBefore.month)) {
          latestBefore = r
        }
      }
    }
    return latestBefore ? (Number(latestBefore.budgeted || 0) + Number(latestBefore.prior_carry || 0) - Number(latestBefore.spent || 0)) : 0
  }

  const balanceForCategory = (categoryId: string): number => {
    const mk = monthKey.value
    for (const r of ledger.value) {
      if (r.category_id === categoryId && normalizeDate(r.month) === mk) return r.balance || 0
    }
    // compute fallback
    const b = budgetForCategory(categoryId)
    const p = priorForCategory(categoryId)
    const s = spentForCategory(categoryId)
    const balance = b + p - s
    // Normalize negative zero and tiny negative values to prevent -€0.00 display
    return Math.abs(balance) < 0.005 ? 0 : balance
  }

  const previousMonthKey = (): string => {
    const d = new Date(selectedMonth.value)
    d.setMonth(d.getMonth() - 1)
    return localYMD(firstOfMonth(d))
  }

  const lastMonthSpentForCategory = (categoryId: string): number => {
    const prevKey = previousMonthKey()
    for (const r of ledger.value) {
      if (r.category_id === categoryId && normalizeDate(r.month) === prevKey) return r.spent || 0
    }
    return 0
  }

  // Get spent for a specific month key
  const spentForCategoryInMonth = (categoryId: string, targetMonthKey: string): number => {
    for (const r of ledger.value) {
      if (r.category_id === categoryId && normalizeDate(r.month) === targetMonthKey) return r.spent || 0
    }
    return 0
  }

  // Check if a month has ended (we're past the last day of that month)
  const isMonthEnded = (monthKeyStr: string): boolean => {
    const [year, month] = monthKeyStr.split('-').map(Number)
    const endOfMonth = new Date(year, month, 0, 23, 59, 59) // Last day of the month
    return new Date() > endOfMonth
  }

  // Recalculate spent amounts client-side by fetching and aggregating transactions
  // This supports encrypted-only mode where database views have NULL plaintext amounts
  // Pure function: takes ledger array as input, returns modified ledger array (no reactive mutations)
  const recalculateSpentAmounts = async (inputLedger: BudgetLedgerRow[]): Promise<BudgetLedgerRow[]> => {
    try {
      // Get user ID
      const { useAuthStore } = await import('@/stores/auth')
      const auth = useAuthStore()
      const userId = auth.user?.id
      if (!userId || inputLedger.length === 0) return inputLedger

      // Check cache first (valid for 2 minutes)
      const mk = monthKey.value
      const CACHE_KEY = `budget_spent_${userId}_${mk}`
      const CACHE_DURATION = 2 * 60 * 1000 // 2 minutes
      try {
        const cachedStr = sessionStorage.getItem(CACHE_KEY)
        if (cachedStr) {
          const cached = JSON.parse(cachedStr) as { data: Record<string, Record<string, number>>; timestamp: number }
          if (cached.timestamp && (Date.now() - cached.timestamp < CACHE_DURATION)) {
            // Apply cached spent amounts to ledger and return
            return inputLedger.map(row => {
              const cachedSpent = cached.data?.[normalizeDate(row.month)]?.[row.category_id] || 0
              const newBalance = (row.budgeted || 0) + (row.prior_carry || 0) - cachedSpent
              return { ...row, spent: cachedSpent, balance: newBalance }
            })
          }
        }
      } catch {}

      // Get unique month keys from ledger
      const monthKeys = new Set(inputLedger.map(r => normalizeDate(r.month)))
      if (monthKeys.size === 0) return inputLedger

      // Get date range to query (limit to 6 months max for performance)
      const sortedMonths = Array.from(monthKeys).sort()
      const latestMonth = sortedMonths[sortedMonths.length - 1]
      const sixMonthsAgo = sortedMonths[Math.max(0, sortedMonths.length - 6)]
      const earliestMonth = sixMonthsAgo // Use 6 months ago or earliest available

      // Parse month strings to get date range
      const [startYear, startMonth] = earliestMonth.split('-').map(Number)
      const [endYear, endMonth] = latestMonth.split('-').map(Number)
      const startDate = localYMD(new Date(startYear, startMonth - 1, 1))
      const endDate = localYMD(new Date(endYear, endMonth, 0)) // Last day of end month

      // Fetch outflow and transfer transactions for all months in ledger
      // Transfers to investment/off-budget accounts are categorized as Investments/Savings/Debts
      let txData = await supabaseRequest<Array<{ date: string; amount?: number; budget_category_id: string; from_account_id: string; transaction_type: string; amount_encrypted?: string }>>(
        client => client
          .from('transactions')
          .select('id, date, budget_category_id, from_account_id, transaction_type, amount_encrypted')
          .eq('user_id', userId)
          .in('transaction_type', ['outflow', 'transfer', 'investment'])
          .gte('date', startDate)
          .lte('date', endDate),
        { context: 'budget.recalculateSpent', retries: 1 }
      ) || []

      // Decrypt transactions
      if (txData.length > 0) {
        try {
          const fieldsToDecrypt: EncryptableField[] = ['amount']
          txData = await encryption.decryptBatch(
            txData as unknown as Record<string, unknown>[],
            fieldsToDecrypt,
            userId
          ) as unknown as typeof txData
        } catch (e) {
          console.error('[Budget] Failed to decrypt transactions for spent calculation:', e)
        }
      }

      // Filter to on-budget accounts only
      const { useAccounts } = await import('@/composables/useAccounts')
      const { accountsByCategory } = useAccounts()
      const onBudgetIds = new Set(accountsByCategory.value?.on_budget?.map(a => a.id) || [])

      // Aggregate by month and category
      const spentByMonthCategory = new Map<string, Map<string, number>>() // monthKey -> categoryId -> spent

      for (const tx of txData) {
        // Skip if not from on-budget account
        if (onBudgetIds.size > 0 && !onBudgetIds.has(tx.from_account_id)) continue
        if (!tx.budget_category_id) continue

        // Parse date and create month key
        const txDate = new Date(tx.date + 'T00:00:00')
        const txMonthKey = `${txDate.getFullYear()}-${pad2(txDate.getMonth() + 1)}-01`
        const amount = Number(tx.amount || 0)

        if (!spentByMonthCategory.has(txMonthKey)) {
          spentByMonthCategory.set(txMonthKey, new Map())
        }
        const categoryMap = spentByMonthCategory.get(txMonthKey)!
        categoryMap.set(tx.budget_category_id, (categoryMap.get(tx.budget_category_id) || 0) + amount)
      }

      // Build result ledger with recalculated spent amounts and balances
      const resultLedger = inputLedger.map(row => {
        const rowMonthKey = normalizeDate(row.month)
        const categorySpent = spentByMonthCategory.get(rowMonthKey)?.get(row.category_id) || 0

        // Recalculate balance: budgeted + prior_carry - spent
        const newBalance = (row.budgeted || 0) + (row.prior_carry || 0) - categorySpent

        return {
          ...row,
          spent: categorySpent,
          balance: newBalance
        }
      })

      // Cache spent amounts for 2 minutes
      try {
        const cacheData: Record<string, Record<string, number>> = {}
        for (const [cacheMonthKey, categoryMap] of spentByMonthCategory) {
          cacheData[cacheMonthKey] = Object.fromEntries(categoryMap)
        }
        sessionStorage.setItem(CACHE_KEY, JSON.stringify({
          data: cacheData,
          timestamp: Date.now()
        }))
      } catch {}

      return resultLedger
    } catch (e) {
      console.error('[Budget] Error recalculating spent amounts:', e)
      return inputLedger // Return unchanged on error
    }
  }

  // Auto-prefill budget entries for the selected month using last month's spent values
  // Called during fetchLedger to ensure entries exist with sensible defaults
  const autoPrefillMonth = async (targetMonthKey: string, sourceMonthKey: string): Promise<void> => {
    // Demo users already have seeded budget entries — skip writes silently
    const { isDemoMode } = useDemoMode()
    if (isDemoMode.value) return

    const mk = targetMonthKey
    const prevKey = sourceMonthKey

    // Get user ID
    const { useAuthStore } = await import('@/stores/auth')
    const auth = useAuthStore()
    const userId = auth.user?.id
    if (!userId) return

    // Get all subcategories (only subs can have budget entries)
    const subCategories = categories.value.filter(c => !!c.parent_id)
    if (subCategories.length === 0) return

    // Build a map of existing entries for this month only
    const existingEntries = new Map(
      entries.value
        .filter(e => normalizeDate(e.month) === mk)
        .map(e => [e.category_id, e])
    )

    // Track what needs to be created or updated
    const toCreate: Array<{ category_id: string; budgeted_amount: number; prefill_source_month: string }> = []
    const toUpdate: Array<{ id: string; budgeted_amount: number; prefill_source_month: string | null }> = []

    for (const sub of subCategories) {
      const existing = existingEntries.get(sub.id)

      if (existing) {
        // Entry exists - check if it has a prefill source that needs updating
        if (existing.prefill_source_month) {
          const sourceMonthKey = existing.prefill_source_month
          const currentSpentFromSource = spentForCategoryInMonth(sub.id, sourceMonthKey)
          const sourceMonthEnded = isMonthEnded(sourceMonthKey)

          // Check if the budgeted amount differs from current source spent
          const needsValueUpdate = Math.abs(existing.budgeted_amount - currentSpentFromSource) > 0.001

          if (needsValueUpdate || sourceMonthEnded) {
            toUpdate.push({
              id: existing.id,
              budgeted_amount: currentSpentFromSource,
              // Clear prefill flag if source month has ended (value is now finalized)
              prefill_source_month: sourceMonthEnded ? null : sourceMonthKey
            })
          }
        }
        // If no prefill_source_month, entry was manually set - don't touch it
      } else {
        // No entry exists - create one with last month's spent
        const lastSpent = spentForCategoryInMonth(sub.id, prevKey)
        toCreate.push({
          category_id: sub.id,
          budgeted_amount: lastSpent,
          prefill_source_month: prevKey
        })
      }
    }

    // Batch create new entries
    if (toCreate.length > 0) {
      // Build payloads - always encrypt (plaintext columns dropped)
      let payloads: any[] = toCreate.map(item => ({
        user_id: userId,
        category_id: item.category_id,
        month: mk,
        budgeted_amount: item.budgeted_amount,  // Temporary for encryption
        prefill_source_month: item.prefill_source_month
      }))

      // Always encrypt - plaintext columns have been dropped
      if (userId) {
        try {
          const fieldsToEncrypt: EncryptableField[] = ['budgeted_amount']
          payloads = await encryption.encryptBatch(payloads, fieldsToEncrypt, userId)
          // Remove plaintext
          payloads = payloads.map(p => {
            const { budgeted_amount, ...rest } = p
            return rest
          })
        } catch (e) {
          console.error('[Encryption] Failed to encrypt prefill budget amounts:', e)
          throw new Error('Encryption is required but failed')
        }
      }

      try {
        let created = await supabaseRequest<BudgetEntry[]>(
          client => client
            .from('budget_entries')
            .upsert(payloads, {
              onConflict: 'user_id,category_id,month',
              ignoreDuplicates: true
            })
            .select('*'),
          { context: 'budget.autoPrefillMonth.create', retries: 1 }
        )
        if (created && created.length > 0 && userId) {
          try {
            const fieldsToDecrypt: EncryptableField[] = ['budgeted_amount', 'balance']
            created = await encryption.decryptBatch(
              created as unknown as Record<string, unknown>[],
              fieldsToDecrypt,
              userId
            ) as unknown as BudgetEntry[]
          } catch (e) {
            console.error('[Encryption] Failed to decrypt prefill created entries:', e)
          }
        }
        // Add to local entries
        if (created) {
          entries.value = [...entries.value, ...created]
        }
      } catch (e) {
        // Non-fatal - user can still manually set budgets
        console.warn('Failed to auto-prefill budget entries:', e)
      }
    }

    // Batch update existing entries that need updating
    if (toUpdate.length > 0) {
      for (const item of toUpdate) {
        try {
          const updatePayload: any = {
            budgeted_amount: item.budgeted_amount,  // Temporary for encryption
            prefill_source_month: item.prefill_source_month
          }

          // Always encrypt - plaintext columns have been dropped
          if (userId) {
            try {
              const fieldsToEncrypt: EncryptableField[] = ['budgeted_amount']
              const encrypted = await encryption.encryptRecord(updatePayload, fieldsToEncrypt, userId)
              updatePayload.budgeted_amount_encrypted = encrypted.budgeted_amount_encrypted
              delete updatePayload.budgeted_amount  // Remove plaintext
            } catch (e) {
              console.error('[Encryption] Failed to encrypt prefill budget update:', e)
              throw new Error('Encryption is required but failed')
            }
          }

          let updated = await supabaseRequest<BudgetEntry>(
            client => client
              .from('budget_entries')
              .update(updatePayload)
              .eq('id', item.id)
              .select('id, user_id, category_id, month, budgeted_amount_encrypted, prefill_source_month, created_at, updated_at')
              .single(),
            { context: 'budget.autoPrefillMonth.update', retries: 1 }
          )
          if (updated && userId) {
            try {
              const fieldsToDecrypt: EncryptableField[] = ['budgeted_amount', 'balance']
              const decrypted = await encryption.decryptRecord(
                updated as unknown as Record<string, unknown>,
                fieldsToDecrypt,
                userId
              )
              updated = { ...updated, ...decrypted } as BudgetEntry
            } catch (e) {
              console.error('[Encryption] Failed to decrypt prefill updated entry:', e)
            }
          }
          // Update local entry
          if (updated) {
            const idx = entries.value.findIndex(e => e.id === item.id)
            if (idx !== -1) entries.value[idx] = updated
          }
        } catch (e) {
          console.warn('Failed to update prefilled budget entry:', e)
        }
      }
    }
  }

  const upsertBudget = async (categoryId: string, amount: number) => {
    const { guardWrite } = useDemoMode()
    if (guardWrite()) return

    // optimistic update - also clear prefill flag since user is manually setting
    const mk = monthKey.value
    const existing = entries.value.find(e => e.category_id === categoryId && normalizeDate(e.month) === mk)
    if (existing) {
      existing.budgeted_amount = amount
      existing.prefill_source_month = null // User took ownership
    } else {
      entries.value.push({
        id: `temp-${Date.now()}`,
        user_id: 'self',
        category_id: categoryId,
        month: mk,
        budgeted_amount: amount,
        prefill_source_month: null, // Manually created, no prefill source
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString()
      } as BudgetEntry)
    }

    // include user_id and onConflict to target (user_id, category_id, month)
    // Clear prefill_source_month to mark this as manually set by user
    const { useAuthStore } = await import('@/stores/auth')
    const a = useAuthStore()
    const userId = a.user?.id
    
    if (!userId) {
      console.error('[Budget] No userId found - cannot save budget')
      return
    }
    
    // Always encrypt - plaintext columns have been dropped
    const payload: any = {
      category_id: categoryId,
      month: mk,
      prefill_source_month: null // Clear prefill flag - user manually set this value
    }
    if (userId) payload.user_id = userId

    // Always encrypt - plaintext columns have been dropped
    if (userId) {
      try {
        const fieldsToEncrypt: EncryptableField[] = ['budgeted_amount']
        const tempPayload = { budgeted_amount: amount }
        const encrypted = await encryption.encryptRecord(tempPayload, fieldsToEncrypt, userId)
        payload.budgeted_amount_encrypted = encrypted.budgeted_amount_encrypted
      } catch (e) {
        console.error('[Encryption] Failed to encrypt budget amount:', e)
        throw new Error('Encryption is required but failed')
      }
    }

    try {
      // Use returnResponse to get full response including errors
      // Use ignoreDuplicates: false to ensure UPDATE happens on conflict
      const response = await supabaseRequest<BudgetEntry>(
        client => client
          .from('budget_entries')
          .upsert(payload, { 
            onConflict: 'user_id,category_id,month',
            ignoreDuplicates: false  // Ensure UPDATE happens on conflict
          })
          .select('id, user_id, category_id, month, budgeted_amount_encrypted, prefill_source_month, created_at, updated_at')
          .single(),
        { context: 'budget.upsertBudget', retries: 1, returnResponse: true }
      )
      
      if (response.error) {
        console.error('[Budget] Upsert returned error:', response.error)
        throw new Error(`Failed to save budget: ${response.error.message}`)
      }
      
      let data = response.data

      // Decrypt the returned entry
      if (userId && data) {
        try {
          const fieldsToDecrypt: EncryptableField[] = ['budgeted_amount']
          const decrypted = await encryption.decryptRecord(
            data as unknown as Record<string, unknown>,
            fieldsToDecrypt,
            userId
          )
          data = { ...data, ...decrypted } as BudgetEntry
        } catch (e) {
          console.error('[Encryption] Failed to decrypt saved budget entry:', e)
        }
      }

      // sync optimistic row
      const idx = entries.value.findIndex(e => e.category_id === categoryId && normalizeDate(e.month) === mk)
      if (idx !== -1) {
        entries.value[idx] = data as BudgetEntry
        
        // Update entryMap as well to prevent stale reads
        const entryKey = `${categoryId}:${mk}`
        entryMap.set(entryKey, data as BudgetEntry)
      } else {
        console.warn('[Budget] Could not find entry to sync after upsert')
      }
      await persistSnapshot(mk)

      // If this budget entry is for a past month, cascade balance updates forward.
      // Use real calendar month as upper bound (not selected month).
      const updatedMonthKey = normalizeDate(mk)
      const currentCalendarMonthKey = localYMD(firstOfMonth(new Date()))
      if (updatedMonthKey < currentCalendarMonthKey) {
        // Fire and forget - don't block the UI
        void cascadeBalanceUpdates(categoryId, updatedMonthKey, currentCalendarMonthKey)
      }

      // Set a flag to prevent stale reads for next 500ms
      lastFetchTimestamp.value = Date.now()
    } catch (error) {
      console.error('[Budget] upsertBudget failed:', error)
      throw error
    }
  }

  // Cascade balance updates from a given month forward.
  // This is needed when historical budget amounts or transactions change.
  const cascadeBalanceUpdates = async (categoryId: string, startMonth: string, endMonth?: string) => {
    const { useAuthStore } = await import('@/stores/auth')
    const userId = useAuthStore().user?.id
    if (!userId) return

    try {
      const start = firstOfMonth(new Date(startMonth))
      const end = firstOfMonth(new Date(endMonth || localYMD(firstOfMonth(new Date()))))
      if (isNaN(start.getTime()) || isNaN(end.getTime()) || start > end) return

      // Get all months from start to end (inclusive)
      const monthsToUpdate: string[] = []
      let monthDate = new Date(start)
      const endDate = new Date(end)

      while (monthDate <= endDate) {
        monthsToUpdate.push(localYMD(firstOfMonth(monthDate)))
        monthDate.setMonth(monthDate.getMonth() + 1)
      }

      if (monthsToUpdate.length === 0) return

      // Fetch all budget entries for this category across affected months
      const entryRows = await supabaseRequest<any>(
        client => client
          .from('budget_entries')
          .select('id, user_id, category_id, month, budgeted_amount_encrypted, balance_encrypted')
          .eq('user_id', userId)
          .eq('category_id', categoryId)
          .in('month', monthsToUpdate)
          .order('month', { ascending: true }),
        { context: 'budget.cascadeBalanceUpdates', retries: 1 }
      )

      // Decrypt entries
      const fieldsToDecrypt: EncryptableField[] = ['budgeted_amount', 'balance']
      const decryptedEntries = await encryption.decryptBatch(
        (entryRows || []) as unknown as Record<string, unknown>[],
        fieldsToDecrypt,
        userId
      ) as unknown as BudgetEntry[]

      // Build map for quick lookup
      const entryMap = new Map<string, BudgetEntry>()
      decryptedEntries.forEach(e => entryMap.set(e.month, e))

      // Get prior_carry from the month before startMonth
      let priorCarry = 0
      const monthBeforeStart = new Date(start)
      monthBeforeStart.setMonth(monthBeforeStart.getMonth() - 1)
      const prevMonthKey = localYMD(firstOfMonth(monthBeforeStart))

      // Try to get balance from previous month
      const prevMonthEntry = await supabaseRequest<any>(
        client => client
          .from('budget_entries')
          .select('balance_encrypted')
          .eq('user_id', userId)
          .eq('category_id', categoryId)
          .eq('month', prevMonthKey)
          .maybeSingle(),
        { context: 'budget.cascadeBalanceUpdates.prevMonth', retries: 1 }
      )

      if (prevMonthEntry) {
        try {
          const fieldsToDecrypt: EncryptableField[] = ['balance']
          const decrypted = await encryption.decryptRecord(
            prevMonthEntry as unknown as Record<string, unknown>,
            fieldsToDecrypt,
            userId
          )
          priorCarry = (decrypted as any).balance || 0
        } catch (e) {
          console.warn('[Budget] Could not decrypt previous month balance, using 0')
        }
      }

      // Fetch spent amounts for this category in the affected window
      const startDate = monthsToUpdate[0]
      const [endYear, endMonthNum] = monthsToUpdate[monthsToUpdate.length - 1].split('-').map(Number)
      const endExclusive = localYMD(new Date(endYear, endMonthNum, 1))

      let txRows = await supabaseRequest<Array<{ date: string; amount?: number; amount_encrypted?: string; from_account_id: string }>>(
        client => client
          .from('transactions')
          .select('date, amount_encrypted, from_account_id')
          .eq('user_id', userId)
          .eq('budget_category_id', categoryId)
          .in('transaction_type', ['outflow', 'transfer', 'investment'])
          .gte('date', startDate)
          .lt('date', endExclusive),
        { context: 'budget.cascadeBalanceUpdates.transactions', retries: 1 }
      ) || []

      if (txRows.length > 0) {
        try {
          const txFieldsToDecrypt: EncryptableField[] = ['amount']
          txRows = await encryption.decryptBatch(
            txRows as unknown as Record<string, unknown>[],
            txFieldsToDecrypt,
            userId
          ) as unknown as typeof txRows
        } catch (e) {
          console.error('[Budget] Failed to decrypt cascade transactions:', e)
        }
      }

      // Restrict spent to on-budget source accounts only
      const { useAccounts } = await import('@/composables/useAccounts')
      const { accountsByCategory } = useAccounts()
      const onBudgetIds = new Set(accountsByCategory.value?.on_budget?.map(a => a.id) || [])

      const spentByMonth = new Map<string, number>()
      for (const tx of txRows) {
        if (onBudgetIds.size > 0 && !onBudgetIds.has(tx.from_account_id)) continue
        const txMonth = normalizeDate(tx.date)
        spentByMonth.set(txMonth, (spentByMonth.get(txMonth) || 0) + Number(tx.amount || 0))
      }

      // Calculate balances cascading forward
      const balancesToSave: Array<{ categoryId: string; month: string; balance: number }> = []

      for (const month of monthsToUpdate) {
        const entry = entryMap.get(month)
        if (!entry) {
          // No entry for this month; carry continues unchanged.
          continue
        }

        // Get spent for this month from fetched transactions
        const spent = spentByMonth.get(month) || 0
        const budgeted = entry.budgeted_amount || 0

        // Calculate balance: budgeted + priorCarry - spent
        const balance = budgeted + priorCarry - spent

        // Save only if missing or changed
        if (entry.balance == null || Math.abs((entry.balance || 0) - balance) > EPSILON) {
          balancesToSave.push({ categoryId, month, balance })
        }

        // This balance becomes next month's carry
        priorCarry = balance
      }

      // Save all calculated balances
      if (balancesToSave.length > 0) {
        await saveBalances(balancesToSave)
      }

      console.log(`[Budget] Cascaded balance updates for ${categoryId} from ${startMonth} to ${localYMD(end)} (${balancesToSave.length} months updated)`)
    } catch (error) {
      console.error('[Budget] cascadeBalanceUpdates failed:', error)
    }
  }

  // Save calculated balances to database (batch update)
  // This is called after recalculating spent to persist end-of-month balances
  const saveBalances = async (
    balancesToSave: Array<{ categoryId: string; month: string; balance: number; entryId?: string }>
  ) => {
    if (balancesToSave.length === 0) return

    // Demo users can't write — skip silently
    const { isDemoMode } = useDemoMode()
    if (isDemoMode.value) return

    const { useAuthStore } = await import('@/stores/auth')
    const userId = useAuthStore().user?.id
    if (!userId) {
      console.error('[Budget] No userId found - cannot save balances')
      return
    }

    try {
      // Encrypt all balances
      const updates = await Promise.all(
        balancesToSave.map(async ({ categoryId, month, balance }) => {
          try {
            const fieldsToEncrypt: EncryptableField[] = ['balance']
            const tempPayload = { balance }
            const encrypted = await encryption.encryptRecord(tempPayload, fieldsToEncrypt, userId)

            return {
              category_id: categoryId,
              month,
              user_id: userId,
              balance_encrypted: encrypted.balance_encrypted
            }
          } catch (e) {
            console.error(`[Encryption] Failed to encrypt balance for ${categoryId}:${month}:`, e)
            return null
          }
        })
      )

      // Filter out failed encryptions
      const validUpdates = updates.filter((u): u is NonNullable<typeof u> => u !== null)

      if (validUpdates.length === 0) {
        console.error('[Budget] All balance encryptions failed')
        return
      }

      // Batch upsert all balances
      await supabaseRequest(
        client => client
          .from('budget_entries')
          .upsert(validUpdates, {
            onConflict: 'user_id,category_id,month',
            ignoreDuplicates: false
          }),
        { context: 'budget.saveBalances', retries: 1 }
      )
    } catch (error) {
      console.error('[Budget] saveBalances failed:', error)
      // Don't throw - this is a background operation
    }
  }

  const archiveCategory = async (categoryId: string) => {
    // Step 1: Call RPC to set archived_at and is_active = FALSE
    await supabaseRequest(
      client => client.rpc('archive_budget_category', {
        p_category_id: categoryId,
        p_month: monthKey.value
      }),
      { context: 'budget.archiveCategory', retries: 1 }
    )

    // Step 2: Set budgeted_amount = spent for this month (with proper encryption)
    // The RPC function no longer does this since spent_by_month view was dropped
    const spent = spentForCategory(categoryId)
    await upsertBudget(categoryId, spent)

    // Step 3: Refresh view/state
    await fetchLedger()
    await persistSnapshot(monthKey.value)
  }

  const unarchiveCategory = async (categoryId: string) => {
    const before = categories.value.find(c => c.id === categoryId) || null
    // optimistic
    categories.value = categories.value.map(c => (c.id === categoryId ? { ...c, archived_at: null, is_active: true } as BudgetCategory : c))
    const data = await supabaseRequest<BudgetCategory>(
      client => client
        .from('budget_categories')
        .update({ archived_at: null, is_active: true })
        .eq('id', categoryId)
        .select('*')
        .single(),
      { context: 'budget.unarchiveCategory', retries: 1 }
    )
    if (!data) {
      if (before) categories.value = categories.value.map(c => (c.id === categoryId ? before : c))
      throw new Error('Failed to unarchive category')
    }
    const idx = categories.value.findIndex(c => c.id === categoryId)
    if (idx !== -1) categories.value[idx] = data
    await fetchLedger()
    await persistSnapshot(monthKey.value)
  }

  // Persist collapsed state in sessionStorage
  const STORAGE_KEY = 'finzen:budget:collapsed'
  const loadCollapsed = () => {
    try {
      const raw = sessionStorage.getItem(STORAGE_KEY)
      if (raw) collapsed.value = new Set<string>(JSON.parse(raw))
    } catch {}
  }
  const saveCollapsed = () => {
    try { sessionStorage.setItem(STORAGE_KEY, JSON.stringify(Array.from(collapsed.value))) } catch {}
  }
  loadCollapsed()
  const isCollapsed = (id: string) => collapsed.value.has(id)
  const toggleMasterCollapse = (id: string) => {
    if (collapsed.value.has(id)) collapsed.value.delete(id); else collapsed.value.add(id)
    saveCollapsed()
  }

  // Reordering APIs
  const reorderMasters = async (orderedIds: string[]) => {
    // optimistic local order
    const map = new Map(categories.value.map(c => [c.id, c]))
    const next: BudgetCategory[] = []
    orderedIds.forEach((id, idx) => {
      const c = map.get(id)
      if (!c) return
      next.push({ ...c, sort_order: (idx + 1) * 10 } as BudgetCategory)
    })
    // keep subs as-is
    categories.value = next.concat(categories.value.filter(c => !!c.parent_id))
    await Promise.all(orderedIds.map((id, idx) =>
      supabaseRequest(
        client => client.from('budget_categories').update({ sort_order: (idx + 1) * 10 }).eq('id', id),
        { context: 'budget.reorderMasters', retries: 1 }
      )
    ))
    await fetchCategories()
    await persistSnapshot(monthKey.value)
  }

  const reorderSubs = async (parentId: string, orderedIds: string[]) => {
    // optimistic: update affected subs in local cache
    const newOrder = new Map<string, number>()
    orderedIds.forEach((id, idx) => newOrder.set(id, (idx + 1) * 10))
    categories.value = categories.value.map(c =>
      (c.parent_id === parentId && newOrder.has(c.id)) ? ({ ...c, sort_order: newOrder.get(c.id)! } as BudgetCategory) : c
    )
    await Promise.all(orderedIds.map((id, idx) =>
      supabaseRequest(
        client => client.from('budget_categories').update({ sort_order: (idx + 1) * 10 }).eq('id', id),
        { context: 'budget.reorderSubs', retries: 1 }
      )
    ))
    await fetchCategories()
    await persistSnapshot(monthKey.value)
  }

  const renameCategory = async (id: string, newName: string) => {
    const trimmed = (newName || '').trim()
    if (!trimmed) return
    const before = categories.value.find(c => c.id === id)
    if (!before) return
    
    // optimistic
    categories.value = categories.value.map(c => (c.id === id ? { ...c, name: trimmed } as BudgetCategory : c))
    
    let data: BudgetCategory | null = null
    try {
      // Build update payload with encryption
      const payload: Record<string, unknown> = { name: trimmed }
      
      // Always encrypt - plaintext columns have been dropped
      try {
        const { useAuthStore } = await import('@/stores/auth')
        const userId = useAuthStore().user?.id
        if (userId) {
          const key = await encryption.getUserKey(userId)
          payload.name_encrypted = await encryption.encrypt(trimmed, key)
          payload.name_hash = await encryption.computeNameHash(trimmed, userId)
          delete payload.name  // Remove plaintext - column has been dropped
        }
      } catch (encErr) {
        console.error('[Budget] Failed to encrypt category name on rename:', encErr)
        throw new Error('Encryption is required but failed')
      }
      
      data = await supabaseRequest<BudgetCategory>(
        client => client
          .from('budget_categories')
          .update(payload)
          .eq('id', id)
          .select('id, user_id, parent_id, name_encrypted, name_hash, sort_order, is_active, archived_at, created_at')
          .single(),
        { context: 'budget.renameCategory', retries: 1 }
      )
      
      // Decrypt the response
      if (data) {
        try {
          const { useAuthStore } = await import('@/stores/auth')
          const userId = useAuthStore().user?.id
          if (userId) {
            const fieldsToDecrypt: EncryptableField[] = ['category_name']
            const decrypted = await encryption.decryptBatch(
              [data] as unknown as Record<string, unknown>[],
              fieldsToDecrypt,
              userId
            ) as unknown as BudgetCategory[]
            data = decrypted[0]
          }
        } catch (decryptErr) {
          console.error('[Budget] Failed to decrypt category after rename:', decryptErr)
        }
      }
    } catch (err) {
      if (before) categories.value = categories.value.map(c => (c.id === id ? before : c))
      throw err
    }
    
    // sync
    if (data) {
      const idx = categories.value.findIndex(c => c.id === id)
      if (idx !== -1) categories.value[idx] = data
    }
    await persistSnapshot(monthKey.value)
  }

  const deleteCategoryIfUnused = async (id: string) => {
    const countResp = await supabaseRequest<any>(
      client => client
        .from('transactions')
        .select('id', { count: 'exact', head: true })
        .eq('budget_category_id', id),
      { context: 'budget.deleteCategoryIfUnused.count', retries: 1, returnResponse: true }
    )
    const count = countResp?.count ?? 0
    if (count > 0) {
      throw new Error('This category has transactions and cannot be deleted. Please archive it instead.')
    }
    const before = categories.value
    categories.value = categories.value.filter(c => c.id !== id)
    try {
      await supabaseRequest(
        client => client.from('budget_categories').delete().eq('id', id),
        { context: 'budget.deleteCategoryIfUnused.delete', retries: 1 }
      )
    } catch (err) {
      categories.value = before
      throw err
    }
    await persistSnapshot(monthKey.value)
  }

  const deleteMasterIfNoSubTransactionsEver = async (id: string) => {
    // Fetch all subs for this master (ever)
    const subs = await supabaseRequest<Array<{ id: string }> | null>(
      client => client
        .from('budget_categories')
        .select('id')
        .eq('parent_id', id),
      { context: 'budget.deleteMaster.subs', retries: 1 }
    )
    const subIds = (subs || []).map(s => s.id)
    if (subIds.length > 0) {
      const countResp = await supabaseRequest<any>(
        client => client
          .from('transactions')
          .select('id', { count: 'exact', head: true })
          .in('budget_category_id', subIds),
        { context: 'budget.deleteMaster.count', retries: 1, returnResponse: true }
      )
      const count = countResp?.count ?? 0
      if (count > 0) {
        throw new Error('This master or its sub-categories have transactions and cannot be deleted.')
      }
      // Safe to delete subs first
      const before = categories.value
      categories.value = categories.value.filter(c => c.parent_id !== id && c.id !== id)
      try {
        await supabaseRequest(
          client => client.from('budget_categories').delete().in('id', subIds),
          { context: 'budget.deleteMaster.deleteSubs', retries: 1 }
        )
        await supabaseRequest(
          client => client.from('budget_categories').delete().eq('id', id),
          { context: 'budget.deleteMaster.deleteMaster', retries: 1 }
        )
      } catch (err) {
        categories.value = before
        throw err
      }
      return
    }
    // No subs: delete master directly
    const before = categories.value
    categories.value = categories.value.filter(c => c.id !== id)
    try {
      await supabaseRequest(
        client => client.from('budget_categories').delete().eq('id', id),
        { context: 'budget.deleteMaster.deleteOnly', retries: 1 }
      )
    } catch (err) {
      categories.value = before
      throw err
    }
    await persistSnapshot(monthKey.value)
  }

  // Grouping helpers
  const isVisibleForSelectedMonth = (c: BudgetCategory) => {
    if (!c.archived_at) return true
    const archiveMonth = firstOfMonth(new Date(c.archived_at))
    return selectedMonth.value <= archiveMonth
  }

  const masters = computed(() => categories.value.filter(c => !c.parent_id && isVisibleForSelectedMonth(c)))
  const subsByParent = computed(() => {
    const map = new Map<string, BudgetCategory[]>()
    categories.value.forEach(c => {
      if (c.parent_id && isVisibleForSelectedMonth(c)) {
        const arr = map.get(c.parent_id) || []
        arr.push(c)
        map.set(c.parent_id, arr)
      }
    })
    return map
  })

  const groupSubtotal = (parentId: string) => {
    const subs = subsByParent.value.get(parentId) || []
    const sums = { budgeted: 0, prior: 0, spent: 0, balance: 0 }
    subs.forEach(s => {
      const b = budgetForCategory(s.id)
      const p = priorForCategory(s.id)
      const sp = spentForCategory(s.id)
      const bal = b + p - sp
      sums.budgeted += b
      sums.prior += p
      sums.spent += sp
      sums.balance += bal
    })
    // Normalize tiny negative values to prevent -€0.00 display
    if (Math.abs(sums.balance) < 0.005) sums.balance = 0
    if (Math.abs(sums.prior) < 0.005) sums.prior = 0
    if (Math.abs(sums.spent) < 0.005) sums.spent = 0
    if (Math.abs(sums.budgeted) < 0.005) sums.budgeted = 0
    return sums
  }

  const categoryHasAnyTransactions = (id: string): boolean => {
    return categoriesWithTransactions.value.has(id)
  }

  const getTxMonthKey = (txDate?: string | null): string | null => {
    if (!txDate) return null
    const d = new Date(txDate)
    if (isNaN(d.getTime())) return null
    return localYMD(firstOfMonth(d))
  }

  const maybeCascadeFromTransaction = (txLike: { date?: string; budget_category_id?: string | null } | null | undefined) => {
    const categoryId = txLike?.budget_category_id || null
    const changedMonthKey = getTxMonthKey(txLike?.date || null)
    if (!categoryId || !changedMonthKey) return

    const currentCalendarMonthKey = localYMD(firstOfMonth(new Date()))
    if (changedMonthKey >= currentCalendarMonthKey) return

    // Fire and forget: keep UI responsive while historical chain is corrected.
    void cascadeBalanceUpdates(categoryId, changedMonthKey, currentCalendarMonthKey)
  }

  // Listen for transaction changes to refresh budget spent values
  if (typeof window !== 'undefined') {
    try {
      const bc = new BroadcastChannel('transactions-bc')
      bc.onmessage = async (event: MessageEvent) => {
        const { type, payload } = event.data || {}
        if (type === 'confirm') {
          maybeCascadeFromTransaction(payload?.transaction)
        } else if (type === 'confirmUpdate') {
          maybeCascadeFromTransaction(payload)
        } else if (type === 'delete' || type === 'rollbackDelete') {
          maybeCascadeFromTransaction(payload?.transaction)
        }

        if (['insert', 'update', 'delete', 'confirm', 'confirmUpdate', 'rollbackDelete'].includes(type)) {
          // Re-fetch ledger for current month only to update spent
          await fetchLedger()
          await persistSnapshot(monthKey.value)
        }
      }
    } catch {}
  }

  const isFresh = () => {
    const fresh = lastFetchTimestamp.value > 0 && (Date.now() - lastFetchTimestamp.value) < TIME.FIVE_MINUTES
    return fresh
  }

  return {
    // state
    selectedMonth,
    categories,
    ledger,
    entries,
    loading,
    error,
    netIncomeByMonth,

    // computed
    monthKey,
    masters,
    subsByParent,

    // actions
    setMonth,
    prevMonth,
    nextMonth,
    fetchLedger,
    prefetchNetIncome,
    upsertBudget,
    archiveCategory,
    unarchiveCategory,
    // collapse
    isCollapsed,
    toggleMasterCollapse,
    // reordering
    reorderMasters,
    reorderSubs,
    deleteCategoryIfUnused,
    deleteMasterIfNoSubTransactionsEver,
    renameCategory,
    // helpers
    budgetForCategory,
    priorForCategory,
    spentForCategory,
    balanceForCategory,
    groupSubtotal,
    lastMonthSpentForCategory,
    categoryHasAnyTransactions,
    getNetIncomeForMonth,
    hydrateSnapshot: hydrateForMonth,
    getMonthKey: () => monthKey.value,
    isFresh,

    // Invalidate spent cache and refresh budget (called when transactions change)
    invalidateSpentCache: async () => {
      const { useAuthStore } = await import('@/stores/auth')
      const userId = useAuthStore().user?.id
      if (!userId) return
      
      // Remove spent cache for all months
      try {
        const keys = Object.keys(sessionStorage)
        for (const key of keys) {
          if (key.startsWith(`budget_spent_${userId}_`)) {
            sessionStorage.removeItem(key)
          }
        }
      } catch {}
      
      // If budget is currently loaded, trigger a refetch to show updated spent amounts
      if (ledger.value.length > 0) {
        await fetchLedger({ force: true })
      }
    },

    // Reset all state and caches (called on logout)
    $reset: () => {
      // Clear module-level promise caches
      categoriesFetchPromise = null
      ledgerFetchPromise = null
      ledgerFetchMonthKey = null
      latestLedgerRequestId = 0

      // Clear all reactive state
      selectedMonth.value = firstOfMonth(new Date())
      categories.value = []
      ledger.value = []
      entries.value = []
      loading.value = false
      error.value = null
      collapsed.value = new Set()
      categoriesWithTransactions.value = new Set()
      netIncomeByMonth.value = {}
      hydratedMonths.value = new Set()

      // Clear sessionStorage to prevent UI state leakage between accounts
      try {
        sessionStorage.removeItem(STORAGE_KEY)
      } catch {}
    }
  }
})

export const hydrateBudgetSnapshot = async (monthKey?: string) => {
  const store = useBudgetStore()
  if (!monthKey) {
    monthKey = store.getMonthKey()
  }
  await store.hydrateSnapshot(monthKey)
}

export const getDefaultBudgetMonthKey = () => {
  const store = useBudgetStore()
  return store.getMonthKey()
}


