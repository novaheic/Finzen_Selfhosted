/**
 * Portfolio Metrics Composable - Clean Architecture Rewrite
 * 
 * This composable provides all portfolio-related metrics using a single computation pipeline.
 * It uses transactions as the single source of truth (event-sourced architecture).
 * 
 * Design Principles:
 * - Shared module-level state to avoid duplicate computations
 * - No watchers/timers (caller decides when to recompute)
 * - No reconciliation/fudging logic
 * - Uses same baseline derivation as real-time graphs for consistency
 * - Leverages existing stores (usePriceDataStore, useTransactionsStore, useMetadataStore)
 */

import { ref, computed } from 'vue'
import { useAccounts } from '@/composables/useAccounts'
import { useTransactionsStore } from '@/stores/transactions'
import { useMetadataStore } from '@/stores/metadata'
import { useRealtimeStore } from '@/stores/realtime'
import { priceRepository, getLastPriceBefore } from '@/utils/pricing'
import { normalizeToDayUTC } from '@/utils/timeRanges'
import { COMMODITY_UNITS, TIME } from '@/constants'
import type { Transaction, Account, AccountType, AccountCategory } from '@/types'

import {
  extractCashflowsFromTransactions,
  computeFlowsInRange,
  computeXIRR,
  computeVariance as computeVariancePure,
  annualizeVariance,
  computeSharpe,
  computeProjected1Y,
  buildSidebarGroups,
  buildPerformanceSeries,
  getMonthStartUTC,
  addMonthsUTC,
  toMonthKey,
  toMonthLabel,
  filterInvestmentAccounts,
  getAccountCategory,
  isInvestmentCategory,
  INVESTMENT_CATEGORIES,
  type CashflowEvent,
  type MonthlyMetrics,
  type ReturnsBreakdown,
  type RiskMetrics,
  type SidebarGroup
} from '@/utils/portfolioCalculations'

export type PortfolioRange = '1m' | '3m' | '1y' | 'max'

// ============================================================================
// TYPES
// ============================================================================

interface PortfolioMetricsState {
  // Cumulative metrics
  fundsInvested: number
  realizedProfits: number
  totalContributions: number
  totalWithdrawals: number

  // Baseline info (matches real-time graph)
  baselineDate: Date | null
  baselineValue: number

  // Monthly performance
  monthlyPerformance: MonthlyMetrics[]

  // Cost basis per account (for sidebar)
  costBasisByAccount: Map<string, number>

  // Month-start value per account (for monthly P/L)
  monthStartValueByAccount: Map<string, number>

  // Cashflows for XIRR
  cashflows: CashflowEvent[]

  // Raw investment transactions (for month flow calculations)
  investmentTransactions: Transaction[]

  // Risk metrics
  dailyReturns: number[]
  annualizedReturn: number
  annualizedVariance: number
}

// ============================================================================
// MODULE-LEVEL SHARED STATE (all instances share these refs)
// Pattern: matches useBudgetCategories.ts for consistency
// ============================================================================

const sharedLoading = ref(false)
const sharedError = ref<string | null>(null)
const sharedSelectedRange = ref<PortfolioRange>('max')
const sharedMetricsState = ref<PortfolioMetricsState>({
  fundsInvested: 0,
  realizedProfits: 0,
  totalContributions: 0,
  totalWithdrawals: 0,
  baselineDate: null,
  baselineValue: 0,
  monthlyPerformance: [],
  costBasisByAccount: new Map(),
  monthStartValueByAccount: new Map(),
  cashflows: [],
  investmentTransactions: [],
  dailyReturns: [],
  annualizedReturn: 0,
  annualizedVariance: 0
})

// In-flight compute() promise to prevent duplicate concurrent computations
let inflightComputePromise: Promise<void> | null = null

// ============================================================================
// COMPOSABLE
// ============================================================================

