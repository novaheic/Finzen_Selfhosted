<template>
  <div>
    <!-- Controls -->
    <div class="flex flex-wrap items-center gap-3 mb-3">
      <!-- Grouping toggle -->
      <div class="pill-selector-group">
        <button
          class="pill-selector-option max-[433px]:text-[9px]"
          :class="grouping === 'master' ? 'pill-selector-active' : ''"
          @click="$emit('update:grouping', 'master')"
          type="button"
        >
          Master Categories
        </button>
        <button
          class="pill-selector-option max-[433px]:text-[9px]"
          :class="grouping === 'sub' ? 'pill-selector-active' : ''"
          @click="$emit('update:grouping', 'sub')"
          type="button"
        >
          Subcategories
        </button>
      </div>

      <!-- Range buttons -->
      <div class="ml-auto pill-selector-group">
        <button
          v-for="r in ranges"
          :key="r"
          type="button"
          class="pill-selector-option"
          :class="range === r ? 'pill-selector-active' : ''"
          @click="$emit('update:range', r)"
        >
          {{ r }}
        </button>
      </div>
    </div>

    <div class="h-[79vh] min-h-[550px] max-[765px]:h-[40vh] max-[765px]:min-h-[275px]">
      <Bar ref="barRef" :data="barData" :options="barOptions as any" :plugins="[barChartGridPlugin]" />
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, onBeforeUnmount, ref, watch } from 'vue'
import { setupMobileTooltipDismiss } from '@/utils/mobileTooltip'
import { Bar } from 'vue-chartjs'
import {
  Chart as ChartJS,
  CategoryScale,
  LinearScale,
  BarElement,
  Legend,
  Tooltip
} from 'chart.js'
import type { SpendingGrouping } from '@/composables/useSpending'

// Local type for button-based range (this component keeps the old button UI)
type ButtonSpendingRange = '1m' | '3m' | '1y' | 'max'

ChartJS.register(CategoryScale, LinearScale, BarElement, Legend, Tooltip)

// Custom grid plugin for bar charts - same as realtime chart but baseline starts at chartArea.left
const barChartGridPlugin = {
  id: 'barChartGridLines',
  beforeDatasetsDraw: (chart: any) => {
    const yScale = chart.scales.y
    if (!yScale) return
    const ctx = chart.ctx
    const left = chart.chartArea.left
    const right = chart.chartArea.right
    const ticks = yScale.ticks

    if (!ticks || ticks.length === 0) return

    const isDark = document.documentElement.classList.contains('dark')

    ctx.save()
    ctx.lineCap = 'round'

    ticks.forEach((tick: any, index: number) => {
      const y = yScale.getPixelForValue(tick.value)

      if (index === 0) {
        // Bottom line: solid, starts at chartArea.left (not yScale.left)
        ctx.beginPath()
        ctx.moveTo(left, y)
        ctx.lineTo(right, y)
        ctx.setLineDash([])
        ctx.lineWidth = 2
        ctx.strokeStyle = isDark ? '#404040' : '#D4D4D4'
        ctx.stroke()
      } else {
        // Other lines: dashed
        ctx.beginPath()
        ctx.moveTo(left, y)
        ctx.lineTo(right, y)
        ctx.setLineDash([6, 10])
        ctx.lineWidth = 1
        ctx.strokeStyle = isDark ? '#4a4a4a' : '#DADADA'
        ctx.stroke()
      }
    })

    ctx.restore()
  }
}

// Custom tooltip positioner: center vertically within the hovered segment
// eslint-disable-next-line @typescript-eslint/no-explicit-any
;(Tooltip as any).positioners.segmentCenter = function (items: any[]) {
  if (!items || items.length === 0) return false
  // Prefer the element that matches our last active dataset index, if any
  const preferred = typeof (window as any)._finzenBarActiveDs === 'number'
    ? items.find((it: any) => it.datasetIndex === (window as any)._finzenBarActiveDs)
    : null
  const el: any = (preferred?.element || preferred) || (items[0].element || items[0])
  const x = el.x
  const yCenter = (el.y + (el.base ?? el.y)) / 2
  return { x, y: yCenter }
}

