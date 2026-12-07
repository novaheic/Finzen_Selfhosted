/**
 * Lightweight IndexedDB key-value cache for application snapshots.
 *
 * Used for persisting transactions and budget data across tabs so that
 * duplicate tabs can hydrate instantly before fetching incremental deltas.
 */

import { TIME } from '@/constants'

type Primitive = string | number | boolean | null

export type AppCacheKey =
  | 'transactions:v1'
  | 'accounts:v1'
  | `budget:${string}:v1`
  | `budgetMeta:${string}:v1`
  | `metadata:${string}`
  | 'theme:v1'

interface CacheEnvelope<T> {
  value: T
  cachedAt: number
}

const APP_CACHE_TTL_MS = TIME.THIRTY_DAYS
const APP_CACHE_MAX_ENTRIES = 80
const APP_CACHE_CLEANUP_INTERVAL_MS = TIME.FIVE_MINUTES

const DB_NAME = 'FinzenAppCache'
const STORE_NAME = 'appState'

let db: IDBDatabase | null = null
let initPromise: Promise<IDBDatabase | null> | null = null

const isBrowser = typeof window !== 'undefined' && typeof indexedDB !== 'undefined'

let cleanupPromise: Promise<void> | null = null
let lastCleanupRun = 0

let isClosing = false

function resetConnection(): void {
  db = null
  initPromise = null
  isClosing = false
}

async function openDB(): Promise<IDBDatabase | null> {
  if (!isBrowser) return null

  // If database is closing, wait briefly then reset
  if (isClosing) {
    await new Promise(r => setTimeout(r, 50))
    resetConnection()
  }

  // Check if existing connection is still open
  if (db) {
    try {
      void db.objectStoreNames
      return db
    } catch {
      resetConnection()
    }
  }

  if (initPromise) return initPromise

  initPromise = openDBWithRetry()
  return initPromise
}

/**
 * Open database with retry logic and auto-recovery
 */
async function openDBWithRetry(attempt = 1, maxAttempts = 3): Promise<IDBDatabase | null> {
  return new Promise((resolve) => {
    const request = indexedDB.open(DB_NAME, 1)

    request.onupgradeneeded = () => {
      const database = request.result
      if (!database.objectStoreNames.contains(STORE_NAME)) {
        database.createObjectStore(STORE_NAME)
      }
    }

    request.onsuccess = () => {
      db = request.result

      // Listen for database close event and reset our reference
      db.onclose = () => {
        resetConnection()
      }

      // Handle version change from another tab
      db.onversionchange = () => {
        isClosing = true
        db?.close()
        resetConnection()
      }

      if (attempt > 1) {
        console.info(`[AppCache] Successfully opened after ${attempt} attempts`)
      }

      resolve(db)
    }

    request.onerror = async () => {
      const errorMsg = request.error?.message || 'Unknown error'
      console.warn(`[AppCache] Attempt ${attempt}/${maxAttempts} failed:`, errorMsg)

      // If this is not the last attempt, retry with exponential backoff
      if (attempt < maxAttempts) {
        initPromise = null
        const delay = Math.min(1000 * Math.pow(2, attempt - 1), 5000)
        await new Promise(r => setTimeout(r, delay))
        return openDBWithRetry(attempt + 1, maxAttempts).then(resolve)
      }

      // All retries exhausted - attempt auto-recovery
      console.error('[AppCache] All retry attempts failed, attempting auto-recovery...')
      
      try {
        await deleteAppCacheDatabase()
        console.info('[AppCache] Corrupted database deleted, will recreate on next operation')
      } catch (deleteError) {
        console.error('[AppCache] Failed to delete corrupted database:', deleteError)
      }

      initPromise = null
      resolve(null) // Graceful degradation
    }
  })
}

/**
 * Delete the AppCache database (used for auto-recovery)
 */
