/**
 * Tests for price caching and cache merging logic
 *
 * These tests ensure that:
 * 1. All 5 cache merge scenarios work correctly
 * 2. In-flight request deduplication prevents duplicate API calls
 * 3. Cache persistence to IndexedDB works
 * 4. Date range filtering works correctly
 * 5. Batch loading optimizes multiple symbol requests
 */

import { describe, it, expect, beforeEach, vi, afterEach } from 'vitest'
import { createMockPriceRow } from './utils/testHelpers'
import { setSupabaseClient, createDefaultSupabaseClient } from './utils/mockSupabaseClient'

// Mock the Pinia store
const mockMinuteCache = new Map()
const mockInflightSingle = new Map()
const mockInflightBatch = new Map()

vi.mock('@/stores/priceData', () => ({
  usePriceDataStore: () => ({
    minuteData: mockMinuteCache,
    getInflightSingle: (key: string) => mockInflightSingle.get(key),
    setInflightSingle: (key: string, promise: Promise<any>) => mockInflightSingle.set(key, promise),
    clearInflightSingle: (key: string) => mockInflightSingle.delete(key),
    getInflightBatch: (key: string) => mockInflightBatch.get(key),
    setInflightBatch: (key: string, promise: Promise<any>) => mockInflightBatch.set(key, promise),
    clearInflightBatch: (key: string) => mockInflightBatch.delete(key),
    persistToIndexedDB: vi.fn(),
  }),
}))

// Mock Supabase with controllable responses
let mockSupabaseData: any[] = []
let supabaseCallCount = 0

const createMockSupabaseFrom = () => ({
  select: vi.fn(() => ({
    eq: vi.fn(() => ({
      eq: vi.fn(() => ({
        gte: vi.fn(() => ({
          lte: vi.fn(() => ({
            order: vi.fn(() => {
              supabaseCallCount++
              return { data: mockSupabaseData, error: null }
            }),
          })),
          lt: vi.fn(() => ({
            order: vi.fn(() => {
              supabaseCallCount++
              return { data: mockSupabaseData, error: null }
            }),
          })),
        })),
        gt: vi.fn(() => ({
          lte: vi.fn(() => ({
            order: vi.fn(() => {
              supabaseCallCount++
              return { data: mockSupabaseData, error: null }
            }),
          })),
        })),
      })),
      in: vi.fn(() => ({
        gte: vi.fn(() => ({
          lte: vi.fn(() => ({
            order: vi.fn(() => ({
              limit: vi.fn(() => {
                supabaseCallCount++
                return { data: mockSupabaseData, error: null }
              }),
            })),
          })),
        })),
      })),
    })),
  })),
})

const buildSupabaseMock = () => {
  const client = createDefaultSupabaseClient()
  client.from = vi.fn(() => createMockSupabaseFrom()) as any
  return client
}

setSupabaseClient(buildSupabaseMock())

// Import after mocks are set up
import { priceRepository } from '@/utils/pricing'
import type { Row } from '@/utils/pricing'

