/**
 * Supabase Edge Function: Generate Demo Data
 *
 * Populates the demo user account with realistic encrypted transaction data.
 * Modes:
 *   - "seed": Clears existing demo data and generates 6 months of history
 *   - "daily": Generates today's transactions (idempotent)
 *
 * Triggered by: pg_cron (daily) or manual invocation
 * Environment: ENCRYPTION_MASTER_SECRET, DEMO_USER_ID required
 */

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

// ============================================
// Encryption utilities (same as capture-net-worth)
// ============================================

async function getUserKey(userId: string, masterSecret: string): Promise<CryptoKey> {
  const password = masterSecret + userId
  const passwordBuffer = new TextEncoder().encode(password)
  const saltBuffer = new TextEncoder().encode(userId)

  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    passwordBuffer,
    'PBKDF2',
    false,
    ['deriveBits', 'deriveKey']
  )

  return await crypto.subtle.deriveKey(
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

async function encrypt(plaintext: string, key: CryptoKey): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const plaintextBuffer = new TextEncoder().encode(plaintext)

  const ciphertext = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    key,
    plaintextBuffer
  )

  const combined = new Uint8Array(iv.length + ciphertext.byteLength)
  combined.set(iv, 0)
  combined.set(new Uint8Array(ciphertext), iv.length)

  return btoa(String.fromCharCode(...combined))
}

async function computeHmacHash(name: string, userId: string, masterSecret: string): Promise<string> {
  const keyMaterial = new TextEncoder().encode(masterSecret + userId)
  const key = await crypto.subtle.importKey(
    'raw',
    keyMaterial,
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  )
  const data = new TextEncoder().encode(name.trim())
  const signature = await crypto.subtle.sign('HMAC', key, data)
  return btoa(String.fromCharCode(...new Uint8Array(signature)))
}

// ============================================
// Seeded PRNG for reproducible randomness
// ============================================

class SeededRandom {
  private seed: number

  constructor(seed: number) {
    this.seed = seed
  }

  next(): number {
    this.seed = (this.seed * 1664525 + 1013904223) & 0xFFFFFFFF
    return (this.seed >>> 0) / 0xFFFFFFFF
  }

  between(min: number, max: number): number {
    return min + this.next() * (max - min)
  }

  intBetween(min: number, max: number): number {
    return Math.floor(this.between(min, max + 1))
  }

  pick<T>(arr: T[]): T {
    return arr[Math.floor(this.next() * arr.length)]
  }

  chance(probability: number): boolean {
    return this.next() < probability
  }

  // Realistic non-round amount (e.g., €13.42, €28.03)
  amount(min: number, max: number): number {
    return Math.round(this.between(min, max) * 100) / 100
  }
}

// ============================================
// Demo data definitions
// ============================================

interface AccountDef {
  name: string
  account_type_id: string
  currency_code: string
  asset_symbol?: string
  asset_name?: string
  initial_balance: number
  initial_balance_fiat: number
}

// Approximate EUR prices — used for initial_balance_fiat and current_balance_fiat
// Keep in sync with prices in generateMonthTransactions!
const APPROX_PRICES: Record<string, number> = {
  'IWDA.L': 92,       // EUR per share
  'bitcoin': 75000,    // EUR per BTC (CoinGecko ID)
  'ethereum': 2500,    // EUR per ETH (CoinGecko ID)
  'USDEUR': 0.91,      // EUR per USD
  'gold': 85,          // EUR per gram
  'AAPL': 210,         // EUR per share
  'MSFT': 390,         // EUR per share
  'JPYEUR': 0.006,     // EUR per JPY
}

// Accounts with full historical price data
const DEMO_ACCOUNTS: AccountDef[] = [
  // On budget
  { name: 'N26', account_type_id: 'on_budget', currency_code: 'EUR', initial_balance: 800, initial_balance_fiat: 800 },
  { name: 'PayPal', account_type_id: 'on_budget', currency_code: 'EUR', initial_balance: 150, initial_balance_fiat: 150 },
  // Off budget
  { name: 'Savings Account', account_type_id: 'off_budget', currency_code: 'EUR', initial_balance: 2200, initial_balance_fiat: 2200 },
  { name: 'Loan', account_type_id: 'off_budget', currency_code: 'EUR', initial_balance: -4500, initial_balance_fiat: -4500 },
  // Investments — initial_balance_fiat = qty × APPROX_PRICES (simulating market value at creation)
  { name: 'MSCI World', account_type_id: 'stocks', currency_code: 'EUR', asset_symbol: 'IWDA.L', asset_name: 'iShares Core MSCI World', initial_balance: 30, initial_balance_fiat: 2760 },
  { name: 'Bitcoin', account_type_id: 'crypto', currency_code: 'BTC', asset_symbol: 'bitcoin', asset_name: 'Bitcoin', initial_balance: 0.025, initial_balance_fiat: 1875 },
  { name: 'Ethereum', account_type_id: 'crypto', currency_code: 'ETH', asset_symbol: 'ethereum', asset_name: 'Ethereum', initial_balance: 0.4, initial_balance_fiat: 1000 },
  { name: 'US Dollars', account_type_id: 'forex', currency_code: 'USD', asset_symbol: 'USDEUR', asset_name: 'US Dollar', initial_balance: 550, initial_balance_fiat: 500 },
  { name: 'Gold', account_type_id: 'commodities', currency_code: 'XAU', asset_symbol: 'gold', asset_name: 'Gold', initial_balance: 8, initial_balance_fiat: 680 },
]

// Accounts only created in current month (no historical price data available)
const CURRENT_MONTH_ONLY_ACCOUNTS: AccountDef[] = [
  { name: 'Apple', account_type_id: 'stocks', currency_code: 'EUR', asset_symbol: 'AAPL', asset_name: 'Apple Inc.', initial_balance: 0, initial_balance_fiat: 0 },
  { name: 'Microsoft', account_type_id: 'stocks', currency_code: 'EUR', asset_symbol: 'MSFT', asset_name: 'Microsoft Corp.', initial_balance: 0, initial_balance_fiat: 0 },
  { name: 'Japanese Yen', account_type_id: 'forex', currency_code: 'JPY', asset_symbol: 'JPYEUR', asset_name: 'Japanese Yen', initial_balance: 16500, initial_balance_fiat: 100 },
]

const ALL_ACCOUNTS = [...DEMO_ACCOUNTS, ...CURRENT_MONTH_ONLY_ACCOUNTS]

interface CategoryDef {
  name: string
  children: string[]
}

const DEMO_CATEGORIES: CategoryDef[] = [
  { name: 'Monthly Bills', children: ['Electricity', 'Insurance', 'Phone', 'Rent', 'Subscriptions'] },
  { name: 'Needs', children: ['Groceries', 'Hygiene', 'Medical', 'Post', 'Fees', 'Taxes', 'Transportation'] },
  { name: 'Wants', children: ['Restaurants', 'Travel', 'Spending Money', 'Clothing'] },
]

// Budget amounts per category per month
const MONTHLY_BUDGETS: Record<string, number> = {
  'Electricity': 90,
  'Insurance': 15,
  'Phone': 10,
  'Rent': 850,
  'Subscriptions': 35,
  'Groceries': 250,
  'Hygiene': 25,
  'Medical': 40,
  'Post': 10,
  'Fees': 15,
  'Taxes': 20,
  'Transportation': 80,
  'Restaurants': 200,
  'Travel': 100,
  'Spending Money': 150,
  'Clothing': 40,
}