async function deleteAppCacheDatabase(): Promise<void> {
  return new Promise((resolve, reject) => {
    // Close existing connection first
    if (db) {
      try {
        db.close()
      } catch (e) {
        // Ignore close errors
      }
      resetConnection()
    }

    const request = indexedDB.deleteDatabase(DB_NAME)
    
    request.onsuccess = () => {
      console.info('[AppCache] Database deleted successfully')
      resolve()
    }
    
    request.onerror = () => {
      console.error('[AppCache] Failed to delete database:', request.error)
      reject(request.error)
    }
    
    request.onblocked = () => {
      console.warn('[AppCache] Database deletion blocked (close other tabs)')
      setTimeout(() => resolve(), 1000)
    }
  })
}

// Helper to handle connection errors silently (appCache is non-critical)
function handleConnectionError(error: unknown): void {
  const errorMessage = error instanceof Error ? error.message : String(error)
  if (errorMessage.includes('closing')) {
    resetConnection()
  }
}

async function runTransaction<T>(mode: IDBTransactionMode, fn: (store: IDBObjectStore) => IDBRequest<T> | void): Promise<T | null> {
  const database = await openDB()
  if (!database) {
    // Silently return null - appCache is non-critical, graceful degradation is expected
    return null
  }

  return await new Promise<T | null>((resolve) => {
    try {
      const tx = database.transaction(STORE_NAME, mode)
      const store = tx.objectStore(STORE_NAME)

      let result: T | null = null
      try {
        const req = fn(store)
        if (req) {
          req.onsuccess = () => {
            result = req.result ?? null
          }
          req.onerror = () => {
            handleConnectionError(req.error)
          }
        }
      } catch (e) {
        handleConnectionError(e)
        resolve(null)
        return
      }

      tx.oncomplete = () => resolve(result)
      tx.onerror = (e) => {
        const error = (e.target as any)?.error
        handleConnectionError(error)
        resolve(null)
      }
    } catch (e) {
      handleConnectionError(e)
      resolve(null)
    }
  })
}

const unwrapStoredValue = <T>(raw: any): { value: T | null; cachedAt: number | null; isWrapped: boolean } => {
  if (raw && typeof raw === 'object') {
    const obj = raw as Record<string, any>
    if (Object.prototype.hasOwnProperty.call(obj, 'value') && typeof obj.cachedAt === 'number') {
      return { value: obj.value as T, cachedAt: obj.cachedAt, isWrapped: true }
    }
    if (typeof obj.cachedAt === 'number') {
      return { value: raw as T, cachedAt: obj.cachedAt, isWrapped: false }
    }
    if (typeof obj.timestamp === 'number') {
      return { value: raw as T, cachedAt: obj.timestamp, isWrapped: false }
    }
  }
  return { value: (raw ?? null) as T | null, cachedAt: null, isWrapped: false }
}

const isExpired = (cachedAt: number | null, now = Date.now()): boolean => {
  if (cachedAt === null) return true
  return (now - cachedAt) > APP_CACHE_TTL_MS
}

type EntryMeta = { key: string; cachedAt: number | null }

async function collectEntries(): Promise<EntryMeta[]> {
  const database = await openDB()
  if (!database) return []

  return await new Promise<EntryMeta[]>((resolve) => {
    try {
      const entries: EntryMeta[] = []
      const tx = database.transaction(STORE_NAME, 'readonly')
      const store = tx.objectStore(STORE_NAME)
      const cursorReq = store.openCursor()

      cursorReq.onsuccess = (event) => {
        const cursor = (event.target as IDBRequest<IDBCursorWithValue>).result
        if (cursor) {
          const { cachedAt } = unwrapStoredValue(cursor.value)
          entries.push({ key: String(cursor.key), cachedAt })
          cursor.continue()
        } else {
          resolve(entries)
        }
      }

      cursorReq.onerror = () => {
        handleConnectionError(cursorReq.error)
        resolve(entries)
      }
      tx.onerror = () => {
        handleConnectionError((tx as any)?.error)
        resolve(entries)
      }
    } catch (e) {
      handleConnectionError(e)
      resolve([])
    }
  })
}

