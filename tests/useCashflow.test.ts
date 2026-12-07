/**
 * Tests for cashflow and Time In Account (TIA) calculations
 *
 * These tests ensure that:
 * 1. FIFO matching algorithm works correctly
 * 2. Weighted day calculations are accurate
 * 3. On-budget vs off-budget account filtering works
 * 4. Edge cases (no inflows, insufficient inflows) are handled
 * 5. Date range calculations are correct
 */

import { describe, it, expect, beforeEach, vi } from 'vitest'
import { ref } from 'vue'
import type { CashflowRange } from '@/composables/useCashflow'
import { setSupabaseClient, createDefaultSupabaseClient } from './utils/mockSupabaseClient'

// Create mock Supabase data
let mockTransactionData: any[] = []

const buildSupabaseMock = () => {
  const client = createDefaultSupabaseClient()
  client.from = vi.fn((table: string) => {
    if (table === 'transactions') {
      return {
        select: vi.fn(() => Promise.resolve({
          data: mockTransactionData,
          error: null,
        })),
      }
    }
    return {
      select: vi.fn(() => Promise.resolve({ data: [], error: null })),
    }
  }) as any
  return client
}

setSupabaseClient(buildSupabaseMock())

// Mock useAccounts
const mockAccountTypes = ref([
  { id: 'type-checking', name: 'Checking', category: 'on_budget' },
  { id: 'type-savings', name: 'Savings', category: 'on_budget' },
  { id: 'type-investment', name: 'Investment', category: 'tracking' },
])

const mockAccounts = ref([
  { id: 'acc-checking', name: 'Checking', account_type_id: 'type-checking' },
  { id: 'acc-savings', name: 'Savings', account_type_id: 'type-savings' },
  { id: 'acc-stocks', name: 'Stocks', account_type_id: 'type-investment' },
])

vi.mock('@/composables/useAccounts', () => ({
  useAccounts: () => ({
    accountTypes: mockAccountTypes,
    accounts: mockAccounts,
  }),
}))

// Import useCashflow AFTER mocks are set up
import { useCashflow } from '@/composables/useCashflow'