export const usePortfolioMetrics = () => {
  // Dependencies (read-only from other composables/stores)
  const accountsComposable = useAccounts()
  const { accounts, accountTypes, userPrimaryCurrency, formatCurrency } = accountsComposable
  const transactionsStore = useTransactionsStore()
  const metadataStore = useMetadataStore()
  const realtimeStore = useRealtimeStore()

  // Use shared module-level state (all instances share these)
  const loading = sharedLoading
  const error = sharedError
  const selectedRange = sharedSelectedRange
  const metricsState = sharedMetricsState

  // Computed: Investment accounts only
  const investmentAccounts = computed(() => {
    return filterInvestmentAccounts(accounts.value, accountTypes.value)
  })

  // Computed: Current AUM (Assets Under Management)
  const aum = computed(() => {
    return investmentAccounts.value.reduce(
      (sum, a) => sum + Number(a.current_balance_fiat || 0), 
      0
    )
  })

  // Computed: Returns breakdown
  // Uses fundsInvested from metricsState (cost basis sum) as single source of truth
  const breakdown = computed<ReturnsBreakdown>(() => {
    const state = metricsState.value
    const currentAUM = aum.value
    const fundsInvested = state.fundsInvested // From cost basis sum (Method 2)
    // Unrealized profits can be negative (unrealized loss)
    // Unrealized profits = current value - cost basis = AUM - fundsInvested
    const unrealizedProfits = currentAUM - fundsInvested
    const realizedProfits = state.realizedProfits // Calculated from sales (sale proceeds - cost basis)
    // Total returns = unrealized profits + realized profits
    const totalReturns = unrealizedProfits + realizedProfits
    
    return {
      aum: currentAUM,
      fundsInvested,
      unrealizedProfits,
      realizedProfits,
      totalReturns
    }
  })

  // Computed: Risk metrics
  const riskMetrics = computed<RiskMetrics>(() => {
    const state = metricsState.value
    const sharpe = computeSharpe(
      state.annualizedReturn, 
      state.annualizedVariance
    )
    return {
      annualizedReturn: state.annualizedReturn,
      annualizedVariance: state.annualizedVariance,
      sharpe
    }
  })

  // Computed: Variance (daily for backwards compat)
  const variance = computed(() => {
    return metricsState.value.annualizedVariance / 365
  })

  // Computed: P/L variance (same as variance for now)
  const pnlVariance = computed(() => variance.value)

  // Computed: Projected 1Y returns
  const projected1Y = computed(() => {
    return computeProjected1Y(
      aum.value,
      riskMetrics.value.annualizedReturn,
      riskMetrics.value.annualizedVariance
    )
  })

  // Computed: Monthly performance series
  const monthlyPerformance = computed(() => metricsState.value.monthlyPerformance)

  // Helper: Get per-account REAL flows for current month
  // Handles "Starting Balance" transactions specially:
  // - For assets that existed at month start: skip (historical import, not real purchase)
  // - For assets new this month: count (represents actual cost basis for P/L calculation)
  const getMonthFlowsForAccount = (accountId: string): { contributions: number; withdrawals: number } => {
    const now = new Date()
    const monthStart = getMonthStartUTC(now)
    const monthEnd = addMonthsUTC(monthStart, 1)
    
    // Check if asset existed at month start
    const monthStartValue = metricsState.value.monthStartValueByAccount.get(accountId) || 0
    const assetExistedAtMonthStart = monthStartValue > 0
    
    let contributions = 0
    let withdrawals = 0

    // Use stored investment transactions (complete set, not paginated)
    const allTransactions = metricsState.value.investmentTransactions || []

    for (const tx of allTransactions) {
      const txDate = tx.date ? new Date(tx.date) : new Date(tx.created_at)
      if (txDate < monthStart || txDate >= monthEnd) continue
      
      // Get fiat amount
      let fiatAmount = Number(tx.fiat_amount || 0)
      if (!fiatAmount && tx.amount) fiatAmount = Number(tx.amount)
      if (!fiatAmount && tx.asset_quantity && tx.asset_price) {
        fiatAmount = Number(tx.asset_quantity) * Number(tx.asset_price)
      }
      if (fiatAmount <= 0) continue
      
      // Check if this is a "Starting Balance" transaction (historical import)
      // Starting balance: from_account = investment, to_account = null, type = 'inflow'
      const isStartingBalance = tx.from_account_id === accountId && 
                                 !tx.to_account_id && 
                                 tx.transaction_type === 'inflow'
      
      if (isStartingBalance) {
        // For assets that existed at month start: skip (it's a historical import)
        // For assets new this month: count as contribution (it's their cost basis)
        if (assetExistedAtMonthStart) {
          continue
        } else {
          contributions += fiatAmount
          continue
        }
      }
      
      // Real contribution: money going INTO this investment account
      // Either: to_account = this account with type 'investment' or 'transfer'
      if (tx.to_account_id === accountId && 
          (tx.transaction_type === 'investment' || tx.transaction_type === 'transfer' || tx.transaction_type === 'inflow')) {
        contributions += fiatAmount
      }
      
      // Real withdrawal: money coming OUT of this investment account
      if (tx.from_account_id === accountId && 
          (tx.transaction_type === 'outflow' || tx.transaction_type === 'transfer')) {
        withdrawals += fiatAmount
      }
    }
    
    return { contributions, withdrawals }
  }

  // Computed: Sidebar groups
  const sidebarGroups = computed<SidebarGroup[]>(() => {
    const state = metricsState.value
    return buildSidebarGroups(
      investmentAccounts.value,
      accountTypes.value,
      (accountId) => state.costBasisByAccount.get(accountId) || 0,
      (accountId) => state.monthStartValueByAccount.get(accountId) || 0,
      getMonthFlowsForAccount
    )
  })

  // Computed: Monthly P/L by asset class (for Overview Investment Returns)
  // ALWAYS derives from sidebarGroups for current month to ensure consistency
  // with the Portfolio sidebar (which uses actual per-account P/L, not proportional allocation)
  const monthlyPnlByClass = computed(() => {
    const result: Partial<Record<AccountCategory, number>> = {}
    
    // Aggregate actual monthly P/L from sidebar groups
    // This ensures Overview matches Portfolio sidebar exactly
    for (const group of sidebarGroups.value) {
      const groupPnl = group.accounts.reduce((sum, acc) => sum + acc.monthlyPnlFiat, 0)
      result[group.category] = groupPnl
    }
    
    return result
  })

  // ============================================================================
  // CORE COMPUTATION PIPELINE
  // ============================================================================

  const primary = computed(() => userPrimaryCurrency.value || 'USD')

  /**
   * Get price for an asset at a specific date
   */
  const getPriceAtDate = async (
    assetType: 'stock' | 'crypto' | 'commodity' | 'forex',
    symbol: string,
    date: Date
  ): Promise<{ price: number; currency: string } | null> => {
    try {
      const dayIso = normalizeToDayUTC(date).toISOString()
      // Use daily price history table for historical lookups
      const result = await getLastPriceBefore('price_history_daily', assetType, symbol, dayIso)
      if (result) {
        return { price: Number(result.avg), currency: result.currency || 'USD' }
      }
      return null
    } catch {
      return null
    }
  }

  /**
   * Get FX rate between two currencies at a specific date
   */
  const getFxAtDate = async (fromCurr: string, toCurr: string, date: Date): Promise<number> => {
    if (fromCurr === toCurr) return 1
    
    const dayIso = normalizeToDayUTC(date).toISOString()
    
    try {
      if (fromCurr === 'USD') {
        const res = await getLastPriceBefore('price_history_daily', 'forex', `USD${toCurr}`, dayIso)
        return res ? Number(res.avg) : 1
      }
      if (toCurr === 'USD') {
        const res = await getLastPriceBefore('price_history_daily', 'forex', `${fromCurr}USD`, dayIso)
        return res ? Number(res.avg) : 1
      }
      // Cross rate via USD
      const [usdTo, usdFrom] = await Promise.all([
        getLastPriceBefore('price_history_daily', 'forex', `USD${toCurr}`, dayIso),
        getLastPriceBefore('price_history_daily', 'forex', `USD${fromCurr}`, dayIso)
      ])
      if (usdTo && usdFrom && Number(usdFrom.avg) > 0) {
        return Number(usdTo.avg) / Number(usdFrom.avg)
      }
      return 1
    } catch {
      return 1
    }
  }

  /**
   * Convert price to primary currency
   */
  const convertToPrimary = async (price: number, fromCurr: string, date: Date): Promise<number> => {
    if (fromCurr === primary.value) return price
    const fx = await getFxAtDate(fromCurr, primary.value, date)
    return price * fx
  }

  /**
   * Get value of an account at a specific date in primary currency
   * 
   * @param account - The account to value
   * @param date - The date to get the value at
   * @param quantityAtDate - Pre-computed quantity at the date (if available)
   *                         If not provided, falls back to current_balance
   */
  const getAccountValueAtDate = async (
    account: Account, 
    date: Date,
    quantityAtDate?: number
  ): Promise<number> => {
    const accountType = accountTypes.value.find(t => t.id === account.account_type_id)
    const category = accountType?.category || account.account_type?.category
    if (!category || !INVESTMENT_CATEGORIES.includes(category)) return 0

    // Use pre-computed quantity if provided, otherwise fall back to current balance
    const quantity = quantityAtDate !== undefined 
      ? quantityAtDate 
      : Number(account.current_balance || 0)
    if (quantity <= 0) return 0

    let price = 0

    if (category === 'stocks' && account.asset_symbol) {
      const res = await getPriceAtDate('stock', account.asset_symbol, date)
      if (res) price = await convertToPrimary(res.price, res.currency, date)
    } else if (category === 'crypto' && account.asset_symbol) {
      const res = await getPriceAtDate('crypto', account.asset_symbol, date)
      if (res) price = await convertToPrimary(res.price, res.currency, date)
    } else if (category === 'commodities' && account.currency_code) {
      const res = await getPriceAtDate('commodity', account.currency_code, date)
      if (res) {
        // Commodities priced per troy ounce, we store in grams
        const pricePerGram = res.price / COMMODITY_UNITS.GRAMS_PER_TROY_OUNCE
        price = await convertToPrimary(pricePerGram, 'USD', date)
      }
    } else if (category === 'forex' && account.currency_code) {
      // Forex: 1 unit of foreign currency = FX rate in primary
      const fx = await getFxAtDate(account.currency_code, primary.value, date)
      price = fx
    }

    return quantity * price
  }

  /**
   * Get baseline from real-time store (matching the real-time graph)
   * Falls back to computing from cashflows if store is empty
   */
  const getBaselineFromRealtimeStore = async (
    cashflows: CashflowEvent[]
  ): Promise<{ date: Date; value: number }> => {
    try {
      // Try realtime store first (for consistency with real-time graphs)
      const baselineValue = realtimeStore.getBaselineValue('All-time')
      if (baselineValue !== null && baselineValue !== undefined && baselineValue > 0) {
        // Get first transaction date as approximation for baseline date
        const firstTx = cashflows.find(cf => cf.amount < 0)
        const date = firstTx ? firstTx.date : new Date()
        return { date, value: baselineValue }
      }
    } catch {
      // Fall through to fallback
    }
    
    // Fallback: compute baseline from first contribution
    // The baseline is the portfolio value at the time of first investment
    if (cashflows.length > 0) {
      const firstContribution = cashflows.find(cf => cf.amount < 0)
      if (firstContribution) {
        // Baseline = first contribution amount (negated because contributions are negative)
        return { 
          date: firstContribution.date, 
          value: Math.abs(firstContribution.amount) 
        }
      }
    }
    
    return { date: new Date(), value: 0 }
  }

  /**
   * Compute cost basis for each account from transactions
   * Also calculates realized profits from sales
   */
  const computeCostBasisFromTransactions = async (
    allTransactions: Transaction[],
    accounts: Account[],
    accountTypes: AccountType[]
  ): Promise<{ costBasis: Map<string, number>, realizedProfits: number }> => {
    // Track per-account state: cost basis, quantity, and average cost per unit
    const accountState = new Map<string, {
      costBasis: number
      quantity: number
      avgCostPerUnit: number
    }>()

    // Initialize all investment accounts with 0 state
    for (const account of accounts) {
      const accountType = accountTypes.find(t => t.id === account.account_type_id)
      const category = accountType?.category || account.account_type?.category
      if (!category || !INVESTMENT_CATEGORIES.includes(category)) continue
      accountState.set(account.id, {
        costBasis: 0,
        quantity: 0,
        avgCostPerUnit: 0
      })
    }

    let totalRealizedProfits = 0

    // Sort transactions chronologically (oldest first) for proper cost basis tracking
    const sortedTransactions = [...allTransactions].sort((a, b) => {
      const dateA = a.date ? new Date(a.date) : new Date(a.created_at)
      const dateB = b.date ? new Date(b.date) : new Date(b.created_at)
      return dateA.getTime() - dateB.getTime()
    })

    // Process transactions to build cost basis and calculate realized profits
    for (const tx of sortedTransactions) {
      const toCategory = getAccountCategory(tx.to_account_id, accounts, accountTypes)
      const fromCategory = getAccountCategory(tx.from_account_id, accounts, accountTypes)

      // Get fiat amount: prefer fiat_amount, then amount, then compute from quantity * price
      let fiatAmount = Number(tx.fiat_amount || 0)
      if (!fiatAmount && tx.amount) {
        fiatAmount = Number(tx.amount)
      }
      if (!fiatAmount && tx.asset_quantity && tx.asset_price) {
        fiatAmount = Number(tx.asset_quantity) * Number(tx.asset_price)
      }

      // Get quantity: prefer asset_quantity, or estimate from fiat amount / price
      let quantity = Number(tx.asset_quantity || 0)
      if (!quantity && tx.asset_price && tx.asset_price > 0) {
        quantity = fiatAmount / tx.asset_price
      }

      // Contribution (money flowing in): add to cost basis and quantity
      // Case 1: Normal investment purchase (to_account is investment)
      if (tx.to_account_id && isInvestmentCategory(toCategory)) {
        if (tx.transaction_type === 'investment' ||
            tx.transaction_type === 'transfer' ||
            tx.transaction_type === 'inflow') {
          const state = accountState.get(tx.to_account_id)
          if (state && fiatAmount > 0) {
            // Add to cost basis and quantity
            state.costBasis += fiatAmount
            state.quantity += quantity
            // Recalculate average cost per unit
            state.avgCostPerUnit = state.quantity > 0 ? state.costBasis / state.quantity : 0
          }
        }
      }

      // Case 2: Normalized "starting balance" transactions
      // These have from_account_id = investment account, to_account_id = undefined, type = 'inflow'
      if (tx.from_account_id && !tx.to_account_id &&
          isInvestmentCategory(fromCategory) &&
          tx.transaction_type === 'inflow' && fiatAmount > 0) {
        const state = accountState.get(tx.from_account_id)
        if (state) {
          // Treat as purchase: add to cost basis and quantity
          state.costBasis += fiatAmount
          state.quantity += quantity
          // Recalculate average cost per unit
          state.avgCostPerUnit = state.quantity > 0 ? state.costBasis / state.quantity : 0
        }
      }

      // Distribution (money flowing out): reduce cost basis and calculate realized profit
      if (tx.from_account_id && isInvestmentCategory(fromCategory)) {
        if (tx.transaction_type === 'outflow' ||
            (tx.transaction_type === 'transfer' && !isInvestmentCategory(toCategory))) {
          const state = accountState.get(tx.from_account_id)
          if (state && fiatAmount > 0 && quantity > 0) {
            // Calculate cost basis of sold portion using average cost method
            const costBasisOfSold = state.avgCostPerUnit * quantity
            
            // Calculate realized profit = sale proceeds - cost basis of sold portion
            const realizedProfit = fiatAmount - costBasisOfSold
            totalRealizedProfits += realizedProfit

            // Reduce cost basis by cost basis of sold portion (not sale proceeds)
            state.costBasis = Math.max(0, state.costBasis - costBasisOfSold)
            state.quantity = Math.max(0, state.quantity - quantity)
            // Recalculate average cost per unit
            state.avgCostPerUnit = state.quantity > 0 ? state.costBasis / state.quantity : 0
        }
      }
    }
    }

    // Convert accountState to costBasis Map for backward compatibility
    const costBasis = new Map<string, number>()
    for (const [accountId, state] of accountState) {
      costBasis.set(accountId, state.costBasis)
    }

    return { costBasis, realizedProfits: totalRealizedProfits }
  }

  /**
   * Build a map of first transaction date per account
   */
  const buildFirstTxByAccount = (allTransactions: Transaction[]): Map<string, Date> => {
    const firstTxByAccount = new Map<string, Date>()
    for (const tx of allTransactions) {
      const txDate = tx.date ? new Date(tx.date) : new Date(tx.created_at)
      const accIds = [tx.from_account_id, tx.to_account_id].filter(Boolean) as string[]
      for (const accId of accIds) {
        const existing = firstTxByAccount.get(accId)
        if (!existing || txDate < existing) {
          firstTxByAccount.set(accId, txDate)
        }
      }
    }
    return firstTxByAccount
  }

  /**
   * Build quantity history for all accounts at specified date boundaries
   * Single O(T) pass through transactions - much more efficient than per-call computation
   * 
   * @param accountIds - List of account IDs to track
   * @param allTransactions - All transactions to process
   * @param dateBoundaries - Sorted list of dates we need quantities for
   * @returns Map of accountId → dateKey → quantity
   */
  const buildQuantityHistory = (
    accountIds: string[],
    allTransactions: Transaction[],
    dateBoundaries: Date[]
  ): Map<string, Map<string, number>> => {
    const history = new Map<string, Map<string, number>>()
    
    // Initialize maps for each account
    const runningQty = new Map<string, number>()
    for (const accId of accountIds) {
      runningQty.set(accId, 0)
      history.set(accId, new Map())
    }
    
    // Sort transactions by date (ascending)
    const sortedTx = [...allTransactions].sort((a, b) => {
      const da = a.date ? new Date(a.date) : new Date(a.created_at)
      const db = b.date ? new Date(b.date) : new Date(b.created_at)
      return da.getTime() - db.getTime()
    })
    
    // Sort boundaries ascending
    const sortedBoundaries = [...dateBoundaries].sort((a, b) => a.getTime() - b.getTime())
    
    // Single pass: process transactions and record quantities at each boundary
    let txIdx = 0
    for (const boundary of sortedBoundaries) {
      // Process all transactions up to (and including) this boundary
      while (txIdx < sortedTx.length) {
        const tx = sortedTx[txIdx]
        const txDate = tx.date ? new Date(tx.date) : new Date(tx.created_at)
        if (txDate > boundary) break
        
        const qty = Number(tx.asset_quantity || 0)
        if (qty > 0) {
          // Inflow to to_account (buy, transfer in)
          if (tx.to_account_id && runningQty.has(tx.to_account_id)) {
            runningQty.set(tx.to_account_id, (runningQty.get(tx.to_account_id) || 0) + qty)
          }
          // Outflow from from_account (sell, transfer out) - but NOT for starting balance
          if (tx.from_account_id && runningQty.has(tx.from_account_id) && 
              tx.transaction_type !== 'inflow') {
            runningQty.set(tx.from_account_id, (runningQty.get(tx.from_account_id) || 0) - qty)
          }
          // Starting balance: inflow on from_account with no to_account
          if (tx.from_account_id && !tx.to_account_id && 
              tx.transaction_type === 'inflow' && runningQty.has(tx.from_account_id)) {
            runningQty.set(tx.from_account_id, (runningQty.get(tx.from_account_id) || 0) + qty)
          }
        }
        txIdx++
      }
      
      // Record quantities at this boundary for all accounts
      const boundaryKey = boundary.toISOString()
      for (const [accId, qty] of runningQty) {
        history.get(accId)!.set(boundaryKey, Math.max(0, qty))
      }
    }
    
    return history
  }

  /**
   * Compute month-start values for each account
   * Respects first transaction dates - accounts that didn't exist at month start get value 0
   * Uses pre-computed quantity history for accurate historical valuations
   */
  const computeMonthStartValues = async (
    accounts: Account[],
    accountTypes: AccountType[],
    allTransactions: Transaction[]
  ): Promise<Map<string, number>> => {
    const monthStartValues = new Map<string, number>()
    const now = new Date()
    const monthStart = getMonthStartUTC(now)
    
    // Build first transaction date per account
    const firstTxByAccount = buildFirstTxByAccount(allTransactions)
    
    // Get investment account IDs
    const investmentAccountIds = accounts
      .filter(a => {
        const at = accountTypes.find(t => t.id === a.account_type_id)
        const cat = at?.category || a.account_type?.category
        return cat && INVESTMENT_CATEGORIES.includes(cat)
      })
      .map(a => a.id)
    
    // Pre-compute quantity at month start
    const quantityHistory = buildQuantityHistory(
      investmentAccountIds,
      allTransactions,
      [monthStart]
    )
    const monthStartKey = monthStart.toISOString()
    
    for (const account of accounts) {
      const accountType = accountTypes.find(t => t.id === account.account_type_id)
      const category = accountType?.category || account.account_type?.category
      if (!category || !INVESTMENT_CATEGORIES.includes(category)) continue
      
      const firstTx = firstTxByAccount.get(account.id)
      // If first tx is AFTER month start, account didn't exist at month start
      if (!firstTx || firstTx >= monthStart) {
        monthStartValues.set(account.id, 0)
      } else {
        // Use pre-computed quantity at month start
        const quantityAtMonthStart = quantityHistory.get(account.id)?.get(monthStartKey) ?? 0
        const value = await getAccountValueAtDate(account, monthStart, quantityAtMonthStart)
        monthStartValues.set(account.id, value)
      }
    }
    
    return monthStartValues
  }

  /**
   * Compute monthly P/L for all months from first transaction to now
   * Uses actual per-asset P/L for byClass breakdown (not proportional allocation)
   * Uses pre-computed quantity history for accurate historical valuations
   */
  const computeAllMonthlyPnL = async (
    cashflows: CashflowEvent[],
    accounts: Account[],
    accountTypes: AccountType[],
    firstTxDate: Date,
    allTransactions: Transaction[]
  ): Promise<MonthlyMetrics[]> => {
    const results: MonthlyMetrics[] = []
    const now = new Date()
    const currentMonthStart = getMonthStartUTC(now)
    const firstMonthStart = getMonthStartUTC(firstTxDate)
    
    // Build first transaction date per account (to determine if account existed at month start)
    const firstTxByAccount = buildFirstTxByAccount(allTransactions)
    
    // Get investment account IDs
    const investmentAccountIds = accounts
      .filter(a => {
        const at = accountTypes.find(t => t.id === a.account_type_id)
        const cat = at?.category || a.account_type?.category
        return cat && INVESTMENT_CATEGORIES.includes(cat)
      })
      .map(a => a.id)
    
    // Collect all month-end boundaries we need quantities for
    const monthBoundaries: Date[] = []
    let tempMonth = firstMonthStart
    while (tempMonth <= currentMonthStart) {
      const monthEnd = addMonthsUTC(tempMonth, 1)
      monthBoundaries.push(monthEnd)
      tempMonth = monthEnd
    }
    
    // Pre-compute quantity history in a single O(T) pass
    const quantityHistory = buildQuantityHistory(
      investmentAccountIds,
      allTransactions,
      monthBoundaries
    )
    
    // Track per-account end values for next month's start value
    const prevEndValueByAccount = new Map<string, number>()
    
    // Iterate through each month
    let monthStart = firstMonthStart
    let prevEndValue = 0 // Start with 0 as the "starting" value
    
    while (monthStart <= currentMonthStart) {
      const monthEnd = addMonthsUTC(monthStart, 1)
      const monthEndKey = monthEnd.toISOString()
      
      // Build byClass from actual per-asset P/L
      const byClass: Partial<Record<AccountCategory, number>> = {}
      const endValueByAccount = new Map<string, number>()
      let endValue = 0
      
      for (const account of accounts) {
        const accountType = accountTypes.find(t => t.id === account.account_type_id)
        const category = accountType?.category || account.account_type?.category
        if (!category || !INVESTMENT_CATEGORIES.includes(category)) continue
        
        const firstTx = firstTxByAccount.get(account.id)
        
        // Skip accounts that didn't exist during this month
        // (first transaction is after this month ends)
        if (!firstTx || firstTx >= monthEnd) {
          continue
        }
        
        // Get pre-computed quantity at month end
        const quantityAtMonthEnd = quantityHistory.get(account.id)?.get(monthEndKey) ?? 0
        
        // Get this account's value at month end
        let accEndValue: number
        if (monthStart.getTime() === currentMonthStart.getTime()) {
          // Current month: use live current_balance_fiat
          accEndValue = Number(account.current_balance_fiat || 0)
        } else {
          // Historical month: use pre-computed quantity with historical price
          accEndValue = await getAccountValueAtDate(account, monthEnd, quantityAtMonthEnd)
        }
        endValueByAccount.set(account.id, accEndValue)
        endValue += accEndValue
        
        // Get account start value (0 if account was created this month)
        const accountExistedAtMonthStart = firstTx < monthStart
        const accStartValue = accountExistedAtMonthStart 
          ? (prevEndValueByAccount.get(account.id) || 0)
          : 0
        
        // Get flows for this account this month
        const accFlows = cashflows.filter(cf => 
          cf.accountId === account.id && cf.date >= monthStart && cf.date < monthEnd
        )
        const accContrib = accFlows.filter(f => f.amount < 0).reduce((s, f) => s + Math.abs(f.amount), 0)
        const accWithdraw = accFlows.filter(f => f.amount > 0).reduce((s, f) => s + f.amount, 0)
        
        // Per-asset P/L = EndValue - StartValue - Contributions + Withdrawals
        const accPnl = accEndValue - accStartValue - accContrib + accWithdraw
        byClass[category] = (byClass[category] || 0) + accPnl
      }
      
      // Get flows during this month (portfolio level)
      const { contributions, withdrawals } = computeFlowsInRange(cashflows, monthStart, monthEnd)
      
      // P/L = endValue - startValue - contributions + withdrawals
      const pnl = endValue - prevEndValue - contributions + withdrawals
      
      results.push({
        monthKey: toMonthKey(monthStart),
        label: toMonthLabel(monthStart),
        startValue: prevEndValue,
        endValue,
        contributions,
        withdrawals,
        pnl,
        byClass
      })
      
      // Move to next month - store per-account end values for next month's start
      prevEndValue = endValue
      for (const [accId, val] of endValueByAccount) {
        prevEndValueByAccount.set(accId, val)
      }
      monthStart = addMonthsUTC(monthStart, 1)
    }

    return results
  }

  /**
   * Compute daily returns for variance calculation
   */
  const computeDailyReturns = async (
    accounts: Account[],
    accountTypes: AccountType[]
  ): Promise<number[]> => {
    const primaryCurr = primary.value
    const invAccounts = filterInvestmentAccounts(accounts, accountTypes)
    
    if (invAccounts.length === 0) {
      return []
    }

    // Get last 365 days of daily prices
    const now = new Date()
    const yearAgo = new Date(now.getTime() - 365 * TIME.DAY)
    const fromIso = normalizeToDayUTC(yearAgo).toISOString()
    const toIso = normalizeToDayUTC(now).toISOString()
    // Build asset weights based on current AUM
    const totalAum = Math.max(1, aum.value)
    interface AssetWeight { 
      assetType: 'stock' | 'crypto' | 'commodity' | 'forex'
      symbol: string
      weight: number 
    }
    const weights: AssetWeight[] = []

    for (const acc of invAccounts) {
      const at = accountTypes.find(t => t.id === acc.account_type_id)
      const category = at?.category || acc.account_type?.category
      if (!category) continue

      const w = Number(acc.current_balance_fiat || 0) / totalAum
      if (w <= 0) continue

      if (category === 'stocks' && acc.asset_symbol) {
        weights.push({ assetType: 'stock', symbol: acc.asset_symbol, weight: w })
      } else if (category === 'crypto' && acc.asset_symbol) {
        weights.push({ assetType: 'crypto', symbol: acc.asset_symbol, weight: w })
      } else if (category === 'commodities' && acc.currency_code) {
        weights.push({ assetType: 'commodity', symbol: acc.currency_code, weight: w })
      } else if (category === 'forex' && acc.currency_code && primaryCurr === 'USD') {
        weights.push({ assetType: 'forex', symbol: `${acc.currency_code.toUpperCase()}USD`, weight: w })
      }
    }

    if (weights.length === 0) {
      return []
    }

    // Batch fetch daily prices
    const assetsByType = new Map<'stock' | 'crypto' | 'commodity' | 'forex', string[]>()
    for (const a of weights) {
      const arr = assetsByType.get(a.assetType) || []
      arr.push(a.symbol)
      assetsByType.set(a.assetType, arr)
    }

    const returnsByDate = new Map<string, number>()
    
    for (const [atype, symbols] of assetsByType) {
      const grouped = await priceRepository.loadDailyBatch(atype, symbols, fromIso, toIso)
      
      for (const asset of weights.filter(a => a.assetType === atype)) {
        const rows = grouped.get(asset.symbol) || []
        if (rows.length < 2) {
          continue
        }
        
        // Compute daily returns for this asset
        for (let i = 1; i < rows.length; i++) {
          const prev = Number(rows[i - 1].avg)
          const curr = Number(rows[i].avg)
          if (prev > 0 && curr > 0) {
            const r = curr / prev - 1
            const bucket = rows[i].bucket
            const existing = returnsByDate.get(bucket) || 0
            returnsByDate.set(bucket, existing + r * asset.weight)
          }
        }
      }
    }

    // Filter out NaN/Infinity values and ensure we have enough data points
    const returns = Array.from(returnsByDate.values()).filter(r => isFinite(r))
    
    return returns.length >= 2 ? returns : []
  }

  /**
   * Main computation function - builds all metrics in a single pass
   * Uses inflight tracking to prevent duplicate concurrent computations
   */
  const compute = async () => {
    // If already computing, await that promise instead of starting a new one
    if (inflightComputePromise) {
      return inflightComputePromise
    }
    
    // Check if data is already fresh (skip unnecessary recomputation)
    if (metricsState.value.monthlyPerformance.length > 0 && !loading.value) {
      return
    }
    
    loading.value = true
    error.value = null
    
    // Create and track the promise
    inflightComputePromise = (async () => {
      try {
        await _computeInternal()
      } finally {
        inflightComputePromise = null
      }
    })()
    
    return inflightComputePromise
  }
  
  /**
   * Internal compute implementation (separated for inflight tracking)
   */
  const _computeInternal = async () => {

    try {
      // 1. Get investment account IDs for targeted transaction fetch
      const investmentAccountIds = investmentAccounts.value.map(a => a.id)

      // 2. Fetch ONLY transactions that touch investment accounts (scalable!)
      // With 10k total transactions but only 100 touching investments, we fetch just 100
      const allTransactions = investmentAccountIds.length > 0
        ? await transactionsStore.fetchTransactionsForAccounts(investmentAccountIds)
        : []

      // 3. Get first transaction date
      const firstTxDate = await metadataStore.getFirstTxDate()
      if (!firstTxDate || allTransactions.length === 0) {
        // No transactions yet - return empty state
        metricsState.value = {
          fundsInvested: 0,
          realizedProfits: 0,
          totalContributions: 0,
          totalWithdrawals: 0,
          baselineDate: null,
          baselineValue: 0,
          monthlyPerformance: [],
          costBasisByAccount: new Map(),
          monthStartValueByAccount: new Map(),
          cashflows: [],
          investmentTransactions: [],
          dailyReturns: [],
          annualizedReturn: 0,
          annualizedVariance: 0
        }
        return
      }

      // 4. Extract cashflows from transactions
      const cashflows = extractCashflowsFromTransactions(
        allTransactions,
        accounts.value,
        accountTypes.value
      )

      // 5. Get baseline from realtime store (for consistency with real-time graphs)
      const { date: baselineDate, value: baselineValue } = await getBaselineFromRealtimeStore(cashflows)

      // 6. Compute total contributions and withdrawals since baseline
      const sinceBaseline = baselineDate || firstTxDate
      const now = new Date()
      const { contributions: totalContributions, withdrawals: totalWithdrawals } =
        computeFlowsInRange(cashflows, sinceBaseline, now)

      // 7. Compute cost basis per account and realized profits
      const { costBasis: costBasisByAccount, realizedProfits: calculatedRealizedProfits } = await computeCostBasisFromTransactions(
        allTransactions,
        accounts.value,
        accountTypes.value
      )

      // 8. Compute month-start values per account
      const monthStartValueByAccount = await computeMonthStartValues(
        accounts.value,
        accountTypes.value,
        allTransactions
      )

      // 9. Compute monthly P/L
      const monthlyPerformance = await computeAllMonthlyPnL(
        cashflows,
        accounts.value,
        accountTypes.value,
        firstTxDate,
        allTransactions
      )

      // 10. Compute XIRR (annualized return)
      const annualizedReturn = computeXIRR(cashflows, aum.value, now)

      // 11. Compute daily returns and variance
      const dailyReturns = await computeDailyReturns(accounts.value, accountTypes.value)
      const dailyVariance = computeVariancePure(dailyReturns)
      const annualizedVariance = annualizeVariance(dailyVariance)

      // 12. Sum cost basis for funds invested
      const fundsInvestedFinal = Array.from(costBasisByAccount.values()).reduce((sum, v) => sum + v, 0)

      // 13. Store results
      metricsState.value = {
        fundsInvested: fundsInvestedFinal,
        realizedProfits: calculatedRealizedProfits,
        totalContributions,
        totalWithdrawals,
        baselineDate,
        baselineValue,
        monthlyPerformance,
        costBasisByAccount,
        monthStartValueByAccount,
        cashflows,
        investmentTransactions: allTransactions,
        dailyReturns,
        annualizedReturn,
        annualizedVariance
      }
      
    } catch (e) {
      error.value = e instanceof Error ? e.message : 'Failed to compute portfolio metrics'
      console.error('[usePortfolioMetrics] Computation failed:', e)
    } finally {
      loading.value = false
    }
  }

  /**
   * Quick refresh for current month only (lightweight update)
   */
  const refreshCurrentMonthQuick = async () => {
    // Just recompute month-start values and update current month P/L
    const allTransactions = transactionsStore.transactions || []
    const monthStartValueByAccount = await computeMonthStartValues(
      accounts.value,
      accountTypes.value,
      allTransactions
    )
    metricsState.value.monthStartValueByAccount = monthStartValueByAccount
  }

  /**
   * Full refresh - clears cache and recomputes everything
   */
  const refresh = async () => {
    await forceRefresh()
  }

  /**
   * Build performance series for chart display
   */
  const performanceSeriesBuilder = (range: PortfolioRange) => {
    return buildPerformanceSeries(monthlyPerformance.value, range)
  }

  /**
   * Reset state (for logout)
   */
  const reset = () => {
    metricsState.value = {
      fundsInvested: 0,
      realizedProfits: 0,
      totalContributions: 0,
      totalWithdrawals: 0,
      baselineDate: null,
      baselineValue: 0,
      monthlyPerformance: [],
      costBasisByAccount: new Map(),
      monthStartValueByAccount: new Map(),
      cashflows: [],
      investmentTransactions: [],
      dailyReturns: [],
      annualizedReturn: 0,
      annualizedVariance: 0
    }
    loading.value = false
    error.value = null
  }

  /**
   * Clear cache - marks state as stale so next compute() will run fresh
   * Note: Does NOT clear visible data - keeps old data visible until new data is ready
   */
  const clearCache = () => {
    // Only clear the inflight promise - keep data visible for smooth UX
    inflightComputePromise = null
  }
  
  /**
   * Force refresh - bypasses freshness check and recomputes
   * Keeps old data visible until new data is ready (no flash)
   */
  const forceRefresh = async () => {
    inflightComputePromise = null
    // Directly call internal compute, bypassing the freshness check
    loading.value = true
    error.value = null
    
    inflightComputePromise = (async () => {
      try {
        await _computeInternal()
      } finally {
        inflightComputePromise = null
      }
    })()
    
    return inflightComputePromise
  }

  /**
   * Dispose (no-op since no watchers - included for API compat)
   */
  const dispose = () => {
    // No timers or watchers to clean up
  }

  /**
   * Check if data is fresh (always fresh after compute)
   */
  const isFresh = () => {
    return monthlyPerformance.value.length > 0 && !loading.value
  }

  /**
   * Compute variance manually (for API compat)
   */
  const computeVarianceManual = async (_range: PortfolioRange) => {
    const returns = await computeDailyReturns(accounts.value, accountTypes.value)
    const dailyVar = computeVariancePure(returns)
    metricsState.value.annualizedVariance = annualizeVariance(dailyVar)
  }

  /**
   * Compute flows (for API compat)
   */
  const computeFlows = async () => {
    // Cashflows are already computed in main compute()
    return metricsState.value.cashflows
  }

  // ============================================================================
  // PUBLIC API
  // ============================================================================

  return {
    // State
    loading,
    error,
    selectedRange,
    
    // Core metrics
    aum,
    breakdown,
    variance,
    pnlVariance,
    riskMetrics,
    projected1Y,
    
    // Performance data
    monthlyPerformance,
    sidebarGroups,
    monthlyPnlByClass,
    
    // Actions
    compute,
    refresh,
    forceRefresh,
    refreshCurrentMonthQuick,
    reset,
    clearCache,
    dispose,
    
    // Helpers
    isFresh,
    computeVariance: computeVarianceManual,
    computeFlows,
    buildPerformanceSeries: performanceSeriesBuilder,
    formatCurrency: (amount: number) => formatCurrency(amount)
  }
}

