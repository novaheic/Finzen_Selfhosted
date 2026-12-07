<template>
  <div>
    <div class="h-[82vh] min-h-[550px] overflow-visible">
      <canvas ref="canvasRef"></canvas>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, onMounted, onBeforeUnmount, watch, nextTick, computed } from 'vue'
import { useRouter } from 'vue-router'
import { Chart } from 'chart.js'
import { SankeyController, Flow } from 'chartjs-chart-sankey'
import type { Transaction, BudgetCategory } from '@/types'
import { setupMobileTooltipDismiss } from '@/utils/mobileTooltip'

// Register the Sankey controller and Flow element
Chart.register(SankeyController, Flow)

const props = defineProps<{
  transactions: Transaction[]
  categories: BudgetCategory[]
  formatCurrency: (n: number) => string
  accountTypes: any[]
  accounts?: any[] // Accounts for filtering by account IDs
  dateRange?: string // SpendingRange value (e.g., 'this_month', 'this_year', etc.)
}>()

const router = useRouter()
const canvasRef = ref<HTMLCanvasElement | null>(null)
let chartInstance: Chart | null = null

// Track window width for responsive behavior
const windowWidth = ref(typeof window !== 'undefined' ? window.innerWidth : 1920)

// Detect if device is touch-enabled or mobile/tablet (to disable navigation on tap)
const isTouchDevice = computed(() => {
  // Check for touch capability
  const hasTouch = typeof window !== 'undefined' && ('ontouchstart' in window || navigator.maxTouchPoints > 0)
  // Consider tablet/mobile if screen width is less than 1024px (typical tablet breakpoint)
  const isMobileSize = windowWidth.value < 1024
  return hasTouch && isMobileSize
})

// Shared color palette (matches spending trends & composition charts)
const sharedPalette = [
  '#fc5c65', '#45aaf2', '#f7b731', '#8854d0', '#26de81',
  '#fd9644', '#2d98da', '#a55eea', '#20bf6b', '#fa8231',
  '#4b7bec', '#fed330', '#2bcbba', '#eb3b5a', '#4b6584',
  '#0fb9b1', '#a5b1c2', '#778ca3', '#d1d8e0', '#3867d6'
]

// Neutral blending colors for intermediate nodes (smoother gradient transitions)
const neutralColors = {
  'Total Funds': '#a5b1c2',      // Soft gray-blue that blends well
  'Total Spent': '#a5b1c2',   // Same neutral for consistency
  'Invested': '#a5b1c2',          // Neutral for investment flows
  'Stocks': '#a5b1c2',            // Asset class intermediate nodes
  'Crypto': '#a5b1c2',
  'Forex': '#a5b1c2',
  'Commodities': '#a5b1c2',
  'Real Estate': '#a5b1c2',
  'Other Investments': '#a5b1c2',
  'Savings': '#a5b1c2',           // Off-budget transfers (positive balance)
  'Debts': '#a5b1c2'              // Off-budget transfers (negative balance)
}

// Stable color assignment based on node name
// Tags use subcategory color if tag name matches subcategory name
// Intermediate nodes use neutral colors for smoother gradients
const getNodeColor = (nodeId: string): string => {
  // Use neutral color for key intermediate nodes to create smoother gradients
  if (neutralColors[nodeId as keyof typeof neutralColors]) {
    return neutralColors[nodeId as keyof typeof neutralColors]
  }
  
  // Check if this is a tag
  if (nodeId.endsWith(' (Tag)')) {
    // Remove " (Tag)" suffix
    const withoutSuffix = nodeId.slice(0, -6)
    
    // Check if there's a subcategory prefix (format: "SubcategoryName: TagName")
    const colonIndex = withoutSuffix.lastIndexOf(': ')
    if (colonIndex !== -1) {
      // Has subcategory prefix: extract subcategory and tag name
      const subcategoryName = withoutSuffix.slice(0, colonIndex)
      const tagName = withoutSuffix.slice(colonIndex + 2)
      
      // If tag name equals subcategory name, use subcategory's color
      if (tagName === subcategoryName) {
        const hash = subcategoryName.split('').reduce((acc, char) => acc + char.charCodeAt(0), 0)
        return sharedPalette[hash % sharedPalette.length]
      }
    } else {
      // No subcategory prefix: tag name IS the subcategory name
      // Use the subcategory's color
      const hash = withoutSuffix.split('').reduce((acc, char) => acc + char.charCodeAt(0), 0)
      return sharedPalette[hash % sharedPalette.length]
    }
  }
  
  // For non-tags or tags where name doesn't match subcategory, use standard hash
  const hash = nodeId.split('').reduce((acc, char) => acc + char.charCodeAt(0), 0)
  return sharedPalette[hash % sharedPalette.length]
}

// Convert hex to rgba with explicit full opacity to override library defaults
const hexToRgba = (hex: string, alpha: number = 1.0): string => {
  const r = parseInt(hex.slice(1, 3), 16)
  const g = parseInt(hex.slice(3, 5), 16)
  const b = parseInt(hex.slice(5, 7), 16)
  return `rgba(${r}, ${g}, ${b}, ${alpha})`
}

// Darken color for better visibility in light mode
const darkenColor = (hex: string, amount: number): string => {
  const r = Math.max(0, parseInt(hex.slice(1, 3), 16) - amount)
  const g = Math.max(0, parseInt(hex.slice(3, 5), 16) - amount)
  const b = Math.max(0, parseInt(hex.slice(5, 7), 16) - amount)
  return `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${b.toString(16).padStart(2, '0')}`
}

// Get flow color with explicit full opacity to prevent fading
// Darken colors in light mode for better visibility
const getFlowColor = (nodeId: string): string => {
  const isDark = document.documentElement.classList.contains('dark')
  let baseColor = getNodeColor(nodeId)
  
  // In light mode, darken colors by 15% for better visibility
  if (!isDark) {
    baseColor = darkenColor(baseColor, 15)
  }
  
  // Use rgba with alpha 1.0 to ensure full opacity and override library defaults
  return hexToRgba(baseColor, 1.0)
}

// Dark mode detection
const isDarkMode = ref(document.documentElement.classList.contains('dark'))
let darkModeObserver: MutationObserver | null = null

// External tooltip element for Sankey chart (matching SpendingTrendsChart style)
let sankeyTooltipEl: HTMLDivElement | null = null
let sankeyMouseMoveHandler: ((e: MouseEvent) => void) | null = null
let mobileTooltipCleanup: (() => void) | null = null
let canvasTouchEndHandler: ((e: TouchEvent) => void) | null = null
let canvasTouchStartHandler: ((e: TouchEvent) => void) | null = null
let canvasTouchMoveHandler: ((e: TouchEvent) => void) | null = null
// Simple touch detection for tooltip persistence (doesn't require small screen)
const hasTouchSupport = typeof window !== 'undefined' && ('ontouchstart' in window || navigator.maxTouchPoints > 0)
// Track if current interaction is via touch (vs mouse) - for hybrid devices
let isCurrentInteractionTouch = false
// Flag to keep tooltip visible on touch devices until explicitly dismissed
let keepMobileTooltipVisible = false
// Timestamp when tooltip was shown - prevents rapid hide calls from Chart.js
let tooltipShownAt = 0
// Track touch movement to detect scroll vs tap
let touchStartPos: { x: number; y: number } | null = null
let isScrolling = false
const SCROLL_THRESHOLD = 10 // pixels of movement to consider it a scroll
// Wait for tap confirmation before showing tooltip (prevents showing during scroll)
let waitingForTapConfirmation = false
let pendingTooltipContext: any = null

