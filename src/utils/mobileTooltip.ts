/**
 * Utility functions for mobile-friendly tooltip behavior
 * Handles auto-dismiss, tap-outside, and scroll detection for touch devices
 */

/**
 * Detect if the current device is a touch device
 */
export const isTouchDevice = (): boolean => {
  return 'ontouchstart' in window || navigator.maxTouchPoints > 0
}

/**
 * Setup mobile tooltip auto-dismiss behavior
 * @param tooltipElement - The tooltip DOM element
 * @param chartCanvas - The chart canvas element
 * @param dismissCallback - Function to call when tooltip should be dismissed
 * @returns Cleanup function
 */
export const setupMobileTooltipDismiss = (
  tooltipElement: HTMLElement | null,
  chartCanvas: HTMLCanvasElement | null,
  dismissCallback: () => void
): (() => void) => {
  if (!isTouchDevice() || !tooltipElement || !chartCanvas) {
    return () => {} // No-op cleanup if not mobile or missing elements
  }

  let autoDismissTimer: number | null = null
  let touchStartHandler: ((e: TouchEvent) => void) | null = null
  let scrollHandler: ((e: Event) => void) | null = null
  let touchEndHandler: ((e: TouchEvent) => void) | null = null

  const clearAutoDismiss = () => {
    if (autoDismissTimer !== null) {
      clearTimeout(autoDismissTimer)
      autoDismissTimer = null
    }
  }

  const startAutoDismiss = () => {
    clearAutoDismiss()
    // Auto-dismiss after 2.5 seconds on mobile
    autoDismissTimer = window.setTimeout(() => {
      dismissCallback()
    }, 2500)
  }

  // Start auto-dismiss when tooltip appears
  const checkTooltipVisible = () => {
    if (tooltipElement && tooltipElement.style.opacity !== '0' && tooltipElement.style.opacity !== '') {
      startAutoDismiss()
    }
  }

  // Check immediately and use MutationObserver for style changes
  checkTooltipVisible()
  const observer = new MutationObserver(checkTooltipVisible)
  if (tooltipElement) {
    observer.observe(tooltipElement, {
      attributes: true,
      attributeFilter: ['style']
    })
  }

  // Dismiss on tap outside the chart
  touchStartHandler = (e: TouchEvent) => {
    const touch = e.touches[0]
    if (!touch) return

    const chartRect = chartCanvas.getBoundingClientRect()
    const isInsideChart = 
      touch.clientX >= chartRect.left &&
      touch.clientX <= chartRect.right &&
      touch.clientY >= chartRect.top &&
      touch.clientY <= chartRect.bottom

    if (!isInsideChart) {
      dismissCallback()
    }
  }

  // Also dismiss on touch end outside
  touchEndHandler = (e: TouchEvent) => {
    const touch = e.changedTouches[0]
    if (!touch) return

    const chartRect = chartCanvas.getBoundingClientRect()
    const tooltipRect = tooltipElement?.getBoundingClientRect()
    
    const isInsideChart = 
      touch.clientX >= chartRect.left &&
      touch.clientX <= chartRect.right &&
      touch.clientY >= chartRect.top &&
      touch.clientY <= chartRect.bottom

    const isInsideTooltip = tooltipRect &&
      touch.clientX >= tooltipRect.left &&
      touch.clientX <= tooltipRect.right &&
      touch.clientY >= tooltipRect.top &&
      touch.clientY <= tooltipRect.bottom

    if (!isInsideChart && !isInsideTooltip) {
      dismissCallback()
    }
  }

  // Dismiss on scroll
  scrollHandler = () => {
    dismissCallback()
  }

  // Add event listeners
  document.addEventListener('touchstart', touchStartHandler, { passive: true })
  document.addEventListener('touchend', touchEndHandler, { passive: true })
  window.addEventListener('scroll', scrollHandler, { passive: true, capture: true })

  // Cleanup function
  return () => {
    clearAutoDismiss()
    observer.disconnect()
    if (touchStartHandler) {
      document.removeEventListener('touchstart', touchStartHandler)
    }
    if (touchEndHandler) {
      document.removeEventListener('touchend', touchEndHandler)
    }
    if (scrollHandler) {
      window.removeEventListener('scroll', scrollHandler, { capture: true })
    }
  }
}
