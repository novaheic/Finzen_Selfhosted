/**
 * Application-wide constants
 * Centralizes magic numbers and repeated values for maintainability
 */

// ============================================================================
// TIME CONSTANTS (milliseconds)
// ============================================================================

export const TIME = {
  /** 1 second in milliseconds */
  SECOND: 1000,

  /** 1 minute in milliseconds (60,000ms) */
  MINUTE: 60 * 1000,

  /** 4 minutes in milliseconds (240,000ms) */
  FOUR_MINUTES: 4 * 60 * 1000,

  /** 5 minutes in milliseconds (300,000ms) */
  FIVE_MINUTES: 5 * 60 * 1000,

  /** 6 minutes in milliseconds (360,000ms) */
  SIX_MINUTES: 6 * 60 * 1000,

  /** 10 minutes in milliseconds (600,000ms) */
  TEN_MINUTES: 10 * 60 * 1000,

  /** 30 minutes in milliseconds (1,800,000ms) */
  THIRTY_MINUTES: 30 * 60 * 1000,

  /** 1 hour in milliseconds (3,600,000ms) */
  HOUR: 60 * 60 * 1000,

  /** 2 hours in milliseconds (7,200,000ms) */
  TWO_HOURS: 2 * 60 * 60 * 1000,

  /** 4 hours in milliseconds (14,400,000ms) */
  FOUR_HOURS: 4 * 60 * 60 * 1000,

  /** 12 hours in milliseconds (43,200,000ms) */
  TWELVE_HOURS: 12 * 60 * 60 * 1000,

  /** 24 hours (1 day) in milliseconds (86,400,000ms) */
  DAY: 24 * 60 * 60 * 1000,

  /** 48 hours (2 days) in milliseconds (172,800,000ms) */
  FORTY_EIGHT_HOURS: 48 * 60 * 60 * 1000,

  /** 7 days (1 week) in milliseconds */
  WEEK: 7 * 24 * 60 * 60 * 1000,

  /** 30 days in milliseconds */
  THIRTY_DAYS: 30 * 24 * 60 * 60 * 1000,

  /** 90 days in milliseconds */
  NINETY_DAYS: 90 * 24 * 60 * 60 * 1000,

  /** 180 days in milliseconds */
  ONE_HUNDRED_EIGHTY_DAYS: 180 * 24 * 60 * 60 * 1000,

  /** 365 days (1 year) in milliseconds */
  ONE_YEAR: 365 * 24 * 60 * 60 * 1000,
} as const

// ============================================================================
// UI TIMING CONSTANTS (milliseconds)
// ============================================================================

export const UI_DELAYS = {
  /** Short delay for UI transitions (50ms) */
  SHORT: 50,

  /** Medium delay for debouncing (100ms) */
  MEDIUM: 100,

  /** Long delay for slower transitions (120ms) */
  LONG: 120,

  /** Standard delay for user feedback (200ms) */
  STANDARD: 200,

  /** Delay before showing loading spinner (300ms) */
  LOADING_SPINNER: 300,
} as const

// ============================================================================
// REFRESH AND COOLDOWN CONSTANTS (milliseconds)
// ============================================================================

export const REFRESH = {
  /** General refresh cooldown period (15,000ms / 15 seconds) */
  COOLDOWN: 15 * 1000,

  /** Minimum chart refresh interval (10,000ms / 10 seconds) */
  MIN_CHART_INTERVAL: 10 * 1000,

  /** Refresh interval for 1-hour chart range (60,000ms / 1 minute) */
  INTERVAL_1H: 60 * 1000,

  /** Refresh interval for 1-day chart range (600,000ms / 10 minutes) */
  INTERVAL_1D: 10 * 60 * 1000,

  /** Refresh interval for 1-week/1-month chart ranges (3,600,000ms / 1 hour) */
  INTERVAL_1W_1M: 60 * 60 * 1000,

  /** Refresh interval for daily data updates (1,800,000ms / 30 minutes) */
  INTERVAL_DAILY: 30 * 60 * 1000,
} as const

// ============================================================================
// ASSET PRECISION CONSTANTS
// ============================================================================

export const ASSET_PRECISION = {
  /** High precision for stocks/crypto/commodities (8 decimal places) */
  HIGH_PRECISION: 0.00000001,

  /** Standard precision for forex and fiat currency (2 decimal places) */
  STANDARD_PRECISION: 0.01,

  /** Minimum quantity threshold for display */
  MIN_DISPLAY_QUANTITY: 0.00000001,
} as const

// ============================================================================
// COMMODITY CONVERSION CONSTANTS
// ============================================================================

export const COMMODITY_UNITS = {
  /** Grams per troy ounce (for precious metals like gold, silver, etc.) */
  GRAMS_PER_TROY_OUNCE: 31.1035,
} as const

// ============================================================================
// CACHE TIMING CONSTANTS (milliseconds)
// ============================================================================

export const CACHE_TTL = {
  /** Cache time-to-live for real-time price data (2 minutes) */
  PRICE_DATA: 2 * 60 * 1000,

  /** Cache time-to-live for monthly net worth data (5 minutes) */
  MONTHLY_DATA: 5 * 60 * 1000,

  /** Cache time-to-live for account balances (5 minutes) */
  ACCOUNT_BALANCES: 5 * 60 * 1000,

  /** Cache time-to-live for static/reference data (1 hour) */
  STATIC_DATA: 60 * 60 * 1000,

  /** Cache time-to-live for daily data (24 hours) */
  DAILY_DATA: 24 * 60 * 60 * 1000,
} as const

// ============================================================================
// DEFAULT DECIMAL PLACES FOR DISPLAY
// ============================================================================

export const DECIMAL_PLACES = {
  /** Default decimal places for currency display */
  CURRENCY: 2,

  /** Decimal places for high-precision assets (crypto, stocks) */
  HIGH_PRECISION: 8,

  /** Decimal places for percentages */
  PERCENTAGE: 2,

  /** Decimal places for commodity weights */
  COMMODITIES: 2,
} as const
