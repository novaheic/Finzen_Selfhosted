import { onBeforeUnmount, getCurrentInstance } from 'vue'

/**
 * Centralized cleanup composable to prevent memory leaks
 * 
 * Usage:
 *   const { registerTimeout, registerInterval, registerEventListener, registerCleanup } = useCleanup()
 *   
 *   // Register a timeout - automatically cleared on unmount
 *   registerTimeout(() => console.log('fired'), 1000)
 *   
 *   // Register an interval - automatically cleared on unmount
 *   registerInterval(() => poll(), 5000)
 *   
 *   // Register an event listener - automatically removed on unmount
 *   registerEventListener(document, 'visibilitychange', handleVisibility)
 *   
 *   // Register arbitrary cleanup function
 *   registerCleanup(() => chart.destroy())
 */

interface EventListenerEntry {
  target: EventTarget
  event: string
  handler: EventListenerOrEventListenerObject
  options?: AddEventListenerOptions | boolean
}

export function useCleanup() {
  const timeouts = new Set<number>()
  const intervals = new Set<number>()
  const eventListeners: EventListenerEntry[] = []
  const cleanupFns: Array<() => void> = []
  
  /**
   * Register a timeout that will be automatically cleared on component unmount
   * Returns the timeout ID for manual clearing if needed
   */
  const registerTimeout = (
    callback: () => void,
    delay: number
  ): number => {
    const id = window.setTimeout(() => {
      timeouts.delete(id)
      callback()
    }, delay)
    timeouts.add(id)
    return id
  }
  
  /**
   * Clear a specific timeout early
   */
  const clearRegisteredTimeout = (id: number): void => {
    if (timeouts.has(id)) {
      window.clearTimeout(id)
      timeouts.delete(id)
    }
  }
  
  /**
   * Register an interval that will be automatically cleared on component unmount
   * Returns the interval ID for manual clearing if needed
   */
  const registerInterval = (
    callback: () => void,
    delay: number
  ): number => {
    const id = window.setInterval(callback, delay)
    intervals.add(id)
    return id
  }
  
  /**
   * Clear a specific interval early
   */
  const clearRegisteredInterval = (id: number): void => {
    if (intervals.has(id)) {
      window.clearInterval(id)
      intervals.delete(id)
    }
  }
  
  /**
   * Register an event listener that will be automatically removed on component unmount
   */
  function registerEventListener<K extends keyof WindowEventMap>(
    target: Window,
    event: K,
    handler: (ev: WindowEventMap[K]) => void,
    options?: AddEventListenerOptions | boolean
  ): void
  function registerEventListener<K extends keyof DocumentEventMap>(
    target: Document,
    event: K,
    handler: (ev: DocumentEventMap[K]) => void,
    options?: AddEventListenerOptions | boolean
  ): void
  function registerEventListener(
    target: EventTarget,
    event: string,
    handler: EventListenerOrEventListenerObject,
    options?: AddEventListenerOptions | boolean
  ): void
  function registerEventListener(
    target: EventTarget,
    event: string,
    handler: EventListenerOrEventListenerObject,
    options?: AddEventListenerOptions | boolean
  ): void {
    target.addEventListener(event, handler, options)
    eventListeners.push({ target, event, handler, options })
  }
  
  /**
   * Register an arbitrary cleanup function to be called on component unmount
   * Useful for cleaning up chart instances, observers, etc.
   */
  const registerCleanup = (fn: () => void): void => {
    cleanupFns.push(fn)
  }
  
  /**
   * Manually trigger all cleanup (useful for testing or early cleanup)
   */
  const runAllCleanup = (): void => {
    // Clear all timeouts
    for (const id of timeouts) {
      window.clearTimeout(id)
    }
    timeouts.clear()
    
    // Clear all intervals
    for (const id of intervals) {
      window.clearInterval(id)
    }
    intervals.clear()
    
    // Remove all event listeners
    for (const entry of eventListeners) {
      entry.target.removeEventListener(entry.event, entry.handler, entry.options)
    }
    eventListeners.length = 0
    
    // Run all cleanup functions
    for (const fn of cleanupFns) {
      try {
        fn()
      } catch (e) {
        console.warn('[useCleanup] Cleanup function threw:', e)
      }
    }
    cleanupFns.length = 0
  }
  
  // Only register onBeforeUnmount if we're in a component context
  if (getCurrentInstance()) {
    onBeforeUnmount(runAllCleanup)
  }
  
  return {
    registerTimeout,
    clearRegisteredTimeout,
    registerInterval,
    clearRegisteredInterval,
    registerEventListener,
    registerCleanup,
    runAllCleanup,
    // Expose counts for debugging
    get pendingTimeouts() { return timeouts.size },
    get pendingIntervals() { return intervals.size },
    get pendingListeners() { return eventListeners.length },
    get pendingCleanups() { return cleanupFns.length }
  }
}

