/**
 * Quick test to verify decryption is working correctly
 *
 * Run with:
 *   SUPABASE_SERVICE_ROLE_KEY=your_key npx tsx scripts/test-decrypt.ts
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
const SUPABASE_SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || ''
const MASTER_SECRET = env.VITE_ENCRYPTION_MASTER_SECRET

console.log('🔐 Decryption Test')
console.log('==================')
console.log(`Supabase URL: ${SUPABASE_URL}`)
console.log(`Master Secret: ${MASTER_SECRET?.slice(0, 8)}...${MASTER_SECRET?.slice(-4)}`)
console.log(`Master Secret Length: ${MASTER_SECRET?.length}`)

if (!SUPABASE_URL || !SUPABASE_SERVICE_KEY || !MASTER_SECRET) {
  console.error('\nMissing required environment variables!')
  console.error('Run with: SUPABASE_SERVICE_ROLE_KEY=your_key npx tsx scripts/test-decrypt.ts')
  process.exit(1)
}

const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_KEY)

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

async function main() {
  // Get a few Starting Balance transactions
  const { data, error } = await supabase
    .from('transactions')
    .select('id, user_id, payee, fiat_amount, fiat_amount_encrypted')
    .eq('payee', 'Starting Balance')
    .not('fiat_amount_encrypted', 'is', null)
    .limit(10)

  if (error) {
    console.error('Failed to fetch transactions:', error)
    process.exit(1)
  }

  console.log(`\nFound ${data?.length || 0} Starting Balance transactions with encrypted values\n`)

  const keyCache = new Map<string, CryptoKey>()

  for (const row of (data || [])) {
    let key = keyCache.get(row.user_id)
    if (!key) {
      key = await deriveKey(row.user_id)
      keyCache.set(row.user_id, key)
    }

    console.log(`Transaction ${row.id.slice(0, 8)}...`)
    console.log(`  Plaintext fiat_amount: ${row.fiat_amount}`)
    console.log(`  Encrypted (first 30 chars): ${row.fiat_amount_encrypted?.slice(0, 30)}...`)

    if (row.fiat_amount_encrypted) {
      try {
        const decrypted = await decrypt(row.fiat_amount_encrypted, key)
        const match = parseFloat(decrypted) === parseFloat(String(row.fiat_amount))
        console.log(`  Decrypted value: "${decrypted}" (parsed: ${parseFloat(decrypted)})`)
        console.log(`  Match: ${match ? '✅' : '❌ MISMATCH'}`)
      } catch (e) {
        console.log(`  Decryption FAILED: ${e}`)
      }
    }
    console.log()
  }
}

main().catch(console.error)