const renderSankeyTooltip = (context: any) => {
  const { chart, tooltip } = context
  
  // Create tooltip element on first call
  if (!sankeyTooltipEl) {
    sankeyTooltipEl = document.createElement('div')
    sankeyTooltipEl.style.position = 'fixed'
    sankeyTooltipEl.style.pointerEvents = 'none'
    sankeyTooltipEl.style.zIndex = '9999'
    sankeyTooltipEl.style.transition = 'opacity 0.1s ease'
    document.body.appendChild(sankeyTooltipEl)
  }
  
  const el = sankeyTooltipEl
  const canvas = chart.canvas as HTMLCanvasElement

  // Hide if no tooltip
  if (tooltip.opacity === 0) {
    // Only persist tooltip for actual touch interactions (not mouse on hybrid devices)
    // Also check timestamp to prevent rapid hide calls right after showing
    const timeSinceShown = Date.now() - tooltipShownAt
    if (isCurrentInteractionTouch && (keepMobileTooltipVisible || timeSinceShown < 500)) {
      // Don't hide - let the mobile dismiss handlers handle it
      return
    }

    el.style.opacity = '0'
    isCurrentInteractionTouch = false
    keepMobileTooltipVisible = false
    tooltipShownAt = 0
    waitingForTapConfirmation = false
    pendingTooltipContext = null
    // Remove mousemove listener when tooltip hides
    if (sankeyMouseMoveHandler) {
      canvas.removeEventListener('mousemove', sankeyMouseMoveHandler)
      sankeyMouseMoveHandler = null
    }
    // Cleanup mobile dismiss handlers when tooltip hides
    if (mobileTooltipCleanup) {
      mobileTooltipCleanup()
      mobileTooltipCleanup = null
    }
    return
  }

  // On touch devices, don't show tooltip immediately - wait for tap confirmation
  // This prevents tooltip from appearing during scroll gestures
  if (waitingForTapConfirmation) {
    // Store context for later use when tap is confirmed
    pendingTooltipContext = context
    el.style.opacity = '0'
    return
  }
  
  const isDark = document.documentElement.classList.contains('dark')
  const bg = isDark ? 'rgba(40, 40, 40, 0.95)' : 'rgba(255, 255, 255, 0.95)'
  const titleColor = isDark ? '#a1a1aa' : '#6b7280'
  const bodyColor = isDark ? '#f4f4f5' : '#111827'
  
  const dataPoints = tooltip.dataPoints || []
  if (dataPoints.length === 0) {
    el.style.opacity = '0'
    return
  }
  
  // Get flow data from the tooltip
  const dp = dataPoints[0]
  const dataItem = dp?.dataset?.data?.[dp?.dataIndex]
  if (!dataItem) {
    el.style.opacity = '0'
    return
  }
  
  const fromLabel = getDisplayLabel(dataItem.from)
  const toLabel = getDisplayLabel(dataItem.to)
  const flow = typeof dataItem.flow === 'number' ? dataItem.flow : 0
  const toColor = getNodeColor(dataItem.to)

  // For income sources flowing into "Total Funds", flip the display logic
  // Show: "Salary (50% of Total Funds)" instead of "Total Funds (100% of Salary)"
  const isIncomeFlow = dataItem.to === 'Total Funds'

  // Calculate percentage based on flow direction
  let mainNodeLabel: string
  let percentageOfLabel: string
  let percentage: number

  if (isIncomeFlow) {
    // Income source -> Total Funds: show source as main, percentage of Total Funds
    mainNodeLabel = fromLabel
    percentageOfLabel = toLabel
    const totalOutAmount = nodeTotals.get(dataItem.to) || 0
    percentage = totalOutAmount > 0 ? Math.round((flow / totalOutAmount) * 100) : 0
  } else {
    // Normal flow: show destination as main, percentage of source
    mainNodeLabel = toLabel
    percentageOfLabel = fromLabel
    const parentTotal = nodeTotals.get(dataItem.from) || 0
    percentage = parentTotal > 0 ? Math.round((flow / parentTotal) * 100) : 0
  }

  el.style.background = bg
  el.style.border = 'none'
  el.style.borderRadius = '8px'
  el.style.boxShadow = isDark
    ? '0 10px 30px rgba(0,0,0,0.45)'
    : '0 10px 30px rgba(0,0,0,0.12)'
  el.style.padding = '10px 12px'
  el.style.minWidth = '140px'
  el.style.opacity = '1'
  // Record when tooltip was shown (for touch device persistence)
  if (hasTouchSupport && tooltipShownAt === 0) {
    tooltipShownAt = Date.now()
  }
  el.style.fontFamily = 'Montserrat, sans-serif'
  el.style.fontSize = '13px'
  el.style.lineHeight = '1.45'
  el.style.color = bodyColor

  // Clear existing content
  el.innerHTML = ''

  // Add title: "MainLabel (XX% of PercentageOfLabel)"
  const titleDiv = document.createElement('div')
  titleDiv.style.marginBottom = '6px'
  titleDiv.style.color = titleColor
  titleDiv.style.fontWeight = '600'
  titleDiv.style.fontSize = '11px'

  // Main label
  const mainLabel = document.createElement('span')
  mainLabel.textContent = mainNodeLabel
  titleDiv.appendChild(mainLabel)

  // Percentage part (smaller font)
  const percentSpan = document.createElement('span')
  percentSpan.style.fontSize = '9px'
  percentSpan.style.fontWeight = '500'
  percentSpan.style.opacity = '0.85'
  percentSpan.textContent = ` (${percentage}% of ${percentageOfLabel})`
  titleDiv.appendChild(percentSpan)

  el.appendChild(titleDiv)

  // Add flow container
  const flowDiv = document.createElement('div')
  flowDiv.style.display = 'flex'
  flowDiv.style.alignItems = 'center'
  flowDiv.style.gap = '8px'

  // Add color box
  const colorSpan = document.createElement('span')
  colorSpan.style.display = 'inline-block'
  colorSpan.style.width = '12px'
  colorSpan.style.height = '12px'
  colorSpan.style.background = toColor
  colorSpan.style.borderRadius = '3px'
  colorSpan.style.flexShrink = '0'
  flowDiv.appendChild(colorSpan)

  // Add flow value
  const valueSpan = document.createElement('span')
  valueSpan.style.fontWeight = '600'
  valueSpan.style.color = bodyColor
  valueSpan.textContent = props.formatCurrency(flow)
  flowDiv.appendChild(valueSpan)

  el.appendChild(flowDiv)
  
  const rect = canvas.getBoundingClientRect()
  const tooltipHeight = el.offsetHeight || 80
  const tooltipWidth = el.offsetWidth || 140
  const margin = 10
  const offsetX = 16
  const offsetY = 24
  
  // Follow mouse position with offset
  const mouseX = chart._lastEvent?.x ?? (tooltip.caretX || 0)
  const mouseY = chart._lastEvent?.y ?? (tooltip.caretY || 0)
  
  // Calculate tooltip position relative to canvas
  let tooltipX = rect.left + mouseX + offsetX
  let tooltipY = rect.top + mouseY - offsetY
  
  // Constrain X position to stay within card bounds
  const maxX = rect.right - tooltipWidth - margin
  const minX = rect.left + margin
  if (tooltipX > maxX) {
    tooltipX = maxX
  } else if (tooltipX < minX) {
    tooltipX = minX
  }
  
  // Constrain Y position to stay within card bounds
  const maxY = rect.bottom - tooltipHeight - margin
  const minY = rect.top + margin
  if (tooltipY > maxY) {
    tooltipY = maxY
  } else if (tooltipY < minY) {
    tooltipY = minY
  }
  
  el.style.left = `${tooltipX}px`
  el.style.top = `${tooltipY}px`
  el.style.transform = 'none'
  
  // Set up mousemove listener for real-time tracking with bounds checking
  if (!sankeyMouseMoveHandler) {
    sankeyMouseMoveHandler = (e: MouseEvent) => {
      if (sankeyTooltipEl && sankeyTooltipEl.style.opacity !== '0') {
        const canvasRect = canvas.getBoundingClientRect()
        const elHeight = sankeyTooltipEl.offsetHeight || 80
        const elWidth = sankeyTooltipEl.offsetWidth || 140
        const safeMargin = 10
        
        // Calculate desired position
        let xPos = e.clientX + offsetX
        let yPos = e.clientY - offsetY
        
        // Constrain X to card bounds
        const maxX = canvasRect.right - elWidth - safeMargin
        const minX = canvasRect.left + safeMargin
        if (xPos > maxX) {
          xPos = maxX
        } else if (xPos < minX) {
          xPos = minX
        }
        
        // Constrain Y to card bounds
        const maxY = canvasRect.bottom - elHeight - safeMargin
        const minY = canvasRect.top + safeMargin
        if (yPos > maxY) {
          yPos = maxY
        } else if (yPos < minY) {
          yPos = minY
        }
        
        sankeyTooltipEl.style.left = `${xPos}px`
        sankeyTooltipEl.style.top = `${yPos}px`
      }
    }
    canvas.addEventListener('mousemove', sankeyMouseMoveHandler)
  }

  // Setup mobile tooltip dismiss behavior
  if (mobileTooltipCleanup) {
    mobileTooltipCleanup()
    mobileTooltipCleanup = null
  }

  // On actual touch interactions, mark that we want to keep the tooltip visible
  if (isCurrentInteractionTouch) {
    keepMobileTooltipVisible = true
  }

  const dismissTooltip = () => {
    // Clear flags and timestamp first so the next render will allow hiding
    isCurrentInteractionTouch = false
    keepMobileTooltipVisible = false
    tooltipShownAt = 0
    waitingForTapConfirmation = false
    pendingTooltipContext = null
    if (chart && chart.tooltip) {
      const tooltip = chart.tooltip as any
      tooltip.setActiveElements([], { x: 0, y: 0 })
      // Also clear hover state to unhighlight the segment
      chart.setActiveElements([])
      chart.update('none')
    }
  }

  mobileTooltipCleanup = setupMobileTooltipDismiss(
    el,
    canvas,
    dismissTooltip
  )

  // On touch devices, set up scroll detection and empty area tap handling
  if (hasTouchSupport) {
    // Track touch start position and mark as touch interaction
    if (!canvasTouchStartHandler) {
      canvasTouchStartHandler = (e: TouchEvent) => {
        const touch = e.touches[0]
        if (touch) {
          touchStartPos = { x: touch.clientX, y: touch.clientY }
          isScrolling = false
          isCurrentInteractionTouch = true // Mark this as a touch interaction
          waitingForTapConfirmation = true // Don't show tooltip until tap confirmed
          pendingTooltipContext = null
        }
      }
      canvas.addEventListener('touchstart', canvasTouchStartHandler, { passive: true })
    }

    // Detect scroll movement - if finger moves too much, hide tooltip immediately
    if (!canvasTouchMoveHandler) {
      canvasTouchMoveHandler = (e: TouchEvent) => {
        const touch = e.touches[0]
        if (touch && touchStartPos && !isScrolling) {
          const dx = Math.abs(touch.clientX - touchStartPos.x)
          const dy = Math.abs(touch.clientY - touchStartPos.y)
          if (dx > SCROLL_THRESHOLD || dy > SCROLL_THRESHOLD) {
            isScrolling = true
            // Immediately hide tooltip when scrolling detected
            dismissTooltip()
          }
        }
      }
      canvas.addEventListener('touchmove', canvasTouchMoveHandler, { passive: true })
    }

    // Handle touch end - show tooltip on tap, dismiss if tap on empty area
    if (!canvasTouchEndHandler) {
      canvasTouchEndHandler = (e: TouchEvent) => {
        const touch = e.changedTouches[0]
        if (!touch || !chartInstance) {
          touchStartPos = null
          waitingForTapConfirmation = false
          return
        }

        // If was scrolling, just reset state - don't show tooltip
        if (isScrolling) {
          touchStartPos = null
          isScrolling = false
          waitingForTapConfirmation = false
          pendingTooltipContext = null
          return
        }

        // Use Chart.js to check for elements at touch position
        const elements = chartInstance.getElementsAtEventForMode(
          { clientX: touch.clientX, clientY: touch.clientY } as MouseEvent,
          'nearest',
          { intersect: true },
          false
        )

        // Tap confirmed - now show the tooltip if we have a pending context
        waitingForTapConfirmation = false

        if (elements && elements.length > 0) {
          // Tapped on a flow element - show the tooltip
          if (pendingTooltipContext) {
            // Re-render tooltip now that tap is confirmed
            renderSankeyTooltip(pendingTooltipContext)
            pendingTooltipContext = null
          }
        } else {
          // Tapped on empty area - dismiss any existing tooltip
          dismissTooltip()
        }

        touchStartPos = null
      }
      canvas.addEventListener('touchend', canvasTouchEndHandler, { passive: true })
    }
  }
}