async function cleanupAppCache(force = false): Promise<void> {
  const entries = await collectEntries()
  if (entries.length === 0) return

  const now = Date.now()
  const expiredKeys = entries.filter(e => isExpired(e.cachedAt, now)).map(e => e.key)
  const freshEntries = entries.filter(e => !isExpired(e.cachedAt, now))

  const overflow = freshEntries.length - APP_CACHE_MAX_ENTRIES
  if (overflow > 0) {
    freshEntries.sort((a, b) => (a.cachedAt ?? 0) - (b.cachedAt ?? 0))
    expiredKeys.push(...freshEntries.slice(0, overflow).map(e => e.key))
  }

  if (expiredKeys.length === 0 && !force) return

  await runTransaction<void>('readwrite', (store) => {
    expiredKeys.forEach((k) => store.delete(k))
  })
}

const scheduleCleanup = (force = false): void => {
  if (!isBrowser) return
  const now = Date.now()
  if (!force) {
    if (cleanupPromise) return
    if (now - lastCleanupRun < APP_CACHE_CLEANUP_INTERVAL_MS) return
  }

  cleanupPromise = cleanupAppCache(force).finally(() => {
    lastCleanupRun = Date.now()
    cleanupPromise = null
  })
}

const cacheCleanupReset = (): void => {
  cleanupPromise = null
  lastCleanupRun = Date.now()
}

export async function appCacheGet<T>(key: AppCacheKey): Promise<T | null> {
  const raw = await runTransaction<CacheEnvelope<T> | T>('readonly', (store) => store.get(key))
  const { value, cachedAt, isWrapped } = unwrapStoredValue<T>(raw)
  if (isExpired(cachedAt)) {
    void appCacheDelete(key)
    void scheduleCleanup()
    return null
  }

  // Backfill metadata for legacy entries without envelope
  if (!isWrapped && value !== null && value !== undefined) {
    void appCacheSet(key, value as Record<string, any> | Primitive)
  }

  void scheduleCleanup()
  return value
}

export async function appCacheSet<T extends Record<string, any> | Primitive>(key: AppCacheKey, value: T): Promise<void> {
  // Serialize to plain JSON to strip Vue reactivity proxies and other non-cloneable objects
  // IndexedDB structured clone algorithm cannot handle Proxy objects from Vue/Pinia
  const plainValue = JSON.parse(JSON.stringify(value)) as T
  const envelope: CacheEnvelope<T> = {
    value: plainValue,
    cachedAt: Date.now()
  }
  await runTransaction<void>('readwrite', (store) => {
    store.put(envelope, key)
  })
  void scheduleCleanup()
}

export async function appCacheDelete(key: AppCacheKey): Promise<void> {
  await runTransaction<void>('readwrite', (store) => {
    store.delete(key)
  })
  void scheduleCleanup()
}

export async function appCacheClearAll(opts?: { preserveTheme?: boolean }): Promise<void> {
  const preserveTheme = opts?.preserveTheme ?? true // Default to preserving theme

  // If preserving theme, save it first, clear everything, then restore it
  if (preserveTheme) {
    const themeSnapshot = await runTransaction<any>('readonly', (store) => store.get('theme:v1'))

    await runTransaction<void>('readwrite', (store) => {
      store.clear()
    })

    // Restore theme if it existed
    if (themeSnapshot) {
      await runTransaction<void>('readwrite', (store) => {
        store.put(themeSnapshot, 'theme:v1')
      })
    }
  } else {
    // Clear everything including theme
    await runTransaction<void>('readwrite', (store) => {
      store.clear()
    })
  }

  cacheCleanupReset()
}

/**
 * Close the AppCache database connection
 * CRITICAL: Must be called on page unload to prevent connection leaks
 */
export function appCacheCloseDB(): void {
  if (db && !isClosing) {
    isClosing = true
    try {
      db.close()
      console.info('[AppCache] Database connection closed')
    } catch (error) {
      console.warn('[AppCache] Error closing database:', error)
    }
    resetConnection()
  }
}


