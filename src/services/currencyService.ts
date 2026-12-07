// Currency conversion service for handling multi-currency scenarios
// Converts prices from API currencies (USD, EUR, etc.) to user's primary currency

import { TIME } from '@/constants'
import { supabaseRequest } from '@/supabase/request'

interface ExchangeRate {
  rate: number
  lastUpdated: number
  fromCurrency: string
  toCurrency: string
}

export class CurrencyService {
  private static instance: CurrencyService
  private rateCache = new Map<string, ExchangeRate>()
  private inFlight = new Map<string, Promise<number | null>>()
  private fxMemoryCache = new Map<string, { rate: number; ts: number }>() // short TTL cache to reduce Supabase hits
  private supportedCurrenciesCache: Array<{code: string, name: string}> | null = null
  private supportedCurrenciesCacheTime = 0
  private readonly CACHE_DURATION = TIME.FIVE_MINUTES
  private readonly CURRENCIES_CACHE_DURATION = TIME.DAY

  // Free APIs we can try (in order of preference)
  private readonly APIs = [
    {
      name: 'exchangerate-api',
      url: (base: string) => `https://api.exchangerate-api.com/v4/latest/${base}`,
      transform: (data: any) => ({ success: true, rates: data.rates, base: data.base, date: data.date })
    },
    {
      name: 'fixer-free',
      url: (base: string) => `https://api.fixer.io/latest?base=${base}`,
      transform: (data: any) => ({ success: data.success, rates: data.rates, base: data.base, date: data.date })
    }
  ]

  static getInstance(): CurrencyService {
    if (!CurrencyService.instance) {
      CurrencyService.instance = new CurrencyService()
    }
    return CurrencyService.instance
  }

  private getCacheKey(fromCurrency: string, toCurrency: string): string {
    return `${fromCurrency}-${toCurrency}`
  }

  private isCacheValid(exchangeRate: ExchangeRate): boolean {
    const now = Date.now()
    return (now - exchangeRate.lastUpdated) < this.CACHE_DURATION
  }

  async convertCurrency(amount: number, fromCurrency: string, toCurrency: string): Promise<number> {
    // If same currency, no conversion needed
    if (fromCurrency === toCurrency) {
      return amount
    }

    const cacheKey = this.getCacheKey(fromCurrency, toCurrency)
    const cachedRate = this.rateCache.get(cacheKey)

    // Use cached rate if valid
    if (cachedRate && this.isCacheValid(cachedRate)) {
      return amount * cachedRate.rate
    }

    try {
      // First: try in-flight dedupe
      if (this.inFlight.has(cacheKey)) {
        const r = await this.inFlight.get(cacheKey)!
        if (r != null) return amount * r
      }

      // Second: short-lived memory cache (60s)
      const short = this.fxMemoryCache.get(cacheKey)
      const now = Date.now()
      if (short && now - short.ts < 60_000) {
        return amount * short.rate
      }

      // Third: Supabase price_cache (forex) to avoid external calls
      const supabasePromise = this.fetchExchangeRateFromSupabase(fromCurrency, toCurrency)
      this.inFlight.set(cacheKey, supabasePromise)
      let rate = await supabasePromise
      if (rate == null) {
        // Fallback to external APIs only if Supabase lacks rate
        const apiPromise = this.fetchExchangeRate(fromCurrency, toCurrency)
        this.inFlight.set(cacheKey, apiPromise)
        rate = await apiPromise
      }
      this.inFlight.delete(cacheKey)
      
      // Cache the rate
      this.rateCache.set(cacheKey, {
        rate: rate!,
        lastUpdated: Date.now(),
        fromCurrency,
        toCurrency
      })
      this.fxMemoryCache.set(cacheKey, { rate: rate!, ts: Date.now() })

      return amount * (rate as number)
    } catch (error) {
      console.error(`Currency conversion failed for ${fromCurrency} to ${toCurrency}:`, error)
      
      // Fallback: if we have any cached rate (even expired), use it
      if (cachedRate) {
        console.warn(`Using expired exchange rate for ${fromCurrency} to ${toCurrency}`)
        return amount * cachedRate.rate
      }
      
      // Last resort: return original amount (no conversion)
      console.warn(`No conversion available for ${fromCurrency} to ${toCurrency}, returning original amount`)
      return amount
    }
  }

