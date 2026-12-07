/**
 * Simple, type-safe event bus for Supabase-related events.
 * Prevents circular dependencies between request wrapper and auth store.
 */

export type SupabaseEventType = 'auth-error' | 'network-error'

export interface SupabaseAuthErrorEvent {
  error: any
  context: string
}

export interface SupabaseNetworkErrorEvent {
  error: any
  context: string
  isTimeout: boolean
}

type SupabaseEventMap = {
  'auth-error': SupabaseAuthErrorEvent
  'network-error': SupabaseNetworkErrorEvent
}

type EventListener<T extends SupabaseEventType> = (event: SupabaseEventMap[T]) => void | Promise<void>

class SupabaseEventBus {
  private listeners = new Map<SupabaseEventType, Set<EventListener<any>>>()

  /**
   * Register an event listener
   */
  on<T extends SupabaseEventType>(eventType: T, listener: EventListener<T>): () => void {
    if (!this.listeners.has(eventType)) {
      this.listeners.set(eventType, new Set())
    }

    this.listeners.get(eventType)!.add(listener)

    // Return unsubscribe function
    return () => {
      this.listeners.get(eventType)?.delete(listener)
    }
  }

  /**
   * Emit an event to all registered listeners
   */
  emit<T extends SupabaseEventType>(eventType: T, event: SupabaseEventMap[T]): void {
    const listeners = this.listeners.get(eventType)
    if (!listeners || listeners.size === 0) return

    // Call all listeners (fire and forget for async listeners)
    listeners.forEach(listener => {
      try {
        void listener(event)
      } catch (err) {
        console.error(`[SupabaseEventBus] Listener error for ${eventType}:`, err)
      }
    })
  }

  /**
   * Remove all listeners for an event type (or all events if no type specified)
   */
  clear(eventType?: SupabaseEventType): void {
    if (eventType) {
      this.listeners.delete(eventType)
    } else {
      this.listeners.clear()
    }
  }
}

// Singleton instance
export const supabaseEvents = new SupabaseEventBus()
