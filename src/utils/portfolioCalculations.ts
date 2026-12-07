/**
 * Portfolio Calculations - Pure Functions
 * 
 * This module contains pure calculation functions for portfolio metrics.
 * All functions take data in and return results out - no side effects.
 * 
 * Design Principles:
 * - Pure functions only (no state, no network calls)
 * - Fully typed with TypeScript
 * - Testable in isolation
 * - Single responsibility per function
 */

import type { Transaction, Account, AccountType, AccountCategory } from '@/types'

// ============================================================================
// TYPES
// ============================================================================

/** Categories that count as investment accounts */
export const INVESTMENT_CATEGORIES: AccountCategory[] = [
  'stocks', 'crypto', 'commodities', 'forex', 'real_estate'
]

/** Categories that count as cash accounts (source of contributions) */
export const CASH_CATEGORIES: AccountCategory[] = [
  'on_budget', 'off_budget_main_currency'
]

/** A cashflow event for XIRR calculation */
export interface CashflowEvent {
  date: Date
  amount: number  // negative = contribution (money in), positive = distribution (money out)
  accountId: string
  assetClass: AccountCategory
}

/** Monthly performance metrics for a single month */
export interface MonthlyMetrics {
  monthKey: string      // ISO date string (YYYY-MM-01T00:00:00.000Z)
  label: string         // Human readable (e.g., "Dec 2025")
  startValue: number    // Portfolio value at start of month
  endValue: number      // Portfolio value at end of month
  contributions: number // External money added during month
  withdrawals: number   // External money removed during month
  pnl: number           // Profit/Loss = endValue - startValue - contributions + withdrawals
  byClass: Partial<Record<AccountCategory, number>>  // P/L broken down by asset class
}

/** Returns breakdown for the Returns module */
export interface ReturnsBreakdown {
  aum: number              // Current Assets Under Management
  fundsInvested: number    // Total capital invested (baseline + contributions)
  unrealizedProfits: number// AUM - fundsInvested (if positive)
  realizedProfits: number  // Withdrawn amount (approximation)
  totalReturns: number     // AUM - fundsInvested
}

/** Risk metrics computed from returns */
export interface RiskMetrics {
  annualizedReturn: number // Money-weighted (XIRR)
  annualizedVariance: number
  sharpe: number
}

/** Sidebar account display data */
export interface SidebarAccount {
  id: string
  name: string
  quantity: number
  unitLabel: string
  fiatValue: number
  profitFiat: number
  profitPct: number
  monthlyPnlFiat: number
  monthlyPnlPct: number
  costBasis: number
}

/** Sidebar group by asset class */
export interface SidebarGroup {
  category: AccountCategory
  label: string
  totalFiat: number
  accounts: SidebarAccount[]
}

// ============================================================================
// HELPER FUNCTIONS
// ============================================================================

/**
 * Get the category of an account by its ID
 */
export function getAccountCategory(
  accountId: string | null | undefined,
  accounts: Account[],
  accountTypes: AccountType[]
): AccountCategory | null {
  if (!accountId) return null
  const account = accounts.find(a => a.id === accountId)
  if (!account) return null
  const accountType = accountTypes.find(t => t.id === account.account_type_id)
  return accountType?.category || account.account_type?.category || null
}

/**
 * Check if a category is an investment category
 */
export function isInvestmentCategory(category: AccountCategory | null): boolean {
  return !!category && INVESTMENT_CATEGORIES.includes(category)
}

/**
 * Check if a category is a cash category
 */
export function isCashCategory(category: AccountCategory | null): boolean {
  return !!category && CASH_CATEGORIES.includes(category)
}

/**
 * Filter accounts to only investment accounts
 */
export function filterInvestmentAccounts(
  accounts: Account[],
  accountTypes: AccountType[]
): Account[] {
  return accounts.filter(account => {
    const accountType = accountTypes.find(t => t.id === account.account_type_id)
    const category = accountType?.category || account.account_type?.category
    return category && INVESTMENT_CATEGORIES.includes(category)
  })
}

/**
 * Get the start of a month in UTC
 */
export function getMonthStartUTC(date: Date): Date {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), 1))
}

/**
 * Get the end of a month in UTC (last millisecond)
 */
