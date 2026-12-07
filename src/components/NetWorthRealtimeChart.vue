<template>
  <div>
    <div v-if="!hideHeader" class="flex items-center gap-2 mb-3">
      <div class="ml-auto pill-selector-group">
        <button
          v-for="r in ranges"
          :key="r"
          type="button"
          class="pill-selector-option max-[433px]:text-[9px]"
          :class="range === r ? 'pill-selector-active' : ''"
          @click="$emit('update:range', r)"
        >
          {{ r }}
        </button>
      </div>
    </div>

    <div :class="containerHeightClass" @mouseleave="() => { emit('update:hoverIndex', null); emit('update:hoverValue', null) }">
      <Line :key="chartKey" :data="lineData" :options="lineOptions" />
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onActivated, onMounted, onUnmounted, ref, watch } from 'vue'
import { Line } from 'vue-chartjs'
import {
  Chart as ChartJS,
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  Legend,
  Tooltip
} from 'chart.js'
import { setupMobileTooltipDismiss } from '@/utils/mobileTooltip'

ChartJS.register(CategoryScale, LinearScale, PointElement, LineElement, Legend, Tooltip)

// Mobile tooltip dismiss cleanup
let mobileTooltipCleanup: (() => void) | null = null

// Guard flag to prevent recursive tooltip handler calls
let isUpdatingChart = false

// External tooltip handler for frosted glass effect
const getOrCreateTooltip = (chart: any) => {
  let tooltipEl = chart.canvas.parentNode.querySelector('#chartjs-tooltip')

  if (!tooltipEl) {
    tooltipEl = document.createElement('div')
    tooltipEl.id = 'chartjs-tooltip'
    tooltipEl.style.pointerEvents = 'none'
    tooltipEl.style.position = 'absolute'
    tooltipEl.style.transition = 'all .15s ease'
    tooltipEl.style.zIndex = '100'
    
    const inner = document.createElement('div')
    inner.id = 'chartjs-tooltip-inner'
    tooltipEl.appendChild(inner)
    chart.canvas.parentNode.appendChild(tooltipEl)
  }

  return tooltipEl
}

