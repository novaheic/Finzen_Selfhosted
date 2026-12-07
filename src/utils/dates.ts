/**
 * FINZEN DATE HANDLING CONVENTION
 *
 * This utility provides consistent date handling across the application:
 *
 * DATABASE STORAGE:
 * - Date fields (transaction.date, etc.): YYYY-MM-DD strings (no timezone)
 * - Timestamp fields (created_at, updated_at): ISO 8601 UTC strings
 * - Interpretation: Date strings represent user's local calendar date
 *
 * FRONTEND DISPLAY:
 * - Always interpret date strings as local dates
 * - Use these utilities for consistent local timezone handling
 *
 * BACKEND QUERIES:
 * - Timestamps: Always UTC (use .toISOString())
 * - Date fields: Store as local YYYY-MM-DD strings
 */

/**
 * Get current date as YYYY-MM-DD string in user's local timezone
 * Use this for default values in date inputs
 *
 * @returns Date string in format YYYY-MM-DD (e.g., "2024-01-15")
 *
 * @example
 * const today = getLocalDateString() // "2024-01-15"
 */
export const getLocalDateString = (): string => {
  const now = new Date()
  const yyyy = now.getFullYear()
  const mm = String(now.getMonth() + 1).padStart(2, '0')
  const dd = String(now.getDate()).padStart(2, '0')
  return `${yyyy}-${mm}-${dd}`
}

/**
 * Parse a YYYY-MM-DD date string as a local date
 * Use this when you need a Date object from a stored date string
 *
 * IMPORTANT: This interprets the date string as LOCAL timezone,
 * not UTC. A string "2024-01-15" becomes Jan 15 at 00:00 in the
 * user's timezone, not UTC.
 *
 * @param dateStr - Date string in YYYY-MM-DD format
 * @returns Date object at local midnight
 *
 * @example
 * const date = parseLocalDate("2024-01-15")
 * // Returns Jan 15, 2024 00:00:00 in user's local timezone
 */
export const parseLocalDate = (dateStr: string): Date => {
  const [year, month, day] = dateStr.split('-').map(Number)
  return new Date(year, month - 1, day)
}

/**
 * Format a YYYY-MM-DD date string for display using locale formatting
 * Use this for displaying dates to users
 *
 * @param dateStr - Date string in YYYY-MM-DD format
 * @param locale - Locale string (defaults to 'en-US')
 * @returns Formatted date string (e.g., "January 15, 2024")
 *
 * @example
 * formatLocalDate("2024-01-15") // "1/15/2024" (in en-US)
 * formatLocalDate("2024-01-15", "en-GB") // "15/01/2024"
 */
export const formatLocalDate = (dateStr: string, locale = 'en-US'): string => {
  return parseLocalDate(dateStr).toLocaleDateString(locale)
}

/**
 * Convert a Date object to YYYY-MM-DD string using local timezone
 * Use this when storing user-selected dates
 *
 * @param date - Date object
 * @returns Date string in YYYY-MM-DD format
 *
 * @example
 * const date = new Date(2024, 0, 15) // Jan 15, 2024 local
 * toLocalDateString(date) // "2024-01-15"
 */
export const toLocalDateString = (date: Date): string => {
  const yyyy = date.getFullYear()
  const mm = String(date.getMonth() + 1).padStart(2, '0')
  const dd = String(date.getDate()).padStart(2, '0')
  return `${yyyy}-${mm}-${dd}`
}

/**
 * Format date in short format with 2-digit year
 * Replaces duplicate formatDate implementations in components
 *
 * @param date - Date object or YYYY-MM-DD string
 * @param locale - Locale string (defaults to 'en-US')
 * @returns Short formatted date string (e.g., "1/15/24")
 *
 * @example
 * formatDateShort("2024-01-15") // "1/15/24" (in en-US)
 * formatDateShort(new Date(2024, 0, 15)) // "1/15/24"
 */
export const formatDateShort = (date: Date | string, locale = 'en-US'): string => {
  const dateObj = typeof date === 'string' ? parseLocalDate(date) : date
  return dateObj.toLocaleDateString(locale, {
    month: 'numeric',
    day: 'numeric',
    year: '2-digit'
  })
}

/**
 * Format date in medium format with full year
 *
 * @param date - Date object or YYYY-MM-DD string
 * @param locale - Locale string (defaults to 'en-US')
 * @returns Medium formatted date string (e.g., "Jan 15, 2024")
 *
 * @example
 * formatDateMedium("2024-01-15") // "Jan 15, 2024" (in en-US)
 * formatDateMedium(new Date(2024, 0, 15)) // "Jan 15, 2024"
 */
export const formatDateMedium = (date: Date | string, locale = 'en-US'): string => {
  const dateObj = typeof date === 'string' ? parseLocalDate(date) : date
  return dateObj.toLocaleDateString(locale, {
    month: 'short',
    day: 'numeric',
    year: 'numeric'
  })
}

/**
 * Format date as DD.MM.YYYY (e.g., "25.12.2024")
 * Used for consistent date display across the application
 *
 * @param date - Date object or YYYY-MM-DD string
 * @returns Formatted date string in DD.MM.YYYY format
 *
 * @example
 * formatDateDDMMYYYY("2024-12-25") // "25.12.2024"
 * formatDateDDMMYYYY(new Date(2024, 11, 25)) // "25.12.2024"
 */
export const formatDateDDMMYYYY = (date: Date | string): string => {
  const dateObj = typeof date === 'string' ? parseLocalDate(date) : date
  const dd = String(dateObj.getDate()).padStart(2, '0')
  const mm = String(dateObj.getMonth() + 1).padStart(2, '0')
  const yyyy = dateObj.getFullYear()
  return `${dd}.${mm}.${yyyy}`
}

/**
 * Parse DD.MM.YYYY date string to YYYY-MM-DD format
 * Used for converting user input back to database format
 *
 * @param dateStr - Date string in DD.MM.YYYY format (e.g., "25.12.2024")
 * @returns Date string in YYYY-MM-DD format (e.g., "2024-12-25") or empty string if invalid
 *
 * @example
 * parseDDMMYYYY("25.12.2024") // "2024-12-25"
 * parseDDMMYYYY("5.1.2024") // "2024-01-05"
 */
export const parseDDMMYYYY = (dateStr: string): string => {
  if (!dateStr) return ''
  
  // Remove any spaces and validate format
  const cleaned = dateStr.trim().replace(/\s+/g, '')
  const match = cleaned.match(/^(\d{1,2})\.(\d{1,2})\.(\d{4})$/)
  
  if (!match) return ''
  
  const [, day, month, year] = match
  const d = parseInt(day, 10)
  const m = parseInt(month, 10)
  const y = parseInt(year, 10)
  
  // Validate date
  if (m < 1 || m > 12 || d < 1 || d > 31 || y < 1900 || y > 2100) return ''
  
  const date = new Date(y, m - 1, d)
  if (date.getFullYear() !== y || date.getMonth() !== m - 1 || date.getDate() !== d) {
    return '' // Invalid date (e.g., 31.02.2024)
  }
  
  return toLocalDateString(date)
}