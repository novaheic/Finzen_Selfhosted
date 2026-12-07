export interface PreciousMetal {
  id: string      // "gold", "silver", "palladium", "copper"
  symbol: string  // "XAU", "XAG", "XPD", "HG"
  name: string    // "Gold", "Silver", "Palladium", "Copper"
  price_per_oz: number    // Price per troy ounce in USD
  price_per_gram: number  // Calculated from troy ounce
}

export interface MetalPrice {
  price: number
  currency: string
  unit: string
}

import { TIME } from '@/constants'
import { fetchPriceHub } from './priceHub'

class CommodityService {
  private static readonly CACHE_DURATION = TIME.FIVE_MINUTES
  private static readonly GRAMS_PER_TROY_OUNCE = 31.1035

  private static popularMetalsCache: PreciousMetal[] = []
  private static popularMetalsCacheTime = 0
  private static pricesCache = new Map<string, { price: MetalPrice; timestamp: number }>()

  static async getPopularMetals(): Promise<PreciousMetal[]> {
    try {
      // Serve from cache when fresh
      const now = Date.now()
      if (this.popularMetalsCache.length > 0 && now - this.popularMetalsCacheTime < this.CACHE_DURATION) {
        return this.popularMetalsCache
      }

      // Define popular metals
      const popularSymbols = ['XAU', 'XAG', 'XPD', 'HG']
      const metalNames: Record<string, string> = {
        'XAU': 'Gold',
        'XAG': 'Silver',
        'XPD': 'Palladium',
        'HG': 'Copper'
      }

      // Fetch prices via price-hub edge function
      const priceData = await fetchPriceHub({ metalSymbols: popularSymbols })

      const metals: PreciousMetal[] = popularSymbols.map(symbol => {
        const pricePerOz = priceData?.metals?.[symbol]?.pricePerOz || 0
        return {
          id: metalNames[symbol].toLowerCase(),
          symbol: symbol,
          name: metalNames[symbol],
          price_per_oz: pricePerOz,
          price_per_gram: pricePerOz > 0 ? pricePerOz / this.GRAMS_PER_TROY_OUNCE : 0
        }
      })

      this.popularMetalsCache = metals
      this.popularMetalsCacheTime = now
      return metals
    } catch (error) {
      console.warn('Failed to fetch popular metals:', error)
      // Provide static metadata for selection (prices set to 0 to avoid fallback pricing)
      const fallback: PreciousMetal[] = [
        { id: 'gold', symbol: 'XAU', name: 'Gold', price_per_oz: 0, price_per_gram: 0 },
        { id: 'silver', symbol: 'XAG', name: 'Silver', price_per_oz: 0, price_per_gram: 0 },
        { id: 'palladium', symbol: 'XPD', name: 'Palladium', price_per_oz: 0, price_per_gram: 0 },
        { id: 'copper', symbol: 'HG', name: 'Copper', price_per_oz: 0, price_per_gram: 0 }
      ]
      this.popularMetalsCache = fallback
      this.popularMetalsCacheTime = Date.now()
      return fallback
    }
  }

  static async getMetalPrice(symbol: string): Promise<number | null> {
    try {
      // Check cache first
      const now = Date.now()
      const cached = this.pricesCache.get(symbol)
      if (cached && now - cached.timestamp < this.CACHE_DURATION) {
        return cached.price.price
      }

      // Fetch via price-hub edge function
      const priceData = await fetchPriceHub({ metalSymbols: [symbol] })
      const price = priceData?.metals?.[symbol]?.pricePerOz || 0

      // Cache the result
      this.pricesCache.set(symbol, {
        price: { price, currency: 'USD', unit: 'oz' },
        timestamp: now
      })

      return price
    } catch (error) {
      console.warn(`Failed to fetch ${symbol} price:`, error)
      // Return null on failure so callers can distinguish from a real price
      return null
    }
  }

  static async getMetalPrices(symbols: string[]): Promise<Record<string, number>> {
    try {
      // Fetch all prices at once via price-hub edge function
      const priceData = await fetchPriceHub({ metalSymbols: symbols })

      const prices: Record<string, number> = {}
      symbols.forEach(symbol => {
        prices[symbol] = priceData?.metals?.[symbol]?.pricePerOz || 0
      })

      return prices
    } catch (error) {
      console.warn('Failed to fetch metal prices:', error)
      // Return zeros for all symbols
      const prices: Record<string, number> = {}
      symbols.forEach(symbol => {
        prices[symbol] = 0
      })
      return prices
    }
  }

  static async convertMetalToUSD(symbol: string, grams: number): Promise<number | null> {
    try {
      const pricePerOz = await this.getMetalPrice(symbol)
      if (pricePerOz == null) return null
      const troyOunces = grams / this.GRAMS_PER_TROY_OUNCE
      return troyOunces * pricePerOz
    } catch (error) {
      console.warn(`Failed to convert ${symbol} to USD:`, error)
      return null
    }
  }

  static async getMetalBySymbol(symbol: string): Promise<PreciousMetal | null> {
    try {
      const metals = await this.getPopularMetals()
      return metals.find(metal => metal.symbol === symbol) || null
    } catch (error) {
      console.warn(`Failed to get metal by symbol ${symbol}:`, error)
      return null
    }
  }

  static clearAllCaches(): void {
    this.popularMetalsCache = []
    this.popularMetalsCacheTime = 0
    this.pricesCache.clear()
  }
}

export default CommodityService 