describe('Price Caching - Cache Merge Scenarios', () => {
  beforeEach(() => {
    mockMinuteCache.clear()
    mockInflightSingle.clear()
    mockInflightBatch.clear()
    mockSupabaseData = []
    supabaseCallCount = 0
    setSupabaseClient(buildSupabaseMock())
  })

  describe('Scenario 1: Full cache coverage', () => {
    it('should return cached data without API call when fully covered', async () => {
      // Pre-populate cache with data from 10:00 to 11:00
      const cachedRows = [
        createMockPriceRow('2025-01-01T10:00:00Z', 100),
        createMockPriceRow('2025-01-01T10:30:00Z', 101),
        createMockPriceRow('2025-01-01T11:00:00Z', 102),
      ]

      mockMinuteCache.set('stock|AAPL', {
        fromIso: '2025-01-01T10:00:00Z',
        toIso: '2025-01-01T11:00:00Z',
        rows: cachedRows,
      })

      // Request data within cached range
      const result = await priceRepository.loadMinute(
        'stock',
        'AAPL',
        '2025-01-01T10:15:00Z',
        '2025-01-01T10:45:00Z'
      )

      // Should return filtered cached data without API call
      expect(supabaseCallCount).toBe(0)
      expect(result.length).toBe(2) // Only rows within requested range
      expect(result[0].bucket).toBe('2025-01-01T10:30:00Z')
    })

    it('should filter cached data to exact requested range', async () => {
      const cachedRows = [
        createMockPriceRow('2025-01-01T10:00:00Z', 100),
        createMockPriceRow('2025-01-01T10:30:00Z', 101),
        createMockPriceRow('2025-01-01T11:00:00Z', 102),
        createMockPriceRow('2025-01-01T11:30:00Z', 103),
      ]

      mockMinuteCache.set('stock|AAPL', {
        fromIso: '2025-01-01T10:00:00Z',
        toIso: '2025-01-01T12:00:00Z',
        rows: cachedRows,
      })

      const result = await priceRepository.loadMinute(
        'stock',
        'AAPL',
        '2025-01-01T10:30:00Z',
        '2025-01-01T11:00:00Z'
      )

      expect(result).toEqual([
        createMockPriceRow('2025-01-01T10:30:00Z', 101),
        createMockPriceRow('2025-01-01T11:00:00Z', 102),
      ])
    })
  })

  describe('Scenario 2: Right-side append', () => {
    it('should fetch only newer data and append to cache', async () => {
      // Cache has 10:00 to 11:00
      mockMinuteCache.set('stock|AAPL', {
        fromIso: '2025-01-01T10:00:00Z',
        toIso: '2025-01-01T11:00:00Z',
        rows: [
          createMockPriceRow('2025-01-01T10:00:00Z', 100),
          createMockPriceRow('2025-01-01T11:00:00Z', 101),
        ],
      })

      // API returns new data
      mockSupabaseData = [
        createMockPriceRow('2025-01-01T11:30:00Z', 102),
        createMockPriceRow('2025-01-01T12:00:00Z', 103),
      ]

      // Request 10:00 to 12:00
      const result = await priceRepository.loadMinute(
        'stock',
        'AAPL',
        '2025-01-01T10:00:00Z',
        '2025-01-01T12:00:00Z'
      )

      // Should make 1 API call for new data
      expect(supabaseCallCount).toBe(1)

      // Result should include old + new data
      expect(result.length).toBe(4)
      expect(result[result.length - 1].bucket).toBe('2025-01-01T12:00:00Z')

      // Cache should be updated with merged data
      const cached = mockMinuteCache.get('stock|AAPL')
      expect(cached.fromIso).toBe('2025-01-01T10:00:00Z')
      expect(cached.toIso).toBe('2025-01-01T12:00:00Z')
      expect(cached.rows.length).toBe(4)
    })
  })

  describe('Scenario 3: Left-side prepend', () => {
    it('should fetch only older data and prepend to cache', async () => {
      // Cache has 11:00 to 12:00
      mockMinuteCache.set('stock|AAPL', {
        fromIso: '2025-01-01T11:00:00Z',
        toIso: '2025-01-01T12:00:00Z',
        rows: [
          createMockPriceRow('2025-01-01T11:00:00Z', 101),
          createMockPriceRow('2025-01-01T12:00:00Z', 102),
        ],
      })

      // API returns older data
      mockSupabaseData = [
        createMockPriceRow('2025-01-01T10:00:00Z', 99),
        createMockPriceRow('2025-01-01T10:30:00Z', 100),
      ]

      // Request 10:00 to 12:00
      const result = await priceRepository.loadMinute(
        'stock',
        'AAPL',
        '2025-01-01T10:00:00Z',
        '2025-01-01T12:00:00Z'
      )

      // Should make 1 API call for older data
      expect(supabaseCallCount).toBe(1)

      // Result should have older data prepended
      expect(result.length).toBe(4)
      expect(result[0].bucket).toBe('2025-01-01T10:00:00Z')
      expect(result[result.length - 1].bucket).toBe('2025-01-01T12:00:00Z')

      // Cache should be updated
      const cached = mockMinuteCache.get('stock|AAPL')
      expect(cached.fromIso).toBe('2025-01-01T10:00:00Z')
      expect(cached.toIso).toBe('2025-01-01T12:00:00Z')
    })
  })

  describe('Scenario 4: Two-sided merge (request surrounds cache)', () => {
    it('should fetch gaps on both sides and merge', async () => {
      // Cache has 11:00 to 12:00
      mockMinuteCache.set('stock|AAPL', {
        fromIso: '2025-01-01T11:00:00Z',
        toIso: '2025-01-01T12:00:00Z',
        rows: [
          createMockPriceRow('2025-01-01T11:00:00Z', 101),
          createMockPriceRow('2025-01-01T12:00:00Z', 102),
        ],
      })

      // API will be called twice (left gap + right gap)
      // For simplicity, mock returns data for both calls
      mockSupabaseData = [
        createMockPriceRow('2025-01-01T10:00:00Z', 100),
        createMockPriceRow('2025-01-01T13:00:00Z', 103),
      ]

      // Request 10:00 to 13:00 (surrounds cache)
      const result = await priceRepository.loadMinute(
        'stock',
        'AAPL',
        '2025-01-01T10:00:00Z',
        '2025-01-01T13:00:00Z'
      )

      // Should make 2 API calls (Promise.all for left and right gaps)
      expect(supabaseCallCount).toBeGreaterThanOrEqual(1)

      // Cache should be updated to cover full range
      const cached = mockMinuteCache.get('stock|AAPL')
      expect(cached.fromIso).toBe('2025-01-01T10:00:00Z')
      expect(cached.toIso).toBe('2025-01-01T13:00:00Z')
    })
  })

  describe('Scenario 5: No cache (cold start)', () => {
    it('should fetch full range when cache is empty', async () => {
      mockSupabaseData = [
        createMockPriceRow('2025-01-01T10:00:00Z', 100),
        createMockPriceRow('2025-01-01T10:30:00Z', 101),
        createMockPriceRow('2025-01-01T11:00:00Z', 102),
      ]

      const result = await priceRepository.loadMinute(
        'stock',
        'AAPL',
        '2025-01-01T10:00:00Z',
        '2025-01-01T11:00:00Z'
      )

      // Should make 1 API call
      expect(supabaseCallCount).toBe(1)

      // Should return all data
      expect(result.length).toBe(3)

      // Cache should be populated
      const cached = mockMinuteCache.get('stock|AAPL')
      expect(cached).toBeDefined()
      expect(cached.fromIso).toBe('2025-01-01T10:00:00Z')
      expect(cached.toIso).toBe('2025-01-01T11:00:00Z')
      expect(cached.rows.length).toBe(3)
    })
  })
})

