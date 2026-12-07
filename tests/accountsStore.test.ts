/**
 * Tests for accounts store calculations and balance aggregations
 *
 * These tests ensure that:
 * 1. Total net worth is calculated correctly across all accounts
 * 2. On-budget total includes only on-budget accounts
 * 3. Off-budget total includes all other account categories
 * 4. Accounts are correctly grouped by category
 * 5. Negative balances (debts) are handled correctly
 */

import { describe, it, expect, beforeEach, vi } from 'vitest'
import { setActivePinia, createPinia } from 'pinia'
import type { Account, AccountType, AccountCategory } from '@/types'

// Mock metadata store
vi.mock('@/stores/metadata', () => ({
  useMetadataStore: () => ({
    getAccountTypes: vi.fn(async () => []),
    getCurrencies: vi.fn(async () => []),
    invalidateFirstAccountDate: vi.fn(),
  }),
}))

// Mock appCache
vi.mock('@/utils/appCache', () => ({
  appCacheGet: vi.fn(async () => null),
  appCacheSet: vi.fn(async () => {}),
}))

// Import after mocks
import { useAccountsStore } from '@/stores/accounts'

// Helper to create mock account
function createMockAccount(overrides: Partial<Account> = {}): Account {
  return {
    id: 'acc-1',
    user_id: 'user-1',
    name: 'Test Account',
    account_type_id: 'type-checking',
    currency_code: 'USD',
    current_balance: 0,
    current_balance_fiat: 0,
    is_active: true,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
    ...overrides,
  } as Account
}

// Helper to create mock account type
function createMockAccountType(overrides: Partial<AccountType> = {}): AccountType {
  return {
    id: 'type-checking',
    name: 'Checking',
    category: 'on_budget',
    ...overrides,
  } as AccountType
}

