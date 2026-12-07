import { ref, computed } from 'vue'
import { supabase } from '@/supabase/client'
import { useAccounts } from '@/composables/useAccounts'
import { encryption, type EncryptableField } from '@/utils/encryption'
import { supabaseRequest } from '@/supabase/request'

export type NetWorthRange = '1m' | '3m' | '1y' | 'max'

// Composition breakdown stored in net_worth_history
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

interface NetWorthHistoryRow {
  month: string // ISO date (first day of month)
  assets: number
  debts: number // stored positive value
  net_worth: number
  composition?: NetWorthComposition // Optional: breakdown of net worth
}

export interface NetWorthPoint {
  monthKey: string // YYYY-MM-01
  label: string // e.g., Jan 2025
  assets: number
  debts: number
  netWorth: number
  composition?: NetWorthComposition // Optional: breakdown for future features
}

const monthKey = (d: Date): string => {
  const y = d.getFullYear()
  const m = d.getMonth() + 1
  return `${y}-${String(m).padStart(2, '0')}-01`
}

const startOfMonth = (d: Date): Date => new Date(d.getFullYear(), d.getMonth(), 1)
const addMonths = (d: Date, delta: number): Date => new Date(d.getFullYear(), d.getMonth() + delta, 1)

const monthLabel = (d: Date): string => d.toLocaleString('en-US', { month: 'short', year: 'numeric' })

// Module-level shared state for ALL instances
const sharedLoading = ref(false)
const sharedError = ref<string | null>(null)
const sharedHistory = ref<NetWorthHistoryRow[]>([])
const sharedFirstAccountDate = ref<Date | null>(null)
const sharedBackfillInProgress = ref(false)

// Investment account type categories that need price lookups
const INVESTMENT_CATEGORIES = ['stocks', 'crypto', 'commodities', 'forex']

/**
 * Backfill missing net worth snapshots client-side with full encryption.
 * This replaces the server-side capture_net_worth_month_end procedure.
 *
 * How it works:
 * 1. Find months between first account creation and last month that have no snapshot
 * 2. For each missing month, calculate historical balances by reversing transactions
 * 3. For investment accounts, look up historical prices from price_history_daily
 * 4. Save encrypted snapshots to net_worth_history
 */
/**
 * Capture previous month's net worth with accurate timezone-aware prices
 * Only runs in first 7 days of month for previous month's snapshot
 * Uses waterfall: minute → 10min → hourly → current prices
 */
async function capturePreviousMonthIfMissing(
  userId: string,
  existingMonths: Set<string>,
  firstAccountDate: Date | null
): Promise<NetWorthHistoryRow | null> {
  // Only run in first 7 days of the month
  const now = new Date()
  const dayOfMonth = now.getDate()
  if (dayOfMonth > 7) return null

  // Check if previous month snapshot already exists
  const previousMonth = new Date(now.getFullYear(), now.getMonth() - 1, 1)
  const previousMonthKey = monthKey(previousMonth)
  if (existingMonths.has(previousMonthKey)) return null

  // Don't backfill if no accounts yet
  if (!firstAccountDate) return null
  if (firstAccountDate > previousMonth) return null

  console.log(`[NetWorth] Capturing ${previousMonthKey} snapshot with timezone-aware prices...`)

  try {
    return await calculateMonthEndSnapshot(userId, previousMonth)
  } catch (error) {
    console.error('[NetWorth] Failed to capture previous month snapshot:', error)
    return null
  }
}

/**
 * Calculate month-end net worth snapshot with waterfall price lookup
 */
