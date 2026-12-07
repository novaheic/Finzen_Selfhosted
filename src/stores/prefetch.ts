import { defineStore } from 'pinia'
import { useAuthStore } from '@/stores/auth'
// Use dynamic imports inside actions to avoid pulling code into initial route

const LOCK_NAME = 'finzen-prefetch'
const supportsLocks = typeof navigator !== 'undefined' && !!navigator.locks

async function withLeaderLock(fn: () => Promise<void>): Promise<void> {
  if (!supportsLocks) {
    await fn()
    return
  }

  try {
    // Try to acquire exclusive lock without waiting (ifAvailable: true)
    // If another tab holds the lock, this will return immediately with null
    await navigator.locks.request(LOCK_NAME, { mode: 'exclusive', ifAvailable: true }, async (lock) => {
      if (!lock) {
        return
      }
      await fn()
    })
  } catch (e) {
    console.warn('[Prefetch] Lock request failed:', e)
  }
}

export const usePrefetchStore = defineStore('prefetch', {
  state: () => ({
    transactionsDone: false as boolean,
    budgetDone: false as boolean,
    statsOverviewDone: false as boolean,
    statsPortfolioDone: false as boolean,
    statsCashflowDone: false as boolean,
    statsAchievementsDone: false as boolean,
    running: false as boolean,
  }),
  actions: {
    isAuthenticated(): boolean {
      const a = useAuthStore()
      return !!a.user && !a.loading
    },
    async prefetchTransactions() {
      if (!this.isAuthenticated()) return
      if (this.transactionsDone) return
      try {
        const { useTransactionsStore } = await import('@/stores/transactions')
        const t = useTransactionsStore()
        await t.fetchTransactions()
        this.transactionsDone = true
      } catch (e) {
        console.warn('[Prefetch] Transactions prefetch failed:', e)
      }
    },
    async prefetchBudget() {
      if (!this.isAuthenticated()) return
      if (this.budgetDone) return
      try {
        const { useBudgetStore } = await import('@/stores/budget')
        const b = useBudgetStore()
        const { useBudgetCategories } = await import('@/composables/useBudgetCategories')
        const bc = useBudgetCategories()
        await Promise.all([bc.fetchCategories(), b.fetchLedger()])
        this.budgetDone = true
      } catch (e) {
        console.warn('[Prefetch] Budget prefetch failed:', e)
      }
    },
    async prefetchStatisticsOverview() {
      if (!this.isAuthenticated()) return
      if (this.statsOverviewDone) return
      try {
        // Warm realtime series (1Y for Statistics, 1D for Dashboard, + user's saved range) + spending metadata
        const { useNetWorthRealtime } = await import('@/composables/useNetWorthRealtime')
        const { buildSeries } = useNetWorthRealtime()
        const { useSpending } = await import('@/composables/useSpending')
        const spending = useSpending()
        const { useNetWorth } = await import('@/composables/useNetWorth')
        const netWorth = useNetWorth()

        // Get user's saved range from localStorage (shared key with sidebar and dashboard)
        const savedRange = localStorage.getItem('finzen.sidebarRange')
        const rangesToPrefetch: string[] = ['1Y', '1D']
        if (savedRange && !rangesToPrefetch.includes(savedRange)) {
          rangesToPrefetch.push(savedRange)
        }

        // Also load portfolio data for Overview tab (monthly performance/P/L)
        const { usePortfolioMetrics } = await import('@/composables/usePortfolioMetrics')
        const portfolio = usePortfolioMetrics()

        await Promise.all([
          ...rangesToPrefetch.map(range => buildSeries(range as any)),
          spending.initializeSpending(),
          netWorth.initializeNetWorth(),
          portfolio.compute() // Load monthly performance for Investment Returns chart
        ])
        this.statsOverviewDone = true
      } catch {
        // non-fatal
      }
    },
    async prefetchStatisticsPortfolio() {
      if (!this.isAuthenticated()) return
      if (this.statsPortfolioDone) return
      try {
        const { usePortfolioMetrics } = await import('@/composables/usePortfolioMetrics')
        const portfolio = usePortfolioMetrics()
        await portfolio.compute()
        this.statsPortfolioDone = true
      } catch {
        // non-fatal
      }
    },
    async prefetchStatisticsPortfolioLite() {
      if (!this.isAuthenticated()) return
      if (this.statsPortfolioDone) return
      // Set flag immediately to prevent race condition with concurrent calls
      this.statsPortfolioDone = true
      try {
        // Lightweight prefetch: Load portfolio data WITHOUT expensive variance computation
        // Variance will be computed on-demand when user visits Portfolio tab
        const { usePortfolioMetrics } = await import('@/composables/usePortfolioMetrics')
        const portfolio = usePortfolioMetrics()
        await portfolio.compute()
      } catch {
        // Reset flag on error so it can be retried
        this.statsPortfolioDone = false
      }
    },
    async prefetchStatisticsInOrder() {
      if (!this.isAuthenticated()) return
      // Overview (realtime series daily window)
      if (!this.statsOverviewDone) {
        try {
          const { useNetWorthRealtime } = await import('@/composables/useNetWorthRealtime')
          const { buildSeries } = useNetWorthRealtime()
          await buildSeries('1Y')
          this.statsOverviewDone = true
        } catch {}
      }
      // Portfolio - Lite prefetch (loads everything EXCEPT variance to avoid expensive RPC calls)
      // Variance will be computed on-demand when user visits Statistics Portfolio tab
      await this.prefetchStatisticsPortfolioLite()
      // Cashflow (1y window)
      if (!this.statsCashflowDone) {
        try {
          const { useCashflow } = await import('@/composables/useCashflow')
          const { computeTia } = useCashflow()
          await computeTia('1y')
          this.statsCashflowDone = true
        } catch {}
      }
      // Achievements
      if (!this.statsAchievementsDone) {
        try {
          const { useAchievements } = await import('@/composables/useAchievements')
          const a = useAchievements()
          await a.initialize()
          this.statsAchievementsDone = true
        } catch {}
      }
    },
    async prefetchAllSubtle() {
      if (this.running) return
      if (!this.isAuthenticated()) return
      this.running = true
      try {
        // Ensure base accounts initialized so downstream calls have currency etc.
        try {
          const { useAccounts } = await import('@/composables/useAccounts')
          const acc = useAccounts()
          await acc.initialize({ silent: true })
        } catch {}

        // Load transactions, budget, stats overview, and portfolio (lite version without variance)
        await Promise.all([
          this.prefetchTransactions(),
          this.prefetchBudget(),
          this.prefetchStatisticsOverview(),
          this.prefetchStatisticsPortfolioLite()
        ])
        // Also warm budget net income for current month
        try {
          const { useBudgetStore } = await import('@/stores/budget')
          const b = useBudgetStore()
          await b.prefetchNetIncome()
        } catch {}

        // Load remaining statistics (but skip portfolio prefetch)
        await this.prefetchStatisticsInOrder()
      } finally {
        this.running = false
      }
    },
    async prefetchAllLeaderGated() {
      if (this.running) return
      await withLeaderLock(async () => {
        if (this.running) return
        await this.prefetchAllSubtle()
      })
    },

    /**
     * Reset all state (called on logout)
     */
    $reset() {
      this.transactionsDone = false
      this.budgetDone = false
      this.statsOverviewDone = false
      this.statsPortfolioDone = false
      this.statsCashflowDone = false
      this.statsAchievementsDone = false
      this.running = false
    }
  }
})


