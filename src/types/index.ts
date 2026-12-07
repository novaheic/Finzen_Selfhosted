// Core Data Models for Finzen

export interface User {
  id: string
  email: string
  created_at: string
  updated_at: string
  primary_currency: string
  timezone: string
  settings: UserSettings
  role?: 'user' | 'admin'
  last_active_at?: string
  setup_completed?: boolean
  marketing_opt_in?: boolean
  marketing_opt_in_at?: string
  marketing_opt_out_at?: string
}

export interface UserSettings {
  theme?: 'light' | 'dark' | 'system'
  date_format?: string
  number_format?: string
  first_day_of_week?: number
  notifications?: NotificationSettings
}

export interface NotificationSettings {
  budget_alerts?: boolean
  transaction_reminders?: boolean
  monthly_reports?: boolean
}

// Account Types and Categories
export type AccountCategory = 
  | 'on_budget'
  | 'off_budget_main_currency'
  | 'stocks'
  | 'crypto'
  | 'commodities'
  | 'real_estate'
  | 'forex'
  | 'other'

export interface AccountType {
  id: string
  name: string
  category: AccountCategory
  affects_budget: boolean
  supports_multi_currency: boolean
}

export interface Account {
  id: string
  user_id: string
  name: string
  name_encrypted?: string // Server-side encrypted column
  name_hash?: string // Server-side hash for unique constraints
  account_type_id: string // One of: on_budget, off_budget, stocks, crypto, commodities, real_estate, forex, other
  currency_code: string // Set according to account type logic
  asset_symbol?: string // For stocks/crypto/commodities/other
  asset_name?: string // Full name of asset (e.g., "Apple Inc." for stocks)
  current_balance: number
  current_balance_encrypted?: string // Server-side encrypted column
  current_balance_fiat: number
  current_balance_fiat_encrypted?: string // Server-side encrypted column
  is_active: boolean
  created_at: string
  updated_at: string
  // Joined data
  account_type?: AccountType
}

export interface CreateAccountInput {
  name: string // User-defined account name
  account_type_id: string // Required
  currency_code: string // Set according to account type logic
  asset_symbol?: string // For stocks/crypto/commodities/other
  asset_name?: string // Full name of asset (e.g., "Apple Inc." for stocks)
  initial_balance?: number // Default 0.00
}

// Transactions
export type TransactionType = 'inflow' | 'outflow' | 'transfer' | 'investment'

export interface TransactionTag {
  id: string
  user_id: string
  tag_name: string
  tag_name_encrypted?: string // Server-side encrypted column
  tag_name_hash?: string
  transaction_type: 'inflow' | 'outflow'
  usage_count: number
  last_used: string
  created_at: string
  updated_at?: string // Optional since it's not always selected
}

export interface Transaction {
  id: string
  user_id: string
  transaction_type: TransactionType
  
  // Account information  
  from_account_id?: string
  to_account_id?: string
  
  // Transaction details
  amount: number
  currency_code: string
  fiat_amount?: number // Amount in user's primary currency
  
  // Investment specific fields
  asset_quantity?: number // For investment transactions
  asset_price?: number    // Price per unit at time of transaction
  asset_symbol?: string   // Stock ticker, crypto symbol, etc.
  
  // Metadata
  date: string // ISO date string
  payee?: string
  payee_hash?: string
  memo?: string
  budget_category_id?: string
  is_starred: boolean
  is_cleared: boolean
  
  created_at: string
  updated_at: string
  
  // Joined data
  from_account?: Pick<Account, 'name' | 'account_type_id'>
  to_account?: Pick<Account, 'name' | 'account_type_id'>
  budget_category?: Pick<BudgetCategory, 'id' | 'name'>
}

export interface CreateTransactionInput {
  transaction_type: TransactionType
  from_account_id?: string
  to_account_id?: string
  amount: number
  currency_code: string
  fiat_amount?: number
  asset_quantity?: number
  asset_price?: number
  asset_symbol?: string
  date: string
  payee?: string
  payee_hash?: string
  memo?: string
  budget_category_id?: string
  is_starred?: boolean
  is_cleared?: boolean
}

