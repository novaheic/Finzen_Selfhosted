/**
 * Test helper utilities
 * Common functions used across multiple test files
 */

/**
 * Creates a Date object from an ISO string for easier test readability
 */
export function createDate(isoString: string): Date {
  return new Date(isoString)
}

/**
 * Formats a Date to ISO string (useful for comparing dates in tests)
 */
export function toISO(date: Date): string {
  return date.toISOString()
}

/**
 * Creates a mock transaction row (used in cashflow and spending tests)
 */
export function createMockTransaction(overrides: Partial<{
  id: string
  date: string
  transaction_type: 'inflow' | 'outflow' | 'transfer' | 'investment'
  amount: number
  fiat_amount: number
  budget_category_id: string
  from_account_id: string
  to_account_id: string
  from_account: { account_type_id: string }
  to_account: { account_type_id: string }
  payee: string
}> = {}) {
  return {
    id: 'test-tx-1',
    date: '2025-01-01',
    transaction_type: 'outflow' as const,
    amount: 100,
    fiat_amount: 100,
    budget_category_id: 'cat-1',
    from_account_id: 'acc-1',
    to_account_id: null,
    from_account: { account_type_id: 'type-1' },
    to_account: null,
    payee: 'Test Payee',
    ...overrides,
  }
}

/**
 * Creates a mock price history row (used in pricing tests)
 */
export function createMockPriceRow(bucket: string, avg: number, currency = 'USD') {
  return { bucket, avg, currency }
}

/**
 * Creates a mock spent_by_month row (used in spending tests)
 */
export function createMockSpentByMonth(month: string, category_id: string, spent_amount: number) {
  return { month, category_id, spent_amount }
}

/**
 * Creates a mock budget category (used in spending tests)
 */
export function createMockCategory(overrides: Partial<{
  id: string
  name: string
  parent_id: string | null
}> = {}) {
  return {
    id: 'cat-1',
    name: 'Test Category',
    parent_id: null,
    ...overrides,
  }
}

/**
 * Creates a mock account (used in cashflow tests)
 */
export function createMockAccount(overrides: Partial<{
  id: string
  name: string
  account_type_id: string
  balance: number
}> = {}) {
  return {
    id: 'acc-1',
    name: 'Test Account',
    account_type_id: 'type-1',
    balance: 0,
    ...overrides,
  }
}

/**
 * Creates a mock account type (used in cashflow tests)
 */
export function createMockAccountType(overrides: Partial<{
  id: string
  name: string
  category: 'on_budget' | 'tracking' | 'off_budget'
}> = {}) {
  return {
    id: 'type-1',
    name: 'Checking',
    category: 'on_budget' as const,
    ...overrides,
  }
}

/**
 * Waits for a condition to be true (useful for async tests)
 */
export async function waitFor(
  condition: () => boolean,
  timeoutMs = 1000,
  intervalMs = 50
): Promise<void> {
  const start = Date.now()
  while (Date.now() - start < timeoutMs) {
    if (condition()) return
    await new Promise((resolve) => setTimeout(resolve, intervalMs))
  }
  throw new Error(`Condition not met within ${timeoutMs}ms`)
}

/**
 * Delays execution for testing (use sparingly)
 */
export function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}
