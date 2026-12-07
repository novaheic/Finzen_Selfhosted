/**
 * Tests for net worth calculations and history
 *
 * These tests ensure that:
 * 1. Live assets/debts/net worth are calculated correctly from accounts
 * 2. Historical data is properly fetched and mapped
 * 3. Series building works for all ranges (1m, 3m, 1y, max)
 * 4. Month-over-month change calculations are accurate
 * 5. Live data overrides historical data for current month
 */

import { describe, it, expect, beforeEach, vi } from 'vitest'
import { ref } from 'vue'
import type { NetWorthRange } from '@/composables/useNetWorth'
import { setSupabaseClient, createDefaultSupabaseClient } from './utils/mockSupabaseClient'

// Mock Supabase data
let mockNetWorthHistory: any[] = []

const buildSupabaseMock = () => {
  const client = createDefaultSupabaseClient()
  client.from = vi.fn((table: string) => {
    if (table === 'net_worth_history') {
      return {
        select: vi.fn(() => ({
          order: vi.fn(() => Promise.resolve({
            data: mockNetWorthHistory,
            error: null,
          })),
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

// Mock useAccounts with controllable account data
const mockAccounts = ref([
  { id: '1', name: 'Checking', current_balance_fiat: 1000 },
  { id: '2', name: 'Savings', current_balance_fiat: 5000 },
  { id: '3', name: 'Credit Card', current_balance_fiat: -500 },
])

vi.mock('@/composables/useAccounts', () => ({
  useAccounts: () => ({
    accounts: mockAccounts,
    formatCurrency: (amount: number) => `$${amount.toFixed(2)}`,
    initialize: vi.fn(async () => {}),
  }),
}))

// Import after mocks are set up
import { useNetWorth } from '@/composables/useNetWorth'

describe('useNetWorth', () => {
  let netWorth: ReturnType<typeof useNetWorth>

  beforeEach(() => {
    setSupabaseClient(buildSupabaseMock())
    netWorth = useNetWorth()
    mockNetWorthHistory = []
    mockAccounts.value = [
      { id: '1', name: 'Checking', current_balance_fiat: 1000 },
      { id: '2', name: 'Savings', current_balance_fiat: 5000 },
      { id: '3', name: 'Credit Card', current_balance_fiat: -500 },
    ]
  })

  describe('Live asset/debt calculations', () => {
    it('should calculate live assets from positive account balances', () => {
      mockAccounts.value = [
        { id: '1', name: 'Checking', current_balance_fiat: 1000 },
        { id: '2', name: 'Savings', current_balance_fiat: 5000 },
        { id: '3', name: 'Stocks', current_balance_fiat: 10000 },
      ]

      // Total assets = 1000 + 5000 + 10000 = 16000
      expect(netWorth.liveAssets.value).toBe(16000)
    })

    it('should calculate live debts from negative account balances', () => {
      mockAccounts.value = [
        { id: '1', name: 'Checking', current_balance_fiat: 1000 },
        { id: '2', name: 'Credit Card', current_balance_fiat: -500 },
        { id: '3', name: 'Loan', current_balance_fiat: -2000 },
      ]

      // Total debts = 500 + 2000 = 2500 (absolute values)
      expect(netWorth.liveDebts.value).toBe(2500)
    })

    it('should calculate live net worth as assets minus debts', () => {
      mockAccounts.value = [
        { id: '1', name: 'Checking', current_balance_fiat: 1000 },
        { id: '2', name: 'Savings', current_balance_fiat: 5000 },
        { id: '3', name: 'Credit Card', current_balance_fiat: -500 },
      ]

      // Assets: 6000, Debts: 500, Net Worth: 5500
      expect(netWorth.liveAssets.value).toBe(6000)
      expect(netWorth.liveDebts.value).toBe(500)
      expect(netWorth.liveNetWorth.value).toBe(5500)
    })

    it('should handle accounts with zero balance', () => {
      mockAccounts.value = [
        { id: '1', name: 'Checking', current_balance_fiat: 0 },
        { id: '2', name: 'Savings', current_balance_fiat: 1000 },
      ]

      expect(netWorth.liveAssets.value).toBe(1000)
      expect(netWorth.liveDebts.value).toBe(0)
      expect(netWorth.liveNetWorth.value).toBe(1000)
    })

    it('should handle accounts with null/undefined balance', () => {
      mockAccounts.value = [
        { id: '1', name: 'Checking', current_balance_fiat: null },
        { id: '2', name: 'Savings', current_balance_fiat: undefined },
        { id: '3', name: 'Stocks', current_balance_fiat: 5000 },
      ] as any

      expect(netWorth.liveAssets.value).toBe(5000)
      expect(netWorth.liveDebts.value).toBe(0)
      expect(netWorth.liveNetWorth.value).toBe(5000)
    })

    it('should handle all negative balances (all debts)', () => {
      mockAccounts.value = [
        { id: '1', name: 'Credit Card', current_balance_fiat: -500 },
        { id: '2', name: 'Loan', current_balance_fiat: -2000 },
      ]

      expect(netWorth.liveAssets.value).toBe(0)
      expect(netWorth.liveDebts.value).toBe(2500)
      expect(netWorth.liveNetWorth.value).toBe(-2500)
    })

    it('should reactively update when accounts change', () => {
      mockAccounts.value = [
        { id: '1', name: 'Checking', current_balance_fiat: 1000 },
      ]

      expect(netWorth.liveAssets.value).toBe(1000)

      // Update accounts
      mockAccounts.value = [
        { id: '1', name: 'Checking', current_balance_fiat: 2000 },
      ]

      expect(netWorth.liveAssets.value).toBe(2000)
    })
  })

  describe('Historical data fetching', () => {
    it('should fetch and map historical net worth data', async () => {
      mockNetWorthHistory = [
        { month: '2025-01-01', assets: 5000, debts: 500, net_worth: 4500 },
        { month: '2025-02-01', assets: 5500, debts: 400, net_worth: 5100 },
        { month: '2025-03-01', assets: 6000, debts: 300, net_worth: 5700 },
      ]

      await netWorth.fetchHistory()

      expect(netWorth.history.value).toHaveLength(3)
      expect(netWorth.history.value[0]).toEqual({
        month: '2025-01-01',
        assets: 5000,
        debts: 500,
        net_worth: 4500,
      })
    })

    it('should convert string values to numbers', async () => {
      mockNetWorthHistory = [
        { month: '2025-01-01', assets: '5000', debts: '500', net_worth: '4500' },
      ]

      await netWorth.fetchHistory()

      expect(netWorth.history.value[0].assets).toBe(5000)
      expect(netWorth.history.value[0].debts).toBe(500)
      expect(netWorth.history.value[0].net_worth).toBe(4500)
      expect(typeof netWorth.history.value[0].assets).toBe('number')
    })

    it('should handle empty history', async () => {
      mockNetWorthHistory = []

      await netWorth.fetchHistory()

      expect(netWorth.history.value).toEqual([])
    })

    it('should handle null/undefined values in history', async () => {
      mockNetWorthHistory = [
        { month: '2025-01-01', assets: null, debts: undefined, net_worth: 0 },
      ]

      await netWorth.fetchHistory()

      expect(netWorth.history.value[0].assets).toBe(0)
      expect(netWorth.history.value[0].debts).toBe(0)
      expect(netWorth.history.value[0].net_worth).toBe(0)
    })
  })

  describe('Series building', () => {
    beforeEach(async () => {
      // Set up historical data
      mockNetWorthHistory = [
        { month: '2024-01-01', assets: 1000, debts: 100, net_worth: 900 },
        { month: '2024-02-01', assets: 1500, debts: 200, net_worth: 1300 },
        { month: '2024-03-01', assets: 2000, debts: 150, net_worth: 1850 },
        { month: '2024-04-01', assets: 2500, debts: 100, net_worth: 2400 },
        { month: '2024-05-01', assets: 3000, debts: 50, net_worth: 2950 },
        { month: '2024-06-01', assets: 3500, debts: 0, net_worth: 3500 },
        { month: '2024-07-01', assets: 4000, debts: 0, net_worth: 4000 },
        { month: '2024-08-01', assets: 4500, debts: 0, net_worth: 4500 },
        { month: '2024-09-01', assets: 5000, debts: 0, net_worth: 5000 },
        { month: '2024-10-01', assets: 5500, debts: 0, net_worth: 5500 },
        { month: '2024-11-01', assets: 6000, debts: 0, net_worth: 6000 },
        { month: '2024-12-01', assets: 6500, debts: 500, net_worth: 6000 },
      ]

      await netWorth.fetchHistory()

      // Set up current live data
      mockAccounts.value = [
        { id: '1', name: 'Checking', current_balance_fiat: 5000 },
        { id: '2', name: 'Savings', current_balance_fiat: 2000 },
        { id: '3', name: 'Credit Card', current_balance_fiat: -500 },
      ]
    })

    it('should build 1m series with current month only', () => {
      // Mock current date to a specific month for testing
      vi.setSystemTime(new Date('2025-01-15'))

      const series = netWorth.buildSeries('1m')

      expect(series).toHaveLength(1)
      expect(series[0].monthKey).toContain('2025-01-01')

      // Current month should use live data
      expect(series[0].assets).toBe(7000) // 5000 + 2000
      expect(series[0].debts).toBe(500)
      expect(series[0].netWorth).toBe(6500)

      vi.useRealTimers()
    })

    it('should build 3m series with 3 months', () => {
      vi.setSystemTime(new Date('2025-01-15'))

      const series = netWorth.buildSeries('3m')

      expect(series).toHaveLength(3)

      // Should include Nov, Dec (from history), and Jan (live)
      expect(series[0].monthKey).toContain('2024-11-01')
      expect(series[1].monthKey).toContain('2024-12-01')
      expect(series[2].monthKey).toContain('2025-01-01')

      // Historical months should use stored data
      expect(series[0].assets).toBe(6000)
      expect(series[1].assets).toBe(6500)

      // Current month should use live data
      expect(series[2].assets).toBe(7000)

      vi.useRealTimers()
    })

    it('should build 1y series with 12 months', () => {
      vi.setSystemTime(new Date('2025-01-15'))

      const series = netWorth.buildSeries('1y')

      expect(series).toHaveLength(12)

      // First month should be 12 months ago
      expect(series[0].monthKey).toContain('2024-02-01')

      // Last month should be current month (live data)
      expect(series[11].monthKey).toContain('2025-01-01')
      expect(series[11].assets).toBe(7000) // Live data

      vi.useRealTimers()
    })

    it('should build max series from earliest history to current', () => {
      vi.setSystemTime(new Date('2025-01-15'))

      const series = netWorth.buildSeries('max')

      // Should have 13 months (Jan 2024 to Jan 2025)
      expect(series).toHaveLength(13)

      // First should be earliest history
      expect(series[0].monthKey).toContain('2024-01-01')
      expect(series[0].assets).toBe(1000)

      // Last should be current month with live data
      expect(series[12].monthKey).toContain('2025-01-01')
      expect(series[12].assets).toBe(7000)

      vi.useRealTimers()
    })

    it('should use live data for current month instead of historical', () => {
      vi.setSystemTime(new Date('2024-12-15'))

      // Historical data has different values
      mockNetWorthHistory = [
        { month: '2024-12-01', assets: 6500, debts: 500, net_worth: 6000 },
      ]
      netWorth.history.value = mockNetWorthHistory

      // Live data has current values
      mockAccounts.value = [
        { id: '1', name: 'Checking', current_balance_fiat: 8000 },
      ]

      const series = netWorth.buildSeries('1m')

      // Should use live data (8000), not historical (6500)
      expect(series[0].assets).toBe(8000)
      expect(series[0].debts).toBe(0)
      expect(series[0].netWorth).toBe(8000)

      vi.useRealTimers()
    })

    it('should use 0 for months without historical data', () => {
      vi.setSystemTime(new Date('2025-01-15'))

      // History has gaps
      mockNetWorthHistory = [
        { month: '2024-01-01', assets: 1000, debts: 100, net_worth: 900 },
        // Feb and Mar missing
        { month: '2024-04-01', assets: 2500, debts: 100, net_worth: 2400 },
      ]
      netWorth.history.value = mockNetWorthHistory

      const series = netWorth.buildSeries('max')

      // Find February (should have 0 values)
      const feb = series.find(s => s.monthKey.includes('2024-02-01'))

      if (feb) {
        expect(feb.assets).toBe(0)
        expect(feb.debts).toBe(0)
        expect(feb.netWorth).toBe(0)
      }

      vi.useRealTimers()
    })

    it('should include month labels in correct format', () => {
      vi.setSystemTime(new Date('2025-01-15'))

      const series = netWorth.buildSeries('3m')

      // Labels should be like "Jan 2025", "Dec 2024", etc.
      expect(series[2].label).toMatch(/Jan 2025/)
      expect(series[1].label).toMatch(/Dec 2024/)
      expect(series[0].label).toMatch(/Nov 2024/)

      vi.useRealTimers()
    })
  })

  describe('Month-over-month change calculations', () => {
    it('should calculate absolute and percentage change correctly', () => {
      const series = [
        { monthKey: '2024-01-01', label: 'Jan 2024', assets: 1000, debts: 0, netWorth: 1000 },
        { monthKey: '2024-02-01', label: 'Feb 2024', assets: 1500, debts: 0, netWorth: 1500 },
        { monthKey: '2024-03-01', label: 'Mar 2024', assets: 1800, debts: 0, netWorth: 1800 },
      ]

      const change1 = netWorth.getChangeVsPrev(series, 1)
      const change2 = netWorth.getChangeVsPrev(series, 2)

      // Feb vs Jan: 1500 - 1000 = +500, +50%
      expect(change1.abs).toBe(500)
      expect(change1.pct).toBe(50)

      // Mar vs Feb: 1800 - 1500 = +300, +20%
      expect(change2.abs).toBe(300)
      expect(change2.pct).toBe(20)
    })

    it('should return 0 change for first month (index 0)', () => {
      const series = [
        { monthKey: '2024-01-01', label: 'Jan 2024', assets: 1000, debts: 0, netWorth: 1000 },
      ]

      const change = netWorth.getChangeVsPrev(series, 0)

      expect(change.abs).toBe(0)
      expect(change.pct).toBe(0)
    })

    it('should handle negative changes (decrease in net worth)', () => {
      const series = [
        { monthKey: '2024-01-01', label: 'Jan 2024', assets: 1000, debts: 0, netWorth: 1000 },
        { monthKey: '2024-02-01', label: 'Feb 2024', assets: 800, debts: 0, netWorth: 800 },
      ]

      const change = netWorth.getChangeVsPrev(series, 1)

      // 800 - 1000 = -200, -20%
      expect(change.abs).toBe(-200)
      expect(change.pct).toBe(-20)
    })

    it('should handle change from zero (avoid division by zero)', () => {
      const series = [
        { monthKey: '2024-01-01', label: 'Jan 2024', assets: 0, debts: 0, netWorth: 0 },
        { monthKey: '2024-02-01', label: 'Feb 2024', assets: 1000, debts: 0, netWorth: 1000 },
      ]

      const change = netWorth.getChangeVsPrev(series, 1)

      expect(change.abs).toBe(1000)
      expect(change.pct).toBe(0) // Percentage change from 0 should be 0 (not Infinity)
    })

    it('should handle change from negative to positive', () => {
      const series = [
        { monthKey: '2024-01-01', label: 'Jan 2024', assets: 500, debts: 1000, netWorth: -500 },
        { monthKey: '2024-02-01', label: 'Feb 2024', assets: 1000, debts: 0, netWorth: 1000 },
      ]

      const change = netWorth.getChangeVsPrev(series, 1)

      // 1000 - (-500) = +1500, +300% increase
      expect(change.abs).toBe(1500)
      expect(change.pct).toBe(-300) // -300% because previous was negative
    })

    it('should calculate precise percentages', () => {
      const series = [
        { monthKey: '2024-01-01', label: 'Jan 2024', assets: 1000, debts: 0, netWorth: 1000 },
        { monthKey: '2024-02-01', label: 'Feb 2024', assets: 1333, debts: 0, netWorth: 1333 },
      ]

      const change = netWorth.getChangeVsPrev(series, 1)

      // 1333 - 1000 = 333, +33.3%
      expect(change.abs).toBe(333)
      expect(change.pct).toBeCloseTo(33.3, 1)
    })
  })

  describe('Edge cases', () => {
    it('should handle empty accounts array', () => {
      mockAccounts.value = []

      expect(netWorth.liveAssets.value).toBe(0)
      expect(netWorth.liveDebts.value).toBe(0)
      expect(netWorth.liveNetWorth.value).toBe(0)
    })

    it('should handle accounts with very large balances', () => {
      mockAccounts.value = [
        { id: '1', name: 'Millionaire Account', current_balance_fiat: 1000000 },
        { id: '2', name: 'Billionaire Account', current_balance_fiat: 1000000000 },
      ]

      expect(netWorth.liveAssets.value).toBe(1001000000)
      expect(netWorth.liveNetWorth.value).toBe(1001000000)
    })

    it('should handle accounts with very small negative balances', () => {
      mockAccounts.value = [
        { id: '1', name: 'Penny Debt', current_balance_fiat: -0.01 },
      ]

      expect(netWorth.liveDebts.value).toBeCloseTo(0.01, 2)
      expect(netWorth.liveNetWorth.value).toBeCloseTo(-0.01, 2)
    })

    it('should handle mixed historical data formats', async () => {
      // Test robustness with different month formats
      mockNetWorthHistory = [
        { month: '2024-01-01T00:00:00Z', assets: 1000, debts: 100, net_worth: 900 },
        { month: '2024-02-01', assets: 1500, debts: 200, net_worth: 1300 },
      ]

      await netWorth.fetchHistory()

      const series = netWorth.buildSeries('max')

      expect(series.length).toBeGreaterThan(0)
      expect(series[0].assets).toBeGreaterThan(0)
    })

    it('should handle sidebarRowsAll computed property', () => {
      vi.setSystemTime(new Date('2025-01-15'))

      mockNetWorthHistory = [
        { month: '2024-01-01', assets: 1000, debts: 100, net_worth: 900 },
        { month: '2024-02-01', assets: 1500, debts: 200, net_worth: 1300 },
      ]
      netWorth.history.value = mockNetWorthHistory

      const rows = netWorth.sidebarRowsAll.value

      // Should use 'max' range
      expect(rows.length).toBeGreaterThan(0)

      // Last row should be current month with live data
      const lastRow = rows[rows.length - 1]
      expect(lastRow.monthKey).toContain('2025-01-01')
      expect(lastRow.assets).toBe(netWorth.liveAssets.value)

      vi.useRealTimers()
    })
  })
})
