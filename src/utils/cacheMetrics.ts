/**
 * Cache Performance Metrics Tracker
 *
 * Use this to monitor cache hit/miss rates in development and production.
 * Helps identify caching issues and optimize performance.
 *
 * Usage:
 * ```typescript
 * import { cacheMetrics } from '@/utils/cacheMetrics'
 *
 * // Track cache hit
 * cacheMetrics.recordHit('price_cache', 'stock|AAPL')
 *
 * // Track cache miss
 * cacheMetrics.recordMiss('price_cache', 'stock|AAPL')
 *
 * // Get stats
 * const stats = cacheMetrics.getStats('price_cache')
 * console.log(`Hit rate: ${stats.hitRate}%`)
 *
 * // View all metrics in console
 * cacheMetrics.logStats()
 * ```
 */

interface CacheStats {
  hits: number
  misses: number
  total: number
  hitRate: number
  missRate: number
  lastHit?: number
  lastMiss?: number
}

interface CacheEntry {
  hits: number
  misses: number
  keyHits: Map<string, number> // Track per-key hits
  keyMisses: Map<string, number> // Track per-key misses
}

class CacheMetrics {
  private caches = new Map<string, CacheEntry>()
  private enabled = import.meta.env.DEV // Only enable in development by default

  /**
   * Enable or disable metrics tracking
   */
  setEnabled(enabled: boolean) {
    this.enabled = enabled
  }

  /**
   * Record a cache hit
   */
  recordHit(cacheName: string, key?: string) {
    if (!this.enabled) return

    const entry = this.getOrCreateEntry(cacheName)
    entry.hits++

    if (key) {
      const count = entry.keyHits.get(key) || 0
      entry.keyHits.set(key, count + 1)
    }
  }

  /**
   * Record a cache miss
   */
  recordMiss(cacheName: string, key?: string) {
    if (!this.enabled) return

    const entry = this.getOrCreateEntry(cacheName)
    entry.misses++

    if (key) {
      const count = entry.keyMisses.get(key) || 0
      entry.keyMisses.set(key, count + 1)
    }
  }

  /**
   * Get statistics for a specific cache
   */
  getStats(cacheName: string): CacheStats {
    const entry = this.caches.get(cacheName)

    if (!entry) {
      return {
        hits: 0,
        misses: 0,
        total: 0,
        hitRate: 0,
        missRate: 0,
      }
    }

    const total = entry.hits + entry.misses
    const hitRate = total > 0 ? (entry.hits / total) * 100 : 0
    const missRate = total > 0 ? (entry.misses / total) * 100 : 0

    return {
      hits: entry.hits,
      misses: entry.misses,
      total,
      hitRate: Number(hitRate.toFixed(2)),
      missRate: Number(missRate.toFixed(2)),
    }
  }

  /**
   * Get all cache statistics
   */
  getAllStats(): Map<string, CacheStats> {
    const stats = new Map<string, CacheStats>()

    for (const [cacheName] of this.caches) {
      stats.set(cacheName, this.getStats(cacheName))
    }

    return stats
  }

  /**
   * Get top N keys by hit count for a cache
   */
  getTopKeys(cacheName: string, limit = 10): Array<{ key: string; hits: number; misses: number; hitRate: number }> {
    const entry = this.caches.get(cacheName)
    if (!entry) return []

    const keyStats: Array<{ key: string; hits: number; misses: number; hitRate: number }> = []

    // Combine hits and misses for all keys
    const allKeys = new Set([...entry.keyHits.keys(), ...entry.keyMisses.keys()])

    for (const key of allKeys) {
      const hits = entry.keyHits.get(key) || 0
      const misses = entry.keyMisses.get(key) || 0
      const total = hits + misses
      const hitRate = total > 0 ? (hits / total) * 100 : 0

      keyStats.push({ key, hits, misses, hitRate: Number(hitRate.toFixed(2)) })
    }

    // Sort by total accesses (hits + misses) descending
    return keyStats.sort((a, b) => (b.hits + b.misses) - (a.hits + a.misses)).slice(0, limit)
  }

  /**
   * Log statistics to console (useful for debugging)
   */
  logStats() {
    if (!this.enabled) {
      return
    }

    console.group('📊 Cache Performance Metrics')

    const allStats = this.getAllStats()

    if (allStats.size === 0) {
      console.groupEnd()
      return
    }

    for (const [cacheName, stats] of allStats) {
      console.groupCollapsed(`${cacheName} (${stats.hitRate}% hit rate)`)
      console.table({
        Hits: stats.hits,
        Misses: stats.misses,
        Total: stats.total,
        'Hit Rate': `${stats.hitRate}%`,
        'Miss Rate': `${stats.missRate}%`,
      })

      // Show top keys
      const topKeys = this.getTopKeys(cacheName, 5)
      if (topKeys.length > 0) {
        console.table(topKeys)
      }

      console.groupEnd()
    }

    console.groupEnd()
  }

  /**
   * Reset all metrics
   */
  reset(cacheName?: string) {
    if (cacheName) {
      this.caches.delete(cacheName)
    } else {
      this.caches.clear()
    }
  }

  /**
   * Get or create cache entry
   */
  private getOrCreateEntry(cacheName: string): CacheEntry {
    let entry = this.caches.get(cacheName)

    if (!entry) {
      entry = {
        hits: 0,
        misses: 0,
        keyHits: new Map(),
        keyMisses: new Map(),
      }
      this.caches.set(cacheName, entry)
    }

    return entry
  }

  /**
   * Check if a cache has good performance (>80% hit rate)
   */
  isPerformant(cacheName: string, threshold = 80): boolean {
    const stats = this.getStats(cacheName)
    return stats.total > 0 && stats.hitRate >= threshold
  }

  /**
   * Get recommendations for improving cache performance
   */
  getRecommendations(cacheName: string): string[] {
    const stats = this.getStats(cacheName)
    const recommendations: string[] = []

    if (stats.total === 0) {
      recommendations.push('No cache activity recorded yet')
      return recommendations
    }

    if (stats.hitRate < 50) {
      recommendations.push(`⚠️ Low hit rate (${stats.hitRate}%) - Consider increasing cache coverage`)
    }

    if (stats.hitRate >= 80) {
      recommendations.push(`✅ Good cache performance (${stats.hitRate}% hit rate)`)
    }

    if (stats.missRate > 50) {
      recommendations.push(`⚠️ High miss rate (${stats.missRate}%) - Check cache key consistency`)
    }

    // Check top keys
    const topKeys = this.getTopKeys(cacheName, 5)
    const lowHitRateKeys = topKeys.filter(k => k.hitRate < 30)

    if (lowHitRateKeys.length > 0) {
      recommendations.push(
        `⚠️ ${lowHitRateKeys.length} frequently-accessed keys have low hit rates - investigate:`
      )
      lowHitRateKeys.forEach(k => {
        recommendations.push(`   - ${k.key}: ${k.hitRate}% hit rate`)
      })
    }

    return recommendations
  }

  /**
   * Export metrics to JSON (for analytics)
   */
  export(): Record<string, any> {
    const exported: Record<string, any> = {}

    for (const [cacheName, _entry] of this.caches) {
      exported[cacheName] = {
        stats: this.getStats(cacheName),
        topKeys: this.getTopKeys(cacheName, 10),
      }
    }

    return exported
  }
}

// Export singleton instance
export const cacheMetrics = new CacheMetrics()

// Expose to window for debugging in browser console
if (typeof window !== 'undefined' && import.meta.env.DEV) {
  ;(window as any).cacheMetrics = cacheMetrics
}
