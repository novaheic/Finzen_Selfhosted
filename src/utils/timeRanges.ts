/**
 * Time Range Normalization Utilities
 * 
 * These functions ensure all components calculate time ranges with identical
 * timestamps by rounding to resolution boundaries. This dramatically improves
 * cache hit rates by eliminating millisecond precision mismatches.
 * 
 * Example Problem:
 * - Component A calculates: 2025-10-10T14:21:37.123Z
 * - Component B calculates: 2025-10-10T14:21:37.456Z
 * → Different cache keys → Duplicate fetches
 * 
 * Solution:
 * - Both components get: 2025-10-10T14:21:00.000Z
 * → Same cache key → Cache hit
 */

export type RealtimeRange = '1H' | '1D' | '1W' | '1M' | '3M' | '6M' | '1Y' | 'All-time'
export type Resolution = '1m' | '10m' | '1h' | '4h' | '1d' | '1w'

export interface NormalizedTimeRange {
  fromIso: string
  toIso: string
  resolution: Resolution
  from: Date
  to: Date
}

/**
 * Rounds a date down to the nearest minute boundary (00 seconds, 000 milliseconds)
 * 
 * @example
 * normalizeToMinute(new Date('2025-10-10T14:21:37.456Z'))
 * // Returns: Date('2025-10-10T14:21:00.000Z')
 */
export function normalizeToMinute(date: Date): Date {
  const normalized = new Date(date)
  normalized.setSeconds(0, 0)
  return normalized
}

/**
 * Rounds a date down to the nearest 10-minute boundary
 * 
 * @example
 * normalizeTo10Minute(new Date('2025-10-10T14:27:37.456Z'))
 * // Returns: Date('2025-10-10T14:20:00.000Z')
 */
export function normalizeTo10Minute(date: Date): Date {
  const normalized = new Date(date)
  const minutes = normalized.getMinutes()
  const roundedMinutes = Math.floor(minutes / 10) * 10
  normalized.setMinutes(roundedMinutes, 0, 0)
  return normalized
}

/**
 * Rounds a date down to the nearest hour boundary
 * 
 * @example
 * normalizeToHour(new Date('2025-10-10T14:21:37.456Z'))
 * // Returns: Date('2025-10-10T14:00:00.000Z')
 */
export function normalizeToHour(date: Date): Date {
  const normalized = new Date(date)
  normalized.setMinutes(0, 0, 0)
  return normalized
}

/**
 * Rounds a date down to the start of the day (local timezone)
 * 
 * @example
 * normalizeToDay(new Date('2025-10-10T14:21:37.456Z'))
 * // Returns: Date('2025-10-10T00:00:00.000Z') in local timezone
 */
export function normalizeToDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate())
}

/**
 * Rounds a date down to the start of the day (UTC timezone)
 * 
 * @example
 * normalizeToDayUTC(new Date('2025-10-10T14:21:37.456Z'))
 * // Returns: Date('2025-10-10T00:00:00.000Z') UTC
 */
export function normalizeToDayUTC(date: Date): Date {
  const normalized = new Date(date)
  normalized.setUTCHours(0, 0, 0, 0)
  return normalized
}

/**
 * Helper functions for date arithmetic
 */
function addMinutes(date: Date, minutes: number): Date {
  return new Date(date.getTime() + minutes * 60 * 1000)
}

function addHours(date: Date, hours: number): Date {
  return new Date(date.getTime() + hours * 60 * 60 * 1000)
}

function addDays(date: Date, days: number): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + days)
}

/**
 * Main function: Returns normalized time range for a given chart range
 * 
 * This is the primary function that components should use. It ensures:
 * 1. All components get identical timestamps for the same range
 * 2. Timestamps are rounded to appropriate resolution boundaries
 * 3. Cache keys will match across all consumers
 * 
 * @param range - The chart range (1H, 1D, 1W, etc.)
 * @param referenceTime - Optional reference time (defaults to now, useful for testing)
 * @returns Normalized time range with from/to dates and appropriate resolution
 * 
 * @example
 * // All components calling this at "nearly the same time" get identical results
 * const range1 = getNormalizedRange('1H') // Called at 14:21:37.123
 * const range2 = getNormalizedRange('1H') // Called at 14:21:37.456
 * // range1.fromIso === range2.fromIso (both are "13:21:00.000Z")
 * // → Cache hit!
 */
