import { supabaseRequest } from '@/supabase/request'
import { appCacheGet, appCacheSet } from '@/utils/appCache'

export type PriceHubMode = 'auto' | 'manual'

export interface PriceHubRequest {
  cryptoIds?: string[]
  stockSymbols?: string[]
  metalSymbols?: string[]
  forexPairs?: string[]
  mode?: PriceHubMode
}

export interface PriceHubResponse {
  crypto?: Record<string, { price: number; currency: string; change24h?: number }>
  stocks?: Record<string, { price: number; currency: string }>
  metals?: Record<string, { pricePerOz: number; currency: string }>
  forex?: Record<string, number>
  updatedAt: string
  warnings?: string[]
}

const memCache = new Map<string, { data: PriceHubResponse; ts: number; ttl: number }>()
const inflight = new Map<string, Promise<PriceHubResponse | null>>()
const TTL_AUTO = 60_000
const TTL_MANUAL = 5_000
const PERSIST_KEY_PREFIX = 'metadata:pricehub:'

const normalize = (req: PriceHubRequest) => ({
  cryptoIds: [...new Set(req.cryptoIds || [])].sort(),
  stockSymbols: [...new Set(req.stockSymbols || [])].sort(),
  metalSymbols: [...new Set(req.metalSymbols || [])].sort(),
  forexPairs: [...new Set(req.forexPairs || [])].sort(),
  mode: req.mode || 'auto' as PriceHubMode
})

const keyOf = (norm: ReturnType<typeof normalize>) => JSON.stringify(norm)

export async function fetchPriceHub(req: PriceHubRequest): Promise<PriceHubResponse | null> {
  const norm = normalize(req)
  const cacheKey = keyOf(norm)
  const ttl = norm.mode === 'manual' ? TTL_MANUAL : TTL_AUTO
  const now = Date.now()

  const cached = memCache.get(cacheKey)
  if (cached && now - cached.ts < cached.ttl) {
    return cached.data
  }

  const persisted = await appCacheGet<{ data: PriceHubResponse; ts: number; ttl: number }>(`${PERSIST_KEY_PREFIX}${cacheKey}`)
  if (persisted && now - persisted.ts < persisted.ttl) {
    memCache.set(cacheKey, persisted)
    return persisted.data
  }

  // Promise coalescing: share in-flight request by normalized key
  if (inflight.has(cacheKey)) return inflight.get(cacheKey)!

  const p = (async () => {
    const { data, error } = await supabaseRequest<PriceHubResponse>(
      client => client.functions.invoke<PriceHubResponse>('price-hub', { body: norm }),
      {
        context: 'priceHub.invoke',
        returnResponse: true,
        timeoutMs: 15_000,
        retries: norm.mode === 'manual' ? 1 : 0
      }
    )
    if (error) {
      console.warn('price-hub error:', error)
      return null
    }
    if (data) {
      memCache.set(cacheKey, { data, ts: now, ttl })
      await appCacheSet(`${PERSIST_KEY_PREFIX}${cacheKey}`, { data, ts: now, ttl })
    }
    return data || null
  })().finally(() => inflight.delete(cacheKey))
  inflight.set(cacheKey, p)
  return p
}

/**
 * CRITICAL: Clear module-level caches before page unload
 * This prevents memory leaks when the page is reloaded.
 */
if (typeof window !== 'undefined') {
  const clearOnUnload = () => {
    memCache.clear()
    inflight.clear()
  }
  window.addEventListener('beforeunload', clearOnUnload)
  window.addEventListener('pagehide', clearOnUnload)
}