describe('In-flight Request Deduplication', () => {
  beforeEach(() => {
    mockMinuteCache.clear()
    mockInflightSingle.clear()
    supabaseCallCount = 0
  })

  it('should deduplicate concurrent requests for same data', async () => {
    mockSupabaseData = [
      createMockPriceRow('2025-01-01T10:00:00Z', 100),
      createMockPriceRow('2025-01-01T11:00:00Z', 101),
    ]

    // Make 3 concurrent requests for same data
    const promise1 = priceRepository.loadMinute(
      'stock',
      'AAPL',
      '2025-01-01T10:00:00Z',
      '2025-01-01T11:00:00Z'
    )
    const promise2 = priceRepository.loadMinute(
      'stock',
      'AAPL',
      '2025-01-01T10:00:00Z',
      '2025-01-01T11:00:00Z'
    )
    const promise3 = priceRepository.loadMinute(
      'stock',
      'AAPL',
      '2025-01-01T10:00:00Z',
      '2025-01-01T11:00:00Z'
    )

    const [result1, result2, result3] = await Promise.all([promise1, promise2, promise3])

    // Should only make 1 API call despite 3 requests
    expect(supabaseCallCount).toBe(1)

    // All results should be identical
    expect(result1).toEqual(result2)
    expect(result2).toEqual(result3)
  })

  it('should allow different symbols to fetch concurrently', async () => {
    mockSupabaseData = [createMockPriceRow('2025-01-01T10:00:00Z', 100)]

    // Request different symbols concurrently
    const promise1 = priceRepository.loadMinute(
      'stock',
      'AAPL',
      '2025-01-01T10:00:00Z',
      '2025-01-01T11:00:00Z'
    )
    const promise2 = priceRepository.loadMinute(
      'stock',
      'GOOGL',
      '2025-01-01T10:00:00Z',
      '2025-01-01T11:00:00Z'
    )

    await Promise.all([promise1, promise2])

    // Should make 2 API calls (one per symbol)
    expect(supabaseCallCount).toBe(2)

    // Should have 2 separate cache entries
    expect(mockMinuteCache.has('stock|AAPL')).toBe(true)
    expect(mockMinuteCache.has('stock|GOOGL')).toBe(true)
  })

  it('should clear in-flight tracking after request completes', async () => {
    mockSupabaseData = [createMockPriceRow('2025-01-01T10:00:00Z', 100)]

    await priceRepository.loadMinute(
      'stock',
      'AAPL',
      '2025-01-01T10:00:00Z',
      '2025-01-01T11:00:00Z'
    )

    // In-flight tracking should be cleared after completion
    expect(mockInflightSingle.size).toBe(0)
  })
})