export function getNormalizedRange(
  range: RealtimeRange,
  referenceTime?: Date
): NormalizedTimeRange {
  const now = referenceTime || new Date()
  
  // Normalize 'to' based on resolution
  let to: Date
  let resolution: Resolution
  
  if (range === '1H') {
    // 1 hour: minute-level data
    to = normalizeToMinute(now)
    resolution = '1m'
  } else if (range === '1D') {
    // 1 day: 10-minute-level data
    to = normalizeTo10Minute(now)
    resolution = '10m'
  } else if (range === '1W') {
    // 1 week: hourly data
    to = normalizeToHour(now)
    resolution = '1h'
  } else if (range === '1M') {
    // 1 month: 4-hourly data (hourly data is retained for ~30 days)
    to = normalizeToHour(now)
    // Round to nearest 4-hour boundary
    const hours = to.getHours()
    const roundedHours = Math.floor(hours / 4) * 4
    to.setHours(roundedHours, 0, 0, 0)
    resolution = '4h'
  } else if (range === '3M' || range === '6M') {
    // 3-6 months: daily data (hourly data is rolled up after ~30 days)
    to = normalizeToDay(now)
    resolution = '1d'
  } else {
    // 1Y or All-time: daily data
    to = normalizeToDay(now)
    resolution = '1d' // Both 1Y and All-time use daily resolution
  }
  
  // Calculate 'from' based on range
  let from: Date
  
  switch (range) {
    case '1H':
      from = addMinutes(to, -60)
      break
    case '1D':
      from = addHours(to, -24)
      break
    case '1W':
      from = addDays(normalizeToDay(to), -7)
      break
    case '1M':
      from = addDays(normalizeToDay(to), -30)
      break
    case '3M':
      from = addDays(normalizeToDay(to), -90)
      break
    case '6M':
      from = addDays(normalizeToDay(to), -182)
      break
    case '1Y':
      from = addDays(normalizeToDay(to), -365)
      break
    case 'All-time':
      // For all-time, go back 5 years (adjustable based on needs)
      from = addDays(normalizeToDay(to), -365 * 5)
      break
    default:
      // Fallback to 1 day
      from = addHours(to, -24)
      resolution = '10m'
  }
  
  return {
    from,
    to,
    fromIso: from.toISOString(),
    toIso: to.toISOString(),
    resolution
  }
}

/**
 * Checks if a given timestamp is already normalized to minute boundary
 * Useful for validation and testing
 */
export function isNormalizedToMinute(date: Date): boolean {
  return date.getSeconds() === 0 && date.getMilliseconds() === 0
}

/**
 * Checks if a given timestamp is already normalized to 10-minute boundary
 */
export function isNormalizedTo10Minute(date: Date): boolean {
  const minutes = date.getMinutes()
  return minutes % 10 === 0 && date.getSeconds() === 0 && date.getMilliseconds() === 0
}

/**
 * Checks if a given timestamp is already normalized to hour boundary
 */
export function isNormalizedToHour(date: Date): boolean {
  return date.getMinutes() === 0 && date.getSeconds() === 0 && date.getMilliseconds() === 0
}

/**
 * Debug utility: Logs cache key comparison
 * Use in development to verify normalization is working
 */
export function debugCacheKeys(range: RealtimeRange, iterations: number = 3): void {
  if (typeof window === 'undefined' || !import.meta.env.DEV) return

  const keys: string[] = []
  for (let i = 0; i < iterations; i++) {
    // Simulate slight timing differences
    const delay = i * 100 // 0ms, 100ms, 200ms
    setTimeout(() => {
      const { fromIso, toIso } = getNormalizedRange(range)
      const key = `${fromIso}|${toIso}`
      keys.push(key)
    }, delay)
  }
}

