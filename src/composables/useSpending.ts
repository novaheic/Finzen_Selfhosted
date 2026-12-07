import { ref, computed } from 'vue'
import { supabase } from '@/supabase/client'
import { useAccounts } from '@/composables/useAccounts'
import { useBudgetCategories } from '@/composables/useBudgetCategories'
import { encryption, type EncryptableField } from '@/utils/encryption'

export type SpendingRange = 'this_month' | 'last_month' | 'latest_3m' | 'this_year' | 'last_year' | 'all'
export type SpendingGrouping = 'master' | 'sub'

interface SpentByMonthRow {
  month: string // ISO first-of-month
  category_id: string
  spent_amount: number
}

interface CategoryInfo {
  id: string
  name: string
  parent_id?: string
  parent_name?: string
}

const startOfMonth = (d: Date): Date => new Date(d.getFullYear(), d.getMonth(), 1)
const addMonths = (d: Date, delta: number): Date => new Date(d.getFullYear(), d.getMonth() + delta, 1)
const monthKey = (d: Date): string => {
  const y = d.getFullYear()
  const m = d.getMonth() + 1
  return `${y}-${String(m).padStart(2, '0')}-01`
}
const monthLabel = (d: Date): string => d.toLocaleString('en-US', { month: 'short', year: 'numeric' })

// Unified spending/composition palette (20 fixed colors, reused across charts)
// Re-ordered to alternate warm/cool tones and reduce adjacent similarity
const CATEGORY_COLORS = [
  '#fc5c65', '#45aaf2', '#f7b731', '#8854d0', '#26de81',
  '#fd9644', '#2d98da', '#a55eea', '#20bf6b', '#fa8231',
  '#4b7bec', '#fed330', '#2bcbba', '#eb3b5a', '#4b6584',
  '#0fb9b1', '#a5b1c2', '#778ca3', '#d1d8e0', '#3867d6'
]

// Assign colors without repeating until the palette is exhausted (then cycle)
const buildColorMap = (labels: string[]) => {
  const unique = Array.from(new Set(labels))
  const map = new Map<string, string>()
  const n = CATEGORY_COLORS.length
  unique.forEach((label, idx) => {
    map.set(label, CATEGORY_COLORS[idx % n])
  })
  return map
}

// Module-level shared state for ALL instances
const sharedLoading = ref(false)
const sharedError = ref<string | null>(null)
const sharedRows = ref<SpentByMonthRow[]>([])

