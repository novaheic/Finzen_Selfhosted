/**
 * Validate Encryption Script
 *
 * Compares decrypted values against plaintext values to ensure encryption
 * is working correctly. Run this during the validation period.
 *
 * Usage:
 *   npx tsx scripts/validate-encryption.ts
 */

import { createClient } from '@supabase/supabase-js'
import { readFileSync } from 'fs'
import { resolve, dirname } from 'path'
import { fileURLToPath } from 'url'

const __filename = fileURLToPath(import.meta.url)
const __dirname = dirname(__filename)

// Parse .env.local file manually
function loadEnv(): Record<string, string> {
  const envPath = resolve(__dirname, '../.env.local')
  const content = readFileSync(envPath, 'utf-8')
  const env: Record<string, string> = {}
  for (const line of content.split('\n')) {
    const trimmed = line.trim()
    if (!trimmed || trimmed.startsWith('#')) continue
    const match = trimmed.match(/^([^=]+)=(.*)$/)
    if (match) {
      env[match[1].trim()] = match[2].trim()
    }
  }
  return env
}

const env = loadEnv()
const SUPABASE_URL = env.VITE_SUPABASE_URL
const SUPABASE_KEY = env.VITE_SUPABASE_ANON_KEY
const MASTER_SECRET = env.VITE_ENCRYPTION_MASTER_SECRET

if (!SUPABASE_URL || !SUPABASE_KEY) {
  console.error('Missing VITE_SUPABASE_URL or VITE_SUPABASE_ANON_KEY')
  process.exit(1)
}

if (!MASTER_SECRET) {
  console.error('Missing VITE_ENCRYPTION_MASTER_SECRET')
  process.exit(1)
}

const supabase = createClient(SUPABASE_URL, SUPABASE_KEY)

// Crypto utilities
const encoder = new TextEncoder()
const decoder = new TextDecoder()

async function deriveKey(userId: string): Promise<CryptoKey> {
  const password = MASTER_SECRET + userId
  const passwordBuffer = encoder.encode(password)
  const saltBuffer = encoder.encode(userId)

  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    passwordBuffer,
    'PBKDF2',
    false,
    ['deriveBits', 'deriveKey']
  )

  return crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: saltBuffer,
      iterations: 100000,
      hash: 'SHA-256'
    },
    keyMaterial,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  )
}

async function decrypt(ciphertext: string, key: CryptoKey): Promise<string> {
  const combined = Uint8Array.from(atob(ciphertext), c => c.charCodeAt(0))
  const iv = combined.slice(0, 12)
  const data = combined.slice(12)

  const plaintextBuffer = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv },
    key,
    data
  )

  return decoder.decode(plaintextBuffer)
}

interface ValidationResult {
  table: string
  total: number
  matched: number
  mismatched: number
  missing_encrypted: number
  errors: number
  mismatches: Array<{ id: string; field: string; plaintext: any; decrypted: any }>
}

async function validateTransactions(): Promise<ValidationResult> {
  console.log('\n📋 Validating transactions...')

  const result: ValidationResult = {
    table: 'transactions',
    total: 0,
    matched: 0,
    mismatched: 0,
    missing_encrypted: 0,
    errors: 0,
    mismatches: []
  }

  const { data, error } = await supabase
    .from('transactions')
    .select('id, user_id, amount, fiat_amount, payee, asset_quantity, amount_encrypted, fiat_amount_encrypted, payee_encrypted, asset_quantity_encrypted')
    .limit(1000)

  if (error) {
    console.error('Failed to fetch transactions:', error)
    return result
  }

  result.total = data?.length || 0
  const keyCache = new Map<string, CryptoKey>()

  for (const row of (data || [])) {
    try {
      let key = keyCache.get(row.user_id)
      if (!key) {
        key = await deriveKey(row.user_id)
        keyCache.set(row.user_id, key)
      }

      // Check each encrypted field
      const fields = [
        { name: 'amount', plaintext: row.amount, encrypted: row.amount_encrypted },
        { name: 'fiat_amount', plaintext: row.fiat_amount, encrypted: row.fiat_amount_encrypted },
        { name: 'payee', plaintext: row.payee, encrypted: row.payee_encrypted },
        { name: 'asset_quantity', plaintext: row.asset_quantity, encrypted: row.asset_quantity_encrypted }
      ]

      let rowMatched = true
      for (const field of fields) {
        if (!field.encrypted) {
          result.missing_encrypted++
          continue
        }

        try {
          const decrypted = await decrypt(field.encrypted, key)
          const decryptedValue = field.name === 'payee' ? decrypted : parseFloat(decrypted)
          const plaintextValue = field.name === 'payee' ? field.plaintext : parseFloat(String(field.plaintext))

          // Compare (with tolerance for numbers)
          let matches = false
          if (field.name === 'payee') {
            matches = decrypted === field.plaintext
          } else {
            const tolerance = 0.0001
            matches = Math.abs((decryptedValue as number) - (plaintextValue as number)) < tolerance
          }

          if (!matches) {
            rowMatched = false
            result.mismatches.push({
              id: row.id,
              field: field.name,
              plaintext: field.plaintext,
              decrypted: decryptedValue
            })
          }
        } catch (e) {
          result.errors++
          console.error(`  Error decrypting ${field.name} for ${row.id}:`, e)
        }
      }

      if (rowMatched) {
        result.matched++
      } else {
        result.mismatched++
      }
    } catch (e) {
      result.errors++
      console.error(`  Error processing transaction ${row.id}:`, e)
    }
  }

  return result
}