// Display helper: hide suffixes used for node disambiguation
const getDisplayLabel = (nodeId: string): string => {
  if (nodeId.endsWith(' (Tag)')) {
    // Remove " (Tag)" suffix
    const withoutSuffix = nodeId.slice(0, -6)
    // Remove subcategory prefix (everything before and including ": ")
    const colonIndex = withoutSuffix.lastIndexOf(': ')
    if (colonIndex !== -1) {
      return withoutSuffix.slice(colonIndex + 2)
    }
    return withoutSuffix
  }
  if (nodeId.endsWith(' (Source)')) return nodeId.slice(0, -9)
  // Asset classes and symbols are displayed as-is (no suffix to remove)
  return nodeId
}

// Calculate date range bounds from SpendingRange value
const getDateRangeBounds = (range: string | undefined): { dateFrom?: string; dateTo?: string } => {
  if (!range || range === 'all') {
    return {} // No date filter for 'all'
  }
  
  const now = new Date()
  const startOfMonthUTC = (d: Date) => new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1))
  const addMonthsUTC = (d: Date, delta: number) => new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + delta, 1))
  const monthKey = (d: Date) => `${d.getUTCFullYear()}-${String(d.getUTCMonth()+1).padStart(2,'0')}-01`
  const dateKey = (d: Date) => {
    const yyyy = d.getFullYear()
    const mm = String(d.getMonth() + 1).padStart(2, '0')
    const dd = String(d.getDate()).padStart(2, '0')
    return `${yyyy}-${mm}-${dd}`
  }
  
  const current = startOfMonthUTC(now)
  let dateFrom: string
  let dateTo: string
  
  if (range === 'this_month') {
    dateFrom = monthKey(current)
    const today = new Date()
    const tomorrow = new Date(today.getFullYear(), today.getMonth(), today.getDate() + 1)
    dateTo = dateKey(tomorrow)
  } else if (range === 'last_month') {
    dateFrom = monthKey(addMonthsUTC(current, -1))
    dateTo = monthKey(current)
  } else if (range === 'latest_3m') {
    dateFrom = monthKey(addMonthsUTC(current, -2))
    dateTo = monthKey(addMonthsUTC(current, 1))
  } else if (range === 'this_year') {
    dateFrom = `${now.getUTCFullYear()}-01-01`
    const today = new Date()
    const tomorrow = new Date(today.getFullYear(), today.getMonth(), today.getDate() + 1)
    dateTo = dateKey(tomorrow)
  } else if (range === 'last_year') {
    dateFrom = `${now.getUTCFullYear() - 1}-01-01`
    dateTo = `${now.getUTCFullYear()}-01-01`
  } else {
    return {} // Unknown range, no date filter
  }
  
  return { dateFrom, dateTo }
}

