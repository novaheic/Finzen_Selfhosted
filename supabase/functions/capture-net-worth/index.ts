/**
 * Supabase Edge Function: Monthly Net Worth Capture
 * 
 * Runs on the 1st of each month to capture previous month's net worth
 * Encrypts all sensitive data (assets, debts, net_worth, composition)
 * 
 * Triggered by: Supabase Cron (monthly schedule)
 * Environment: ENCRYPTION_MASTER_SECRET required
 */

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

// Types
interface NetWorthComposition {
  investments: number
  cash: number
  by_class: {
    stocks: number
    crypto: number
    commodities: number
    forex: number
  }
}

interface Account {
  id: string
  user_id: string
  asset_symbol: string | null
  currency_code: string
  current_balance: number
  current_balance_fiat: number
  created_at: string
  account_type?: {
    category: string
  }
}

interface Transaction {
  id: string
  date: string
  from_account_id: string | null
  to_account_id: string | null
  fiat_amount?: number
  asset_quantity?: number | null
}

// Investment categories
const INVESTMENT_CATEGORIES = ['stocks', 'crypto', 'commodities', 'forex']

// Constants
const GRAMS_PER_TROY_OUNCE = 31.1035

// ============================================
// Encryption utilities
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

  // Convert to base64
  const base64 = btoa(String.fromCharCode(...combined))
  return base64
}

async function decrypt(ciphertext: string, key: CryptoKey): Promise<string> {
  // Decode from base64
  const combined = Uint8Array.from(atob(ciphertext), c => c.charCodeAt(0))

  // Extract IV and ciphertext
  const iv = combined.slice(0, 12)
  const data = combined.slice(12)

  // Decrypt
  const plaintextBuffer = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv },
    key,
    data
  )

  return new TextDecoder().decode(plaintextBuffer)
}

// ============================================
// Historical price and forex rate lookup
// ============================================

async function getHistoricalForexRate(
  supabase: any,
  fromCurrency: string,
  toCurrency: string,
  timestamp: Date
): Promise<number | null> {
  if (fromCurrency === toCurrency) return 1

  const symbol = `${fromCurrency}${toCurrency}`

  // Try 10-minute data first (most common for recent dates)
  try {
    const { data } = await supabase
      .from('price_history_10min')
      .select('avg')
      .eq('symbol', symbol)
      .gte('bucket', new Date(timestamp.getTime() - 600000).toISOString())
      .lte('bucket', new Date(timestamp.getTime() + 600000).toISOString())
      .order('bucket', { ascending: false })
      .limit(1)
      .maybeSingle()

    if (data?.avg) {
      return Number(data.avg)
    }
  } catch (err) {
    // Continue to next fallback
  }

  // Try hourly data
  try {
    const { data } = await supabase
      .from('price_history_hourly')
      .select('avg')
      .eq('symbol', symbol)
      .gte('bucket', new Date(timestamp.getTime() - 3600000).toISOString())
      .lte('bucket', new Date(timestamp.getTime() + 3600000).toISOString())
      .order('bucket', { ascending: false })
      .limit(1)
      .maybeSingle()

    if (data?.avg) {
      return Number(data.avg)
    }
  } catch (err) {
    // Continue to next fallback
  }

  // Try daily data
  try {
    const { data } = await supabase
      .from('price_history_daily')
      .select('avg')
      .eq('symbol', symbol)
      .gte('bucket', new Date(timestamp.getTime() - 86400000).toISOString())
      .lte('bucket', new Date(timestamp.getTime() + 86400000).toISOString())
      .order('bucket', { ascending: false })
      .limit(1)
      .maybeSingle()

    if (data?.avg) {
      return Number(data.avg)
    }
  } catch (err) {
    // All attempts failed
  }

  return null
}

