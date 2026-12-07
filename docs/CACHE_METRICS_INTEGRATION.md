## Cache Metrics Integration Guide

This guide shows you how to track cache hit/miss rates in your app.

### Step 1: Integrate into pricing.ts

Add metrics tracking to your `priceRepository.loadMinute` function:

```typescript
// src/utils/pricing.ts
import { cacheMetrics } from '@/utils/cacheMetrics'

export const priceRepository = {
  async loadMinute(assetType: string, symbol: string, fromIso: string, toIso: string): Promise<Row[]> {
    const store = getStore()
    const key = `${assetType}|${symbol}`
    const cache = store.minuteData

    // Check if data is fully cached
    const cached = cache.get(key)
    if (cached && cached.fromIso <= fromIso && cached.toIso >= toIso) {
      // ✅ CACHE HIT
      cacheMetrics.recordHit('price_minute', key)

      const filteredRows = cached.rows.filter(r => r.bucket >= fromIso && r.bucket <= toIso)
      return filteredRows
    }

    // ❌ CACHE MISS
    cacheMetrics.recordMiss('price_minute', key)

    // ... rest of fetching logic
  }
}
```

### Step 2: View Metrics in Browser Console

In development, cache metrics are automatically available:

```javascript
// Open browser console (F12) and type:
window.cacheMetrics.logStats()

// Output:
// 📊 Cache Performance Metrics
//   price_minute (87.5% hit rate)
//   ├── Hits: 35
//   ├── Misses: 5
//   ├── Total: 40
//   └── Top Keys:
//       stock|AAPL: 90% hit rate
//       stock|GOOGL: 85% hit rate
```

### Step 3: Track Specific Cache Operations

```typescript
// In your component or composable:
import { cacheMetrics } from '@/utils/cacheMetrics'

// Before fetching price data
const beforeCalls = supabaseCallCount

await priceRepository.loadMinute('stock', 'AAPL', fromIso, toIso)

if (supabaseCallCount === beforeCalls) {
  cacheMetrics.recordHit('price_minute', 'stock|AAPL')
} else {
  cacheMetrics.recordMiss('price_minute', 'stock|AAPL')
}
```

### Step 4: Monitor Cache Performance

```typescript
// Get stats for a specific cache
const stats = cacheMetrics.getStats('price_minute')

console.log(`Price cache hit rate: ${stats.hitRate}%`)
console.log(`Total requests: ${stats.total}`)
console.log(`API calls saved: ${stats.hits}`)

// Check if cache is performing well (>80% hit rate)
if (cacheMetrics.isPerformant('price_minute', 80)) {
  console.log('✅ Cache is working great!')
} else {
  console.warn('⚠️ Cache hit rate is low')
}
```

### Step 5: Get Recommendations

```typescript
const recommendations = cacheMetrics.getRecommendations('price_minute')

recommendations.forEach(rec => console.log(rec))

// Example output:
// ✅ Good cache performance (87% hit rate)
// ⚠️ 2 frequently-accessed keys have low hit rates
//    - stock|TSLA: 25% hit rate
//    - crypto|BTC: 30% hit rate
```

### Step 6: Export Metrics for Analytics

```typescript
// Export metrics to send to analytics service
const metrics = cacheMetrics.export()

// Send to your analytics
analytics.track('cache_performance', metrics)

// Or save to file for analysis
console.log(JSON.stringify(metrics, null, 2))
```

### Step 7: Reset Metrics

```typescript
// Reset specific cache
cacheMetrics.reset('price_minute')

// Reset all caches
cacheMetrics.reset()
```

## Real-World Usage Example

```typescript
// In your useNetWorthRealtime composable:
import { cacheMetrics } from '@/utils/cacheMetrics'

async function loadPriceData() {
  const symbols = ['AAPL', 'GOOGL', 'MSFT']

  for (const symbol of symbols) {
    const beforeCalls = apiCallCount

    const data = await priceRepository.loadMinute(
      'stock',
      symbol,
      fromIso,
      toIso
    )

    // Track cache hit/miss
    if (apiCallCount === beforeCalls) {
      cacheMetrics.recordHit('realtime_chart', `stock|${symbol}`)
    } else {
      cacheMetrics.recordMiss('realtime_chart', `stock|${symbol}`)
    }
  }

  // Log performance after loading
  const stats = cacheMetrics.getStats('realtime_chart')
  console.log(`Loaded ${symbols.length} symbols with ${stats.hitRate}% cache hit rate`)
}
```

## Debugging Poor Cache Performance

If you see low hit rates:

### 1. Check Cache Key Consistency

```typescript
// Log cache keys to verify they're the same
const key1 = getNormalizedRange('1H', new Date('2025-01-01T14:27:37.123Z'))
const key2 = getNormalizedRange('1H', new Date('2025-01-01T14:27:37.999Z'))

console.log(key1.fromIso === key2.fromIso) // Should be true
```

### 2. Verify Cache Coverage

```typescript
// Check what's in the cache
const cache = usePriceDataStore().minuteData
console.log('Cached symbols:', Array.from(cache.keys()))

// Check specific entry
const entry = cache.get('stock|AAPL')
console.log('AAPL cache range:', entry?.fromIso, 'to', entry?.toIso)
```

### 3. Monitor In-Flight Deduplication

```typescript
// Make concurrent requests
const promises = Array.from({ length: 5 }, () =>
  priceRepository.loadMinute('stock', 'AAPL', fromIso, toIso)
)

const results = await Promise.all(promises)

// All should be identical (deduplication working)
console.log('All identical?', results.every(r => r === results[0]))
```

## Production Metrics

In production, you can:

1. **Enable metrics for specific users:**
```typescript
// Enable for admin users only
if (user.isAdmin) {
  cacheMetrics.setEnabled(true)
}
```

2. **Send to analytics periodically:**
```typescript
setInterval(() => {
  const metrics = cacheMetrics.export()
  analytics.track('cache_stats', metrics)
}, 60000) // Every minute
```

3. **Alert on poor performance:**
```typescript
const stats = cacheMetrics.getStats('price_minute')

if (stats.total > 100 && stats.hitRate < 50) {
  alerting.warn('Cache hit rate below 50%', stats)
}
```

## Expected Hit Rates

Based on your app usage:

| Cache Type | Expected Hit Rate | Why |
|------------|------------------|-----|
| `price_minute` | 80-95% | Users frequently pan/zoom same symbols |
| `price_daily` | 90-98% | Historical data rarely changes |
| `fx_rates` | 95-99% | Same currency pairs requested often |
| `realtime_chart` | 70-85% | Frequent updates, but shared across users |

If your hit rates are below these thresholds, investigate:
- Cache key consistency (time normalization)
- Cache TTL (too short?)
- Request patterns (too many unique ranges?)
