/**
 * IndexedDB Wrapper for Price Cache Persistence
 *
 * Provides persistent storage for price data across page refreshes.
 * This dramatically improves performance for returning users by eliminating
 * redundant network requests.
 *
 * Key Features:
 * - Automatic DB initialization
 * - Promise-based API
 * - Type-safe operations
 * - Graceful degradation (works without IndexedDB support)
 * - Automatic cleanup on logout
 * - Entry count limits to prevent unbounded growth
 */

import { TIME } from '@/constants'

const DB_NAME = 'FinzenPriceCache'
const DB_VERSION = 1
const STORE_NAME = 'priceData'

// Limits to prevent IndexedDB from growing unbounded
const MAX_ENTRIES = 500 // Maximum entries in IndexedDB
const MAX_AGE_MS = TIME.DAY // Maximum age of entries (24 hours)

// Timeout constants to prevent hanging on corrupted/locked databases
const DB_OPEN_TIMEOUT_MS = 5000 // 5 seconds to open database
const DB_OPERATION_TIMEOUT_MS = 3000 // 3 seconds per operation
const DB_BATCH_TIMEOUT_MS = 10000 // 10 seconds for batch operations (enforceEntryLimit)

/**
 * Wrap a promise with a timeout - rejects if operation takes too long
 */
const withTimeout = <T>(promise: Promise<T>, ms: number, operation: string): Promise<T> => {
  return Promise.race([
    promise,
    new Promise<never>((_, reject) =>
      setTimeout(() => reject(new Error(`[IndexedDB] ${operation} timed out after ${ms}ms`)), ms)
    )
  ])
}

// Cache entry structure (matches our in-memory cache)
export interface CachedEntry {
  key: string
  fromIso: string
  toIso: string
  rows: Array<{ bucket: string; avg: number; currency?: string }>
  cachedAt: number
}

// FX series structure (stored as array for IndexedDB compatibility)
export interface CachedFxSeries {
  key: string // Format: "fx_minute|USD->EUR|fromIso|toIso" or "fx_daily|USD->EUR|fromIso|toIso"
  data: Array<[number, number]> // Serialized Map (can't store Map directly in IndexedDB)
  cachedAt: number
}

class PriceCacheDB {
  private db: IDBDatabase | null = null
  private initPromise: Promise<void> | null = null
  private isSupported = true
  private isClosing = false

  constructor() {
    // Check for IndexedDB support
    if (typeof window === 'undefined' || !window.indexedDB) {
      this.isSupported = false
      console.warn('[IndexedDB] Not supported in this environment')
    }
  }

  /**
   * Reset connection state (called when database closes or errors)
   */
  private resetConnection(): void {
    this.db = null
    this.initPromise = null
    this.isClosing = false
  }

  /**
   * Check if the database connection is still valid
   */
  private isConnectionValid(): boolean {
    if (!this.db) return false
    if (this.isClosing) return false

    // Try to access objectStoreNames - throws if closed
    try {
      void this.db.objectStoreNames
      return true
    } catch {
      this.resetConnection()
      return false
    }
  }

  /**
   * Initialize the database connection with retry logic and auto-recovery
   */
  private async init(): Promise<void> {
    if (!this.isSupported) return
    if (this.isClosing) {
      // Wait a bit for close to complete, then retry
      await new Promise(r => setTimeout(r, 50))
      this.resetConnection()
    }
    if (this.db && this.isConnectionValid()) return
    if (this.initPromise) return this.initPromise

    this.initPromise = withTimeout(
      this.initWithRetry(),
      DB_OPEN_TIMEOUT_MS,
      'database open'
    ).catch(err => {
      console.warn('[IndexedDB] Init timed out, disabling for this session:', err.message)
      this.isSupported = false
      this.resetConnection()
    })
    return this.initPromise
  }