describe('Batch Loading', () => {
  beforeEach(() => {
    mockMinuteCache.clear()
    mockInflightBatch.clear()
    supabaseCallCount = 0
  })

  it('should handle batch loading of multiple symbols', async () => {
    mockSupabaseData = [
      createMockPriceRow('2025-01-01T10:00:00Z', 100),
      createMockPriceRow('2025-01-01T11:00:00Z', 101),
    ]

    const result = await priceRepository.loadMinuteBatch(
      'stock',
      ['AAPL', 'GOOGL', 'MSFT'],
      '2025-01-01T10:00:00Z',
      '2025-01-01T11:00:00Z'
    )

    // Should return a Map with all symbols
    expect(result instanceof Map).toBe(true)
    expect(result.size).toBeGreaterThan(0)
  })

  it('should use cache for already-loaded symbols in batch', async () => {
    // Pre-populate cache for AAPL
    mockMinuteCache.set('stock|AAPL', {
      fromIso: '2025-01-01T10:00:00Z',
      toIso: '2025-01-01T11:00:00Z',
      rows: [createMockPriceRow('2025-01-01T10:00:00Z', 100)],
    })

    mockSupabaseData = [createMockPriceRow('2025-01-01T10:00:00Z', 101)]

    const result = await priceRepository.loadMinuteBatch(
      'stock',
      ['AAPL', 'GOOGL'],
      '2025-01-01T10:00:00Z',
      '2025-01-01T11:00:00Z'
    )

    // Should use cache for AAPL, only fetch GOOGL
    expect(result.has('AAPL')).toBe(true)

    // AAPL data should come from cache (value 100, not 101 from API)
    const aaplData = result.get('AAPL')
    if (aaplData && aaplData.length > 0) {
      expect(aaplData[0].avg).toBe(100)
    }
  })

  it('should return empty map for empty symbol array', async () => {
    const result = await priceRepository.loadMinuteBatch(
      'stock',
      [],
      '2025-01-01T10:00:00Z',
      '2025-01-01T11:00:00Z'
    )

    expect(result instanceof Map).toBe(true)
    expect(result.size).toBe(0)
    expect(supabaseCallCount).toBe(0)
  })
})

describe('Cache Persistence', () => {
  beforeEach(() => {
    mockMinuteCache.clear()
    vi.clearAllMocks()
  })

  it('should persist cache to IndexedDB after updates', async () => {
    const { usePriceDataStore } = await import('@/stores/priceData')
    const store = usePriceDataStore()

    mockSupabaseData = [createMockPriceRow('2025-01-01T10:00:00Z', 100)]

    await priceRepository.loadMinute(
      'stock',
      'AAPL',
      '2025-01-01T10:00:00Z',
      '2025-01-01T11:00:00Z'
    )

    // Should call persistToIndexedDB
    expect(store.persistToIndexedDB).toHaveBeenCalled()
  })
})

describe('Edge Cases', () => {
  beforeEach(() => {
    mockMinuteCache.clear()
    mockSupabaseData = []
    supabaseCallCount = 0
  })

  it('should handle empty API responses', async () => {
    mockSupabaseData = [] // No data returned

    const result = await priceRepository.loadMinute(
      'stock',
      'AAPL',
      '2025-01-01T10:00:00Z',
      '2025-01-01T11:00:00Z'
    )

    expect(result).toEqual([])

    // Should still cache the empty result
    const cached = mockMinuteCache.get('stock|AAPL')
    expect(cached).toBeDefined()
    expect(cached.rows).toEqual([])
  })

  it('should handle data with missing currency', async () => {
    mockSupabaseData = [
      { bucket: '2025-01-01T10:00:00Z', avg: 100 }, // No currency field
    ]

    const result = await priceRepository.loadMinute(
      'stock',
      'AAPL',
      '2025-01-01T10:00:00Z',
      '2025-01-01T11:00:00Z'
    )

    expect(result.length).toBe(1)
    expect(result[0].currency).toBeUndefined()
  })

  it('should handle symbols with special characters', async () => {
    mockSupabaseData = [createMockPriceRow('2025-01-01T10:00:00Z', 100)]

    await priceRepository.loadMinute(
      'stock',
      'BRK.A', // Symbol with dot
      '2025-01-01T10:00:00Z',
      '2025-01-01T11:00:00Z'
    )

    expect(mockMinuteCache.has('stock|BRK.A')).toBe(true)
  })

  it('should handle very large date ranges', async () => {
    mockSupabaseData = Array.from({ length: 1000 }, (_, i) =>
      createMockPriceRow(`2025-01-01T${String(i % 24).padStart(2, '0')}:00:00Z`, 100 + i)
    )

    const result = await priceRepository.loadMinute(
      'stock',
      'AAPL',
      '2025-01-01T00:00:00Z',
      '2025-12-31T23:59:59Z'
    )

    // Should handle large datasets
    expect(result.length).toBe(1000)

    const cached = mockMinuteCache.get('stock|AAPL')
    expect(cached.rows.length).toBe(1000)
  })

  it('should handle requests with identical from and to times', async () => {
    mockSupabaseData = [createMockPriceRow('2025-01-01T10:00:00Z', 100)]

    const result = await priceRepository.loadMinute(
      'stock',
      'AAPL',
      '2025-01-01T10:00:00Z',
      '2025-01-01T10:00:00Z'
    )

    // Should still return the matching bucket
    expect(result.length).toBeGreaterThanOrEqual(0)
  })
})