export function getMonthEndUTC(date: Date): Date {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0, 23, 59, 59, 999))
}

/**
 * Format a date as month key (YYYY-MM-01T00:00:00.000Z)
 */
export function toMonthKey(date: Date): string {
  return getMonthStartUTC(date).toISOString()
}

/**
 * Format a date as human-readable month label
 */
export function toMonthLabel(date: Date): string {
  return date.toLocaleString('en-US', { month: 'short', year: 'numeric', timeZone: 'UTC' })
}

/**
 * Add months to a date (UTC)
 */
export function addMonthsUTC(date: Date, months: number): Date {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + months, 1))
}

// ============================================================================
// CORE CALCULATION FUNCTIONS
// ============================================================================

/**
 * Extract cashflow events from transactions
 * 
 * Cashflows are used for XIRR calculation:
 * - Negative amount = contribution (money flowing INTO investments)
 * - Positive amount = distribution (money flowing OUT of investments)
 * 
 * @param transactions - All user transactions
 * @param accounts - All user accounts
 * @param accountTypes - Account type definitions
 * @returns Sorted array of cashflow events
 */
export function extractCashflowsFromTransactions(
  transactions: Transaction[],
  accounts: Account[],
  accountTypes: AccountType[]
): CashflowEvent[] {
  const flows: CashflowEvent[] = []

  for (const tx of transactions) {
    const fromCategory = getAccountCategory(tx.from_account_id, accounts, accountTypes)
    const toCategory = getAccountCategory(tx.to_account_id, accounts, accountTypes)
    
    const fromIsInvestment = isInvestmentCategory(fromCategory)
    const toIsInvestment = isInvestmentCategory(toCategory)
    const fromIsCash = isCashCategory(fromCategory)
    const toIsCash = isCashCategory(toCategory)
    
    // Get fiat amount: prefer fiat_amount, then amount, then compute from quantity * price
    let fiatAmount = Number(tx.fiat_amount || 0)
    if (!fiatAmount && tx.amount) {
      fiatAmount = Number(tx.amount)
    }
    if (!fiatAmount && tx.asset_quantity && tx.asset_price) {
      fiatAmount = Number(tx.asset_quantity) * Number(tx.asset_price)
    }
    const amount = Number(tx.amount || 0)
    const txDate = tx.date ? new Date(tx.date) : new Date(tx.created_at)

    // CONTRIBUTION: Money flowing INTO investment accounts
    // Case 1: Investment purchase (cash -> investment or direct investment)
    const isInvestmentBuy = toIsInvestment && (
      tx.transaction_type === 'investment' ||
      (tx.transaction_type === 'transfer' && fromIsCash)
    )
    
    // Case 2: Direct inflow to investment account
    const isInvestmentInflow = toIsInvestment && tx.transaction_type === 'inflow'
    
    // Case 3: One-sided inflow on investment (from_account is investment, to is null)
    const isOneSidedInflow = fromIsInvestment && !toIsInvestment && 
      tx.transaction_type === 'inflow' && fiatAmount > 0
    
    if (isInvestmentBuy || isInvestmentInflow) {
      const contributionAmount = fiatAmount > 0 ? fiatAmount : (fromIsCash ? amount : 0)
      if (contributionAmount > 0) {
        flows.push({
          date: txDate,
          amount: -contributionAmount, // Negative = contribution
          accountId: tx.to_account_id!,
          assetClass: toCategory!
        })
      }
    }
    
    if (isOneSidedInflow) {
      flows.push({
        date: txDate,
        amount: -fiatAmount, // Negative = contribution
        accountId: tx.from_account_id!,
        assetClass: fromCategory!
      })
    }

    // DISTRIBUTION: Money flowing OUT of investment accounts
    // Case: Investment -> Cash transfer or outflow
    const isDistribution = fromIsInvestment && (
      tx.transaction_type === 'outflow' ||
      (tx.transaction_type === 'transfer' && toIsCash)
    )
    
    if (isDistribution) {
      const distributionAmount = fiatAmount > 0 ? fiatAmount : (toIsCash ? amount : 0)
      if (distributionAmount > 0) {
        flows.push({
          date: txDate,
          amount: distributionAmount, // Positive = distribution
          accountId: tx.from_account_id!,
          assetClass: fromCategory!
        })
      }
    }
  }

  // Sort by date ascending
  const sorted = flows.sort((a, b) => a.date.getTime() - b.date.getTime())

  return sorted
}

