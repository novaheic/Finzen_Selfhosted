/**
 * Tests for time range normalization utilities
 *
 * These tests ensure that:
 * 1. Timestamps are correctly rounded to resolution boundaries
 * 2. Cache keys are consistent across multiple calls
 * 3. All time ranges return correct resolutions and date calculations
 */

import { describe, it, expect } from 'vitest'
import {
  normalizeToMinute,
  normalizeTo10Minute,
  normalizeToHour,
  normalizeToDay,
  normalizeToDayUTC,
  getNormalizedRange,
  isNormalizedToMinute,
  isNormalizedTo10Minute,
  isNormalizedToHour,
  type RealtimeRange,
} from '@/utils/timeRanges'
import { createDate } from './utils/testHelpers'

describe('Time Normalization Functions', () => {
  describe('normalizeToMinute', () => {
    it('should round down to nearest minute boundary', () => {
      const input = createDate('2025-10-10T14:21:37.456Z')
      const result = normalizeToMinute(input)

      expect(result.toISOString()).toBe('2025-10-10T14:21:00.000Z')
      expect(result.getSeconds()).toBe(0)
      expect(result.getMilliseconds()).toBe(0)
    })

    it('should handle dates already at minute boundary', () => {
      const input = createDate('2025-10-10T14:21:00.000Z')
      const result = normalizeToMinute(input)

      expect(result.toISOString()).toBe('2025-10-10T14:21:00.000Z')
    })

    it('should handle midnight times', () => {
      const input = createDate('2025-10-10T00:00:37.456Z')
      const result = normalizeToMinute(input)

      expect(result.toISOString()).toBe('2025-10-10T00:00:00.000Z')
    })

    it('should handle end-of-day times', () => {
      const input = createDate('2025-10-10T23:59:59.999Z')
      const result = normalizeToMinute(input)

      expect(result.toISOString()).toBe('2025-10-10T23:59:00.000Z')
    })
  })

  describe('normalizeTo10Minute', () => {
    it('should round down to nearest 10-minute boundary', () => {
      const input = createDate('2025-10-10T14:27:37.456Z')
      const result = normalizeTo10Minute(input)

      expect(result.toISOString()).toBe('2025-10-10T14:20:00.000Z')
    })

    it('should handle :00 minute', () => {
      const input = createDate('2025-10-10T14:05:37.456Z')
      const result = normalizeTo10Minute(input)

      expect(result.toISOString()).toBe('2025-10-10T14:00:00.000Z')
    })

    it('should handle :30 minute', () => {
      const input = createDate('2025-10-10T14:35:37.456Z')
      const result = normalizeTo10Minute(input)

      expect(result.toISOString()).toBe('2025-10-10T14:30:00.000Z')
    })

    it('should handle :50 minute', () => {
      const input = createDate('2025-10-10T14:59:37.456Z')
      const result = normalizeTo10Minute(input)

      expect(result.toISOString()).toBe('2025-10-10T14:50:00.000Z')
    })

    it('should handle dates already at 10-minute boundary', () => {
      const input = createDate('2025-10-10T14:20:00.000Z')
      const result = normalizeTo10Minute(input)

      expect(result.toISOString()).toBe('2025-10-10T14:20:00.000Z')
    })
  })

  describe('normalizeToHour', () => {
    it('should round down to nearest hour boundary', () => {
      const input = createDate('2025-10-10T14:21:37.456Z')
      const result = normalizeToHour(input)

      expect(result.toISOString()).toBe('2025-10-10T14:00:00.000Z')
      expect(result.getMinutes()).toBe(0)
      expect(result.getSeconds()).toBe(0)
      expect(result.getMilliseconds()).toBe(0)
    })

    it('should handle dates already at hour boundary', () => {
      const input = createDate('2025-10-10T14:00:00.000Z')
      const result = normalizeToHour(input)

      expect(result.toISOString()).toBe('2025-10-10T14:00:00.000Z')
    })

    it('should handle midnight', () => {
      const input = createDate('2025-10-10T00:37:12.456Z')
      const result = normalizeToHour(input)

      expect(result.toISOString()).toBe('2025-10-10T00:00:00.000Z')
    })

    it('should handle end-of-day', () => {
      const input = createDate('2025-10-10T23:59:59.999Z')
      const result = normalizeToHour(input)

      expect(result.toISOString()).toBe('2025-10-10T23:00:00.000Z')
    })
  })

  describe('normalizeToDay', () => {
    it('should round down to start of day in local timezone', () => {
      const input = createDate('2025-10-10T14:21:37.456Z')
      const result = normalizeToDay(input)

      expect(result.getHours()).toBe(0)
      expect(result.getMinutes()).toBe(0)
      expect(result.getSeconds()).toBe(0)
      expect(result.getMilliseconds()).toBe(0)
    })

    it('should handle dates already at day boundary', () => {
      const input = new Date(2025, 9, 10, 0, 0, 0, 0) // Oct 10, 2025 midnight local
      const result = normalizeToDay(input)

      expect(result.getTime()).toBe(input.getTime())
    })
  })

  describe('normalizeToDayUTC', () => {
    it('should round down to start of day in UTC', () => {
      const input = createDate('2025-10-10T14:21:37.456Z')
      const result = normalizeToDayUTC(input)

      expect(result.toISOString()).toBe('2025-10-10T00:00:00.000Z')
      expect(result.getUTCHours()).toBe(0)
      expect(result.getUTCMinutes()).toBe(0)
      expect(result.getUTCSeconds()).toBe(0)
      expect(result.getUTCMilliseconds()).toBe(0)
    })

    it('should handle dates already at UTC day boundary', () => {
      const input = createDate('2025-10-10T00:00:00.000Z')
      const result = normalizeToDayUTC(input)

      expect(result.toISOString()).toBe('2025-10-10T00:00:00.000Z')
    })

    it('should handle end-of-day times', () => {
      const input = createDate('2025-10-10T23:59:59.999Z')
      const result = normalizeToDayUTC(input)

      expect(result.toISOString()).toBe('2025-10-10T00:00:00.000Z')
    })
  })
})