// Determine which column a node belongs to and navigate accordingly
const handleNodeClick = (nodeId: string) => {
  // On touch devices (tablet/mobile), don't navigate - just show tooltip
  if (isTouchDevice.value) {
    return
  }
  
  // Get date range bounds from current range
  const dateBounds = getDateRangeBounds(props.dateRange)
  const query: any = { ...dateBounds }
  // Column 1: Income Sources (nodes ending with " (Source)")
  if (nodeId.endsWith(' (Source)')) {
    // "From Savings" and "From Investments" just show all transfers in the time range
    if (nodeId === 'From Savings (Source)' || nodeId === 'From Investments (Source)') {
      query.transactionType = 'transfer'
    } else {
      query.transactionType = 'inflow'
    }
    router.push({ name: 'transactions', query })
    return
  }

  // Column 2: Total Funds, Total Spent, Invested
  if (nodeId === 'Total Funds' || nodeId === 'Total Spent' || nodeId === 'Invested') {
    query.transactionType = 'outflow'
    router.push({ name: 'transactions', query })
    return
  }
  
  // Investment asset classes (intermediate nodes: Stocks, Crypto, Forex, etc.)
  // These are intermediate nodes that group investments by type
  const investmentAssetClasses = ['Stocks', 'Crypto', 'Forex', 'Commodities', 'Real Estate', 'Other Investments', 'Savings', 'Debts']
  if (investmentAssetClasses.includes(nodeId)) {
    // Savings and Debts are budget categories, not account types
    if (nodeId === 'Savings' || nodeId === 'Debts') {
      const budgetCategory = props.categories.find(c =>
        c.name.toLowerCase() === nodeId.toLowerCase() && c.parent_id
      )
      if (budgetCategory) {
        query.categoryIds = budgetCategory.id
        query.transactionType = 'transfer'
        router.push({ name: 'transactions', query })
        return
      }
    }

    // Find all accounts matching this asset class
    const accountType = props.accountTypes.find(at => {
      const typeName = getInvestmentTypeName(at.id)
      return typeName === nodeId
    })
    if (accountType && props.accounts) {
      // Find all accounts with this account type
      const matchingAccounts = props.accounts.filter(acc => acc.account_type_id === accountType.id)
      if (matchingAccounts.length > 0) {
        // Navigate to transactions page with first account in route, and all account IDs in query
        // The transactions page can use accountIds query param to filter by multiple accounts
        query.accountIds = matchingAccounts.map(acc => acc.id).join(',')
        query.transactionType = 'transfer'
        router.push({
          name: 'transactions',
          params: { accountId: matchingAccounts[0].id },
          query
        })
        return
      }
    }
  }
  
  // Column 3: Master Categories (categories without parent_id)
  const masterCategory = props.categories.find(c => c.name === nodeId && !c.parent_id)
  if (masterCategory) {
    // Get all subcategories for this master category
    const subcategories = props.categories.filter(c => c.parent_id === masterCategory.id)
    if (subcategories.length > 0) {
      query.categoryIds = subcategories.map(c => c.id).join(',')
      router.push({ name: 'transactions', query })
      return
    }
  }
  
  // Column 4: Subcategories (categories with parent_id, or " (Direct)" nodes)
  if (nodeId.endsWith(' (Direct)')) {
    // Extract master category name - these are master categories with no subcategories
    const masterName = nodeId.slice(0, -9)
    const masterCategory = props.categories.find(c => c.name === masterName && !c.parent_id)
    if (masterCategory) {
      // Navigate to the master category itself (it has no subcategories, so filter by it)
      query.categoryId = masterCategory.id
      router.push({ name: 'transactions', query })
      return
    }
  } else {
    // Regular subcategory
    const subcategory = props.categories.find(c => c.name === nodeId && c.parent_id)
    if (subcategory) {
      query.categoryId = subcategory.id
      router.push({ name: 'transactions', query })
      return
    }
  }
  
  // Column 5: Tags (nodes ending with " (Tag)")
  if (nodeId.endsWith(' (Tag)')) {
    // Extract tag name (remove subcategory prefix and " (Tag)" suffix)
    const withoutSuffix = nodeId.slice(0, -6)
    const colonIndex = withoutSuffix.lastIndexOf(': ')
    const tagName = colonIndex !== -1 ? withoutSuffix.slice(colonIndex + 2) : withoutSuffix
    
    // Check if the tag name matches a subcategory name
    // This handles the case where the "tag" is derived from the subcategory 
    // (when payee field was left empty)
    const matchingSubcategory = props.categories.find(c => c.name === tagName && c.parent_id)
    if (matchingSubcategory) {
      // Filter by subcategory instead of payee - this catches both:
      // 1. Transactions with explicit payee matching subcategory name
      // 2. Transactions with empty payee where subcategory is shown as the "tag"
      query.categoryId = matchingSubcategory.id
      router.push({ name: 'transactions', query })
      return
    }
    
    // If no matching subcategory, search by payee (actual tag)
    query.payee = tagName
    router.push({ name: 'transactions', query })
    return
  }
  
  // Investment asset symbols (final nodes: AAPL, BTC, EUR, etc.)
  // These are final nodes showing individual assets
  // Check if this node is an asset symbol by checking if it's not a category, tag, or known intermediate node
  const isKnownIntermediate = investmentAssetClasses.includes(nodeId) || 
                               nodeId === 'Total Funds' || 
                               nodeId === 'Total Spent' || 
                               nodeId === 'Invested' ||
                               nodeId.endsWith(' (Source)') ||
                               nodeId.endsWith(' (Tag)') ||
                               nodeId.endsWith(' (Direct)')
  
  if (!isKnownIntermediate && props.accounts) {
    // Find all accounts matching this asset symbol
    // Check both asset_symbol and currency_code (for forex)
    const nodeIdUpper = nodeId.toUpperCase()
    const matchingAccounts = props.accounts.filter(acc => {
      const accSymbol = acc.asset_symbol?.trim().toUpperCase()
      const accCurrency = acc.currency_code?.trim().toUpperCase()
      return accSymbol === nodeIdUpper || accCurrency === nodeIdUpper || acc.name === nodeId
    })
    
    if (matchingAccounts.length > 0) {
      // Navigate to transactions page with first account in route, and all account IDs in query
      // The transactions page can use accountIds query param to filter by multiple accounts
      query.accountIds = matchingAccounts.map(acc => acc.id).join(',')
      query.transactionType = 'transfer'
      router.push({ 
        name: 'transactions', 
        params: { accountId: matchingAccounts[0].id },
        query 
      })
      return
    }
  }
}

// Helper to check if account type is on-budget or off-budget
const isOnBudgetAccountType = (accountTypeId: string | undefined): boolean => {
  if (!accountTypeId) return false
  const t = props.accountTypes.find(tt => tt.id === accountTypeId)
  return t?.category === 'on_budget'
}

const isOffBudgetAccountType = (accountTypeId: string | undefined): boolean => {
  if (!accountTypeId) return false
  const t = props.accountTypes.find(tt => tt.id === accountTypeId)
  return t?.category === 'off_budget_main_currency'
}

// Get friendly name for investment account type
const getInvestmentTypeName = (accountTypeId: string | undefined): string => {
  if (!accountTypeId) return 'Unknown'
  const t = props.accountTypes.find(tt => tt.id === accountTypeId)
  if (!t) return 'Unknown'

  const categoryMap: Record<string, string> = {
    'stocks': 'Stocks',
    'crypto': 'Crypto',
    'commodities': 'Commodities',
    'forex': 'Forex',
    'real_estate': 'Real Estate',
    'other': 'Other Investments'
  }

  return categoryMap[t.category] || t.category
}

// Check if account type is an investment type (stocks, crypto, etc.)
const isInvestmentAccountType = (accountTypeId: string | undefined): boolean => {
  if (!accountTypeId) return false
  const t = props.accountTypes.find(tt => tt.id === accountTypeId)
  if (!t) return false
  return ['stocks', 'crypto', 'commodities', 'forex', 'real_estate', 'other'].includes(t.category)
}

// Get the Savings/Debts category name for an off-budget transaction based on budget_category
const getOffBudgetCategoryName = (transaction: Transaction): 'Savings' | 'Debts' => {
  // Check budget_category name if available (set during transaction creation)
  const categoryName = transaction.budget_category?.name?.toLowerCase()
  if (categoryName === 'debts') return 'Debts'
  if (categoryName === 'savings') return 'Savings'
  // Fallback: look up destination account balance (negative = debt, positive = savings)
  if (transaction.to_account_id && props.accounts) {
    const fullAccount = props.accounts.find((a: any) => a.id === transaction.to_account_id)
    if (fullAccount && typeof fullAccount.current_balance === 'number') {
      return fullAccount.current_balance < 0 ? 'Debts' : 'Savings'
    }
  }
  // Default to Savings for backwards compatibility (old transactions without category)
  return 'Savings'
}

// Get category name by ID
// @ts-expect-error unused
const getCategoryName = (categoryId: string | undefined): string | null => {
  if (!categoryId) return null
  const cat = props.categories.find(c => c.id === categoryId)
  return cat?.name || null
}

// Get parent category for a given category
// @ts-expect-error unused
const getParentCategory = (categoryId: string | undefined): BudgetCategory | null => {
  if (!categoryId) return null
  const cat = props.categories.find(c => c.id === categoryId)
  if (!cat || !cat.parent_id) return null
  return props.categories.find(c => c.id === cat.parent_id) || null
}

// Check if category is a subcategory
// @ts-expect-error unused
const isSubcategory = (categoryId: string | undefined): boolean => {
  if (!categoryId) return false
  const cat = props.categories.find(c => c.id === categoryId)
  return !!cat?.parent_id
}

interface SankeyFlow {
  from: string
  to: string
  flow: number
}

// Store node totals for displaying amounts on chart
let nodeTotals = new Map<string, number>()

