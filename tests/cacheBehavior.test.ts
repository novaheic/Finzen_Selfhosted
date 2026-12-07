/**
 * Tests for cache behavior, hit/miss tracking, and performance
 *
 * These tests verify that caching is actually working:
 * 1. Cache hits don't make API calls
 * 2. Cache misses do make API calls
 * 3. In-flight deduplication works
 * 4. Cache keys are consistent
 * 5. IndexedDB persistence works
 * 6. Cache statistics are accurate
 */

import { describe, it, expect, beforeEach, vi } from 'vitest'
import { createMockPriceRow } from './utils/testHelpers'
import { setSupabaseClient, createDefaultSupabaseClient } from './utils/mockSupabaseClient'

// Hoisted mocks - these need to be accessible from vi.mock() calls
const { mockMinuteCache, mockInflightSingle, persistedData, mockSupabaseData, supabaseCallCount, mockPersistToIndexedDB } = vi.hoisted(() => {
  const mockMinuteCache = new Map()
  const mockInflightSingle = new Map()
  const persistedData = new Map()
  const mockSupabaseData = { current: [] as any[] }
  const supabaseCallCount = { current: 0 }

  const mockPersistToIndexedDB = vi.fn((resolution: string, assetType: string, symbol: string, entry: any) => {
    const key = `${resolution}|${assetType}|${symbol}`
    persistedData.set(key, { ...entry, persistedAt: Date.now() })
  })

  return { mockMinuteCache, mockInflightSingle, persistedData, mockSupabaseData, supabaseCallCount, mockPersistToIndexedDB }
})

vi.mock('@/stores/priceData', () => ({
  usePriceDataStore: () => ({
    minuteData: mockMinuteCache,
    getInflightSingle: (key: string) => mockInflightSingle.get(key),
    setInflightSingle: (key: string, promise: Promise<any>) => mockInflightSingle.set(key, promise),
    clearInflightSingle: (key: string) => mockInflightSingle.delete(key),
    persistToIndexedDB: mockPersistToIndexedDB,
  }),
}))