async function calculateMonthEndSnapshot(
  userId: string,
  targetMonth: Date
): Promise<NetWorthHistoryRow> {
  // Calculate month-end timestamp (last second of month, user's timezone)
  const monthEnd = new Date(targetMonth.getFullYear(), targetMonth.getMonth() + 1, 0, 23, 59, 59)
  const monthEndStr = monthEnd.toISOString().split('T')[0]

  // Get user's primary currency
  const { userPrimaryCurrency } = useAccounts()
  const primaryCurrency = userPrimaryCurrency.value || 'EUR'

  // Fetch historical USD->Primary Currency exchange rate (for converting USD prices)
  let usdToUserCurrency = 1
  if (primaryCurrency !== 'USD') {
    const forexRate = await getHistoricalForexRate('USD', primaryCurrency, monthEnd)
    if (forexRate) {
      usdToUserCurrency = forexRate
      console.log(`[NetWorth] Historical USD/${primaryCurrency} rate: ${usdToUserCurrency}`)
    } else {
      console.warn(`[NetWorth] No historical forex rate for USD/${primaryCurrency}, using 1:1`)
    }
  }

  // Fetch accounts
  type AccountWithType = {
    id: string
    account_type_id: string
    asset_symbol: string | null
    currency_code: string
    current_balance: number
    current_balance_fiat: number
    created_at: string
    account_type: { category: string } | null
  }
  const accountsRaw = await supabaseRequest(
    client => client
      .from('accounts')
      .select('id, account_type_id, asset_symbol, currency_code, current_balance_encrypted, current_balance_fiat_encrypted, created_at, account_type:account_types!account_type_id(category)')
      .eq('user_id', userId)
      .eq('is_active', true),
    { context: 'netWorth.snapshot.accounts', retries: 1 }
  )

  if (!accountsRaw || accountsRaw.length === 0) {
    throw new Error('No accounts found')
  }

  // Decrypt account balances
  const accountsDecrypted = await encryption.decryptBatch(
    accountsRaw as unknown as Record<string, unknown>[],
    ['current_balance', 'current_balance_fiat'],
    userId
  )
  const accounts = accountsDecrypted as unknown as AccountWithType[]

  // Fetch transactions after month-end (to reverse them)
  const transactionsRaw = await supabaseRequest<Array<{
    id: string
    date: string
    from_account_id: string | null
    to_account_id: string | null
    fiat_amount?: number
    asset_quantity?: number | null
    fiat_amount_encrypted?: string
    asset_quantity_encrypted?: string
  }>>(
    client => client
      .from('transactions')
      .select('id, date, from_account_id, to_account_id, fiat_amount_encrypted, asset_quantity_encrypted')
      .eq('user_id', userId)
      .gt('date', monthEndStr)
      .order('date', { ascending: true }),
    { context: 'netWorth.snapshot.transactions', retries: 1 }
  ) || []

  // Decrypt transaction amounts
  const transactions = (transactionsRaw.length > 0
    ? await encryption.decryptBatch(
        transactionsRaw as unknown as Record<string, unknown>[],
        ['fiat_amount', 'asset_quantity'],
        userId
      )
    : []) as Array<{
    id: string
    date: string
    from_account_id: string | null
    to_account_id: string | null
    fiat_amount?: number
    asset_quantity?: number | null
  }>

  // Calculate balances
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
      // For crypto/stocks, use asset_symbol (e.g., "bitcoin", "AAPL")
      const symbol = category === 'commodities' ? account.currency_code : account.asset_symbol
      if (!symbol) {
        console.warn(`[NetWorth] No symbol found for ${category} account ${account.id}`)
        continue
      }
      const price = await getHistoricalPriceWaterfall(symbol, monthEnd)
      if (price == null) {
        // No historical price available - abort snapshot, let cron capture it
        console.log(`[NetWorth] No historical price for ${symbol}, deferring to cron`)
        throw new Error(`No historical price available for ${symbol}`)
      }

      // Convert USD price to user's currency
      const priceInUserCurrency = price * usdToUserCurrency

      // For commodities: balance is in grams, price is per troy ounce
      // Need to convert grams to troy ounces before multiplying
      if (category === 'commodities') {
        const GRAMS_PER_TROY_OUNCE = 31.1035
        const balanceInOz = balance / GRAMS_PER_TROY_OUNCE
        fiatBalance = balanceInOz * priceInUserCurrency
      } else {
        fiatBalance = balance * priceInUserCurrency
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

  const snapshot = {
    month: monthKey(targetMonth),
    assets: Math.round(totalAssets * 100) / 100,
    debts: Math.round(totalDebts * 100) / 100,
    net_worth: Math.round((totalAssets - totalDebts) * 100) / 100,
    composition
  }

  // Save encrypted snapshot
  await saveEncryptedSnapshot(userId, snapshot)

  return snapshot
}

/**
 * Waterfall price lookup: minute → 10min → hourly → current
 */
/**
 * Fetch historical forex exchange rate (e.g., USDEUR for converting USD to EUR)
 */
async function getHistoricalForexRate(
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
  symbol: string,
  timestamp: Date
): Promise<number | null> {
  const timestampISO = timestamp.toISOString()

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
      console.log(`[NetWorth] Using minute price for ${symbol}`)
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
      console.log(`[NetWorth] Using 10-minute price for ${symbol}`)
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
      console.log(`[NetWorth] Using hourly price for ${symbol}`)
      return Number(data.avg)
    }
  } catch (err) {
    // Hourly data not available
  }

  // Fallback: No historical price found
  console.warn(`[NetWorth] No historical price found for ${symbol} at ${timestampISO}`)
  return null
}