const props = defineProps<{
  data: { labels: string[]; datasets: { label: string; backgroundColor: string | string[]; data: number[] }[] }
  range: ButtonSpendingRange
  grouping: SpendingGrouping
  formatCurrency: (n: number) => string
  hoverCategory?: string | null
  hoverMonth?: string | null
  disabledCategories?: string[]
  disabledMonths?: string[]
}>()

defineEmits<{
  (e: 'update:range', v: ButtonSpendingRange): void
  (e: 'update:grouping', v: SpendingGrouping): void
}>()

const ranges: ButtonSpendingRange[] = ['1m', '3m', '1y', 'max']

// Dark mode detection
const isDarkMode = ref(document.documentElement.classList.contains('dark'))
let darkModeObserver: MutationObserver | null = null

// Mobile/touch detection - for tooltip behavior
const isTouchDevice = ref(false)
const checkTouchDevice = () => {
  isTouchDevice.value = 'ontouchstart' in window || navigator.maxTouchPoints > 0
}
checkTouchDevice()
// Re-check on resize in case of device emulation
let resizeHandler: (() => void) | null = null
resizeHandler = checkTouchDevice
window.addEventListener('resize', resizeHandler)

// External tooltip element for spending trends (no border, with shadow)
let spendingTrendsTooltipEl: HTMLDivElement | null = null
let spendingTrendsMouseMoveHandler: ((e: MouseEvent) => void) | null = null
let mobileTooltipCleanup: (() => void) | null = null