const externalTooltipHandler = (context: any) => {
  // Prevent recursive calls
  if (isUpdatingChart) {
    return
  }

  const { chart, tooltip } = context
  const tooltipEl = getOrCreateTooltip(chart)

  // Hide if no tooltip
  if (tooltip.opacity === 0) {
    tooltipEl.style.opacity = '0'
    // Clear chart's active elements to hide hover indicators (dot and dashed lines)
    if (chart) {
      chart.setActiveElements([])
      isUpdatingChart = true
      chart.update('none')
      isUpdatingChart = false
    }
    // Cleanup mobile dismiss handlers when tooltip hides
    if (mobileTooltipCleanup) {
      mobileTooltipCleanup()
      mobileTooltipCleanup = null
    }
    return
  }

  // Set content
  if (tooltip.body) {
    const titleLines = tooltip.title || []
    const bodyLines = tooltip.body.map((b: any) => b.lines)

    const inner = tooltipEl.querySelector('#chartjs-tooltip-inner')
    if (inner) {
      // Check for dark mode
      const isDark = document.documentElement.classList.contains('dark')
      
      // Frosted glass styling
      inner.style.cssText = `
        padding: 12px 16px;
        border-radius: 10px;
        text-align: center;
        font-family: Montserrat, sans-serif;
        backdrop-filter: blur(5px);
        -webkit-backdrop-filter: blur(5px);
        ${isDark
          ? `background: rgba(30, 30, 35, 0.35);
             box-shadow: 0 4px 12px 0 rgba(0, 0, 0, 0.3);
             border: 1px solid rgba(255, 255, 255, 0.12);`
          : `background: rgba(236, 236, 236, 0.01);
             box-shadow: 0 0 4.2px 0 rgba(0, 0, 0, 0.25);
             border: 1px solid rgba(255, 255, 255, 0.3);`
        }
      `
      
      // Clear existing content
      inner.innerHTML = ''

      // Add title lines
      titleLines.forEach((title: string) => {
        const titleDiv = document.createElement('div')
        titleDiv.textContent = title
        titleDiv.style.fontSize = '11px'
        titleDiv.style.fontWeight = '500'
        titleDiv.style.color = isDark ? '#a1a1aa' : '#6b7280'
        titleDiv.style.marginBottom = '4px'
        inner.appendChild(titleDiv)
      })

      // Add body lines
      bodyLines.forEach((body: string[]) => {
        body.forEach((line: string) => {
          const bodyDiv = document.createElement('div')
          bodyDiv.textContent = line
          bodyDiv.style.fontSize = '14px'
          bodyDiv.style.fontWeight = '700'
          bodyDiv.style.color = isDark ? '#f4f4f5' : '#111827'
          inner.appendChild(bodyDiv)
        })
      })

      // Add change indicator if baseline is provided
      if (props.baselineValue != null && typeof props.baselineValue === 'number' && isFinite(props.baselineValue) && tooltip.dataPoints && tooltip.dataPoints.length > 0) {
        const currentValue = tooltip.dataPoints[0].parsed?.y
        if (typeof currentValue === 'number' && isFinite(currentValue) && props.baselineValue !== 0) {
          const changeAbs = currentValue - props.baselineValue
          const changePct = (changeAbs / props.baselineValue) * 100
          const isPositive = changeAbs >= 0
          const changeColor = isPositive ? '#2BCBBA' : '#FC5C65'

          const changeDiv = document.createElement('div')
          changeDiv.style.fontSize = '11px'
          changeDiv.style.fontWeight = '600'
          changeDiv.style.marginTop = '6px'
          changeDiv.style.paddingTop = '6px'
          changeDiv.style.borderTop = `1px solid ${isDark ? 'rgba(255, 255, 255, 0.1)' : 'rgba(0, 0, 0, 0.1)'}`
          changeDiv.style.display = 'flex'
          changeDiv.style.alignItems = 'center'
          changeDiv.style.justifyContent = 'center'
          changeDiv.style.gap = '6px'

          const arrowSpan = document.createElement('span')
          arrowSpan.textContent = isPositive ? '▲' : '▼'
          arrowSpan.style.color = changeColor
          changeDiv.appendChild(arrowSpan)

          const valueSpan = document.createElement('span')
          valueSpan.textContent = props.formatCurrency(Math.abs(changeAbs))
          valueSpan.style.color = changeColor
          changeDiv.appendChild(valueSpan)

          const percentSpan = document.createElement('span')
          percentSpan.textContent = `(${changePct >= 0 ? '+' : ''}${changePct.toFixed(2)}%)`
          percentSpan.style.color = isDark ? '#9ca3af' : '#6b7280'
          changeDiv.appendChild(percentSpan)

          inner.appendChild(changeDiv)
        }
      }
    }
  }

  // Position
  const { offsetLeft: positionX, offsetTop: positionY } = chart.canvas
  const chartArea = chart.chartArea
  const chartLeft = positionX + chartArea.left
  const chartRight = positionX + chartArea.right
  const chartTop = positionY + chartArea.top
  const chartBottom = positionY + chartArea.bottom
  
  // First, position tooltip centered to measure its dimensions
  tooltipEl.style.opacity = '1'
  tooltipEl.style.left = positionX + tooltip.caretX + 'px'
  tooltipEl.style.top = positionY + tooltip.caretY + 'px'
  tooltipEl.style.transform = 'translate(-50%, calc(-100% - 15px))'
  
  // Measure tooltip dimensions using getBoundingClientRect for accurate measurement
  const tooltipRect = tooltipEl.getBoundingClientRect()
  const tooltipWidth = tooltipRect.width
  const tooltipHeight = tooltipRect.height
  const tooltipCenterX = positionX + tooltip.caretX
  const tooltipCenterY = positionY + tooltip.caretY
  
  // Calculate tooltip edges when centered
  const tooltipLeftEdge = tooltipCenterX - (tooltipWidth / 2)
  const tooltipRightEdge = tooltipCenterX + (tooltipWidth / 2)
  const tooltipTopEdge = tooltipCenterY - tooltipHeight - 15 // 15px gap from point
  const tooltipBottomEdge = tooltipCenterY - 15 // 15px gap from point
  
  // Adjust horizontal positioning if tooltip would exceed chart area
  let transformX = '-50%'
  if (tooltipRightEdge > chartRight) {
    // Tooltip would exceed right boundary, shift left
    const overflow = tooltipRightEdge - chartRight
    const shiftAmount = tooltipWidth / 2 - overflow
    transformX = `calc(-100% + ${shiftAmount}px)`
  } else if (tooltipLeftEdge < chartLeft) {
    // Tooltip would exceed left boundary, shift right
    const overflow = chartLeft - tooltipLeftEdge
    const shiftAmount = -tooltipWidth / 2 + overflow
    transformX = `${shiftAmount}px`
  }
  
  // Adjust vertical positioning if tooltip would exceed chart area
  let transformY = 'calc(-100% - 15px)'
  if (tooltipTopEdge < chartTop) {
    // Tooltip would exceed top boundary, position below point instead
    transformY = '15px'
  } else if (tooltipBottomEdge > chartBottom) {
    // Tooltip would exceed bottom boundary (shouldn't happen with current positioning, but guard anyway)
    const overflow = tooltipBottomEdge - chartBottom
    transformY = `calc(-100% - ${15 + overflow}px)`
  }
  
  // Apply final positioning
  tooltipEl.style.left = positionX + tooltip.caretX + 'px'
  tooltipEl.style.top = positionY + tooltip.caretY + 'px'
  tooltipEl.style.transform = `translate(${transformX}, ${transformY})`

  // Setup mobile tooltip dismiss behavior
  if (mobileTooltipCleanup) {
    mobileTooltipCleanup()
    mobileTooltipCleanup = null
  }

  const dismissTooltip = () => {
    if (chart && chart.tooltip) {
      const tooltip = chart.tooltip as any
      // Clear tooltip active elements
      tooltip.setActiveElements([], { x: 0, y: 0 })
      // Also clear chart's active elements to hide hover indicators (dot and dashed lines)
      chart.setActiveElements([])
      isUpdatingChart = true
      chart.update('none')
      isUpdatingChart = false
      // Also clear hover state
      emit('update:hoverIndex', null)
      emit('update:hoverValue', null)
    }
  }

  mobileTooltipCleanup = setupMobileTooltipDismiss(
    tooltipEl,
    chart.canvas as HTMLCanvasElement,
    dismissTooltip
  )
}

