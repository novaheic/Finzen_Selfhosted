/**
 * Tests for Encryption Service
 *
 * These tests ensure that:
 * 1. Encrypt and decrypt round-trip correctly
 * 2. Different users get different encryption keys
 * 3. Encrypted output is not plaintext (actually encrypted)
 * 4. Null/undefined values are handled correctly
 * 5. Batch operations work correctly
 * 6. Performance is acceptable
 * 7. Cache improves performance
 */

import { describe, it, expect, beforeEach, vi, afterEach } from 'vitest'

// Set up environment variable before importing encryption module
vi.stubEnv('VITE_ENCRYPTION_MASTER_SECRET', 'test-secret-for-unit-tests-only-32bytes!')

// Import after env is set up
import { encryption, ENCRYPTED_FIELDS, type EncryptableField } from '@/utils/encryption'

describe('EncryptionService', () => {
  beforeEach(() => {
    // Clear caches before each test
    encryption.clearCache()
  })

  afterEach(() => {
    encryption.clearCache()
  })

  describe('Configuration', () => {
    it('should be properly configured with test secret', () => {
      expect(encryption.isConfigured()).toBe(true)
    })
  })

  describe('Key Derivation', () => {
    it('should derive a key for a user', async () => {
      const key = await encryption.getUserKey('user-123')
      expect(key).toBeDefined()
      expect(key.type).toBe('secret')
      expect(key.algorithm.name).toBe('AES-GCM')
    })

    it('should return the same key for the same user (caching)', async () => {
      const key1 = await encryption.getUserKey('user-123')
      const key2 = await encryption.getUserKey('user-123')
      expect(key1).toBe(key2) // Same reference (cached)
    })

    it('should derive different keys for different users', async () => {
      const key1 = await encryption.getUserKey('user-1')
      const key2 = await encryption.getUserKey('user-2')

      // Keys are CryptoKey objects, can't compare directly
      // But we can verify they encrypt differently
      const plaintext = 'test-value'
      const encrypted1 = await encryption.encrypt(plaintext, key1)
      const encrypted2 = await encryption.encrypt(plaintext, key2)

      // Same plaintext, different keys = different ciphertext
      expect(encrypted1).not.toBe(encrypted2)
    })
  })

  describe('Encrypt/Decrypt Round-Trip', () => {
    it('should encrypt and decrypt a string correctly', async () => {
      const key = await encryption.getUserKey('user-123')
      const plaintext = 'Hello, World!'

      const encrypted = await encryption.encrypt(plaintext, key)
      const decrypted = await encryption.decrypt(encrypted, key)

      expect(decrypted).toBe(plaintext)
    })

    it('should encrypt and decrypt numbers correctly', async () => {
      const key = await encryption.getUserKey('user-123')
      const plaintext = '12345.67'

      const encrypted = await encryption.encrypt(plaintext, key)
      const decrypted = await encryption.decrypt(encrypted, key)

      expect(decrypted).toBe(plaintext)
      expect(parseFloat(decrypted)).toBe(12345.67)
    })

    it('should encrypt and decrypt empty string', async () => {
      const key = await encryption.getUserKey('user-123')
      const plaintext = ''

      const encrypted = await encryption.encrypt(plaintext, key)
      const decrypted = await encryption.decrypt(encrypted, key)

      expect(decrypted).toBe(plaintext)
    })

    it('should encrypt and decrypt unicode characters', async () => {
      const key = await encryption.getUserKey('user-123')
      const plaintext = '日本語 🎉 émoji café'

      const encrypted = await encryption.encrypt(plaintext, key)
      const decrypted = await encryption.decrypt(encrypted, key)

      expect(decrypted).toBe(plaintext)
    })

    it('should encrypt and decrypt long strings', async () => {
      const key = await encryption.getUserKey('user-123')
      const plaintext = 'A'.repeat(10000)

      const encrypted = await encryption.encrypt(plaintext, key)
      const decrypted = await encryption.decrypt(encrypted, key)

      expect(decrypted).toBe(plaintext)
    })
  })

  describe('Encryption Security', () => {
    it('should produce different ciphertext for same plaintext (random IV)', async () => {
      const key = await encryption.getUserKey('user-123')
      const plaintext = 'test-value'

      const encrypted1 = await encryption.encrypt(plaintext, key)
      const encrypted2 = await encryption.encrypt(plaintext, key)

      // Same plaintext encrypted twice should produce different ciphertext
      // because each encryption uses a random IV
      expect(encrypted1).not.toBe(encrypted2)
    })

    it('should not contain plaintext in ciphertext', async () => {
      const key = await encryption.getUserKey('user-123')
      const plaintext = 'sensitive-data-12345'

      const encrypted = await encryption.encrypt(plaintext, key)

      // Ciphertext should not contain the plaintext
      expect(encrypted).not.toContain('sensitive')
      expect(encrypted).not.toContain('12345')
      // Should be base64 encoded
      expect(encrypted).toMatch(/^[A-Za-z0-9+/=]+$/)
    })

    it('should fail to decrypt with wrong key', async () => {
      const key1 = await encryption.getUserKey('user-1')
      const key2 = await encryption.getUserKey('user-2')
      const plaintext = 'secret-message'

      const encrypted = await encryption.encrypt(plaintext, key1)

      // Trying to decrypt with wrong key should throw
      await expect(encryption.decrypt(encrypted, key2)).rejects.toThrow()
    })

    it('should fail to decrypt corrupted ciphertext', async () => {
      const key = await encryption.getUserKey('user-123')

      const corrupted = 'not-valid-ciphertext'

      await expect(encryption.decrypt(corrupted, key)).rejects.toThrow()
    })
  })

  describe('Null/Undefined Handling', () => {
    it('should return null for null value', async () => {
      const key = await encryption.getUserKey('user-123')
      const result = await encryption.encryptField(null, key)
      expect(result).toBeNull()
    })

    it('should return null for undefined value', async () => {
      const key = await encryption.getUserKey('user-123')
      const result = await encryption.encryptField(undefined, key)
      expect(result).toBeNull()
    })

    it('should return null when decrypting null', async () => {
      const key = await encryption.getUserKey('user-123')
      const result = await encryption.decryptField(null, key)
      expect(result).toBeNull()
    })

    it('should return null when decrypting undefined', async () => {
      const key = await encryption.getUserKey('user-123')
      const result = await encryption.decryptField(undefined, key)
      expect(result).toBeNull()
    })
  })

  describe('Record Operations', () => {
    it('should encrypt specified fields in a record', async () => {
      const record = {
        id: 'tx-123',
        user_id: 'user-123',
        amount: 150.50,
        payee: 'Amazon',
        memo: 'Books',
        date: '2024-01-15'
      }

      const encrypted = await encryption.encryptRecord(
        record,
        ['amount', 'payee', 'memo'],
        'user-123'
      )

      // Original fields should still exist
      expect(encrypted.id).toBe('tx-123')
      expect(encrypted.amount).toBe(150.50)
      expect(encrypted.payee).toBe('Amazon')
      expect(encrypted.date).toBe('2024-01-15')

      // Encrypted fields should be added
      expect(encrypted.amount_encrypted).toBeDefined()
      expect(encrypted.payee_encrypted).toBeDefined()
      expect(encrypted.memo_encrypted).toBeDefined()

      // Encrypted fields should be base64
      expect(encrypted.amount_encrypted).toMatch(/^[A-Za-z0-9+/=]+$/)
      expect(encrypted.payee_encrypted).toMatch(/^[A-Za-z0-9+/=]+$/)
    })

    it('should decrypt specified fields in a record', async () => {
      const original = {
        id: 'tx-123',
        user_id: 'user-123',
        amount: 150.50,
        payee: 'Amazon',
        memo: 'Books'
      }

      // First encrypt
      const encrypted = await encryption.encryptRecord(
        original,
        ['amount', 'payee', 'memo'],
        'user-123'
      )

      // Simulate what comes from database (only encrypted fields)
      const fromDb = {
        id: encrypted.id,
        user_id: encrypted.user_id,
        amount_encrypted: encrypted.amount_encrypted,
        payee_encrypted: encrypted.payee_encrypted,
        memo_encrypted: encrypted.memo_encrypted
      }

      // Decrypt
      const decrypted = await encryption.decryptRecord(
        fromDb,
        ['amount', 'payee', 'memo'],
        'user-123'
      )

      expect(decrypted.amount).toBe(150.50) // Parsed as number
      expect(decrypted.payee).toBe('Amazon')
      expect(decrypted.memo).toBe('Books')
    })

    it('should handle null fields in record', async () => {
      const record = {
        id: 'tx-123',
        amount: 100,
        payee: null,
        memo: undefined
      }

      const encrypted = await encryption.encryptRecord(
        record,
        ['amount', 'payee', 'memo'],
        'user-123'
      )

      expect(encrypted.amount_encrypted).toBeDefined() // Encrypted
      expect(encrypted.payee_encrypted).toBeNull() // Null preserved
      expect(encrypted.memo_encrypted).toBeNull() // Undefined becomes null
    })
  })

  describe('Batch Operations', () => {
    it('should encrypt batch of records', async () => {
      const records = [
        { id: '1', amount: 100, payee: 'Store A' },
        { id: '2', amount: 200, payee: 'Store B' },
        { id: '3', amount: 300, payee: 'Store C' }
      ]

      const encrypted = await encryption.encryptBatch(
        records,
        ['amount', 'payee'],
        'user-123'
      )

      expect(encrypted).toHaveLength(3)
      expect(encrypted[0].amount_encrypted).toBeDefined()
      expect(encrypted[1].amount_encrypted).toBeDefined()
      expect(encrypted[2].amount_encrypted).toBeDefined()
    })

    it('should decrypt batch of records', async () => {
      const records = [
        { id: '1', amount: 100, payee: 'Store A' },
        { id: '2', amount: 200, payee: 'Store B' },
        { id: '3', amount: 300, payee: 'Store C' }
      ]

      // Encrypt first
      const encrypted = await encryption.encryptBatch(
        records,
        ['amount', 'payee'],
        'user-123'
      )

      // Simulate DB (remove plaintext, keep encrypted)
      const fromDb = encrypted.map(r => ({
        id: r.id,
        amount_encrypted: r.amount_encrypted,
        payee_encrypted: r.payee_encrypted
      }))

      // Decrypt
      const decrypted = await encryption.decryptBatch(
        fromDb,
        ['amount', 'payee'],
        'user-123'
      )

      expect(decrypted[0].amount).toBe(100)
      expect(decrypted[0].payee).toBe('Store A')
      expect(decrypted[1].amount).toBe(200)
      expect(decrypted[2].amount).toBe(300)
    })

    it('should handle empty batch', async () => {
      const encrypted = await encryption.encryptBatch([], ['amount'], 'user-123')
      expect(encrypted).toEqual([])

      const decrypted = await encryption.decryptBatch([], ['amount'], 'user-123')
      expect(decrypted).toEqual([])
    })
  })

  describe('Performance', () => {
    it('should encrypt 100 records in under 5000ms', async () => {
      const records = Array.from({ length: 100 }, (_, i) => ({
        id: `tx-${i}`,
        amount: Math.random() * 1000,
        payee: `Payee ${i}`,
        memo: `This is memo number ${i}`
      }))

      const start = performance.now()
      await encryption.encryptBatch(records, ['amount', 'payee', 'memo'], 'user-123')
      const duration = performance.now() - start

      console.log(`Encrypted 100 records in ${duration.toFixed(2)}ms`)
      // Note: Node.js Web Crypto polyfill is slower than browser native
      // In production browser, expect ~50-100ms for 100 records
      expect(duration).toBeLessThan(5000)
    })

    it('should decrypt 100 records in under 5000ms', async () => {
      const records = Array.from({ length: 100 }, (_, i) => ({
        id: `tx-${i}`,
        amount: Math.random() * 1000,
        payee: `Payee ${i}`,
        memo: `This is memo number ${i}`
      }))

      // Encrypt first
      const encrypted = await encryption.encryptBatch(
        records,
        ['amount', 'payee', 'memo'],
        'user-123'
      )

      // Clear cache to test cold decryption
      encryption.clearCache()

      const start = performance.now()
      await encryption.decryptBatch(encrypted, ['amount', 'payee', 'memo'], 'user-123')
      const duration = performance.now() - start

      console.log(`Decrypted 100 records in ${duration.toFixed(2)}ms`)
      // Note: Node.js Web Crypto polyfill is slower than browser native
      // In production browser, expect ~50-100ms for 100 records
      expect(duration).toBeLessThan(5000)
    })

    it('should benefit from key caching', async () => {
      // First call - cold (includes key derivation)
      const start1 = performance.now()
      await encryption.getUserKey('user-perf-test')
      const duration1 = performance.now() - start1

      // Second call - cached
      const start2 = performance.now()
      await encryption.getUserKey('user-perf-test')
      const duration2 = performance.now() - start2

      console.log(`Key derivation: ${duration1.toFixed(2)}ms (cold), ${duration2.toFixed(2)}ms (cached)`)

      // Cached should be much faster
      expect(duration2).toBeLessThan(duration1 / 10)
    })
  })

  describe('Cache Management', () => {
    it('should track cache statistics', async () => {
      encryption.clearCache()

      // Miss
      await encryption.getUserKey('user-1')
      // Hit
      await encryption.getUserKey('user-1')
      // Miss
      await encryption.getUserKey('user-2')
      // Hit
      await encryption.getUserKey('user-2')

      const stats = encryption.getCacheStats()
      expect(stats.keyCount).toBe(2)
      expect(stats.hits).toBe(2)
      expect(stats.misses).toBe(2)
    })

    it('should clear all caches', () => {
      // Populate caches
      encryption.getUserKey('user-1')
      encryption.getUserKey('user-2')

      encryption.clearCache()

      const stats = encryption.getCacheStats()
      expect(stats.keyCount).toBe(0)
      expect(stats.decryptCount).toBe(0)
      expect(stats.hits).toBe(0)
      expect(stats.misses).toBe(0)
    })
  })

  describe('Field Mapping', () => {
    it('should have correct field mappings', () => {
      expect(ENCRYPTED_FIELDS.amount).toBe('amount_encrypted')
      expect(ENCRYPTED_FIELDS.payee).toBe('payee_encrypted')
      expect(ENCRYPTED_FIELDS.memo).toBe('memo_encrypted')
      expect(ENCRYPTED_FIELDS.current_balance).toBe('current_balance_encrypted')
    })

    it('should cover all required fields', () => {
      const requiredFields: EncryptableField[] = [
        'amount', 'fiat_amount', 'payee', 'memo', 'asset_quantity',
        'current_balance', 'current_balance_fiat',
        'budgeted_amount',
        'assets', 'debts', 'net_worth',
        'funds_invested', 'realized_profits'
      ]

      for (const field of requiredFields) {
        expect(ENCRYPTED_FIELDS[field]).toBeDefined()
        expect(ENCRYPTED_FIELDS[field]).toContain('_encrypted')
      }
    })

    it('should have name encryption mappings', () => {
      expect(ENCRYPTED_FIELDS.account_name).toBe('name_encrypted')
      expect(ENCRYPTED_FIELDS.category_name).toBe('name_encrypted')
      expect(ENCRYPTED_FIELDS.tag_name).toBe('tag_name_encrypted')
    })
  })

  describe('Name Hash (HMAC)', () => {
    it('should compute a hash for a name', async () => {
      const hash = await encryption.computeNameHash('Test Name', 'user-123')
      expect(hash).toBeDefined()
      expect(typeof hash).toBe('string')
      // Base64 encoded SHA-256 HMAC is 44 characters
      expect(hash.length).toBe(44)
    })

    it('should produce the same hash for the same name and user', async () => {
      const hash1 = await encryption.computeNameHash('Test Name', 'user-123')
      const hash2 = await encryption.computeNameHash('Test Name', 'user-123')
      expect(hash1).toBe(hash2)
    })

    it('should produce the same hash regardless of case', async () => {
      const hash1 = await encryption.computeNameHash('Test Name', 'user-123')
      const hash2 = await encryption.computeNameHash('TEST NAME', 'user-123')
      const hash3 = await encryption.computeNameHash('test name', 'user-123')
      expect(hash1).toBe(hash2)
      expect(hash2).toBe(hash3)
    })

    it('should produce the same hash regardless of whitespace', async () => {
      const hash1 = await encryption.computeNameHash('Test Name', 'user-123')
      const hash2 = await encryption.computeNameHash('  Test Name  ', 'user-123')
      expect(hash1).toBe(hash2)
    })

    it('should produce different hashes for different names', async () => {
      const hash1 = await encryption.computeNameHash('Name One', 'user-123')
      const hash2 = await encryption.computeNameHash('Name Two', 'user-123')
      expect(hash1).not.toBe(hash2)
    })

    it('should produce different hashes for different users', async () => {
      const hash1 = await encryption.computeNameHash('Same Name', 'user-1')
      const hash2 = await encryption.computeNameHash('Same Name', 'user-2')
      expect(hash1).not.toBe(hash2)
    })

    it('should cache HMAC keys for performance', async () => {
      // Clear cache
      encryption.clearCache()

      // First call - derives key
      const start1 = performance.now()
      await encryption.computeNameHash('Test1', 'user-perf')
      const duration1 = performance.now() - start1

      // Second call - uses cached key
      const start2 = performance.now()
      await encryption.computeNameHash('Test2', 'user-perf')
      const duration2 = performance.now() - start2

      console.log(`HMAC: ${duration1.toFixed(2)}ms (cold), ${duration2.toFixed(2)}ms (cached)`)

      // Cached should be faster
      expect(duration2).toBeLessThan(duration1)
    })
  })

  describe('Name Encryption Integration', () => {
    it('should encrypt and decrypt account names correctly', async () => {
      const record = {
        id: 'acc-1',
        user_id: 'user-123',
        name: 'Chase Checking',
        current_balance: 1000
      }

      const encrypted = await encryption.encryptRecord(
        record,
        ['account_name'],
        'user-123'
      )

      expect(encrypted.name_encrypted).toBeDefined()
      expect(encrypted.name_encrypted).not.toBe(record.name)

      const decrypted = await encryption.decryptRecord(
        encrypted,
        ['account_name'],
        'user-123'
      )

      expect(decrypted.name).toBe('Chase Checking')
    })

    it('should encrypt and decrypt category names correctly', async () => {
      const record = {
        id: 'cat-1',
        user_id: 'user-123',
        name: 'Groceries'
      }

      const encrypted = await encryption.encryptRecord(
        record,
        ['category_name'],
        'user-123'
      )

      expect(encrypted.name_encrypted).toBeDefined()

      const decrypted = await encryption.decryptRecord(
        encrypted,
        ['category_name'],
        'user-123'
      )

      expect(decrypted.name).toBe('Groceries')
    })

    it('should encrypt and decrypt tag names correctly', async () => {
      const record = {
        id: 'tag-1',
        user_id: 'user-123',
        tag_name: 'Coffee Shop'
      }

      const encrypted = await encryption.encryptRecord(
        record,
        ['tag_name'],
        'user-123'
      )

      expect(encrypted.tag_name_encrypted).toBeDefined()

      const decrypted = await encryption.decryptRecord(
        encrypted,
        ['tag_name'],
        'user-123'
      )

      expect(decrypted.tag_name).toBe('Coffee Shop')
    })
  })
})
