import { ref } from 'vue'
import { supabaseRequest } from '@/supabase/request'
import { useAuthStore } from '@/stores/auth'
import { usePortfolioMetrics } from '@/composables/usePortfolioMetrics'
import { useAccounts } from '@/composables/useAccounts'
import { priceRepository, getFxMinuteSeries, getFxHourlySeries, getFxDailySeries, getLastPriceBefore } from '@/utils/pricing'
import { getNormalizedRange, type RealtimeRange } from '@/utils/timeRanges'
import { encryption, type EncryptableField } from '@/utils/encryption'
import { currencyService } from '@/services/currencyService'

// Conversion constant for commodities (gold/silver prices are per troy ounce, quantities in grams)
const GRAMS_PER_TROY_OUNCE = 31.1035

// Transaction record for an asset account
export interface AssetTransaction {
  id: string
  date: string
  createdAt?: string // Timestamp with time for precise positioning
  type: 'buy' | 'sell' | 'transfer_in' | 'transfer_out'
  quantity: number
  pricePerUnit: number
  totalFiat: number
  memo?: string
}

// Summary stats for an asset
export interface AssetSummary {
  accountId: string
  name: string
  symbol: string
  assetType: 'stocks' | 'crypto' | 'commodities' | 'forex'
  // Holdings
  quantity: number
  currentPricePerUnit: number
  currentValue: number
  // Avg cost (calculated from transactions)
  avgCostPerUnit: number
  // Unrealized P/L (from sidebar - correctly computed)
  unrealizedPnl: number
  unrealizedPnlPct: number
  // Monthly P/L (for first month = unrealized P/L)
  monthlyPnl: number
  monthlyPnlPct: number
}

// Performance metrics
export interface AssetPerformance {
  daily: number      // % change today
  weekly: number     // % change this week
  monthly: number    // % change this month
  ytd: number        // % change year-to-date
}

// Chart range options
export type AssetChartRange = '1H' | '1D' | '1W' | '1M' | '3M' | '6M' | '1Y' | 'ALL'

// Value history for chart
export interface AssetValueHistory {
  labels: string[]
  values: number[]
  timestamps: number[]  // Raw timestamps for tooltip formatting
}

// Quantity timeline entry (for binary search)
interface QuantityTimelineEntry {
  timestamp: number  // Unix timestamp in ms
  quantity: number   // Cumulative quantity after this transaction
}