/**
 * Save encrypted snapshot to database
 */
async function saveEncryptedSnapshot(
  userId: string,
  snapshot: NetWorthHistoryRow
): Promise<void> {
  const payload: Record<string, unknown> = {
    user_id: userId,
    month: snapshot.month
  }

  // Encrypt all values
  try {
    const key = await encryption.getUserKey(userId)
    payload.assets_encrypted = await encryption.encrypt(String(snapshot.assets), key)
    payload.debts_encrypted = await encryption.encrypt(String(snapshot.debts), key)
    payload.net_worth_encrypted = await encryption.encrypt(String(snapshot.net_worth), key)
    payload.composition_encrypted = await encryption.encrypt(JSON.stringify(snapshot.composition), key)
  } catch (encErr) {
    console.error('[NetWorth] Failed to encrypt snapshot:', encErr)
    throw encErr
  }

  await supabaseRequest(
    client => client
      .from('net_worth_history')
      .insert(payload),
    { context: 'netWorth.snapshot.save', retries: 1 }
  )

  console.log(`[NetWorth] Saved encrypted snapshot for ${snapshot.month}`)

  // Update achievements: Calculate net worth growth client-side (after decryption)
  await updateNetWorthGrowthAchievement(userId, snapshot)
}

/**
 * Calculate net worth growth and update user_stats for achievements
 * This replaces the database trigger that couldn't access encrypted data
 */
async function updateNetWorthGrowthAchievement(
  userId: string,
  newSnapshot: NetWorthHistoryRow
): Promise<void> {
  try {
    // Get all snapshots to find previous month
    const { data: snapshots } = await supabase
      .from('net_worth_history')
      .select('month, net_worth_encrypted')
      .eq('user_id', userId)
      .order('month', { ascending: false })
      .limit(2) // Current and previous month

    if (!snapshots || snapshots.length < 2) {
      // Not enough data to calculate growth
      return
    }

    // Decrypt the previous month's net worth
    const prevEncrypted = snapshots[1].net_worth_encrypted
    if (!prevEncrypted) return

    const key = await encryption.getUserKey(userId)
    const prevNetWorth = Number(await encryption.decrypt(prevEncrypted, key))
    const currentNetWorth = newSnapshot.net_worth

    // Calculate growth
    const growth = currentNetWorth - prevNetWorth

    // Call the database function to update user_stats
    await supabase.rpc('update_user_stats_net_worth_growth', {
      p_user_id: userId,
      p_growth: growth,
      p_month: newSnapshot.month
    })

    console.log(`[NetWorth] Updated achievement: growth ${growth} for ${newSnapshot.month}`)
  } catch (err) {
    // Don't fail the snapshot save if achievement update fails
    console.warn('[NetWorth] Failed to update growth achievement:', err)
  }
}

