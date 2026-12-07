import { ref, onMounted, onUnmounted, type Ref } from 'vue'

/**
 * Composable for intelligent dropdown positioning that works well on mobile/tablet
 * 
 * Key features:
 * - Uses absolute positioning on mobile/tablet (scrolls with content)
 * - Uses fixed positioning on desktop (stays in place)
 * - Handles virtual keyboard on mobile
 * - Smooth repositioning on scroll/resize
 */

export interface DropdownPositionOptions {
  /**
   * Ref to the input/trigger element
   */
  triggerRef: Ref<HTMLElement | null>
  
  /**
   * Whether the dropdown is currently shown
   */
  isOpen: Ref<boolean>
  
  /**
   * Optional: Maximum height for dropdown
   * Default: 240px
   */
  maxHeight?: number
  
  /**
   * Optional: Minimum height for dropdown
   * Default: 120px
   */
  minHeight?: number
  
  /**
   * Optional: Offset from trigger element
   * Default: 4px
   */
  offset?: number
}

export function useDropdownPosition(options: DropdownPositionOptions) {
  const {
    triggerRef,
    isOpen,
    maxHeight = 240,
    minHeight = 120,
    offset = 4
  } = options

  const dropdownStyle = ref<Record<string, string>>({})

  /**
   * Calculate dropdown position
   * Always use fixed positioning for teleported dropdowns
   */
  const updatePosition = () => {
    if (!triggerRef.value || !isOpen.value) return

    const trigger = triggerRef.value
    const rect = trigger.getBoundingClientRect()
    
    // Use visual viewport for better mobile keyboard handling
    const viewportHeight = window.visualViewport?.height || window.innerHeight
    const spaceBelow = viewportHeight - rect.bottom - offset

    // Determine if dropdown should open upward
    const openUpward = spaceBelow < minHeight && rect.top > spaceBelow

    let calculatedHeight = Math.min(maxHeight, Math.max(minHeight, spaceBelow - 10))
    
    if (openUpward) {
      const spaceAbove = rect.top - offset - 10
      calculatedHeight = Math.min(maxHeight, Math.max(minHeight, spaceAbove))
      
      dropdownStyle.value = {
        position: 'fixed',
        left: `${rect.left}px`,
        bottom: `${viewportHeight - rect.top + offset}px`,
        width: `${rect.width}px`,
        maxHeight: `${calculatedHeight}px`,
        zIndex: '9999'
      }
    } else {
      dropdownStyle.value = {
        position: 'fixed',
        left: `${rect.left}px`,
        top: `${rect.bottom + offset}px`,
        width: `${rect.width}px`,
        maxHeight: `${calculatedHeight}px`,
        zIndex: '9999'
      }
    }
  }

  /**
   * Throttled update for performance
   */
  let updateTimeout: ReturnType<typeof setTimeout> | null = null
  const throttledUpdate = () => {
    if (updateTimeout) return
    
    updateTimeout = setTimeout(() => {
      updatePosition()
      updateTimeout = null
    }, 16) // ~60fps
  }

  /**
   * Handle scroll events
   * Only update if dropdown is open
   */
  const handleScroll = () => {
    if (isOpen.value) {
      throttledUpdate()
    }
  }

  /**
   * Handle resize events
   */
  const handleResize = () => {
    if (isOpen.value) {
      updatePosition()
    }
  }

  /**
   * Handle visual viewport changes (mobile keyboard)
   */
  const handleVisualViewportResize = () => {
    if (isOpen.value) {
      updatePosition()
    }
  }

  // Set up event listeners
  onMounted(() => {
    // Capture phase for scroll to catch all scroll events
    window.addEventListener('scroll', handleScroll, true)
    window.addEventListener('resize', handleResize)
    
    // Visual viewport API for mobile keyboard handling
    if (window.visualViewport) {
      window.visualViewport.addEventListener('resize', handleVisualViewportResize)
      window.visualViewport.addEventListener('scroll', handleVisualViewportResize)
    }
  })

  onUnmounted(() => {
    window.removeEventListener('scroll', handleScroll, true)
    window.removeEventListener('resize', handleResize)
    
    if (window.visualViewport) {
      window.visualViewport.removeEventListener('resize', handleVisualViewportResize)
      window.visualViewport.removeEventListener('scroll', handleVisualViewportResize)
    }
    
    if (updateTimeout) {
      clearTimeout(updateTimeout)
    }
  })

  return {
    dropdownStyle,
    updatePosition
  }
}