async function validateAccounts(): Promise<ValidationResult> {
  console.log('\n📋 Validating accounts...')

  const result: ValidationResult = {
    table: 'accounts',
    total: 0,
    matched: 0,
    mismatched: 0,
    missing_encrypted: 0,
    errors: 0,
    mismatches: []
  }

  const { data, error } = await supabase
    .from('accounts')
    .select('id, user_id, current_balance, current_balance_fiat, current_balance_encrypted, current_balance_fiat_encrypted')

  if (error) {
    console.error('Failed to fetch accounts:', error)
    return result
  }

  result.total = data?.length || 0
  const keyCache = new Map<string, CryptoKey>()

  for (const row of (data || [])) {
    try {
      let key = keyCache.get(row.user_id)
      if (!key) {
        key = await deriveKey(row.user_id)
        keyCache.set(row.user_id, key)
      }

      const fields = [
        { name: 'current_balance', plaintext: row.current_balance, encrypted: row.current_balance_encrypted },
        { name: 'current_balance_fiat', plaintext: row.current_balance_fiat, encrypted: row.current_balance_fiat_encrypted }
      ]

      let rowMatched = true
      for (const field of fields) {
        if (!field.encrypted) {
          result.missing_encrypted++
          continue
        }

        try {
          const decrypted = await decrypt(field.encrypted, key)
          const decryptedValue = parseFloat(decrypted)
          const plaintextValue = parseFloat(String(field.plaintext))
          const tolerance = 0.0001
          const matches = Math.abs(decryptedValue - plaintextValue) < tolerance

          if (!matches) {
            rowMatched = false
            result.mismatches.push({
              id: row.id,
              field: field.name,
              plaintext: field.plaintext,
              decrypted: decryptedValue
            })
          }
        } catch (e) {
          result.errors++
        }
      }

      if (rowMatched) {
        result.matched++
      } else {
        result.mismatched++
      }
    } catch (e) {
      result.errors++
    }
  }

  return result
}

async function main() {
  console.log('🔐 Encryption Validation Script')
  console.log('================================')
  console.log(`Supabase URL: ${SUPABASE_URL}`)
  console.log(`Master Secret: ${MASTER_SECRET.slice(0, 8)}...`)

  const results: ValidationResult[] = []

  results.push(await validateTransactions())
  results.push(await validateAccounts())

  console.log('\n\n📊 Summary')
  console.log('================================')

  let hasIssues = false
  for (const r of results) {
    const status = r.mismatched === 0 && r.errors === 0 ? '✅' : '⚠️'
    console.log(`\n${status} ${r.table}:`)
    console.log(`   Total: ${r.total}`)
    console.log(`   Matched: ${r.matched}`)
    console.log(`   Mismatched: ${r.mismatched}`)
    console.log(`   Missing encrypted: ${r.missing_encrypted}`)
    console.log(`   Errors: ${r.errors}`)

    if (r.mismatches.length > 0) {
      hasIssues = true
      console.log(`\n   Mismatches (first 10):`)
      for (const m of r.mismatches.slice(0, 10)) {
        console.log(`     - ${m.id}.${m.field}: plaintext=${m.plaintext}, decrypted=${m.decrypted}`)
      }
    }
  }

  if (hasIssues) {
    console.log('\n⚠️  Some records have mismatches. Please investigate before Phase 7.')
    process.exit(1)
  } else {
    console.log('\n✅ All encrypted values match plaintext values!')
    process.exit(0)
  }
}

main().catch(console.error)