/**
 * Compute contributions and withdrawals within a date range
 * 
 * @param cashflows - All cashflow events
 * @param startDate - Range start (inclusive)
 * @param endDate - Range end (exclusive)
 * @returns Total contributions and withdrawals
 */
export function computeFlowsInRange(
  cashflows: CashflowEvent[],
  startDate: Date,
  endDate: Date
): { contributions: number; withdrawals: number } {
  let contributions = 0
  let withdrawals = 0

  for (const cf of cashflows) {
    if (cf.date >= startDate && cf.date < endDate) {
      if (cf.amount < 0) {
        contributions += Math.abs(cf.amount)
      } else {
        withdrawals += cf.amount
      }
    }
  }

  return { contributions, withdrawals }
}

/**
 * Compute contributions and withdrawals by asset class within a date range
 */
export function computeFlowsByClassInRange(
  cashflows: CashflowEvent[],
  startDate: Date,
  endDate: Date
): { 
  contributionsByClass: Partial<Record<AccountCategory, number>>
  withdrawalsByClass: Partial<Record<AccountCategory, number>> 
} {
  const contributionsByClass: Partial<Record<AccountCategory, number>> = {}
  const withdrawalsByClass: Partial<Record<AccountCategory, number>> = {}

  for (const cf of cashflows) {
    if (cf.date >= startDate && cf.date < endDate) {
      if (cf.amount < 0) {
        contributionsByClass[cf.assetClass] = (contributionsByClass[cf.assetClass] || 0) + Math.abs(cf.amount)
      } else {
        withdrawalsByClass[cf.assetClass] = (withdrawalsByClass[cf.assetClass] || 0) + cf.amount
      }
    }
  }

  return { contributionsByClass, withdrawalsByClass }
}

/**
 * Compute monthly P/L for a single month
 * 
 * P/L = endValue - startValue - contributions + withdrawals
 * 
 * @param monthStart - First day of month (UTC)
 * @param startValue - Portfolio value at month start
 * @param endValue - Portfolio value at month end
 * @param cashflows - Cashflow events for the month
 * @returns Monthly metrics
 */
export function computeMonthlyPnL(
  monthStart: Date,
  startValue: number,
  endValue: number,
  cashflows: CashflowEvent[]
): MonthlyMetrics {
  const monthEnd = addMonthsUTC(monthStart, 1)
  
  const { contributions, withdrawals } = computeFlowsInRange(cashflows, monthStart, monthEnd)
  const { contributionsByClass, withdrawalsByClass } = computeFlowsByClassInRange(cashflows, monthStart, monthEnd)
  
  // P/L = market movement only (exclude external flows)
  const pnl = endValue - startValue - contributions + withdrawals
  
  // Compute P/L by class (simplified - proportional allocation based on flows)
  const byClass: Partial<Record<AccountCategory, number>> = {}
  const allClasses = new Set([
    ...Object.keys(contributionsByClass),
    ...Object.keys(withdrawalsByClass)
  ]) as Set<AccountCategory>
  
  for (const cls of allClasses) {
    const clsContrib = contributionsByClass[cls] || 0
    const clsWithdraw = withdrawalsByClass[cls] || 0
    // Proportional P/L based on contribution weight
    const weight = contributions > 0 ? clsContrib / contributions : 0
    byClass[cls] = pnl * weight - clsContrib + clsWithdraw
  }

  return {
    monthKey: toMonthKey(monthStart),
    label: toMonthLabel(monthStart),
    startValue,
    endValue,
    contributions,
    withdrawals,
    pnl,
    byClass
  }
}

/**
 * Compute XIRR (money-weighted annualized return)
 * 
 * XIRR solves for the rate r where NPV of all cashflows equals zero:
 * Σ (amount_i / (1 + r)^t_i) = 0
 * 
 * @param cashflows - Array of cashflow events
 * @param terminalValue - Current portfolio value (treated as final positive cashflow)
 * @param terminalDate - Date of terminal value (usually today)
 * @returns Annualized return rate (e.g., 0.15 for 15%)
 */