const renderSpendingTrendsTooltip = (context: any) => {
  const { chart, tooltip } = context
  
  // Create tooltip element on first call
  if (!spendingTrendsTooltipEl) {
    spendingTrendsTooltipEl = document.createElement('div')
    spendingTrendsTooltipEl.style.position = 'fixed'
    spendingTrendsTooltipEl.style.pointerEvents = 'none'
    spendingTrendsTooltipEl.style.zIndex = '9999'
    spendingTrendsTooltipEl.style.transition = 'opacity 0.1s ease'
    document.body.appendChild(spendingTrendsTooltipEl)
  }
  
  const el = spendingTrendsTooltipEl
  const canvas = chart.canvas as HTMLCanvasElement
  
  // Hide if no tooltip
  if (tooltip.opacity === 0) {
    el.style.opacity = '0'
    // Remove mousemove listener when tooltip hides
    if (spendingTrendsMouseMoveHandler) {
      canvas.removeEventListener('mousemove', spendingTrendsMouseMoveHandler)
      spendingTrendsMouseMoveHandler = null
    }
    // Cleanup mobile dismiss handlers when tooltip hides
    if (mobileTooltipCleanup) {
      mobileTooltipCleanup()
      mobileTooltipCleanup = null
    }
    return
  }
  
  const isDark = document.documentElement.classList.contains('dark')
  const bg = isDark ? 'rgba(40, 40, 40, 0.95)' : 'rgba(255, 255, 255, 0.95)'
  const titleColor = isDark ? '#a1a1aa' : '#6b7280'
  const bodyColor = isDark ? '#f4f4f5' : '#111827'
  const footerColor = isDark ? '#a1a1aa' : '#6b7280'
  
  const dataPoints = tooltip.dataPoints || []
  if (dataPoints.length === 0) {
    el.style.opacity = '0'
    return
  }
  
  // Get month/year title from the x-axis label
  const monthTitle = dataPoints[0]?.label || ''
  
  // Get active dataset index for highlighting
  const activeFromTooltip = tooltip.active?.[0]?.datasetIndex
  const activeFromGlobal = (window as any)._finzenBarActiveDs
  const activeDs = activeFromTooltip ?? activeFromGlobal ?? null
  
  // Sort items: least on top, most on bottom (matches bar stacking)
  const sortedPoints = [...dataPoints].sort((a: any, b: any) => (a.parsed.y || 0) - (b.parsed.y || 0))

  // Calculate total for footer
  const total = dataPoints.reduce((sum: number, item: any) => sum + (item.parsed.y || 0), 0)
  const footerText = `Total: ${props.formatCurrency(total)}`
  
  el.style.background = bg
  el.style.border = 'none'
  el.style.borderRadius = '8px'
  el.style.boxShadow = isDark
    ? '0 10px 30px rgba(0,0,0,0.45)'
    : '0 10px 30px rgba(0,0,0,0.12)'
  el.style.padding = '10px 12px'
  el.style.minWidth = '140px'
  el.style.opacity = '1'
  el.style.fontFamily = 'Montserrat, sans-serif'
  el.style.fontSize = '13px'
  el.style.lineHeight = '1.45'
  el.style.color = bodyColor

  // Clear existing content
  el.innerHTML = ''

  // Add title
  const titleDiv = document.createElement('div')
  titleDiv.textContent = monthTitle
  titleDiv.style.marginBottom = '8px'
  titleDiv.style.color = titleColor
  titleDiv.style.fontWeight = '600'
  titleDiv.style.fontSize = '11px'
  el.appendChild(titleDiv)

  // Add body items
  sortedPoints.forEach((dp: any) => {
    const label = dp.dataset?.label || ''
    const value = props.formatCurrency(dp.parsed?.y ?? 0)
    const color = Array.isArray(dp.dataset?.backgroundColor)
      ? dp.dataset.backgroundColor[dp.dataIndex]
      : (dp.dataset?.backgroundColor || dp.dataset?.borderColor || '#3b82f6')
    const isActive = activeDs === dp.datasetIndex
    const textOpacity = isActive ? 1 : 0.6
    const textColor = isDark
      ? `rgba(244, 244, 245, ${textOpacity})`
      : `rgba(17, 24, 39, ${textOpacity})`

    const itemDiv = document.createElement('div')
    itemDiv.style.display = 'flex'
    itemDiv.style.alignItems = 'center'
    itemDiv.style.gap = '8px'
    itemDiv.style.margin = '2px 0'

    const colorSpan = document.createElement('span')
    colorSpan.style.display = 'inline-block'
    colorSpan.style.width = '12px'
    colorSpan.style.height = '12px'
    colorSpan.style.background = color
    colorSpan.style.borderRadius = '3px'
    colorSpan.style.flexShrink = '0'
    itemDiv.appendChild(colorSpan)

    const textSpan = document.createElement('span')
    textSpan.textContent = `${label}: ${value}`
    textSpan.style.fontWeight = '600'
    textSpan.style.color = textColor
    itemDiv.appendChild(textSpan)

    el.appendChild(itemDiv)
  })

  // Add footer
  const footerDiv = document.createElement('div')
  footerDiv.textContent = footerText
  footerDiv.style.marginTop = '6px'
  footerDiv.style.paddingTop = '6px'
  footerDiv.style.borderTop = `1px solid ${isDark ? 'rgba(255,255,255,0.1)' : 'rgba(0,0,0,0.1)'}`
  footerDiv.style.color = footerColor
  footerDiv.style.fontWeight = '500'
  footerDiv.style.fontSize = '11px'
  el.appendChild(footerDiv)
  
  // Force layout calculation to get accurate tooltip dimensions
  // Use getBoundingClientRect for accurate measurements after content is added
  const tooltipRect = el.getBoundingClientRect()
  const tooltipHeight = tooltipRect.height || el.offsetHeight || 200
  const tooltipWidth = tooltipRect.width || el.offsetWidth || 160
  
  const rect = canvas.getBoundingClientRect()
  const viewportHeight = window.innerHeight
  const viewportWidth = window.innerWidth
  const margin = 10 // Margin from viewport edge
  
  // Check if tooltip is triggered from sidebar (props.hoverMonth) vs direct mouse interaction
  const isSidebarTriggered = !!props.hoverMonth
  
  if (isSidebarTriggered) {
    // Sidebar hover: center tooltip above the bar, don't follow mouse
    const barX = tooltip.caretX || 0
    const barY = tooltip.caretY || 0
    
    let topY = rect.top + barY - tooltipHeight - 16
    // Keep tooltip on screen vertically
    if (topY < margin) {
      topY = rect.top + barY + 16 // Show below if not enough room above
    }
    
    // Calculate horizontal position with viewport bounds checking
    let leftX = rect.left + barX
    // Apply transform offset (translateX(-10%) means 10% of tooltip width to the left)
    const transformOffset = tooltipWidth * 0.1
    leftX -= transformOffset
    
    // Ensure tooltip stays within viewport horizontally
    if (leftX < margin) {
      leftX = margin
      el.style.transform = 'translateX(0)' // Remove left offset if at edge
    } else if (leftX + tooltipWidth > viewportWidth - margin) {
      leftX = viewportWidth - tooltipWidth - margin
      el.style.transform = 'translateX(0)' // Remove left offset if at edge
    } else {
      el.style.transform = 'translateX(-10%)' // Normal centered position
    }
    
    el.style.left = `${leftX}px`
    el.style.top = `${topY}px`
    
    // Remove mousemove listener when sidebar-triggered
    if (spendingTrendsMouseMoveHandler) {
      canvas.removeEventListener('mousemove', spendingTrendsMouseMoveHandler)
      spendingTrendsMouseMoveHandler = null
    }
  } else {
    // Direct mouse interaction: follow mouse with offset
    const mouseX = chart._lastEvent?.x ?? (tooltip.caretX || 0)
    const mouseY = chart._lastEvent?.y ?? (tooltip.caretY || 0)
    
    let topY = rect.top + mouseY - 24
    const bottomEdge = topY + tooltipHeight
    if (bottomEdge > viewportHeight - margin) {
      topY = viewportHeight - tooltipHeight - margin
    }
    
    // Calculate horizontal position with viewport bounds checking
    let leftX = rect.left + mouseX + 16
    // Ensure tooltip stays within viewport horizontally
    if (leftX < margin) {
      leftX = margin
    } else if (leftX + tooltipWidth > viewportWidth - margin) {
      leftX = viewportWidth - tooltipWidth - margin
    }
    
    el.style.left = `${leftX}px`
    el.style.top = `${topY}px`
    el.style.transform = 'none'
    
    // Set up mousemove listener for real-time X and Y tracking with bounds checking
    if (!spendingTrendsMouseMoveHandler) {
      spendingTrendsMouseMoveHandler = (e: MouseEvent) => {
        if (spendingTrendsTooltipEl && spendingTrendsTooltipEl.style.opacity !== '0') {
          const elHeight = spendingTrendsTooltipEl.offsetHeight || 200
          const elWidth = spendingTrendsTooltipEl.offsetWidth || 160
          const vpHeight = window.innerHeight
          const vpWidth = window.innerWidth
          const safeMargin = 10
          
          let yPos = e.clientY - 24
          const bottom = yPos + elHeight
          if (bottom > vpHeight - safeMargin) {
            yPos = vpHeight - elHeight - safeMargin
          }
          
          let xPos = e.clientX + 16
          // Ensure tooltip stays within viewport horizontally
          if (xPos < safeMargin) {
            xPos = safeMargin
          } else if (xPos + elWidth > vpWidth - safeMargin) {
            xPos = vpWidth - elWidth - safeMargin
          }
          
          spendingTrendsTooltipEl.style.left = `${xPos}px`
          spendingTrendsTooltipEl.style.top = `${yPos}px`
        }
      }
      canvas.addEventListener('mousemove', spendingTrendsMouseMoveHandler)
    }
  }

  // Setup mobile tooltip dismiss behavior
  if (mobileTooltipCleanup) {
    mobileTooltipCleanup()
    mobileTooltipCleanup = null
  }

  const dismissTooltip = () => {
    if (chart && chart.tooltip) {
      const tooltip = chart.tooltip as any
      tooltip.setActiveElements([], { x: 0, y: 0 })
      chart.update('none')
    }
  }

  mobileTooltipCleanup = setupMobileTooltipDismiss(
    el,
    canvas,
    dismissTooltip
  )
}

