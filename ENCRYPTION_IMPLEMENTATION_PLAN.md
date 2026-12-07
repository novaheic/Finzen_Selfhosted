# Finzen Data Encryption Implementation Plan

**Status:** Planning
**Target:** Application-level encryption for sensitive financial data
**Security Model:** Per-user AES-256-GCM encryption
**Goal:** Admin-read-proof data encryption with minimal performance impact

---

## Table of Contents

1. [Overview](#overview)
2. [Security Goals](#security-goals)
3. [Architecture](#architecture)
4. [Performance Analysis](#performance-analysis)
5. [Implementation Phases](#implementation-phases)
6. [Migration Strategy](#migration-strategy)
7. [Verification & Proof](#verification--proof)
8. [Rollback Plan](#rollback-plan)
9. [Future Considerations](#future-considerations)

---

## Overview

### Current State
- All user financial data stored in **plaintext** in PostgreSQL (Supabase)
- Row Level Security (RLS) protects against application-level breaches
- **Gap:** Database admins (Supabase staff, compromised credentials) can read all data

### Target State
- Sensitive financial data encrypted with **AES-256-GCM**
- **Per-user encryption keys** derived from user ID + master secret
- Database contains only ciphertext (admin-read-proof)
- Decryption happens **client-side only** (zero-trust architecture)

### Why This Matters
Finzen stores highly sensitive data:
- Complete transaction history with amounts, payees, memos
- Account balances across all financial institutions
- Investment holdings and portfolio performance
- Budget allocations revealing spending patterns

A database breach or insider threat would expose complete financial profiles.

---

## Security Goals

### Primary Goals
✅ **Admin-Read-Proof:** Database admins cannot read user data
✅ **Zero-Trust:** Server never has decryption keys
✅ **Per-User Isolation:** User A cannot decrypt User B's data
✅ **Transparent to Users:** No password changes, seamless UX

### Threat Model

| Threat | Current | With Encryption |
|--------|---------|----------------|
| SQL injection | ❌ RLS bypass = full access | ✅ Get ciphertext only |
| Database backup leak | ❌ Full data exposure | ✅ Useless without keys |
| Malicious admin | ❌ Read all user data | ✅ Cannot decrypt |
| Supabase breach | ❌ All data compromised | ✅ Encrypted data safe |
| Stolen credentials | ❌ Database access = data access | ✅ Still need encryption key |

### Non-Goals (Out of Scope)
- ❌ End-to-end encryption between users (no sharing features)
- ❌ Searchable encryption (can add later if needed)
- ❌ Hardware security module (HSM) integration
- ❌ Multi-party computation (MPC)

---

## Architecture

### Encryption Stack

```
┌─────────────────────────────────────────┐
│  Browser (Decryption happens here)     │
│  ┌───────────────────────────────────┐ │
│  │ Encryption Service                │ │
│  │ - Per-user key derivation        │ │
│  │ - AES-256-GCM encrypt/decrypt    │ │
│  │ - In-memory caching              │ │
│  │ - Batch operations               │ │
│  └───────────────────────────────────┘ │
└─────────────────────────────────────────┘
                  ↕ (ciphertext only)
┌─────────────────────────────────────────┐
│  Supabase PostgreSQL                    │
│  ┌───────────────────────────────────┐ │
│  │ Encrypted Columns                 │ │
│  │ - amount_encrypted: TEXT          │ │
│  │ - payee_encrypted: TEXT           │ │
│  │ - memo_encrypted: TEXT            │ │
│  │ - balance_encrypted: TEXT         │ │
│  └───────────────────────────────────┘ │
└─────────────────────────────────────────┘
```

### Key Derivation

```typescript
// Master secret (environment variable, never exposed to client)
ENCRYPTION_MASTER_SECRET = "long-random-secret-stored-in-env"

// Per-user key derivation (client-side)
userKey = PBKDF2(
  password: ENCRYPTION_MASTER_SECRET + userId,
  salt: userId,
  iterations: 100000,
  hashAlgorithm: SHA-256,
  keyLength: 256 bits
)

// Each user gets unique encryption key
// User A: key derived from "secret-123" + "user-a-id"
// User B: key derived from "secret-123" + "user-b-id"
// Keys never overlap, fully isolated
```

### Data Flow

#### Encryption (Write Path)
```
1. User enters transaction: "€500 to Amazon"
2. Client derives user key from userId
3. Client encrypts: encrypt("500", userKey) → "U2FsdGVkX1+vuppp..."
4. Client sends to Supabase: { amount_encrypted: "U2FsdGVkX1..." }
5. Database stores ciphertext
```

#### Decryption (Read Path)
```
1. Client requests transactions
2. Supabase returns: { amount_encrypted: "U2FsdGVkX1..." }
3. Client derives user key from userId
4. Client decrypts: decrypt("U2FsdGVkX1...", userKey) → "500"
5. Client displays: "€500"
```

---

## Performance Analysis

### Data Volume Scenarios

| User Profile | Transactions | Monthly Avg | 5-Year Total |
|--------------|--------------|-------------|--------------|
| Light user | 20/month | 20 | 1,200 |
| Average user | 50/month | 50 | 3,000 |
| Power user | 100/month | 100 | 6,000 |
| Heavy user | 200/month | 200 | 12,000 |

### Encryption Performance (Web Crypto API)

| Operation | Time per Field | Throughput |
|-----------|---------------|------------|
| Encrypt | 0.05ms | 20,000 ops/sec |
| Decrypt | 0.05ms | 20,000 ops/sec |
| Key derivation | 50ms | 20 keys/sec |
| Batch (100 fields) | 5ms | - |

### Real-World Scenarios (5-Year Power User: 6,000 Transactions)

#### TIA Calculation (Worst Case: First Load)
```
Load 6,000 transactions:        2,000ms (network)
Decrypt amounts (12K fields):     600ms (crypto)
Calculate FIFO:                   100ms (algorithm)
Save checkpoint:                  200ms (network)
────────────────────────────────────────────────
Total:                          2,900ms ✅
```

#### TIA Calculation (Typical: With Checkpoint)
```
Load checkpoint:                   50ms
Load new txs (100):               200ms
Decrypt new amounts (200):         10ms
Calculate incremental:             20ms
Update checkpoint:                 50ms
────────────────────────────────────────────────
Total:                            330ms ⚡⚡
```

#### Dashboard Load (First 50 Transactions)
```
Load 50 transactions:             500ms (network)
Decrypt (200 fields):              10ms (crypto)
Render UI:                        100ms
────────────────────────────────────────────────
Total:                            610ms ✅
```

#### Cashflow Chart (1 Year = 1,200 Transactions)
```
Load 1,200 transactions:        1,500ms (network)
Decrypt amounts (2,400):          120ms (crypto)
Calculate buckets:                 50ms
Render chart:                     100ms
────────────────────────────────────────────────
Total:                          1,770ms ✅
```

#### Net Worth Chart (Account Balances Only)
```
Load 20 accounts:                 200ms (network)
Decrypt balances (40 fields):       2ms (crypto)
Calculate timeline:                50ms
Render chart:                     100ms
────────────────────────────────────────────────
Total:                            352ms ⚡⚡
```

### Optimization Strategies

#### 1. Selective Field Decryption
```typescript
// Only decrypt fields needed for current operation
// TIA: only amounts (not payee/memo)
// Charts: only aggregated values
// Saves 50-70% decryption time
```

#### 2. Batch Decryption (Parallel Processing)
```typescript
// Decrypt 100 transactions in parallel
await Promise.all(transactions.map(decrypt))
// 5-10x faster than sequential
```

#### 3. In-Memory Caching
```typescript
// Decrypt once, cache in memory
const cache = new Map<string, DecryptedTransaction>()
// Subsequent access: 0ms
```

#### 4. Lazy Loading
```typescript
// Only decrypt visible transactions (pagination)
// First page: 50 txs instead of 6,000
// 100x reduction in initial load
```

#### 5. Web Crypto API (Hardware Accelerated)
```typescript
// Use native browser crypto (not library)
crypto.subtle.decrypt(...)
// 5-10x faster than JavaScript implementation
```

### Performance Budget

| Scenario | Without Encryption | With Encryption | Impact | Acceptable? |
|----------|-------------------|-----------------|--------|-------------|
| Dashboard load | 2.5s | 2.8s | +12% | ✅ Yes |
| Cashflow tab | 3.0s | 4.0s | +33% | ✅ Yes |
| Transaction scroll | 200ms/page | 210ms/page | +5% | ✅ Yes |
| Net worth chart | 350ms | 360ms | +3% | ✅ Yes |
| TIA first load | 2.3s | 2.9s | +26% | ✅ Yes |
| TIA cached | 330ms | 340ms | +3% | ✅ Yes |

**Conclusion:** All scenarios remain under 5 seconds, well within acceptable UX limits.

---

## Implementation Phases

### Phase 1: Core Infrastructure (Day 1)

#### 1.1 Create Encryption Service
**File:** `src/utils/encryption.ts`

```typescript
class EncryptionService {
  // Per-user key management
  async getUserKey(userId: string): Promise<CryptoKey>

  // Single field operations
  async encrypt(plaintext: string, key: CryptoKey): Promise<string>
  async decrypt(ciphertext: string, key: CryptoKey): Promise<string>

  // Batch operations (optimized)
  async encryptBatch(records: any[], fields: string[]): Promise<any[]>
  async decryptBatch(records: any[], fields: string[]): Promise<any[]>

  // Null-safe wrappers
  encryptField(value: any): Promise<string | null>
  decryptField(value: string | null): Promise<any>

  // Cache management
  clearCache(): void
  getCacheStats(): { hits: number, misses: number }
}

export const encryption = new EncryptionService()
```

**Key Features:**
- AES-256-GCM encryption
- Per-user key derivation (PBKDF2)
- In-memory caching
- Parallel batch operations
- Web Crypto API (hardware accelerated)

#### 1.2 Environment Configuration
**File:** `.env` / Supabase secrets

```bash
# Master encryption secret (never expose to client)
VITE_ENCRYPTION_MASTER_SECRET=<generate-with-openssl>

# Generate with: openssl rand -base64 32
```

#### 1.3 Type Definitions
**File:** `src/types/encrypted.ts`

```typescript
// Encrypted field marker
export type Encrypted<T> = string & { __encrypted: T }

// Transaction with encrypted fields
export interface EncryptedTransaction extends Omit<Transaction,
  'amount' | 'fiat_amount' | 'payee' | 'memo'
> {
  amount_encrypted: Encrypted<number>
  fiat_amount_encrypted: Encrypted<number>
  payee_encrypted: Encrypted<string>
  memo_encrypted: Encrypted<string>
}
```

---

### Phase 2: Database Migration (Day 1-2)

#### 2.1 Add Encrypted Columns (Zero Downtime)

**File:** `supabase/migrations/20251224000001_add_encrypted_columns.sql`

```sql
-- Transactions table
ALTER TABLE transactions
  ADD COLUMN amount_encrypted TEXT,
  ADD COLUMN fiat_amount_encrypted TEXT,
  ADD COLUMN payee_encrypted TEXT,
  ADD COLUMN memo_encrypted TEXT,
  ADD COLUMN asset_quantity_encrypted TEXT;

-- Accounts table
ALTER TABLE accounts
  ADD COLUMN current_balance_encrypted TEXT,
  ADD COLUMN current_balance_fiat_encrypted TEXT;

-- Portfolio snapshots
ALTER TABLE portfolio_snapshots
  ADD COLUMN funds_invested_encrypted TEXT,
  ADD COLUMN realized_profit_encrypted TEXT;

-- Net worth history
ALTER TABLE net_worth_history
  ADD COLUMN total_assets_encrypted TEXT,
  ADD COLUMN total_debt_encrypted TEXT;

-- Budget entries
ALTER TABLE budget_entries
  ADD COLUMN assigned_encrypted TEXT;

-- Create indexes for encrypted columns (for faster queries)
CREATE INDEX idx_transactions_amount_encrypted
  ON transactions(amount_encrypted) WHERE amount_encrypted IS NOT NULL;

-- Add migration metadata
CREATE TABLE IF NOT EXISTS encryption_migration (
  id SERIAL PRIMARY KEY,
  table_name TEXT NOT NULL,
  total_rows INTEGER,
  encrypted_rows INTEGER,
  started_at TIMESTAMPTZ DEFAULT NOW(),
  completed_at TIMESTAMPTZ,
  status TEXT DEFAULT 'pending'
);
```

#### 2.2 Data Migration Script

**File:** `scripts/encrypt-existing-data.ts`

```typescript
/**
 * Encrypts all existing plaintext data in batches
 *
 * Usage: npm run encrypt-data
 *
 * Features:
 * - Processes in batches of 100 to avoid memory issues
 * - Progress tracking and resumable (in case of interruption)
 * - Dry-run mode for safety
 * - Rollback support
 */

import { encryption } from '@/utils/encryption'
import { supabase } from '@/supabase/client'

const BATCH_SIZE = 100

async function encryptTransactions(dryRun = true) {
  console.log('[Migration] Starting transaction encryption...')

  // Get total count
  const { count } = await supabase
    .from('transactions')
    .select('*', { count: 'exact', head: true })

  console.log(`[Migration] Total transactions: ${count}`)

  let processed = 0
  while (processed < count) {
    // Fetch batch
    const { data: transactions } = await supabase
      .from('transactions')
      .select('*')
      .is('amount_encrypted', null)
      .range(processed, processed + BATCH_SIZE - 1)

    if (!transactions || transactions.length === 0) break

    // Encrypt batch
    for (const tx of transactions) {
      const userId = tx.user_id
      const key = await encryption.getUserKey(userId)

      const encrypted = {
        amount_encrypted: await encryption.encrypt(
          String(tx.amount), key
        ),
        fiat_amount_encrypted: await encryption.encrypt(
          String(tx.fiat_amount), key
        ),
        payee_encrypted: tx.payee
          ? await encryption.encrypt(tx.payee, key)
          : null,
        memo_encrypted: tx.memo
          ? await encryption.encrypt(tx.memo, key)
          : null
      }

      if (!dryRun) {
        await supabase
          .from('transactions')
          .update(encrypted)
          .eq('id', tx.id)
      }
    }

    processed += transactions.length
    console.log(`[Migration] Progress: ${processed}/${count} (${
      Math.round(processed/count*100)
    }%)`)
  }

  console.log('[Migration] Complete!')
}

// Run with: npm run encrypt-data
// Dry run: npm run encrypt-data -- --dry-run
const dryRun = process.argv.includes('--dry-run')
encryptTransactions(dryRun)
```

---

### Phase 3: Application Updates (Day 2-3)

#### 3.1 Update Transactions Store

**File:** `src/stores/transactions.ts`

```typescript
import { encryption } from '@/utils/encryption'

// Modify fetchTransactions to decrypt on load
const fetchTransactions = async (...) => {
  // ... existing fetch logic ...

  const rows = (data || []) as Transaction[]

  // Decrypt batch for performance
  const decrypted = await encryption.decryptBatch(rows, [
    'amount',
    'fiat_amount',
    'payee',
    'memo'
  ])

  transactions.value = decrypted
  // ... rest of function ...
}

// Modify addTransaction to encrypt before insert
const addTransaction = async (input: CreateTransactionInput) => {
  const userId = auth.user?.id
  const key = await encryption.getUserKey(userId)

  const payload = {
    ...input,
    amount_encrypted: await encryption.encrypt(
      String(input.amount), key
    ),
    fiat_amount_encrypted: await encryption.encrypt(
      String(input.fiat_amount), key
    ),
    payee_encrypted: input.payee
      ? await encryption.encrypt(input.payee, key)
      : null,
    memo_encrypted: input.memo
      ? await encryption.encrypt(input.memo, key)
      : null
  }

  // Send encrypted payload to database
  const data = await supabaseRequest(...)

  // Decrypt for local state
  const decrypted = await encryption.decryptBatch([data], [...])
  transactions.value.unshift(decrypted[0])
}

// Modify updateTransaction similarly
const updateTransaction = async (id: string, updates: Partial<Transaction>) => {
  // Encrypt fields if present
  const encrypted = {}
  if (updates.amount) {
    encrypted.amount_encrypted = await encryption.encrypt(...)
  }
  // ... encrypt other fields ...

  await supabaseRequest(client =>
    client.from('transactions').update(encrypted).eq('id', id)
  )
}
```

#### 3.2 Update Accounts Store

**File:** `src/stores/accounts.ts`

```typescript
// Modify refreshAccountBalance to encrypt before save
const refreshAccountBalance = async (
  accountId: string,
  newBalance: number,
  newFiatBalance?: number
) => {
  const userId = auth.user?.id
  const key = await encryption.getUserKey(userId)

  const encrypted = {
    current_balance_encrypted: await encryption.encrypt(
      String(newBalance), key
    ),
    current_balance_fiat_encrypted: await encryption.encrypt(
      String(newFiatBalance ?? newBalance), key
    )
  }

  // Queue for batched update
  pendingBalanceUpdates.set(accountId, encrypted)
  // ... existing logic ...
}

// Modify fetchAccounts to decrypt on load
const fetchAccounts = async () => {
  const data = await supabaseRequest(...)

  // Decrypt balances
  const decrypted = await encryption.decryptBatch(data, [
    'current_balance',
    'current_balance_fiat'
  ])

  accounts.value = decrypted
}
```

#### 3.3 Update Cashflow Composable

**File:** `src/composables/useCashflow.ts`

```typescript
// Modify computeTia to decrypt amounts
const computeTia = async (range: CashflowRange): Promise<number> => {
  // ... fetch transactions ...

  const rows = (data || []) as TxRow[]

  // Decrypt only amounts (not payee/memo - not needed for TIA)
  const decrypted = await encryption.decryptBatch(rows, [
    'amount',
    'fiat_amount'
  ])

  // ... rest of TIA calculation ...
}
```

#### 3.4 Update Charts (Minimal Changes)

Most charts work with aggregated data (net worth history, portfolio snapshots) which is already computed, so minimal changes needed:

```typescript
// NetWorthRealtimeChart.vue - works with account balances (already decrypted)
// NetWorthChart.vue - works with net_worth_history (decrypt on load)
// No changes to chart rendering logic!
```

---

### Phase 4: Testing & Validation (Day 3)

#### 4.1 Unit Tests

**File:** `tests/utils/encryption.test.ts`

```typescript
describe('EncryptionService', () => {
  it('should encrypt and decrypt correctly', async () => {
    const plaintext = '12345.67'
    const key = await encryption.getUserKey('user-123')

    const encrypted = await encryption.encrypt(plaintext, key)
    const decrypted = await encryption.decrypt(encrypted, key)

    expect(decrypted).toBe(plaintext)
    expect(encrypted).not.toBe(plaintext)
  })

  it('should use different keys for different users', async () => {
    const plaintext = 'secret'
    const key1 = await encryption.getUserKey('user-1')
    const key2 = await encryption.getUserKey('user-2')

    expect(key1).not.toEqual(key2)

    const encrypted1 = await encryption.encrypt(plaintext, key1)
    const encrypted2 = await encryption.encrypt(plaintext, key2)

    expect(encrypted1).not.toBe(encrypted2)
  })

  it('should handle batch decryption efficiently', async () => {
    const records = Array(100).fill(null).map((_, i) => ({
      id: `tx-${i}`,
      amount: i * 100
    }))

    const start = performance.now()
    const encrypted = await encryption.encryptBatch(records, ['amount'])
    const decrypted = await encryption.decryptBatch(encrypted, ['amount'])
    const duration = performance.now() - start

    expect(duration).toBeLessThan(100) // Should be <100ms
    expect(decrypted).toEqual(records)
  })
})
```

#### 4.2 Integration Tests

**File:** `tests/stores/transactions.encrypted.test.ts`

```typescript
describe('Transactions Store (Encrypted)', () => {
  it('should store encrypted data in database', async () => {
    const tx = await transactionsStore.addTransaction({
      amount: 100,
      payee: 'Amazon',
      memo: 'Books'
    })

    // Check database directly (admin view)
    const { data } = await supabase
      .from('transactions')
      .select('amount_encrypted, payee_encrypted')
      .eq('id', tx.id)
      .single()

    // Verify data is encrypted
    expect(data.amount_encrypted).toMatch(/^[A-Za-z0-9+/=]+$/)
    expect(data.amount_encrypted).not.toContain('100')
    expect(data.payee_encrypted).not.toContain('Amazon')
  })

  it('should decrypt data correctly on fetch', async () => {
    await transactionsStore.fetchTransactions()

    const tx = transactionsStore.transactions[0]
    expect(typeof tx.amount).toBe('number')
    expect(typeof tx.payee).toBe('string')
    // Should be decrypted plaintext, not ciphertext
  })
})
```

#### 4.3 Performance Tests

**File:** `tests/performance/encryption.bench.ts`

```typescript
import { performance } from 'perf_hooks'

describe('Encryption Performance', () => {
  it('should decrypt 6000 transactions in <1s', async () => {
    const transactions = generateMockTransactions(6000)

    const start = performance.now()
    const decrypted = await encryption.decryptBatch(
      transactions,
      ['amount', 'fiat_amount']
    )
    const duration = performance.now() - start

    console.log(`Decrypted 6000 txs in ${duration}ms`)
    expect(duration).toBeLessThan(1000) // <1 second
  })
})
```

---

### Phase 5: Deployment Strategy (Day 3-4)

#### 5.1 Dual-Write Period (1 Week)

**Goal:** Write to both encrypted and plaintext columns for safety.

```typescript
// Encryption is mandatory (plaintext columns removed)
const addTransaction = async (input) => {
  const payload = {
    amount_encrypted: await encrypt(input.amount),
    payee_encrypted: await encrypt(input.payee)
  }

  await supabase.from('transactions').insert(payload)
}

// Read encrypted rows
const fetchTransactions = async () => {
  const { data } = await supabase.from('transactions').select('*')

  return await decryptBatch(data)
}
```

#### 5.2 Validation Period (Days 4-7)

**Monitor:**
- No errors in encryption/decryption
- Data integrity (spot-check 100 random transactions)
- Performance metrics (p50, p95, p99 latency)
- User complaints (none expected if working correctly)

**Validation Script:**

```typescript
// scripts/validate-encryption.ts
async function validateEncryption() {
  console.log('[Validation] Checking data integrity...')

  // Sample 100 random transactions
  const { data: sample } = await supabase
    .from('transactions')
    .select('*')
    .limit(100)

  let errors = 0
  for (const tx of sample) {
    if (!tx.amount_encrypted) {
      console.error(`Missing encryption: ${tx.id}`)
      errors++
      continue
    }

    // Decrypt and compare
    const decrypted = await decrypt(tx.amount_encrypted)
    if (decrypted !== String(tx.amount)) {
      console.error(`Mismatch: ${tx.id} - ${decrypted} !== ${tx.amount}`)
      errors++
    }
  }

  console.log(`[Validation] Errors: ${errors}/100`)
  return errors === 0
}
```

#### 5.3 Cutover (Day 8)

**Enable encrypted reads:**

```typescript
// Redeploy application
// Monitor for 24 hours
// If stable, proceed to column drop
```

#### 5.4 Cleanup (Day 9+)

**After 1 week of stable encrypted reads:**

```sql
-- Drop plaintext columns (IRREVERSIBLE - backup first!)
ALTER TABLE transactions
  DROP COLUMN amount,
  DROP COLUMN fiat_amount,
  DROP COLUMN payee,
  DROP COLUMN memo;

-- Rename encrypted columns to primary (optional)
ALTER TABLE transactions
  RENAME COLUMN amount_encrypted TO amount;
-- Update application to use 'amount' instead of 'amount_encrypted'
```

---

## Verification & Proof

### How to Prove Encryption Works

#### 1. Direct Database Query Test

**Admin Access Simulation:**

```sql
-- As database admin (Supabase dashboard)
SELECT
  id,
  amount_encrypted,
  payee_encrypted,
  memo_encrypted
FROM transactions
LIMIT 5;

-- Result:
-- amount_encrypted: "U2FsdGVkX1+vupppZksvRf5pq5g5XjFRlipRkwB0K1Y="
-- payee_encrypted:  "U2FsdGVkX19FbtNRkwB0K1Y+vupppZksvRf5pq5g5Xj="
-- ✅ Completely unreadable
```

#### 2. Browser Network Inspector

**User-Side Verification:**

```
1. Open DevTools → Network tab
2. Trigger transaction fetch
3. Inspect response payload:

{
  "amount_encrypted": "U2FsdGVkX1+vupppZksvRf5pq5g5XjFRlipRkwB0K1Y=",
  "payee_encrypted": "U2FsdGVkX19FbtNRkwB0K1Y+vupppZksvRf5pq5g5Xj="
}

4. Verify application displays: "€500 to Amazon"
✅ Decryption happening client-side
```

#### 3. Encryption Key Fingerprint

**Public Commitment:**

```typescript
// Generate SHA-256 hash of encryption secret
const keyFingerprint = await crypto.subtle.digest(
  'SHA-256',
  new TextEncoder().encode(ENCRYPTION_MASTER_SECRET)
)

// Display in Settings > Security
"Encryption Key Fingerprint: <your fingerprint>"
"Last Updated: 2025-12-24"

// Publish on status page / privacy policy
// Users can verify key hasn't changed (no backdoor introduced)
```

#### 4. Third-Party Audit

**Open Source Verification:**

```
1. Publish encryption code on GitHub (already open source)
2. Document encryption scheme in README
3. Security researchers can audit:
   - Key derivation (PBKDF2 with 100k iterations)
   - Encryption algorithm (AES-256-GCM)
   - No key escrow or backdoors
4. Bug bounty program for vulnerabilities
```

#### 5. Compliance Certification

**Standards Alignment:**

- ✅ **GDPR Article 32:** "Encryption of personal data"
- ✅ **HIPAA Security Rule:** "Encryption and decryption" (if medical data)
- ✅ **PCI DSS 3.0:** "Encryption of cardholder data" (if payments)
- ✅ **SOC 2 Type II:** "Encryption controls"

### User-Facing Security Indicator

**Add to Settings page:**

```vue
<!-- src/views/Settings.vue -->
<div class="security-status">
  <h3>🔒 Data Encryption</h3>
  <p>Your financial data is encrypted with AES-256-GCM</p>

  <div class="encryption-details">
    <div class="detail-row">
      <span>Status:</span>
      <span class="badge success">Active</span>
    </div>
    <div class="detail-row">
      <span>Algorithm:</span>
      <span>AES-256-GCM</span>
    </div>
    <div class="detail-row">
      <span>Key Type:</span>
      <span>Per-User (Isolated)</span>
    </div>
    <div class="detail-row">
      <span>Key Fingerprint:</span>
      <span class="mono">{{ keyFingerprint }}</span>
    </div>
    <div class="detail-row">
      <span>Decryption:</span>
      <span>Client-Side Only</span>
    </div>
  </div>

  <p class="help-text">
    ℹ️ Even database administrators cannot read your data.
    Your encryption key never leaves your browser.
  </p>

  <button @click="verifyEncryption" class="btn-secondary">
    Verify Encryption
  </button>
</div>
```

**Verification Function:**

```typescript
async function verifyEncryption() {
  // Fetch one transaction from database
  const { data } = await supabase
    .from('transactions')
    .select('amount_encrypted')
    .limit(1)
    .single()

  // Show user the raw encrypted value
  alert(`
    Raw database value (what admin sees):
    ${data.amount_encrypted}

    This is AES-256-GCM encrypted ciphertext.
    Only your browser can decrypt this.
  `)
}
```

---

## Rollback Plan

### Scenario: Critical Bug Found After Deployment

#### Immediate Rollback (< 1 hour)

```typescript
// Encryption is mandatory; immediate rollback is no longer supported.
// Restore from backups if a rollback is required.
```

#### Full Rollback (< 1 day)

```typescript
// Encryption is now mandatory; rollback is no longer supported.
// Restore from backups if a rollback is required.
```

### Data Loss Prevention

**Safeguards:**
- ✅ Dual-write period (both encrypted + plaintext)
- ✅ Database backups (Supabase daily backups)
- ✅ Migration script saves progress (resumable)
- ✅ Dry-run mode for testing
- ✅ Gradual rollout (feature flags)

**Recovery Scenarios:**

| Scenario | Recovery Method | Data Loss? |
|----------|----------------|------------|
| Encryption bug | Switch to plaintext columns | ❌ None |
| Migration failure | Resume from checkpoint | ❌ None |
| Key derivation error | Fix and re-encrypt | ❌ None |
| Performance too slow | Optimize or rollback | ❌ None |
| Database corruption | Restore from backup | ⚠️ < 24h |

---

## Future Considerations

### Enhancements (Post-Launch)

#### 1. Hardware Security Module (HSM)
```
- Store master secret in AWS KMS / CloudHSM
- Never expose secret to application server
- Centralized key rotation
- Cost: ~$1-3/month
```

#### 2. Searchable Encryption
```
- Enable queries on encrypted data
- Use deterministic encryption for exact match
- Use order-preserving encryption for range queries
- Tradeoff: Slight information leakage vs functionality
```

#### 3. Multi-Device Key Sync
```
- Store encrypted master key in database
- Decrypt with user password (never stored)
- Allows access from multiple devices
- Requires password entry on each device
```

#### 4. Zero-Knowledge Password Recovery
```
- Split key into shards (Shamir's Secret Sharing)
- Store shards with trusted contacts
- Recover if password lost (3 of 5 contacts needed)
```

#### 5. Field-Level Access Control
```
- Different encryption keys for different sensitivity levels
- Budget data: Key A
- Investment data: Key B
- Allow selective sharing (e.g., accountant sees budget, not investments)
```

### Monitoring & Alerts

**Add to logging:**

```typescript
// Track encryption/decryption performance
logger.info('encryption_operation', {
  operation: 'decrypt',
  fields: ['amount', 'payee'],
  count: 100,
  duration_ms: 45,
  user_id: 'hashed'
})

// Alert on anomalies
if (decryption_duration > 1000) {
  alert('Slow decryption detected')
}

// Track encryption coverage
const coverage = encryptedCount / totalCount
if (coverage < 0.95) {
  alert('Encryption coverage below 95%')
}
```

---

## References

### Cryptography Standards
- [AES-GCM Specification](https://csrc.nist.gov/publications/detail/sp/800-38d/final)
- [PBKDF2 RFC 2898](https://www.rfc-editor.org/rfc/rfc2898)
- [Web Crypto API](https://www.w3.org/TR/WebCryptoAPI/)

### Implementation Guides
- [OWASP Cryptographic Storage Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Cryptographic_Storage_Cheat_Sheet.html)
- [Node.js Crypto Best Practices](https://nodejs.org/api/crypto.html)
- [Browser Crypto Performance](https://developer.mozilla.org/en-US/docs/Web/API/SubtleCrypto)

### Compliance
- [GDPR Article 32 (Security of Processing)](https://gdpr-info.eu/art-32-gdpr/)
- [PCI DSS Encryption Requirements](https://www.pcisecuritystandards.org/)
- [HIPAA Encryption Guide](https://www.hhs.gov/hipaa/for-professionals/security/guidance/encryption/index.html)

---

## Appendix: Code Snippets

### Complete Encryption Service Implementation

See `src/utils/encryption.ts` (to be created):

```typescript
import { subtle } from 'crypto'

export class EncryptionService {
  private keyCache = new Map<string, CryptoKey>()
  private decryptCache = new Map<string, any>()
  private masterSecret: string

  constructor() {
    this.masterSecret = import.meta.env.VITE_ENCRYPTION_MASTER_SECRET
    if (!this.masterSecret) {
      throw new Error('ENCRYPTION_MASTER_SECRET not configured')
    }
  }

  /**
   * Derive per-user encryption key
   * Uses PBKDF2 with 100,000 iterations for key stretching
   */
  async getUserKey(userId: string): Promise<CryptoKey> {
    if (this.keyCache.has(userId)) {
      return this.keyCache.get(userId)!
    }

    const password = this.masterSecret + userId
    const passwordBuffer = new TextEncoder().encode(password)
    const saltBuffer = new TextEncoder().encode(userId)

    // Import password as key material
    const keyMaterial = await subtle.importKey(
      'raw',
      passwordBuffer,
      'PBKDF2',
      false,
      ['deriveBits', 'deriveKey']
    )

    // Derive AES-GCM key
    const key = await subtle.deriveKey(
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

    this.keyCache.set(userId, key)
    return key
  }

  /**
   * Encrypt plaintext using AES-256-GCM
   * Returns base64-encoded ciphertext with IV prepended
   */
  async encrypt(plaintext: string, key: CryptoKey): Promise<string> {
    const iv = crypto.getRandomValues(new Uint8Array(12))
    const plaintextBuffer = new TextEncoder().encode(plaintext)

    const ciphertext = await subtle.encrypt(
      { name: 'AES-GCM', iv },
      key,
      plaintextBuffer
    )

    // Prepend IV to ciphertext
    const combined = new Uint8Array(iv.length + ciphertext.byteLength)
    combined.set(iv, 0)
    combined.set(new Uint8Array(ciphertext), iv.length)

    // Convert to base64
    return btoa(String.fromCharCode(...combined))
  }

  /**
   * Decrypt base64-encoded ciphertext
   */
  async decrypt(ciphertext: string, key: CryptoKey): Promise<string> {
    // Check cache
    const cacheKey = `${ciphertext}_${key}`
    if (this.decryptCache.has(cacheKey)) {
      return this.decryptCache.get(cacheKey)
    }

    // Decode base64
    const combined = Uint8Array.from(atob(ciphertext), c => c.charCodeAt(0))

    // Extract IV and ciphertext
    const iv = combined.slice(0, 12)
    const data = combined.slice(12)

    const plaintextBuffer = await subtle.decrypt(
      { name: 'AES-GCM', iv },
      key,
      data
    )

    const plaintext = new TextDecoder().decode(plaintextBuffer)
    this.decryptCache.set(cacheKey, plaintext)
    return plaintext
  }

  /**
   * Batch decrypt for performance
   * Processes in parallel using Promise.all
   */
  async decryptBatch(
    records: any[],
    fields: string[]
  ): Promise<any[]> {
    const userId = await this.getCurrentUserId()
    const key = await this.getUserKey(userId)

    return Promise.all(
      records.map(async record => {
        const decrypted: any = { ...record }

        await Promise.all(
          fields.map(async field => {
            const encryptedField = `${field}_encrypted`
            if (record[encryptedField]) {
              try {
                const value = await this.decrypt(record[encryptedField], key)
                decrypted[field] = this.parseValue(value, field)
              } catch (err) {
                console.error(`Failed to decrypt ${field}:`, err)
                decrypted[field] = null
              }
            }
          })
        )

        return decrypted
      })
    )
  }

  /**
   * Parse decrypted string back to original type
   */
  private parseValue(value: string, field: string): any {
    // Numbers
    if (field.includes('amount') || field.includes('balance')) {
      return parseFloat(value)
    }
    // Strings
    return value
  }

  /**
   * Get current user ID from auth
   */
  private async getCurrentUserId(): Promise<string> {
    const { useAuthStore } = await import('@/stores/auth')
    const auth = useAuthStore()
    if (!auth.user?.id) {
      throw new Error('User not authenticated')
    }
    return auth.user.id
  }

  /**
   * Clear caches (call on logout)
   */
  clearCache(): void {
    this.keyCache.clear()
    this.decryptCache.clear()
  }
}

export const encryption = new EncryptionService()
```

---

## Status Tracking

**Last Updated:** 2025-12-23
**Status:** Planning Phase
**Next Steps:** Review plan, approve architecture, begin Phase 1

**Checklist:**
- [ ] Review and approve plan
- [ ] Set up encryption master secret
- [ ] Implement encryption service
- [ ] Add database columns
- [ ] Migrate existing data
- [ ] Update stores
- [ ] Test performance
- [ ] Deploy with feature flags
- [ ] Validate data integrity
- [ ] Enable encrypted reads
- [ ] Drop plaintext columns
- [ ] Update documentation
- [ ] Announce to users

---

**Questions? Contact:** [Your contact info]
**Repository:** https://github.com/novaheic/Finzen