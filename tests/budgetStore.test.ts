/**
 * Tests for budget ledger calculations and state management
 *
 * These tests ensure that:
 * 1. Budget allocation calculations are correct (budgeted, prior carryover, spent, balance)
 * 2. Carryover from previous months works correctly
 * 3. Group subtotals aggregate child categories properly
 * 4. Month navigation maintains state correctly
 * 5. Category visibility filters work (archived categories)
 */

import { describe, it, expect, beforeEach, vi } from 'vitest'
import { setActivePinia, createPinia } from 'pinia'
import { setSupabaseClient, createDefaultSupabaseClient } from './utils/mockSupabaseClient'

// Mock Supabase data
let mockLedgerData: any[] = []
let mockEntriesData: any[] = []
let mockCategoriesData: any[] = []
let mockTransactionsData: any[] = []

const createSupabaseMock = () => {
  const client = createDefaultSupabaseClient()
  client.from = vi.fn((table: string) => {
    if (table === 'budget_ledger') {
      return {
        select: vi.fn(() => ({
          lte: vi.fn(() => ({
            data: mockLedgerData,
            error: null,
          })),
        })),
      }
    }
    if (table === 'budget_entries') {
      return {
        select: vi.fn(() => ({
          eq: vi.fn(() => ({
            data: mockEntriesData,
            error: null,
          })),
        })),
      }
    }
    if (table === 'transactions') {
      return {
        select: vi.fn(() => ({
          not: vi.fn(() => ({
            data: mockTransactionsData,
            error: null,
          })),
        })),
      }
    }
    return {
      select: vi.fn(() => ({ data: [], error: null })),
    }
  }) as any
  return client
}

setSupabaseClient(createSupabaseMock())

// Mock useBudgetCategories
vi.mock('@/composables/useBudgetCategories', () => ({
  useBudgetCategories: () => ({
    categories: { value: mockCategoriesData },
    fetchCategories: vi.fn(async () => mockCategoriesData),
  }),
}))

// Mock appCache
vi.mock('@/utils/appCache', () => ({
  appCacheGet: vi.fn(async () => null),
  appCacheSet: vi.fn(async () => {}),
}))

// Import after mocks
import { useBudgetStore } from '@/stores/budget'