// Custom plugin to draw grid lines with solid bottom and dashed others
const customGridPlugin = {
  id: 'customGridLines',
  beforeDatasetsDraw: (chart: any) => {
    // Check if plugin is disabled for this chart
    if (chart.options?.plugins?.customGridLines === false) return

    const yScale = chart.scales.y
    if (!yScale) return
    const ctx = chart.ctx
    const left = chart.chartArea.left
    const right = chart.chartArea.right
    const ticks = yScale.ticks
    
    if (!ticks || ticks.length === 0) return
    
    // Check for dark mode
    const isDark = document.documentElement.classList.contains('dark')
    
    ctx.save()
    ctx.lineCap = 'round' // Rounded start/end points
    
    ticks.forEach((tick: any, index: number) => {
      const y = yScale.getPixelForValue(tick.value)
      
      if (index === 0) {
        // Bottom line: solid and thicker, extends to align with labels
        ctx.beginPath()
        ctx.moveTo(yScale.left, y) // Start from label area
        ctx.lineTo(right, y)
        ctx.setLineDash([])
        ctx.lineWidth = 2
        ctx.strokeStyle = isDark ? '#404040' : '#D4D4D4'
        ctx.stroke()
      } else {
        // Other lines: dashed, only in chart area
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

// Custom plugin to draw dotted lines from hovered point to axes
// Only active for pure line charts with net worth/investments data (excludes bar charts)
const hoverLinesPlugin = {
  id: 'hoverLines',
  afterDraw: (chart: any) => {
    // Check if plugin is explicitly disabled
    const pluginOptions = chart.options?.plugins?.hoverLines
    if (pluginOptions === false) return
    
    // Only draw for pure LINE charts (not bar charts or mixed charts)
    // Chart.js stores the type in config.type
    const chartType = chart.config?.type || chart.type
    if (chartType !== 'line') return
    
    // Exclude charts that have any bar datasets (like NetWorthChart which is bar+line)
    const datasets = chart.data?.datasets || []
    const hasBarDatasets = datasets.some((ds: any) => ds.type === 'bar')
    if (hasBarDatasets) return
    
    // Only draw for net worth/investments line charts - check dataset label
    const isNetWorthLineChart = datasets.some((ds: any) => 
      (ds.label === 'Net Worth' || ds.label === 'Investments')
    )
    
    if (!isNetWorthLineChart) return
    
    const activeElements = chart.getActiveElements()
    if (!activeElements || activeElements.length === 0) return
    
    const activeElement = activeElements[0]
    const x = activeElement.element.x
    const y = activeElement.element.y
    const ctx = chart.ctx
    const yScale = chart.scales.y
    const xScale = chart.scales.x
    
    if (!yScale || !xScale) return
    
    ctx.save()
    ctx.setLineDash([4, 4])
    ctx.lineWidth = 1
    ctx.strokeStyle = '#3867d6'
    
    // Vertical line from point to X-axis (bottom)
    ctx.beginPath()
    ctx.moveTo(x, y)
    ctx.lineTo(x, chart.chartArea.bottom)
    ctx.stroke()
    
    // Horizontal line from point to Y-axis (left)
    ctx.beginPath()
    ctx.moveTo(x, y)
    ctx.lineTo(yScale.left, y)
    ctx.stroke()
    
    ctx.restore()
  }
}

ChartJS.register(customGridPlugin, hoverLinesPlugin)

const props = withDefaults(defineProps<{
  labels: string[]
  values: Array<number | null>
  range: '1H' | '24H' | '1W' | '1M' | '3M' | '6M' | '1Y' | 'All'
  formatCurrency: (n: number) => string
  dateOnlyTooltip?: boolean
  showXAxis?: boolean
  hideHeader?: boolean
  heightClass?: string // tailwind height class for container
  baselineValue?: number | null // Baseline value for change calculation
  enableMorphAnimation?: boolean // Enable smooth morphing animation (requires resampling)
}>(), {
  dateOnlyTooltip: false,
  showXAxis: false,
  hideHeader: false,
  heightClass: 'h-[70vh] min-h-[440px]',
  baselineValue: null,
  enableMorphAnimation: true
})

const emit = defineEmits<{ 
  (e: 'update:range', v: typeof props.range): void
  (e: 'update:hoverIndex', v: number | null): void
  (e: 'update:hoverValue', v: number | null): void
}>()

const ranges: typeof props.range[] = ['1H', '24H', '1W', '1M', '3M', '6M', '1Y', 'All']

const containerHeightClass = computed(() => props.heightClass)

// Fixed number of points for smooth morphing animation
const FIXED_POINTS = 200

// Track range changes - animation only after user changes range (not on initial load)
const rangeChangeCount = ref(0)
const isMounted = ref(false)
const isActivated = ref(false)
const canAnimate = ref(false)
const previousRange = ref<string | null>(null)
const chartKey = ref(0) // Incrementing key forces chart recreation on activation

onMounted(() => {
  isMounted.value = true
  previousRange.value = props.range
  // Delay enabling animation to skip initial prop updates
  setTimeout(() => {
    canAnimate.value = true
  }, 100)
})

// Reset animation state when component is activated (for KeepAlive)
onActivated(() => {
  isActivated.value = true
  // Reset to prevent animation on activation
  rangeChangeCount.value = 0
  canAnimate.value = false
  previousRange.value = props.range
  // Delay enabling animation to skip prop updates during activation
  setTimeout(() => {
    canAnimate.value = true
  }, 100)

  // Force complete chart recreation to fix stale canvas after KeepAlive reactivation
  // Incrementing the key forces Vue to destroy and recreate the Line component
  chartKey.value++
})

watch(() => props.range, (newRange) => {
  // Only animate if:
  // 1. Component is mounted
  // 2. Animation is enabled (after initial delay)
  // 3. Range actually changed from previous value
  if (isMounted.value && canAnimate.value && previousRange.value !== null && newRange !== previousRange.value) {
    rangeChangeCount.value++
  }
  previousRange.value = newRange
})

// Monotone cubic Hermite spline interpolation (preserves curve smoothness)
// Only interpolates within actual data range - does NOT extrapolate beyond data
const resampleWithSpline = (values: (number | null)[], labels: string[]): { values: (number | null)[], labels: string[] } => {
  // Filter out nulls for spline calculation, track their positions
  const validPoints: { x: number; y: number }[] = []
  for (let i = 0; i < values.length; i++) {
    if (values[i] !== null) {
      validPoints.push({ x: i, y: values[i] as number })
    }
  }

  if (validPoints.length < 2) {
    // Not enough points for interpolation - return original data unchanged
    return { values: [...values], labels: [...labels] }
  }

  const n = validPoints.length
  const dataStartX = validPoints[0].x
  const dataEndX = validPoints[n - 1].x
  const maxX = values.length - 1

  // Calculate slopes using finite differences (monotone cubic Hermite)
  const slopes: number[] = []
  for (let i = 0; i < n; i++) {
    if (i === 0) {
      slopes.push((validPoints[1].y - validPoints[0].y) / (validPoints[1].x - validPoints[0].x))
    } else if (i === n - 1) {
      slopes.push((validPoints[n - 1].y - validPoints[n - 2].y) / (validPoints[n - 1].x - validPoints[n - 2].x))
    } else {
      const d0 = (validPoints[i].y - validPoints[i - 1].y) / (validPoints[i].x - validPoints[i - 1].x)
      const d1 = (validPoints[i + 1].y - validPoints[i].y) / (validPoints[i + 1].x - validPoints[i - 1].x)
      slopes.push((d0 + d1) / 2)
    }
  }

  // Ensure monotonicity by adjusting slopes
  for (let i = 0; i < n - 1; i++) {
    const delta = (validPoints[i + 1].y - validPoints[i].y) / (validPoints[i + 1].x - validPoints[i].x)
    if (Math.abs(delta) < 1e-10) {
      slopes[i] = 0
      slopes[i + 1] = 0
    } else {
      const alpha = slopes[i] / delta
      const beta = slopes[i + 1] / delta
      const tau = alpha * alpha + beta * beta
      if (tau > 9) {
        const t = 3 / Math.sqrt(tau)
        slopes[i] = t * alpha * delta
        slopes[i + 1] = t * beta * delta
      }
    }
  }

  // Hermite basis functions
  const hermite = (t: number, p0: number, p1: number, m0: number, m1: number): number => {
    const t2 = t * t
    const t3 = t2 * t
    return (2 * t3 - 3 * t2 + 1) * p0 + (t3 - 2 * t2 + t) * m0 + (-2 * t3 + 3 * t2) * p1 + (t3 - t2) * m1
  }

  // Evaluate spline at FIXED_POINTS evenly spaced positions
  const newValues: (number | null)[] = []
  const newLabels: string[] = []

  for (let i = 0; i < FIXED_POINTS; i++) {
    const targetX = (i / (FIXED_POINTS - 1)) * maxX

    // Don't extrapolate - return null for positions outside data range
    if (targetX < dataStartX || targetX > dataEndX) {
      newValues.push(null)
      const nearestIdx = Math.round(targetX)
      newLabels.push(labels[Math.min(nearestIdx, labels.length - 1)] || '')
      continue
    }

    // Find which segment we're in
    let segIdx = 0
    for (let j = 0; j < n - 1; j++) {
      if (targetX >= validPoints[j].x && targetX <= validPoints[j + 1].x) {
        segIdx = j
        break
      }
    }

    const x0 = validPoints[segIdx].x
    const x1 = validPoints[segIdx + 1].x
    const h = x1 - x0
    const t = h > 0 ? (targetX - x0) / h : 0

    const y = hermite(
      t,
      validPoints[segIdx].y,
      validPoints[segIdx + 1].y,
      slopes[segIdx] * h,
      slopes[segIdx + 1] * h
    )

    newValues.push(y)

    // Use nearest label for tooltip
    const nearestIdx = Math.round(targetX)
    newLabels.push(labels[Math.min(nearestIdx, labels.length - 1)] || '')
  }

  return { values: newValues, labels: newLabels }
}

// Only resample if morphing animation is enabled
const resampledData = computed(() => {
  if (!props.enableMorphAnimation) {
    return { values: props.values, labels: props.labels }
  }
  return resampleWithSpline(props.values, props.labels)
})

const lineData = computed(() => ({
  labels: resampledData.value.labels,
  datasets: [
    {
      type: 'line' as const,
      label: 'Net Worth',
      borderColor: '#3867d6',
      backgroundColor: 'rgba(56,103,214,0.2)',
      borderCapStyle: 'round' as const,
      data: resampledData.value.values,
      tension: 0.3,
      cubicInterpolationMode: 'monotone' as const,
      pointRadius: 0,
      pointHoverRadius: 5,
      pointHoverBackgroundColor: '#3867d6',
      pointHoverBorderColor: '#3867d6',
      pointHoverBorderWidth: 0,
      hitRadius: 8,
      clip: false as const,
    }
  ]
}))

const lineOptions = computed<any>(() => ({
  responsive: true,
  maintainAspectRatio: false,
  animation: (props.enableMorphAnimation && rangeChangeCount.value > 0) ? {
    duration: 600,
    easing: 'easeInOutQuad'
  } : false,
  animations: {
    x: false,
    y: { duration: 600, easing: 'easeInOutQuad' },
  },
  transitions: {
    active: {
      animation: {
        duration: 0 // Instant hover dot - no grow animation
      }
    }
  },
  layout: {
    padding: {
      right: 6
    }
  },
  interaction: { mode: 'nearest', intersect: false, axis: 'x' },
  onHover: (_event: any, elements: any[]) => {
    if (elements && elements.length > 0) {
      const el = elements[0]
      const idx = typeof el.index === 'number' ? el.index : (typeof el._index === 'number' ? el._index : null)
      emit('update:hoverIndex', idx)
      
      // Also emit the actual hovered value from resampled data
      if (idx !== null && idx >= 0 && idx < resampledData.value.values.length) {
        const hoveredValue = resampledData.value.values[idx]
        const value = (typeof hoveredValue === 'number' && isFinite(hoveredValue)) ? Number(hoveredValue) : null
        emit('update:hoverValue', value)
      } else {
        emit('update:hoverValue', null)
      }
    } else {
      emit('update:hoverIndex', null)
      emit('update:hoverValue', null)
    }
  },
  plugins: {
    legend: { display: false },
    customGridLines: {},
    hoverLines: {}, // Enable hover lines for net worth charts
    tooltip: {
      enabled: false,
      external: externalTooltipHandler,
      yAlign: 'bottom',
      xAlign: 'center',
      caretPadding: 10,
      caretSize: 0,
      displayColors: false,
      padding: 12,
      titleFont: { family: 'Montserrat' },
      bodyFont: { family: 'Montserrat' },
      callbacks: {
        title: (items: any[]) => {
          const idx = items && items.length ? items[0].dataIndex : 0
          const iso = (resampledData.value.labels[idx] || '') as string
          if (!iso) return ''
          const d = new Date(iso)
          if (isNaN(d.getTime())) return ''
          const dd = String(d.getDate()).padStart(2, '0')
          const mm = String(d.getMonth() + 1).padStart(2, '0')
          // For date-only tooltip, show DD.MM.YY for all ranges
          if (props.dateOnlyTooltip) {
            const YY = String(d.getFullYear()).slice(-2)
            return `${dd}.${mm}.${YY}`
          }
          // For 3M and wider ranges, show DD.MM.YY
          if (props.range === '3M' || props.range === '6M' || props.range === '1Y' || props.range === 'All') {
            const YY = String(d.getFullYear()).slice(-2)
            return `${dd}.${mm}.${YY}`
          }
          // For shorter ranges, show DD.MM HH:MM
          const HH = String(d.getHours()).padStart(2, '0')
          const MM = String(d.getMinutes()).padStart(2, '0')
          return `${dd}.${mm} ${HH}:${MM}`
        },
        label: (ctx: any) => `${props.formatCurrency(ctx.parsed.y)}`
      }
    }
  },
  scales: {
    x: {
      stacked: false,
      grid: { display: false },
      display: props.showXAxis,
      offset: true,
      ticks: {
        font: { family: 'Montserrat' },
        color: () => {
          // Dynamic color based on dark mode
          return document.documentElement.classList.contains('dark') ? '#9ca3af' : '#6b7280'
        },
        autoSkip: false,
        callback: (_value: any, index: number) => {
          const label = (resampledData.value.labels[index] || '') as string
          if (!label) return ''
          const d = new Date(label)
          if (isNaN(d.getTime())) return ''
          const dd = String(d.getDate()).padStart(2, '0')
          const mm = String(d.getMonth() + 1).padStart(2, '0')
          const YY = String(d.getFullYear()).slice(-2)
          const yyyy = d.getFullYear()
          const HH = String(d.getHours()).padStart(2, '0')
          const MM = String(d.getMinutes()).padStart(2, '0')
          const h = d.getHours()
          const m = d.getMinutes()
          const day = d.getDate()
          const month = d.getMonth() + 1

          // For showXAxis mode (overview), show every 5th day
          if (props.showXAxis) {
            if (day === 1 || day === 5 || day === 10 || day === 15 || day === 20 || day === 25) {
              return `${dd}.${mm}`
            }
            return ''
          }

          switch (props.range) {
            case '1H':
              // Every 10 minutes
              if (m % 10 === 0) return `${HH}:${MM}`
              return ''
            case '24H':
              // Hourly
              if (m === 0) return `${dd}.${mm} - ${HH}:${MM}`
              return ''
            case '1W':
            case '1M':
              // Daily at midnight
              if (h === 0 && m === 0) return `${dd}.${mm}`
              return ''
            case '3M':
              // 1st and 15th of month at midnight
              if (h === 0 && m === 0 && (day === 1 || day === 15)) return `${dd}.${mm}`
              return ''
            case '6M':
            case '1Y':
              // Monthly at midnight on day 1
              if (h === 0 && m === 0 && day === 1) return `${String(month).padStart(2, '0')}.${YY}`
              return ''
            case 'All':
              // Yearly on Jan 1st at midnight
              if (h === 0 && m === 0 && day === 1 && month === 1) return `${yyyy}`
              return ''
            default:
              return ''
          }
        },
      }
    },
    y: {
      stacked: false,
      border: {
        display: false
      },
      grid: {
        display: false // We draw custom grid lines via plugin
      },
      ticks: { 
        font: { family: 'Montserrat' },
        color: () => {
          // Dynamic color based on dark mode
          return document.documentElement.classList.contains('dark') ? '#9ca3af' : '#6b7280'
        },
        maxTicksLimit: 5,
        callback: (v: any, index: number) => {
          // Hide the bottom-most label (first tick)
          if (index === 0) return ''
          const n = Number(v)
          if (Math.abs(n) >= 1.0e9) return (n / 1.0e9).toFixed(1).replace(/\.0$/, '') + 'B'
          if (Math.abs(n) >= 1.0e6) return (n / 1.0e6).toFixed(1).replace(/\.0$/, '') + 'M'
          if (Math.abs(n) >= 1.0e3) return (n / 1.0e3).toFixed(1).replace(/\.0$/, '') + 'k'
          return props.formatCurrency(n)
        }
      }
    }
  }
}))

// Cleanup tooltip on unmount
onUnmounted(() => {
  if (mobileTooltipCleanup) {
    mobileTooltipCleanup()
    mobileTooltipCleanup = null
  }
  const tooltipEl = document.getElementById('chartjs-tooltip')
  if (tooltipEl) {
    tooltipEl.remove()
  }
})
</script>

<style scoped>
</style>