export function computeXIRR(
  cashflows: CashflowEvent[],
  terminalValue: number,
  terminalDate: Date
): number {
  if (cashflows.length === 0) {
    return 0
  }
  
  // Build combined flows with terminal value
  const flows = [...cashflows.map(cf => ({ date: cf.date, amount: cf.amount }))]
  flows.push({ date: terminalDate, amount: Math.max(0, terminalValue) })
  
  // Need at least one positive and one negative flow
  const hasPositive = flows.some(f => f.amount > 0)
  const hasNegative = flows.some(f => f.amount < 0)
  if (!hasPositive || !hasNegative) {
    return 0
  }

  // Find base date (earliest)
  const baseDate = flows.reduce(
    (min, f) => (f.date < min ? f.date : min),
    flows[0].date
  )
  
  // Calculate year fraction from base date
  const daysBetween = (d1: Date, d2: Date) => 
    (d2.getTime() - d1.getTime()) / (1000 * 60 * 60 * 24)
  const yearFrac = (d: Date) => Math.max(0, daysBetween(baseDate, d)) / 365

  // XNPV function
  const xnpv = (rate: number): number => {
    const r = 1 + rate
    if (r <= 0) return Number.POSITIVE_INFINITY
    return flows.reduce((sum, cf) => {
      const t = yearFrac(cf.date)
      return sum + cf.amount / Math.pow(r, t)
    }, 0)
  }

  // Bisection method to find root
  let low = -0.9999
  let high = 10
  let fLow = xnpv(low)
  let fHigh = xnpv(high)

  // Expand bracket if needed
  let expandIter = 0
  while (fLow * fHigh > 0 && expandIter++ < 60) {
    if (Math.abs(fLow) < Math.abs(fHigh)) {
      high *= 2
      fHigh = xnpv(high)
    } else {
      low = low * 2 - 1
      if (low <= -0.999999) low = -0.999999
      fLow = xnpv(low)
    }
  }

  // If bracket not found, use simple rate
  if (fLow * fHigh > 0) {
    const totalInvested = flows
      .filter(f => f.amount < 0)
      .reduce((s, f) => s + Math.abs(f.amount), 0)
    const horizonYears = Math.max(1 / 365, yearFrac(terminalDate))
    const simpleR = totalInvested > 0 
      ? Math.pow(terminalValue / totalInvested, 1 / horizonYears) - 1 
      : 0
    return isFinite(simpleR) ? simpleR : 0
  }

  // Bisection iterations
  let mid = 0
  for (let i = 0; i < 100; i++) {
    mid = (low + high) / 2
    const fMid = xnpv(mid)
    if (!isFinite(fMid) || Math.abs(fMid) < 1e-7) break
    if (fLow * fMid < 0) {
      high = mid
      fHigh = fMid
    } else {
      low = mid
      fLow = fMid
    }
  }

  return mid
}

/**
 * Compute sample variance of daily returns
 * 
 * @param dailyReturns - Array of daily return values
 * @returns Sample variance
 */
export function computeVariance(dailyReturns: number[]): number {
  // Filter out any NaN or Infinity values
  const validReturns = dailyReturns.filter(r => isFinite(r))
  if (validReturns.length < 2) return 0
  
  const n = validReturns.length
  const mean = validReturns.reduce((sum, r) => sum + r, 0) / n
  const sumSquares = validReturns.reduce((sum, r) => sum + Math.pow(r - mean, 2), 0)
  
  const variance = sumSquares / (n - 1) // Sample variance (Bessel's correction)
  return isFinite(variance) ? variance : 0
}

/**
 * Annualize daily variance
 * 
 * @param dailyVariance - Daily variance
 * @param tradingDays - Number of trading days per year (default: 365 for crypto/24-7)
 * @returns Annualized variance
 */
export function annualizeVariance(dailyVariance: number, tradingDays: number = 365): number {
  return dailyVariance * tradingDays
}

/**
 * Compute Sharpe ratio
 * 
 * Sharpe = (annualizedReturn - riskFreeRate) / sqrt(annualizedVariance)
 * 
 * @param annualizedReturn - Annualized return rate
 * @param annualizedVariance - Annualized variance
 * @param riskFreeRate - Risk-free rate (default: 1.5%)
 * @returns Sharpe ratio
 */