const barData = computed(() => {
  const disabledCats = new Set((props.disabledCategories || []).map((s) => String(s)))
  const disabledMonths = new Set((props.disabledMonths || []).map((s) => String(s)))
  const labels = props.data.labels || []
  const datasets = (props.data.datasets || []).map(ds => {
    const isCatDisabled = disabledCats.has(String(ds.label))
    const data = (ds.data || []).map((v, i) => {
      const monthLabel = String(labels[i] || '')
      const isMonthDisabled = disabledMonths.has(monthLabel)
      if (isCatDisabled || isMonthDisabled) return 0
      return Number(v || 0)
    })
    return { ...ds, data }
  })
  return { labels, datasets }
})

const TOP_RADIUS = 8
// Round only the top-most stacked segment per bar (top corners only)
const topBorderRadius = (ctx: any) => {
  const chart = ctx?.chart
  const dataIndex = ctx?.dataIndex
  const dsIndex = ctx?.datasetIndex
  if (!chart || dataIndex == null || dsIndex == null) return 0

  const datasets = chart.data?.datasets || []
  let topIdx: number | null = null
  for (let i = datasets.length - 1; i >= 0; i--) {
    const val = (datasets[i] as any)?.data?.[dataIndex]
    if (val !== null && val !== undefined && Number(val) !== 0) {
      topIdx = i
      break
    }
  }

  if (topIdx === dsIndex) {
    return { topLeft: TOP_RADIUS, topRight: TOP_RADIUS, bottomLeft: 0, bottomRight: 0 }
  }
  return { topLeft: 0, topRight: 0, bottomLeft: 0, bottomRight: 0 }
}

