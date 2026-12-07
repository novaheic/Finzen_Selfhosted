<template>
  <div>
    <div class="h-[63.2vh] min-h-[450px] max-[765px]:h-[40vh] max-[765px]:min-h-[275px]">
      <Bar :data="chartData" :options="chartOptions" :plugins="[barChartGridPlugin]" />
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, ref, onMounted } from 'vue'
import { Bar } from 'vue-chartjs'
import {
  Chart as ChartJS,
  CategoryScale,
  LinearScale,
  BarElement,
  Legend,
  Tooltip
} from 'chart.js'
import { setupMobileTooltipDismiss } from '@/utils/mobileTooltip'

ChartJS.register(CategoryScale, LinearScale, BarElement, Legend, Tooltip)

// External tooltip for frosted glass effect (matching other charts)
let cfTooltipEl: HTMLDivElement | null = null
let cfTooltipMouseMoveHandler: ((e: MouseEvent) => void) | null = null
let cfTooltipCanvas: HTMLCanvasElement | null = null
let cfLastMouseY: number | null = null
let mobileTooltipCleanup: (() => void) | null = null

const renderCashflowTooltip = (context: any) => {
  const { chart, tooltip } = context

  if (!cfTooltipEl) {
    cfTooltipEl = document.createElement('div')
    cfTooltipEl.style.position = 'fixed'
    cfTooltipEl.style.pointerEvents = 'none'
    cfTooltipEl.style.zIndex = '9999'
    cfTooltipEl.style.transition = 'opacity 0.1s ease'
    document.body.appendChild(cfTooltipEl)
  }

  const el = cfTooltipEl
  const canvas = chart.canvas as HTMLCanvasElement
  cfTooltipCanvas = canvas

  if (tooltip.opacity === 0) {
    el.style.opacity = '0'
    if (cfTooltipMouseMoveHandler) {
      canvas.removeEventListener('mousemove', cfTooltipMouseMoveHandler)
      cfTooltipMouseMoveHandler = null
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
  const bodyColor = isDark ? '#f4f4f5' : '#111827'

  const dataPoint = tooltip.dataPoints?.[0]
  if (!dataPoint) {
    el.style.opacity = '0'
    return
  }

  // Format date as DD.MM.YYYY if dates array is provided
  const dataIndex = dataPoint.dataIndex
  const dateObj = props.dates?.[dataIndex]
const dateLabel = dateObj
  ? (props.isDaily
    ? `${String(dateObj.getDate()).padStart(2, '0')}.${String(dateObj.getMonth() + 1).padStart(2, '0')}.${dateObj.getFullYear()}`
    : dateObj.toLocaleString('en-US', { month: 'short', year: 'numeric' }))
  : dataPoint.label || ''
  
  const label = dataPoint.dataset?.label || ''
  const value = props.formatCurrency(dataPoint.parsed?.y ?? 0)
  const color = dataPoint.dataset?.backgroundColor || '#45AAF2'
  const dateColor = isDark ? '#9ca3af' : '#6b7280'

  const element = dataPoint.element
  const segmentCenterY = element ? (element.y + (element.base ?? element.y)) / 2 : (tooltip.caretY || 0)
  const segmentX = element?.x ?? (tooltip.caretX || 0)

  // Clear existing content
  el.innerHTML = ''

  // Create container div
  const containerDiv = document.createElement('div')
  containerDiv.style.background = bg
  containerDiv.style.backdropFilter = 'blur(12px)'
  ;(containerDiv.style as any).webkitBackdropFilter = 'blur(12px)'
  containerDiv.style.borderRadius = '8px'
  containerDiv.style.padding = '8px 12px'
  containerDiv.style.boxShadow = isDark ? '0 10px 30px rgba(0,0,0,0.45)' : '0 10px 30px rgba(0,0,0,0.12)'
  containerDiv.style.color = bodyColor
  containerDiv.style.fontFamily = "'Montserrat', system-ui, sans-serif"

  // Add date label
  const dateDiv = document.createElement('div')
  dateDiv.style.fontSize = '11px'
  dateDiv.style.color = dateColor
  dateDiv.style.marginBottom = '4px'
  dateDiv.textContent = dateLabel
  containerDiv.appendChild(dateDiv)

  // Add value container
  const valueDiv = document.createElement('div')
  valueDiv.style.display = 'flex'
  valueDiv.style.alignItems = 'center'
  valueDiv.style.gap = '8px'

  // Add color box
  const colorSpan = document.createElement('span')
  colorSpan.style.display = 'inline-block'
  colorSpan.style.width = '12px'
  colorSpan.style.height = '12px'
  colorSpan.style.background = color
  colorSpan.style.borderRadius = '2px'
  colorSpan.style.flexShrink = '0'
  valueDiv.appendChild(colorSpan)

  // Add value text
  const textSpan = document.createElement('span')
  textSpan.style.fontWeight = '500'
  textSpan.textContent = `${label}: ${value}`
  valueDiv.appendChild(textSpan)

  containerDiv.appendChild(valueDiv)
  el.appendChild(containerDiv)
  el.style.opacity = '1'

  const chartArea = chart.chartArea
  const chartCenterX = (chartArea.left + chartArea.right) / 2
  const showOnRight = segmentX < chartCenterX

  const updatePosition = (e: MouseEvent) => {
    cfLastMouseY = e.clientY
    el.style.top = `${e.clientY}px`
    el.style.transform = showOnRight ? 'translateY(-50%)' : 'translate(-100%, -50%)'
    const offsetX = showOnRight ? 16 : -16
    const rect = canvas.getBoundingClientRect()
    el.style.left = `${rect.left + segmentX + offsetX}px`
  }

  // Use last known mouse Y position if available, otherwise fall back to segment center
  const rect = canvas.getBoundingClientRect()
  const initialY = cfLastMouseY ?? (rect.top + segmentCenterY)
  el.style.top = `${initialY}px`
  el.style.transform = showOnRight ? 'translateY(-50%)' : 'translate(-100%, -50%)'
  const offsetX = showOnRight ? 16 : -16
  el.style.left = `${rect.left + segmentX + offsetX}px`

  if (!cfTooltipMouseMoveHandler) {
    cfTooltipMouseMoveHandler = updatePosition
    canvas.addEventListener('mousemove', cfTooltipMouseMoveHandler)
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

onBeforeUnmount(() => {
  window.removeEventListener('resize', updateWindowWidth)
  if (mobileTooltipCleanup) {
    mobileTooltipCleanup()
    mobileTooltipCleanup = null
  }
  if (cfTooltipCanvas && cfTooltipMouseMoveHandler) {
    cfTooltipCanvas.removeEventListener('mousemove', cfTooltipMouseMoveHandler)
  }
  if (cfTooltipEl?.parentNode) {
    cfTooltipEl.parentNode.removeChild(cfTooltipEl)
  }
  cfTooltipEl = null
  cfTooltipMouseMoveHandler = null
  cfTooltipCanvas = null
  cfLastMouseY = null
})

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
      // Skip the bottom line (index 0) to remove x-axis appearance
      if (index === 0 && tick.value !== 0) return

      const y = yScale.getPixelForValue(tick.value)

      if (tick.value === 0) {
        // Zero line: solid, thicker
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

const props = defineProps<{
  labels: string[]
  dates?: Date[]
  isDaily?: boolean
  inflows: number[]
  outflows: number[]
  formatCurrency: (n: number) => string
}>()

// Mobile detection for abbreviated currency formatting
const windowWidth = ref(window.innerWidth)
const updateWindowWidth = () => {
  windowWidth.value = window.innerWidth
}
onMounted(() => {
  window.addEventListener('resize', updateWindowWidth)
})
const isMobile = computed(() => windowWidth.value <= 765)

// Abbreviated currency formatter for mobile (k, M, B)
const formatCurrencyAbbreviated = (value: number): string => {
  const abs = Math.abs(value)
  if (abs >= 1_000_000_000) {
    return `${(value / 1_000_000_000).toFixed(1)}B`
  } else if (abs >= 1_000_000) {
    return `${(value / 1_000_000).toFixed(1)}M`
  } else if (abs >= 1_000) {
    return `${(value / 1_000).toFixed(1)}k`
  }
  return value.toFixed(0)
}

const inflowColor = '#45AAF2'
const outflowColor = '#FC5C65'
const barRadius = 6

const chartData = computed<any>(() => ({
  labels: props.labels,
  datasets: [
    {
      type: 'bar' as const,
      label: 'Inflows',
      backgroundColor: inflowColor,
      data: props.inflows,
      stack: 'cf',
      borderSkipped: false,
      borderRadius: { topLeft: barRadius, topRight: barRadius, bottomLeft: 0, bottomRight: 0 }
    },
    {
      type: 'bar' as const,
      label: 'Outflows',
      backgroundColor: outflowColor,
      data: props.outflows,
      stack: 'cf',
      borderSkipped: false,
      borderRadius: { topLeft: 0, topRight: 0, bottomLeft: barRadius, bottomRight: barRadius }
    }
  ]
}))

const chartOptions = computed<any>(() => {
  const values = [...(props.inflows || []), ...(props.outflows || [])]
  const hasValues = values.length > 0
  const minVal = hasValues ? Math.min(0, ...values) : 0
  const maxVal = hasValues ? Math.max(0, ...values) : 0
  const pad = (maxVal - minVal) * 0.05
  const same = hasValues && Math.abs(maxVal - minVal) < 1e-12
  return ({
    responsive: true,
    maintainAspectRatio: false,
    animation: false,
    plugins: { 
      legend: { display: false }, 
      customGridLines: false, 
      barChartGridLines: {}, 
      tooltip: { 
        enabled: false,
        external: renderCashflowTooltip
      } 
    },
    scales: {
      x: { 
        stacked: true, 
        grid: { display: false },
        border: { display: false },
        ticks: { display: false }
      },
      y: {
        stacked: true,
        border: { display: false },
        grid: { display: false }, // Custom plugin draws grid lines
        ...(hasValues
          ? (same
            ? { suggestedMin: minVal - 1, suggestedMax: maxVal + 1 }
            : { min: minVal - pad, max: maxVal + pad })
          : {}),
        ticks: { 
          callback: (v: any, index: number, _ticks: any[]) => {
            // Skip the bottom-most label (first tick) to reduce clutter
            if (index === 0) return ''
            const num = Number(v)
            return isMobile.value ? formatCurrencyAbbreviated(num) : props.formatCurrency(num)
          }
        }
      }
    }
  })
})
</script>

<style scoped>
</style>