export const useSpending = () => {
  const { accountsByCategory } = useAccounts()
  const { fetchCategories, categories } = useBudgetCategories()
  // Lazy import auth store to avoid circular deps and to check readiness
  const getAuth = async () => {
    const { useAuthStore } = await import('@/stores/auth')
    return useAuthStore()
  }

  // All instances share the same ref objects
  const loading = sharedLoading
  const error = sharedError
  const rows = sharedRows

  const categoryIndex = computed<Record<string, CategoryInfo>>(() => {
    const map: Record<string, CategoryInfo> = {}
    ;(categories.value || []).forEach((c: any) => {
      map[c.id] = { id: c.id, name: c.name, parent_id: c.parent_id }
    })
    // Fill parent names
    Object.values(map).forEach(c => {
      if (c.parent_id && map[c.parent_id]) {
        c.parent_name = map[c.parent_id].name
      }
    })
    return map
  })

  const fetchSpentByMonth = async () => {
    loading.value = true
    error.value = null
    try {
      // Ensure auth is ready and user is authenticated
      const auth = await getAuth()
      if (!auth.user) {
        // No user, clear data and return
        sharedRows.value = []
        return
      }

      // Ensure categories available for grouping labels
      await fetchCategories()

      // CRITICAL: Get current user ID and explicitly filter
      const userId = auth.user.id

      // Fetch outflow transactions directly (not from view) to support encrypted-only mode
      // The spent_by_month view reads plaintext columns which are NULL for encrypted users
      const { data: txData, error: fetchError } = await supabase
        .from('transactions')
        .select('id, date, budget_category_id, from_account_id, transaction_type, amount_encrypted')
        .eq('user_id', userId)
        .eq('transaction_type', 'outflow')
        .order('date', { ascending: true })
      if (fetchError) throw fetchError

      let transactions = txData || []

      // Decrypt transactions
      if (transactions.length > 0) {
        try {
          const fieldsToDecrypt: EncryptableField[] = ['amount']
          transactions = await encryption.decryptBatch(
            transactions as unknown as Record<string, unknown>[],
            fieldsToDecrypt,
            userId
          ) as unknown as typeof transactions
        } catch (e) {
          console.error('[Encryption] Failed to decrypt spending transactions:', e)
        }
      }

      // Filter to on-budget accounts only
      const onBudgetIds = new Set(accountsByCategory.value?.on_budget?.map(a => a.id) || [])

      // Aggregate by month and category client-side
      const aggregated = new Map<string, Map<string, number>>() // month -> category_id -> amount

      for (const tx of transactions) {
        // Skip if not from on-budget account (when we have account info)
        if (onBudgetIds.size > 0 && !onBudgetIds.has(tx.from_account_id)) continue
        if (!tx.budget_category_id) continue

        const txDate = new Date(tx.date)
        const month = monthKey(startOfMonth(txDate))
        const amount = Number((tx as any).amount || 0)

        if (!aggregated.has(month)) {
          aggregated.set(month, new Map())
        }
        const categoryMap = aggregated.get(month)!
        categoryMap.set(tx.budget_category_id, (categoryMap.get(tx.budget_category_id) || 0) + amount)
      }

      // Convert to rows format
      const result: SpentByMonthRow[] = []
      for (const [month, categoryMap] of aggregated) {
        for (const [category_id, spent_amount] of categoryMap) {
          result.push({ month, category_id, spent_amount })
        }
      }

      // Sort by month
      result.sort((a, b) => a.month.localeCompare(b.month))
      rows.value = result
    } catch (e) {
      error.value = e instanceof Error ? e.message : 'Failed to load spending data'
      console.error('useSpending.fetchSpentByMonth', e)
    } finally {
      loading.value = false
    }
  }

  const buildMonths = (range: SpendingRange): Date[] => {
    const now = new Date()
    const current = startOfMonth(now)

    if (range === 'this_month') {
      return [current]
    }
    if (range === 'last_month') {
      return [addMonths(current, -1)]
    }
    if (range === 'latest_3m') {
      return [addMonths(current, -2), addMonths(current, -1), current]
    }
    if (range === 'this_year') {
      // Last 12 months (rolling 12-month window)
      return Array.from({ length: 12 }, (_, i) => addMonths(current, -11 + i))
    }
    if (range === 'last_year') {
      // Full previous calendar year: 12 months
      const lastYearStart = new Date(now.getFullYear() - 1, 0, 1)
      return Array.from({ length: 12 }, (_, i) => addMonths(lastYearStart, i))
    }
    // 'all' - all available data
    const earliestRow = rows.value.length > 0
      ? startOfMonth(new Date(rows.value[0].month))
      : current
    const diff = (current.getFullYear() - earliestRow.getFullYear()) * 12 + (current.getMonth() - earliestRow.getMonth())
    return Array.from({ length: Math.max(1, diff + 1) }, (_, i) => addMonths(earliestRow, i))
  }

  // Earliest month key present in spent_by_month
  const earliestSpentMonthKey = computed<string | null>(() => {
    if (rows.value.length === 0) return null
    let min = rows.value[0].month
    for (const r of rows.value) {
      if (new Date(r.month) < new Date(min)) min = r.month
    }
    return monthKey(startOfMonth(new Date(min)))
  })

  // Check if data exists for a given range
  const hasDataForRange = (range: SpendingRange): boolean => {
    if (rows.value.length === 0) return false
    if (range === 'all') return true

    const now = new Date()
    const current = startOfMonth(now)

    if (range === 'last_month') {
      const lastMonthKey = monthKey(addMonths(current, -1))
      return rows.value.some(r => monthKey(new Date(r.month)) === lastMonthKey)
    }

    if (range === 'last_year') {
      const lastYearStart = monthKey(new Date(now.getFullYear() - 1, 0, 1))
      const lastYearEnd = monthKey(new Date(now.getFullYear(), 0, 1))
      return rows.value.some(r => {
        const key = monthKey(new Date(r.month))
        return key >= lastYearStart && key < lastYearEnd
      })
    }

    // For other ranges, always return true (this_month, latest_3m, this_year)
    return true
  }

  const getRangeBounds = (range: SpendingRange) => {
    const months = buildMonths(range)
    const first = months[0]
    const last = months[months.length - 1]
    const from = monthKey(first)

    // For "this_month" and "this_year", use today as the end date (partial period)
    // For other ranges, use the full month boundary
    let toExclusive: string
    if (range === 'this_month' || range === 'this_year') {
      const today = new Date()
      const tomorrow = new Date(today.getFullYear(), today.getMonth(), today.getDate() + 1)
      // Format using local date values to avoid timezone bugs
      const yyyy = tomorrow.getFullYear()
      const mm = String(tomorrow.getMonth() + 1).padStart(2, '0')
      const dd = String(tomorrow.getDate()).padStart(2, '0')
      toExclusive = `${yyyy}-${mm}-${dd}`
    } else {
      toExclusive = monthKey(addMonths(last, 1))
    }

    return { from, toExclusive }
  }

  const getLabelForCategory = (categoryId: string, grouping: SpendingGrouping): string => {
    const c = categoryIndex.value[categoryId]
    if (!c) return 'Uncategorized'
    if (grouping === 'sub') return c.name
    // master
    if (c.parent_id && c.parent_name) return c.parent_name
    return c.name
  }

  // Determine if a category (by id) belongs to the master "Investments" group
  const isInvestmentCategoryId = (categoryId: string): boolean => {
    const c = categoryIndex.value[categoryId]
    if (!c) return false
    const name = String(c.name || '').trim().toLowerCase()
    const parentName = String(c.parent_name || '').trim().toLowerCase()
    // Exclude either the sub-category named "Investments" or any category under a master named "Investments"
    return name === 'investments' || parentName === 'investments'
  }

  // Determine if a category (by id) is the "Debts" category
  const isDebtCategoryId = (categoryId: string): boolean => {
    const c = categoryIndex.value[categoryId]
    if (!c) return false
    const name = String(c.name || '').trim().toLowerCase()
    return name === 'debts'
  }

  // Determine if a category (by id) is the "Savings" category
  const isSavingsCategoryId = (categoryId: string): boolean => {
    const c = categoryIndex.value[categoryId]
    if (!c) return false
    const name = String(c.name || '').trim().toLowerCase()
    return name === 'savings'
  }

  // Compute all-time category totals and return sorted labels (for stable color assignment)
  const getAllTimeCategoryRanking = (grouping: SpendingGrouping): string[] => {
    const sums = new Map<string, number>()
    rows.value.forEach(r => {
      // Exclude Investments and Savings (Savings are not spending, Debts are)
      if (isInvestmentCategoryId(r.category_id)) return
      if (isSavingsCategoryId(r.category_id)) return
      const label = getLabelForCategory(r.category_id, grouping)
      sums.set(label, (sums.get(label) || 0) + r.spent_amount)
    })
    // Sort by amount DESC
    const entries = Array.from(sums.entries()).sort((a, b) => b[1] - a[1])
    return entries.map(([label]) => label)
  }

  const buildStackedChart = (range: SpendingRange, grouping: SpendingGrouping) => {
    const months = buildMonths(range)
    const monthLabels = months.map(m => monthLabel(m))
    const monthKeys = months.map(m => monthKey(m))

    // Map: monthKey -> label -> sum
    const grid = new Map<string, Map<string, number>>()
    monthKeys.forEach(k => grid.set(k, new Map()))

    rows.value.forEach(r => {
      const key = monthKey(new Date(r.month))
      // Exclude Investments and Savings (Savings are not spending, Debts are)
      if (isInvestmentCategoryId(r.category_id)) return
      if (isSavingsCategoryId(r.category_id)) return
      if (!grid.has(key)) return // skip rows outside selected range
      const label = getLabelForCategory(r.category_id, grouping)
      const m = grid.get(key)!
      m.set(label, (m.get(label) || 0) + r.spent_amount)
    })

    // Collect all labels present in the selected range for stable dataset ordering
    const allLabels = new Set<string>()
    for (const k of monthKeys) {
      const m = grid.get(k)!
      for (const l of m.keys()) allLabels.add(l)
    }
    // Order categories by total spent in the selected range, DESC (largest first)
    const totalsByLabel = new Map<string, number>()
    for (const label of allLabels) {
      let sum = 0
      for (const mk of monthKeys) {
        sum += grid.get(mk)!.get(label) || 0
      }
      totalsByLabel.set(label, sum)
    }
    const labelsSorted = Array.from(allLabels).sort((a, b) => (totalsByLabel.get(b)! - totalsByLabel.get(a)!))

    // Use stable all-time ranking for color assignment (not selected range)
    const allTimeRanking = getAllTimeCategoryRanking(grouping)
    const colorMap = buildColorMap(allTimeRanking)

    const datasets = labelsSorted.map(label => ({
      type: 'bar' as const,
      label,
      // Provide an array color so we can per-bar dim by month on hover
      backgroundColor: monthKeys.map(() => colorMap.get(label) || CATEGORY_COLORS[0]),
      data: monthKeys.map(k => grid.get(k)!.get(label) || 0)
    }))

    // Invert stack order: largest at bottom → datasets order should be DESC, and y-axis is stacked
    // Chart.js stacks datasets in array order; with largest first, it appears at the bottom.
    return { labels: monthLabels, datasets }
  }

  const totalsByMonth = (range: SpendingRange) => {
    let months = buildMonths(range)
    const earliestKey = earliestSpentMonthKey.value
    if (earliestKey) {
      months = months.filter(m => monthKey(m) >= earliestKey)
    }
    const keys = months.map(m => monthKey(m))
    const sums = new Map<string, number>(keys.map(k => [k, 0]))
    rows.value.forEach(r => {
      const k = monthKey(new Date(r.month))
      // Exclude Investments and Savings (Savings are not spending, Debts are)
      if (isInvestmentCategoryId(r.category_id)) return
      if (isSavingsCategoryId(r.category_id)) return
      if (!sums.has(k)) return
      sums.set(k, (sums.get(k) || 0) + r.spent_amount)
    })
    return months.map(m => ({ label: monthLabel(m), amount: sums.get(monthKey(m)) || 0 }))
  }

  const totalsByCategory = (range: SpendingRange, grouping: SpendingGrouping) => {
    const months = buildMonths(range)
    const keys = new Set(months.map(m => monthKey(m)))
    const sums = new Map<string, number>()
    rows.value.forEach(r => {
      const k = monthKey(new Date(r.month))
      // Exclude Investments and Savings (Savings are not spending, Debts are)
      if (isInvestmentCategoryId(r.category_id)) return
      if (isSavingsCategoryId(r.category_id)) return
      if (!keys.has(k)) return
      const label = getLabelForCategory(r.category_id, grouping)
      sums.set(label, (sums.get(label) || 0) + r.spent_amount)
    })

    // Use stable all-time ranking for color assignment (not selected range)
    const allTimeRanking = getAllTimeCategoryRanking(grouping)
    const colorMap = buildColorMap(allTimeRanking)

    // Sort by amount in selected range for display order
    const entries = Array.from(sums.entries()).sort((a, b) => b[1] - a[1])
    return entries.map(([label, amount]) => ({
      label,
      amount,
      color: colorMap.get(label) || CATEGORY_COLORS[0]
    }))
  }

  const averageMonthly = (range: SpendingRange) => {
    const byMonth = totalsByMonth(range)
    if (byMonth.length === 0) return 0
    const total = byMonth.reduce((sum, r) => sum + r.amount, 0)
    return total / byMonth.length
  }

  const totalsByTag = async (range: SpendingRange) => {
    const { from, toExclusive } = getRangeBounds(range)
    try {
      // Ensure auth is ready and user is authenticated
      const auth = await getAuth()
      if (!auth.user) {
        return [] as { label: string; amount: number; color: string }[]
      }

      // CRITICAL: Get current user ID and explicitly filter
      const userId = auth.user.id

      // Query outflows (include encrypted fields for decryption)
      const { data: outflowData, error: outflowError } = await supabase
        .from('transactions')
        .select('id, from_account_id, date, budget_category_id, amount_encrypted, payee_encrypted')
        .eq('user_id', userId)  // EXPLICIT user filter
        .eq('transaction_type', 'outflow')
        .gte('date', from)
        .lt('date', toExclusive)
      if (outflowError) throw outflowError

      // Also query transfers with Debts category (debt payments should show in spending by tag)
      const { data: debtData, error: debtError } = await supabase
        .from('transactions')
        .select('id, from_account_id, date, budget_category_id, amount_encrypted, payee_encrypted')
        .eq('user_id', userId)
        .eq('transaction_type', 'transfer')
        .gte('date', from)
        .lt('date', toExclusive)
      if (debtError) throw debtError

      // Combine data, but only include debt transfers that have the Debts category
      let data = [
        ...(outflowData || []),
        ...(debtData || []).filter((r: any) => r.budget_category_id && isDebtCategoryId(r.budget_category_id))
      ]

      // Decrypt results
      if (data.length > 0) {
        try {
          const fieldsToDecrypt: EncryptableField[] = ['amount', 'payee']
          data = await encryption.decryptBatch(
            data as unknown as Record<string, unknown>[],
            fieldsToDecrypt,
            userId
          ) as unknown as typeof data
        } catch (e) {
          console.error('[Encryption] Failed to decrypt spending transactions, falling back to plaintext:', e)
        }
      }

      // Filter to on-budget accounts when available
      const onBudgetIds: Set<string> = new Set(accountsByCategory.value?.on_budget?.map(a => a.id) || [])

      const byTag = new Map<string, number>()
      ;(data || []).forEach((r: any) => {
        if (onBudgetIds.size > 0 && !onBudgetIds.has(r.from_account_id)) return
        // Exclude Investments by category id
        const cidForSkip: string | undefined = r.budget_category_id || undefined
        if (cidForSkip && isInvestmentCategoryId(cidForSkip)) return

        let label = String(r.payee || '').trim()

        // For debt transfers, always show as "Debts" regardless of payee
        if (cidForSkip && isDebtCategoryId(cidForSkip)) {
          label = 'Debts'
        } else if (!label) {
          // Fallback to category name when there is no explicit tag/payee
          const cid: string | undefined = r.budget_category_id || undefined
          if (cid) {
            const c = categoryIndex.value[cid]
            if (c?.name) label = c.name
          }
        }
        if (!label) return
        byTag.set(label, (byTag.get(label) || 0) + Number(r.amount || 0))
      })

      const list = Array.from(byTag.entries()).map(([label, amount]) => ({ label, amount }))
      list.sort((a, b) => b.amount - a.amount)

      // Assign colors without reuse until palette is exhausted
      const colorMap = buildColorMap(list.map(l => l.label))
      return list.map(item => ({ ...item, color: colorMap.get(item.label) || CATEGORY_COLORS[0] }))
    } catch (e) {
      console.error('useSpending.totalsByTag', e)
      return [] as { label: string; amount: number; color: string }[]
    }
  }

  const initializeSpending = async () => {
    // Ensure auth is ready before attempting any authenticated fetches
    try {
      const auth = await getAuth()
      await auth.waitForAuth()
    } catch {
      // If auth import fails for any reason, proceed cautiously
    }

    await fetchCategories()
    await fetchSpentByMonth()
  }

  const reset = () => {
    sharedLoading.value = false
    sharedError.value = null
    sharedRows.value = []
  }

  return {
    // state
    loading: computed(() => loading.value),
    error: computed(() => error.value),
    rows: computed(() => rows.value),

    // builders
    buildStackedChart,
    totalsByMonth,
    totalsByCategory,
    averageMonthly,
    totalsByTag,

    // helpers
    formatCurrency: (amount: number) => useAccounts().formatCurrency(amount),
    hasDataForRange,

    // init
    initializeSpending,
    reset
  }
}

// Export reset function for logout
export const resetSpending = () => {
  sharedLoading.value = false
  sharedError.value = null
  sharedRows.value = []
}

/**
 * CRITICAL: Clear module-level state before page unload
 * This prevents memory leaks when the page is reloaded.
 */
if (typeof window !== 'undefined') {
  const clearOnUnload = () => {
    resetSpending()
  }
  window.addEventListener('beforeunload', clearOnUnload)
  window.addEventListener('pagehide', clearOnUnload)
}