const buildSankeyData = () => {
  const flows: SankeyFlow[] = []
  const nodes = new Set<string>()
  
  // Track amounts for aggregation
  const flowMap = new Map<string, number>()
  
  const addFlow = (from: string, to: string, amount: number) => {
    if (amount <= 0) return
    const key = `${from}→${to}`
    flowMap.set(key, (flowMap.get(key) || 0) + amount)
    nodes.add(from)
    nodes.add(to)
  }

  // Helper to identify starting balance transactions
  const isStartingBalance = (t: Transaction): boolean => {
    return String(t.payee || '').toLowerCase().trim() === 'starting balance'
  }

  // Pre-filter all transactions (always needed for calculations)
  // Only include inflows to on-budget accounts (exclude inflows to off-budget accounts)
  const inflowTxs = props.transactions.filter(t => 
    t.transaction_type === 'inflow' && 
    !isStartingBalance(t) &&
    isOnBudgetAccountType(t.from_account?.account_type_id)
  )
  
  const inboundTransferTxs = props.transactions.filter(t =>
    (t.transaction_type === 'transfer' || t.transaction_type === 'investment') &&
    !isStartingBalance(t) &&
    isOnBudgetAccountType(t.to_account?.account_type_id) &&
    (isOffBudgetAccountType(t.from_account?.account_type_id) ||
     isInvestmentAccountType(t.from_account?.account_type_id))
  )

  const outflowTxs = props.transactions.filter(t =>
    t.transaction_type === 'outflow' && !isStartingBalance(t)
  )

  // Filter outbound transfers (on-budget → off-budget/investment)
  const outboundTransferTxs = props.transactions.filter(t =>
    (t.transaction_type === 'transfer' || t.transaction_type === 'investment') &&
    isOnBudgetAccountType(t.from_account?.account_type_id) &&
    (isOffBudgetAccountType(t.to_account?.account_type_id) ||
     !isOnBudgetAccountType(t.to_account?.account_type_id))
  )

  // Separate outbound transfers into three categories:
  // 1. Investments: transfers to investment accounts (stocks, crypto, etc.)
  // 2. Savings: transfers to off-budget accounts (category = Savings)
  // 3. Debts: transfers to off-budget accounts (category = Debts)
  const investmentTxs = outboundTransferTxs.filter(t =>
    isInvestmentAccountType(t.to_account?.account_type_id)
  )
  const savingsTxs = outboundTransferTxs.filter(t =>
    isOffBudgetAccountType(t.to_account?.account_type_id) &&
    getOffBudgetCategoryName(t) === 'Savings'
  )
  const debtTxs = outboundTransferTxs.filter(t =>
    isOffBudgetAccountType(t.to_account?.account_type_id) &&
    getOffBudgetCategoryName(t) === 'Debts'
  )

  // Calculate totals
  const totalRegularSpending = outflowTxs.reduce((sum, t) => {
    const amount = Number(t.amount || 0)
    return sum + (amount > 0 ? amount : 0)
  }, 0)
  const totalInvestments = investmentTxs.reduce((sum, t) => sum + Number(t.amount || 0), 0)
  const totalSavings = savingsTxs.reduce((sum, t) => sum + Number(t.amount || 0), 0)
  const totalDebts = debtTxs.reduce((sum, t) => sum + Number(t.amount || 0), 0)

  // Debts, savings, and investments all flow through invested path
  const totalSpending = totalRegularSpending
  const totalInvested = totalInvestments + totalSavings + totalDebts

  const totalOutflows = totalSpending + totalInvested

  // === STEP 1: Income Sources → "Total Funds" ===
  // Only show income sources on screens 500px and above to save horizontal space on small mobile
  if (windowWidth.value >= 500) {
    inflowTxs.forEach(t => {
      const amount = Number(t.fiat_amount || t.amount || 0)
      if (amount <= 0) return

      // Use payee as income source, fallback to "Other Income"
      // Add " (Source)" suffix to distinguish from budget categories
      // (The display label function will hide this suffix for users)
      let source = (t.payee && t.payee.trim()) ? t.payee.trim() : 'Other Income'
      if (source.trim().toLowerCase() === 'uncategorized') {
        source = 'uncategorized inflow'
      }
      source = `${source} (Source)`
      addFlow(source, 'Total Funds', amount)
    })

    // === STEP 1.25: Inbound transfers from off-budget/investments → "Total Funds" ===
    // These are transfers FROM savings/investments back TO on-budget accounts
    inboundTransferTxs.forEach(t => {
      const amount = Number(t.fiat_amount || t.amount || 0)
      if (amount <= 0) return

      // Determine source based on from account type
      let source: string
      if (isInvestmentAccountType(t.from_account?.account_type_id)) {
        source = 'From Investments (Source)'
      } else {
        source = 'From Savings (Source)'
      }
      addFlow(source, 'Total Funds', amount)
    })

    // === STEP 1.5: Balance Check - Add "Self-Funded" if needed ===
    // Calculate total inflows to "Total Funds" so far
    let totalInflows = 0
    flowMap.forEach((amount, key) => {
      const [_from, to] = key.split('→')
      if (to === 'Total Funds') {
        totalInflows += amount
      }
    })

    // If outflows exceed inflows, add a "Self-Funded" source now
    const deficit = totalOutflows - totalInflows
    if (deficit > 0) {
      addFlow('Self-Funded (Source)', 'Total Funds', deficit)
    }
  }

  // === STEP 2: "Total Funds" → "Total Spent" and "Invested" ===

  // Group investments by destination account type and asset symbol
  // Structure: Map<assetClass, Map<assetSymbol, amount>>
  const investmentsByTypeAndSymbol = new Map<string, Map<string, number>>()

  // Process investment transactions (stocks, crypto, etc.)
  investmentTxs.forEach(t => {
    const amount = Number(t.amount || 0)
    if (amount <= 0) return

    const typeName = getInvestmentTypeName(t.to_account?.account_type_id)

    // Get asset symbol from transaction, fallback to account name or currency code
    let assetSymbol: string
    if (t.asset_symbol && t.asset_symbol.trim()) {
      assetSymbol = t.asset_symbol.trim().toUpperCase()
    } else if (t.to_account?.name) {
      assetSymbol = t.to_account.name
    } else if (t.currency_code) {
      assetSymbol = t.currency_code.toUpperCase()
    } else {
      assetSymbol = 'Unknown'
    }

    // Initialize nested map if needed
    if (!investmentsByTypeAndSymbol.has(typeName)) {
      investmentsByTypeAndSymbol.set(typeName, new Map())
    }

    const symbolMap = investmentsByTypeAndSymbol.get(typeName)!
    symbolMap.set(assetSymbol, (symbolMap.get(assetSymbol) || 0) + amount)
  })

  // Group savings by account name
  const savingsByAccount = new Map<string, number>()
  savingsTxs.forEach(t => {
    const amount = Number(t.amount || 0)
    if (amount <= 0) return
    // Look up account name from props.accounts using to_account_id
    const account = props.accounts?.find(acc => acc.id === t.to_account_id)
    const accountName = account?.name || t.to_account?.name || 'Unknown'
    savingsByAccount.set(accountName, (savingsByAccount.get(accountName) || 0) + amount)
  })

  // Group debts by account name
  const debtsByAccount = new Map<string, number>()
  debtTxs.forEach(t => {
    const amount = Number(t.amount || 0)
    if (amount <= 0) return
    // Look up account name from props.accounts using to_account_id
    const account = props.accounts?.find(acc => acc.id === t.to_account_id)
    const accountName = account?.name || t.to_account?.name || 'Unknown'
    debtsByAccount.set(accountName, (debtsByAccount.get(accountName) || 0) + amount)
  })

  // Add flows from Total Funds to spending/invested
  if (totalSpending > 0) {
    addFlow('Total Funds', 'Total Spent', totalSpending)
  }

  if (totalInvested > 0) {
    addFlow('Total Funds', 'Invested', totalInvested)

    // Create flows: Invested → Asset Class → Asset Symbol (for investments)
    investmentsByTypeAndSymbol.forEach((symbolMap, typeName) => {
      // Calculate total for this asset class
      let classTotal = 0
      symbolMap.forEach((amount) => {
        classTotal += amount
      })

      // Flow from Invested to Asset Class (intermediate node)
      addFlow('Invested', typeName, classTotal)

      // Flows from Asset Class to individual Asset Symbols (final nodes)
      symbolMap.forEach((amount, assetSymbol) => {
        addFlow(typeName, assetSymbol, amount)
      })
    })

    // Create flows: Invested → Savings → Account Name (for savings)
    if (totalSavings > 0) {
      addFlow('Invested', 'Savings', totalSavings)
      savingsByAccount.forEach((amount, accountName) => {
        addFlow('Savings', accountName, amount)
      })
    }

    // Create flows: Invested → Debts → Account Name (for debts)
    if (totalDebts > 0) {
      addFlow('Invested', 'Debts', totalDebts)
      debtsByAccount.forEach((amount, accountName) => {
        addFlow('Debts', accountName, amount)
      })
    }
  }

  // === STEP 3: "Total Spent" → Master Categories ===
  const masterCategoryMap = new Map<string, number>()

  outflowTxs.forEach(t => {
    const amount = Number(t.amount || 0)
    if (amount <= 0 || !t.budget_category_id) return

    const cat = props.categories.find(c => c.id === t.budget_category_id)
    if (!cat) return

    // Get master category
    const masterCat = cat.parent_id
      ? props.categories.find(c => c.id === cat.parent_id)
      : cat

    if (masterCat) {
      const masterName = masterCat.name
      masterCategoryMap.set(masterName, (masterCategoryMap.get(masterName) || 0) + amount)
    }
  })

  // Add flows from Total Spent to Master Categories
  masterCategoryMap.forEach((amount, masterName) => {
    addFlow('Total Spent', masterName, amount)
  })

  // === STEP 4: Master Categories → Subcategories ===
  const subcategoryMap = new Map<string, Map<string, number>>()

  outflowTxs.forEach(t => {
    const amount = Number(t.amount || 0)
    if (amount <= 0 || !t.budget_category_id) return

    const cat = props.categories.find(c => c.id === t.budget_category_id)
    if (!cat) return

    // Only process if it's a subcategory
    if (cat.parent_id) {
      const parent = props.categories.find(c => c.id === cat.parent_id)
      if (parent) {
        if (!subcategoryMap.has(parent.name)) {
          subcategoryMap.set(parent.name, new Map())
        }
        const subMap = subcategoryMap.get(parent.name)!
        subMap.set(cat.name, (subMap.get(cat.name) || 0) + amount)
      }
    } else {
      // Master category with no subcategory - create a flow to itself + " (Direct)"
      const directName = `${cat.name} (Direct)`
      if (!subcategoryMap.has(cat.name)) {
        subcategoryMap.set(cat.name, new Map())
      }
      const subMap = subcategoryMap.get(cat.name)!
      subMap.set(directName, (subMap.get(directName) || 0) + amount)
    }
  })

  // Add flows from Master Categories to Subcategories
  subcategoryMap.forEach((subMap, masterName) => {
    subMap.forEach((amount, subName) => {
      addFlow(masterName, subName, amount)
    })
  })

  // === STEP 5: Subcategories → Tags ===
  // Only show tags on screens 650px and above to save horizontal space on mobile
  if (windowWidth.value >= 650) {
    // Group by subcategory and tag (using payee field)
    const tagMap = new Map<string, Map<string, number>>()
    
    outflowTxs.forEach(t => {
      const amount = Number(t.amount || 0)
      if (amount <= 0 || !t.budget_category_id) return
      
      const cat = props.categories.find(c => c.id === t.budget_category_id)
      if (!cat) return
      
      // Determine the subcategory name (or direct name)
      let subName: string
      if (cat.parent_id) {
        subName = cat.name
      } else {
        subName = `${cat.name} (Direct)`
      }
      
      // Get tag from payee field; fallback to subcategory name if missing
      // Include subcategory name to ensure tags from different categories don't merge
      // Always append " (Tag)" to distinguish from income sources
      // (The display label function will hide this suffix for users)
      let tag: string
      if (t.payee && t.payee.trim()) {
        tag = `${subName}: ${t.payee.trim()} (Tag)`
      } else {
        tag = `${subName} (Tag)`
      }
      
      if (!tagMap.has(subName)) {
        tagMap.set(subName, new Map())
      }
      const tags = tagMap.get(subName)!
      tags.set(tag, (tags.get(tag) || 0) + amount)
    })

    // Add flows from Subcategories to Tags
    tagMap.forEach((tags, subName) => {
      tags.forEach((amount, tag) => {
        addFlow(subName, tag, amount)
      })
    })
  }

  // Convert flowMap to flows array
  flowMap.forEach((amount, key) => {
    const [from, to] = key.split('→')
    flows.push({ from, to, flow: amount })
  })

  // Calculate node totals (use outgoing flow for source nodes, incoming for others)
  nodeTotals = new Map<string, number>()
  const incomingTotals = new Map<string, number>()
  const outgoingTotals = new Map<string, number>()

  flows.forEach(({ from, to, flow }) => {
    outgoingTotals.set(from, (outgoingTotals.get(from) || 0) + flow)
    incomingTotals.set(to, (incomingTotals.get(to) || 0) + flow)
  })

  // For each node, use outgoing if it's a source (no incoming), otherwise use incoming
  nodes.forEach(node => {
    const incoming = incomingTotals.get(node) || 0
    const outgoing = outgoingTotals.get(node) || 0
    // Use the larger value (handles intermediate nodes correctly)
    nodeTotals.set(node, Math.max(incoming, outgoing))
  })

  return {
    flows,
    nodes: Array.from(nodes)
  }
}