const barOptions = computed(() => ({
  responsive: true,
  maintainAspectRatio: false,
  animation: false,
  datasets: {
    bar: {
      borderRadius: topBorderRadius,
      borderSkipped: false
    }
  },
  plugins: {
    legend: { display: false },
    customGridLines: false, // Disable extended baseline from realtime chart plugin
    barChartGridLines: {}, // Enable local grid plugin with baseline at chartArea.left
    tooltip: {
      enabled: false,
      external: renderSpendingTrendsTooltip,
      // Use custom positioner by function to satisfy TS
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      position: (() => 'segmentCenter') as any,
      mode: 'index' as const,
      intersect: isTouchDevice.value, // On mobile: require direct tap on segment. On desktop: allow hover anywhere
      // Dark/light mode aware styling (matching overview tab)
      backgroundColor: isDarkMode.value ? 'rgba(40, 40, 40, 0.95)' : 'rgba(255, 255, 255, 0.95)',
      titleColor: isDarkMode.value ? '#a1a1aa' : '#6b7280',
      bodyColor: isDarkMode.value ? '#f4f4f5' : '#111827',
      footerColor: isDarkMode.value ? '#a1a1aa' : '#6b7280',
      padding: 12,
      cornerRadius: 8,
      titleFont: { family: 'Montserrat', size: 11, weight: 500 as const },
      bodyFont: { family: 'Montserrat', size: 13, weight: 600 as const },
      footerFont: { family: 'Montserrat', size: 11, weight: 500 as const },
      boxPadding: 6,
      boxWidth: 12,
      boxHeight: 12,
      multiKeyBackground: 'transparent',
      displayColors: true,
    }
  },
  scales: {
    x: { stacked: true, grid: { display: false } },
    y: {
      stacked: true,
      border: { display: false },
      grid: { display: false }, // Custom plugin draws grid lines
      ticks: { callback: (v: any) => props.formatCurrency(Number(v)) }
    }
  },
  hover: { mode: 'nearest' as const, intersect: true },
  onHover: (event: any, active: any[], chart: any) => handleHover(event, active, chart)
}))