  private async fetchExchangeRateFromSupabase(fromCurrency: string, toCurrency: string): Promise<number | null> {
    try {
      const f = String(fromCurrency || 'USD').toUpperCase()
      const t = String(toCurrency || 'USD').toUpperCase()
      if (f === t) return 1

      // Build keys for direct and USD-cross
      const keys: string[] = []
      keys.push(`forex:${f}${t}`)
      if (f !== 'USD') keys.push(`forex:USD${f}`)
      if (t !== 'USD') keys.push(`forex:USD${t}`)

      const data = await supabaseRequest<Array<{ key: string; value: any }> | null>(
        client => client
          .from('price_cache')
          .select('key, value')
          .in('key', keys),
        { context: 'currency.fetchExchangeRateFromSupabase', retries: 1 }
      )
      const map = new Map<string, any>()
      ;(data || []).forEach((r: any) => map.set(String(r.key), r.value))

      const direct = map.get(`forex:${f}${t}`)
      if (direct && typeof direct.price === 'number' && isFinite(direct.price)) {
        return Number(direct.price)
      }
      const usdToT = map.get(`forex:USD${t}`)
      const usdToF = map.get(`forex:USD${f}`)
      if (usdToT && usdToF && typeof usdToT.price === 'number' && typeof usdToF.price === 'number' && usdToF.price !== 0) {
        return Number(usdToT.price) / Number(usdToF.price)
      }
      return null
    } catch (e) {
      return null
    }
  }

  private async fetchExchangeRate(fromCurrency: string, toCurrency: string): Promise<number> {
    // Try each API in sequence
    for (const api of this.APIs) {
      try {
        const response = await fetch(api.url(fromCurrency))
        
        if (!response.ok) {
          throw new Error(`HTTP ${response.status}`)
        }

        const data = await response.json()
        const transformedData = api.transform(data)

        if (transformedData.success && transformedData.rates[toCurrency]) {
          return transformedData.rates[toCurrency]
        }
        
        throw new Error('Invalid response format')
      } catch (error) {
        console.warn(`${api.name} API failed:`, error)
        continue // Try next API
      }
    }

    throw new Error('All currency APIs failed')
  }

  // Get current rate without conversion (for display/debugging)
  async getExchangeRate(fromCurrency: string, toCurrency: string): Promise<number | null> {
    try {
      return await this.fetchExchangeRate(fromCurrency, toCurrency)
    } catch (error) {
      console.error('Failed to get exchange rate:', error)
      return null
    }
  }

  // Clear cache (useful for testing or manual refresh)
  clearCache(): void {
    this.rateCache.clear()
  }