// Payee pools per category
const PAYEES: Record<string, string[]> = {
  'Groceries': ['Edeka', 'Rewe', 'Lidl', 'Aldi', 'Netto'],
  'Restaurants': ['Eating Out', 'TakeOut', 'Cafe', 'Pizzeria', 'Sushi'],
  'Spending Money': ['Bars/Nightlife', 'Amazon', 'Misc', 'Online Shopping'],
  'Transportation': ['Public Transport', 'Uber', 'Deutsche Bahn', 'Lime'],
  'Hygiene': ['DM', 'Rossmann', 'Pharmacy'],
  'Medical': ['Doctor', 'Pharmacy', 'Dentist'],
  'Clothing': ['Zara', 'H&M', 'AliExpress', 'Uniqlo'],
  'Electricity': ['Vattenfall', 'E.ON'],
  'Insurance': ['Liability Insurance', 'Health Insurance'],
  'Phone': ['Fraenk', 'O2'],
  'Rent': ['Rent'],
  'Subscriptions': ['Netflix', 'Spotify', 'iCloud', 'ChatGPT'],
  'Post': ['Post', 'DHL'],
  'Fees': ['Bank Fees', 'ATM Fee'],
  'Taxes': ['Tax Payment'],
  'Travel': ['Airbnb', 'Booking.com', 'FlixBus'],
}

// ============================================
// Transaction generation
// ============================================

interface GeneratedTransaction {
  transaction_type: 'inflow' | 'outflow' | 'transfer' | 'investment'
  from_account_name: string
  to_account_name?: string
  amount: number
  fiat_amount: number
  date: string
  payee?: string
  category_name?: string
  asset_quantity?: number
  asset_price?: number
  asset_symbol?: string
}

