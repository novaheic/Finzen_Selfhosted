import { supabase } from '@/supabase/client'

export interface StockSearchResult {
  symbol: string
  name: string
  exchange: string
  quoteType: string
  currency?: string
  regularMarketPrice?: number
}

export interface CryptoSearchResult {
  symbol: string
  name: string
  baseSymbol: string // BTC, ETH, etc.
  currency: string
  regularMarketPrice?: number
}

export interface ForexSearchResult {
  symbol: string
  name: string
  baseCurrency: string
  quoteCurrency: string
  regularMarketPrice?: number
}

export interface StockQuote {
  symbol: string
  shortName: string
  longName: string
  currency: string
  regularMarketPrice: number
  regularMarketChangePercent: number
  marketCap?: number
  trailingPE?: number
  dividendYield?: number
}

export class StockService {
  /**
   * Fetch data via our Supabase edge function proxy
   * This replaces the old CORS proxy approach for better security and reliability
   */
  private static async fetchViaProxy(query: string, type: 'securities' | 'crypto' | 'quote'): Promise<any> {
    const { data, error } = await supabase.functions.invoke('yahoo-search', {
      body: { query, type }
    })

    if (error) {
      throw new Error(`Yahoo search proxy error: ${error.message}`)
    }

    return data
  }

  /**
   * Search for stocks/ETFs by symbol, name, or other identifiers
   */
  static async searchSecurities(query: string): Promise<StockSearchResult[]> {
    try {
      if (!query || query.trim().length < 1) {
        return []
      }

      const data = await this.fetchViaProxy(query.trim(), 'securities')

      if (!data?.quotes) {
        return []
      }

      // Stock-market instruments only; exclude CURRENCY and CRYPTOCURRENCY (handled by forex/crypto flows)
      const validQuoteTypes = ['EQUITY', 'ETF', 'MUTUALFUND', 'INDEX', 'OPTION', 'FUTURE']

      return data.quotes
        .filter((quote: any) => validQuoteTypes.includes(quote.quoteType || ''))
        .map((quote: any) => ({
          symbol: quote.symbol || '',
          name: quote.shortname || quote.longname || '',
          exchange: quote.exchange || '',
          quoteType: quote.quoteType || '',
          currency: quote.currency,
          regularMarketPrice: quote.regularMarketPrice
        }))
        .filter((result: any) => result.symbol && result.name) // Ensure we have essential data
    } catch (error) {
      console.error('Error searching securities:', error)
      
      // Fallback to mock data for development/testing
      if (query.toLowerCase().includes('aapl') || query.toLowerCase().includes('apple')) {
        return [{
          symbol: 'AAPL',
          name: 'Apple Inc.',
          exchange: 'NASDAQ',
          quoteType: 'EQUITY',
          currency: 'USD',
          regularMarketPrice: 175.25
        }]
      }
      
      if (query.toLowerCase().includes('tsla') || query.toLowerCase().includes('tesla')) {
        return [{
          symbol: 'TSLA',
          name: 'Tesla, Inc.',
          exchange: 'NASDAQ',
          quoteType: 'EQUITY',
          currency: 'USD',
          regularMarketPrice: 248.50
        }]
      }

      if (query.toLowerCase().includes('spy')) {
        return [{
          symbol: 'SPY',
          name: 'SPDR S&P 500 ETF Trust',
          exchange: 'NYSE',
          quoteType: 'ETF',
          currency: 'USD',
          regularMarketPrice: 458.75
        }]
      }
      
      return []
    }
  }