  // Get all supported currencies from the exchange rate API
  async getSupportedCurrencies(): Promise<Array<{code: string, name: string}>> {
    // Check if we have valid cached data
    const now = Date.now()
    if (this.supportedCurrenciesCache && (now - this.supportedCurrenciesCacheTime) < this.CURRENCIES_CACHE_DURATION) {
      return this.supportedCurrenciesCache
    }

    try {
      // Try to fetch from the primary API (exchangerate-api.com)
      // Note: This endpoint requires an API key, so for now we'll use a static list
      // In production, you would use: `https://v6.exchangerate-api.com/v6/${API_KEY}/codes`
      
      // For now, return a comprehensive static list based on the API documentation
      const supportedCurrencies = [
        { code: 'AED', name: 'UAE Dirham' },
        { code: 'AFN', name: 'Afghan Afghani' },
        { code: 'ALL', name: 'Albanian Lek' },
        { code: 'AMD', name: 'Armenian Dram' },
        { code: 'ANG', name: 'Netherlands Antillian Guilder' },
        { code: 'AOA', name: 'Angolan Kwanza' },
        { code: 'ARS', name: 'Argentine Peso' },
        { code: 'AUD', name: 'Australian Dollar' },
        { code: 'AWG', name: 'Aruban Florin' },
        { code: 'AZN', name: 'Azerbaijani Manat' },
        { code: 'BAM', name: 'Bosnia and Herzegovina Mark' },
        { code: 'BBD', name: 'Barbados Dollar' },
        { code: 'BDT', name: 'Bangladeshi Taka' },
        { code: 'BGN', name: 'Bulgarian Lev' },
        { code: 'BHD', name: 'Bahraini Dinar' },
        { code: 'BIF', name: 'Burundian Franc' },
        { code: 'BMD', name: 'Bermudian Dollar' },
        { code: 'BND', name: 'Brunei Dollar' },
        { code: 'BOB', name: 'Bolivian Boliviano' },
        { code: 'BRL', name: 'Brazilian Real' },
        { code: 'BSD', name: 'Bahamian Dollar' },
        { code: 'BTN', name: 'Bhutanese Ngultrum' },
        { code: 'BWP', name: 'Botswana Pula' },
        { code: 'BYN', name: 'Belarusian Ruble' },
        { code: 'BZD', name: 'Belize Dollar' },
        { code: 'CAD', name: 'Canadian Dollar' },
        { code: 'CDF', name: 'Congolese Franc' },
        { code: 'CHF', name: 'Swiss Franc' },
        { code: 'CLP', name: 'Chilean Peso' },
        { code: 'CNY', name: 'Chinese Renminbi' },
        { code: 'COP', name: 'Colombian Peso' },
        { code: 'CRC', name: 'Costa Rican Colon' },
        { code: 'CUP', name: 'Cuban Peso' },
        { code: 'CVE', name: 'Cape Verdean Escudo' },
        { code: 'CZK', name: 'Czech Koruna' },
        { code: 'DJF', name: 'Djiboutian Franc' },
        { code: 'DKK', name: 'Danish Krone' },
        { code: 'DOP', name: 'Dominican Peso' },
        { code: 'DZD', name: 'Algerian Dinar' },
        { code: 'EGP', name: 'Egyptian Pound' },
        { code: 'ERN', name: 'Eritrean Nakfa' },
        { code: 'ETB', name: 'Ethiopian Birr' },
        { code: 'EUR', name: 'Euro' },
        { code: 'FJD', name: 'Fiji Dollar' },
        { code: 'FKP', name: 'Falkland Islands Pound' },
        { code: 'GBP', name: 'Pound Sterling' },
        { code: 'GEL', name: 'Georgian Lari' },
        { code: 'GGP', name: 'Guernsey Pound' },
        { code: 'GHS', name: 'Ghanaian Cedi' },
        { code: 'GIP', name: 'Gibraltar Pound' },
        { code: 'GMD', name: 'Gambian Dalasi' },
        { code: 'GNF', name: 'Guinean Franc' },
        { code: 'GTQ', name: 'Guatemalan Quetzal' },
        { code: 'GYD', name: 'Guyanese Dollar' },
        { code: 'HKD', name: 'Hong Kong Dollar' },
        { code: 'HNL', name: 'Honduran Lempira' },
        { code: 'HRK', name: 'Croatian Kuna' },
        { code: 'HTG', name: 'Haitian Gourde' },
        { code: 'HUF', name: 'Hungarian Forint' },
        { code: 'IDR', name: 'Indonesian Rupiah' },
        { code: 'ILS', name: 'Israeli New Shekel' },
        { code: 'IMP', name: 'Manx Pound' },
        { code: 'INR', name: 'Indian Rupee' },
        { code: 'IQD', name: 'Iraqi Dinar' },
        { code: 'IRR', name: 'Iranian Rial' },
        { code: 'ISK', name: 'Icelandic Króna' },
        { code: 'JEP', name: 'Jersey Pound' },
        { code: 'JMD', name: 'Jamaican Dollar' },
        { code: 'JOD', name: 'Jordanian Dinar' },
        { code: 'JPY', name: 'Japanese Yen' },
        { code: 'KES', name: 'Kenyan Shilling' },
        { code: 'KGS', name: 'Kyrgyzstani Som' },
        { code: 'KHR', name: 'Cambodian Riel' },
        { code: 'KMF', name: 'Comorian Franc' },
        { code: 'KRW', name: 'South Korean Won' },
        { code: 'KWD', name: 'Kuwaiti Dinar' },
        { code: 'KYD', name: 'Cayman Islands Dollar' },
        { code: 'KZT', name: 'Kazakhstani Tenge' },
        { code: 'LAK', name: 'Lao Kip' },
        { code: 'LBP', name: 'Lebanese Pound' },
        { code: 'LKR', name: 'Sri Lanka Rupee' },
        { code: 'LRD', name: 'Liberian Dollar' },
        { code: 'LSL', name: 'Lesotho Loti' },
        { code: 'LYD', name: 'Libyan Dinar' },
        { code: 'MAD', name: 'Moroccan Dirham' },
        { code: 'MDL', name: 'Moldovan Leu' },
        { code: 'MGA', name: 'Malagasy Ariary' },
        { code: 'MKD', name: 'Macedonian Denar' },
        { code: 'MMK', name: 'Burmese Kyat' },
        { code: 'MNT', name: 'Mongolian Tögrög' },
        { code: 'MOP', name: 'Macanese Pataca' },
        { code: 'MRU', name: 'Mauritanian Ouguiya' },
        { code: 'MUR', name: 'Mauritian Rupee' },
        { code: 'MVR', name: 'Maldivian Rufiyaa' },
        { code: 'MWK', name: 'Malawian Kwacha' },
        { code: 'MXN', name: 'Mexican Peso' },
        { code: 'MYR', name: 'Malaysian Ringgit' },
        { code: 'MZN', name: 'Mozambican Metical' },
        { code: 'NAD', name: 'Namibian Dollar' },
        { code: 'NGN', name: 'Nigerian Naira' },
        { code: 'NIO', name: 'Nicaraguan Córdoba' },
        { code: 'NOK', name: 'Norwegian Krone' },
        { code: 'NPR', name: 'Nepalese Rupee' },
        { code: 'NZD', name: 'New Zealand Dollar' },
        { code: 'OMR', name: 'Omani Rial' },
        { code: 'PAB', name: 'Panamanian Balboa' },
        { code: 'PEN', name: 'Peruvian Sol' },
        { code: 'PGK', name: 'Papua New Guinean Kina' },
        { code: 'PHP', name: 'Philippine Peso' },
        { code: 'PKR', name: 'Pakistani Rupee' },
        { code: 'PLN', name: 'Polish Złoty' },
        { code: 'PYG', name: 'Paraguayan Guaraní' },
        { code: 'QAR', name: 'Qatari Riyal' },
        { code: 'RON', name: 'Romanian Leu' },
        { code: 'RSD', name: 'Serbian Dinar' },
        { code: 'RUB', name: 'Russian Ruble' },
        { code: 'RWF', name: 'Rwandan Franc' },
        { code: 'SAR', name: 'Saudi Riyal' },
        { code: 'SBD', name: 'Solomon Islands Dollar' },
        { code: 'SCR', name: 'Seychellois Rupee' },
        { code: 'SDG', name: 'Sudanese Pound' },
        { code: 'SEK', name: 'Swedish Krona' },
        { code: 'SGD', name: 'Singapore Dollar' },
        { code: 'SHP', name: 'Saint Helena Pound' },
        { code: 'SLE', name: 'Sierra Leonean Leone' },
        { code: 'SOS', name: 'Somali Shilling' },
        { code: 'SRD', name: 'Surinamese Dollar' },
        { code: 'SSP', name: 'South Sudanese Pound' },
        { code: 'STN', name: 'São Tomé and Príncipe Dobra' },
        { code: 'SYP', name: 'Syrian Pound' },
        { code: 'SZL', name: 'Eswatini Lilangeni' },
        { code: 'THB', name: 'Thai Baht' },
        { code: 'TJS', name: 'Tajikistani Somoni' },
        { code: 'TMT', name: 'Turkmenistan Manat' },
        { code: 'TND', name: 'Tunisian Dinar' },
        { code: 'TOP', name: 'Tongan Paʻanga' },
        { code: 'TRY', name: 'Turkish Lira' },
        { code: 'TTD', name: 'Trinidad and Tobago Dollar' },
        { code: 'TWD', name: 'New Taiwan Dollar' },
        { code: 'TZS', name: 'Tanzanian Shilling' },
        { code: 'UAH', name: 'Ukrainian Hryvnia' },
        { code: 'UGX', name: 'Ugandan Shilling' },
        { code: 'USD', name: 'United States Dollar' },
        { code: 'UYU', name: 'Uruguayan Peso' },
        { code: 'UZS', name: 'Uzbekistani So\'m' },
        { code: 'VES', name: 'Venezuelan Bolívar Soberano' },
        { code: 'VND', name: 'Vietnamese Đồng' },
        { code: 'VUV', name: 'Vanuatu Vatu' },
        { code: 'WST', name: 'Samoan Tālā' },
        { code: 'XAF', name: 'Central African CFA Franc' },
        { code: 'XCD', name: 'East Caribbean Dollar' },
        { code: 'XDR', name: 'Special Drawing Rights' },
        { code: 'XOF', name: 'West African CFA franc' },
        { code: 'XPF', name: 'CFP Franc' },
        { code: 'YER', name: 'Yemeni Rial' },
        { code: 'ZAR', name: 'South African Rand' },
        { code: 'ZMW', name: 'Zambian Kwacha' },
        { code: 'ZWL', name: 'Zimbabwean Dollar' }
      ]

      // Cache the result
      this.supportedCurrenciesCache = supportedCurrencies
      this.supportedCurrenciesCacheTime = now

      return supportedCurrencies
    } catch (error) {
      console.error('Error fetching supported currencies:', error)
      
      // If we have cached data (even if expired), return it
      if (this.supportedCurrenciesCache) {
        return this.supportedCurrenciesCache
      }
      
      // Last resort: return a minimal list of major currencies
      return [
        { code: 'USD', name: 'United States Dollar' },
        { code: 'EUR', name: 'Euro' },
        { code: 'GBP', name: 'British Pound Sterling' },
        { code: 'JPY', name: 'Japanese Yen' },
        { code: 'CAD', name: 'Canadian Dollar' },
        { code: 'AUD', name: 'Australian Dollar' },
        { code: 'CHF', name: 'Swiss Franc' }
      ]
    }
  }

