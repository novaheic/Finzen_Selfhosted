/**
 * Rate Limiter Utility
 *
 * Provides client-side rate limiting for authentication endpoints
 * to prevent brute force attacks and abuse.
 *
 * Features:
 * - Track attempts per identifier (e.g., email address)
 * - Configurable cooldown periods
 * - localStorage persistence (survives page refresh)
 * - Automatic cleanup of expired entries
 */

import { TIME } from '@/constants'

interface RateLimitEntry {
  attempts: number
  firstAttemptTime: number
  lastAttemptTime: number
  cooldownUntil: number | null
}

interface RateLimiterConfig {
  key: string           // Storage key prefix (e.g., 'login', 'password-reset')
  maxAttempts: number   // Maximum attempts before cooldown
  cooldownMs: number    // Cooldown duration in milliseconds
}

export class RateLimiter {
  private config: RateLimiterConfig
  private storageKey: string

  constructor(config: RateLimiterConfig) {
    this.config = config
    this.storageKey = `finzen_rate_limit_${config.key}`

    // Cleanup expired entries on initialization
    this.cleanup()
  }

  /**
   * Check if an attempt can be made for the given identifier
   */
  canAttempt(identifier: string): boolean {
    const entry = this.getEntry(identifier)

    if (!entry) {
      // No previous attempts
      return true
    }

    // Check if currently in cooldown
    if (entry.cooldownUntil && Date.now() < entry.cooldownUntil) {
      return false
    }

    // Check if attempts have been made but cooldown has expired
    if (entry.cooldownUntil && Date.now() >= entry.cooldownUntil) {
      // Cooldown expired, reset entry
      this.clear(identifier)
      return true
    }

    // Check if max attempts reached
    if (entry.attempts >= this.config.maxAttempts) {
      // Start cooldown
      entry.cooldownUntil = Date.now() + this.config.cooldownMs
      this.saveEntry(identifier, entry)
      return false
    }

    return true
  }

  /**
   * Record an attempt for the given identifier
   */
  recordAttempt(identifier: string): void {
    const now = Date.now()
    let entry = this.getEntry(identifier)

    if (!entry) {
      // First attempt
      entry = {
        attempts: 1,
        firstAttemptTime: now,
        lastAttemptTime: now,
        cooldownUntil: null
      }
    } else {
      // Increment attempts
      entry.attempts++
      entry.lastAttemptTime = now

      // Check if max attempts reached
      if (entry.attempts >= this.config.maxAttempts) {
        entry.cooldownUntil = now + this.config.cooldownMs
      }
    }

    this.saveEntry(identifier, entry)
  }

  /**
   * Get remaining cooldown time in milliseconds
   * Returns 0 if not in cooldown
   */
  getRemainingCooldown(identifier: string): number {
    const entry = this.getEntry(identifier)

    if (!entry || !entry.cooldownUntil) {
      return 0
    }

    const remaining = entry.cooldownUntil - Date.now()
    return remaining > 0 ? remaining : 0
  }

  /**
   * Clear rate limit data for the given identifier
   */
  clear(identifier: string): void {
    try {
      const data = this.getAllData()
      delete data[identifier]
      localStorage.setItem(this.storageKey, JSON.stringify(data))
    } catch (error) {
      console.warn(`[RateLimiter] Failed to clear entry for ${identifier}:`, error)
    }
  }

  /**
   * Clear all rate limit data (use with caution)
   */
  clearAll(): void {
    try {
      localStorage.removeItem(this.storageKey)
    } catch (error) {
      console.warn('[RateLimiter] Failed to clear all entries:', error)
    }
  }

  /**
   * Get entry for the given identifier
   */
  private getEntry(identifier: string): RateLimitEntry | null {
    try {
      const data = this.getAllData()
      return data[identifier] || null
    } catch (error) {
      console.warn(`[RateLimiter] Failed to get entry for ${identifier}:`, error)
      return null
    }
  }

  /**
   * Save entry for the given identifier
   */
  private saveEntry(identifier: string, entry: RateLimitEntry): void {
    try {
      const data = this.getAllData()
      data[identifier] = entry
      localStorage.setItem(this.storageKey, JSON.stringify(data))
    } catch (error) {
      console.warn(`[RateLimiter] Failed to save entry for ${identifier}:`, error)
    }
  }

  /**
   * Get all rate limit data from localStorage
   */
  private getAllData(): Record<string, RateLimitEntry> {
    try {
      const raw = localStorage.getItem(this.storageKey)
      return raw ? JSON.parse(raw) : {}
    } catch (error) {
      console.warn('[RateLimiter] Failed to parse localStorage data:', error)
      return {}
    }
  }

  /**
   * Cleanup expired entries from localStorage
   */
  private cleanup(): void {
    try {
      const data = this.getAllData()
      const now = Date.now()
      let cleaned = false

      for (const [identifier, entry] of Object.entries(data)) {
        // Remove entries where cooldown has expired and enough time has passed
        if (entry.cooldownUntil && now > entry.cooldownUntil + this.config.cooldownMs) {
          delete data[identifier]
          cleaned = true
        }
      }

      if (cleaned) {
        localStorage.setItem(this.storageKey, JSON.stringify(data))
      }
    } catch (error) {
      console.warn('[RateLimiter] Cleanup failed:', error)
    }
  }

  /**
   * Format remaining cooldown time as human-readable string
   * Returns string like "45s" or "1m 30s"
   */
  static formatCooldown(ms: number): string {
    if (ms <= 0) return '0s'

    const seconds = Math.ceil(ms / 1000)

    if (seconds < 60) {
      return `${seconds}s`
    }

    const minutes = Math.floor(seconds / 60)
    const remainingSeconds = seconds % 60

    if (remainingSeconds === 0) {
      return `${minutes}m`
    }

    return `${minutes}m ${remainingSeconds}s`
  }
}

/**
 * Pre-configured rate limiters for common use cases
 */

// Login rate limiter: 5 failed attempts → 1 minute cooldown
export const loginRateLimiter = new RateLimiter({
  key: 'login',
  maxAttempts: 5,
  cooldownMs: TIME.MINUTE
})

// Password reset rate limiter: 1 attempt → 90 second cooldown
export const passwordResetRateLimiter = new RateLimiter({
  key: 'password_reset',
  maxAttempts: 1,
  cooldownMs: 90 * 1000 // 90 seconds
})