// Imperative highlighting API for parent via custom events
let chartInstance: any = null
const barRef = ref<any>(null)
let windowLeaveHandler: ((e?: Event) => void) | null = null
onMounted(() => {
  chartInstance = barRef.value?.chart || null
  // Fallback in case chart instance is created after mount
  setTimeout(() => { if (!chartInstance) chartInstance = barRef.value?.chart || null }, 0)

  // Extra safety: clear hover when leaving the window (fast mouse-out or switching monitors)
  windowLeaveHandler = (e?: Event) => {
    if (e && (e.type === 'mouseout' || e.type === 'pointerout')) {
      const evt = e as MouseEvent
      // Only clear when leaving the document/window (relatedTarget is null)
      if (evt.relatedTarget) return
    }
    clearHoverState()
  }
  window.addEventListener('mouseleave', windowLeaveHandler, { passive: true })
  window.addEventListener('mouseout', windowLeaveHandler, { passive: true })
  window.addEventListener('pointerout', windowLeaveHandler, { passive: true })
  window.addEventListener('blur', windowLeaveHandler, { passive: true })

  // Dark mode observer to update tooltip styling when theme changes
  darkModeObserver = new MutationObserver(() => {
    isDarkMode.value = document.documentElement.classList.contains('dark')
  })
  darkModeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] })
})

function getChart() {
  if (!chartInstance) chartInstance = barRef.value?.chart || null
  return chartInstance
}

// Expose highlight methods
function highlightCategory(label: string | null) {
  const chart = getChart()
  if (!chart) return
  const meta = chart.data.datasets
  for (let i = 0; i < meta.length; i++) {
    const ds = meta[i]
    const alpha = !label || ds.label === label ? 1 : 0.15
    const base: string = (ds as any)._finzenBaseColor
      || (typeof ds.backgroundColor === 'string' ? (ds.backgroundColor as string)
      : Array.isArray(ds.backgroundColor) ? (ds.backgroundColor[0] as string) : '#3b82f6')
    ;(ds as any)._finzenBaseColor = base

    if (Array.isArray(ds.backgroundColor)) {
      const count = chart.data.labels.length
      ds.backgroundColor = Array.from({ length: count }, () => toRgbaWithAlpha(base, alpha))
    } else {
      ds.backgroundColor = toRgbaWithAlpha(base, alpha)
    }
  }
  chart.update('none')
}

function highlightMonth(label: string | null) {
  const chart = getChart()
  if (!chart) return
  const idx = chart.data.labels.findIndex((l: string) => l === label)
  if (idx === -1 || label === null) {
    // Reset: restore full opacity to all bars
    const datasets = chart.data.datasets
    for (let di = 0; di < datasets.length; di++) {
      const ds: any = datasets[di]
      const base: string = ds._finzenBaseColor
        || (typeof ds.backgroundColor === 'string' ? ds.backgroundColor
        : Array.isArray(ds.backgroundColor) ? ds.backgroundColor[0] : '#3b82f6')
      ds._finzenBaseColor = base
      ds.backgroundColor = chart.data.labels.map(() => toRgbaWithAlpha(base, 1))
    }
    chart.update('none')
    return
  }
  // Dim all bars except the hovered month by reducing alpha per data index
  const datasets = chart.data.datasets
  for (let di = 0; di < datasets.length; di++) {
    const ds: any = datasets[di]
    const base: string = ds._finzenBaseColor
      || (typeof ds.backgroundColor === 'string' ? ds.backgroundColor
      : Array.isArray(ds.backgroundColor) ? ds.backgroundColor[0] : '#3b82f6')
    ds._finzenBaseColor = base
    ds.backgroundColor = chart.data.labels.map((_: any, i: number) => toRgbaWithAlpha(base, i === idx ? 1 : 0.2))
  }
  chart.update('none')
}

// helpers for rgba conversions

