import { supabaseAnonKey, supabaseUrl } from '@/supabase/config'

/**
 * Encryption Service for Finzen
 *
 * Provides AES-256-GCM encryption with per-user key derivation.
 * Uses Web Crypto API for hardware-accelerated performance.
 *
 * Security Model:
 * - Master secret stored in environment variable (never exposed to client in production)
 * - Per-user keys derived using PBKDF2 with 100,000 iterations
 * - Each user's data encrypted with their unique key
 * - Keys cached in memory for performance (cleared on logout)
 */

// Encryption is now mandatory - database has no plaintext columns

// Field mapping: plaintext field name -> encrypted column name
export const ENCRYPTED_FIELDS = {
  // Transactions
  amount: 'amount_encrypted',
  fiat_amount: 'fiat_amount_encrypted',
  payee: 'payee_encrypted',
  memo: 'memo_encrypted',
  asset_quantity: 'asset_quantity_encrypted',

  // Accounts
  current_balance: 'current_balance_encrypted',
  current_balance_fiat: 'current_balance_fiat_encrypted',

  // Budget entries
  budgeted_amount: 'budgeted_amount_encrypted',
  balance: 'balance_encrypted',

  // Net worth history
  assets: 'assets_encrypted',
  debts: 'debts_encrypted',
  net_worth: 'net_worth_encrypted',
  composition: 'composition_encrypted',

  // Portfolio snapshots
  funds_invested: 'funds_invested_encrypted',
  realized_profits: 'realized_profits_encrypted',

  // Account names
  account_name: 'name_encrypted',

  // Category names (budget_categories table)
  category_name: 'name_encrypted',

  // Tag names (transaction_tags table)
  tag_name: 'tag_name_encrypted'
} as const

// Target property mapping: when field key differs from actual object property
// e.g., 'account_name' -> 'name' means decrypted value goes into record.name
export const TARGET_PROPERTY: Partial<Record<keyof typeof ENCRYPTED_FIELDS, string>> = {
  account_name: 'name',
  category_name: 'name'
}

export type EncryptableField = keyof typeof ENCRYPTED_FIELDS

class EncryptionService {
  private keyCache = new Map<string, CryptoKey>()
  private hmacKeyCache = new Map<string, CryptoKey>()
  private decryptCache = new Map<string, string>()
  private nameHashCache = new Map<string, string>()
  private pendingKeyFetch = new Map<string, Promise<CryptoKey>>()
  private masterSecret: string | null = null
  private cacheHits = 0
  private cacheMisses = 0

  constructor() {
    // SECURITY: in production the master secret must NOT be shipped to the
    // browser. When VITE_ENCRYPTION_MASTER_SECRET is absent, keys and name
    // hashes are obtained from the `encryption` edge function instead (the
    // secret stays server-side). A local secret is only used in trusted
    // contexts (admin/backfill scripts, local dev) where it never reaches end
    // users' bundles.
    this.masterSecret = import.meta.env.VITE_ENCRYPTION_MASTER_SECRET || null

    if (!this.masterSecret) {
      console.info('[Encryption] No local master secret; deriving keys via the server endpoint.')
    }
  }