// Helper to draw a rounded rectangle with selective corner rounding
const drawRoundedRect = (
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  radii: { tl: number; tr: number; br: number; bl: number }
) => {
  const { tl, tr, br, bl } = radii
  ctx.beginPath()
  ctx.moveTo(x + tl, y)
  ctx.lineTo(x + width - tr, y)
  ctx.quadraticCurveTo(x + width, y, x + width, y + tr)
  ctx.lineTo(x + width, y + height - br)
  ctx.quadraticCurveTo(x + width, y + height, x + width - br, y + height)
  ctx.lineTo(x + bl, y + height)
  ctx.quadraticCurveTo(x, y + height, x, y + height - bl)
  ctx.lineTo(x, y + tl)
  ctx.quadraticCurveTo(x, y, x + tl, y)
  ctx.closePath()
}

// Custom plugin to add rounded corners to outer nodes
const sankeyRoundedNodesPlugin = {
  id: 'sankeyRoundedNodes',
  afterDraw: (chart: any) => {
    const meta = chart.getDatasetMeta(0)
    const controller = meta?.controller as any
    if (!controller?._nodes) return

    const nodes = controller._nodes as Map<string, any>
    const { xScale, yScale } = controller._cachedMeta || {}
    if (!xScale || !yScale) return

    const ctx = chart.ctx
    // Get options from dataset
    const datasetOptions = chart.data.datasets[0] || {}
    const nodeWidth = datasetOptions.nodeWidth ?? controller.options?.nodeWidth ?? 16
    const size = (datasetOptions.size ?? controller.options?.size ?? 'max') === 'min' ? 'min' : 'max'
    const maxBorderRadius = 6

    const isDark = document.documentElement.classList.contains('dark')
    const bgColor = isDark ? '#1B1B1B' : '#ECECEC'

    // Find min and max x values
    let minX = Infinity
    let maxX = -Infinity
    for (const node of nodes.values()) {
      if (node.x < minX) minX = node.x
      if (node.x > maxX) maxX = node.x
    }

    // If we couldn't determine bounds, skip
    if (minX === Infinity || maxX === -Infinity) return

    ctx.save()

    for (const node of nodes.values()) {
      const isLeftmost = node.x === minX
      const isRightmost = node.x === maxX

      // Only process outer nodes
      if (!isLeftmost && !isRightmost) continue

      const x = xScale.getPixelForValue(node.x)
      const y = yScale.getPixelForValue(node.y)
      const max = Math[size](node.in || node.out, node.out || node.in)
      const height = Math.abs(yScale.getPixelForValue(node.y + max) - y)

      // Skip extremely tiny nodes
      if (height < 1) continue

      // Cap border radius to half the height or half the width for thin nodes
      // This ensures thin nodes become pill-shaped rather than pointed
      const borderRadius = Math.min(maxBorderRadius, height / 2, nodeWidth / 2)

      // Set corner radii based on position
      const radii = {
        tl: isLeftmost ? borderRadius : 0,
        tr: isRightmost ? borderRadius : 0,
        br: isRightmost ? borderRadius : 0,
        bl: isLeftmost ? borderRadius : 0
      }

      // Get color from node (set by library) or compute it ourselves
      const nodeColor = node.color || getNodeColor(node.key)

      // Only clear the outer corners (not the inner edge where flows connect)
      ctx.fillStyle = bgColor
      const r = borderRadius + 1 // Slightly larger to ensure clean coverage
      if (isLeftmost) {
        // Clear only left corners
        ctx.fillRect(x - 0.5, y - 0.5, r, r) // top-left
        ctx.fillRect(x - 0.5, y + height - r + 0.5, r, r) // bottom-left
      }
      if (isRightmost) {
        // Clear only right corners
        ctx.fillRect(x + nodeWidth - r + 0.5, y - 0.5, r, r) // top-right
        ctx.fillRect(x + nodeWidth - r + 0.5, y + height - r + 0.5, r, r) // bottom-right
      }

      // Draw the rounded node
      ctx.fillStyle = nodeColor
      drawRoundedRect(ctx, x, y, nodeWidth, height, radii)
      ctx.fill()
    }

    ctx.restore()
  }
}