describe('Normalization Validation Functions', () => {
  describe('isNormalizedToMinute', () => {
    it('should return true for minute-normalized dates', () => {
      const date = createDate('2025-10-10T14:21:00.000Z')
      expect(isNormalizedToMinute(date)).toBe(true)
    })

    it('should return false for dates with seconds', () => {
      const date = createDate('2025-10-10T14:21:37.000Z')
      expect(isNormalizedToMinute(date)).toBe(false)
    })

    it('should return false for dates with milliseconds', () => {
      const date = createDate('2025-10-10T14:21:00.456Z')
      expect(isNormalizedToMinute(date)).toBe(false)
    })
  })

  describe('isNormalizedTo10Minute', () => {
    it('should return true for 10-minute-normalized dates', () => {
      const date = createDate('2025-10-10T14:20:00.000Z')
      expect(isNormalizedTo10Minute(date)).toBe(true)
    })

    it('should return false for non-10-minute boundaries', () => {
      const date = createDate('2025-10-10T14:25:00.000Z')
      expect(isNormalizedTo10Minute(date)).toBe(false)
    })

    it('should return false for dates with seconds', () => {
      const date = createDate('2025-10-10T14:20:37.000Z')
      expect(isNormalizedTo10Minute(date)).toBe(false)
    })

    it('should handle :00, :10, :20, :30, :40, :50', () => {
      expect(isNormalizedTo10Minute(createDate('2025-10-10T14:00:00.000Z'))).toBe(true)
      expect(isNormalizedTo10Minute(createDate('2025-10-10T14:10:00.000Z'))).toBe(true)
      expect(isNormalizedTo10Minute(createDate('2025-10-10T14:20:00.000Z'))).toBe(true)
      expect(isNormalizedTo10Minute(createDate('2025-10-10T14:30:00.000Z'))).toBe(true)
      expect(isNormalizedTo10Minute(createDate('2025-10-10T14:40:00.000Z'))).toBe(true)
      expect(isNormalizedTo10Minute(createDate('2025-10-10T14:50:00.000Z'))).toBe(true)
    })
  })

  describe('isNormalizedToHour', () => {
    it('should return true for hour-normalized dates', () => {
      const date = createDate('2025-10-10T14:00:00.000Z')
      expect(isNormalizedToHour(date)).toBe(true)
    })

    it('should return false for dates with minutes', () => {
      const date = createDate('2025-10-10T14:21:00.000Z')
      expect(isNormalizedToHour(date)).toBe(false)
    })

    it('should return false for dates with seconds', () => {
      const date = createDate('2025-10-10T14:00:37.000Z')
      expect(isNormalizedToHour(date)).toBe(false)
    })
  })
})