export interface TransactionFilters {
  accountId?: string
  // Allow filtering by multiple accounts (e.g., all accounts of a type or with a symbol)
  accountIds?: string[]
  categoryId?: string
  // Allow filtering by multiple categories in the UI
  categoryIds?: string[]
  payee?: string
  dateFrom?: string
  dateTo?: string
  transactionType?: TransactionType
  transactionTypes?: TransactionType[]
  isStarred?: boolean
  isCleared?: boolean
  minAmount?: number
  maxAmount?: number
}

// Budget
export interface BudgetCategory {
  id: string
  user_id: string
  name: string
  name_encrypted?: string // Server-side encrypted column
  name_hash?: string // Server-side hash for unique constraints
  parent_id?: string
  sort_order: number
  is_active: boolean
  archived_at?: string | null
  created_at: string
  
  // Joined data
  parent?: BudgetCategory
  children?: BudgetCategory[]
  current_month_entry?: BudgetEntry
}

export interface CreateBudgetCategoryInput {
  name: string
  parent_id?: string
  sort_order?: number
}

export interface BudgetEntry {
  id: string
  user_id: string
  category_id: string
  month: string // ISO date string (first day of month)
  budgeted_amount: number
  budgeted_amount_encrypted?: string // Server-side encrypted column
  balance_encrypted?: string // Server-side encrypted balance (budgeted + prior_carry - spent)
  prefill_source_month?: string | null // Source month if auto-prefilled, null if manually set
  created_at: string
  updated_at: string

  // Computed/decrypted fields
  spent_amount?: number
  balance?: number
  prior_month_spent?: number

  // Joined data
  category?: BudgetCategory
}

export interface BudgetLedgerRow {
  user_id: string
  category_id: string
  month: string
  budgeted: number
  spent: number
  prior_carry: number
  balance: number
}

export interface CreateBudgetEntryInput {
  category_id: string
  month: string
  budgeted_amount: number
}

export interface BudgetSummary {
  month: string
  total_budgeted: number
  total_spent: number
  total_balance: number
  net_income: number
  amount_left_to_budget: number
  amount_left_to_spend: number
}

// Currency
export interface Currency {
  code: string // ISO 4217 codes
  name: string
  symbol: string
  decimal_places: number
}

// Crypto Types (CoinGecko)
export interface CryptoCurrency {
  id: string // CoinGecko ID (bitcoin, ethereum)
  symbol: string // BTC, ETH
  name: string // Bitcoin, Ethereum
  image: string // Logo URL
  current_price: number
  market_cap_rank: number
}

export interface CoinGeckoCryptoResult {
  id: string
  symbol: string
  name: string
  thumb: string
}

// Commodity Types (Gold-API.com)
export interface PreciousMetal {
  id: string      // "gold", "silver", "palladium", "copper"
  symbol: string  // "XAU", "XAG", "XPD", "XCU"
  name: string    // "Gold", "Silver", "Palladium", "Copper"
  price_per_oz: number    // Price per troy ounce in USD
  price_per_gram: number  // Calculated from troy ounce
}

export interface MetalPrice {
  price: number
  currency: string
  unit: string
}

// Dashboard & Statistics
export interface NetWorthDataPoint {
  date: string
  amount: number
  accounts: {
    account_id: string
    account_name: string
    balance: number
    balance_fiat: number
  }[]
}

export interface PortfolioAllocation {
  account_category: AccountCategory
  total_value: number
  percentage: number
  accounts: {
    account_id: string
    account_name: string
    value: number
    percentage: number
  }[]
}

export interface SpendingByCategory {
  category_id: string
  category_name: string
  amount: number
  percentage: number
  transaction_count: number
}

export interface MonthlyReport {
  month: string
  net_income: number
  total_expenses: number
  total_budgeted: number
  savings_rate: number
  spending_by_category: SpendingByCategory[]
  budget_performance: {
    over_budget_categories: number
    under_budget_categories: number
    on_track_categories: number
  }
}

// API Response Types
export interface ApiResponse<T> {
  data?: T
  error?: string
  success: boolean
}

export interface PaginatedResponse<T> {
  data: T[]
  count: number
  page: number
  per_page: number
  total_pages: number
}

// Form Types
export interface FormState {
  loading: boolean
  error: string | null
  success: boolean
}

export interface ValidationError {
  field: string
  message: string
}

