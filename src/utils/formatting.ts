import { DECIMAL_PLACES } from '@/constants'

/**
 * Format a number with fixed decimal places
 * Consolidates scattered toFixed() calls across the codebase
 *
 * @param value - The number to format
 * @param decimalPlaces - Number of decimal places (default: 2)
 * @returns Formatted number string
 *
 * @example
 * formatNumber(123.456) // "123.46"
 * formatNumber(123.456, 4) // "123.4560"
 */
export function formatNumber(value: number, decimalPlaces: number = DECIMAL_PLACES.CURRENCY): string {
  return value.toFixed(decimalPlaces)
}

/**
 * Format native units for crypto/stocks with high precision
 * Always uses 8 decimal places for accurate representation
 *
 * @param units - The number of units to format
 * @returns Formatted units string with 8 decimal places
 *
 * @example
 * formatNativeUnits(0.12345678) // "0.12345678"
 * formatNativeUnits(1.5)        // "1.50000000"
 */
export function formatNativeUnits(units: number): string {
  return units.toFixed(DECIMAL_PLACES.HIGH_PRECISION)
}
