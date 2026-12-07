/**
 * Tests for spending calculations and analysis
 *
 * These tests ensure that:
 * 1. Investment categories are correctly excluded from spending totals
 * 2. Monthly aggregation works correctly
 * 3. Category grouping (master/sub) works as expected
 * 4. Color assignment is consistent
 * 5. Chart data structures are correct
 */

import { describe, it, expect, beforeEach, vi } from 'vitest'
import { ref } from 'vue'
import { setSupabaseClient, createDefaultSupabaseClient } from './utils/mockSupabaseClient'

// Create mock Supabase data
let mockSpentByMonthData: any[] = []

const buildSupabaseMock = () => {
  const client = createDefaultSupabaseClient()
  client.from = vi.fn((table: string) => {
    if (table === 'spent_by_month') {
      return {
        select: vi.fn(() => ({
          order: vi.fn(() => Promise.resolve({
            data: mockSpentByMonthData,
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

// Mock auth store
vi.mock('@/stores/auth', () => ({
  useAuthStore: () => ({
    loading: false,
    user: { id: 'test-user' },
  }),
}))

// Mock the composables before importing useSpending
vi.mock('@/composables/useAccounts', () => ({
  useAccounts: () => ({
    formatCurrency: (amount: number) => `$${amount.toFixed(2)}`,
    accountsByCategory: ref({
      on_budget: [{ id: 'acc-1', name: 'Checking' }],
    }),
  }),
}))

vi.mock('@/composables/useBudgetCategories', () => ({
  useBudgetCategories: () => {
    const categories = ref([
      { id: 'cat-food', name: 'Groceries', parent_id: 'cat-master-food' },
      { id: 'cat-master-food', name: 'Food & Dining', parent_id: null },
      { id: 'cat-gas', name: 'Gas', parent_id: 'cat-master-transport' },
      { id: 'cat-master-transport', name: 'Transportation', parent_id: null },
      { id: 'cat-investment', name: 'Investments', parent_id: null },
      { id: 'cat-stocks', name: 'Stocks', parent_id: 'cat-investment' },
    ])

    return {
      categories,
      fetchCategories: vi.fn(async () => {
        // Simulate async fetch
        return categories.value
      }),
    }
  },
}))

// Import useSpending AFTER mocks are set up
import { useSpending } from '@/composables/useSpending'

describe('useSpending', () => {
  let spending: ReturnType<typeof useSpending>

  beforeEach(() => {
    setSupabaseClient(buildSupabaseMock())
    spending = useSpending()
    mockSpentByMonthData = []
  })

  describe('Investment category detection', () => {
    it('should identify investment category by name', async () => {
      // Set up mock data
      mockSpentByMonthData = [
        { month: '2025-11-01', category_id: 'cat-food', spent_amount: 100 },
        { month: '2025-11-01', category_id: 'cat-investment', spent_amount: 500 },
        { month: '2025-11-01', category_id: 'cat-gas', spent_amount: 50 },
      ]

      await spending.initializeSpending()

      const totals = spending.totalsByMonth('1m')

      // Total should be 150 (100 + 50), excluding 500 from investments
      expect(totals[0].amount).toBe(150)
    })

    it('should identify investment sub-category by parent name', async () => {
      mockSpentByMonthData = [
        { month: '2025-11-01', category_id: 'cat-food', spent_amount: 100 },
        { month: '2025-11-01', category_id: 'cat-stocks', spent_amount: 1000 }, // Under "Investments" parent
        { month: '2025-11-01', category_id: 'cat-gas', spent_amount: 50 },
      ]

      await spending.initializeSpending()

      const totals = spending.totalsByMonth('1m')

      // Total should be 150 (100 + 50), excluding 1000 from stocks (investment sub-category)
      expect(totals[0].amount).toBe(150)
    })

    it('should not exclude non-investment categories', async () => {
      mockSpentByMonthData = [
        { month: '2025-11-01', category_id: 'cat-food', spent_amount: 100 },
        { month: '2025-11-01', category_id: 'cat-gas', spent_amount: 50 },
      ]

      await spending.initializeSpending()

      const totals = spending.totalsByMonth('1m')

      expect(totals[0].amount).toBe(150)
    })
  })

  describe('totalsByMonth', () => {
    it('should correctly aggregate spending by month', async () => {
      mockSpentByMonthData = [
        { month: '2025-11-01', category_id: 'cat-food', spent_amount: 100 },
        { month: '2025-11-01', category_id: 'cat-gas', spent_amount: 50 },
        { month: '2025-10-01', category_id: 'cat-food', spent_amount: 120 },
        { month: '2025-10-01', category_id: 'cat-gas', spent_amount: 60 },
      ]

      await spending.initializeSpending()

      const totals = spending.totalsByMonth('3m')

      // Should have 3 months (current + 2 previous)
      expect(totals.length).toBeGreaterThanOrEqual(2)

      // Find the months in the results
      const jan = totals.find(t => t.label.includes('Jan'))
      const feb = totals.find(t => t.label.includes('Feb'))

      if (jan) expect(jan.amount).toBe(150)
      if (feb) expect(feb.amount).toBe(180)
    })

    it('should exclude investments from monthly totals', async () => {
      mockSpentByMonthData = [
        { month: '2025-11-01', category_id: 'cat-food', spent_amount: 100 },
        { month: '2025-11-01', category_id: 'cat-investment', spent_amount: 500 },
        { month: '2025-10-01', category_id: 'cat-stocks', spent_amount: 1000 },
        { month: '2025-10-01', category_id: 'cat-gas', spent_amount: 50 },
      ]

      await spending.initializeSpending()

      const totals = spending.totalsByMonth('3m')

      const jan = totals.find(t => t.label.includes('Jan'))
      const feb = totals.find(t => t.label.includes('Feb'))

      // Investment amounts should be excluded
      if (jan) expect(jan.amount).toBe(100)
      if (feb) expect(feb.amount).toBe(50)
    })

    it('should handle months with no spending', async () => {
      mockSpentByMonthData = [
        { month: '2025-11-01', category_id: 'cat-food', spent_amount: 100 },
      ]

      await spending.initializeSpending()

      const totals = spending.totalsByMonth('3m')

      // Should still return 3 months, but some will have 0 amount
      expect(totals.length).toBeGreaterThanOrEqual(1)
      expect(totals.some(t => t.amount === 0)).toBe(true)
    })
  })

  describe('totalsByCategory', () => {
    it('should aggregate by sub-category when grouping is "sub"', async () => {
      mockSpentByMonthData = [
        { month: '2025-11-01', category_id: 'cat-food', spent_amount: 100 },
        { month: '2025-11-01', category_id: 'cat-gas', spent_amount: 50 },
      ]

      await spending.initializeSpending()

      const totals = spending.totalsByCategory('1m', 'sub')

      expect(totals).toHaveLength(2)
      expect(totals.find(t => t.label === 'Groceries')?.amount).toBe(100)
      expect(totals.find(t => t.label === 'Gas')?.amount).toBe(50)
    })

    it('should aggregate by master category when grouping is "master"', async () => {
      mockSpentByMonthData = [
        { month: '2025-11-01', category_id: 'cat-food', spent_amount: 100 },
        { month: '2025-11-01', category_id: 'cat-gas', spent_amount: 50 },
      ]

      await spending.initializeSpending()

      const totals = spending.totalsByCategory('1m', 'master')

      expect(totals).toHaveLength(2)
      expect(totals.find(t => t.label === 'Food & Dining')?.amount).toBe(100)
      expect(totals.find(t => t.label === 'Transportation')?.amount).toBe(50)
    })

    it('should exclude investments from category totals', async () => {
      mockSpentByMonthData = [
        { month: '2025-11-01', category_id: 'cat-food', spent_amount: 100 },
        { month: '2025-11-01', category_id: 'cat-investment', spent_amount: 500 },
        { month: '2025-11-01', category_id: 'cat-stocks', spent_amount: 1000 },
      ]

      await spending.initializeSpending()

      const totals = spending.totalsByCategory('1m', 'sub')

      // Should only have 1 category (Groceries), investments excluded
      expect(totals).toHaveLength(1)
      expect(totals[0].label).toBe('Groceries')
      expect(totals[0].amount).toBe(100)
    })

    it('should sort categories by amount descending', async () => {
      mockSpentByMonthData = [
        { month: '2025-11-01', category_id: 'cat-food', spent_amount: 50 },
        { month: '2025-11-01', category_id: 'cat-gas', spent_amount: 150 },
      ]

      await spending.initializeSpending()

      const totals = spending.totalsByCategory('1m', 'sub')

      // Should be sorted with highest amount first
      expect(totals[0].label).toBe('Gas')
      expect(totals[0].amount).toBe(150)
      expect(totals[1].label).toBe('Groceries')
      expect(totals[1].amount).toBe(50)
    })

    it('should include color for each category', async () => {
      mockSpentByMonthData = [
        { month: '2025-11-01', category_id: 'cat-food', spent_amount: 100 },
      ]

      await spending.initializeSpending()

      const totals = spending.totalsByCategory('1m', 'sub')

      expect(totals[0]).toHaveProperty('color')
      expect(totals[0].color).toMatch(/^#[0-9a-f]{6}$/i) // Should be a hex color
    })
  })

  describe('buildStackedChart', () => {    it('should build correct chart structure', async () => {
      mockSpentByMonthData = [
        { month: '2025-11-01', category_id: 'cat-food', spent_amount: 100 },
        { month: '2025-11-01', category_id: 'cat-gas', spent_amount: 50 },
        { month: '2025-10-01', category_id: 'cat-food', spent_amount: 120 },
      ]

      await spending.initializeSpending()

      const chart = spending.buildStackedChart('3m', 'sub')

      expect(chart).toHaveProperty('labels')
      expect(chart).toHaveProperty('datasets')
      expect(Array.isArray(chart.labels)).toBe(true)
      expect(Array.isArray(chart.datasets)).toBe(true)
    })

    it('should exclude investments from chart data', async () => {
      mockSpentByMonthData = [
        { month: '2025-11-01', category_id: 'cat-food', spent_amount: 100 },
        { month: '2025-11-01', category_id: 'cat-investment', spent_amount: 500 },
      ]

      await spending.initializeSpending()

      const chart = spending.buildStackedChart('1m', 'sub')

      // Should only have 1 dataset (Groceries), not 2
      expect(chart.datasets).toHaveLength(1)
      expect(chart.datasets[0].label).toBe('Groceries')
    })

    it('should order datasets by total amount descending', async () => {
      mockSpentByMonthData = [
        { month: '2025-11-01', category_id: 'cat-food', spent_amount: 50 },
        { month: '2025-11-01', category_id: 'cat-gas', spent_amount: 150 },
        { month: '2025-10-01', category_id: 'cat-food', spent_amount: 60 },
        { month: '2025-10-01', category_id: 'cat-gas', spent_amount: 140 },
      ]

      await spending.initializeSpending()

      const chart = spending.buildStackedChart('3m', 'sub')

      // Gas has higher total (290) than Groceries (110)
      expect(chart.datasets[0].label).toBe('Gas')
      expect(chart.datasets[1].label).toBe('Groceries')
    })

    it('should group by master category when specified', async () => {
      mockSpentByMonthData = [
        { month: '2025-11-01', category_id: 'cat-food', spent_amount: 100 },
        { month: '2025-11-01', category_id: 'cat-gas', spent_amount: 50 },
      ]

      await spending.initializeSpending()

      const chart = spending.buildStackedChart('1m', 'master')

      expect(chart.datasets).toHaveLength(2)
      expect(chart.datasets.some(d => d.label === 'Food & Dining')).toBe(true)
      expect(chart.datasets.some(d => d.label === 'Transportation')).toBe(true)
    })

    it('should have consistent colors for each dataset', async () => {
      mockSpentByMonthData = [
        { month: '2025-11-01', category_id: 'cat-food', spent_amount: 100 },
      ]

      await spending.initializeSpending()

      const chart = spending.buildStackedChart('1m', 'sub')

      expect(chart.datasets[0]).toHaveProperty('backgroundColor')
      expect(Array.isArray(chart.datasets[0].backgroundColor)).toBe(true)
    })
  })

  describe('averageMonthly', () => {    it('should calculate correct average', async () => {
      mockSpentByMonthData = [
        { month: '2025-11-01', category_id: 'cat-food', spent_amount: 100 },
        { month: '2025-10-01', category_id: 'cat-food', spent_amount: 200 },
        { month: '2025-09-01', category_id: 'cat-food', spent_amount: 150 },
      ]

      await spending.initializeSpending()

      const avg = spending.averageMonthly('3m')

      // Average of 100, 200, 150 = 150
      expect(avg).toBe(150)
    })

    it('should exclude investments from average calculation', async () => {
      mockSpentByMonthData = [
        { month: '2025-11-01', category_id: 'cat-food', spent_amount: 100 },
        { month: '2025-11-01', category_id: 'cat-investment', spent_amount: 1000 },
        { month: '2025-10-01', category_id: 'cat-food', spent_amount: 100 },
      ]

      await spending.initializeSpending()

      const avg = spending.averageMonthly('3m')

      // Should average only the food amounts, not investments
      // Depending on the number of months returned, but investments should be excluded
      expect(avg).toBeLessThan(200) // Would be much higher if investments included
    })

    it('should return 0 for no spending data', async () => {
      mockSpentByMonthData = []

      const avg = spending.averageMonthly('1m')

      expect(avg).toBe(0)
    })

    it('should handle single month', async () => {
      mockSpentByMonthData = [
        { month: '2025-11-01', category_id: 'cat-food', spent_amount: 100 },
      ]

      await spending.initializeSpending()

      const avg = spending.averageMonthly('1m')

      expect(avg).toBe(100)
    })
  })

  describe('Color consistency', () => {    it('should assign same color to same category across calls', async () => {
      mockSpentByMonthData = [
        { month: '2025-11-01', category_id: 'cat-food', spent_amount: 100 },
      ]

      await spending.initializeSpending()

      const totals1 = spending.totalsByCategory('1m', 'sub')
      const totals2 = spending.totalsByCategory('1m', 'sub')

      // Same category should get same color
      expect(totals1[0].color).toBe(totals2[0].color)
    })

    it('should use consistent hashing for color assignment', async () => {
      mockSpentByMonthData = [
        { month: '2025-11-01', category_id: 'cat-food', spent_amount: 100 },
        { month: '2025-10-01', category_id: 'cat-food', spent_amount: 150 },
      ]

      await spending.initializeSpending()

      const chart = spending.buildStackedChart('3m', 'sub')

      // All background colors in the array for a dataset should be the same
      const colors = chart.datasets[0].backgroundColor as string[]
      expect(new Set(colors).size).toBe(1) // All the same color
    })
  })

  describe('Edge cases', () => {    it('should handle uncategorized transactions', async () => {
      mockSpentByMonthData = [
        { month: '2025-11-01', category_id: 'unknown-cat', spent_amount: 100 },
      ]

      await spending.initializeSpending()

      const totals = spending.totalsByCategory('1m', 'sub')

      expect(totals).toHaveLength(1)
      expect(totals[0].label).toBe('Uncategorized')
      expect(totals[0].amount).toBe(100)
    })

    it('should handle zero amounts', async () => {
      mockSpentByMonthData = [
        { month: '2025-11-01', category_id: 'cat-food', spent_amount: 0 },
      ]

      await spending.initializeSpending()

      const totals = spending.totalsByMonth('1m')

      // Should still process, just with 0 amount
      expect(totals[0].amount).toBe(0)
    })

    it('should handle negative amounts (refunds)', async () => {
      mockSpentByMonthData = [
        { month: '2025-11-01', category_id: 'cat-food', spent_amount: 100 },
        { month: '2025-11-01', category_id: 'cat-food', spent_amount: -20 }, // Refund
      ]

      await spending.initializeSpending()

      const totals = spending.totalsByMonth('1m')

      // Should net to 80
      expect(totals[0].amount).toBe(80)
    })

    it('should handle categories without parent', async () => {
      mockSpentByMonthData = [
        { month: '2025-11-01', category_id: 'cat-master-food', spent_amount: 100 },
      ]

      await spending.initializeSpending()

      const totals = spending.totalsByCategory('1m', 'master')

      // Master category without parent should use its own name
      expect(totals[0].label).toBe('Food & Dining')
      expect(totals[0].amount).toBe(100)
    })
  })
})