export const useAssetDetail = () => {
  const auth = useAuthStore()
  const loading = ref(false)
  const error = ref<string | null>(null)

  /**
   * Fetch transactions for a specific investment account with pagination support
   */
  const getAssetTransactions = async (accountId: string, limit: number = 1000): Promise<AssetTransaction[]> => {
    if (!auth.user) return []

    try {
      loading.value = true
      error.value = null

      const chunkSize = 1000
      const allRows: any[] = []
      let offset = 0
      let hasMore = true

      // Fetch in chunks to handle accounts with many transactions
      while (hasMore && allRows.length < limit) {
        const remaining = limit - allRows.length
        const fetchSize = Math.min(chunkSize, remaining)

        const chunk = await supabaseRequest<any[]>(
          client => client
            .from('transactions')
            .select('id, date, created_at, transaction_type, asset_price, memo_encrypted, from_account_id, to_account_id, amount_encrypted, fiat_amount_encrypted, asset_quantity_encrypted')
            .eq('user_id', auth.user!.id)
            .or(`from_account_id.eq.${accountId},to_account_id.eq.${accountId}`)
            .order('date', { ascending: false })
            .range(offset, offset + fetchSize - 1),
          { context: 'assetDetail.transactions', retries: 1 }
        ) || []

        if (chunk.length === 0) {
          hasMore = false
        } else {
          allRows.push(...chunk)
          // If we got fewer rows than requested, we've reached the end
          hasMore = chunk.length === fetchSize && allRows.length < limit
          offset += fetchSize
        }
      }

      // Decrypt transactions
      let txData = allRows
      if (allRows.length > 0) {
        try {
          const fieldsToDecrypt: EncryptableField[] = ['amount', 'fiat_amount', 'asset_quantity', 'memo']
          txData = await encryption.decryptBatch(
            allRows as unknown as Record<string, unknown>[],
            fieldsToDecrypt,
            auth.user!.id
          ) as unknown as typeof allRows
        } catch (e) {
          console.error('[Encryption] Failed to decrypt asset transactions, falling back to plaintext:', e)
        }
      }

      const transactions: AssetTransaction[] = []

      for (const tx of txData) {
        const isInflow = tx.to_account_id === accountId
        const isOutflow = tx.from_account_id === accountId
        
        // Skip if not related to this account
        if (!isInflow && !isOutflow) continue
        
        // Skip starting balance transactions
        if (tx.transaction_type === 'inflow' && String(tx.memo || '').toLowerCase().includes('starting balance')) continue

        let type: AssetTransaction['type']
        let quantity = Number(tx.asset_quantity || 0)
        let pricePerUnit = Number(tx.asset_price || 0)

        if (tx.transaction_type === 'investment') {
          type = isInflow ? 'buy' : 'sell'
        } else if (tx.transaction_type === 'transfer') {
          type = isInflow ? 'transfer_in' : 'transfer_out'
        } else if (tx.transaction_type === 'inflow') {
          type = 'buy'
        } else if (tx.transaction_type === 'outflow') {
          type = 'sell'
        } else {
          continue
        }

        // For buys, 'amount' has actual fiat spent; for sells, 'fiat_amount' has actual fiat received
        const totalFiat = (type === 'buy' || type === 'transfer_in')
          ? Number(tx.amount || tx.fiat_amount || 0)
          : Number(tx.fiat_amount || tx.amount || 0)

        // Calculate price per unit from actual fiat/quantity to show true cost basis
        if (quantity > 0 && totalFiat > 0) {
          pricePerUnit = totalFiat / quantity
        }

        transactions.push({
          id: tx.id,
          date: tx.date,
          createdAt: tx.created_at, // Include timestamp for precise positioning
          type,
          quantity,
          pricePerUnit,
          totalFiat,
          memo: tx.memo
        })
      }

      return transactions
    } catch (e) {
      console.error('[useAssetDetail] Failed to fetch transactions:', e)
      error.value = 'Failed to load transaction history'
      return []
    } finally {
      loading.value = false
    }
  }

  /**
   * Calculate avg cost per unit from transaction history
   */
  const calculateAvgCost = (transactions: AssetTransaction[]): number => {
    let totalCost = 0
    let totalQuantity = 0
    
    for (const tx of transactions) {
      if (tx.type === 'buy' || tx.type === 'transfer_in') {
        totalCost += tx.totalFiat
        totalQuantity += tx.quantity
      }
    }
    
    return totalQuantity > 0 ? totalCost / totalQuantity : 0
  }

  /**
   * Get summary stats for an asset from the sidebar data
   * Pass transactions to calculate avg cost
   */
  const getAssetSummary = (accountId: string, transactions: AssetTransaction[] = []): AssetSummary | null => {
    const portfolio = usePortfolioMetrics()
    const { accounts, accountTypes } = useAccounts()
    
    // Find the account in sidebar groups
    for (const group of portfolio.sidebarGroups.value) {
      const acc = group.accounts.find(a => a.id === accountId)
      if (acc) {
        // Get account details
        const accountData = accounts.value.find(a => a.id === accountId)
        const accountType = accountTypes.value.find(t => t.id === accountData?.account_type_id)
        
        const symbol = accountData?.asset_symbol || accountData?.currency_code || ''
        const assetType = (accountType?.category || group.category) as AssetSummary['assetType']
        
        // Calculate avg cost from transactions
        const avgCostPerUnit = calculateAvgCost(transactions)
        
        // For first month (or when monthly P/L not computed), use unrealized P/L
        const monthlyPnl = isFinite(acc.monthlyPnlFiat) ? acc.monthlyPnlFiat : acc.profitFiat
        const monthlyPnlPct = isFinite(acc.monthlyPnlPct) ? acc.monthlyPnlPct : acc.profitPct
        
        return {
          accountId,
          name: acc.name,
          symbol: symbol.toUpperCase(),
          assetType,
          // Holdings
          quantity: acc.quantity,
          currentPricePerUnit: acc.quantity > 0 ? acc.fiatValue / acc.quantity : 0,
          currentValue: acc.fiatValue,
          // Avg cost from transactions
          avgCostPerUnit,
          // Unrealized P/L (from sidebar - correctly computed)
          unrealizedPnl: acc.profitFiat,
          unrealizedPnlPct: acc.profitPct,
          // Monthly P/L (fallback to unrealized for first month)
          monthlyPnl,
          monthlyPnlPct
        }
      }
    }
    
    return null
  }

  /**
   * Calculate performance metrics for an asset using price history
   */
  const getAssetPerformance = async (accountId: string): Promise<AssetPerformance> => {
    const summary = getAssetSummary(accountId)
    if (!summary || !summary.symbol) {
      return { daily: 0, weekly: 0, monthly: 0, ytd: 0 }
    }

    try {
      const now = new Date()
      const today = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()))
      const yesterday = new Date(today.getTime() - 24 * 60 * 60 * 1000)
      const weekAgo = new Date(today.getTime() - 7 * 24 * 60 * 60 * 1000)
      const monthAgo = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, now.getUTCDate()))
      const yearStart = new Date(Date.UTC(now.getUTCFullYear(), 0, 1))

      // Determine asset type for price lookup
      let priceType: 'stock' | 'crypto' | 'commodity' | 'forex'
      let symbol = summary.symbol
      
      switch (summary.assetType) {
        case 'stocks':
          priceType = 'stock'
          break
        case 'crypto':
          priceType = 'crypto'
          break
        case 'commodities':
          priceType = 'commodity'
          break
        case 'forex':
          priceType = 'forex'
          symbol = `${symbol}USD`
          break
        default:
          return { daily: 0, weekly: 0, monthly: 0, ytd: 0 }
      }

      // Fetch price history
      const fromIso = yearStart.toISOString()
      const toIso = now.toISOString()
      
      const priceRows = await priceRepository.loadDaily(priceType, symbol, fromIso, toIso)
      
      if (!priceRows || priceRows.length === 0) {
        return { daily: 0, weekly: 0, monthly: 0, ytd: 0 }
      }

      // Build price map by date
      const priceByDate = new Map<string, number>()
      for (const row of priceRows) {
        const dateKey = new Date(row.bucket).toISOString().split('T')[0]
        priceByDate.set(dateKey, Number(row.avg))
      }

      // Get current price (most recent)
      const currentPrice = summary.currentPricePerUnit

      // Helper to find nearest price
      const getPriceNear = (date: Date, maxDaysBack: number = 5): number | null => {
        for (let i = 0; i <= maxDaysBack; i++) {
          const checkDate = new Date(date.getTime() - i * 24 * 60 * 60 * 1000)
          const key = checkDate.toISOString().split('T')[0]
          const price = priceByDate.get(key)
          if (price && price > 0) return price
        }
        return null
      }

      // Calculate returns
      const yesterdayPrice = getPriceNear(yesterday)
      const weekAgoPrice = getPriceNear(weekAgo)
      const monthAgoPrice = getPriceNear(monthAgo)
      const yearStartPrice = getPriceNear(yearStart, 10)

      const calcReturn = (oldPrice: number | null): number => {
        if (!oldPrice || oldPrice <= 0 || !currentPrice) return 0
        return (currentPrice - oldPrice) / oldPrice
      }

      return {
        daily: calcReturn(yesterdayPrice),
        weekly: calcReturn(weekAgoPrice),
        monthly: calcReturn(monthAgoPrice),
        ytd: calcReturn(yearStartPrice)
      }
    } catch (e) {
      console.error('[useAssetDetail] Failed to calculate performance:', e)
      return { daily: 0, weekly: 0, monthly: 0, ytd: 0 }
    }
  }

  /**
   * Build a quantity timeline from transactions for efficient lookup
   * Returns sorted array of { timestamp, quantity } entries
   */
  const buildQuantityTimeline = (transactions: AssetTransaction[]): QuantityTimelineEntry[] => {
    // Sort transactions by timestamp ascending (use created_at if available for precision)
    const sorted = [...transactions].sort((a, b) => {
      const aTime = a.createdAt ? new Date(a.createdAt).getTime() : new Date(a.date).getTime()
      const bTime = b.createdAt ? new Date(b.createdAt).getTime() : new Date(b.date).getTime()
      return aTime - bTime
    })
    
    const timeline: QuantityTimelineEntry[] = []
    let cumulativeQty = 0
    
    for (const tx of sorted) {
      // Use created_at for precise timestamp, fallback to date at noon to avoid midnight issues
      const timestamp = tx.createdAt 
        ? new Date(tx.createdAt).getTime()
        : new Date(tx.date + 'T12:00:00').getTime()
      
      if (tx.type === 'buy' || tx.type === 'transfer_in') {
        cumulativeQty += tx.quantity
      } else if (tx.type === 'sell' || tx.type === 'transfer_out') {
        cumulativeQty -= tx.quantity
      }
      
      timeline.push({ timestamp, quantity: Math.max(0, cumulativeQty) })
    }
    
    return timeline
  }

  /**
   * Binary search to find quantity at a given timestamp
   * Returns quantity held at or before the given timestamp
   */
  const getQuantityAtTime = (timeline: QuantityTimelineEntry[], timestamp: number): number => {
    if (timeline.length === 0) return 0
    
    // If before first transaction, quantity is 0
    if (timestamp < timeline[0].timestamp) return 0
    
    // Binary search for the latest entry <= timestamp
    let left = 0
    let right = timeline.length - 1
    let result = 0
    
    while (left <= right) {
      const mid = Math.floor((left + right) / 2)
      if (timeline[mid].timestamp <= timestamp) {
        result = timeline[mid].quantity
        left = mid + 1
      } else {
        right = mid - 1
      }
    }
    
    return result
  }

  /**
   * Get historical value data for charting
   * Calculates (price × quantity) at each time point, accounting for quantity changes
   * Handles currency conversion and commodity unit conversion
   */
  const getAssetValueHistory = async (
    accountId: string,
    transactions: AssetTransaction[],
    range: AssetChartRange
  ): Promise<AssetValueHistory> => {
    const { accounts, accountTypes, userPrimaryCurrency } = useAccounts()
    
    // Get account details
    const accountData = accounts.value.find(a => a.id === accountId)
    if (!accountData) {
      return { labels: [], values: [], timestamps: [] }
    }
    
    const accountType = accountTypes.value.find(t => t.id === accountData.account_type_id)
    const category = accountType?.category
    
    // Determine symbol based on asset type (matching usePortfolio logic)
    // - stocks: asset_symbol (e.g., IWDA.L)
    // - crypto: asset_symbol contains CoinGecko ID (e.g., bitcoin, ethereum)
    // - commodities: currency_code contains ticker (e.g., XAU), asset_symbol has ID (e.g., gold)
    // - forex: currency_code (e.g., EUR)
    let priceType: 'stock' | 'crypto' | 'commodity' | 'forex'
    let priceSymbol: string
    
    switch (category) {
      case 'stocks':
        priceType = 'stock'
        priceSymbol = accountData.asset_symbol || ''
        break
      case 'crypto':
        priceType = 'crypto'
        priceSymbol = accountData.asset_symbol || '' // CoinGecko ID
        break
      case 'commodities':
        priceType = 'commodity'
        priceSymbol = accountData.currency_code || '' // XAU, XAG, etc.
        break
      case 'forex':
        priceType = 'forex'
        const forexCurrency = String(accountData.currency_code || '').toUpperCase()
        // For forex, we need to construct the pair correctly
        // If the account currency is USD, we need USDEUR (or USD{target}) to convert to target
        // If the account currency is not USD, we use {currency}USD to get rate vs USD
        // Then we'll convert from USD to target currency using FX rates
        if (forexCurrency === 'USD') {
          // For USD accounts, we'll use USD as the source currency and convert via FX
          // The price symbol will be empty/null and we'll handle it specially
          priceSymbol = '' // Will be handled in FX conversion logic
        } else {
          priceSymbol = `${forexCurrency}USD`
        }
        break
      default:
        return { labels: [], values: [], timestamps: [] }
    }
    
    // Special handling for USD forex accounts
    const isUsdForex = category === 'forex' && String(accountData.currency_code || '').toUpperCase() === 'USD'
    
    // For USD forex accounts, priceSymbol will be empty but we'll handle it via FX conversion
    // For other assets, we need a valid priceSymbol
    if (!priceSymbol && !isUsdForex) {
      return { labels: [], values: [], timestamps: [] }
    }
    
    // Build quantity timeline
    const quantityTimeline = buildQuantityTimeline(transactions)
    
    // Map AssetChartRange to RealtimeRange for getNormalizedRange
    const mapToRealtimeRange = (r: AssetChartRange): RealtimeRange => {
      if (r === 'ALL') return 'All-time'
      return r as RealtimeRange
    }
    
    // Use getNormalizedRange for proper time boundaries (matching real-time chart)
    const realtimeRange = mapToRealtimeRange(range)
    const { from: normalizedFrom, fromIso, toIso, resolution } = getNormalizedRange(realtimeRange)
    
    // For all ranges, override with first transaction date if it's within the range
    // This prevents fetching price data before the asset existed (which would all be zeros)
    let actualFromIso = fromIso
    if (transactions.length > 0) {
      // Sort transactions by timestamp (use created_at if available for precision)
      const sortedTxs = [...transactions].sort((a, b) => {
        const aTime = a.createdAt ? new Date(a.createdAt).getTime() : new Date(a.date + 'T12:00:00').getTime()
        const bTime = b.createdAt ? new Date(b.createdAt).getTime() : new Date(b.date + 'T12:00:00').getTime()
        return aTime - bTime
      })
      const firstBuyTx = sortedTxs.find(tx => tx.type === 'buy' || tx.type === 'transfer_in')
      
      if (firstBuyTx) {
        // Use created_at for precise timestamp, fallback to date at noon to avoid midnight issues
        const firstTxDate = firstBuyTx.createdAt 
          ? new Date(firstBuyTx.createdAt)
          : new Date(firstBuyTx.date + 'T12:00:00')
        const firstTxTimestamp = firstTxDate.getTime()
        const rangeStartTimestamp = normalizedFrom.getTime()
        
        // If first transaction is within the requested range, start from transaction timestamp
        // This ensures we only fetch price data from when the asset actually existed
        if (firstTxTimestamp >= rangeStartTimestamp && firstTxTimestamp <= new Date(toIso).getTime()) {
          actualFromIso = firstTxDate.toISOString()
        } else if (firstTxTimestamp > new Date(toIso).getTime()) {
          // Transaction is after the range end - no data to show
          return { labels: [], values: [], timestamps: [] }
        }
        // If firstTxTimestamp < rangeStartTimestamp, use the range start (transaction was before range)
      }
    }
    
    try {
      // Fetch price data based on resolution (matching real-time chart data granularity)
      let priceRows: Array<{ bucket: string; avg: number; currency?: string }> = []
      
      // Special handling for USD forex accounts: USD is always 1.0, we just need FX conversion
      if (isUsdForex) {
        // For USD accounts, the "price" is always 1.0 (1 USD = 1 USD)
        // We'll create synthetic price rows with value 1.0 for each time bucket
        // The actual conversion to target currency happens via FX rates below
        const fromDate = new Date(actualFromIso)
        const toDate = new Date(toIso)
        
        // Generate synthetic price rows based on resolution
        const buckets: string[] = []
        let current = new Date(fromDate)
        
        while (current <= toDate) {
          buckets.push(current.toISOString())
          
          // Increment based on resolution
          switch (resolution) {
            case '1m':
              current = new Date(current.getTime() + 60 * 1000)
              break
            case '10m':
              current = new Date(current.getTime() + 10 * 60 * 1000)
              break
            case '1h':
              current = new Date(current.getTime() + 60 * 60 * 1000)
              break
            case '4h':
              current = new Date(current.getTime() + 4 * 60 * 60 * 1000)
              break
            case '1d':
            case '1w':
            default:
              current = new Date(current.getTime() + 24 * 60 * 60 * 1000)
              break
          }
        }
        
        // Create price rows with value 1.0 (1 USD = 1 USD)
        priceRows = buckets.map(bucket => ({ bucket, avg: 1.0 }))
      } else {
        // Normal asset: fetch price data from database
        switch (resolution) {
          case '1m':
            // 1H range - minute-level data
            priceRows = await priceRepository.loadMinute(priceType, priceSymbol, actualFromIso, toIso)
            break
          case '10m':
            // 1D (24H) range - 10-minute-level data
            priceRows = await priceRepository.loadTenMinute(priceType, priceSymbol, actualFromIso, toIso)
            break
          case '1h':
            // 1W range - hourly data
            priceRows = await priceRepository.loadHourly(priceType, priceSymbol, actualFromIso, toIso)
            break
          case '4h':
            // 1M range - use hourly data (4h aggregation happens client-side if needed)
            priceRows = await priceRepository.loadHourly(priceType, priceSymbol, actualFromIso, toIso)
            break
          case '1d':
          case '1w':
            // 3M, 6M, 1Y, ALL ranges - daily data
            priceRows = await priceRepository.loadDaily(priceType, priceSymbol, actualFromIso, toIso)
            break
          default:
            priceRows = await priceRepository.loadDaily(priceType, priceSymbol, actualFromIso, toIso)
        }
      }
      
      // Fallback: if no price data from the primary table (e.g. stocks after market close
      // where minute/10min/hourly data may be purged or nonexistent), try longer-lived tables
      // to get at least one price point that can be forward-filled across the chart.
      if (!priceRows || priceRows.length === 0) {
        const fallbackTables: Array<'price_history_hourly' | 'price_history_daily'> =
          resolution === '1d' || resolution === '1w'
            ? ['price_history_daily']
            : ['price_history_hourly', 'price_history_daily']

        for (const fbTable of fallbackTables) {
          const fbResult = await getLastPriceBefore(fbTable, priceType, priceSymbol, toIso)
          if (fbResult && Number(fbResult.avg) > 0) {
            priceRows = [{ bucket: fbResult.bucket, avg: fbResult.avg, currency: fbResult.currency }]
            break
          }
        }

        if (!priceRows || priceRows.length === 0) {
          return { labels: [], values: [], timestamps: [] }
        }
      }

      // Sort by timestamp
      priceRows.sort((a, b) => new Date(a.bucket).getTime() - new Date(b.bucket).getTime())
      
      // Determine source currency and whether we need FX conversion
      const targetCurrency = userPrimaryCurrency.value || 'EUR'
      let sourceCurrency = 'USD' // Default for crypto, commodities
      
      // For forex accounts, source currency is the account's currency_code
      if (category === 'forex') {
        sourceCurrency = String(accountData.currency_code || 'USD').toUpperCase()
      } else if (category === 'stocks') {
        // For stocks, first try to get currency from the fetched price rows
        // This ensures we use the currency that matches the actual price data
        const currencyFromRows = priceRows.find(r => r.currency)?.currency
        if (currencyFromRows) {
          sourceCurrency = String(currencyFromRows).toUpperCase()
        } else {
          // Fallback: get the currency from a separate daily price lookup
          // Stock prices have their own currency (GBP for .L stocks, USD for US stocks, etc.)
          const today = new Date()
          const todayIso = today.toISOString()
          const weekAgoIso = new Date(today.getTime() - 7 * 24 * 60 * 60 * 1000).toISOString()
          
          const dailyRows = await priceRepository.loadDaily('stock', priceSymbol, weekAgoIso, todayIso) as any[]
          if (dailyRows && dailyRows.length > 0) {
            // The daily price rows include currency info
            sourceCurrency = dailyRows[0]?.currency || 'USD'
          }
        }
      } else if (category === 'crypto' || category === 'commodities') {
        // For crypto and commodities, check if price rows have currency info
        const currencyFromRows = priceRows.find(r => r.currency)?.currency
        if (currencyFromRows) {
          sourceCurrency = String(currencyFromRows).toUpperCase()
        }
        // Otherwise use default 'USD'
      }
      
      // Fetch FX rates if source != target
      let fxMap: Map<number, number> = new Map()
      const needsFxConversion = sourceCurrency !== targetCurrency
      
      if (needsFxConversion) {
        // Fetch appropriate FX series based on resolution (matching price data granularity)
        switch (resolution) {
          case '1m':
          case '10m':
            // Minute-level FX for short-term ranges
            fxMap = await getFxMinuteSeries(sourceCurrency, targetCurrency, actualFromIso, toIso)
            break
          case '1h':
          case '4h':
            // Hourly FX for medium-term ranges
            fxMap = await getFxHourlySeries(sourceCurrency, targetCurrency, actualFromIso, toIso)
            break
          case '1d':
          case '1w':
          default:
            // Daily FX for long-term ranges
            fxMap = await getFxDailySeries(sourceCurrency, targetCurrency, actualFromIso, toIso)
        }
      }
      
      // Fallback FX rate: if no historical FX data available, use current live rate
      // This prevents dramatic value drops when historical data is unavailable (e.g., cache miss, cron gaps)
      let fallbackFxRate = 1
      if (needsFxConversion && fxMap.size === 0) {
        try {
          // Convert 1 unit at current live rate to get the conversion factor
          const converted = await currencyService.convertCurrency(1, sourceCurrency, targetCurrency)
          fallbackFxRate = converted
          console.warn(
            `[useAssetDetail] No historical FX data for ${sourceCurrency}->${targetCurrency} in range ${actualFromIso} to ${toIso}. ` +
            `Using current live rate: ${fallbackFxRate.toFixed(4)}`
          )
        } catch (error) {
          console.error(`[useAssetDetail] Failed to fetch fallback FX rate for ${sourceCurrency}->${targetCurrency}:`, error)
          // Last resort: use rate of 1 (no conversion)
          fallbackFxRate = 1
        }
      }
      
      // Helper to find nearest FX rate
      const getNearestFxRate = (timestamp: number): number => {
        if (!needsFxConversion) return 1
        if (fxMap.size === 0) return fallbackFxRate
        
        // Find the closest timestamp in the map
        let closestTs = 0
        let closestDiff = Infinity
        for (const ts of fxMap.keys()) {
          const diff = Math.abs(ts - timestamp)
          if (diff < closestDiff) {
            closestDiff = diff
            closestTs = ts
          }
        }
        return fxMap.get(closestTs) || fallbackFxRate
      }
      
      // Build labels, values, and timestamps
      const labels: string[] = []
      const values: number[] = []
      const timestamps: number[] = []
      
      for (const row of priceRows) {
        const timestamp = new Date(row.bucket).getTime()
        const rawPrice = Number(row.avg)
        let price = rawPrice
        
        // For commodities, convert from price per troy ounce to price per gram
        if (category === 'commodities') {
          price = price / GRAMS_PER_TROY_OUNCE
        }
        
        // Apply currency conversion
        let fxRate = 1
        if (needsFxConversion) {
          fxRate = getNearestFxRate(timestamp)
          price = price * fxRate
        }
        
        // Get quantity at this time point
        const quantity = getQuantityAtTime(quantityTimeline, timestamp)
        
        // Calculate value
        const value = price * quantity
        
        // Format label based on resolution (matching real-time chart)
        const date = new Date(row.bucket)
        let label: string
        
        switch (resolution) {
          case '1m':
          case '10m':
            // Short-term: show time only
            label = date.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' })
            break
          case '1h':
            // 1W: show weekday + hour
            label = date.toLocaleDateString('en-US', { weekday: 'short', hour: '2-digit' })
            break
          case '4h':
            // 1M: show month + day
            label = date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
            break
          case '1d':
          case '1w':
          default:
            // Long-term: show month + day + year
            label = date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: '2-digit' })
        }
        
        labels.push(label)
        values.push(value)
        timestamps.push(timestamp)
      }
      
      // Filter out leading zero values (before account had any holdings)
      // Find the first non-zero value index
      let firstNonZeroIndex = 0
      for (let i = 0; i < values.length; i++) {
        if (values[i] > 0) {
          firstNonZeroIndex = i
          break
        }
      }
      
      // Slice to remove leading zeros
      let finalLabels = firstNonZeroIndex > 0 ? labels.slice(firstNonZeroIndex) : labels
      let finalValues = firstNonZeroIndex > 0 ? values.slice(firstNonZeroIndex) : values
      let finalTimestamps = firstNonZeroIndex > 0 ? timestamps.slice(firstNonZeroIndex) : timestamps
      
      // Sort transactions by timestamp for processing
      const sortedTxs = [...transactions].sort((a, b) => {
        const aTime = a.createdAt ? new Date(a.createdAt).getTime() : new Date(a.date + 'T12:00:00').getTime()
        const bTime = b.createdAt ? new Date(b.createdAt).getTime() : new Date(b.date + 'T12:00:00').getTime()
        return aTime - bTime
      })
      
      // Get the range start and end times
      const rangeStartTimestamp = new Date(actualFromIso).getTime()
      const rangeEndTimestamp = new Date(toIso).getTime()
      
      // OPTION 3: Anchor first value to transaction-based cost basis
      // Find the first buy transaction and use its cost as the baseline
      // This ensures consistency across all resolutions
      // BUT only if the transaction falls within the selected time range
      const firstBuyTx = sortedTxs.find(tx => tx.type === 'buy' || tx.type === 'transfer_in')
      
      if (firstBuyTx && finalValues.length > 0) {
        // Use created_at for precise timestamp, fallback to date at noon
        const firstTxTimestamp = firstBuyTx.createdAt
          ? new Date(firstBuyTx.createdAt).getTime()
          : new Date(firstBuyTx.date + 'T12:00:00').getTime()
        
        // Only anchor to transaction if it falls within the selected time range
        // Otherwise, let the chart show the natural market value data
        if (firstTxTimestamp >= rangeStartTimestamp && firstTxTimestamp <= rangeEndTimestamp) {
          // Get the cost basis at the first transaction
          // This is what the user actually paid, converted to their primary currency
          const firstTxValue = firstBuyTx.totalFiat
          
          // Format label for the first transaction point (use created_at if available)
          const firstTxDate = firstBuyTx.createdAt 
            ? new Date(firstBuyTx.createdAt)
            : new Date(firstBuyTx.date + 'T12:00:00')
          let firstTxLabel: string
          switch (resolution) {
            case '1m':
            case '10m':
              firstTxLabel = firstTxDate.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' })
              break
            case '1h':
              firstTxLabel = firstTxDate.toLocaleDateString('en-US', { weekday: 'short', hour: '2-digit' })
              break
            case '4h':
              firstTxLabel = firstTxDate.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
              break
            case '1d':
            case '1w':
            default:
              firstTxLabel = firstTxDate.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: '2-digit' })
          }
          
          // If the first transaction is before our first price data point (but still within range),
          // prepend it to the arrays
          if (firstTxTimestamp < finalTimestamps[0]) {
            finalLabels = [firstTxLabel, ...finalLabels]
            finalValues = [firstTxValue, ...finalValues]
            finalTimestamps = [firstTxTimestamp, ...finalTimestamps]
          } else {
            // Replace the first value with the transaction-based cost basis
            // This ensures the "start" of the chart represents actual cost paid
            finalValues[0] = firstTxValue
            finalLabels[0] = firstTxLabel
            finalTimestamps[0] = firstTxTimestamp
          }
        }
        // If transaction is before the range, don't modify the data - 
        // let it show the natural market value for this time period
      }
      
      // Insert transaction points for all buy/sell events at their precise timestamps
      // This ensures drops/spikes appear at the correct time, not rounded to price data buckets
      const transactionPoints: Array<{ timestamp: number; value: number; label: string }> = []
      
      // Helper function to find nearest price using binary search (priceRows is already sorted)
      const findNearestPrice = (targetTimestamp: number): { bucket: string; avg: number } | null => {
        if (priceRows.length === 0) return null
        
        // Binary search for the closest price point
        let left = 0
        let right = priceRows.length - 1
        let closest = priceRows[0]
        let closestDiff = Math.abs(new Date(priceRows[0].bucket).getTime() - targetTimestamp)
        
        while (left <= right) {
          const mid = Math.floor((left + right) / 2)
          const midTime = new Date(priceRows[mid].bucket).getTime()
          const diff = Math.abs(midTime - targetTimestamp)
          
          if (diff < closestDiff) {
            closestDiff = diff
            closest = priceRows[mid]
          }
          
          if (midTime < targetTimestamp) {
            left = mid + 1
          } else {
            right = mid - 1
          }
        }
        
        return closest
      }
      
      for (const tx of sortedTxs) {
        // Use created_at for precise timestamp, fallback to date at noon
        const txTimestamp = tx.createdAt
          ? new Date(tx.createdAt).getTime()
          : new Date(tx.date + 'T12:00:00').getTime()
        
        // Only include transactions within the range
        if (txTimestamp < rangeStartTimestamp || txTimestamp > rangeEndTimestamp) {
          continue
        }
        
        // Get quantity after this transaction
        const quantityAfter = getQuantityAtTime(quantityTimeline, txTimestamp)
        
        // Get price at transaction time using binary search
        let priceAtTx = 0
        const nearestPriceRow = findNearestPrice(txTimestamp)
        
        if (nearestPriceRow) {
          priceAtTx = Number(nearestPriceRow.avg)
          
          // For commodities, convert from price per troy ounce to price per gram
          if (category === 'commodities') {
            priceAtTx = priceAtTx / GRAMS_PER_TROY_OUNCE
          }
          
          // Apply currency conversion if needed
          if (needsFxConversion) {
            const fxRate = getNearestFxRate(txTimestamp)
            priceAtTx = priceAtTx * fxRate
          }
        }
        
        // Calculate value at transaction time
        const valueAtTx = priceAtTx * quantityAfter
        
        // Format label based on resolution
        const txDate = tx.createdAt ? new Date(tx.createdAt) : new Date(tx.date + 'T12:00:00')
        let txLabel: string
        switch (resolution) {
          case '1m':
          case '10m':
            txLabel = txDate.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' })
            break
          case '1h':
            txLabel = txDate.toLocaleDateString('en-US', { weekday: 'short', hour: '2-digit' })
            break
          case '4h':
            txLabel = txDate.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
            break
          case '1d':
          case '1w':
          default:
            txLabel = txDate.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: '2-digit' })
        }
        
        transactionPoints.push({ timestamp: txTimestamp, value: valueAtTx, label: txLabel })
      }
      
      // Merge transaction points into chart data, maintaining chronological order
      if (transactionPoints.length > 0) {
        const merged: Array<{ timestamp: number; value: number; label: string }> = []
        let priceIdx = 0
        let txIdx = 0
        
        while (priceIdx < finalTimestamps.length || txIdx < transactionPoints.length) {
          const priceTime = priceIdx < finalTimestamps.length ? finalTimestamps[priceIdx] : Infinity
          const txTime = txIdx < transactionPoints.length ? transactionPoints[txIdx].timestamp : Infinity
          
          if (priceTime <= txTime) {
            merged.push({
              timestamp: finalTimestamps[priceIdx],
              value: finalValues[priceIdx],
              label: finalLabels[priceIdx]
            })
            priceIdx++
          } else {
            merged.push(transactionPoints[txIdx])
            txIdx++
          }
        }
        
        finalLabels = merged.map(m => m.label)
        finalValues = merged.map(m => m.value)
        finalTimestamps = merged.map(m => m.timestamp)
      }
      
      // Forward-fill: if there's a gap between the last data point and now (e.g. stocks
      // on weekends where market is closed), insert intermediate points at the chart's
      // resolution to create a flat line instead of a visual jump.
      const now = new Date()
      const nowTimestamp = now.getTime()

      if (finalTimestamps.length > 0) {
        const lastTs = finalTimestamps[finalTimestamps.length - 1]
        const lastVal = finalValues[finalValues.length - 1]

        // Determine step size in ms for the current resolution
        const stepMs = resolution === '1m' ? 60_000
          : resolution === '10m' ? 600_000
          : resolution === '1h' ? 3_600_000
          : resolution === '4h' ? 14_400_000
          : 86_400_000 // 1d/1w

        // Only forward-fill if the gap is larger than 2 steps (avoids adding noise)
        if (lastVal > 0 && (nowTimestamp - lastTs) > stepMs * 2) {
          let fillTs = lastTs + stepMs
          while (fillTs < nowTimestamp) {
            const fillDate = new Date(fillTs)
            let fillLabel: string
            switch (resolution) {
              case '1m':
              case '10m':
                fillLabel = fillDate.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' })
                break
              case '1h':
                fillLabel = fillDate.toLocaleDateString('en-US', { weekday: 'short', hour: '2-digit' })
                break
              case '4h':
                fillLabel = fillDate.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
                break
              default:
                fillLabel = fillDate.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: '2-digit' })
            }
            finalLabels.push(fillLabel)
            finalValues.push(lastVal)
            finalTimestamps.push(fillTs)
            fillTs += stepMs
          }
        }
      }

      // Append current live value as the final data point
      // This ensures the chart always ends at "now" with the current value

      // Only append if the last data point is older than now
      if (finalTimestamps.length > 0 && finalTimestamps[finalTimestamps.length - 1] < nowTimestamp) {
        // Get current value from the account's current_balance_fiat (live value)
        let currentFiat = Number(accountData.current_balance_fiat || 0)

        // If live value is nearly equal to the last point (< 0.1% diff),
        // skip appending -- it's redundant and causes bezier curve artifacts
        const lastVal = finalValues[finalValues.length - 1]
        if (lastVal > 0 && currentFiat > 0 && Math.abs(currentFiat - lastVal) / lastVal < 0.001) {
          // Don't append -- forward-filled line already covers this
        } else if (currentFiat > 0) {
          // Format label for "now" based on resolution
          let nowLabel: string
          switch (resolution) {
            case '1m':
            case '10m':
              nowLabel = now.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' })
              break
            case '1h':
              nowLabel = now.toLocaleDateString('en-US', { weekday: 'short', hour: '2-digit' })
              break
            case '4h':
              nowLabel = now.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
              break
            case '1d':
            case '1w':
            default:
              nowLabel = now.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: '2-digit' })
          }
          
          finalLabels.push(nowLabel)
          finalValues.push(currentFiat)
          finalTimestamps.push(nowTimestamp)
        }
      }
      
      return { labels: finalLabels, values: finalValues, timestamps: finalTimestamps }
    } catch (e) {
      console.error('[useAssetDetail] Failed to fetch value history:', e)
      return { labels: [], values: [], timestamps: [] }
    }
  }

  return {
    loading,
    error,
    getAssetTransactions,
    getAssetSummary,
    getAssetPerformance,
    getAssetValueHistory
  }
}