describe('getNormalizedRange', () => {
  const referenceTime = createDate('2025-10-10T14:27:37.456Z')

  describe('1H range', () => {
    it('should return minute resolution and correct time range', () => {
      const result = getNormalizedRange('1H', referenceTime)

      expect(result.resolution).toBe('1m')
      expect(result.toIso).toBe('2025-10-10T14:27:00.000Z') // normalized to minute
      expect(result.fromIso).toBe('2025-10-10T13:27:00.000Z') // 60 minutes ago
      expect(isNormalizedToMinute(result.to)).toBe(true)
      expect(isNormalizedToMinute(result.from)).toBe(true)
    })

    it('should ensure cache key consistency across similar times', () => {
      const time1 = createDate('2025-10-10T14:27:37.123Z')
      const time2 = createDate('2025-10-10T14:27:37.999Z')

      const result1 = getNormalizedRange('1H', time1)
      const result2 = getNormalizedRange('1H', time2)

      // Both should normalize to the same minute
      expect(result1.toIso).toBe(result2.toIso)
      expect(result1.fromIso).toBe(result2.fromIso)
    })
  })

  describe('1D range', () => {
    it('should return 10-minute resolution and correct time range', () => {
      const result = getNormalizedRange('1D', referenceTime)

      expect(result.resolution).toBe('10m')
      expect(result.toIso).toBe('2025-10-10T14:20:00.000Z') // normalized to 10-minute
      expect(isNormalizedTo10Minute(result.to)).toBe(true)
      expect(isNormalizedTo10Minute(result.from)).toBe(true)

      // Should be 24 hours apart
      const diff = (result.to.getTime() - result.from.getTime()) / (1000 * 60 * 60)
      expect(diff).toBe(24)
    })
  })

  describe('1W range', () => {
    it('should return hourly resolution and correct time range', () => {
      const result = getNormalizedRange('1W', referenceTime)

      expect(result.resolution).toBe('1h')
      expect(result.toIso).toBe('2025-10-10T14:00:00.000Z') // normalized to hour
      expect(isNormalizedToHour(result.to)).toBe(true)

      // Should be approximately 7-8 days apart (DST variations)
      const diff = (result.to.getTime() - result.from.getTime()) / (1000 * 60 * 60 * 24)
      expect(diff).toBeCloseTo(8, 0)
    })
  })

  describe('1M range', () => {
    it('should return 4-hour resolution and correct time range', () => {
      const result = getNormalizedRange('1M', referenceTime)

      expect(result.resolution).toBe('4h')

      // Should be normalized to 4-hour boundary
      const hours = result.to.getHours()
      expect(hours % 4).toBe(0)
      expect(isNormalizedToHour(result.to)).toBe(true)

      // Should be approximately 30-31 days apart (DST variations)
      const diff = (result.to.getTime() - result.from.getTime()) / (1000 * 60 * 60 * 24)
      expect(diff).toBeCloseTo(31, 0)
    })

    it('should normalize to correct 4-hour boundaries', () => {
      // Test different reference times to ensure 4-hour rounding works
      const times = [
        { input: '2025-10-10T01:27:37.456Z', expectedHour: 0 },
        { input: '2025-10-10T05:27:37.456Z', expectedHour: 4 },
        { input: '2025-10-10T09:27:37.456Z', expectedHour: 8 },
        { input: '2025-10-10T13:27:37.456Z', expectedHour: 12 },
        { input: '2025-10-10T17:27:37.456Z', expectedHour: 16 },
        { input: '2025-10-10T21:27:37.456Z', expectedHour: 20 },
      ]

      times.forEach(({ input, expectedHour }) => {
        const result = getNormalizedRange('1M', createDate(input))
        expect(result.to.getHours()).toBe(expectedHour)
      })
    })
  })

  describe('3M range', () => {
    it('should return daily resolution and correct time range', () => {
      const result = getNormalizedRange('3M', referenceTime)

      expect(result.resolution).toBe('1d')

      // Should be 90 days apart
      const diff = (result.to.getTime() - result.from.getTime()) / (1000 * 60 * 60 * 24)
      expect(diff).toBe(90)
    })
  })

  describe('6M range', () => {
    it('should return daily resolution and correct time range', () => {
      const result = getNormalizedRange('6M', referenceTime)

      expect(result.resolution).toBe('1d')

      // Should be 182 days apart
      const diff = (result.to.getTime() - result.from.getTime()) / (1000 * 60 * 60 * 24)
      expect(diff).toBe(182)
    })
  })

  describe('1Y range', () => {
    it('should return daily resolution and correct time range', () => {
      const result = getNormalizedRange('1Y', referenceTime)

      expect(result.resolution).toBe('1d')

      // Should be 365 days apart
      const diff = (result.to.getTime() - result.from.getTime()) / (1000 * 60 * 60 * 24)
      expect(diff).toBe(365)
    })
  })

  describe('All-time range', () => {
    it('should return daily resolution and 5-year range', () => {
      const result = getNormalizedRange('All-time', referenceTime)

      expect(result.resolution).toBe('1d')

      // Should be 5 years (365 * 5) apart
      const diff = (result.to.getTime() - result.from.getTime()) / (1000 * 60 * 60 * 24)
      expect(diff).toBe(365 * 5)
    })
  })

  describe('Cache key consistency', () => {
    it('should produce identical cache keys for times within same minute (1H range)', () => {
      const times = [
        createDate('2025-10-10T14:27:00.000Z'),
        createDate('2025-10-10T14:27:15.123Z'),
        createDate('2025-10-10T14:27:30.456Z'),
        createDate('2025-10-10T14:27:59.999Z'),
      ]

      const ranges = times.map(t => getNormalizedRange('1H', t))
      const cacheKeys = ranges.map(r => `${r.fromIso}|${r.toIso}`)

      // All cache keys should be identical
      expect(new Set(cacheKeys).size).toBe(1)
    })

    it('should produce identical cache keys for times within same 10 minutes (1D range)', () => {
      const times = [
        createDate('2025-10-10T14:20:00.000Z'),
        createDate('2025-10-10T14:22:15.123Z'),
        createDate('2025-10-10T14:25:30.456Z'),
        createDate('2025-10-10T14:29:59.999Z'),
      ]

      const ranges = times.map(t => getNormalizedRange('1D', t))
      const cacheKeys = ranges.map(r => `${r.fromIso}|${r.toIso}`)

      // All cache keys should be identical
      expect(new Set(cacheKeys).size).toBe(1)
    })

    it('should produce different cache keys for times in different resolution windows', () => {
      const time1 = createDate('2025-10-10T14:27:00.000Z')
      const time2 = createDate('2025-10-10T14:28:00.000Z') // Next minute

      const range1 = getNormalizedRange('1H', time1)
      const range2 = getNormalizedRange('1H', time2)

      // These should have different cache keys (different minute)
      expect(range1.toIso).not.toBe(range2.toIso)
    })
  })

  describe('Edge cases', () => {
    it('should handle year boundaries', () => {
      const newYearsEve = createDate('2025-12-31T23:59:59.999Z')
      const result = getNormalizedRange('1H', newYearsEve)

      expect(result.toIso).toBe('2025-12-31T23:59:00.000Z')
      expect(isNormalizedToMinute(result.to)).toBe(true)
    })

    it('should handle month boundaries', () => {
      const endOfMonth = createDate('2025-10-31T23:59:59.999Z')
      const result = getNormalizedRange('1D', endOfMonth)

      expect(isNormalizedTo10Minute(result.to)).toBe(true)
    })

    it('should handle leap year dates', () => {
      const leapDay = createDate('2024-02-29T14:27:37.456Z')
      const result = getNormalizedRange('1W', leapDay)

      expect(result.resolution).toBe('1h')
      expect(isNormalizedToHour(result.to)).toBe(true)
    })
  })
})