// UI State
export interface TableColumn {
  key: string
  label: string
  sortable?: boolean
  width?: string
  align?: 'left' | 'center' | 'right'
}

export interface SortConfig {
  key: string
  direction: 'asc' | 'desc'
}

export interface FilterConfig {
  [key: string]: any
}

// Chart Types (for future implementation)
export interface ChartDataPoint {
  x: string | number
  y: number
  label?: string
}

export interface ChartConfig {
  type: 'line' | 'bar' | 'pie' | 'doughnut'
  data: ChartDataPoint[]
  options?: any
}

// Utility Types
export type DeepPartial<T> = {
  [P in keyof T]?: T[P] extends object ? DeepPartial<T[P]> : T[P]
}

export type RequiredFields<T, K extends keyof T> = T & Required<Pick<T, K>>

export type OptionalFields<T, K extends keyof T> = Omit<T, K> & Partial<Pick<T, K>>

// Constants
export const ACCOUNT_CATEGORIES: { [key in AccountCategory]: string } = {
  on_budget: 'On-Budget',
  off_budget_main_currency: 'Off-Budget (Main Currency)',
  stocks: 'Stocks & ETFs',
  crypto: 'Cryptocurrency',
  commodities: 'Commodities',
  real_estate: 'Real Estate',
  forex: 'Foreign Exchange',
  other: 'Other Assets'
}

export const TRANSACTION_TYPES: { [key in TransactionType]: string } = {
  inflow: 'Inflow',
  outflow: 'Outflow',
  transfer: 'Transfer',
  investment: 'Investment'
}

export const DEFAULT_CURRENCIES = [
  'USD', 'EUR', 'GBP', 'JPY', 'CAD', 'AUD', 'CHF'
] as const

export type DefaultCurrencyCode = typeof DEFAULT_CURRENCIES[number]

// Stock & Investment Types
export interface StockHolding {
  symbol: string
  name: string
  quantity: number
  average_cost: number
  current_price: number
  currency: string
  last_updated: string
}

export interface StockSearchResult {
  symbol: string
  name: string
  exchange: string
  quoteType: string
  currency?: string
  regularMarketPrice?: number
}

export interface CryptoSearchResult {
  symbol: string
  name: string
  baseSymbol: string // BTC, ETH, etc.
  currency: string
  regularMarketPrice?: number
}

export interface ForexSearchResult {
  symbol: string
  name: string
  baseCurrency: string
  quoteCurrency: string
  regularMarketPrice?: number
}

export interface StockAccountDetails {
  symbol: string
  company_name: string
  quantity: number
  currency: string
  last_price?: number
  last_updated?: string
}

// Portfolio Snapshots (for caching portfolio computations)
export interface MonthlyPerformanceByClass {
  monthKey: string
  label: string
  stocks?: number
  crypto?: number
  commodities?: number
  forex?: number
  real_estate?: number
}

export interface PortfolioSnapshot {
  id: string
  user_id: string
  snapshot_date: string

  // Cumulative totals
  funds_invested: number
  realized_profits: number

  // Per-account breakdowns (JSON maps: { "account_id": amount })
  contributions_by_account: Record<string, number>
  realized_by_account: Record<string, number>

  // Monthly performance history: [{ monthKey: "2025-01", label: "Jan 2025", pnl: number }]
  monthly_performance: Array<{
    monthKey: string
    label: string
    pnl: number
  }>

  // Monthly P/L breakdown by asset class
  monthly_performance_by_class?: MonthlyPerformanceByClass[]

  // For variance calculation - earliest date we have data for
  earliest_tracking_date?: string

  // Tracking metadata
  last_transaction_date?: string
  last_transaction_id?: string
  transaction_count: number

  // Timestamps
  created_at: string
  updated_at: string
}

export interface CreatePortfolioSnapshotInput {
  funds_invested: number
  realized_profits: number
  contributions_by_account: Record<string, number>
  realized_by_account: Record<string, number>
  monthly_performance: Array<{
    monthKey: string
    label: string
    pnl: number
  }>
  monthly_performance_by_class?: MonthlyPerformanceByClass[]
  earliest_tracking_date?: string
  last_transaction_date?: string
  last_transaction_id?: string
  transaction_count: number
} 