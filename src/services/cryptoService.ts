export interface CryptoCurrency {
  id: string // CoinGecko ID (bitcoin, ethereum)
  symbol: string // BTC, ETH
  name: string // Bitcoin, Ethereum
  image: string // Logo URL
  current_price: number
  market_cap_rank: number
}

export interface CryptoSearchResult {
  id: string
  symbol: string
  name: string
  thumb: string
}

export interface CryptoPrice {
  id: string
  symbol: string
  current_price: number
  price_change_percentage_24h: number
}

import { CACHE_TTL, TIME } from '@/constants'
import { supabase } from '@/supabase/client'
import { fetchPriceHub } from '@/services/priceHub'

class CryptoService {
  private static readonly BASE_URL = 'https://api.coingecko.com/api/v3'
  private static readonly CACHE_DURATION = CACHE_TTL.PRICE_DATA
  private static readonly CURRENCIES_CACHE_DURATION = TIME.DAY
  
  // Cache for popular cryptocurrencies
  private static popularCryptosCache: CryptoCurrency[] = []
  private static popularCryptosCacheTime = 0
  
  // Cache for supported cryptocurrencies list
  // @ts-expect-error - cache assigned but not read, kept for future caching implementation
  private static supportedCryptosCache: CryptoSearchResult[] = []
  // @ts-expect-error - cache assigned but not read, kept for future caching implementation
  private static supportedCryptosCacheTime = 0
  
  // Cache for crypto prices
  private static pricesCache = new Map<string, { price: CryptoPrice; timestamp: number }>()

  /**
   * Get popular cryptocurrencies (top 8 by market cap)
   */
  static async getPopularCryptocurrencies(): Promise<CryptoCurrency[]> {
    const now = Date.now()

    // Return cached data if still valid
    if (this.popularCryptosCache.length > 0 && now - this.popularCryptosCacheTime < this.CURRENCIES_CACHE_DURATION) {
      return this.popularCryptosCache
    }

    try {
      // Use coingecko-proxy edge function instead of direct API call
      const { data, error } = await supabase.functions.invoke('coingecko-proxy', {
        body: { endpoint: 'markets', perPage: 8 }
      })

      if (error) {
        throw new Error(error.message || 'Failed to fetch from coingecko-proxy')
      }

      this.popularCryptosCache = data.map((coin: any) => ({
        id: coin.id,
        symbol: coin.symbol.toUpperCase(),
        name: coin.name,
        image: coin.image,
        current_price: coin.current_price,
        market_cap_rank: coin.market_cap_rank
      }))

      this.popularCryptosCacheTime = now
      return this.popularCryptosCache
    } catch (error) {
      console.error('Error fetching popular cryptocurrencies:', error)
      
      // Fallback to static list if API fails
      const fallback: CryptoCurrency[] = [
        { id: 'bitcoin', symbol: 'BTC', name: 'Bitcoin', image: '', current_price: 45000, market_cap_rank: 1 },
        { id: 'ethereum', symbol: 'ETH', name: 'Ethereum', image: '', current_price: 3000, market_cap_rank: 2 },
        { id: 'tether', symbol: 'USDT', name: 'Tether', image: '', current_price: 1, market_cap_rank: 3 },
        { id: 'solana', symbol: 'SOL', name: 'Solana', image: '', current_price: 100, market_cap_rank: 4 },
        { id: 'binancecoin', symbol: 'BNB', name: 'BNB', image: '', current_price: 300, market_cap_rank: 5 },
        { id: 'ripple', symbol: 'XRP', name: 'XRP', image: '', current_price: 0.6, market_cap_rank: 6 },
        { id: 'usd-coin', symbol: 'USDC', name: 'USD Coin', image: '', current_price: 1, market_cap_rank: 7 },
        { id: 'cardano', symbol: 'ADA', name: 'Cardano', image: '', current_price: 0.4, market_cap_rank: 8 }
      ]
      
      this.popularCryptosCache = fallback
      this.popularCryptosCacheTime = now
      return fallback
    }
  }