// Custom plugin to draw amounts under node labels
const sankeyAmountsPlugin = {
  id: 'sankeyAmounts',
  afterDraw: (chart: any) => {
    const meta = chart.getDatasetMeta(0)
    const controller = meta?.controller as any
    if (!controller?._nodes) return

    const nodes = controller._nodes as Map<string, any>
    const { xScale, yScale } = controller._cachedMeta || {}
    if (!xScale || !yScale) return

    const ctx = chart.ctx
    const isDark = document.documentElement.classList.contains('dark')
    const amountColor = isDark ? '#9ca3af' : '#6b7280'
    const options = controller.options || {}
    const nodeWidth = options.nodeWidth ?? 10
    const borderWidth = options.borderWidth ?? 1
    const size = options.size === 'min' ? 'min' : 'max'
    const chartArea = chart.chartArea

    // Minimum pixel height to show amount (generous spacing to avoid cramped look)
    const minHeightForAmount = 45

    ctx.save()
    ctx.font = '10px Montserrat, system-ui, sans-serif'
    ctx.fillStyle = amountColor
    ctx.textBaseline = 'middle'

    for (const node of nodes.values()) {
      const total = nodeTotals.get(node.key)
      if (!total) continue

      // Convert coordinates to pixels (same as library's _drawLabels)
      const x = xScale.getPixelForValue(node.x)
      const y = yScale.getPixelForValue(node.y)
      const max = Math[size](node.in || node.out, node.out || node.in)
      const height = Math.abs(yScale.getPixelForValue(node.y + max) - y)

      // Skip if node is too small to fit label + amount
      if (height < minHeightForAmount) continue

      // Position: same x logic as library labels
      let textX = x
      if (x < chartArea.width / 2) {
        ctx.textAlign = 'left'
        textX += nodeWidth + borderWidth + 4
      } else {
        ctx.textAlign = 'right'
        textX -= borderWidth + 4
      }

      // Draw amount below the label (label is at middle, amount ~14px below)
      const middle = y + height / 2
      const amountY = middle + 14

      ctx.fillText(props.formatCurrency(total), textX, amountY)
    }

    ctx.restore()
  }
}

// Determine which column a node belongs to in the Sankey layout
const getNodeColumn = (nodeId: string): number => {
  // Column 0: Income Sources (only visible >= 500px)
  if (nodeId.endsWith(' (Source)')) return 0
  
  // Column 1: Total Funds
  if (nodeId === 'Total Funds') return 1
  
  // Column 2: Total Spent, Invested
  if (nodeId === 'Total Spent' || nodeId === 'Invested') return 2
  
  // Column 3: Master categories and investment asset classes
  const assetClasses = ['Stocks', 'Crypto', 'Forex', 'Commodities', 'Real Estate', 'Other Investments', 'Savings', 'Debts']
  if (assetClasses.includes(nodeId)) return 3
  
  // Check if it's a master category (no colon in display label, not direct)
  if (!nodeId.includes(':') && !nodeId.endsWith(' (Direct)') && !nodeId.endsWith(' (Tag)')) {
    return 3
  }
  
  // Column 4: Subcategories, direct categories, and asset symbols
  if (nodeId.endsWith(' (Direct)') || (!nodeId.endsWith(' (Tag)') && !nodeId.endsWith(' (Source)'))) {
    return 4
  }
  
  // Column 5: Tags (only visible >= 650px)
  if (nodeId.endsWith(' (Tag)')) return 5
  
  return 4 // Default to subcategories column
}

// Truncate text to fit within maxWidth using canvas measureText
const truncateText = (text: string, maxWidth: number, ctx: CanvasRenderingContext2D): string => {
  const fullWidth = ctx.measureText(text).width
  if (fullWidth <= maxWidth) return text
  
  // Binary search for optimal length
  let truncated = text
  while (truncated.length > 0) {
    const withEllipsis = truncated + '...'
    if (ctx.measureText(withEllipsis).width <= maxWidth) {
      return withEllipsis
    }
    truncated = truncated.slice(0, -1)
  }
  return '...'
}

// Truncate node labels based on available column width
const truncateLabelsForColumns = (
  nodeLabels: Record<string, string>,
  screenWidth: number,
  canvas: HTMLCanvasElement
): Record<string, string> => {
  const ctx = canvas.getContext('2d')
  if (!ctx) return nodeLabels
  
  // Set font to match chart config
  ctx.font = '11px Montserrat, system-ui, sans-serif'
  
  // Determine number of visible columns based on screen width
  let numColumns = 6 // Full: Sources → Total Funds → Spending/Invested → Categories → Subcategories → Tags
  if (screenWidth < 500) {
    numColumns = 4 // No income sources
  } else if (screenWidth < 650) {
    numColumns = 5 // No tags
  }
  
  // Use the actual rendered width (CSS pixels) not canvas internal width
  const containerWidth = canvas.parentElement?.clientWidth || canvas.clientWidth || screenWidth
  
  // Calculate available width per column - be very generous
  const chartPadding = 40 // left + right padding from layout config
  const nodeWidth = 16
  const labelPadding = 4 // small space between node and label
  
  const chartWidth = containerWidth - chartPadding
  const columnWidth = chartWidth / numColumns
  
  // Each column has space for: node + label. Label can take most of the column minus node and small padding
  // Very relaxed - minimal space reserved for flow connections
  const maxLabelWidth = columnWidth - nodeWidth - labelPadding - 5
  
  // Set a reasonable minimum to avoid over-truncation
  const minLabelWidth = 99
  const effectiveMaxWidth = Math.max(maxLabelWidth, minLabelWidth)
  
  // Truncate labels
  const truncated: Record<string, string> = {}
  for (const [nodeId, label] of Object.entries(nodeLabels)) {
    const column = getNodeColumn(nodeId)
    
    // Only truncate if column is visible
    const isVisible = (column !== 0 || screenWidth >= 500) && (column !== 5 || screenWidth >= 650)
    
    if (isVisible && effectiveMaxWidth > 0) {
      truncated[nodeId] = truncateText(label, effectiveMaxWidth, ctx)
    } else {
      truncated[nodeId] = label
    }
  }
  
  return truncated
}

const createChart = () => {
  if (!canvasRef.value) return

  const { flows, nodes } = buildSankeyData()
  
  if (flows.length === 0) {
    // Show empty state - no data
    return
  }
  
  // Build node labels object (hide " (Tag)" in display only)
  const nodeLabels = nodes.reduce((acc, node) => {
    acc[node] = getDisplayLabel(node)
    return acc
  }, {} as Record<string, string>)
  
  // Truncate labels to prevent overflow into previous columns
  const truncatedLabels = truncateLabelsForColumns(nodeLabels, windowWidth.value, canvasRef.value)
  
  // Determine dark mode for node label colors
  const isDark = document.documentElement.classList.contains('dark')
  const nodeLabelColor = isDark ? '#e5e7eb' : '#374151'
  
  const data = {
    datasets: [{
      label: 'Cash Flow',
      data: flows,
      colorFrom: (ctx: any) => {
        const fromNode = ctx.dataset.data[ctx.dataIndex].from
        return getFlowColor(fromNode)
      },
      colorTo: (ctx: any) => {
        const toNode = ctx.dataset.data[ctx.dataIndex].to
        return getFlowColor(toNode)
      },
      // Full opacity for vibrant colors, especially in light mode
      opacity: 1.0,
      // Gradient mode for smooth color transitions between nodes
      colorMode: 'gradient' as const,
      labels: truncatedLabels,
      // Increase node width for better visibility
      size: 'max' as const,
      borderWidth: 0,
      nodeWidth: 16,
      // Enable labels on nodes with Montserrat font
      font: {
        size: 11,
        weight: 'normal' as const,
        family: 'Montserrat, system-ui, sans-serif'
      },
      color: nodeLabelColor
    }]
  }
  
  const options: any = {
    responsive: true,
    maintainAspectRatio: false,
    animation: false, // Disable loading animation
    plugins: {
      legend: {
        display: false
      },
      customGridLines: false, // Disable the global custom grid plugin
      barChartGridLines: false, // Disable bar chart grid plugin
      tooltip: {
        enabled: false,
        external: renderSankeyTooltip,
        mode: 'nearest' as const,
        intersect: true
      }
    },
    layout: {
      padding: {
        top: 10,
        right: 20,
        bottom: 4, // Increased to allow bottom labels to overflow
        left: 20
      }
    },
    // Make chart interactive
    interaction: {
      mode: 'nearest' as const,
      intersect: true
    },
    // Scales are already hidden by SankeyController defaults
  }
  
  chartInstance = new Chart(canvasRef.value, {
    type: 'sankey',
    data,
    options,
    plugins: [sankeyRoundedNodesPlugin, sankeyAmountsPlugin]
  })
}