  /**
   * Search for cryptocurrencies by name or symbol
   */
  static async searchCryptocurrencies(query: string): Promise<CryptoSearchResult[]> {
    try {
      if (!query || query.trim().length < 1) {
        return []
      }

      const data = await this.fetchViaProxy(query.trim(), 'crypto')

      if (!data?.quotes) {
        return []
      }

      // Filter to only cryptocurrency quotes
      return data.quotes
        .filter((quote: any) => {
          const symbol = quote.symbol || ''
          const quoteType = quote.quoteType || ''
          // Yahoo Finance crypto symbols usually end with -USD or are tagged as CRYPTOCURRENCY
          return quoteType === 'CRYPTOCURRENCY' || symbol.includes('-USD') || symbol.includes('-BTC') || symbol.includes('-ETH')
        })
        .map((quote: any) => {
          const symbol = quote.symbol || ''
          const baseSymbol = symbol.split('-')[0] // Extract base symbol (BTC from BTC-USD)

          return {
            symbol: symbol,
            name: quote.shortname || quote.longname || baseSymbol,
            baseSymbol: baseSymbol,
            currency: quote.currency || 'USD',
            regularMarketPrice: quote.regularMarketPrice
          }
        })
        .filter((result: any) => result.symbol && result.name && result.baseSymbol)
    } catch (error) {
      console.error('Error searching cryptocurrencies:', error)
      
      // Fallback crypto data
      const fallbackCryptos = [
        { symbol: 'BTC-USD', name: 'Bitcoin USD', baseSymbol: 'BTC', currency: 'USD', regularMarketPrice: 45000 },
        { symbol: 'ETH-USD', name: 'Ethereum USD', baseSymbol: 'ETH', currency: 'USD', regularMarketPrice: 3000 },
        { symbol: 'ADA-USD', name: 'Cardano USD', baseSymbol: 'ADA', currency: 'USD', regularMarketPrice: 0.50 },
        { symbol: 'DOT-USD', name: 'Polkadot USD', baseSymbol: 'DOT', currency: 'USD', regularMarketPrice: 25 },
        { symbol: 'LINK-USD', name: 'Chainlink USD', baseSymbol: 'LINK', currency: 'USD', regularMarketPrice: 15 }
      ]
      
      const queryLower = query.toLowerCase()
      return fallbackCryptos.filter(crypto => 
        crypto.name.toLowerCase().includes(queryLower) || 
        crypto.baseSymbol.toLowerCase().includes(queryLower)
      )
    }
  }

  /**
   * Search for forex currency pairs
   */
  static async searchForexPairs(query: string, baseCurrency: string = 'USD'): Promise<ForexSearchResult[]> {
    try {
      if (!query || query.trim().length < 1) {
        return []
      }

      // Common forex pairs with USD and other major currencies
      const majorCurrencies = ['EUR', 'GBP', 'JPY', 'CHF', 'CAD', 'AUD', 'NZD', 'CNY', 'SEK', 'NOK', 'MXN', 'SGD', 'HKD']
      const searchPromises: Promise<ForexSearchResult | null>[] = []

      // Search for pairs containing the query
      for (const currency of majorCurrencies) {
        const currencyLower = currency.toLowerCase()
        const queryLower = query.toLowerCase()
        
        if (currencyLower.includes(queryLower) || queryLower.includes(currencyLower)) {
          // Try both directions: XXXUSD=X and USDXXX=X
          if (currency !== baseCurrency) {
            searchPromises.push(this.searchSpecificForexPair(currency, baseCurrency))
            searchPromises.push(this.searchSpecificForexPair(baseCurrency, currency))
          }
        }
      }

      const results = await Promise.all(searchPromises)
      return results.filter((result): result is ForexSearchResult => result !== null)
    } catch (error) {
      console.error('Error searching forex pairs:', error)
      
      // Fallback forex data
      const fallbackForex = [
        { symbol: 'EURUSD=X', name: 'EUR/USD', baseCurrency: 'EUR', quoteCurrency: 'USD', regularMarketPrice: 1.08 },
        { symbol: 'GBPUSD=X', name: 'GBP/USD', baseCurrency: 'GBP', quoteCurrency: 'USD', regularMarketPrice: 1.25 },
        { symbol: 'USDJPY=X', name: 'USD/JPY', baseCurrency: 'USD', quoteCurrency: 'JPY', regularMarketPrice: 150.5 },
        { symbol: 'USDCHF=X', name: 'USD/CHF', baseCurrency: 'USD', quoteCurrency: 'CHF', regularMarketPrice: 0.92 },
        { symbol: 'AUDUSD=X', name: 'AUD/USD', baseCurrency: 'AUD', quoteCurrency: 'USD', regularMarketPrice: 0.65 }
      ]
      
      const queryLower = query.toLowerCase()
      return fallbackForex.filter(forex => 
        forex.name.toLowerCase().includes(queryLower) || 
        forex.baseCurrency.toLowerCase().includes(queryLower) ||
        forex.quoteCurrency.toLowerCase().includes(queryLower)
      )
    }
  }