export const useNetWorth = () => {
  const { accounts, formatCurrency, initialize } = useAccounts()

  // All instances share the same ref objects
  const loading = sharedLoading
  const error = sharedError
  const history = sharedHistory

  // Live values for current month (computed from accounts in primary currency)
  const liveAssets = computed(() => {
    return accounts.value.reduce((sum, a) => sum + Math.max(0, a.current_balance_fiat || 0), 0)
  })
  const liveDebts = computed(() => {
    return accounts.value.reduce((sum, a) => {
      const v = a.current_balance_fiat || 0
      return sum + (v < 0 ? Math.abs(v) : 0)
    }, 0)
  })
  const liveNetWorth = computed(() => liveAssets.value - liveDebts.value)

  const fetchHistory = async () => {
    error.value = null
    try {
      loading.value = true

      // Ensure user is authenticated before fetching
      const { useAuthStore } = await import('@/stores/auth')
      const auth = useAuthStore()
      if (!auth.user) {
        // No user, clear data and return
        sharedHistory.value = []
        sharedFirstAccountDate.value = null
        loading.value = false
        return
      }

      // CRITICAL: Get current user ID and explicitly filter
      const userId = auth.user.id

      const { data, error: fetchError } = await supabase
        .from('net_worth_history')
        .select('month, assets_encrypted, debts_encrypted, net_worth_encrypted, composition_encrypted')
        .eq('user_id', userId)  // EXPLICIT user filter
        .order('month', { ascending: true })

      if (fetchError) throw fetchError

      // Decrypt results
      let rows = data || []
      if (rows.length > 0) {
        try {
          const fieldsToDecrypt: EncryptableField[] = ['assets', 'debts', 'net_worth', 'composition']
          rows = await encryption.decryptBatch(rows as unknown as Record<string, unknown>[], fieldsToDecrypt, userId) as typeof rows
        } catch (decryptErr) {
          console.error('[Encryption] Failed to decrypt net worth history, falling back to plaintext:', decryptErr)
        }
      }

      history.value = rows.map(r => ({
        month: r.month as unknown as string,
        assets: Number((r as any).assets || 0),
        debts: Number((r as any).debts || 0),
        net_worth: Number((r as any).net_worth || 0),
        composition: (r as any).composition as NetWorthComposition | undefined
      }))

      // Fetch first account creation date to filter out phantom data points
      const { useMetadataStore } = await import('@/stores/metadata')
      const metadata = useMetadataStore()
      sharedFirstAccountDate.value = await metadata.getFirstAccountDate()
    } catch (e) {
      error.value = e instanceof Error ? e.message : 'Failed to load net worth history'
      console.error('useNetWorth.fetchHistory', e)
    } finally {
      loading.value = false
    }
  }

  const buildSeries = (range: NetWorthRange): NetWorthPoint[] => {
    // Normalize month string from DB to a stable key 'YYYY-MM-01' without relying on Date parsing
    const normalizeMonthKey = (s: string): string => {
      const raw = String(s || '')
      // Fast path: take first 10 chars if ISO-like, enforce day = '01'
      if (raw.length >= 7) {
        const yyyy = raw.slice(0, 4)
        const mm = raw.slice(5, 7)
        if (/^\d{4}$/.test(yyyy) && /^\d{2}$/.test(mm)) {
          return `${yyyy}-${mm}-01`
        }
      }
      // Fallback to UTC-based monthKey if unexpected format
      return monthKey(new Date(s))
    }

    // Map history rows by normalized month key for quick lookup
    const histMap = new Map<string, NetWorthHistoryRow>()
    history.value.forEach(h => histMap.set(normalizeMonthKey(h.month), h))

    const now = new Date()
    const currentMonthStart = startOfMonth(now)

    let months: Date[] = []
    if (range === '1m') {
      months = [currentMonthStart]
    } else if (range === '3m') {
      months = [addMonths(currentMonthStart, -2), addMonths(currentMonthStart, -1), currentMonthStart]
    } else if (range === '1y') {
      months = Array.from({ length: 12 }, (_, i) => addMonths(currentMonthStart, -(11 - i)))
    } else {
      // max: from earliest history month (if any) to current month
      const earliest = history.value.length > 0
        ? startOfMonth(new Date(history.value[0].month))
        : currentMonthStart
      const diff = (currentMonthStart.getFullYear() - earliest.getFullYear()) * 12 + (currentMonthStart.getMonth() - earliest.getMonth())
      months = Array.from({ length: Math.max(1, diff + 1) }, (_, i) => addMonths(earliest, i))
    }

    // Filter out months before the first account was created to avoid showing phantom data
    if (sharedFirstAccountDate.value) {
      const firstAccountMonthStart = startOfMonth(sharedFirstAccountDate.value)
      months = months.filter(m => m >= firstAccountMonthStart)
    }

    return months.map((m) => {
      const key = monthKey(m)
      if (key === monthKey(currentMonthStart)) {
        return {
          monthKey: key,
          label: monthLabel(m),
          assets: liveAssets.value,
          debts: liveDebts.value,
          netWorth: liveNetWorth.value
          // Note: composition for current month would need to be computed live
          // For now, we don't include it for current month
        }
      }
      const hist = histMap.get(key)
      return {
        monthKey: key,
        label: monthLabel(m),
        assets: hist?.assets ?? 0,
        debts: hist?.debts ?? 0,
        netWorth: hist?.net_worth ?? ((hist?.assets ?? 0) - (hist?.debts ?? 0)),
        composition: hist?.composition
      }
    })
  }

  const sidebarRowsAll = computed<NetWorthPoint[]>(() => {
    // Use max range for the table, append live current month at end
    return buildSeries('max')
  })

  const getChangeVsPrev = (list: NetWorthPoint[], index: number) => {
    if (index === 0) return { abs: 0, pct: 0 }
    const prev = list[index - 1].netWorth
    const curr = list[index].netWorth
    const abs = curr - prev
    const pct = prev !== 0 ? (abs / prev) * 100 : 0
    return { abs, pct }
  }

  const initializeNetWorth = async () => {
    // Ensure base data
    await initialize()
    await fetchHistory()

    // Backfill any missing monthly snapshots (runs in background, doesn't block)
    const { useAuthStore } = await import('@/stores/auth')
    const auth = useAuthStore()
    if (auth.user?.id && sharedFirstAccountDate.value) {
      // Build set of existing months
      const existingMonths = new Set<string>()
      for (const row of history.value) {
        // Normalize to YYYY-MM-01 format
        const raw = String(row.month || '')
        if (raw.length >= 7) {
          existingMonths.add(`${raw.slice(0, 4)}-${raw.slice(5, 7)}-01`)
        }
      }

      // Client-side month-end snapshot (early month only, with price waterfall)
      // Captures accurate timezone-aware snapshots when users login in first week of month
      // Falls back to cron-captured data for inactive users
      capturePreviousMonthIfMissing(auth.user.id, existingMonths, sharedFirstAccountDate.value)
        .then(newSnapshot => {
          if (newSnapshot) {
            // Add new snapshot to history and sort
            history.value = [...history.value, newSnapshot].sort(
              (a, b) => a.month.localeCompare(b.month)
            )
          }
        })
        .catch(() => {}) // Silently ignore errors - cron will capture it
    }
  }

  const reset = () => {
    sharedLoading.value = false
    sharedError.value = null
    sharedHistory.value = []
    sharedFirstAccountDate.value = null
    sharedBackfillInProgress.value = false
  }

  return {
    // state
    loading,
    error,
    history,

    // live ledger
    liveAssets,
    liveDebts,
    liveNetWorth,

    // builders
    buildSeries,
    sidebarRowsAll,
    getChangeVsPrev,

    // helpers
    monthLabel,
    monthKey,
    formatCurrency,

    // init
    initializeNetWorth,
    fetchHistory,
    reset
  }
}

// Export reset function for logout
export const resetNetWorth = () => {
  sharedLoading.value = false
  sharedError.value = null
  sharedHistory.value = []
  sharedFirstAccountDate.value = null
  sharedBackfillInProgress.value = false
}

/**
 * CRITICAL: Clear module-level state before page unload
 * This prevents memory leaks when the page is reloaded.
 */
if (typeof window !== 'undefined') {
  const clearOnUnload = () => {
    resetNetWorth()
  }
  window.addEventListener('beforeunload', clearOnUnload)
  window.addEventListener('pagehide', clearOnUnload)
}