// ============================================================================
// STANDALONE EXPORTS (for external callers)
// Uses module-level shared state
// ============================================================================

/**
 * Clear portfolio cache - marks state as stale so next compute() runs fresh
 * Note: Does NOT clear visible data - keeps old data visible for smooth UX
 */
export const clearPortfolioCache = (_options?: { clearTransactions?: boolean }) => {
  inflightComputePromise = null
}

/**
 * Reset portfolio state (for logout)
 */
export const resetPortfolio = () => {
  sharedMetricsState.value = {
    fundsInvested: 0,
    realizedProfits: 0,
    totalContributions: 0,
    totalWithdrawals: 0,
    baselineDate: null,
    baselineValue: 0,
    monthlyPerformance: [],
    costBasisByAccount: new Map(),
    monthStartValueByAccount: new Map(),
    cashflows: [],
    investmentTransactions: [],
    dailyReturns: [],
    annualizedReturn: 0,
    annualizedVariance: 0
  }
  sharedLoading.value = false
  sharedError.value = null
  inflightComputePromise = null
}

/**
 * Invalidate portfolio snapshots (for transaction updates)
 */
export const invalidatePortfolioSnapshots = async (): Promise<void> => {
  // In this implementation, we don't use database snapshots
  // The caller should call compute() to refresh metrics
}

/**
 * CRITICAL: Clear module-level state before page unload
 * This prevents memory leaks when the page is reloaded.
 */
if (typeof window !== 'undefined') {
  const clearOnUnload = () => {
    resetPortfolio()
  }
  window.addEventListener('beforeunload', clearOnUnload)
  window.addEventListener('pagehide', clearOnUnload)
}