export function computeSharpe(
  annualizedReturn: number,
  annualizedVariance: number,
  riskFreeRate: number = 0.015
): number {
  if (annualizedVariance <= 1e-9) return 0
  return (annualizedReturn - riskFreeRate) / Math.sqrt(annualizedVariance)
}

/**
 * Compute returns breakdown
 * 
 * @param currentAUM - Current portfolio value
 * @param baselineValue - Value at baseline (first valid point)
 * @param totalContributions - Sum of all contributions since baseline
 * @param totalWithdrawals - Sum of all withdrawals since baseline
 * @returns Returns breakdown
 */
export function computeReturnsBreakdown(
  currentAUM: number,
  baselineValue: number,
  totalContributions: number,
  totalWithdrawals: number
): ReturnsBreakdown {
  const fundsInvested = baselineValue + totalContributions
  const totalReturns = currentAUM - fundsInvested
  const unrealizedProfits = Math.max(0, totalReturns + totalWithdrawals)
  const realizedProfits = totalWithdrawals

  return {
    aum: currentAUM,
    fundsInvested,
    unrealizedProfits,
    realizedProfits,
    totalReturns
  }
}

/**
 * Compute 1-year projections based on normal distribution
 * 
 * @param currentAUM - Current portfolio value
 * @param annualizedReturn - Expected annual return (mu)
 * @param annualizedVariance - Annual variance (sigma^2)
 * @returns Low (20th percentile), mid (50th), high (80th percentile) projections
 */
export function computeProjected1Y(
  currentAUM: number,
  annualizedReturn: number,
  annualizedVariance: number
): { low: number; mid: number; high: number } {
  const mu = Math.max(-0.99, annualizedReturn)
  const sigma = Math.sqrt(Math.max(annualizedVariance, 0))
  
  // z-score for 80th percentile (and -z for 20th)
  const z = 0.8416212335729143
  
  const rLow = Math.max(-0.99, mu - z * sigma)
  const rMid = mu
  const rHigh = mu + z * sigma

  return {
    low: currentAUM * rLow,
    mid: currentAUM * rMid,
    high: currentAUM * rHigh
  }
}

/**
 * Build sidebar groups from accounts
 * 
 * @param accounts - Investment accounts with current values
 * @param accountTypes - Account type definitions
 * @param getCostBasis - Function to get cost basis for an account
 * @param getMonthStartValue - Function to get month-start value for an account
 * @param getMonthFlows - Function to get contributions/withdrawals for an account this month
 * @returns Grouped sidebar data
 */
export function buildSidebarGroups(
  accounts: Account[],
  accountTypes: AccountType[],
  getCostBasis: (accountId: string) => number,
  getMonthStartValue: (accountId: string) => number,
  getMonthFlows?: (accountId: string) => { contributions: number; withdrawals: number }
): SidebarGroup[] {
  const groupsMap = new Map<AccountCategory, SidebarGroup>()
  
  const labelByCategory: Record<string, string> = {
    stocks: 'Stocks & ETFs',
    crypto: 'Crypto',
    commodities: 'Commodities',
    forex: 'Forex',
    real_estate: 'Real Estate'
  }

  for (const account of accounts) {
    const accountType = accountTypes.find(t => t.id === account.account_type_id)
    const category = accountType?.category || account.account_type?.category
    
    if (!category || !INVESTMENT_CATEGORIES.includes(category)) continue
    if (category === 'other') continue // Skip 'other' for sidebar
    
    const currentFiat = Number(account.current_balance_fiat || 0)
    const costBasis = getCostBasis(account.id)
    const monthStartValue = getMonthStartValue(account.id)
    
    // Get this month's flows for the account
    const flows = getMonthFlows ? getMonthFlows(account.id) : { contributions: 0, withdrawals: 0 }
    
    // Unrealized profit
    const profitFiat = currentFiat - costBasis
    const profitPct = costBasis > 1e-9 ? profitFiat / costBasis : 0
    
    // Monthly P/L = Current Value - Month Start Value - Contributions + Withdrawals
    // This correctly excludes new investments from "profit"
    const monthlyPnlFiat = currentFiat - monthStartValue - flows.contributions + flows.withdrawals
    
    // For percentage, use the "starting capital" which is monthStart + contributions
    const monthlyStartingCapital = monthStartValue + flows.contributions
    const monthlyPnlPct = monthlyStartingCapital > 1e-9 ? monthlyPnlFiat / monthlyStartingCapital : 0
    
    // Determine unit label
    let unitLabel = ''
    if (category === 'stocks') {
      unitLabel = String(account.asset_symbol || '').toUpperCase()
    } else if (category === 'crypto') {
      unitLabel = String(account.currency_code || '').toUpperCase()
    } else if (category === 'commodities') {
      unitLabel = 'g'
    } else if (category === 'forex') {
      unitLabel = String(account.currency_code || '').toUpperCase()
    }

    const sidebarAccount: SidebarAccount = {
      id: account.id,
      name: account.name,
      quantity: Number(account.current_balance || 0),
      unitLabel,
      fiatValue: currentFiat,
      profitFiat,
      profitPct,
      monthlyPnlFiat,
      monthlyPnlPct,
      costBasis
    }

    const existingGroup = groupsMap.get(category)
    if (existingGroup) {
      existingGroup.accounts.push(sidebarAccount)
      existingGroup.totalFiat += currentFiat
    } else {
      groupsMap.set(category, {
        category,
        label: labelByCategory[category] || category,
        totalFiat: currentFiat,
        accounts: [sidebarAccount]
      })
    }
  }

  // Sort groups by total value descending, accounts within groups by value descending
  const groups = Array.from(groupsMap.values())
  groups.forEach(g => g.accounts.sort((a, b) => b.fiatValue - a.fiatValue))
  groups.sort((a, b) => b.totalFiat - a.totalFiat)

  return groups
}