  /**
   * Call the `encryption` edge function with the current user's access token.
   * The function derives material from the server-held master secret, so the
   * secret never reaches the client bundle.
   */
  private async callEncryptionEndpoint<T>(body: Record<string, unknown>): Promise<T> {
    const { supabase } = await import('@/supabase/client')
    const { data } = await supabase.auth.getSession()
    const token = data?.session?.access_token
    if (!token) {
      throw new Error('Not authenticated: cannot obtain encryption material')
    }

    const url = `${supabaseUrl}/functions/v1/encryption`
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
        apikey: supabaseAnonKey
      },
      body: JSON.stringify(body)
    })

    if (!res.ok) {
      const err = await res.json().catch(() => ({}))
      throw new Error(err?.error || `Encryption endpoint failed (${res.status})`)
    }
    return res.json() as Promise<T>
  }

  /**
   * Check if encryption is properly configured.
   * Always true: either a local master secret is present (admin/dev) or keys are
   * obtained from the server endpoint (production).
   */
  isConfigured(): boolean {
    return true
  }

  /**
   * Derive per-user encryption key using PBKDF2
   * Keys are cached in memory for performance
   *
   * @param userId - The user's unique ID
   * @returns CryptoKey for AES-256-GCM operations
   */
  async getUserKey(userId: string): Promise<CryptoKey> {
    // Check cache first
    if (this.keyCache.has(userId)) {
      this.cacheHits++
      return this.keyCache.get(userId)!
    }

    this.cacheMisses++

    // De-duplicate concurrent first-time requests (e.g. parallel decryptBatch)
    // so we only derive/fetch the key once.
    const inFlight = this.pendingKeyFetch.get(userId)
    if (inFlight) return inFlight

    const promise = (this.masterSecret
      ? this.deriveUserKeyLocally(userId)
      : this.fetchUserKey(userId)
    )
      .then(key => {
        this.keyCache.set(userId, key)
        this.pendingKeyFetch.delete(userId)
        return key
      })
      .catch(err => {
        this.pendingKeyFetch.delete(userId)
        throw err
      })

    this.pendingKeyFetch.set(userId, promise)
    return promise
  }

  /**
   * Derive the per-user AES key locally from a master secret.
   * Only used in trusted contexts (admin/backfill scripts, local dev) where the
   * master secret is available and never shipped to end users.
   */
  private async deriveUserKeyLocally(userId: string): Promise<CryptoKey> {
    // Combine master secret with userId for per-user derivation
    const password = this.masterSecret! + userId
    const passwordBuffer = new TextEncoder().encode(password)
    const saltBuffer = new TextEncoder().encode(userId)

    // Import password as key material
    const keyMaterial = await crypto.subtle.importKey(
      'raw',
      passwordBuffer,
      'PBKDF2',
      false,
      ['deriveBits', 'deriveKey']
    )

    // Derive AES-256-GCM key with 100,000 iterations
    return crypto.subtle.deriveKey(
      {
        name: 'PBKDF2',
        salt: saltBuffer,
        iterations: 100000,
        hash: 'SHA-256'
      },
      keyMaterial,
      { name: 'AES-GCM', length: 256 },
      false, // Not extractable
      ['encrypt', 'decrypt']
    )
  }

  /**
   * Fetch the per-user AES key bytes from the `encryption` edge function and
   * import them as a non-extractable AES-GCM key. The bytes are PBKDF2-derived
   * server-side and are identical to the locally-derived key, so existing data
   * decrypts unchanged.
   */
  private async fetchUserKey(userId: string): Promise<CryptoKey> {
    // The endpoint only ever returns the *authenticated* user's key. Deriving a
    // different user's key requires a local master secret (admin context).
    const currentUserId = await this.getCurrentUserId()
    if (userId !== currentUserId) {
      throw new Error('Cannot obtain an encryption key for a different user without a local master secret')
    }

    const { key } = await this.callEncryptionEndpoint<{ key: string }>({ action: 'get-key' })
    const raw = Uint8Array.from(atob(key), c => c.charCodeAt(0))
    return crypto.subtle.importKey(
      'raw',
      raw,
      { name: 'AES-GCM' },
      false, // Not extractable
      ['encrypt', 'decrypt']
    )
  }

  /**
   * Get HMAC key for deterministic hashing (used for uniqueness constraints)
   * Keys are cached in memory for performance
   *
   * @param userId - The user's unique ID
   * @returns CryptoKey for HMAC-SHA256 operations
   */
  async getHmacKey(userId: string): Promise<CryptoKey> {
    if (this.hmacKeyCache.has(userId)) {
      return this.hmacKeyCache.get(userId)!
    }

    if (!this.masterSecret) {
      throw new Error('Encryption master secret not configured')
    }

    // Combine master secret with userId for per-user HMAC key
    const keyMaterial = new TextEncoder().encode(this.masterSecret + userId)

    const key = await crypto.subtle.importKey(
      'raw',
      keyMaterial,
      { name: 'HMAC', hash: 'SHA-256' },
      false,
      ['sign']
    )

    this.hmacKeyCache.set(userId, key)
    return key
  }

  /**
   * Compute a deterministic hash for uniqueness constraints
   * Same name + same user always produces the same hash
   * Different names or different users produce different hashes
   *
   * @param name - The name to hash (will be trimmed, case-sensitive)
   * @param userId - User ID for per-user isolation
   * @returns Base64-encoded HMAC-SHA256 hash
   */
  async computeNameHash(name: string, userId: string): Promise<string> {
    const trimmed = name.trim()

    // Local path (admin/backfill scripts, local dev): the master secret is the
    // HMAC key material, so hashing can happen in-process.
    if (this.masterSecret) {
      const key = await this.getHmacKey(userId)
      // Normalize: trim whitespace only (case-sensitive to match original constraint)
      const data = new TextEncoder().encode(trimmed)
      const signature = await crypto.subtle.sign('HMAC', key, data)
      return btoa(String.fromCharCode(...new Uint8Array(signature)))
    }

    // Server path (production): the HMAC key cannot be sent to the browser
    // without revealing the master secret, so the hash is computed by the edge
    // function. Results are deterministic, so they are safe to cache.
    const cacheKey = `${userId}:${trimmed}`
    const cached = this.nameHashCache.get(cacheKey)
    if (cached) return cached

    const { hashes } = await this.callEncryptionEndpoint<{ hashes: Record<string, string> }>({
      action: 'hash-names',
      names: [trimmed]
    })
    const hash = hashes?.[trimmed]
    if (!hash) {
      throw new Error('Failed to compute name hash')
    }
    this.nameHashCache.set(cacheKey, hash)
    return hash
  }

  /**
   * Encrypt a plaintext string using AES-256-GCM
   * Returns base64-encoded ciphertext with IV prepended
   *
   * @param plaintext - String to encrypt
   * @param key - CryptoKey from getUserKey()
   * @returns Base64-encoded ciphertext
   */
  async encrypt(plaintext: string, key: CryptoKey): Promise<string> {
    // Generate random 12-byte IV (recommended for GCM)
    const iv = crypto.getRandomValues(new Uint8Array(12))
    const plaintextBuffer = new TextEncoder().encode(plaintext)

    // Encrypt using AES-256-GCM
    const ciphertext = await crypto.subtle.encrypt(
      { name: 'AES-GCM', iv },
      key,
      plaintextBuffer
    )

    // Prepend IV to ciphertext (IV is not secret, just unique)
    const combined = new Uint8Array(iv.length + ciphertext.byteLength)
    combined.set(iv, 0)
    combined.set(new Uint8Array(ciphertext), iv.length)

    // Convert to base64 for storage
    return btoa(String.fromCharCode(...combined))
  }

  /**
   * Decrypt a base64-encoded ciphertext
   *
   * @param ciphertext - Base64-encoded ciphertext from encrypt()
   * @param key - CryptoKey from getUserKey()
   * @returns Original plaintext string
   */
  async decrypt(ciphertext: string, key: CryptoKey): Promise<string> {
    // Check decrypt cache
    const cacheKey = ciphertext // We use ciphertext as cache key since same ciphertext = same plaintext
    if (this.decryptCache.has(cacheKey)) {
      return this.decryptCache.get(cacheKey)!
    }

    // Decode base64
    const combined = Uint8Array.from(atob(ciphertext), c => c.charCodeAt(0))

    // Extract IV (first 12 bytes) and ciphertext (rest)
    const iv = combined.slice(0, 12)
    const data = combined.slice(12)

    // Decrypt using AES-256-GCM
    const plaintextBuffer = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv },
      key,
      data
    )

    const plaintext = new TextDecoder().decode(plaintextBuffer)

    // Cache for future use
    this.decryptCache.set(cacheKey, plaintext)
    return plaintext
  }

  /**
   * Encrypt a value, handling null/undefined safely
   *
   * @param value - Value to encrypt (will be stringified)
   * @param key - CryptoKey from getUserKey()
   * @returns Encrypted string or null if value is null/undefined
   */
  async encryptField(value: unknown, key: CryptoKey): Promise<string | null> {
    if (value === null || value === undefined) {
      return null
    }
    return this.encrypt(String(value), key)
  }

  /**
   * Decrypt a field value, handling null/undefined safely
   *
   * @param ciphertext - Encrypted value or null
   * @param key - CryptoKey from getUserKey()
   * @returns Decrypted string or null
   */
  async decryptField(ciphertext: string | null | undefined, key: CryptoKey): Promise<string | null> {
    if (!ciphertext) {
      return null
    }
    return this.decrypt(ciphertext, key)
  }

  /**
   * Encrypt multiple fields in a record
   * Returns a new object with encrypted fields added
   *
   * @param record - Object containing plaintext fields
   * @param fields - Array of field names to encrypt
   * @param userId - User ID for key derivation
   * @returns Object with added encrypted fields (original fields preserved)
   */
  async encryptRecord<T extends Record<string, unknown>>(
    record: T,
    fields: EncryptableField[],
    userId: string
  ): Promise<T & Record<string, string | null>> {
    const key = await this.getUserKey(userId)
    const encrypted: Record<string, string | null> = {}

    await Promise.all(
      fields.map(async field => {
        const encryptedFieldName = ENCRYPTED_FIELDS[field]
        const value = record[field]
        encrypted[encryptedFieldName] = await this.encryptField(value, key)
      })
    )

    return { ...record, ...encrypted }
  }

  /**
   * Decrypt multiple fields in a record
   * Returns a new object with decrypted plaintext fields
   *
   * @param record - Object containing encrypted fields
   * @param fields - Array of field names to decrypt
   * @param userId - User ID for key derivation
   * @returns Object with decrypted plaintext fields
   */
  async decryptRecord<T extends Record<string, unknown>>(
    record: T,
    fields: EncryptableField[],
    userId: string
  ): Promise<T> {
    const key = await this.getUserKey(userId)
    const decrypted: Record<string, unknown> = { ...record }

    await Promise.all(
      fields.map(async field => {
        const encryptedFieldName = ENCRYPTED_FIELDS[field]
        const ciphertext = record[encryptedFieldName] as string | null | undefined
        // Use target property if mapped (e.g., account_name -> name)
        const targetProp = TARGET_PROPERTY[field] || field

        if (ciphertext) {
          try {
            const plaintext = await this.decryptField(ciphertext, key)
            const parsed = this.parseValue(plaintext, field)
            decrypted[targetProp] = parsed
          } catch (err) {
            console.error(`[Encryption] Failed to decrypt ${field}:`, err)
            // Set default value on decryption failure
            decrypted[targetProp] = this.getDefaultValue(field)
          }
        } else {
          // Set default value if no encrypted data
          decrypted[targetProp] = this.getDefaultValue(field)
        }
      })
    )

    return decrypted as T
  }

  /**
   * Batch encrypt multiple records
   * Processes in parallel for performance
   *
   * @param records - Array of records to encrypt
   * @param fields - Fields to encrypt in each record
   * @param userId - User ID for key derivation
   * @returns Array of records with encrypted fields added
   */
  async encryptBatch<T extends Record<string, unknown>>(
    records: T[],
    fields: EncryptableField[],
    userId: string
  ): Promise<Array<T & Record<string, string | null>>> {
    return Promise.all(
      records.map(record => this.encryptRecord(record, fields, userId))
    )
  }

  /**
   * Batch decrypt multiple records
   * Processes in parallel for performance
   *
   * @param records - Array of records with encrypted fields
   * @param fields - Fields to decrypt in each record
   * @param userId - User ID for key derivation
   * @returns Array of records with decrypted plaintext fields
   */
  async decryptBatch<T extends Record<string, unknown>>(
    records: T[],
    fields: EncryptableField[],
    userId: string
  ): Promise<T[]> {
    return Promise.all(
      records.map(record => this.decryptRecord(record, fields, userId))
    )
  }

  /**
   * Parse decrypted string back to original type
   * Numbers are parsed, JSONB fields parsed as JSON, strings kept as-is
   */
  private parseValue(value: string | null, field: string): unknown {
    if (value === null) return null

    // JSONB fields (need to be parsed as JSON)
    const jsonbFields = ['composition']
    if (jsonbFields.includes(field)) {
      try {
        return JSON.parse(value)
      } catch {
        console.error(`[Encryption] Failed to parse JSON for field ${field}`)
        return null
      }
    }

    // Numeric fields
    const numericFields = [
      'amount', 'fiat_amount', 'asset_quantity',
      'current_balance', 'current_balance_fiat',
      'budgeted_amount', 'balance',
      'assets', 'debts', 'net_worth',
      'funds_invested', 'realized_profit'
    ]

    if (numericFields.includes(field)) {
      const parsed = parseFloat(value)
      return isNaN(parsed) ? null : parsed
    }

    // String fields (payee, memo, etc.)
    return value
  }

  /**
   * Get default value for a field when decryption fails or data is missing
   * Ensures required fields are always populated with appropriate defaults
   */
  private getDefaultValue(field: EncryptableField): unknown {
    // Numeric fields default to 0
    const numericFields = [
      'amount', 'fiat_amount', 'asset_quantity',
      'current_balance', 'current_balance_fiat',
      'budgeted_amount', 'balance',
      'assets', 'debts', 'net_worth',
      'funds_invested', 'realized_profit'
    ]
    if (numericFields.includes(field)) {
      return 0
    }

    // JSONB fields default to empty object
    if (field === 'composition') {
      return {}
    }

    // String fields default to empty string
    return ''
  }

  /**
   * Get current user ID from auth store
   * Used by batch operations that don't receive userId
   */
  async getCurrentUserId(): Promise<string> {
    const { useAuthStore } = await import('@/stores/auth')
    const auth = useAuthStore()
    if (!auth.user?.id) {
      throw new Error('User not authenticated')
    }
    return auth.user.id
  }

  /**
   * Clear all caches (call on logout)
   */
  clearCache(): void {
    this.keyCache.clear()
    this.hmacKeyCache.clear()
    this.decryptCache.clear()
    this.nameHashCache.clear()
    this.pendingKeyFetch.clear()
    this.cacheHits = 0
    this.cacheMisses = 0
  }

  /**
   * Get cache statistics for monitoring
   */
  getCacheStats(): { keyCount: number; decryptCount: number; hits: number; misses: number } {
    return {
      keyCount: this.keyCache.size,
      decryptCount: this.decryptCache.size,
      hits: this.cacheHits,
      misses: this.cacheMisses
    }
  }
}

// Singleton instance
export const encryption = new EncryptionService()