describe('Accounts Store - Balance Calculations', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
  })

  describe('totalNetWorth', () => {
    it('should calculate total net worth across all accounts', () => {
      const store = useAccountsStore()

      store.accounts = [
        createMockAccount({ id: '1', current_balance_fiat: 1000 }),
        createMockAccount({ id: '2', current_balance_fiat: 5000 }),
        createMockAccount({ id: '3', current_balance_fiat: 10000 }),
      ]

      expect(store.totalNetWorth).toBe(16000)
    })

    it('should include negative balances in net worth (debts)', () => {
      const store = useAccountsStore()

      store.accounts = [
        createMockAccount({ id: '1', current_balance_fiat: 5000 }), // Asset
        createMockAccount({ id: '2', current_balance_fiat: -2000 }), // Debt
      ]

      // Net worth = 5000 + (-2000) = 3000
      expect(store.totalNetWorth).toBe(3000)
    })

    it('should handle zero balances', () => {
      const store = useAccountsStore()

      store.accounts = [
        createMockAccount({ id: '1', current_balance_fiat: 0 }),
        createMockAccount({ id: '2', current_balance_fiat: 0 }),
      ]

      expect(store.totalNetWorth).toBe(0)
    })

    it('should handle null/undefined balances', () => {
      const store = useAccountsStore()

      store.accounts = [
        createMockAccount({ id: '1', current_balance_fiat: 1000 }),
        createMockAccount({ id: '2', current_balance_fiat: null as any }),
        createMockAccount({ id: '3', current_balance_fiat: undefined as any }),
      ]

      expect(store.totalNetWorth).toBe(1000)
    })

    it('should handle empty accounts array', () => {
      const store = useAccountsStore()

      store.accounts = []

      expect(store.totalNetWorth).toBe(0)
    })

    it('should handle large balances', () => {
      const store = useAccountsStore()

      store.accounts = [
        createMockAccount({ id: '1', current_balance_fiat: 1000000 }),
        createMockAccount({ id: '2', current_balance_fiat: 5000000 }),
      ]

      expect(store.totalNetWorth).toBe(6000000)
    })

    it('should handle decimal balances correctly', () => {
      const store = useAccountsStore()

      store.accounts = [
        createMockAccount({ id: '1', current_balance_fiat: 1234.56 }),
        createMockAccount({ id: '2', current_balance_fiat: 789.44 }),
      ]

      expect(store.totalNetWorth).toBe(2024)
    })

    it('should result in negative net worth if total debts exceed assets', () => {
      const store = useAccountsStore()

      store.accounts = [
        createMockAccount({ id: '1', current_balance_fiat: 1000 }), // Asset
        createMockAccount({ id: '2', current_balance_fiat: -5000 }), // Debt
      ]

      expect(store.totalNetWorth).toBe(-4000)
    })
  })

  describe('onBudgetTotal', () => {
    it('should sum only on-budget accounts', () => {
      const store = useAccountsStore()

      store.accountTypes = [
        createMockAccountType({ id: 'type-checking', category: 'on_budget' }),
        createMockAccountType({ id: 'type-stocks', category: 'stocks' }),
      ]

      store.accounts = [
        createMockAccount({ id: '1', account_type_id: 'type-checking', current_balance_fiat: 1000 }),
        createMockAccount({ id: '2', account_type_id: 'type-checking', current_balance_fiat: 2000 }),
        createMockAccount({ id: '3', account_type_id: 'type-stocks', current_balance_fiat: 10000 }), // Not on-budget
      ]

      expect(store.onBudgetTotal).toBe(3000) // Only checking accounts
    })

    it('should include negative on-budget balances (credit cards)', () => {
      const store = useAccountsStore()

      store.accountTypes = [
        createMockAccountType({ id: 'type-checking', category: 'on_budget' }),
      ]

      store.accounts = [
        createMockAccount({ id: '1', account_type_id: 'type-checking', current_balance_fiat: 1000 }),
        createMockAccount({ id: '2', account_type_id: 'type-checking', current_balance_fiat: -500 }), // Credit card
      ]

      expect(store.onBudgetTotal).toBe(500) // 1000 - 500
    })

    it('should return 0 when no on-budget accounts exist', () => {
      const store = useAccountsStore()

      store.accountTypes = [
        createMockAccountType({ id: 'type-stocks', category: 'stocks' }),
      ]

      store.accounts = [
        createMockAccount({ id: '1', account_type_id: 'type-stocks', current_balance_fiat: 10000 }),
      ]

      expect(store.onBudgetTotal).toBe(0)
    })

    it('should handle multiple on-budget account types', () => {
      const store = useAccountsStore()

      store.accountTypes = [
        createMockAccountType({ id: 'type-checking', category: 'on_budget' }),
        createMockAccountType({ id: 'type-savings', category: 'on_budget' }),
        createMockAccountType({ id: 'type-stocks', category: 'stocks' }),
      ]

      store.accounts = [
        createMockAccount({ id: '1', account_type_id: 'type-checking', current_balance_fiat: 1000 }),
        createMockAccount({ id: '2', account_type_id: 'type-savings', current_balance_fiat: 5000 }),
        createMockAccount({ id: '3', account_type_id: 'type-stocks', current_balance_fiat: 10000 }),
      ]

      expect(store.onBudgetTotal).toBe(6000) // checking + savings
    })
  })

  describe('offBudgetTotal', () => {
    it('should sum all non-on-budget accounts', () => {
      const store = useAccountsStore()

      store.accountTypes = [
        createMockAccountType({ id: 'type-checking', category: 'on_budget' }),
        createMockAccountType({ id: 'type-stocks', category: 'stocks' }),
        createMockAccountType({ id: 'type-crypto', category: 'crypto' }),
        createMockAccountType({ id: 'type-savings-offbudget', category: 'off_budget_main_currency' }),
      ]

      store.accounts = [
        createMockAccount({ id: '1', account_type_id: 'type-checking', current_balance_fiat: 1000 }), // On-budget
        createMockAccount({ id: '2', account_type_id: 'type-stocks', current_balance_fiat: 10000 }),
        createMockAccount({ id: '3', account_type_id: 'type-crypto', current_balance_fiat: 5000 }),
        createMockAccount({ id: '4', account_type_id: 'type-savings-offbudget', current_balance_fiat: 2000 }),
      ]

      expect(store.offBudgetTotal).toBe(17000) // stocks + crypto + off_budget_main
    })

    it('should include all off-budget categories', () => {
      const store = useAccountsStore()

      store.accountTypes = [
        createMockAccountType({ id: 'type-stocks', category: 'stocks' }),
        createMockAccountType({ id: 'type-crypto', category: 'crypto' }),
        createMockAccountType({ id: 'type-commodities', category: 'commodities' }),
        createMockAccountType({ id: 'type-real-estate', category: 'real_estate' }),
        createMockAccountType({ id: 'type-forex', category: 'forex' }),
        createMockAccountType({ id: 'type-other', category: 'other' }),
        createMockAccountType({ id: 'type-off-budget', category: 'off_budget_main_currency' }),
      ]

      store.accounts = [
        createMockAccount({ id: '1', account_type_id: 'type-stocks', current_balance_fiat: 1000 }),
        createMockAccount({ id: '2', account_type_id: 'type-crypto', current_balance_fiat: 2000 }),
        createMockAccount({ id: '3', account_type_id: 'type-commodities', current_balance_fiat: 3000 }),
        createMockAccount({ id: '4', account_type_id: 'type-real-estate', current_balance_fiat: 4000 }),
        createMockAccount({ id: '5', account_type_id: 'type-forex', current_balance_fiat: 5000 }),
        createMockAccount({ id: '6', account_type_id: 'type-other', current_balance_fiat: 6000 }),
        createMockAccount({ id: '7', account_type_id: 'type-off-budget', current_balance_fiat: 7000 }),
      ]

      expect(store.offBudgetTotal).toBe(28000)
    })

    it('should return 0 when only on-budget accounts exist', () => {
      const store = useAccountsStore()

      store.accountTypes = [
        createMockAccountType({ id: 'type-checking', category: 'on_budget' }),
      ]

      store.accounts = [
        createMockAccount({ id: '1', account_type_id: 'type-checking', current_balance_fiat: 1000 }),
      ]

      expect(store.offBudgetTotal).toBe(0)
    })

    it('should handle negative off-budget balances', () => {
      const store = useAccountsStore()

      store.accountTypes = [
        createMockAccountType({ id: 'type-stocks', category: 'stocks' }),
      ]

      store.accounts = [
        createMockAccount({ id: '1', account_type_id: 'type-stocks', current_balance_fiat: 10000 }),
        createMockAccount({ id: '2', account_type_id: 'type-stocks', current_balance_fiat: -1000 }), // Margin account
      ]

      expect(store.offBudgetTotal).toBe(9000)
    })
  })

  describe('accountsByCategory', () => {
    it('should group accounts by their category', () => {
      const store = useAccountsStore()

      store.accountTypes = [
        createMockAccountType({ id: 'type-checking', category: 'on_budget' }),
        createMockAccountType({ id: 'type-stocks', category: 'stocks' }),
        createMockAccountType({ id: 'type-crypto', category: 'crypto' }),
      ]

      store.accounts = [
        createMockAccount({ id: '1', account_type_id: 'type-checking', name: 'Checking' }),
        createMockAccount({ id: '2', account_type_id: 'type-stocks', name: 'Stocks' }),
        createMockAccount({ id: '3', account_type_id: 'type-crypto', name: 'Bitcoin' }),
        createMockAccount({ id: '4', account_type_id: 'type-stocks', name: 'Stocks 2' }),
      ]

      const grouped = store.accountsByCategory

      expect(grouped.on_budget).toHaveLength(1)
      expect(grouped.stocks).toHaveLength(2)
      expect(grouped.crypto).toHaveLength(1)
      expect(grouped.commodities).toHaveLength(0)
    })

    it('should return empty arrays for unused categories', () => {
      const store = useAccountsStore()

      store.accountTypes = []
      store.accounts = []

      const grouped = store.accountsByCategory

      expect(grouped.on_budget).toEqual([])
      expect(grouped.stocks).toEqual([])
      expect(grouped.crypto).toEqual([])
      expect(grouped.commodities).toEqual([])
      expect(grouped.real_estate).toEqual([])
      expect(grouped.forex).toEqual([])
      expect(grouped.other).toEqual([])
      expect(grouped.off_budget_main_currency).toEqual([])
    })

    it('should handle accounts without matching account type', () => {
      const store = useAccountsStore()

      store.accountTypes = [
        createMockAccountType({ id: 'type-checking', category: 'on_budget' }),
      ]

      store.accounts = [
        createMockAccount({ id: '1', account_type_id: 'type-checking' }),
        createMockAccount({ id: '2', account_type_id: 'type-unknown' }), // No matching type
      ]

      const grouped = store.accountsByCategory

      // Account with unknown type should not appear in any category
      expect(grouped.on_budget).toHaveLength(1)
    })

    it('should reactively update when accounts change', () => {
      const store = useAccountsStore()

      store.accountTypes = [
        createMockAccountType({ id: 'type-stocks', category: 'stocks' }),
      ]

      store.accounts = [
        createMockAccount({ id: '1', account_type_id: 'type-stocks' }),
      ]

      expect(store.accountsByCategory.stocks).toHaveLength(1)

      // Add another stock account
      store.accounts.push(
        createMockAccount({ id: '2', account_type_id: 'type-stocks' })
      )

      expect(store.accountsByCategory.stocks).toHaveLength(2)
    })
  })

  describe('Relationship between totals', () => {
    it('should have totalNetWorth equal to onBudgetTotal + offBudgetTotal', () => {
      const store = useAccountsStore()

      store.accountTypes = [
        createMockAccountType({ id: 'type-checking', category: 'on_budget' }),
        createMockAccountType({ id: 'type-stocks', category: 'stocks' }),
      ]

      store.accounts = [
        createMockAccount({ id: '1', account_type_id: 'type-checking', current_balance_fiat: 3000 }),
        createMockAccount({ id: '2', account_type_id: 'type-stocks', current_balance_fiat: 10000 }),
      ]

      const total = store.totalNetWorth
      const onBudget = store.onBudgetTotal
      const offBudget = store.offBudgetTotal

      expect(total).toBe(13000)
      expect(onBudget).toBe(3000)
      expect(offBudget).toBe(10000)
      expect(total).toBe(onBudget + offBudget)
    })

    it('should maintain equality with negative balances', () => {
      const store = useAccountsStore()

      store.accountTypes = [
        createMockAccountType({ id: 'type-checking', category: 'on_budget' }),
        createMockAccountType({ id: 'type-stocks', category: 'stocks' }),
      ]

      store.accounts = [
        createMockAccount({ id: '1', account_type_id: 'type-checking', current_balance_fiat: 1000 }),
        createMockAccount({ id: '2', account_type_id: 'type-checking', current_balance_fiat: -500 }), // Credit card
        createMockAccount({ id: '3', account_type_id: 'type-stocks', current_balance_fiat: 10000 }),
        createMockAccount({ id: '4', account_type_id: 'type-stocks', current_balance_fiat: -1000 }), // Margin
      ]

      const total = store.totalNetWorth
      const onBudget = store.onBudgetTotal
      const offBudget = store.offBudgetTotal

      expect(total).toBe(9500) // (1000 - 500) + (10000 - 1000)
      expect(onBudget).toBe(500)
      expect(offBudget).toBe(9000)
      expect(total).toBe(onBudget + offBudget)
    })
  })

  describe('Edge cases', () => {
    it('should handle accounts with missing account_type_id', () => {
      const store = useAccountsStore()

      store.accounts = [
        createMockAccount({ id: '1', account_type_id: null as any, current_balance_fiat: 1000 }),
      ]

      // Should still include in totalNetWorth
      expect(store.totalNetWorth).toBe(1000)

      // But not in any category
      expect(store.onBudgetTotal).toBe(0)
      expect(store.offBudgetTotal).toBe(0)
    })

    it('should handle very small decimal balances', () => {
      const store = useAccountsStore()

      store.accounts = [
        createMockAccount({ id: '1', current_balance_fiat: 0.01 }),
        createMockAccount({ id: '2', current_balance_fiat: 0.02 }),
      ]

      expect(store.totalNetWorth).toBeCloseTo(0.03, 2)
    })

    it('should handle zero-balance accounts', () => {
      const store = useAccountsStore()

      store.accountTypes = [
        createMockAccountType({ id: 'type-checking', category: 'on_budget' }),
      ]

      store.accounts = [
        createMockAccount({ id: '1', account_type_id: 'type-checking', current_balance_fiat: 0 }),
        createMockAccount({ id: '2', account_type_id: 'type-checking', current_balance_fiat: 0 }),
      ]

      expect(store.onBudgetTotal).toBe(0)
      expect(store.totalNetWorth).toBe(0)
    })

    it('should handle mixed positive and negative balances correctly', () => {
      const store = useAccountsStore()

      store.accounts = [
        createMockAccount({ id: '1', current_balance_fiat: 1000 }),
        createMockAccount({ id: '2', current_balance_fiat: -500 }),
        createMockAccount({ id: '3', current_balance_fiat: 2000 }),
        createMockAccount({ id: '4', current_balance_fiat: -300 }),
      ]

      expect(store.totalNetWorth).toBe(2200) // 1000 - 500 + 2000 - 300
    })
  })
})