/**
 * Generate monthly performance series with empty months filled
 * 
 * @param monthlyMetrics - Array of monthly metrics (may have gaps)
 * @param range - Time range to display
 * @returns Complete series with labels, bars (monthly P/L), and cumulative
 */
export function buildPerformanceSeries(
  monthlyMetrics: MonthlyMetrics[],
  range: '1m' | '3m' | '1y' | 'max'
): { labels: string[]; bars: number[]; cumulative: number[] } {
  if (!monthlyMetrics || monthlyMetrics.length === 0) {
    return { labels: [], bars: [], cumulative: [] }
  }

  const byKey = new Map(monthlyMetrics.map(m => [m.monthKey, m]))
  const now = new Date()
  const currentMonthStart = getMonthStartUTC(now)

  // Build target month keys based on range
  let keys: string[] = []
  
  if (range === 'max') {
    const earliest = new Date(monthlyMetrics[0].monthKey)
    const monthDiff = 
      (currentMonthStart.getUTCFullYear() - earliest.getUTCFullYear()) * 12 +
      (currentMonthStart.getUTCMonth() - earliest.getUTCMonth())
    keys = Array.from({ length: Math.max(1, monthDiff + 1) }, (_, i) => 
      toMonthKey(addMonthsUTC(earliest, i))
    )
  } else if (range === '1y') {
    keys = Array.from({ length: 12 }, (_, i) => 
      toMonthKey(addMonthsUTC(currentMonthStart, -(11 - i)))
    )
  } else if (range === '3m') {
    keys = [
      toMonthKey(addMonthsUTC(currentMonthStart, -2)),
      toMonthKey(addMonthsUTC(currentMonthStart, -1)),
      toMonthKey(currentMonthStart)
    ]
  } else { // 1m
    keys = [toMonthKey(currentMonthStart)]
  }

  // Build padded slice with zeros where no data
  const slice = keys.map(k => {
    const rec = byKey.get(k)
    if (rec) return rec
    const d = new Date(k)
    return { 
      monthKey: k, 
      label: toMonthLabel(d), 
      pnl: 0,
      startValue: 0,
      endValue: 0,
      contributions: 0,
      withdrawals: 0,
      byClass: {}
    }
  })

  const labels = slice.map(m => m.label)
  const bars = slice.map(m => m.pnl)

  // Cumulative since inception
  let running = 0
  const mapSinceInception = new Map<string, number>()
  for (const m of monthlyMetrics) {
    running += m.pnl
    mapSinceInception.set(m.monthKey, running)
  }
  const cumulative = slice.map(m => mapSinceInception.get(m.monthKey) ?? 0)

  return { labels, bars, cumulative }
}