async function getHistoricalPriceWaterfall(
  supabase: any,
  symbol: string,
  timestamp: Date
): Promise<number | null> {
  // Try 1: Minute data (±1 minute, available for ~1 hour)
  try {
    const { data } = await supabase
      .from('price_history_minute')
      .select('avg')
      .eq('symbol', symbol)
      .gte('bucket', new Date(timestamp.getTime() - 60000).toISOString())
      .lte('bucket', new Date(timestamp.getTime() + 60000).toISOString())
      .order('bucket', { ascending: false })
      .limit(1)
      .maybeSingle()

    if (data?.avg) {
      return Number(data.avg)
    }
  } catch (err) {
    // Minute data likely purged, continue to next fallback
  }

  // Try 2: 10-minute data (±10 minutes, available for 3 days)
  try {
    const { data } = await supabase
      .from('price_history_10min')
      .select('avg')
      .eq('symbol', symbol)
      .gte('bucket', new Date(timestamp.getTime() - 600000).toISOString())
      .lte('bucket', new Date(timestamp.getTime() + 600000).toISOString())
      .order('bucket', { ascending: false })
      .limit(1)
      .maybeSingle()

    if (data?.avg) {
      return Number(data.avg)
    }
  } catch (err) {
    // 10-min data not available, continue
  }

  // Try 3: Hourly data (±1 hour, available for 100 days)
  try {
    const { data } = await supabase
      .from('price_history_hourly')
      .select('avg')
      .eq('symbol', symbol)
      .gte('bucket', new Date(timestamp.getTime() - 3600000).toISOString())
      .lte('bucket', new Date(timestamp.getTime() + 3600000).toISOString())
      .order('bucket', { ascending: false })
      .limit(1)
      .maybeSingle()

    if (data?.avg) {
      return Number(data.avg)
    }
  } catch (err) {
    // Hourly data not available
  }

  // Try 4: Daily data (±1 day, permanent storage)
  try {
    const { data } = await supabase
      .from('price_history_daily')
      .select('avg')
      .eq('symbol', symbol)
      .gte('bucket', new Date(timestamp.getTime() - 86400000).toISOString())
      .lte('bucket', new Date(timestamp.getTime() + 86400000).toISOString())
      .order('bucket', { ascending: false })
      .limit(1)
      .maybeSingle()

    if (data?.avg) {
      return Number(data.avg)
    }
  } catch (err) {
    // Daily data not available
  }

  // Fallback: No historical price found
  console.warn(`No historical price found for ${symbol} at ${timestamp.toISOString()}`)
  return null
}

// ============================================
// Net worth calculation
// ============================================

async function calculateNetWorth(
  supabase: any,
  accounts: Account[],
  transactions: Transaction[],
  monthEnd: Date,
  primaryCurrency: string,
  usdToUserCurrency: number
): Promise<{
  assets: number
  debts: number
  net_worth: number
  composition: NetWorthComposition
}> {
  let totalAssets = 0
  let totalDebts = 0
  const composition: NetWorthComposition = {
    investments: 0,
    cash: 0,
    by_class: { stocks: 0, crypto: 0, commodities: 0, forex: 0 }
  }

  for (const account of accounts) {
    // Skip accounts created after month-end
    const accountCreated = new Date(account.created_at)
    if (accountCreated > monthEnd) continue

    const category = account.account_type?.category || 'other'
    const isInvestment = INVESTMENT_CATEGORIES.includes(category)

    // Start with current balance and reverse transactions after month-end
    let balance = account.current_balance
    let fiatBalance = account.current_balance_fiat

    // Reverse transactions after month-end
    for (const tx of transactions) {
      if (tx.from_account_id === account.id) {
        // Money left account → add it back
        if (isInvestment && tx.asset_quantity != null) {
          balance += tx.asset_quantity
        } else {
          balance += tx.fiat_amount || 0
          fiatBalance += tx.fiat_amount || 0
        }
      }
      if (tx.to_account_id === account.id) {
        // Money came into account → remove it
        if (isInvestment && tx.asset_quantity != null) {
          balance -= tx.asset_quantity
        } else {
          balance -= tx.fiat_amount || 0
          fiatBalance -= tx.fiat_amount || 0
        }
      }
    }

    // For investment accounts, get historical price with waterfall
    if (isInvestment && (account.asset_symbol || category === 'commodities')) {
      // For commodities, use currency_code (e.g., "XAU") instead of asset_symbol (e.g., "gold")
      const symbol = category === 'commodities' ? account.currency_code : account.asset_symbol
      if (!symbol) {
        console.warn(`No symbol found for ${category} account ${account.id}`)
        continue
      }

      const price = await getHistoricalPriceWaterfall(supabase, symbol, monthEnd)
      if (price == null) {
        console.warn(`No historical price for ${symbol}, using current fiat balance`)
        // Fall back to current fiat balance if no historical price
      } else {
        // Convert USD price to user's currency
        const priceInUserCurrency = price * usdToUserCurrency

        // For commodities: balance is in grams, price is per troy ounce
        if (category === 'commodities') {
          const balanceInOz = balance / GRAMS_PER_TROY_OUNCE
          fiatBalance = balanceInOz * priceInUserCurrency
        } else {
          fiatBalance = balance * priceInUserCurrency
        }
      }
    }

    // Accumulate totals
    if (fiatBalance >= 0) {
      totalAssets += fiatBalance
    } else {
      totalDebts += Math.abs(fiatBalance)
    }

    // Composition
    if (isInvestment) {
      composition.investments += Math.max(0, fiatBalance)
      if (category === 'stocks') composition.by_class.stocks += Math.max(0, fiatBalance)
      if (category === 'crypto') composition.by_class.crypto += Math.max(0, fiatBalance)
      if (category === 'commodities') composition.by_class.commodities += Math.max(0, fiatBalance)
      if (category === 'forex') composition.by_class.forex += Math.max(0, fiatBalance)
    } else {
      composition.cash += fiatBalance
    }
  }

  return {
    assets: Math.round(totalAssets * 100) / 100,
    debts: Math.round(totalDebts * 100) / 100,
    net_worth: Math.round((totalAssets - totalDebts) * 100) / 100,
    composition
  }
}