  /**
   * Initialize with retry logic and auto-recovery
   * Handles temporary IndexedDB failures and corrupted databases
   */
  private async initWithRetry(attempt = 1, maxAttempts = 3): Promise<void> {
    return new Promise((resolve, _reject) => {
      const request = indexedDB.open(DB_NAME, DB_VERSION)

      request.onerror = async () => {
        const errorMsg = request.error?.message || 'Unknown error'
        console.warn(`[IndexedDB] Attempt ${attempt}/${maxAttempts} failed:`, errorMsg)

        // If this is not the last attempt, retry with exponential backoff
        if (attempt < maxAttempts) {
          const delay = Math.min(1000 * Math.pow(2, attempt - 1), 5000) // 1s, 2s, 4s max
          await new Promise(r => setTimeout(r, delay))
          return this.initWithRetry(attempt + 1, maxAttempts).then(resolve)
        }

        // All retries exhausted - attempt auto-recovery
        console.error('[IndexedDB] All retry attempts failed, attempting auto-recovery...')
        
        try {
          // Try to delete the corrupted database
          await this.deleteDatabase()
          console.info('[IndexedDB] Corrupted database deleted, will recreate on next operation')
        } catch (deleteError) {
          console.error('[IndexedDB] Failed to delete corrupted database:', deleteError)
        }

        // Mark as unsupported for this session to prevent repeated failures
        this.isSupported = false
        resolve() // Don't reject - graceful degradation
      }

      request.onsuccess = () => {
        this.db = request.result

        // Handle database close event (e.g., browser closing connection)
        this.db.onclose = () => {
          this.resetConnection()
        }

        // Handle version change from another tab
        this.db.onversionchange = () => {
          this.isClosing = true
          this.db?.close()
          this.resetConnection()
        }

        if (attempt > 1) {
          console.info(`[IndexedDB] Successfully opened after ${attempt} attempts`)
        }

        resolve()
      }

      request.onupgradeneeded = (event) => {
        const db = (event.target as IDBOpenDBRequest).result

        // Create object store for price data if it doesn't exist
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          const store = db.createObjectStore(STORE_NAME, { keyPath: 'key' })

          // Create indexes for efficient queries
          store.createIndex('cachedAt', 'cachedAt', { unique: false })
        }
      }
    })
  }

  /**
   * Helper to handle "database closing" errors
   */
  private handleConnectionError(error: unknown): void {
    const errorMessage = error instanceof Error ? error.message : String(error)
    if (errorMessage.includes('closing')) {
      this.resetConnection()
    }
  }

  /**
   * Get a cached entry by key
   */
  async get(key: string): Promise<CachedEntry | null> {
    if (!this.isSupported) return null

    try {
      await this.init()
      if (!this.db || !this.isConnectionValid()) return null

      const operation = new Promise<CachedEntry | null>((resolve) => {
        try {
          const transaction = this.db!.transaction([STORE_NAME], 'readonly')
          const store = transaction.objectStore(STORE_NAME)
          const request = store.get(key)

          request.onsuccess = () => {
            resolve(request.result || null)
          }

          request.onerror = () => {
            this.handleConnectionError(request.error)
            resolve(null) // Graceful degradation
          }

          transaction.onerror = () => {
            this.handleConnectionError(transaction.error)
            resolve(null)
          }
        } catch (error) {
          this.handleConnectionError(error)
          resolve(null)
        }
      })

      return withTimeout(operation, DB_OPERATION_TIMEOUT_MS, 'get').catch(() => null)
    } catch (error) {
      this.handleConnectionError(error)
      return null
    }
  }

  /**
   * Get a cached FX series by key
   */
  async getFxSeries(key: string): Promise<CachedFxSeries | null> {
    if (!this.isSupported) return null

    try {
      await this.init()
      if (!this.db || !this.isConnectionValid()) return null

      return new Promise((resolve) => {
        try {
          const transaction = this.db!.transaction([STORE_NAME], 'readonly')
          const store = transaction.objectStore(STORE_NAME)
          const request = store.get(key)

          request.onsuccess = () => {
            resolve(request.result || null)
          }

          request.onerror = () => {
            this.handleConnectionError(request.error)
            resolve(null) // Graceful degradation
          }

          transaction.onerror = () => {
            this.handleConnectionError(transaction.error)
            resolve(null)
          }
        } catch (error) {
          this.handleConnectionError(error)
          resolve(null)
        }
      })
    } catch (error) {
      this.handleConnectionError(error)
      return null
    }
  }

  /**
   * Store a cache entry
   */
  async set(entry: CachedEntry): Promise<void> {
    if (!this.isSupported) return

    try {
      await this.init()
      if (!this.db || !this.isConnectionValid()) return

      return new Promise((resolve) => {
        try {
          const transaction = this.db!.transaction([STORE_NAME], 'readwrite')
          const store = transaction.objectStore(STORE_NAME)
          const request = store.put(entry)

          request.onsuccess = () => {
            resolve()
          }

          request.onerror = () => {
            this.handleConnectionError(request.error)
            resolve() // Don't break if storage fails
          }

          transaction.onerror = () => {
            this.handleConnectionError(transaction.error)
            resolve()
          }
        } catch (error) {
          this.handleConnectionError(error)
          resolve()
        }
      })
    } catch (error) {
      this.handleConnectionError(error)
    }
  }

  /**
   * Store an FX series cache entry
   */
  async setFxSeries(entry: CachedFxSeries): Promise<void> {
    if (!this.isSupported) return

    try {
      await this.init()
      if (!this.db || !this.isConnectionValid()) return

      return new Promise((resolve) => {
        try {
          const transaction = this.db!.transaction([STORE_NAME], 'readwrite')
          const store = transaction.objectStore(STORE_NAME)
          const request = store.put(entry)

          request.onsuccess = () => {
            resolve()
          }

          request.onerror = () => {
            this.handleConnectionError(request.error)
            resolve() // Don't break if storage fails
          }

          transaction.onerror = () => {
            this.handleConnectionError(transaction.error)
            resolve()
          }
        } catch (error) {
          this.handleConnectionError(error)
          resolve()
        }
      })
    } catch (error) {
      this.handleConnectionError(error)
    }
  }

  /**
   * Delete a specific cache entry
   */
  async delete(key: string): Promise<void> {
    if (!this.isSupported) return

    try {
      await this.init()
      if (!this.db || !this.isConnectionValid()) return

      return new Promise((resolve) => {
        try {
          const transaction = this.db!.transaction([STORE_NAME], 'readwrite')
          const store = transaction.objectStore(STORE_NAME)
          const request = store.delete(key)

          request.onsuccess = () => resolve()
          request.onerror = () => {
            this.handleConnectionError(request.error)
            resolve()
          }

          transaction.onerror = () => {
            this.handleConnectionError(transaction.error)
            resolve()
          }
        } catch (error) {
          this.handleConnectionError(error)
          resolve()
        }
      })
    } catch (error) {
      this.handleConnectionError(error)
    }
  }

  /**
   * Clear all cached data
   */
  async clear(): Promise<void> {
    if (!this.isSupported) return

    try {
      await this.init()
      if (!this.db || !this.isConnectionValid()) return

      return new Promise((resolve) => {
        try {
          const transaction = this.db!.transaction([STORE_NAME], 'readwrite')
          const store = transaction.objectStore(STORE_NAME)
          const request = store.clear()

          request.onsuccess = () => {
            resolve()
          }

          request.onerror = () => {
            this.handleConnectionError(request.error)
            resolve()
          }

          transaction.onerror = () => {
            this.handleConnectionError(transaction.error)
            resolve()
          }
        } catch (error) {
          this.handleConnectionError(error)
          resolve()
        }
      })
    } catch (error) {
      this.handleConnectionError(error)
    }
  }

  /**
   * Get all keys in the cache (useful for debugging)
   */
  async getAllKeys(): Promise<string[]> {
    if (!this.isSupported) return []

    try {
      await this.init()
      if (!this.db || !this.isConnectionValid()) return []

      return new Promise((resolve) => {
        try {
          const transaction = this.db!.transaction([STORE_NAME], 'readonly')
          const store = transaction.objectStore(STORE_NAME)
          const request = store.getAllKeys()

          request.onsuccess = () => {
            resolve(request.result as string[])
          }

          request.onerror = () => {
            this.handleConnectionError(request.error)
            resolve([])
          }

          transaction.onerror = () => {
            this.handleConnectionError(transaction.error)
            resolve([])
          }
        } catch (error) {
          this.handleConnectionError(error)
          resolve([])
        }
      })
    } catch (error) {
      this.handleConnectionError(error)
      return []
    }
  }

  /**
   * Get cache statistics
   */
  async getStats(): Promise<{ totalEntries: number; estimatedSize: number }> {
    if (!this.isSupported) return { totalEntries: 0, estimatedSize: 0 }

    try {
      const keys = await this.getAllKeys()

      // Estimate size (rough calculation)
      const estimatedSize = keys.length * 5 // ~5KB per entry average

      return {
        totalEntries: keys.length,
        estimatedSize
      }
    } catch (error) {
      this.handleConnectionError(error)
      return { totalEntries: 0, estimatedSize: 0 }
    }
  }

  /**
   * Delete old entries (cleanup)
   * Removes entries older than the specified age
   * Wrapped with timeout to prevent hanging on corrupted databases
   */
  async deleteOldEntries(maxAgeMs: number = MAX_AGE_MS): Promise<number> {
    if (!this.isSupported) return 0

    const operation = async (): Promise<number> => {
      await this.init()
      if (!this.db || !this.isConnectionValid()) return 0

      const cutoffTime = Date.now() - maxAgeMs
      let deletedCount = 0

      return new Promise((resolve) => {
        try {
          const transaction = this.db!.transaction([STORE_NAME], 'readwrite')
          const store = transaction.objectStore(STORE_NAME)
          const index = store.index('cachedAt')
          const request = index.openCursor(IDBKeyRange.upperBound(cutoffTime))

          request.onsuccess = (event) => {
            const cursor = (event.target as IDBRequest).result
            if (cursor) {
              cursor.delete()
              deletedCount++
              cursor.continue()
            } else {
              resolve(deletedCount)
            }
          }

          request.onerror = () => {
            this.handleConnectionError(request.error)
            resolve(0)
          }

          transaction.onerror = () => {
            this.handleConnectionError(transaction.error)
            resolve(deletedCount)
          }
        } catch (error) {
          this.handleConnectionError(error)
          resolve(0)
        }
      })
    }

    try {
      return await withTimeout(operation(), DB_BATCH_TIMEOUT_MS, 'deleteOldEntries')
    } catch (error) {
      this.handleConnectionError(error)
      console.warn('[IndexedDB] deleteOldEntries timed out or failed, skipping cleanup')
      return 0
    }
  }

  /**
   * Enforce entry count limit by deleting oldest entries
   * Called after cleanup to ensure we don't exceed MAX_ENTRIES
   * Wrapped with timeout to prevent hanging on corrupted databases
   */
  async enforceEntryLimit(maxEntries: number = MAX_ENTRIES): Promise<number> {
    if (!this.isSupported) return 0

    const batchOperation = async (): Promise<number> => {
      await this.init()
      if (!this.db || !this.isConnectionValid()) return 0

      const keys = await this.getAllKeys()

      if (keys.length <= maxEntries) {
        return 0 // Already within limit
      }

      // Get all entries with their cachedAt times to find oldest
      const entries: Array<{ key: string; cachedAt: number }> = []

      for (const key of keys) {
        const entry = await this.get(key) as any
        if (entry?.cachedAt) {
          entries.push({ key, cachedAt: entry.cachedAt })
        }
      }

      // Sort by cachedAt ascending (oldest first)
      entries.sort((a, b) => a.cachedAt - b.cachedAt)

      // Delete oldest entries to get under limit
      const deleteCount = entries.length - maxEntries
      let deletedCount = 0

      for (let i = 0; i < deleteCount; i++) {
        await this.delete(entries[i].key)
        deletedCount++
      }

      return deletedCount
    }

    try {
      return await withTimeout(batchOperation(), DB_BATCH_TIMEOUT_MS, 'enforceEntryLimit')
    } catch (error) {
      this.handleConnectionError(error)
      console.warn('[IndexedDB] enforceEntryLimit timed out or failed, skipping cleanup')
      return 0
    }
  }

  /**
   * Perform startup cleanup
   * - Delete entries older than MAX_AGE_MS
   * - Enforce MAX_ENTRIES limit
   * Should be called before hydration
   */
  async startupCleanup(): Promise<{ deletedStale: number; deletedOverflow: number }> {
    if (!this.isSupported) return { deletedStale: 0, deletedOverflow: 0 }

    try {
      // Step 1: Delete old entries
      const deletedStale = await this.deleteOldEntries()

      // Step 2: Enforce entry count limit
      const deletedOverflow = await this.enforceEntryLimit()

      return { deletedStale, deletedOverflow }
    } catch (error) {
      this.handleConnectionError(error)
      return { deletedStale: 0, deletedOverflow: 0 }
    }
  }

  /**
   * Close the database connection
   * CRITICAL: Must be called on page unload to prevent connection leaks
   */
  close(): void {
    if (this.db && !this.isClosing) {
      this.isClosing = true
      try {
        this.db.close()
        console.info('[IndexedDB] PriceCacheDB connection closed')
      } catch (error) {
        console.warn('[IndexedDB] Error closing database:', error)
      }
      this.resetConnection()
    }
  }

  /**
   * Delete the database (used for auto-recovery from corruption)
   */
  private async deleteDatabase(): Promise<void> {
    return new Promise((resolve, reject) => {
      // Close existing connection first
      if (this.db) {
        try {
          this.db.close()
        } catch (e) {
          // Ignore close errors
        }
        this.resetConnection()
      }

      const request = indexedDB.deleteDatabase(DB_NAME)
      
      request.onsuccess = () => {
        console.info('[IndexedDB] Database deleted successfully')
        resolve()
      }
      
      request.onerror = () => {
        console.error('[IndexedDB] Failed to delete database:', request.error)
        reject(request.error)
      }
      
      request.onblocked = () => {
        console.warn('[IndexedDB] Database deletion blocked (close other tabs)')
        // Still resolve - we tried our best
        setTimeout(() => resolve(), 1000)
      }
    })
  }
}

// Export singleton instance
export const priceCacheDB = new PriceCacheDB()

// Export close function for cleanup (called on page unload)
export const closePriceCacheDB = () => priceCacheDB.close()

// Helper to check if entry is still valid (24 hour TTL)
export function isCacheEntryValid(entry: CachedEntry, maxAgeMs: number = TIME.DAY): boolean {
  return Date.now() - entry.cachedAt < maxAgeMs
}

// Helper to check if FX series entry is still valid (24 hour TTL)
export function isFxSeriesValid(entry: CachedFxSeries, maxAgeMs: number = TIME.DAY): boolean {
  return Date.now() - entry.cachedAt < maxAgeMs
}