  /**
   * Helper method to search for a specific forex pair
   */
  private static async searchSpecificForexPair(baseCurrency: string, quoteCurrency: string): Promise<ForexSearchResult | null> {
    try {
      const symbol = `${baseCurrency}${quoteCurrency}=X`
      const quote = await this.getQuote(symbol)
      
      if (quote && quote.regularMarketPrice > 0) {
        return {
          symbol: symbol,
          name: `${baseCurrency}/${quoteCurrency}`,
          baseCurrency: baseCurrency,
          quoteCurrency: quoteCurrency,
          regularMarketPrice: quote.regularMarketPrice
        }
      }
      
      return null
    } catch (error) {
      return null
    }
  }

  /**
   * Get detailed quote information for a specific stock/ETF
   */
  static async getQuote(symbol: string): Promise<StockQuote | null> {
    try {
      if (!symbol) return null

      const data = await this.fetchViaProxy(symbol, 'quote')
      const result = data?.chart?.result?.[0]

      if (!result) return null

      const meta = result.meta
      const currentPrice = meta.regularMarketPrice || meta.previousClose || 0

      return {
        symbol: meta.symbol || symbol,
        shortName: meta.shortName || symbol,
        longName: meta.longName || meta.shortName || symbol,
        currency: meta.currency || 'USD',
        regularMarketPrice: currentPrice,
        regularMarketChangePercent: ((currentPrice - (meta.previousClose || currentPrice)) / (meta.previousClose || currentPrice)) * 100,
        marketCap: meta.marketCap,
        trailingPE: meta.trailingPE,
        dividendYield: meta.dividendYield
      }
    } catch (error) {
      console.error('Error fetching quote:', error)
      
      // Fallback mock data for common symbols
      const mockQuotes: { [key: string]: StockQuote } = {
        'AAPL': {
          symbol: 'AAPL',
          shortName: 'Apple Inc.',
          longName: 'Apple Inc.',
          currency: 'USD',
          regularMarketPrice: 175.25,
          regularMarketChangePercent: 1.25
        },
        'TSLA': {
          symbol: 'TSLA',
          shortName: 'Tesla, Inc.',
          longName: 'Tesla, Inc.',
          currency: 'USD',
          regularMarketPrice: 248.50,
          regularMarketChangePercent: -0.75
        },
        'SPY': {
          symbol: 'SPY',
          shortName: 'SPDR S&P 500',
          longName: 'SPDR S&P 500 ETF Trust',
          currency: 'USD',
          regularMarketPrice: 458.75,
          regularMarketChangePercent: 0.45
        }
      }
      
      return mockQuotes[symbol.toUpperCase()] || null
    }
  }

  /**
   * Validate if a stock symbol exists and is tradeable
   */
  static async validateSymbol(symbol: string): Promise<boolean> {
    try {
      const quote = await this.getQuote(symbol)
      return quote !== null && quote.regularMarketPrice > 0
    } catch (error) {
      return false
    }
  }

  /**
   * Get current price for a stock in a specific currency
   * For now, returns price in stock's native currency - currency conversion would be added later
   */
  static async getCurrentPrice(symbol: string): Promise<{ price: number; currency: string } | null> {
    try {
      const quote = await this.getQuote(symbol)
      if (!quote) return null

      return {
        price: quote.regularMarketPrice,
        currency: quote.currency
      }
    } catch (error) {
      console.error('Error fetching current price:', error)
      return null
    }
  }
} 