  /**
   * Search cryptocurrencies by name or symbol
   */
  static async searchCryptocurrencies(query: string): Promise<CryptoSearchResult[]> {
    if (!query || query.trim().length < 2) {
      return []
    }

    try {
      // Use coingecko-proxy edge function instead of direct API call
      const { data, error } = await supabase.functions.invoke('coingecko-proxy', {
        body: { endpoint: 'search', query: query.trim() }
      })

      if (error) {
        throw new Error(error.message || 'Failed to fetch from coingecko-proxy')
      }

      // CoinGecko search returns { coins: [...] }
      const results = data.coins || []

      return results.slice(0, 50).map((coin: any) => ({
        id: coin.id,
        symbol: coin.symbol.toUpperCase(),
        name: coin.name,
        thumb: coin.thumb || coin.large || coin.small || ''
      }))
    } catch (error) {
      console.error('Error searching cryptocurrencies:', error)
      
      // Fallback search in popular cryptos if API fails
      const popular = await this.getPopularCryptocurrencies()
      const queryLower = query.toLowerCase()
      
      return popular
        .filter(crypto => 
          crypto.name.toLowerCase().includes(queryLower) || 
          crypto.symbol.toLowerCase().includes(queryLower)
        )
        .map(crypto => ({
          id: crypto.id,
          symbol: crypto.symbol,
          name: crypto.name,
          thumb: crypto.image
        }))
    }
  }

  /**
   * Get current price for a cryptocurrency
   * Uses price-hub edge function for reliable price fetching
   */
  static async getCryptoPrice(coinId: string): Promise<CryptoPrice | null> {
    const now = Date.now()
    const cached = this.pricesCache.get(coinId)
    
    // Return cached price if still valid
    if (cached && now - cached.timestamp < this.CACHE_DURATION) {
      return cached.price
    }

    try {
      // Use price-hub edge function for reliable price fetching
      const hubResponse = await fetchPriceHub({ 
        cryptoIds: [coinId], 
        mode: 'auto' 
      })
      
      if (!hubResponse || !hubResponse.crypto || !hubResponse.crypto[coinId]) {
        throw new Error('No crypto price from price-hub')
      }

      const hubPrice = hubResponse.crypto[coinId]
      
      // Get symbol from popular cryptos cache if available, otherwise use coinId
      let symbol = coinId.toUpperCase()
      const popularCrypto = this.popularCryptosCache.find(c => c.id === coinId)
      if (popularCrypto) {
        symbol = popularCrypto.symbol
      }
      
      const price: CryptoPrice = {
        id: coinId,
        symbol: symbol,
        current_price: hubPrice.price,
        price_change_percentage_24h: hubPrice.change24h || 0
      }
      
      // Cache the price
      this.pricesCache.set(coinId, { price, timestamp: now })
      
      return price
    } catch (error) {
      console.error(`Error fetching price for ${coinId}:`, error)
      return null
    }
  }

  /**
   * Convert crypto amount to USD value
   */
  static async convertCryptoToUSD(coinId: string, amount: number): Promise<number> {
    const price = await this.getCryptoPrice(coinId)
    if (!price) return 0
    return amount * price.current_price
  }

  /**
   * Get cryptocurrency info by symbol (finds CoinGecko ID)
   */
  static async getCryptoBySymbol(symbol: string): Promise<CryptoSearchResult | null> {
    const searchResults = await this.searchCryptocurrencies(symbol)
    return searchResults.find(crypto => crypto.symbol.toLowerCase() === symbol.toLowerCase()) || null
  }

  /**
   * Get crypto image URL by coin ID (for displaying in UI)
   */
  static async getCryptoImage(coinId: string): Promise<string | null> {
    try {
      // Check if we have it in popular cryptos cache first
      const popularCrypto = this.popularCryptosCache.find(crypto => crypto.id === coinId)
      if (popularCrypto && popularCrypto.image) {
        return popularCrypto.image
      }

      // Otherwise fetch from the coins endpoint
      const response = await fetch(`${this.BASE_URL}/coins/${coinId}?localization=false&tickers=false&market_data=false&community_data=false&developer_data=false&sparkline=false`)
      
      if (!response.ok) {
        throw new Error(`HTTP error! status: ${response.status}`)
      }

      const data = await response.json()
      return data.image?.thumb || data.image?.small || null
    } catch (error) {
      console.warn(`Failed to fetch image for ${coinId}:`, error)
      return null
    }
  }

  /**
   * Clear all caches
   */
  static clearAllCaches(): void {
    this.popularCryptosCache = []
    this.popularCryptosCacheTime = 0
    this.supportedCryptosCache = []
    this.supportedCryptosCacheTime = 0
    this.pricesCache.clear()
  }
}

export default CryptoService 