function generateMonthTransactions(year: number, month: number, rng: SeededRandom, monthIndex: number, isCurrentMonth: boolean = false): GeneratedTransaction[] {
  const txs: GeneratedTransaction[] = []
  const daysInMonth = new Date(year, month + 1, 0).getDate()
  const dateStr = (day: number) => {
    const d = Math.min(day, daysInMonth)
    return `${year}-${String(month + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`
  }

  // === SALARY (1st) ===
  // Inflows: amount = 0, fiat_amount = value (app convention)
  const salaryAmount = rng.amount(2750, 2850)
  txs.push({
    transaction_type: 'inflow',
    from_account_name: 'N26',
    amount: 0,
    fiat_amount: salaryAmount,
    date: dateStr(1),
    payee: 'Salary',
  })

  // === INTEREST (1st) ===
  const interestAmount = rng.amount(3, 8)
  txs.push({
    transaction_type: 'inflow',
    from_account_name: 'N26',
    amount: 0,
    fiat_amount: interestAmount,
    date: dateStr(1),
    payee: 'Interest',
  })

  // === SIDE INCOME (varied sources) ===
  // Freelance work: ~60% of months, €80-350
  if (rng.chance(0.6)) {
    txs.push({
      transaction_type: 'inflow',
      from_account_name: rng.pick(['N26', 'PayPal']),
      amount: 0,
      fiat_amount: rng.amount(80, 350),
      date: dateStr(rng.intBetween(10, 25)),
      payee: rng.pick(['Freelance Project', 'Web Design', 'Consulting']),
    })
  }

  // Selling stuff: ~40% of months, €15-120
  if (rng.chance(0.4)) {
    txs.push({
      transaction_type: 'inflow',
      from_account_name: rng.pick(['N26', 'PayPal']),
      amount: 0,
      fiat_amount: rng.amount(15, 120),
      date: dateStr(rng.intBetween(5, 28)),
      payee: rng.pick(['Kleinanzeigen', 'Vinted', 'eBay']),
    })
  }

  // Tutoring: ~30% of months, €30-80
  if (rng.chance(0.3)) {
    txs.push({
      transaction_type: 'inflow',
      from_account_name: 'N26',
      amount: 0,
      fiat_amount: rng.amount(30, 80),
      date: dateStr(rng.intBetween(15, 28)),
      payee: 'Tutoring',
    })
  }

  // === MONTHLY BILLS ===
  // Rent on 1st
  txs.push({
    transaction_type: 'outflow',
    from_account_name: 'N26',
    amount: 850,
    fiat_amount: 0,
    date: dateStr(1),
    payee: 'Rent',
    category_name: 'Rent',
  })

  // Insurance on 1st
  txs.push({
    transaction_type: 'outflow',
    from_account_name: rng.pick(['N26', 'PayPal']),
    amount: rng.amount(4, 15),
    fiat_amount: 0,
    date: dateStr(1),
    payee: rng.pick(PAYEES['Insurance']),
    category_name: 'Insurance',
  })

  // Electricity on 5th
  txs.push({
    transaction_type: 'outflow',
    from_account_name: 'N26',
    amount: rng.amount(75, 95),
    fiat_amount: 0,
    date: dateStr(5),
    payee: rng.pick(PAYEES['Electricity']),
    category_name: 'Electricity',
  })

  // Subscriptions around 8th
  const subs = ['Netflix', 'Spotify', 'iCloud']
  const subAmounts = [13.99, 10.99, 2.99]
  for (let i = 0; i < subs.length; i++) {
    txs.push({
      transaction_type: 'outflow',
      from_account_name: rng.pick(['N26', 'PayPal']),
      amount: subAmounts[i],
      fiat_amount: 0,
      date: dateStr(rng.intBetween(7, 9)),
      payee: subs[i],
      category_name: 'Subscriptions',
    })
  }
  // Occasional extra subscription
  if (rng.chance(0.5)) {
    txs.push({
      transaction_type: 'outflow',
      from_account_name: 'PayPal',
      amount: rng.amount(5, 22),
      fiat_amount: 0,
      date: dateStr(rng.intBetween(8, 10)),
      payee: 'ChatGPT',
      category_name: 'Subscriptions',
    })
  }

  // Phone on 12th
  txs.push({
    transaction_type: 'outflow',
    from_account_name: rng.pick(['N26', 'PayPal']),
    amount: 10,
    fiat_amount: 0,
    date: dateStr(12),
    payee: rng.pick(PAYEES['Phone']),
    category_name: 'Phone',
  })

  // === NEEDS (high frequency) ===

  // Groceries: 8-12x/month
  const groceryCount = rng.intBetween(8, 12)
  for (let i = 0; i < groceryCount; i++) {
    txs.push({
      transaction_type: 'outflow',
      from_account_name: rng.chance(0.8) ? 'N26' : 'PayPal',
      amount: rng.amount(3, 30),
      fiat_amount: 0,
      date: dateStr(rng.intBetween(1, daysInMonth)),
      payee: rng.pick(PAYEES['Groceries']),
      category_name: 'Groceries',
    })
  }

  // Transportation: 3-6x/month
  const transportCount = rng.intBetween(3, 6)
  for (let i = 0; i < transportCount; i++) {
    txs.push({
      transaction_type: 'outflow',
      from_account_name: rng.chance(0.7) ? 'N26' : 'PayPal',
      amount: rng.amount(3, 30),
      fiat_amount: 0,
      date: dateStr(rng.intBetween(1, daysInMonth)),
      payee: rng.pick(PAYEES['Transportation']),
      category_name: 'Transportation',
    })
  }

  // Hygiene: 1-2x/month (budget €25)
  const hygieneCount = rng.intBetween(1, 2)
  for (let i = 0; i < hygieneCount; i++) {
    txs.push({
      transaction_type: 'outflow',
      from_account_name: 'N26',
      amount: rng.amount(3, 20),
      fiat_amount: 0,
      date: dateStr(rng.intBetween(1, daysInMonth)),
      payee: rng.pick(PAYEES['Hygiene']),
      category_name: 'Hygiene',
    })
  }

  // Medical: 0-1x/month
  if (rng.chance(0.4)) {
    txs.push({
      transaction_type: 'outflow',
      from_account_name: 'N26',
      amount: rng.amount(20, 55),
      fiat_amount: 0,
      date: dateStr(rng.intBetween(1, daysInMonth)),
      payee: rng.pick(PAYEES['Medical']),
      category_name: 'Medical',
    })
  }

  // Post/Fees: 0-1x/month each (budget €10 + €15)
  if (rng.chance(0.5)) {
    txs.push({
      transaction_type: 'outflow',
      from_account_name: rng.pick(['N26', 'PayPal']),
      amount: rng.amount(4, 10),
      fiat_amount: 0,
      date: dateStr(rng.intBetween(1, daysInMonth)),
      payee: rng.pick(PAYEES['Post']),
      category_name: 'Post',
    })
  }
  if (rng.chance(0.5)) {
    txs.push({
      transaction_type: 'outflow',
      from_account_name: rng.pick(['N26', 'PayPal']),
      amount: rng.amount(4, 15),
      fiat_amount: 0,
      date: dateStr(rng.intBetween(1, daysInMonth)),
      payee: rng.pick(PAYEES['Fees']),
      category_name: 'Fees',
    })
  }

  // Taxes: 0-1x/quarter (budget €20/mo = €60/quarter)
  if (month % 3 === 0 && rng.chance(0.6)) {
    txs.push({
      transaction_type: 'outflow',
      from_account_name: 'N26',
      amount: rng.amount(40, 70),
      fiat_amount: 0,
      date: dateStr(rng.intBetween(15, 25)),
      payee: 'Tax Payment',
      category_name: 'Taxes',
    })
  }

  // === WANTS (moderate frequency) ===

  // Restaurants: 5-8x/month (budget €200, target avg ~180)
  const restaurantCount = rng.intBetween(5, 8)
  for (let i = 0; i < restaurantCount; i++) {
    txs.push({
      transaction_type: 'outflow',
      from_account_name: rng.chance(0.75) ? 'N26' : 'PayPal',
      amount: rng.amount(8, 45),
      fiat_amount: 0,
      date: dateStr(rng.intBetween(1, daysInMonth)),
      payee: rng.pick(PAYEES['Restaurants']),
      category_name: 'Restaurants',
    })
  }

  // Spending Money: 3-5x/month (budget €150, target avg ~130)
  const spendingCount = rng.intBetween(3, 5)
  for (let i = 0; i < spendingCount; i++) {
    txs.push({
      transaction_type: 'outflow',
      from_account_name: rng.chance(0.7) ? 'N26' : 'PayPal',
      amount: rng.amount(10, 50),
      fiat_amount: 0,
      date: dateStr(rng.intBetween(1, daysInMonth)),
      payee: rng.pick(PAYEES['Spending Money']),
      category_name: 'Spending Money',
    })
  }

  // Clothing: 0-2x/month (budget €40, target avg ~30)
  if (rng.chance(0.5)) {
    const clothingCount = rng.intBetween(1, 2)
    for (let i = 0; i < clothingCount; i++) {
      txs.push({
        transaction_type: 'outflow',
        from_account_name: rng.pick(['N26', 'PayPal']),
        amount: rng.amount(9, 35),
        fiat_amount: 0,
        date: dateStr(rng.intBetween(1, daysInMonth)),
        payee: rng.pick(PAYEES['Clothing']),
        category_name: 'Clothing',
      })
    }
  }

  // Travel: 0-1x/month
  if (rng.chance(0.25)) {
    txs.push({
      transaction_type: 'outflow',
      from_account_name: rng.pick(['N26', 'PayPal']),
      amount: rng.amount(50, 200),
      fiat_amount: 0,
      date: dateStr(rng.intBetween(1, daysInMonth)),
      payee: rng.pick(PAYEES['Travel']),
      category_name: 'Travel',
    })
  }

  // === OCCASIONAL SMALL INFLOWS (refunds, side income) ===
  const extraInflowCount = rng.intBetween(0, 2)
  for (let i = 0; i < extraInflowCount; i++) {
    const inflowAmt = rng.amount(8, 45)
    txs.push({
      transaction_type: 'inflow',
      from_account_name: rng.pick(['N26', 'PayPal']),
      amount: 0,
      fiat_amount: inflowAmt,
      date: dateStr(rng.intBetween(3, daysInMonth)),
      payee: rng.pick(['Refund', 'Side Income', 'Cashback']),
    })
  }

  // === TRANSFERS ===
  // N26 -> Savings (~3rd)
  const savingsAmt1 = rng.amount(100, 200)
  txs.push({
    transaction_type: 'transfer',
    from_account_name: 'N26',
    to_account_name: 'Savings Account',
    amount: savingsAmt1,
    fiat_amount: savingsAmt1,
    date: dateStr(rng.intBetween(2, 4)),
  })

  // Occasional second savings transfer
  if (rng.chance(0.4)) {
    const savingsAmt2 = rng.amount(50, 150)
    txs.push({
      transaction_type: 'transfer',
      from_account_name: 'N26',
      to_account_name: 'Savings Account',
      amount: savingsAmt2,
      fiat_amount: savingsAmt2,
      date: dateStr(rng.intBetween(15, 20)),
    })
  }

  // Debt payment (~15th)
  const debtAmt = rng.amount(100, 250)
  txs.push({
    transaction_type: 'transfer',
    from_account_name: 'N26',
    to_account_name: 'Loan',
    amount: debtAmt,
    fiat_amount: debtAmt,
    date: dateStr(rng.intBetween(14, 17)),
  })

  // N26 -> PayPal top-ups: ensure PayPal outflows are covered
  // Calculate total PayPal outflows this month so far
  const paypalOutflows = txs
    .filter(t => t.from_account_name === 'PayPal' && t.transaction_type === 'outflow')
    .reduce((sum, t) => sum + t.amount, 0)
  const paypalInflows = txs
    .filter(t => (t.from_account_name === 'PayPal' && t.transaction_type === 'inflow') ||
                 (t.to_account_name === 'PayPal' && t.transaction_type === 'transfer'))
    .reduce((sum, t) => sum + (t.transaction_type === 'inflow' ? t.fiat_amount : t.fiat_amount), 0)
  const paypalNeeded = paypalOutflows - paypalInflows
  if (paypalNeeded > 0) {
    // Split into 1-3 top-ups for realism
    const topUpCount = paypalNeeded > 150 ? rng.intBetween(2, 3) : 1
    const perTopUp = Math.ceil(paypalNeeded / topUpCount) + rng.intBetween(5, 20) // small buffer
    for (let i = 0; i < topUpCount; i++) {
      txs.push({
        transaction_type: 'transfer',
        from_account_name: 'N26',
        to_account_name: 'PayPal',
        amount: perTopUp,
        fiat_amount: perTopUp,
        date: dateStr(rng.intBetween(2 + i * 8, 8 + i * 8)),
      })
    }
  }

  // === INVESTMENTS (2-4 moves/month) ===
  // App stores investment buys/sells as transaction_type: 'transfer'
  // amount = fiat cost, fiat_amount = qty * unitPrice, asset_quantity = units

  // Monthly MSCI World buy (~2nd)
  const msciAmount = rng.amount(50, 80)
  const msciQty = Math.round((msciAmount / 92) * 10000) / 10000
  txs.push({
    transaction_type: 'transfer',
    from_account_name: 'N26',
    to_account_name: 'MSCI World',
    amount: msciAmount,
    fiat_amount: msciQty * 92,
    date: dateStr(rng.intBetween(1, 3)),
    asset_quantity: msciQty,
    asset_price: 92,
    asset_symbol: 'IWDA.L',
  })

  // Stock buys (AAPL/MSFT only in current month where price data exists)
  // Always buy both so neither account is empty
  if (isCurrentMonth) {
    for (const [stockAccount, stockSymbol, stockPrice] of [
      ['Apple', 'AAPL', 210],
      ['Microsoft', 'MSFT', 390],
    ] as [string, string, number][]) {
      const investAmount = rng.amount(100, 300)
      const stockQty = Math.round((investAmount / stockPrice) * 10000) / 10000
      txs.push({
        transaction_type: 'transfer',
        from_account_name: 'N26',
        to_account_name: stockAccount,
        amount: investAmount,
        fiat_amount: stockQty * stockPrice,
        date: dateStr(rng.intBetween(3, 15)),
        asset_quantity: stockQty,
        asset_price: stockPrice,
        asset_symbol: stockSymbol,
      })
    }
  }

  if (rng.chance(0.4)) {
    const cryptoAccount = rng.pick(['Bitcoin', 'Ethereum'])
    const cryptoSymbol = cryptoAccount === 'Bitcoin' ? 'bitcoin' : 'ethereum'
    const cryptoPrice = cryptoAccount === 'Bitcoin' ? 75000 : 2500
    const cryptoAmount = rng.amount(30, 150)
    const cryptoQty = Math.round((cryptoAmount / cryptoPrice) * 100000000) / 100000000
    txs.push({
      transaction_type: 'transfer',
      from_account_name: 'N26',
      to_account_name: cryptoAccount,
      amount: cryptoAmount,
      fiat_amount: cryptoQty * cryptoPrice,
      date: dateStr(rng.intBetween(10, 28)),
      asset_quantity: cryptoQty,
      asset_price: cryptoPrice,
      asset_symbol: cryptoSymbol,
    })
  }

  // Rare forex/gold purchase (1x every 1-2 months)
  // JPY gets its holdings from starting balance only (added "today"), no monthly buys
  if (rng.chance(0.3)) {
    const candidates = ['US Dollars', 'Gold']
    const forexOrGold = rng.pick(candidates)
    let investAmt = rng.amount(50, 150)
    let qty: number
    let price: number
    let symbol: string

    if (forexOrGold === 'US Dollars') {
      price = 0.91 // ~€0.91 per USD
      qty = Math.round((investAmt / price) * 100) / 100
      symbol = 'USDEUR'
    } else {
      // Gold - buy in grams, price per gram ~€85
      price = 85
      qty = Math.round((investAmt / price) * 100) / 100
      symbol = 'gold'
    }

    txs.push({
      transaction_type: 'transfer',
      from_account_name: 'N26',
      to_account_name: forexOrGold,
      amount: investAmt,
      fiat_amount: qty * price,
      date: dateStr(rng.intBetween(10, 25)),
      asset_quantity: qty,
      asset_price: price,
      asset_symbol: symbol,
    })
  }

  // Rare investment sell (1x every 2-3 months) — only sell assets with holdings
  if (rng.chance(0.15) && monthIndex > 2) {
    // BTC/ETH always have historical holdings; AAPL/MSFT only in current month
    const sellCandidates = isCurrentMonth
      ? ['Bitcoin', 'Ethereum']  // Only sell assets guaranteed to have holdings
      : ['Bitcoin', 'Ethereum']
    const sellAccount = rng.pick(sellCandidates)
    const sellSymbols: Record<string, string> = { 'Bitcoin': 'bitcoin', 'Ethereum': 'ethereum' }
    const sellPrices: Record<string, number> = { 'Bitcoin': 78000, 'Ethereum': 2600 }
    const sellAmount = rng.amount(50, 300)
    const sellQty = Math.round((sellAmount / sellPrices[sellAccount]) * 100000000) / 100000000

    txs.push({
      transaction_type: 'transfer',
      from_account_name: sellAccount,
      to_account_name: 'N26',
      amount: sellAmount,
      fiat_amount: sellQty * sellPrices[sellAccount],
      date: dateStr(rng.intBetween(15, 28)),
      asset_quantity: sellQty,
      asset_price: sellPrices[sellAccount],
      asset_symbol: sellSymbols[sellAccount],
    })
  }

  return txs
}