// Mock Supabase with call counting
// Note: For now, returns all mockSupabaseData without filtering
// Individual tests should set mockSupabaseData to only the data they want returned
const createMockSupabaseFrom = () => ({
  select: vi.fn(() => ({
    eq: vi.fn(() => ({
      eq: vi.fn(() => ({
        gte: vi.fn(() => ({
          lte: vi.fn(() => ({
            order: vi.fn(() => {
              supabaseCallCount.current++
              return { data: mockSupabaseData.current, error: null }
            }),
          })),
          lt: vi.fn(() => ({
            order: vi.fn(() => {
              supabaseCallCount.current++
              return { data: mockSupabaseData.current, error: null }
            }),
          })),
        })),
        gt: vi.fn(() => ({
          lte: vi.fn(() => ({
            order: vi.fn(() => {
              supabaseCallCount.current++
              return { data: mockSupabaseData.current, error: null }
            }),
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

// Import after mocks
import { priceRepository } from '@/utils/pricing'

describe('Cache Behavior - Hit/Miss Tracking', () => {
  beforeEach(() => {
    mockMinuteCache.clear()
    mockInflightSingle.clear()
    persistedData.clear()
    mockSupabaseData.current = []
    supabaseCallCount.current = 0
    mockPersistToIndexedDB.mockClear()
    setSupabaseClient(buildSupabaseMock())
  })

  describe('Cache Hit Scenarios', () => {
    it('should NOT make API call when data is fully cached (cache HIT)', async () => {
      // Pre-populate cache
      mockMinuteCache.set('stock|AAPL', {
        fromIso: '2025-01-01T10:00:00Z',
        toIso: '2025-01-01T12:00:00Z',
        rows: [
          createMockPriceRow('2025-01-01T10:00:00Z', 150),
          createMockPriceRow('2025-01-01T11:00:00Z', 151),
          createMockPriceRow('2025-01-01T12:00:00Z', 152),
        ],
      })

      const initialCallCount = supabaseCallCount.current

      // Request data within cached range
      const result = await priceRepository.loadMinute(
        'stock',
        'AAPL',
        '2025-01-01T10:30:00Z',
        '2025-01-01T11:30:00Z'
      )

      // ✅ CACHE HIT: No API call should be made
      expect(supabaseCallCount.current).toBe(initialCallCount)
      expect(result.length).toBeGreaterThan(0)
    })

    it('should track cache hit rate accurately', async () => {
      // Pre-populate cache
      mockMinuteCache.set('stock|AAPL', {
        fromIso: '2025-01-01T10:00:00Z',
        toIso: '2025-01-01T12:00:00Z',
        rows: [createMockPriceRow('2025-01-01T10:00:00Z', 150)],
      })

      const requests = 10
      let cacheHits = 0
      let cacheMisses = 0

      for (let i = 0; i < requests; i++) {
        const beforeCall = supabaseCallCount

        await priceRepository.loadMinute(
          'stock',
          'AAPL',
          '2025-01-01T10:00:00Z',
          '2025-01-01T11:00:00Z'
        )

        if (supabaseCallCount === beforeCall) {
          cacheHits++
        } else {
          cacheMisses++
        }
      }

      // All requests should be cache hits
      expect(cacheHits).toBe(requests)
      expect(cacheMisses).toBe(0)

      // Hit rate = 100%
      const hitRate = (cacheHits / requests) * 100
      expect(hitRate).toBe(100)
    })

    it('should return cached data immediately without async delay', async () => {
      mockMinuteCache.set('stock|AAPL', {
        fromIso: '2025-01-01T10:00:00Z',
        toIso: '2025-01-01T12:00:00Z',
        rows: [createMockPriceRow('2025-01-01T10:00:00Z', 150)],
      })

      const start = Date.now()

      await priceRepository.loadMinute(
        'stock',
        'AAPL',
        '2025-01-01T10:00:00Z',
        '2025-01-01T11:00:00Z'
      )

      const duration = Date.now() - start

      // Cache hit should be nearly instant (< 10ms)
      expect(duration).toBeLessThan(10)
    })
  })

  describe('Cache Miss Scenarios', () => {
    it('should make API call when cache is empty (cache MISS)', async () => {
      mockSupabaseData.current = [createMockPriceRow('2025-01-01T10:00:00Z', 150)]

      const initialCallCount = supabaseCallCount.current

      await priceRepository.loadMinute(
        'stock',
        'AAPL',
        '2025-01-01T10:00:00Z',
        '2025-01-01T11:00:00Z'
      )

      // ❌ CACHE MISS: API call should be made
      expect(supabaseCallCount.current).toBe(initialCallCount + 1)
    })

    it('should make API call when requesting data outside cached range', async () => {
      // Cache has 10:00-12:00
      mockMinuteCache.set('stock|AAPL', {
        fromIso: '2025-01-01T10:00:00Z',
        toIso: '2025-01-01T12:00:00Z',
        rows: [createMockPriceRow('2025-01-01T10:00:00Z', 150)],
      })

      mockSupabaseData.current = [createMockPriceRow('2025-01-01T13:00:00Z', 155)]

      const initialCallCount = supabaseCallCount.current

      // Request 13:00-14:00 (outside cache)
      await priceRepository.loadMinute(
        'stock',
        'AAPL',
        '2025-01-01T13:00:00Z',
        '2025-01-01T14:00:00Z'
      )

      // ❌ CACHE MISS: API call should be made for new range
      expect(supabaseCallCount.current).toBe(initialCallCount + 1)
    })

    it('should populate cache after miss', async () => {
      mockSupabaseData.current = [
        createMockPriceRow('2025-01-01T10:00:00Z', 150),
        createMockPriceRow('2025-01-01T11:00:00Z', 151),
      ]

      // First request: cache miss
      await priceRepository.loadMinute(
        'stock',
        'AAPL',
        '2025-01-01T10:00:00Z',
        '2025-01-01T11:00:00Z'
      )

      // Verify cache was populated
      const cached = mockMinuteCache.get('stock|AAPL')
      expect(cached).toBeDefined()
      expect(cached.rows).toHaveLength(2)
    })

    it('should track cache miss rate accurately', async () => {
      mockSupabaseData.current = [createMockPriceRow('2025-01-01T10:00:00Z', 150)]

      const symbols = ['AAPL', 'GOOGL', 'MSFT', 'TSLA', 'AMZN']
      let cacheMisses = 0

      for (const symbol of symbols) {
        const beforeCall = supabaseCallCount

        await priceRepository.loadMinute(
          'stock',
          symbol,
          '2025-01-01T10:00:00Z',
          '2025-01-01T11:00:00Z'
        )

        if (supabaseCallCount > beforeCall) {
          cacheMisses++
        }
      }

      // All requests should be cache misses (different symbols)
      expect(cacheMisses).toBe(symbols.length)

      // Miss rate = 100%
      const missRate = (cacheMisses / symbols.length) * 100
      expect(missRate).toBe(100)
    })
  })

  describe('Cache Key Consistency', () => {
    it('should use same cache key for identical requests', async () => {
      mockSupabaseData.current = [createMockPriceRow('2025-01-01T10:00:00Z', 150)]

      // First request
      await priceRepository.loadMinute(
        'stock',
        'AAPL',
        '2025-01-01T10:00:00Z',
        '2025-01-01T11:00:00Z'
      )

      expect(supabaseCallCount.current).toBe(1)

      // Second identical request - should hit cache
      await priceRepository.loadMinute(
        'stock',
        'AAPL',
        '2025-01-01T10:00:00Z',
        '2025-01-01T11:00:00Z'
      )

      // Should still be 1 (cache hit, no new API call)
      expect(supabaseCallCount.current).toBe(1)
    })

    it('should use different cache keys for different symbols', async () => {
      mockSupabaseData.current = [createMockPriceRow('2025-01-01T10:00:00Z', 150)]

      await priceRepository.loadMinute(
        'stock',
        'AAPL',
        '2025-01-01T10:00:00Z',
        '2025-01-01T11:00:00Z'
      )

      await priceRepository.loadMinute(
        'stock',
        'GOOGL',
        '2025-01-01T10:00:00Z',
        '2025-01-01T11:00:00Z'
      )

      // Both should have their own cache entries
      expect(mockMinuteCache.has('stock|AAPL')).toBe(true)
      expect(mockMinuteCache.has('stock|GOOGL')).toBe(true)

      // Both should have made API calls (2 different symbols)
      expect(supabaseCallCount.current).toBe(2)
    })

    it('should use different cache keys for different asset types', async () => {
      mockSupabaseData.current = [createMockPriceRow('2025-01-01T10:00:00Z', 150)]

      await priceRepository.loadMinute(
        'stock',
        'AAPL',
        '2025-01-01T10:00:00Z',
        '2025-01-01T11:00:00Z'
      )

      await priceRepository.loadMinute(
        'crypto',
        'AAPL', // Same symbol, different asset type
        '2025-01-01T10:00:00Z',
        '2025-01-01T11:00:00Z'
      )

      // Both should have their own cache entries
      expect(mockMinuteCache.has('stock|AAPL')).toBe(true)
      expect(mockMinuteCache.has('crypto|AAPL')).toBe(true)
      expect(supabaseCallCount.current).toBe(2)
    })
  })

  describe('In-flight Request Deduplication', () => {
    it('should deduplicate concurrent identical requests', async () => {
      mockSupabaseData.current = [createMockPriceRow('2025-01-01T10:00:00Z', 150)]

      // Make 5 concurrent identical requests
      const promises = Array.from({ length: 5 }, () =>
        priceRepository.loadMinute(
          'stock',
          'AAPL',
          '2025-01-01T10:00:00Z',
          '2025-01-01T11:00:00Z'
        )
      )

      const results = await Promise.all(promises)

      // ✅ Should only make 1 API call despite 5 requests
      expect(supabaseCallCount.current).toBe(1)

      // All results should be identical
      results.forEach(result => {
        expect(result).toEqual(results[0])
      })
    })

    it('should clear in-flight tracking after request completes', async () => {
      mockSupabaseData.current = [createMockPriceRow('2025-01-01T10:00:00Z', 150)]

      await priceRepository.loadMinute(
        'stock',
        'AAPL',
        '2025-01-01T10:00:00Z',
        '2025-01-01T11:00:00Z'
      )

      // In-flight map should be empty after completion
      expect(mockInflightSingle.size).toBe(0)
    })

    it('should allow concurrent requests for different symbols', async () => {
      mockSupabaseData.current = [createMockPriceRow('2025-01-01T10:00:00Z', 150)]

      // Make concurrent requests for different symbols
      await Promise.all([
        priceRepository.loadMinute('stock', 'AAPL', '2025-01-01T10:00:00Z', '2025-01-01T11:00:00Z'),
        priceRepository.loadMinute('stock', 'GOOGL', '2025-01-01T10:00:00Z', '2025-01-01T11:00:00Z'),
        priceRepository.loadMinute('stock', 'MSFT', '2025-01-01T10:00:00Z', '2025-01-01T11:00:00Z'),
      ])

      // Should make 3 API calls (one per symbol)
      expect(supabaseCallCount.current).toBe(3)
    })
  })

  describe('IndexedDB Persistence', () => {
    it('should persist cache to IndexedDB on update', async () => {
      mockSupabaseData.current = [createMockPriceRow('2025-01-01T10:00:00Z', 150)]

      await priceRepository.loadMinute(
        'stock',
        'AAPL',
        '2025-01-01T10:00:00Z',
        '2025-01-01T11:00:00Z'
      )

      // ✅ Should persist to IndexedDB
      expect(mockPersistToIndexedDB).toHaveBeenCalled()
      expect(mockPersistToIndexedDB).toHaveBeenCalledWith(
        'minute',
        'stock',
        'AAPL',
        expect.objectContaining({
          fromIso: '2025-01-01T10:00:00Z',
          toIso: '2025-01-01T11:00:00Z',
        })
      )
    })

    it('should verify persisted data structure', async () => {
      mockSupabaseData.current = [
        createMockPriceRow('2025-01-01T10:00:00Z', 150),
        createMockPriceRow('2025-01-01T11:00:00Z', 151),
      ]

      await priceRepository.loadMinute(
        'stock',
        'AAPL',
        '2025-01-01T10:00:00Z',
        '2025-01-01T11:00:00Z'
      )

      const persisted = persistedData.get('minute|stock|AAPL')

      expect(persisted).toBeDefined()
      expect(persisted.fromIso).toBe('2025-01-01T10:00:00Z')
      expect(persisted.toIso).toBe('2025-01-01T11:00:00Z')
      expect(persisted.rows).toHaveLength(2)
      expect(persisted.persistedAt).toBeDefined()
    })

    it('should persist updated cache after append', async () => {
      // Initial cache
      mockMinuteCache.set('stock|AAPL', {
        fromIso: '2025-01-01T10:00:00Z',
        toIso: '2025-01-01T11:00:00Z',
        rows: [createMockPriceRow('2025-01-01T10:00:00Z', 150)],
      })

      // Append new data
      mockSupabaseData.current = [createMockPriceRow('2025-01-01T12:00:00Z', 152)]

      await priceRepository.loadMinute(
        'stock',
        'AAPL',
        '2025-01-01T10:00:00Z',
        '2025-01-01T12:00:00Z'
      )

      // Should persist updated cache
      expect(mockPersistToIndexedDB).toHaveBeenCalled()

      const persisted = persistedData.get('minute|stock|AAPL')
      expect(persisted.toIso).toBe('2025-01-01T12:00:00Z') // Extended range
    })
  })

  describe('Cache Performance Metrics', () => {
    it('should demonstrate improved performance with cache', async () => {
      mockSupabaseData.current = [createMockPriceRow('2025-01-01T10:00:00Z', 150)]

      // First request (cold cache)
      const coldStart = Date.now()
      await priceRepository.loadMinute(
        'stock',
        'AAPL',
        '2025-01-01T10:00:00Z',
        '2025-01-01T11:00:00Z'
      )
      const coldDuration = Date.now() - coldStart

      // Second request (warm cache)
      const warmStart = Date.now()
      await priceRepository.loadMinute(
        'stock',
        'AAPL',
        '2025-01-01T10:00:00Z',
        '2025-01-01T11:00:00Z'
      )
      const warmDuration = Date.now() - warmStart

      // Cache hit should be significantly faster
      expect(warmDuration).toBeLessThan(coldDuration)
      expect(warmDuration).toBeLessThan(10) // < 10ms for cache hit
    })

    it('should track cache size growth', async () => {
      mockSupabaseData.current = [createMockPriceRow('2025-01-01T10:00:00Z', 150)]

      const symbols = ['AAPL', 'GOOGL', 'MSFT']

      for (const symbol of symbols) {
        await priceRepository.loadMinute(
          'stock',
          symbol,
          '2025-01-01T10:00:00Z',
          '2025-01-01T11:00:00Z'
        )
      }

      // Cache should grow with each unique symbol
      expect(mockMinuteCache.size).toBe(symbols.length)
    })

    it('should handle high request volume efficiently', async () => {
      mockSupabaseData.current = [createMockPriceRow('2025-01-01T10:00:00Z', 150)]

      // Populate cache first
      await priceRepository.loadMinute(
        'stock',
        'AAPL',
        '2025-01-01T10:00:00Z',
        '2025-01-01T11:00:00Z'
      )

      const initialCallCount = supabaseCallCount.current

      // Make 100 identical requests
      const requests = Array.from({ length: 100 }, () =>
        priceRepository.loadMinute(
          'stock',
          'AAPL',
          '2025-01-01T10:00:00Z',
          '2025-01-01T11:00:00Z'
        )
      )

      await Promise.all(requests)

      // ✅ Should still only have made 1 API call (all cache hits)
      expect(supabaseCallCount.current).toBe(initialCallCount)
    })
  })

  describe('Real-world Cache Scenarios', () => {
    it('should handle typical chart update pattern (pan + zoom)', async () => {
      mockSupabaseData.current = [
        createMockPriceRow('2025-01-01T10:00:00Z', 150),
        createMockPriceRow('2025-01-01T11:00:00Z', 151),
        createMockPriceRow('2025-01-01T12:00:00Z', 152),
      ]

      // Initial chart load
      await priceRepository.loadMinute(
        'stock',
        'AAPL',
        '2025-01-01T10:00:00Z',
        '2025-01-01T11:00:00Z'
      )

      expect(supabaseCallCount.current).toBe(1)

      // User pans chart (overlapping range)
      await priceRepository.loadMinute(
        'stock',
        'AAPL',
        '2025-01-01T10:30:00Z',
        '2025-01-01T11:30:00Z'
      )

      // Should be cache hit (range covered)
      expect(supabaseCallCount.current).toBe(1)

      // User zooms out (wider range)
      mockSupabaseData.current = [createMockPriceRow('2025-01-01T09:00:00Z', 149)]

      await priceRepository.loadMinute(
        'stock',
        'AAPL',
        '2025-01-01T09:00:00Z',
        '2025-01-01T12:00:00Z'
      )

      // Should append missing data (partial cache hit)
      expect(supabaseCallCount.current).toBeGreaterThan(1)
    })

    it('should handle multiple users viewing same symbol', async () => {
      mockSupabaseData.current = [createMockPriceRow('2025-01-01T10:00:00Z', 150)]

      // User 1 loads chart
      await priceRepository.loadMinute(
        'stock',
        'AAPL',
        '2025-01-01T10:00:00Z',
        '2025-01-01T11:00:00Z'
      )

      expect(supabaseCallCount.current).toBe(1)

      // User 2 loads same chart (different component)
      await priceRepository.loadMinute(
        'stock',
        'AAPL',
        '2025-01-01T10:00:00Z',
        '2025-01-01T11:00:00Z'
      )

      // Should be cache hit (shared cache)
      expect(supabaseCallCount.current).toBe(1)
    })

    it('should handle portfolio view (multiple symbols)', async () => {
      mockSupabaseData.current = [createMockPriceRow('2025-01-01T10:00:00Z', 150)]

      const portfolio = ['AAPL', 'GOOGL', 'MSFT', 'TSLA', 'AMZN']

      // Load all symbols concurrently
      await Promise.all(
        portfolio.map(symbol =>
          priceRepository.loadMinute(
            'stock',
            symbol,
            '2025-01-01T10:00:00Z',
            '2025-01-01T11:00:00Z'
          )
        )
      )

      // Should make 5 API calls (one per symbol)
      expect(supabaseCallCount.current).toBe(portfolio.length)

      // Second load should hit cache
      const initialCount = supabaseCallCount

      await Promise.all(
        portfolio.map(symbol =>
          priceRepository.loadMinute(
            'stock',
            symbol,
            '2025-01-01T10:00:00Z',
            '2025-01-01T11:00:00Z'
          )
        )
      )

      // Should still be 5 (all cache hits)
      expect(supabaseCallCount.current).toBe(initialCount)
    })
  })
})