function toRgbaWithAlpha(color: string, a: number) {
  if (color.startsWith('#')) {
    const r = parseInt(color.slice(1, 3), 16)
    const g = parseInt(color.slice(3, 5), 16)
    const b = parseInt(color.slice(5, 7), 16)
    return `rgba(${r}, ${g}, ${b}, ${a})`
  }
  const m = color.match(/rgba?\((\d+)\s*,\s*(\d+)\s*,\s*(\d+)/)
  if (m) return `rgba(${m[1]}, ${m[2]}, ${m[3]}, ${a})`
  return `rgba(59, 130, 246, ${a})`
}

// React to prop-driven hover hints
watch(() => props.hoverCategory, (v) => {
  highlightCategory(v ?? null)
  const c = getChart()
  if (!c) return
  const tooltip: any = c.tooltip
  if (!v) {
    ;(window as any)._finzenBarActiveDs = null
    tooltip?.setActiveElements([], { x: 0, y: 0 })
    c.update('none')
    return
  }
  const dsIndex = c.data.datasets.findIndex((d: any) => d.label === v)
  if (dsIndex < 0) return
  ;(window as any)._finzenBarActiveDs = dsIndex
  const meta: any = c.getDatasetMeta(dsIndex)
  const dataArr: number[] = (c.data.datasets[dsIndex] as any).data || []
  let idx = dataArr.length - 1
  for (let i = dataArr.length - 1; i >= 0; i--) {
    if (Number(dataArr[i] || 0) > 0) { idx = i; break }
  }
  const el: any = meta?.data?.[idx]
  if (el && tooltip) {
    tooltip.setActiveElements([{ datasetIndex: dsIndex, index: idx }], { x: el.x, y: (el.y + (el.base ?? el.y)) / 2 })
    c.update('none')
  }
})
watch(() => props.hoverMonth, (v) => {
  highlightMonth(v ?? null)
  const c = getChart()
  if (!c) return
  const tooltip: any = c.tooltip
  if (!v) {
    // Clear tooltip when month hover ends
    tooltip?.setActiveElements([], { x: 0, y: 0 })
    c.update('none')
    return
  }
  // Find the index for this month
  const idx = c.data.labels.findIndex((l: string) => l === v)
  if (idx < 0) return
  
  // Build active elements for all datasets at this month index
  const activeElements: Array<{ datasetIndex: number; index: number }> = []
  const datasets = c.data.datasets
  for (let di = 0; di < datasets.length; di++) {
    const val = (datasets[di] as any).data?.[idx]
    if (val !== null && val !== undefined && Number(val) !== 0) {
      activeElements.push({ datasetIndex: di, index: idx })
    }
  }
  
  if (activeElements.length > 0 && tooltip) {
    // Get the x position of the bar (from first dataset's element at this index)
    const meta = c.getDatasetMeta(activeElements[0].datasetIndex)
    const el: any = meta?.data?.[idx]
    if (el) {
      // Position tooltip centered above the bar
      const barX = el.x
      const barTop = el.y
      tooltip.setActiveElements(activeElements, { x: barX, y: barTop })
      c.update('none')
    }
  }
})

// Comprehensive cleanup function to clear all hover state
function clearHoverState() {
  const c = getChart()
  if (!c) return
  highlightCategory(null)
  const canvas = c.canvas as HTMLCanvasElement
  if (canvas) canvas.style.cursor = 'default'
  const tooltip = c.tooltip as any
  if (tooltip) {
    ;(window as any)._finzenBarActiveDs = null
    tooltip.setActiveElements([], { x: 0, y: 0 })
    c.update('none')
  }
}

// Hover behavior on segments to dim other categories similar to sidebar
const handleHover = (_evt: any, elements: any[], chart: any) => {
  const c = chart || getChart()
  if (!c) return
  if (elements && elements.length > 0) {
    const el = elements[0]
    const dsIndex = el.datasetIndex
    const ds = c.data.datasets?.[dsIndex]
    const label = (ds?.label as string) || null
    highlightCategory(label)
    const canvas = c.canvas as HTMLCanvasElement
    if (canvas) canvas.style.cursor = 'pointer'
    // Force tooltip refresh at the element's position
    const tooltip = c.tooltip as any
    if (tooltip && el) {
      // Share active dataset index globally for the custom positioner
      ;(window as any)._finzenBarActiveDs = dsIndex
      tooltip.setActiveElements([{ datasetIndex: el.datasetIndex, index: el.index }], { x: el.x, y: (el.y + (el.base ?? el.y)) / 2 })
      c.update('none')
    }
  } else {
    clearHoverState()
  }
}

// Document-level safety check for fast mouse movements
let documentMoveHandler: ((e: PointerEvent) => void) | null = null

onMounted(() => {
  // Wait for chart to be ready before setting up event listeners
  const setupListeners = () => {
    const c = getChart()
    const canvas = c?.canvas as HTMLCanvasElement | undefined
    if (canvas) {
      const leave = () => clearHoverState()
      // Use capture phase and multiple event types for reliability
      canvas.addEventListener('mouseleave', leave, { capture: true })
      canvas.addEventListener('pointerleave', leave, { capture: true })
      canvas.addEventListener('mouseout', leave) // Backup event for quick movements
      ;(canvas as any)._finzenLeave = leave
      ;(canvas as any)._finzenOut = leave

      // Document-level safety: check if pointer is outside canvas bounds
      // But don't clear if hover is driven by props (sidebar interaction)
      documentMoveHandler = (e: PointerEvent) => {
        // Skip if hover is being controlled by props (sidebar hover)
        if (props.hoverCategory || props.hoverMonth) return

        const rect = canvas.getBoundingClientRect()
        const isOutside = e.clientX < rect.left || e.clientX > rect.right ||
                          e.clientY < rect.top || e.clientY > rect.bottom
        if (isOutside && (window as any)._finzenBarActiveDs !== null) {
          clearHoverState()
        }
      }
      document.addEventListener('pointermove', documentMoveHandler, { passive: true })
    } else {
      // Retry if chart not ready yet
      setTimeout(setupListeners, 50)
    }
  }
  setupListeners()
})

onBeforeUnmount(() => {
  if (mobileTooltipCleanup) {
    mobileTooltipCleanup()
    mobileTooltipCleanup = null
  }
  const c = getChart()
  const canvas = (c?.canvas as any) || null
  if (canvas) {
    if (canvas._finzenLeave) {
      canvas.removeEventListener('mouseleave', canvas._finzenLeave, { capture: true })
      canvas.removeEventListener('pointerleave', canvas._finzenLeave, { capture: true })
    }
    if (canvas._finzenOut) {
      canvas.removeEventListener('mouseout', canvas._finzenOut)
    }
  }
  if (windowLeaveHandler) {
    window.removeEventListener('mouseleave', windowLeaveHandler)
    window.removeEventListener('mouseout', windowLeaveHandler)
    window.removeEventListener('pointerout', windowLeaveHandler)
    window.removeEventListener('blur', windowLeaveHandler)
    windowLeaveHandler = null
  }
  // Clean up document-level move handler
  if (documentMoveHandler) {
    document.removeEventListener('pointermove', documentMoveHandler)
    documentMoveHandler = null
  }
  // Clean up dark mode observer
  if (darkModeObserver) {
    darkModeObserver.disconnect()
    darkModeObserver = null
  }
  // Clean up resize handler
  if (resizeHandler) {
    window.removeEventListener('resize', resizeHandler)
    resizeHandler = null
  }
  // Clean up external tooltip element and mousemove handler
  if (spendingTrendsMouseMoveHandler) {
    // Try to remove from any canvas that might have it
    const canvas = barRef.value?.chart?.canvas
    if (canvas) {
      canvas.removeEventListener('mousemove', spendingTrendsMouseMoveHandler)
    }
    spendingTrendsMouseMoveHandler = null
  }
  if (spendingTrendsTooltipEl) {
    spendingTrendsTooltipEl.remove()
    spendingTrendsTooltipEl = null
  }
  // Explicitly destroy Chart.js instance to prevent memory leaks
  if (chartInstance) {
    chartInstance.destroy()
    chartInstance = null
  }
})

// Provide methods to parent component through expose
defineExpose({ highlightCategory, highlightMonth })
</script>

<style scoped>
</style>