// ============================================
// Main handler
// ============================================

Deno.serve(async (req) => {
  try {
    const authHeader = req.headers.get('Authorization')
    if (!authHeader?.includes('Bearer')) {
      return new Response(JSON.stringify({ error: 'Unauthorized' }), {
        status: 401,
        headers: { 'Content-Type': 'application/json' }
      })
    }

    const supabaseUrl = Deno.env.get('SUPABASE_URL')!
    const supabaseServiceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
    const masterSecret = Deno.env.get('ENCRYPTION_MASTER_SECRET')
    const demoUserId = Deno.env.get('DEMO_USER_ID')

    if (!masterSecret) throw new Error('ENCRYPTION_MASTER_SECRET not configured')
    if (!demoUserId) throw new Error('DEMO_USER_ID not configured')

    const supabase = createClient(supabaseUrl, supabaseServiceKey, {
      auth: { persistSession: false, autoRefreshToken: false }
    })

    // Parse mode from request body
    let mode = 'daily'
    try {
      const body = await req.json()
      mode = body.mode || 'daily'
    } catch {
      // Default to daily
    }

    console.log(`generate-demo-data: mode=${mode}, userId=${demoUserId}`)

    // Derive encryption key for demo user
    const encKey = await getUserKey(demoUserId, masterSecret)

    // =============================================
    // SEED MODE: Full setup from scratch
    // =============================================
    if (mode === 'seed') {
      const now = new Date()
      const HISTORY_MONTHS = 4
      const startMonth = new Date(now.getFullYear(), now.getMonth() - HISTORY_MONTHS, 1)

      // --- Fetch actual prices from price_history_daily ---
      // Matches how the app and capture-net-worth compute values:
      // all prices are in USD, converted to EUR via USDEUR rate.
      // Commodities: USD per troy ounce → per gram.
      console.log('Fetching historical prices...')
      const seedStartIso = startMonth.toISOString()

      // Helper: get last price before a date from price_history_daily
      // Query by symbol only (no asset_type filter) — matches capture-net-worth pattern
      const fetchPriceRow = async (_assetType: string, symbol: string, beforeIso: string) => {
        const { data, error } = await supabase
          .from('price_history_daily')
          .select('avg, currency')
          .eq('symbol', symbol)
          .lt('bucket', beforeIso)
          .order('bucket', { ascending: false })
          .limit(1)
          .maybeSingle()
        if (error) console.warn(`  fetchPrice error for ${symbol}:`, error.message)
        if (!data) console.warn(`  fetchPrice: no data for ${symbol} before ${beforeIso}`)
        else console.log(`  fetchPrice: ${symbol} = ${data.avg} ${data.currency || 'USD'}`)
        return data ? { avg: Number(data.avg), currency: data.currency || 'USD' } : null
      }

      // Helper: get forex rate, returns the raw avg value
      const fetchForexRate = async (symbol: string, beforeIso: string): Promise<number | null> => {
        const row = await fetchPriceRow('forex', symbol, beforeIso)
        return row ? row.avg : null
      }

      // Helper: convert a price in some currency to EUR using forex rates
      const convertToEur = async (price: number, priceCurrency: string, beforeIso: string): Promise<number> => {
        if (priceCurrency === 'EUR') return price
        // Get rate for priceCurrency → EUR via USD cross rate
        const usdEur = await fetchForexRate('USDEUR', beforeIso)
        if (!usdEur) return price * 0.91 // fallback
        if (priceCurrency === 'USD') return price * usdEur
        // Cross rate: e.g., GBP→EUR = USDEUR / USDGBP
        const usdFrom = await fetchForexRate(`USD${priceCurrency}`, beforeIso)
        if (usdFrom && usdFrom > 0) return price * (usdEur / usdFrom)
        return price * usdEur // fallback: assume USD
      }

      // Get EUR value per unit for an investment account at a given date
      const getUnitPriceEur = async (acc: AccountDef, beforeIso: string): Promise<number | null> => {
        if (acc.account_type_id === 'stocks' && acc.asset_symbol) {
          const row = await fetchPriceRow('stock', acc.asset_symbol, beforeIso)
          if (!row) return null
          return convertToEur(row.avg, row.currency, beforeIso)
        }
        if (acc.account_type_id === 'crypto' && acc.asset_symbol) {
          const row = await fetchPriceRow('crypto', acc.asset_symbol, beforeIso)
          if (!row) return null
          return convertToEur(row.avg, row.currency, beforeIso)
        }
        if (acc.account_type_id === 'commodities') {
          // Use currency_code (XAU) as symbol, price is USD per troy ounce
          const row = await fetchPriceRow('commodity', acc.currency_code, beforeIso)
          if (!row) return null
          const pricePerGram = row.avg / 31.1035
          return convertToEur(pricePerGram, row.currency, beforeIso)
        }
        if (acc.account_type_id === 'forex') {
          if (acc.currency_code === 'USD') {
            return (await fetchForexRate('USDEUR', beforeIso)) || 0.91
          }
          // Cross rate for other currencies
          const usdEur = (await fetchForexRate('USDEUR', beforeIso)) || 0.91
          const usdForeign = await fetchForexRate(`USD${acc.currency_code}`, beforeIso)
          if (usdForeign && usdForeign > 0) return usdEur / usdForeign
          return null
        }
        return null
      }

      // Override initial_balance_fiat with real prices at seed start
      for (const acc of DEMO_ACCOUNTS) {
        if (acc.initial_balance === 0) continue
        const isInvestment = ['stocks', 'crypto', 'forex', 'commodities'].includes(acc.account_type_id)
        if (!isInvestment) continue

        const unitPrice = await getUnitPriceEur(acc, seedStartIso)
        if (unitPrice !== null && unitPrice > 0) {
          const newFiat = Math.round(acc.initial_balance * unitPrice * 100) / 100
          console.log(`  ${acc.name}: ${unitPrice.toFixed(4)} EUR/unit → fiat=${newFiat} (was ${acc.initial_balance_fiat})`)
          acc.initial_balance_fiat = newFiat
        } else {
          console.log(`  ${acc.name}: no price found at seed start, keeping fiat=${acc.initial_balance_fiat}`)
        }
      }

      // Clear existing demo data (order matters for FK constraints)
      console.log('Clearing existing demo data...')
      const del = async (table: string) => {
        const { error, count } = await supabase.from(table).delete({ count: 'exact' }).eq('user_id', demoUserId)
        if (error) {
          console.error(`  DELETE ${table} failed:`, error.message)
          throw new Error(`Failed to clear ${table}: ${error.message}`)
        }
        console.log(`  DELETE ${table}: ${count} rows`)
      }
      await del('transactions')
      await del('budget_entries')
      await del('net_worth_history')
      await del('transaction_tags')
      await del('budget_categories')
      await del('accounts')

      // --- Create accounts ---
      console.log('Creating accounts...')
      const accountIdMap: Record<string, string> = {}

      const historyStartIso = startMonth.toISOString()
      const currentMonthOnlyNames = new Set(CURRENT_MONTH_ONLY_ACCOUNTS.map(a => a.name))

      for (const acc of ALL_ACCOUNTS) {
        // Historical accounts get created_at at start of history window
        // Current-month-only accounts (AAPL, MSFT) get created_at at start of current month
        const isCurrentMonthOnly = currentMonthOnlyNames.has(acc.name)
        const accountCreatedAt = isCurrentMonthOnly
          ? new Date(now.getFullYear(), now.getMonth(), 1).toISOString()
          : historyStartIso

        const { data, error } = await supabase
          .from('accounts')
          .insert({
            user_id: demoUserId,
            name_encrypted: await encrypt(acc.name, encKey),
            name_hash: await computeHmacHash(acc.name, demoUserId, masterSecret),
            account_type_id: acc.account_type_id,
            currency_code: acc.currency_code,
            asset_symbol: acc.asset_symbol || null,
            asset_name: acc.asset_name || null,
            current_balance_encrypted: await encrypt('0', encKey),
            current_balance_fiat_encrypted: await encrypt('0', encKey),
            is_active: true,
            created_at: accountCreatedAt,
          })
          .select('id')
          .single()

        if (error) {
          console.error(`Failed to create account ${acc.name}:`, error)
          throw error
        }
        accountIdMap[acc.name] = data!.id
        console.log(`  Created account: ${acc.name} -> ${data!.id}`)
      }

      // --- Create budget categories ---
      console.log('Creating budget categories...')
      const categoryIdMap: Record<string, string> = {}

      // Create "Other" master category first (the app auto-creates this, but we need it)
      const { data: otherCat } = await supabase
        .from('budget_categories')
        .insert({
          user_id: demoUserId,
          name_encrypted: await encrypt('Other', encKey),
          name_hash: await computeHmacHash('Other', demoUserId, masterSecret),
          sort_order: 100,
          is_active: true,
        })
        .select('id')
        .single()

      if (otherCat) {
        categoryIdMap['Other'] = otherCat.id

        // Create default sub-categories under Other
        for (const subName of ['Investments', 'Savings', 'Debts']) {
          const { data: subCat } = await supabase
            .from('budget_categories')
            .insert({
              user_id: demoUserId,
              name_encrypted: await encrypt(subName, encKey),
              name_hash: await computeHmacHash(subName, demoUserId, masterSecret),
              parent_id: otherCat.id,
              sort_order: 0,
              is_active: true,
            })
            .select('id')
            .single()

          if (subCat) categoryIdMap[subName] = subCat.id
        }
      }

      // Create user-defined categories
      let sortOrder = 0
      for (const catDef of DEMO_CATEGORIES) {
        const { data: parentCat } = await supabase
          .from('budget_categories')
          .insert({
            user_id: demoUserId,
            name_encrypted: await encrypt(catDef.name, encKey),
            name_hash: await computeHmacHash(catDef.name, demoUserId, masterSecret),
            sort_order: sortOrder++,
            is_active: true,
          })
          .select('id')
          .single()

        if (!parentCat) continue

        categoryIdMap[catDef.name] = parentCat.id

        for (const childName of catDef.children) {
          const { data: childCat } = await supabase
            .from('budget_categories')
            .insert({
              user_id: demoUserId,
              name_encrypted: await encrypt(childName, encKey),
              name_hash: await computeHmacHash(childName, demoUserId, masterSecret),
              parent_id: parentCat.id,
              sort_order: sortOrder++,
              is_active: true,
            })
            .select('id')
            .single()

          if (childCat) categoryIdMap[childName] = childCat.id
        }
      }

      console.log(`Created ${Object.keys(categoryIdMap).length} categories`)

      // --- Generate 6 months of transactions ---
      console.log('Generating transactions...')
      let totalTransactions = 0

      // Track account balances (start at 0, initial holdings come from starting balance transactions)
      const balances: Record<string, number> = {}
      const fiatBalances: Record<string, number> = {}
      const assetBalances: Record<string, number> = {}

      for (const acc of ALL_ACCOUNTS) {
        balances[acc.name] = 0
        fiatBalances[acc.name] = 0
        assetBalances[acc.name] = 0
      }

      // --- Create "Starting Balance" transactions for accounts with initial holdings ---
      // These give the real-time charts and cost basis proper transaction history
      console.log('Creating starting balance transactions...')
      const startDateStr = `${startMonth.getFullYear()}-${String(startMonth.getMonth() + 1).padStart(2, '0')}-01`
      const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
      const nowIsoFull = now.toISOString() // current timestamp for "just added" accounts
      const isCurrentMonthOnly = (acc: AccountDef) => CURRENT_MONTH_ONLY_ACCOUNTS.includes(acc)
      const startingBalanceBatch: any[] = []

      for (const acc of ALL_ACCOUNTS) {
        if (acc.initial_balance === 0) continue

        const isInvestment = ['stocks', 'crypto', 'forex', 'commodities'].includes(acc.account_type_id)
        const accId = accountIdMap[acc.name]
        if (!accId) continue

        // Current-month-only accounts get right now (simulates adding the account just now)
        const isCMO = isCurrentMonthOnly(acc)
        const balanceDate = isCMO ? todayStr : startDateStr
        const balanceCreatedAt = isCMO ? nowIsoFull : `${startDateStr}T09:00:00.000Z`

        if (isInvestment) {
          // Investment starting balance: inflow to the investment account
          // Convention: inflow has amount=0, fiat_amount=value
          startingBalanceBatch.push({
            user_id: demoUserId,
            transaction_type: 'inflow',
            from_account_id: accId,
            to_account_id: null,
            amount_encrypted: await encrypt('0', encKey),
            currency_code: 'EUR',
            fiat_amount_encrypted: await encrypt(String(Math.abs(acc.initial_balance_fiat)), encKey),
            asset_quantity_encrypted: await encrypt(String(Math.abs(acc.initial_balance)), encKey),
            asset_price: acc.initial_balance_fiat / acc.initial_balance,
            asset_symbol: acc.asset_symbol || null,
            date: balanceDate,
            created_at: balanceCreatedAt,
            payee_encrypted: await encrypt('Starting Balance', encKey),
            payee_hash: await computeHmacHash('Starting Balance', demoUserId, masterSecret),
            budget_category_id: null,
            is_starred: false,
            is_cleared: true,
          })
          assetBalances[acc.name] = acc.initial_balance
          fiatBalances[acc.name] = acc.initial_balance_fiat
        } else {
          // Cash/budget account starting balance
          // Convention: inflow has amount=0, fiat_amount=value; outflow has amount=value, fiat_amount=0
          const isNegative = acc.initial_balance < 0
          const absBalance = Math.abs(acc.initial_balance)
          startingBalanceBatch.push({
            user_id: demoUserId,
            transaction_type: isNegative ? 'outflow' : 'inflow',
            from_account_id: accId,
            to_account_id: null,
            amount_encrypted: await encrypt(String(isNegative ? absBalance : 0), encKey),
            currency_code: 'EUR',
            fiat_amount_encrypted: await encrypt(String(isNegative ? 0 : absBalance), encKey),
            asset_quantity_encrypted: null,
            asset_price: null,
            asset_symbol: null,
            date: balanceDate,
            created_at: balanceCreatedAt,
            payee_encrypted: await encrypt('Starting Balance', encKey),
            payee_hash: await computeHmacHash('Starting Balance', demoUserId, masterSecret),
            budget_category_id: null,
            is_starred: false,
            is_cleared: true,
          })
          balances[acc.name] = acc.initial_balance
          fiatBalances[acc.name] = acc.initial_balance_fiat
        }
      }

      if (startingBalanceBatch.length > 0) {
        const { error: sbError } = await supabase
          .from('transactions')
          .insert(startingBalanceBatch)
        if (sbError) {
          console.error('Failed to insert starting balance transactions:', sbError)
          throw sbError
        }
        totalTransactions += startingBalanceBatch.length
        console.log(`  Created ${startingBalanceBatch.length} starting balance transactions`)
      }

      // Track spending per category per month for budget balance calculation
      const monthlySpending: Record<string, Record<string, number>> = {}

      for (let i = 0; i <= HISTORY_MONTHS; i++) {
        const monthDate = new Date(startMonth.getFullYear(), startMonth.getMonth() + i, 1)
        const year = monthDate.getFullYear()
        const month = monthDate.getMonth()

        // Don't generate future transactions
        if (monthDate > now) break

        // For the current month, only generate up to today
        const isCurrentMonth = year === now.getFullYear() && month === now.getMonth()

        const rng = new SeededRandom(year * 100 + month + 42)
        const monthTxs = generateMonthTransactions(year, month, rng, i, isCurrentMonth)

        // Filter out future dates in current month
        const filteredTxs = isCurrentMonth
          ? monthTxs.filter(tx => tx.date <= now.toISOString().split('T')[0])
          : monthTxs

        // Insert transactions in batches
        const batch: any[] = []
        for (const tx of filteredTxs) {
          const fromAccountId = tx.from_account_name ? accountIdMap[tx.from_account_name] : undefined
          const toAccountId = tx.to_account_name ? accountIdMap[tx.to_account_name] : undefined

          if (!fromAccountId && !toAccountId) continue

          const payeeHash = tx.payee && (tx.transaction_type === 'inflow' || tx.transaction_type === 'outflow')
            ? await computeHmacHash(tx.payee, demoUserId, masterSecret)
            : null

          // Set created_at to match the date so real-time charts can place transactions historically
          const rngHour = 8 + Math.floor(Math.random() * 12) // 8am-8pm
          const rngMin = Math.floor(Math.random() * 60)
          const createdAt = `${tx.date}T${String(rngHour).padStart(2, '0')}:${String(rngMin).padStart(2, '0')}:00.000Z`

          batch.push({
            user_id: demoUserId,
            transaction_type: tx.transaction_type,
            from_account_id: fromAccountId || null,
            to_account_id: toAccountId || null,
            amount_encrypted: await encrypt(String(tx.amount), encKey),
            currency_code: 'EUR',
            fiat_amount_encrypted: await encrypt(String(tx.fiat_amount), encKey),
            asset_quantity_encrypted: tx.asset_quantity ? await encrypt(String(tx.asset_quantity), encKey) : null,
            asset_price: tx.asset_price || null,
            asset_symbol: tx.asset_symbol || null,
            date: tx.date,
            created_at: createdAt,
            payee_encrypted: tx.payee ? await encrypt(tx.payee, encKey) : null,
            payee_hash: payeeHash,
            budget_category_id: tx.category_name ? (categoryIdMap[tx.category_name] || null) : null,
            is_starred: false,
            is_cleared: true,
          })

          // Update running balances
          // Convention: inflow has amount=0, fiat_amount=value; outflow has amount=value, fiat_amount=0
          // Transfer (cash-to-cash): amount=outflow, fiat_amount=inflow (equal for same currency)
          // Transfer (investment): amount=fiat cost, fiat_amount=qty*price, from N26 to investment account
          if (tx.transaction_type === 'inflow' && tx.from_account_name) {
            balances[tx.from_account_name] = (balances[tx.from_account_name] || 0) + tx.fiat_amount
            fiatBalances[tx.from_account_name] = (fiatBalances[tx.from_account_name] || 0) + tx.fiat_amount
          } else if (tx.transaction_type === 'outflow' && tx.from_account_name) {
            balances[tx.from_account_name] = (balances[tx.from_account_name] || 0) - tx.amount
            fiatBalances[tx.from_account_name] = (fiatBalances[tx.from_account_name] || 0) - tx.amount
          } else if (tx.transaction_type === 'transfer') {
            // Source account loses money
            if (tx.from_account_name) {
              const fromAcc = ALL_ACCOUNTS.find(a => a.name === tx.from_account_name)
              const isFromInvestment = fromAcc && ['stocks', 'crypto', 'forex', 'commodities'].includes(fromAcc.account_type_id)
              if (isFromInvestment) {
                // Selling from investment: reduce asset qty and fiat value
                assetBalances[tx.from_account_name] = (assetBalances[tx.from_account_name] || 0) - (tx.asset_quantity || 0)
                fiatBalances[tx.from_account_name] = (fiatBalances[tx.from_account_name] || 0) - tx.fiat_amount
              } else {
                // Cash account: loses the outflow amount
                balances[tx.from_account_name] = (balances[tx.from_account_name] || 0) - tx.amount
                fiatBalances[tx.from_account_name] = (fiatBalances[tx.from_account_name] || 0) - tx.amount
              }
            }
            // Destination account gains money/assets
            if (tx.to_account_name) {
              const toAcc = ALL_ACCOUNTS.find(a => a.name === tx.to_account_name)
              const isToInvestment = toAcc && ['stocks', 'crypto', 'forex', 'commodities'].includes(toAcc.account_type_id)
              if (isToInvestment) {
                // Buying into investment: add asset qty and fiat value
                assetBalances[tx.to_account_name] = (assetBalances[tx.to_account_name] || 0) + (tx.asset_quantity || 0)
                fiatBalances[tx.to_account_name] = (fiatBalances[tx.to_account_name] || 0) + tx.fiat_amount
              } else {
                // Cash account: gains the inflow (fiat_amount)
                balances[tx.to_account_name] = (balances[tx.to_account_name] || 0) + tx.fiat_amount
                fiatBalances[tx.to_account_name] = (fiatBalances[tx.to_account_name] || 0) + tx.fiat_amount
              }
            }
          }

          // Track spending per category per month for budget balance calculation
          if (tx.category_name && tx.transaction_type === 'outflow') {
            const monthKey = monthDate.toISOString().split('T')[0]
            if (!monthlySpending[monthKey]) monthlySpending[monthKey] = {}
            monthlySpending[monthKey][tx.category_name] = (monthlySpending[monthKey][tx.category_name] || 0) + tx.amount
          }
        }

        // Insert batch (Supabase supports batch inserts)
        if (batch.length > 0) {
          const { error: insertError } = await supabase
            .from('transactions')
            .insert(batch)

          if (insertError) {
            console.error(`Failed to insert transactions for ${year}-${month + 1}:`, insertError)
            throw insertError
          }
          totalTransactions += batch.length
          console.log(`  ${year}-${String(month + 1).padStart(2, '0')}: ${batch.length} transactions`)
        }
      }

      // --- Update account balances ---
      // For investment accounts, fetch real current prices for current_balance_fiat
      // This must match what the app computes so there's no jump in the real-time chart
      console.log('Updating account balances with current prices...')
      const nowIso = new Date(now.getTime() + 86400000).toISOString() // tomorrow to include today's prices

      for (const acc of ALL_ACCOUNTS) {
        const isInvestment = ['stocks', 'crypto', 'forex', 'commodities'].includes(acc.account_type_id)
        const balance = isInvestment
          ? assetBalances[acc.name] || 0
          : balances[acc.name] || 0

        let fiatBalance: number
        if (isInvestment && balance !== 0) {
          const unitPrice = await getUnitPriceEur(acc, nowIso)
          if (unitPrice !== null && unitPrice > 0) {
            fiatBalance = Math.round(balance * unitPrice * 100) / 100
            console.log(`  ${acc.name}: qty=${balance} × ${unitPrice.toFixed(4)} = €${fiatBalance}`)
          } else {
            // Fallback to APPROX_PRICES
            fiatBalance = acc.asset_symbol && APPROX_PRICES[acc.asset_symbol]
              ? balance * APPROX_PRICES[acc.asset_symbol]
              : fiatBalances[acc.name] || 0
            console.log(`  ${acc.name}: no current price, using approx fiat=${fiatBalance}`)
          }
        } else {
          fiatBalance = fiatBalances[acc.name] || 0
        }

        await supabase
          .from('accounts')
          .update({
            current_balance_encrypted: await encrypt(String(balance), encKey),
            current_balance_fiat_encrypted: await encrypt(
              String(Math.round(fiatBalance * 100) / 100),
              encKey
            ),
          })
          .eq('id', accountIdMap[acc.name])
      }

      // --- Create budget entries for each month with proper balances ---
      console.log('Creating budget entries...')
      let budgetEntryCount = 0
      // Track carry-forward balances per category
      const carryForward: Record<string, number> = {}

      for (let i = 0; i <= HISTORY_MONTHS; i++) {
        const monthDate = new Date(startMonth.getFullYear(), startMonth.getMonth() + i, 1)
        if (monthDate > now) break

        const monthStr = monthDate.toISOString().split('T')[0]

        for (const [catName, budgetedAmount] of Object.entries(MONTHLY_BUDGETS)) {
          const catId = categoryIdMap[catName]
          if (!catId) continue

          const spent = monthlySpending[monthStr]?.[catName] || 0
          const priorCarry = carryForward[catName] || 0
          const balance = budgetedAmount + priorCarry - spent
          // Update carry for next month
          carryForward[catName] = balance

          await supabase
            .from('budget_entries')
            .insert({
              user_id: demoUserId,
              category_id: catId,
              month: monthStr,
              budgeted_amount_encrypted: await encrypt(String(budgetedAmount), encKey),
              balance_encrypted: await encrypt(String(Math.round(balance * 100) / 100), encKey),
            })
          budgetEntryCount++
        }
      }
      console.log(`Created ${budgetEntryCount} budget entries`)

      // --- Create net worth history ---
      console.log('Creating net worth history...')
      for (let i = 0; i < HISTORY_MONTHS; i++) {
        const monthDate = new Date(startMonth.getFullYear(), startMonth.getMonth() + i, 1)
        if (monthDate > now) break

        const monthStr = monthDate.toISOString().split('T')[0]
        // Simple approximation: net worth grows over time
        const progressRatio = i / HISTORY_MONTHS
        const baseNetWorth = 18000 + progressRatio * 7000
        const rng = new SeededRandom(i * 31 + 7)
        const assets = baseNetWorth + rng.amount(1000, 3000)
        const debts = 4500 - progressRatio * 1700 + rng.amount(-200, 200)
        const netWorth = assets - debts

        const composition = {
          investments: assets * 0.55,
          cash: assets * 0.45,
          by_class: {
            stocks: assets * 0.35,
            crypto: assets * 0.1,
            commodities: assets * 0.03,
            forex: assets * 0.04,
          }
        }

        await supabase
          .from('net_worth_history')
          .insert({
            user_id: demoUserId,
            month: monthStr,
            assets_encrypted: await encrypt(String(Math.round(assets * 100) / 100), encKey),
            debts_encrypted: await encrypt(String(Math.round(debts * 100) / 100), encKey),
            net_worth_encrypted: await encrypt(String(Math.round(netWorth * 100) / 100), encKey),
            composition_encrypted: await encrypt(JSON.stringify(composition), encKey),
          })
      }

      // --- Create transaction tags ---
      console.log('Creating transaction tags...')
      const allPayees = new Set<string>()
      for (const payeeList of Object.values(PAYEES)) {
        for (const p of payeeList) allPayees.add(p)
      }
      allPayees.add('Salary')
      allPayees.add('Interest')
      allPayees.add('Refund')
      allPayees.add('Side Income')
      allPayees.add('Cashback')
      allPayees.add('Starting Balance')

      for (const payee of allPayees) {
        const isInflow = ['Salary', 'Interest', 'Refund', 'Side Income', 'Cashback', 'Starting Balance'].includes(payee)
        await supabase
          .from('transaction_tags')
          .insert({
            user_id: demoUserId,
            tag_name_encrypted: await encrypt(payee, encKey),
            tag_name_hash: await computeHmacHash(payee, demoUserId, masterSecret),
            transaction_type: isInflow ? 'inflow' : 'outflow',
            usage_count: Math.floor(Math.random() * 20) + 1,
          })
      }

      const result = {
        success: true,
        mode: 'seed',
        accounts_created: ALL_ACCOUNTS.length,
        categories_created: Object.keys(categoryIdMap).length,
        transactions_created: totalTransactions,
        budget_entries_created: budgetEntryCount,
        timestamp: new Date().toISOString(),
      }
      console.log('Seed complete:', result)

      return new Response(JSON.stringify(result), {
        status: 200,
        headers: { 'Content-Type': 'application/json' }
      })
    }

    // =============================================
    // DAILY MODE: Generate today's transactions
    // =============================================
    const today = new Date().toISOString().split('T')[0]

    // Check if we already generated for today
    const { data: existing } = await supabase
      .from('transactions')
      .select('id')
      .eq('user_id', demoUserId)
      .eq('date', today)
      .limit(1)

    if (existing && existing.length > 0) {
      return new Response(JSON.stringify({
        success: true,
        mode: 'daily',
        message: 'Transactions already exist for today, skipping',
        date: today,
      }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' }
      })
    }

    // Get account ID map
    const { data: accounts } = await supabase
      .from('accounts')
      .select('id, name_encrypted, current_balance_encrypted, current_balance_fiat_encrypted, account_type_id')
      .eq('user_id', demoUserId)
      .eq('is_active', true)

    if (!accounts || accounts.length === 0) {
      return new Response(JSON.stringify({
        success: false,
        error: 'No demo accounts found. Run seed mode first.',
      }), { status: 400, headers: { 'Content-Type': 'application/json' } })
    }

    const accountIdMap: Record<string, string> = {}
    const accountBalances: Record<string, number> = {}
    const accountFiatBalances: Record<string, number> = {}

    for (const acc of accounts) {
      const name = await (async () => {
        try {
          const combined = Uint8Array.from(atob(acc.name_encrypted), (c: string) => c.charCodeAt(0))
          const iv = combined.slice(0, 12)
          const data = combined.slice(12)
          const plaintextBuffer = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, encKey, data)
          return new TextDecoder().decode(plaintextBuffer)
        } catch {
          return 'Unknown'
        }
      })()

      accountIdMap[name] = acc.id

      if (acc.current_balance_encrypted) {
        try {
          const combined = Uint8Array.from(atob(acc.current_balance_encrypted), (c: string) => c.charCodeAt(0))
          const iv = combined.slice(0, 12)
          const data = combined.slice(12)
          const plaintextBuffer = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, encKey, data)
          accountBalances[name] = Number(new TextDecoder().decode(plaintextBuffer))
        } catch {
          accountBalances[name] = 0
        }
      }

      if (acc.current_balance_fiat_encrypted) {
        try {
          const combined = Uint8Array.from(atob(acc.current_balance_fiat_encrypted), (c: string) => c.charCodeAt(0))
          const iv = combined.slice(0, 12)
          const data = combined.slice(12)
          const plaintextBuffer = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, encKey, data)
          accountFiatBalances[name] = Number(new TextDecoder().decode(plaintextBuffer))
        } catch {
          accountFiatBalances[name] = 0
        }
      }
    }

    // Get category ID map
    const { data: categories } = await supabase
      .from('budget_categories')
      .select('id, name_encrypted')
      .eq('user_id', demoUserId)
      .eq('is_active', true)

    const categoryIdMap: Record<string, string> = {}
    for (const cat of categories || []) {
      if (cat.name_encrypted) {
        try {
          const combined = Uint8Array.from(atob(cat.name_encrypted), (c: string) => c.charCodeAt(0))
          const iv = combined.slice(0, 12)
          const data = combined.slice(12)
          const plaintextBuffer = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, encKey, data)
          categoryIdMap[new TextDecoder().decode(plaintextBuffer)] = cat.id
        } catch {
          // Skip
        }
      }
    }

    // Generate today's transactions using the full month generator
    const todayDate = new Date(today)
    const rng = new SeededRandom(todayDate.getFullYear() * 100 + todayDate.getMonth() + 42)
    const monthTxs = generateMonthTransactions(
      todayDate.getFullYear(),
      todayDate.getMonth(),
      rng,
      12 // monthIndex > 2 to allow sells
    )

    // Filter to only today's transactions
    const todayTxs = monthTxs.filter(tx => tx.date === today)

    if (todayTxs.length === 0) {
      return new Response(JSON.stringify({
        success: true,
        mode: 'daily',
        message: 'No transactions scheduled for today',
        date: today,
      }), { status: 200, headers: { 'Content-Type': 'application/json' } })
    }

    // Insert today's transactions
    const batch: any[] = []
    for (const tx of todayTxs) {
      const fromAccountId = tx.from_account_name ? accountIdMap[tx.from_account_name] : undefined
      const toAccountId = tx.to_account_name ? accountIdMap[tx.to_account_name] : undefined

      if (!fromAccountId && !toAccountId) continue

      const payeeHash = tx.payee && (tx.transaction_type === 'inflow' || tx.transaction_type === 'outflow')
        ? await computeHmacHash(tx.payee, demoUserId, masterSecret)
        : null

      batch.push({
        user_id: demoUserId,
        transaction_type: tx.transaction_type,
        from_account_id: fromAccountId || null,
        to_account_id: toAccountId || null,
        amount_encrypted: await encrypt(String(tx.amount), encKey),
        currency_code: 'EUR',
        fiat_amount_encrypted: await encrypt(String(tx.fiat_amount), encKey),
        asset_quantity_encrypted: tx.asset_quantity ? await encrypt(String(tx.asset_quantity), encKey) : null,
        asset_price: tx.asset_price || null,
        asset_symbol: tx.asset_symbol || null,
        date: tx.date,
        payee_encrypted: tx.payee ? await encrypt(tx.payee, encKey) : null,
        payee_hash: payeeHash,
        budget_category_id: tx.category_name ? (categoryIdMap[tx.category_name] || null) : null,
        is_starred: false,
        is_cleared: true,
      })

      // Update balances for account updates
      if (tx.transaction_type === 'inflow' && tx.from_account_name) {
        accountBalances[tx.from_account_name] = (accountBalances[tx.from_account_name] || 0) + tx.amount
        accountFiatBalances[tx.from_account_name] = (accountFiatBalances[tx.from_account_name] || 0) + tx.fiat_amount
      } else if (tx.transaction_type === 'outflow' && tx.from_account_name) {
        accountBalances[tx.from_account_name] = (accountBalances[tx.from_account_name] || 0) - tx.amount
        accountFiatBalances[tx.from_account_name] = (accountFiatBalances[tx.from_account_name] || 0) - tx.fiat_amount
      } else if (tx.transaction_type === 'transfer') {
        if (tx.from_account_name) {
          accountBalances[tx.from_account_name] = (accountBalances[tx.from_account_name] || 0) - tx.amount
          accountFiatBalances[tx.from_account_name] = (accountFiatBalances[tx.from_account_name] || 0) - tx.fiat_amount
        }
        if (tx.to_account_name) {
          accountBalances[tx.to_account_name] = (accountBalances[tx.to_account_name] || 0) + tx.amount
          accountFiatBalances[tx.to_account_name] = (accountFiatBalances[tx.to_account_name] || 0) + tx.fiat_amount
        }
      } else if (tx.transaction_type === 'investment') {
        if (tx.from_account_name) {
          const fromAcc = ALL_ACCOUNTS.find(a => a.name === tx.from_account_name)
          const isFromInvestment = fromAcc && ['stocks', 'crypto', 'forex', 'commodities'].includes(fromAcc.account_type_id)
          if (!isFromInvestment) {
            accountBalances[tx.from_account_name] = (accountBalances[tx.from_account_name] || 0) - tx.amount
            accountFiatBalances[tx.from_account_name] = (accountFiatBalances[tx.from_account_name] || 0) - tx.fiat_amount
          }
        }
        if (tx.to_account_name) {
          const toAcc = ALL_ACCOUNTS.find(a => a.name === tx.to_account_name)
          const isToInvestment = toAcc && ['stocks', 'crypto', 'forex', 'commodities'].includes(toAcc.account_type_id)
          if (!isToInvestment) {
            accountBalances[tx.to_account_name] = (accountBalances[tx.to_account_name] || 0) + tx.amount
            accountFiatBalances[tx.to_account_name] = (accountFiatBalances[tx.to_account_name] || 0) + tx.fiat_amount
          }
        }
      }
    }

    if (batch.length > 0) {
      const { error: insertError } = await supabase
        .from('transactions')
        .insert(batch)

      if (insertError) throw insertError
    }

    // Update account balances for non-investment accounts
    for (const accName of ['N26', 'PayPal', 'Savings Account', 'Loan']) {
      if (accountIdMap[accName]) {
        const bal = accountBalances[accName] || 0
        const fiatBal = accountFiatBalances[accName] || 0
        await supabase
          .from('accounts')
          .update({
            current_balance_encrypted: await encrypt(String(bal), encKey),
            current_balance_fiat_encrypted: await encrypt(String(fiatBal), encKey),
          })
          .eq('id', accountIdMap[accName])
      }
    }

    const result = {
      success: true,
      mode: 'daily',
      transactions_created: batch.length,
      date: today,
      timestamp: new Date().toISOString(),
    }
    console.log('Daily generation complete:', result)

    return new Response(JSON.stringify(result), {
      status: 200,
      headers: { 'Content-Type': 'application/json' }
    })

  } catch (error) {
    console.error('generate-demo-data failed:', error)
    return new Response(JSON.stringify({
      error: error.message,
      timestamp: new Date().toISOString()
    }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' }
    })
  }
})