describe('useCashflow', () => {
  let cashflow: ReturnType<typeof useCashflow>

  beforeEach(() => {
    setSupabaseClient(buildSupabaseMock())
    cashflow = useCashflow()
    mockTransactionData = []
  })

  describe('Basic TIA calculation', () => {
    it('should calculate TIA correctly with single inflow and outflow', async () => {
      // Scenario: $100 inflow on Nov 1, $100 outflow on Nov 11
      // Time in account: 10 days
      mockTransactionData = [
        {
          id: 'tx-inflow',
          date: '2025-11-01',
          transaction_type: 'inflow',
          amount: 100,
          fiat_amount: 100,
          budget_category_id: 'cat-1',
          to_account_id: 'acc-checking',
          to_account: { account_type_id: 'type-checking' },
        },
        {
          id: 'tx-outflow',
          date: '2025-11-11',
          transaction_type: 'outflow',
          amount: 100,
          fiat_amount: 100,
          budget_category_id: 'cat-1',
          from_account_id: 'acc-checking',
          from_account: { account_type_id: 'type-checking' },
        },
      ]

      const tia = await cashflow.computeTia('1m')

      // TIA should be 10 days (Nov 11 - Nov 1 = 10 days)
      expect(tia).toBe(10)
    })

    it('should calculate TIA correctly with multiple inflows and one outflow', async () => {
      // Scenario: $50 on Nov 1, $50 on Nov 5, $100 outflow on Nov 11
      // FIFO: First $50 sits for 10 days, second $50 sits for 6 days
      // Weighted average: (50*10 + 50*6) / 100 = (500 + 300) / 100 = 8 days
      mockTransactionData = [
        {
          id: 'tx-inflow-1',
          date: '2025-11-01',
          transaction_type: 'inflow',
          amount: 50,
          fiat_amount: 50,
          budget_category_id: 'cat-1',
          to_account_id: 'acc-checking',
          to_account: { account_type_id: 'type-checking' },
        },
        {
          id: 'tx-inflow-2',
          date: '2025-11-05',
          transaction_type: 'inflow',
          amount: 50,
          fiat_amount: 50,
          budget_category_id: 'cat-1',
          to_account_id: 'acc-checking',
          to_account: { account_type_id: 'type-checking' },
        },
        {
          id: 'tx-outflow',
          date: '2025-11-11',
          transaction_type: 'outflow',
          amount: 100,
          fiat_amount: 100,
          budget_category_id: 'cat-1',
          from_account_id: 'acc-checking',
          from_account: { account_type_id: 'type-checking' },
        },
      ]

      const tia = await cashflow.computeTia('1m')

      // Weighted average: (50*10 + 50*6) / 100 = 8
      expect(tia).toBe(8)
    })

    it('should calculate TIA correctly with partial consumption of inflow', async () => {
      // Scenario: $100 inflow on Nov 1, $50 outflow on Nov 11
      // Only $50 of the $100 is consumed, sitting for 10 days
      // TIA: (50*10) / 50 = 10 days
      mockTransactionData = [
        {
          id: 'tx-inflow',
          date: '2025-11-01',
          transaction_type: 'inflow',
          amount: 100,
          fiat_amount: 100,
          budget_category_id: 'cat-1',
          to_account_id: 'acc-checking',
          to_account: { account_type_id: 'type-checking' },
        },
        {
          id: 'tx-outflow',
          date: '2025-11-11',
          transaction_type: 'outflow',
          amount: 50,
          fiat_amount: 50,
          budget_category_id: 'cat-1',
          from_account_id: 'acc-checking',
          from_account: { account_type_id: 'type-checking' },
        },
      ]

      const tia = await cashflow.computeTia('1m')

      expect(tia).toBe(10)
    })

    it('should calculate TIA with same-day inflow and outflow', async () => {
      // Scenario: $100 inflow and outflow on same day
      // Time in account: 0 days
      mockTransactionData = [
        {
          id: 'tx-inflow',
          date: '2025-11-01T08:00:00Z',
          transaction_type: 'inflow',
          amount: 100,
          fiat_amount: 100,
          budget_category_id: 'cat-1',
          to_account_id: 'acc-checking',
          to_account: { account_type_id: 'type-checking' },
        },
        {
          id: 'tx-outflow',
          date: '2025-11-01T18:00:00Z',
          transaction_type: 'outflow',
          amount: 100,
          fiat_amount: 100,
          budget_category_id: 'cat-1',
          from_account_id: 'acc-checking',
          from_account: { account_type_id: 'type-checking' },
        },
      ]

      const tia = await cashflow.computeTia('1m')

      expect(tia).toBe(0)
    })
  })

  describe('FIFO matching algorithm', () => {
    it('should consume inflows in FIFO order', async () => {
      // Scenario:
      // Nov 1: $100 inflow
      // Nov 5: $100 inflow
      // Nov 10: $150 outflow
      // Should consume: $100 from Nov 1 (9 days), $50 from Nov 5 (5 days)
      // Weighted: (100*9 + 50*5) / 150 = (900 + 250) / 150 = 7.67 days
      mockTransactionData = [
        {
          id: 'tx-inflow-1',
          date: '2025-11-01',
          transaction_type: 'inflow',
          amount: 100,
          fiat_amount: 100,
          budget_category_id: 'cat-1',
          to_account_id: 'acc-checking',
          to_account: { account_type_id: 'type-checking' },
        },
        {
          id: 'tx-inflow-2',
          date: '2025-11-05',
          transaction_type: 'inflow',
          amount: 100,
          fiat_amount: 100,
          budget_category_id: 'cat-1',
          to_account_id: 'acc-checking',
          to_account: { account_type_id: 'type-checking' },
        },
        {
          id: 'tx-outflow',
          date: '2025-11-10',
          transaction_type: 'outflow',
          amount: 150,
          fiat_amount: 150,
          budget_category_id: 'cat-1',
          from_account_id: 'acc-checking',
          from_account: { account_type_id: 'type-checking' },
        },
      ]

      const tia = await cashflow.computeTia('1m')

      // (100*9 + 50*5) / 150 = 1150 / 150 = 7.666...
      expect(tia).toBeCloseTo(7.67, 1)
    })

    it('should handle multiple outflows consuming same inflow pool', async () => {
      // Scenario:
      // Nov 1: $100 inflow
      // Nov 5: $40 outflow
      // Nov 10: $60 outflow
      // First outflow consumes $40, second consumes remaining $60
      // Weighted: (40*4 + 60*9) / 100 = (160 + 540) / 100 = 7 days
      mockTransactionData = [
        {
          id: 'tx-inflow',
          date: '2025-11-01',
          transaction_type: 'inflow',
          amount: 100,
          fiat_amount: 100,
          budget_category_id: 'cat-1',
          to_account_id: 'acc-checking',
          to_account: { account_type_id: 'type-checking' },
        },
        {
          id: 'tx-outflow-1',
          date: '2025-11-05',
          transaction_type: 'outflow',
          amount: 40,
          fiat_amount: 40,
          budget_category_id: 'cat-1',
          from_account_id: 'acc-checking',
          from_account: { account_type_id: 'type-checking' },
        },
        {
          id: 'tx-outflow-2',
          date: '2025-11-10',
          transaction_type: 'outflow',
          amount: 60,
          fiat_amount: 60,
          budget_category_id: 'cat-1',
          from_account_id: 'acc-checking',
          from_account: { account_type_id: 'type-checking' },
        },
      ]

      const tia = await cashflow.computeTia('1m')

      expect(tia).toBe(7)
    })
  })

  describe('Edge cases', () => {
    it('should return 0 when there are no outflows', async () => {
      mockTransactionData = [
        {
          id: 'tx-inflow',
          date: '2025-11-01',
          transaction_type: 'inflow',
          amount: 100,
          fiat_amount: 100,
          budget_category_id: 'cat-1',
          to_account_id: 'acc-checking',
          to_account: { account_type_id: 'type-checking' },
        },
      ]

      const tia = await cashflow.computeTia('1m')

      expect(tia).toBe(0)
    })

    it('should return 0 when there are no inflows', async () => {
      mockTransactionData = [
        {
          id: 'tx-outflow',
          date: '2025-11-11',
          transaction_type: 'outflow',
          amount: 100,
          fiat_amount: 100,
          budget_category_id: 'cat-1',
          from_account_id: 'acc-checking',
          from_account: { account_type_id: 'type-checking' },
        },
      ]

      const tia = await cashflow.computeTia('1m')

      expect(tia).toBe(0)
    })

    it('should handle insufficient inflows (outflow > total inflows)', async () => {
      mockTransactionData = [
        {
          id: 'tx-inflow',
          date: '2025-11-01',
          transaction_type: 'inflow',
          amount: 50,
          fiat_amount: 50,
          budget_category_id: 'cat-1',
          to_account_id: 'acc-checking',
          to_account: { account_type_id: 'type-checking' },
        },
        {
          id: 'tx-outflow',
          date: '2025-11-11',
          transaction_type: 'outflow',
          amount: 100, // More than available inflow
          fiat_amount: 100,
          budget_category_id: 'cat-1',
          from_account_id: 'acc-checking',
          from_account: { account_type_id: 'type-checking' },
        },
      ]

      const tia = await cashflow.computeTia('1m')

      // Should only count the matched portion ($50 over 10 days)
      expect(tia).toBe(10)
    })

    it('should handle zero-amount transactions', async () => {
      mockTransactionData = [
        {
          id: 'tx-inflow',
          date: '2025-11-01',
          transaction_type: 'inflow',
          amount: 0,
          fiat_amount: 0,
          budget_category_id: 'cat-1',
          to_account_id: 'acc-checking',
          to_account: { account_type_id: 'type-checking' },
        },
        {
          id: 'tx-outflow',
          date: '2025-11-11',
          transaction_type: 'outflow',
          amount: 0,
          fiat_amount: 0,
          budget_category_id: 'cat-1',
          from_account_id: 'acc-checking',
          from_account: { account_type_id: 'type-checking' },
        },
      ]

      const tia = await cashflow.computeTia('1m')

      expect(tia).toBe(0)
    })

    it('should handle transactions without budget_category_id', async () => {
      mockTransactionData = [
        {
          id: 'tx-inflow',
          date: '2025-11-01',
          transaction_type: 'inflow',
          amount: 100,
          fiat_amount: 100,
          budget_category_id: null, // No category
          to_account_id: 'acc-checking',
          to_account: { account_type_id: 'type-checking' },
        },
        {
          id: 'tx-outflow',
          date: '2025-11-11',
          transaction_type: 'outflow',
          amount: 100,
          fiat_amount: 100,
          budget_category_id: null, // No category
          from_account_id: 'acc-checking',
          from_account: { account_type_id: 'type-checking' },
        },
      ]

      const tia = await cashflow.computeTia('1m')

      // Outflows without category should be excluded
      expect(tia).toBe(0)
    })
  })

  describe('On-budget vs off-budget filtering', () => {
    it('should only count inflows into on-budget accounts', async () => {
      mockTransactionData = [
        {
          id: 'tx-inflow-onbudget',
          date: '2025-11-01',
          transaction_type: 'inflow',
          amount: 100,
          fiat_amount: 100,
          budget_category_id: 'cat-1',
          to_account_id: 'acc-checking', // on-budget
          to_account: { account_type_id: 'type-checking' },
        },
        {
          id: 'tx-inflow-offbudget',
          date: '2025-11-01',
          transaction_type: 'inflow',
          amount: 500,
          fiat_amount: 500,
          budget_category_id: 'cat-1',
          to_account_id: 'acc-stocks', // tracking (not on-budget)
          to_account: { account_type_id: 'type-investment' },
        },
        {
          id: 'tx-outflow',
          date: '2025-11-11',
          transaction_type: 'outflow',
          amount: 100,
          fiat_amount: 100,
          budget_category_id: 'cat-1',
          from_account_id: 'acc-checking',
          from_account: { account_type_id: 'type-checking' },
        },
      ]

      const tia = await cashflow.computeTia('1m')

      // Should match on-budget inflow ($100) with outflow
      // $500 from stocks should be ignored
      expect(tia).toBe(10)
    })

    it('should only count outflows from on-budget accounts', async () => {
      mockTransactionData = [
        {
          id: 'tx-inflow',
          date: '2025-11-01',
          transaction_type: 'inflow',
          amount: 100,
          fiat_amount: 100,
          budget_category_id: 'cat-1',
          to_account_id: 'acc-checking',
          to_account: { account_type_id: 'type-checking' },
        },
        {
          id: 'tx-outflow-onbudget',
          date: '2025-11-11',
          transaction_type: 'outflow',
          amount: 50,
          fiat_amount: 50,
          budget_category_id: 'cat-1',
          from_account_id: 'acc-checking', // on-budget
          from_account: { account_type_id: 'type-checking' },
        },
        {
          id: 'tx-outflow-offbudget',
          date: '2025-11-11',
          transaction_type: 'outflow',
          amount: 500,
          fiat_amount: 500,
          budget_category_id: 'cat-1',
          from_account_id: 'acc-stocks', // tracking (not on-budget)
          from_account: { account_type_id: 'type-investment' },
        },
      ]

      const tia = await cashflow.computeTia('1m')

      // Should only count the $50 outflow from checking
      // $500 from stocks should be ignored (even if it has a category)
      expect(tia).toBe(10)
    })

    it('should handle transfers between on-budget and off-budget accounts', async () => {
      mockTransactionData = [
        {
          id: 'tx-inflow',
          date: '2025-11-01',
          transaction_type: 'inflow',
          amount: 100,
          fiat_amount: 100,
          budget_category_id: 'cat-1',
          to_account_id: 'acc-checking',
          to_account: { account_type_id: 'type-checking' },
        },
        {
          id: 'tx-transfer',
          date: '2025-11-05',
          transaction_type: 'transfer',
          amount: 50,
          fiat_amount: 50,
          budget_category_id: 'cat-1',
          from_account_id: 'acc-checking', // on-budget
          to_account_id: 'acc-stocks', // off-budget
          from_account: { account_type_id: 'type-checking' },
          to_account: { account_type_id: 'type-investment' },
        },
      ]

      const tia = await cashflow.computeTia('1m')

      // Transfer from on-budget to off-budget should count as outflow
      // TIA: $50 spent after 4 days
      expect(tia).toBe(4)
    })
  })

  describe('Date range calculations', () => {
    it('should only include outflows within specified range', async () => {
      vi.useFakeTimers()
      const now = new Date('2025-03-15')
      vi.setSystemTime(now)

      mockTransactionData = [
        {
          id: 'tx-inflow',
          date: '2025-11-01',
          transaction_type: 'inflow',
          amount: 100,
          fiat_amount: 100,
          budget_category_id: 'cat-1',
          to_account_id: 'acc-checking',
          to_account: { account_type_id: 'type-checking' },
        },
        {
          id: 'tx-outflow-old',
          date: '2025-11-11', // Outside 1m range (Jan, current is Mar)
          transaction_type: 'outflow',
          amount: 50,
          fiat_amount: 50,
          budget_category_id: 'cat-1',
          from_account_id: 'acc-checking',
          from_account: { account_type_id: 'type-checking' },
        },
        {
          id: 'tx-outflow-recent',
          date: '2025-03-05', // Within 1m range
          transaction_type: 'outflow',
          amount: 50,
          fiat_amount: 50,
          budget_category_id: 'cat-1',
          from_account_id: 'acc-checking',
          from_account: { account_type_id: 'type-checking' },
        },
      ]

      const tia = await cashflow.computeTia('1m')

      // Should only count March outflow
      // Remaining $50 from inflow spent on Mar 5 = 63 days (Nov 1 to Mar 5)
      expect(tia).toBeGreaterThan(60)

      vi.useRealTimers()
    })
  })

  describe('Complex scenarios', () => {
    it('should handle realistic monthly budget scenario', async () => {
      vi.useFakeTimers()
      vi.setSystemTime(new Date('2025-11-20'))

      // Realistic scenario: Paycheck + multiple expenses
      mockTransactionData = [
        {
          id: 'tx-paycheck',
          date: '2025-11-01',
          transaction_type: 'inflow',
          amount: 3000,
          fiat_amount: 3000,
          budget_category_id: 'cat-income',
          to_account_id: 'acc-checking',
          to_account: { account_type_id: 'type-checking' },
        },
        {
          id: 'tx-rent',
          date: '2025-11-05',
          transaction_type: 'outflow',
          amount: 1000,
          fiat_amount: 1000,
          budget_category_id: 'cat-rent',
          from_account_id: 'acc-checking',
          from_account: { account_type_id: 'type-checking' },
        },
        {
          id: 'tx-groceries',
          date: '2025-11-10',
          transaction_type: 'outflow',
          amount: 500,
          fiat_amount: 500,
          budget_category_id: 'cat-food',
          from_account_id: 'acc-checking',
          from_account: { account_type_id: 'type-checking' },
        },
        {
          id: 'tx-gas',
          date: '2025-11-15',
          transaction_type: 'outflow',
          amount: 200,
          fiat_amount: 200,
          budget_category_id: 'cat-transport',
          from_account_id: 'acc-checking',
          from_account: { account_type_id: 'type-checking' },
        },
      ]

      const tia = await cashflow.computeTia('1m')

      // Weighted calculation:
      // $1000 rent sits for 4 days
      // $500 groceries sits for 9 days
      // $200 gas sits for 14 days
      // Weighted: (1000*4 + 500*9 + 200*14) / 1700 = (4000 + 4500 + 2800) / 1700 = 6.65 days
      expect(tia).toBeCloseTo(6.65, 1)

      vi.useRealTimers()
    })

    it('should handle investment transactions correctly', async () => {
      vi.useFakeTimers()
      vi.setSystemTime(new Date('2025-11-20'))
      // Investment should be treated as outflow from on-budget
      mockTransactionData = [
        {
          id: 'tx-inflow',
          date: '2025-11-01',
          transaction_type: 'inflow',
          amount: 1000,
          fiat_amount: 1000,
          budget_category_id: 'cat-income',
          to_account_id: 'acc-checking',
          to_account: { account_type_id: 'type-checking' },
        },
        {
          id: 'tx-investment',
          date: '2025-11-10',
          transaction_type: 'investment',
          amount: 500,
          fiat_amount: 500,
          budget_category_id: 'cat-investment',
          from_account_id: 'acc-checking',
          to_account_id: 'acc-stocks',
          from_account: { account_type_id: 'type-checking' },
          to_account: { account_type_id: 'type-investment' },
        },
      ]

      const tia = await cashflow.computeTia('1m')

      // Investment from on-budget to off-budget should count
      // $500 sits for 9 days
      expect(tia).toBe(9)

      vi.useRealTimers()
    })
  })
})
