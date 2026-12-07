/**
 * Backfill Stock Names Script
 *
 * Populates the asset_name field for existing stock accounts by fetching
 * the full company name from Yahoo Finance.
 *
 * Usage:
 *   npx tsx scripts/backfill-stock-names.ts
 *
 * Note: Reads VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY from your shell environment.
 * Make sure they're set before running (e.g., source .env.local)
 */

import { createClient } from '@supabase/supabase-js'

// Read from environment (should be set in your shell)
// Uses service role key to bypass RLS for admin operations
const supabaseUrl = process.env.VITE_SUPABASE_URL
const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY

if (!supabaseUrl || !supabaseKey) {
  console.error('❌ Missing required environment variables:')
  console.error('   - VITE_SUPABASE_URL')
  console.error('   - SUPABASE_SERVICE_ROLE_KEY (from Supabase dashboard > Settings > API)')
  console.error('')
  console.error('💡 Make sure these are set in your environment.')
  console.error('   You can source them from .env.local:')
  console.error('')
  console.error('   PowerShell:')
  console.error('   Get-Content .env.local | ForEach-Object { if($_ -match "^([^=]+)=(.*)$") { [Environment]::SetEnvironmentVariable($matches[1], $matches[2]) } }')
  console.error('')
  process.exit(1)
}

const supabase = createClient(supabaseUrl, supabaseKey)

interface StockQuote {
  symbol: string
  shortName: string
  longName: string
  currency: string
  regularMarketPrice: number
}

/**
 * Fetch stock quote directly from Yahoo Finance API
 * (No CORS issues in Node.js, so we can call directly)
 */
async function getStockQuote(symbol: string): Promise<StockQuote | null> {
  try {
    const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?interval=1d&range=1d`

    const response = await fetch(url, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36'
      }
    })

    if (!response.ok) {
      console.error(`  HTTP ${response.status} for ${symbol}`)
      return null
    }

    const data = await response.json()
    const result = data?.chart?.result?.[0]
    if (!result) return null

    const meta = result.meta
    return {
      symbol: meta.symbol || symbol,
      shortName: meta.shortName || symbol,
      longName: meta.longName || meta.shortName || symbol,
      currency: meta.currency || 'USD',
      regularMarketPrice: meta.regularMarketPrice || 0
    }
  } catch (error) {
    console.error(`  Exception fetching quote for ${symbol}:`, error)
    return null
  }
}

async function backfillStockNames() {
  console.log('🔍 Finding stock accounts without asset_name...\n')

  // Query all stock accounts that have an asset_symbol but no asset_name
  const { data: accounts, error: accountsError } = await supabase
    .from('accounts')
    .select('id, asset_symbol, name')
    .eq('account_type_id', 'stocks')
    .not('asset_symbol', 'is', null)
    .is('asset_name', null)

  if (accountsError) {
    console.error('❌ Failed to fetch accounts:', accountsError)
    process.exit(1)
  }

  if (!accounts || accounts.length === 0) {
    console.log('✅ No stock accounts need backfilling. All accounts already have asset_name set.')
    return
  }

  console.log(`Found ${accounts.length} stock account(s) to backfill\n`)

  let successCount = 0
  let errorCount = 0
  let skippedCount = 0

  // Process accounts one at a time to avoid rate limiting
  for (const account of accounts) {
    const symbol = account.asset_symbol
    console.log(`Processing: ${symbol} (account: "${account.name}")`)

    // Fetch stock name from Yahoo Finance
    const quote = await getStockQuote(symbol)

    if (!quote) {
      console.log(`  ⚠️  Could not fetch quote for ${symbol}, skipping`)
      skippedCount++
      continue
    }

    const stockName = quote.longName || quote.shortName
    console.log(`  Found: "${stockName}"`)

    // Update the account with the stock name
    const { error: updateError } = await supabase
      .from('accounts')
      .update({ asset_name: stockName })
      .eq('id', account.id)

    if (updateError) {
      console.log(`  ❌ Failed to update: ${updateError.message}`)
      errorCount++
    } else {
      console.log(`  ✅ Updated successfully`)
      successCount++
    }

    // Delay to avoid Yahoo Finance rate limiting
    await new Promise(resolve => setTimeout(resolve, 500))
  }

  console.log('\n--- Summary ---')
  console.log(`✅ Successfully updated: ${successCount}`)
  console.log(`⚠️  Skipped (no quote found): ${skippedCount}`)
  console.log(`❌ Errors: ${errorCount}`)
}

// Run the backfill
backfillStockNames()
  .then(() => {
    console.log('\n🎉 Backfill complete!')
    process.exit(0)
  })
  .catch((error) => {
    console.error('\n❌ Backfill failed:', error)
    process.exit(1)
  })