describe('Budget Store - Ledger Calculations', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    mockLedgerData = []
    mockEntriesData = []
    mockCategoriesData = []
    mockTransactionsData = []
    setSupabaseClient(createSupabaseMock())
  })

  describe('budgetForCategory', () => {
    it('should return budgeted amount for a category', async () => {
      const store = useBudgetStore()

      // Set up mock budget entries
      store.entries = [
        { id: '1', category_id: 'cat-food', budgeted_amount: 500, month: '2025-01-01' },
        { id: '2', category_id: 'cat-gas', budgeted_amount: 200, month: '2025-01-01' },
      ] as any

      expect(store.budgetForCategory('cat-food')).toBe(500)
      expect(store.budgetForCategory('cat-gas')).toBe(200)
    })

    it('should return 0 for category without budget entry', () => {
      const store = useBudgetStore()
      store.entries = []

      expect(store.budgetForCategory('cat-unknown')).toBe(0)
    })

    it('should handle null/undefined budgeted_amount', () => {
      const store = useBudgetStore()

      store.entries = [
        { id: '1', category_id: 'cat-food', budgeted_amount: null, month: '2025-01-01' },
      ] as any

      expect(store.budgetForCategory('cat-food')).toBe(0)
    })
  })

  describe('spentForCategory', () => {
    it('should return spent amount from ledger for current month', () => {
      const store = useBudgetStore()
      const monthKey = store.monthKey

      store.ledger = [
        { category_id: 'cat-food', month: monthKey, spent: 350 },
        { category_id: 'cat-gas', month: monthKey, spent: 150 },
      ] as any

      expect(store.spentForCategory('cat-food')).toBe(350)
      expect(store.spentForCategory('cat-gas')).toBe(150)
    })

    it('should return 0 for category not in ledger', () => {
      const store = useBudgetStore()
      store.ledger = []

      expect(store.spentForCategory('cat-food')).toBe(0)
    })

    it('should only match current month', () => {
      vi.setSystemTime(new Date('2025-01-15'))
      const store = useBudgetStore()
      store.setMonth(new Date('2025-01-15'))

      store.ledger = [
        { category_id: 'cat-food', month: '2025-01-01', spent: 350 },
        { category_id: 'cat-food', month: '2024-12-01', spent: 500 }, // Previous month
      ] as any

      // Should return current month's spending (350), not previous (500)
      expect(store.spentForCategory('cat-food')).toBe(350)

      vi.useRealTimers()
    })
  })

  describe('priorForCategory', () => {
    it('should calculate carryover from previous month', () => {
      vi.setSystemTime(new Date('2025-02-15'))
      const store = useBudgetStore()
      store.setMonth(new Date('2025-02-15'))

      // Previous month (January): budgeted 500, prior carry 0, spent 300
      // Carryover = 500 + 0 - 300 = 200
      store.ledger = [
        {
          category_id: 'cat-food',
          month: '2025-01-01',
          budgeted: 500,
          prior_carry: 0,
          spent: 300,
        },
      ] as any

      expect(store.priorForCategory('cat-food')).toBe(200)

      vi.useRealTimers()
    })

    it('should handle multiple previous months correctly', () => {
      vi.setSystemTime(new Date('2025-03-15'))
      const store = useBudgetStore()
      store.setMonth(new Date('2025-03-15'))

      store.ledger = [
        {
          category_id: 'cat-food',
          month: '2025-01-01',
          budgeted: 500,
          prior_carry: 0,
          spent: 300,
        },
        {
          category_id: 'cat-food',
          month: '2025-02-01', // This is the previous month
          budgeted: 600,
          prior_carry: 200,
          spent: 400,
        },
      ] as any

      // Should use February (previous month): 600 + 200 - 400 = 400
      expect(store.priorForCategory('cat-food')).toBe(400)

      vi.useRealTimers()
    })

    it('should return 0 when no previous month data exists', () => {
      vi.setSystemTime(new Date('2025-01-15'))
      const store = useBudgetStore()
      store.setMonth(new Date('2025-01-15'))

      store.ledger = []

      expect(store.priorForCategory('cat-food')).toBe(0)

      vi.useRealTimers()
    })

    it('should handle negative carryover (overspent)', () => {
      vi.setSystemTime(new Date('2025-02-15'))
      const store = useBudgetStore()
      store.setMonth(new Date('2025-02-15'))

      // Previous month: budgeted 500, spent 700
      // Carryover = 500 + 0 - 700 = -200
      store.ledger = [
        {
          category_id: 'cat-food',
          month: '2025-01-01',
          budgeted: 500,
          prior_carry: 0,
          spent: 700,
        },
      ] as any

      expect(store.priorForCategory('cat-food')).toBe(-200)

      vi.useRealTimers()
    })

    it('should handle prior carryover in previous month', () => {
      vi.setSystemTime(new Date('2025-02-15'))
      const store = useBudgetStore()
      store.setMonth(new Date('2025-02-15'))

      // Previous month had prior carry of 100, budgeted 500, spent 300
      // Carryover = 500 + 100 - 300 = 300
      store.ledger = [
        {
          category_id: 'cat-food',
          month: '2025-01-01',
          budgeted: 500,
          prior_carry: 100,
          spent: 300,
        },
      ] as any

      expect(store.priorForCategory('cat-food')).toBe(300)

      vi.useRealTimers()
    })
  })

  describe('balanceForCategory', () => {
    it('should calculate balance as budgeted + prior - spent', () => {
      vi.setSystemTime(new Date('2025-02-15'))
      const store = useBudgetStore()
      store.setMonth(new Date('2025-02-15'))

      // February: budgeted 600, prior carryover 200, spent 400
      // Balance = 600 + 200 - 400 = 400
      store.entries = [
        { id: '1', category_id: 'cat-food', budgeted_amount: 600, month: '2025-02-01' },
      ] as any

      store.ledger = [
        {
          category_id: 'cat-food',
          month: '2025-01-01',
          budgeted: 500,
          prior_carry: 0,
          spent: 300,
        },
        {
          category_id: 'cat-food',
          month: '2025-02-01',
          budgeted: 600,
          prior_carry: 200,
          spent: 400,
          balance: 400,
        },
      ] as any

      expect(store.balanceForCategory('cat-food')).toBe(400)

      vi.useRealTimers()
    })

    it('should compute fallback balance when not in ledger', () => {
      vi.setSystemTime(new Date('2025-02-15'))
      const store = useBudgetStore()
      store.setMonth(new Date('2025-02-15'))

      // Set up budgeted amount
      store.entries = [
        { id: '1', category_id: 'cat-food', budgeted_amount: 600, month: '2025-02-01' },
      ] as any

      // Previous month for carryover
      store.ledger = [
        {
          category_id: 'cat-food',
          month: '2025-01-01',
          budgeted: 500,
          prior_carry: 0,
          spent: 300,
        },
        // Current month NOT in ledger
      ] as any

      // Should compute: budgeted (600) + prior (200) - spent (0) = 800
      expect(store.balanceForCategory('cat-food')).toBe(800)

      vi.useRealTimers()
    })

    it('should handle negative balance (overspent)', () => {
      const store = useBudgetStore()
      const monthKey = store.monthKey

      store.entries = [
        { id: '1', category_id: 'cat-food', budgeted_amount: 500, month: monthKey },
      ] as any

      store.ledger = [
        {
          category_id: 'cat-food',
          month: monthKey,
          budgeted: 500,
          prior_carry: 0,
          spent: 700,
          balance: -200,
        },
      ] as any

      expect(store.balanceForCategory('cat-food')).toBe(-200)
    })

    it('should handle zero budgeted with positive prior', () => {
      vi.setSystemTime(new Date('2025-02-15'))
      const store = useBudgetStore()
      store.setMonth(new Date('2025-02-15'))

      // Zero budget this month, but 200 carryover
      store.entries = []

      store.ledger = [
        {
          category_id: 'cat-food',
          month: '2025-01-01',
          budgeted: 500,
          prior_carry: 0,
          spent: 300,
        },
        {
          category_id: 'cat-food',
          month: '2025-02-01',
          budgeted: 0,
          prior_carry: 200,
          spent: 50,
          balance: 150,
        },
      ] as any

      // Balance = 0 + 200 - 50 = 150
      expect(store.balanceForCategory('cat-food')).toBe(150)

      vi.useRealTimers()
    })
  })

  describe('groupSubtotal', () => {
    beforeEach(() => {
      mockCategoriesData = [
        { id: 'cat-master-food', name: 'Food & Dining', parent_id: null },
        { id: 'cat-groceries', name: 'Groceries', parent_id: 'cat-master-food' },
        { id: 'cat-restaurants', name: 'Restaurants', parent_id: 'cat-master-food' },
      ]
    })

    it('should calculate subtotal across all sub-categories', () => {
      vi.setSystemTime(new Date('2025-01-15'))
      const store = useBudgetStore()
      store.setMonth(new Date('2025-01-15'))

      store.categories = mockCategoriesData

      // Set up budgets
      store.entries = [
        { id: '1', category_id: 'cat-groceries', budgeted_amount: 500, month: '2025-01-01' },
        { id: '2', category_id: 'cat-restaurants', budgeted_amount: 300, month: '2025-01-01' },
      ] as any

      // Set up ledger
      store.ledger = [
        {
          category_id: 'cat-groceries',
          month: '2025-01-01',
          budgeted: 500,
          prior_carry: 0,
          spent: 350,
          balance: 150,
        },
        {
          category_id: 'cat-restaurants',
          month: '2025-01-01',
          budgeted: 300,
          prior_carry: 0,
          spent: 250,
          balance: 50,
        },
      ] as any

      const subtotal = store.groupSubtotal('cat-master-food')

      expect(subtotal.budgeted).toBe(800) // 500 + 300
      expect(subtotal.spent).toBe(600) // 350 + 250
      expect(subtotal.balance).toBe(200) // 150 + 50
      expect(subtotal.prior).toBe(0) // 0 + 0

      vi.useRealTimers()
    })

    it('should handle empty sub-categories', () => {
      const store = useBudgetStore()

      store.categories = [
        { id: 'cat-master-empty', name: 'Empty Master', parent_id: null },
      ]

      const subtotal = store.groupSubtotal('cat-master-empty')

      expect(subtotal.budgeted).toBe(0)
      expect(subtotal.spent).toBe(0)
      expect(subtotal.balance).toBe(0)
      expect(subtotal.prior).toBe(0)
    })

    it('should include prior carryover in subtotal', () => {
      vi.setSystemTime(new Date('2025-02-15'))
      const store = useBudgetStore()
      store.setMonth(new Date('2025-02-15'))

      store.categories = mockCategoriesData

      store.entries = [
        { id: '1', category_id: 'cat-groceries', budgeted_amount: 500, month: '2025-02-01' },
        { id: '2', category_id: 'cat-restaurants', budgeted_amount: 300, month: '2025-02-01' },
      ] as any

      // Previous month data for carryover
      store.ledger = [
        {
          category_id: 'cat-groceries',
          month: '2025-01-01',
          budgeted: 500,
          prior_carry: 0,
          spent: 300,
        },
        {
          category_id: 'cat-restaurants',
          month: '2025-01-01',
          budgeted: 300,
          prior_carry: 0,
          spent: 200,
        },
      ] as any

      const subtotal = store.groupSubtotal('cat-master-food')

      // Prior carryover for groceries: 500 - 300 = 200
      // Prior carryover for restaurants: 300 - 200 = 100
      expect(subtotal.prior).toBe(300) // 200 + 100

      vi.useRealTimers()
    })

    it('should handle negative balances in subtotal', () => {
      const store = useBudgetStore()
      const monthKey = store.monthKey

      store.categories = mockCategoriesData

      store.entries = [
        { id: '1', category_id: 'cat-groceries', budgeted_amount: 500, month: monthKey },
        { id: '2', category_id: 'cat-restaurants', budgeted_amount: 300, month: monthKey },
      ] as any

      store.ledger = [
        {
          category_id: 'cat-groceries',
          month: monthKey,
          budgeted: 500,
          prior_carry: 0,
          spent: 600, // Overspent by 100
          balance: -100,
        },
        {
          category_id: 'cat-restaurants',
          month: monthKey,
          budgeted: 300,
          prior_carry: 0,
          spent: 250,
          balance: 50,
        },
      ] as any

      const subtotal = store.groupSubtotal('cat-master-food')

      expect(subtotal.balance).toBe(-50) // -100 + 50
    })
  })

  describe('Month navigation', () => {
    it('should change selectedMonth when setMonth is called', () => {
      const store = useBudgetStore()

      const newMonth = new Date('2024-12-15')
      store.setMonth(newMonth)

      // Should be normalized to first of month
      expect(store.selectedMonth.getDate()).toBe(1)
      expect(store.selectedMonth.getMonth()).toBe(11) // December
      expect(store.selectedMonth.getFullYear()).toBe(2024)
    })

    it('should navigate to previous month', () => {
      const store = useBudgetStore()
      vi.setSystemTime(new Date('2025-02-15'))

      store.selectedMonth = new Date('2025-02-01')
      store.prevMonth()

      expect(store.selectedMonth.getMonth()).toBe(0) // January
      expect(store.selectedMonth.getFullYear()).toBe(2025)

      vi.useRealTimers()
    })

    it('should navigate to next month', () => {
      const store = useBudgetStore()
      vi.setSystemTime(new Date('2025-01-15'))

      store.selectedMonth = new Date('2025-01-01')
      store.nextMonth()

      expect(store.selectedMonth.getMonth()).toBe(1) // February
      expect(store.selectedMonth.getFullYear()).toBe(2025)

      vi.useRealTimers()
    })

    it('should handle year boundaries in navigation', () => {
      const store = useBudgetStore()

      // Start in January
      store.selectedMonth = new Date('2025-01-01')
      store.prevMonth()

      // Should be December 2024
      expect(store.selectedMonth.getMonth()).toBe(11)
      expect(store.selectedMonth.getFullYear()).toBe(2024)

      // Go forward to January again
      store.nextMonth()

      expect(store.selectedMonth.getMonth()).toBe(0)
      expect(store.selectedMonth.getFullYear()).toBe(2025)
    })

    it('should update monthKey when month changes', () => {
      const store = useBudgetStore()

      store.setMonth(new Date('2025-03-15'))

      expect(store.monthKey).toBe('2025-03-01')
    })
  })

  describe('Category visibility and archiving', () => {
    beforeEach(() => {
      mockCategoriesData = [
        { id: 'cat-active', name: 'Active', parent_id: null, archived_at: null },
        { id: 'cat-archived', name: 'Archived', parent_id: null, archived_at: '2024-12-01' },
      ]
    })

    it('should show active categories in masters list', () => {
      const store = useBudgetStore()

      store.categories = mockCategoriesData

      const masters = store.masters

      expect(masters.find(m => m.id === 'cat-active')).toBeDefined()
    })

    it('should hide archived categories for months after archive date', () => {
      const store = useBudgetStore()
      vi.setSystemTime(new Date('2025-01-15'))

      store.categories = mockCategoriesData
      store.selectedMonth = new Date('2025-01-01')

      const masters = store.masters

      // Archived in Dec 2024, viewing Jan 2025 → should be hidden
      expect(masters.find(m => m.id === 'cat-archived')).toBeUndefined()

      vi.useRealTimers()
    })

    it('should show archived categories for months before or at archive date', () => {
      const store = useBudgetStore()

      store.categories = mockCategoriesData
      store.selectedMonth = new Date('2024-12-01')

      const masters = store.masters

      // Viewing Dec 2024, archived in Dec 2024 → should be visible
      expect(masters.find(m => m.id === 'cat-archived')).toBeDefined()
    })

    it('should show archived categories for months before archive date', () => {
      const store = useBudgetStore()

      store.categories = mockCategoriesData
      store.selectedMonth = new Date('2024-11-01')

      const masters = store.masters

      // Viewing Nov 2024, archived in Dec 2024 → should be visible
      expect(masters.find(m => m.id === 'cat-archived')).toBeDefined()
    })
  })

  describe('Edge cases', () => {
    it('should handle categories with no entries or ledger data', () => {
      const store = useBudgetStore()

      expect(store.budgetForCategory('cat-unknown')).toBe(0)
      expect(store.spentForCategory('cat-unknown')).toBe(0)
      expect(store.priorForCategory('cat-unknown')).toBe(0)
      expect(store.balanceForCategory('cat-unknown')).toBe(0)
    })

    it('should handle null/undefined values in ledger', () => {
      const store = useBudgetStore()
      const monthKey = store.monthKey

      store.ledger = [
        {
          category_id: 'cat-food',
          month: monthKey,
          budgeted: null,
          prior_carry: undefined,
          spent: null,
          balance: undefined,
        },
      ] as any

      // Should treat as 0
      expect(store.spentForCategory('cat-food')).toBe(0)
    })

    it('should handle very large budget amounts', () => {
      const store = useBudgetStore()

      store.entries = [
        { id: '1', category_id: 'cat-big', budgeted_amount: 1000000, month: '2025-01-01' },
      ] as any

      expect(store.budgetForCategory('cat-big')).toBe(1000000)
    })

    it('should handle decimal values correctly', () => {
      const store = useBudgetStore()
      const monthKey = store.monthKey

      store.entries = [
        { id: '1', category_id: 'cat-food', budgeted_amount: 123.45, month: monthKey },
      ] as any

      store.ledger = [
        {
          category_id: 'cat-food',
          month: monthKey,
          budgeted: 123.45,
          prior_carry: 0,
          spent: 56.78,
          balance: 66.67,
        },
      ] as any

      expect(store.budgetForCategory('cat-food')).toBe(123.45)
      expect(store.spentForCategory('cat-food')).toBe(56.78)
    })

    it('should handle lastMonthSpentForCategory correctly', () => {
      vi.setSystemTime(new Date('2025-02-15'))
      const store = useBudgetStore()
      store.setMonth(new Date('2025-02-15'))

      store.ledger = [
        {
          category_id: 'cat-food',
          month: '2025-01-01',
          budgeted: 500,
          prior_carry: 0,
          spent: 350,
        },
      ] as any

      expect(store.lastMonthSpentForCategory('cat-food')).toBe(350)

      vi.useRealTimers()
    })
  })
})