  // Get popular currencies (commonly used in forex trading)
  getPopularCurrencies(): Array<{code: string, name: string}> {
    return [
      { code: 'EUR', name: 'Euro' },
      { code: 'USD', name: 'US Dollar' },
      { code: 'GBP', name: 'British Pound Sterling' },
      { code: 'JPY', name: 'Japanese Yen' },
      { code: 'CAD', name: 'Canadian Dollar' },
      { code: 'AUD', name: 'Australian Dollar' },
      { code: 'CHF', name: 'Swiss Franc' },
      { code: 'CNY', name: 'Chinese Renminbi' },
      { code: 'HKD', name: 'Hong Kong Dollar' },
    ]
  }

  // Clear all caches
  clearAllCaches(): void {
    this.rateCache.clear()
    this.inFlight.clear()
    this.fxMemoryCache.clear()
    this.supportedCurrenciesCache = null
    this.supportedCurrenciesCacheTime = 0
  }
}

export const currencyService = CurrencyService.getInstance()

/**
 * CRITICAL: Clear singleton caches before page unload
 * This prevents memory leaks when the page is reloaded.
 */
if (typeof window !== 'undefined') {
  const clearOnUnload = () => {
    currencyService.clearAllCaches()
  }
  window.addEventListener('beforeunload', clearOnUnload)
  window.addEventListener('pagehide', clearOnUnload)
}