// ============================================
// Main handler
// ============================================

Deno.serve(async (req) => {
  try {
    // Verify this is a cron request (security check)
    const authHeader = req.headers.get('Authorization')
    if (!authHeader?.includes('Bearer')) {
      return new Response(JSON.stringify({ error: 'Unauthorized' }), {
        status: 401,
        headers: { 'Content-Type': 'application/json' }
      })
    }

    // Get environment variables
    const supabaseUrl = Deno.env.get('SUPABASE_URL')!
    const supabaseServiceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
    const masterSecret = Deno.env.get('ENCRYPTION_MASTER_SECRET')

    if (!masterSecret) {
      throw new Error('ENCRYPTION_MASTER_SECRET not configured')
    }

    // Initialize Supabase client with service role
    const supabase = createClient(supabaseUrl, supabaseServiceKey)

    // Calculate target month (previous month)
    const now = new Date()
    const targetMonth = new Date(now.getFullYear(), now.getMonth() - 1, 1)
    const monthKey = targetMonth.toISOString().split('T')[0]

    console.log(`Capturing net worth for month: ${monthKey}`)

    // Get all users
    const { data: users, error: usersError } = await supabase
      .from('users')
      .select('id')

    if (usersError) throw usersError

    let successCount = 0
    let errorCount = 0

    // Process each user
    for (const user of users || []) {
      try {
        // Get user's primary currency
        const { data: userData } = await supabase
          .from('users')
          .select('primary_currency')
          .eq('id', user.id)
          .maybeSingle()

        const primaryCurrency = userData?.primary_currency || 'EUR'

        // Calculate month-end timestamp (last second of month)
        const monthEnd = new Date(targetMonth.getFullYear(), targetMonth.getMonth() + 1, 0, 23, 59, 59)
        const monthEndStr = monthEnd.toISOString().split('T')[0]

        // Fetch historical USD->Primary Currency exchange rate
        let usdToUserCurrency = 1
        if (primaryCurrency !== 'USD') {
          const forexRate = await getHistoricalForexRate(supabase, 'USD', primaryCurrency, monthEnd)
          if (forexRate) {
            usdToUserCurrency = forexRate
          } else {
            console.warn(`No historical forex rate for USD/${primaryCurrency}, using 1:1`)
          }
        }

        // Get user encryption key
        const key = await getUserKey(user.id, masterSecret)

        // Get user's active accounts with encrypted balances
        const { data: accountsRaw, error: accountsError } = await supabase
          .from('accounts')
          .select('id, user_id, asset_symbol, currency_code, current_balance_encrypted, current_balance_fiat_encrypted, created_at, account_type:account_types(category)')
          .eq('user_id', user.id)
          .eq('is_active', true)

        if (accountsError) throw accountsError
        if (!accountsRaw || accountsRaw.length === 0) {
          console.log(`⏭️  No accounts for user ${user.id}`)
          continue
        }

        // Decrypt account balances
        const accounts: Account[] = []
        for (const acc of accountsRaw) {
          const current_balance = acc.current_balance_encrypted
            ? Number(await decrypt(acc.current_balance_encrypted, key))
            : 0
          const current_balance_fiat = acc.current_balance_fiat_encrypted
            ? Number(await decrypt(acc.current_balance_fiat_encrypted, key))
            : 0

          accounts.push({
            id: acc.id,
            user_id: acc.user_id,
            asset_symbol: acc.asset_symbol,
            currency_code: acc.currency_code,
            current_balance,
            current_balance_fiat,
            created_at: acc.created_at,
            account_type: acc.account_type
          })
        }

        // Fetch transactions after month-end (to reverse them)
        const { data: transactionsRaw } = await supabase
          .from('transactions')
          .select('id, date, from_account_id, to_account_id, fiat_amount_encrypted, asset_quantity_encrypted')
          .eq('user_id', user.id)
          .gt('date', monthEndStr)
          .order('date', { ascending: true })

        // Decrypt transaction amounts
        const transactions: Transaction[] = []
        for (const tx of transactionsRaw || []) {
          const fiat_amount = tx.fiat_amount_encrypted
            ? Number(await decrypt(tx.fiat_amount_encrypted, key))
            : undefined
          const asset_quantity = tx.asset_quantity_encrypted
            ? Number(await decrypt(tx.asset_quantity_encrypted, key))
            : null

          transactions.push({
            id: tx.id,
            date: tx.date,
            from_account_id: tx.from_account_id,
            to_account_id: tx.to_account_id,
            fiat_amount,
            asset_quantity
          })
        }

        // Calculate net worth with historical prices and currency conversion
        const { assets, debts, net_worth, composition } = await calculateNetWorth(
          supabase,
          accounts,
          transactions,
          monthEnd,
          primaryCurrency,
          usdToUserCurrency
        )

        // Encrypt all values (plaintext columns have been dropped)
        const payload = {
          user_id: user.id,
          month: monthKey,
          assets_encrypted: await encrypt(String(assets), key),
          debts_encrypted: await encrypt(String(debts), key),
          net_worth_encrypted: await encrypt(String(net_worth), key),
          composition_encrypted: await encrypt(JSON.stringify(composition), key)
        }

        // Insert net worth history (don't overwrite existing client-side snapshots)
        const { error: insertError } = await supabase
          .from('net_worth_history')
          .insert(payload)
          .select()
          .maybeSingle()

        // Ignore duplicate key errors (client already captured it)
        if (insertError && insertError.code !== '23505') {
          throw insertError
        }

        if (insertError?.code === '23505') {
          console.log(`⏭️  Snapshot already exists for user ${user.id} (captured client-side)`)
          continue
        }

        // Update achievements: Calculate growth and update user_stats
        try {
          // Get previous month's snapshot
          const { data: prevSnapshot } = await supabase
            .from('net_worth_history')
            .select('net_worth_encrypted')
            .eq('user_id', user.id)
            .lt('month', monthKey)
            .order('month', { ascending: false })
            .limit(1)
            .maybeSingle()

          if (prevSnapshot?.net_worth_encrypted) {
            // Decrypt previous net worth
            const prevNetWorthStr = await decrypt(prevSnapshot.net_worth_encrypted, key)
            const prevNetWorth = Number(prevNetWorthStr)
            const growth = net_worth - prevNetWorth

            // Update user_stats via RPC
            await supabase.rpc('update_user_stats_net_worth_growth', {
              p_user_id: user.id,
              p_growth: growth,
              p_month: monthKey
            })

            console.log(`📈 Updated growth achievement for user ${user.id}: ${growth}`)
          }
        } catch (achievementError) {
          // Don't fail the snapshot if achievement update fails
          console.warn(`⚠️  Achievement update failed for user ${user.id}:`, achievementError)
        }

        successCount++
        console.log(`✅ Captured net worth for user ${user.id}`)
      } catch (userError) {
        console.error(`❌ Failed for user ${user.id}:`, userError)
        errorCount++
      }
    }

    const result = {
      success: true,
      month: monthKey,
      users_processed: successCount,
      errors: errorCount,
      timestamp: new Date().toISOString()
    }

    console.log('Net worth capture complete:', result)

    return new Response(JSON.stringify(result), {
      status: 200,
      headers: { 'Content-Type': 'application/json' }
    })
  } catch (error) {
    console.error('Net worth capture failed:', error)
    return new Response(JSON.stringify({ 
      error: error.message,
      timestamp: new Date().toISOString()
    }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' }
    })
  }
})