const destroyChart = () => {
  if (chartInstance) {
    chartInstance.destroy()
    chartInstance = null
  }
  
  // Clean up mobile tooltip handlers
  if (mobileTooltipCleanup) {
    mobileTooltipCleanup()
    mobileTooltipCleanup = null
  }

  // Clean up canvas touch handlers
  if (canvasRef.value) {
    if (canvasTouchStartHandler) {
      canvasRef.value.removeEventListener('touchstart', canvasTouchStartHandler)
      canvasTouchStartHandler = null
    }
    if (canvasTouchMoveHandler) {
      canvasRef.value.removeEventListener('touchmove', canvasTouchMoveHandler)
      canvasTouchMoveHandler = null
    }
    if (canvasTouchEndHandler) {
      canvasRef.value.removeEventListener('touchend', canvasTouchEndHandler)
      canvasTouchEndHandler = null
    }
  }

  // Clear mobile tooltip state
  isCurrentInteractionTouch = false
  keepMobileTooltipVisible = false
  tooltipShownAt = 0
  touchStartPos = null
  isScrolling = false
  waitingForTapConfirmation = false
  pendingTooltipContext = null
}

// Computed to trigger rebuild when data changes
const dataKey = computed(() => {
  return JSON.stringify({
    txCount: props.transactions.length,
    catCount: props.categories.length,
    txIds: props.transactions.slice(0, 5).map(t => t.id).join(',')
  })
})

// Click handler for canvas
const handleCanvasClick = (event: MouseEvent) => {
  if (!chartInstance || !canvasRef.value) return

  // On touch devices (any size), don't hide tooltip - let dismiss handlers manage it
  // On small touch devices, also skip navigation (just show tooltip on tap)
  if (hasTouchSupport) {
    // Small screen touch: skip everything, tooltip shown via Chart.js touch events
    if (isTouchDevice.value) {
      return
    }
    // Large screen touch: allow navigation below, but don't hide tooltip here
  } else {
    // Desktop: hide tooltip when clicking
    if (sankeyTooltipEl) {
      sankeyTooltipEl.style.opacity = '0'
    }
  }
  
  const canvas = canvasRef.value
  const rect = canvas.getBoundingClientRect()
  const x = event.clientX - rect.left
  const y = event.clientY - rect.top
  
  // Get the chart's internal controller to access nodes
  const meta = chartInstance.getDatasetMeta(0)
  const controller = meta?.controller as any
  if (!controller || !controller._nodes) return
  
  // Get chart area
  const chartArea = chartInstance.chartArea
  if (!chartArea) return
  
  // First, try to find a clicked flow using Chart.js's getElementsAtEventForMode
  const points = chartInstance.getElementsAtEventForMode(event, 'nearest', { intersect: true }, true)
  if (points && points.length > 0) {
    const point = points[0]
    const dataset = chartInstance.data.datasets[0]
    if (dataset && dataset.data && point.index !== undefined) {
      // It's a flow - navigate based on the source node for income sources, otherwise destination
      const flow = (dataset.data as any[])[point.index]
      if (flow) {
        // If the source is an income source, navigate based on that (for inflow filter)
        // Otherwise, navigate based on destination
        if (flow.from && flow.from.endsWith(' (Source)')) {
          handleNodeClick(flow.from)
        } else if (flow.to) {
          handleNodeClick(flow.to)
        }
        return
      }
    }
  }
  
  // If no flow was clicked, try to detect node clicks by checking mouse position
  const nodes = controller._nodes instanceof Map 
    ? Array.from(controller._nodes.values())
    : Object.values(controller._nodes || {})
  
  for (const node of nodes) {
    const nodeData = node as any
    if (!nodeData || !nodeData.key) continue
    
    // Get node position (x is the column, y is the top, height is the size)
    // The library uses normalized coordinates (0-1), so we need to convert
    const nodeX = nodeData.x !== undefined ? chartArea.left + (nodeData.x * (chartArea.right - chartArea.left)) : null
    const nodeY = nodeData.y !== undefined ? chartArea.top + (nodeData.y * (chartArea.bottom - chartArea.top)) : null
    const nodeHeight = nodeData.height !== undefined ? (nodeData.height * (chartArea.bottom - chartArea.top)) : 0
    
    if (nodeX === null || nodeY === null) continue
    
    const nodeWidth = 16 // Same as nodeWidth in dataset
    const tolerance = 10 // Click tolerance in pixels
    
    // Check if click is within node bounds
    if (x >= nodeX - tolerance && 
        x <= nodeX + nodeWidth + tolerance && 
        y >= nodeY - tolerance && 
        y <= nodeY + nodeHeight + tolerance) {
      handleNodeClick(nodeData.key)
      return
    }
  }
}

// Handle window resize for responsive behavior
const handleResize = () => {
  windowWidth.value = window.innerWidth
}

onMounted(async () => {
  await nextTick()
  createChart()
  
  // Add click listener to canvas
  if (canvasRef.value) {
    canvasRef.value.addEventListener('click', handleCanvasClick)
  }
  
  // Track window resize for responsive behavior
  window.addEventListener('resize', handleResize)
  
  // Dark mode observer to recreate chart when theme changes
  darkModeObserver = new MutationObserver(() => {
    const newDarkMode = document.documentElement.classList.contains('dark')
    if (newDarkMode !== isDarkMode.value) {
      isDarkMode.value = newDarkMode
      destroyChart()
      nextTick(() => {
        createChart()
        // Re-add click listener after chart recreation
        if (canvasRef.value) {
          canvasRef.value.addEventListener('click', handleCanvasClick)
        }
      })
    }
  })
  darkModeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] })
})

onBeforeUnmount(() => {
  if (mobileTooltipCleanup) {
    mobileTooltipCleanup()
    mobileTooltipCleanup = null
  }
  keepMobileTooltipVisible = false
  tooltipShownAt = 0
  destroyChart()
  
  // Remove click listener
  if (canvasRef.value) {
    canvasRef.value.removeEventListener('click', handleCanvasClick)
  }
  
  // Remove window resize listener
  window.removeEventListener('resize', handleResize)
  
  // Clean up dark mode observer
  if (darkModeObserver) {
    darkModeObserver.disconnect()
    darkModeObserver = null
  }
  
  // Clean up external tooltip element and mousemove handler
  if (sankeyMouseMoveHandler && canvasRef.value) {
    canvasRef.value.removeEventListener('mousemove', sankeyMouseMoveHandler)
    sankeyMouseMoveHandler = null
  }
  if (sankeyTooltipEl) {
    sankeyTooltipEl.remove()
    sankeyTooltipEl = null
  }
})

watch(dataKey, () => {
  destroyChart()
  if (canvasRef.value) {
    canvasRef.value.removeEventListener('click', handleCanvasClick)
  }
  nextTick(() => {
    createChart()
    // Re-add click listener after chart recreation
    if (canvasRef.value) {
      canvasRef.value.addEventListener('click', handleCanvasClick)
    }
  })
})

// Rebuild chart when crossing responsive breakpoints (to show/hide columns)
watch(windowWidth, (newWidth, oldWidth) => {
  // Rebuild if crossing the 650px threshold (tag column) or 500px threshold (income sources column)
  const crossed650 = (oldWidth < 650 && newWidth >= 650) || (oldWidth >= 650 && newWidth < 650)
  const crossed500 = (oldWidth < 500 && newWidth >= 500) || (oldWidth >= 500 && newWidth < 500)
  
  if (crossed650 || crossed500) {
    destroyChart()
    if (canvasRef.value) {
      canvasRef.value.removeEventListener('click', handleCanvasClick)
    }
    nextTick(() => {
      createChart()
      // Re-add click listener after chart recreation
      if (canvasRef.value) {
        canvasRef.value.addEventListener('click', handleCanvasClick)
      }
    })
  }
})
</script>

<style scoped>
canvas {
  max-width: 100%;
  max-height: 100%;
  cursor: pointer;
}
</style>
