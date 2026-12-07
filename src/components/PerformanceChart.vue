<template>
  <div>
    <!-- Legend + current values -->
    <div class="flex flex-wrap items-center gap-6 mb-3">
      <div class="flex items-center gap-2">
        <span class="inline-block w-3 h-3 rounded-sm legend-cumulative"></span>
        <span class="text-sm text-gray-600 dark:text-gray-400">Cumulative P/L</span>
      </div>
      <div class="flex items-center gap-2">
        <span class="inline-block w-3 h-3 rounded-sm legend-monthly"></span>
        <span class="text-sm text-gray-600 dark:text-gray-400">Monthly P/L</span>
      </div>

      <!-- Timeframe controls -->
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

    <div :class="heightClass">
      <Bar :data="chartData" :options="chartOptions" :plugins="[barChartGridPlugin, barValueLabelPlugin]" />
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, ref, onMounted } from 'vue'
import { setupMobileTooltipDismiss } from '@/utils/mobileTooltip'
import { Bar } from 'vue-chartjs'
import {
  Chart as ChartJS,
  CategoryScale,
  LinearScale,
  BarElement,
  PointElement,
  LineElement,
  Legend,
  Tooltip
} from 'chart.js'
import type { PortfolioRange } from '@/composables/usePortfolioMetrics'

ChartJS.register(CategoryScale, LinearScale, BarElement, PointElement, LineElement, Legend, Tooltip)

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

    ticks.forEach((tick: any) => {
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

const props = withDefaults(defineProps<{
  labels: string[]
  monthlyBars: number[]
  cumulativeLine: number[]
  range: PortfolioRange
  formatCurrency: (n: number) => string
  heightClass?: string
}>(), {
  heightClass: 'h-[70vh] min-h-[440px]'
})

defineEmits<{ (e: 'update:range', v: PortfolioRange): void }>()

const ranges: PortfolioRange[] = ['3m', '1y', 'max']

// Mobile detection for abbreviated currency formatting
const windowWidth = ref(window.innerWidth)
const updateWindowWidth = () => {
  windowWidth.value = window.innerWidth
}
onMounted(() => {
  window.addEventListener('resize', updateWindowWidth)
})
const isMobile = computed(() => windowWidth.value <= 766)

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

const barColors = computed(() => props.monthlyBars.map(v => v >= 0 ? '#2BCBBA' : '#FC5C65'))
const barRadius = 8
const barBorderRadius = (v: number) => (v >= 0
  ? { topLeft: barRadius, topRight: barRadius, bottomLeft: 0, bottomRight: 0 }
  : { topLeft: 0, topRight: 0, bottomLeft: barRadius, bottomRight: barRadius }
)

// Draw small value labels above/below each bar
const barValueLabelPlugin = {
  id: 'barValueLabels',
  afterDatasetsDraw: (chart: any) => {
    const { ctx, chartArea } = chart
    if (!ctx || !chartArea) return
    const formatter = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 })

    chart.data.datasets.forEach((dataset: any, dsIndex: number) => {
      if (!dataset || dataset.type !== 'bar') return
      const meta = chart.getDatasetMeta(dsIndex)
      if (!meta || !meta.data) return

      meta.data.forEach((bar: any, idx: number) => {
        const raw = dataset.data?.[idx]
        if (raw === null || raw === undefined) return
        const value = Number(raw)
        if (!isFinite(value) || value === 0) return

        const isPositive = value >= 0
        const label = `${isPositive ? '+' : ''}${formatter.format(value)}`

        const colorSource = Array.isArray(dataset.backgroundColor)
          ? dataset.backgroundColor[idx] ?? dataset.backgroundColor[0]
          : dataset.backgroundColor
        const color = colorSource || '#45AAF2'

        const x = bar?.x ?? 0
        const barTop = Math.min(bar?.y ?? 0, bar?.base ?? 0)
        const barBottom = Math.max(bar?.y ?? 0, bar?.base ?? 0)
        const padding = 15
        let y = isPositive ? barTop - padding : barBottom + padding

        // Keep labels inside chart area vertically
        y = Math.min(Math.max(y, chartArea.top + 4), chartArea.bottom - 4)

        ctx.save()
        ctx.fillStyle = color
        ctx.font = '600 10px Montserrat, sans-serif'
        ctx.textAlign = 'center'
        ctx.textBaseline = 'middle'
        ctx.fillText(label, x, y)
        ctx.restore()
      })
    })
  }
}

// Custom tooltip (matches overview spending trends styling)
let perfTooltipEl: HTMLDivElement | null = null
let perfTooltipMouseMoveHandler: ((e: MouseEvent) => void) | null = null
let perfTooltipCanvas: HTMLCanvasElement | null = null
let mobileTooltipCleanup: (() => void) | null = null

const renderPerformanceTooltip = (context: any) => {
  const { chart, tooltip } = context

  if (!perfTooltipEl) {
    perfTooltipEl = document.createElement('div')
    perfTooltipEl.style.position = 'fixed'
    perfTooltipEl.style.pointerEvents = 'none'
    perfTooltipEl.style.zIndex = '9999'
    perfTooltipEl.style.transition = 'opacity 0.1s ease'
    document.body.appendChild(perfTooltipEl)
  }

  const el = perfTooltipEl
  const canvas = chart.canvas as HTMLCanvasElement
  perfTooltipCanvas = canvas

  if (tooltip.opacity === 0) {
    el.style.opacity = '0'
    if (perfTooltipMouseMoveHandler) {
      canvas.removeEventListener('mousemove', perfTooltipMouseMoveHandler)
      perfTooltipMouseMoveHandler = null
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

  const label = dataPoint.dataset?.label || ''
  const value = props.formatCurrency(dataPoint.parsed?.y ?? 0)

  const dataset = dataPoint.dataset || {}
  const bgColor = Array.isArray(dataset.backgroundColor)
    ? dataset.backgroundColor[dataPoint.dataIndex] ?? dataset.backgroundColor[0]
    : dataset.backgroundColor
  const color = dataset.pointBackgroundColor || dataset.borderColor || bgColor || '#45AAF2'

  const element = dataPoint.element
  const segmentCenterY = element ? (element.y + (element.base ?? element.y)) / 2 : (tooltip.caretY || 0)
  const segmentX = element?.x ?? (tooltip.caretX || 0)

  // Clear existing content
  el.innerHTML = ''

  // Create container div
  const containerDiv = document.createElement('div')
  containerDiv.style.display = 'flex'
  containerDiv.style.alignItems = 'center'
  containerDiv.style.gap = '8px'
  containerDiv.style.background = bg
  containerDiv.style.color = bodyColor
  containerDiv.style.borderRadius = '8px'
  containerDiv.style.boxShadow = isDark ? '0 10px 30px rgba(0,0,0,0.45)' : '0 10px 30px rgba(0,0,0,0.12)'
  containerDiv.style.padding = '10px 12px'
  containerDiv.style.minWidth = '120px'
  containerDiv.style.fontFamily = 'Montserrat, sans-serif'
  containerDiv.style.fontSize = '13px'
  containerDiv.style.lineHeight = '1.45'
  containerDiv.style.fontWeight = '600'

  // Add color box
  const colorSpan = document.createElement('span')
  colorSpan.style.display = 'inline-block'
  colorSpan.style.width = '12px'
  colorSpan.style.height = '12px'
  colorSpan.style.background = color
  colorSpan.style.borderRadius = '2px'
  colorSpan.style.flexShrink = '0'
  containerDiv.appendChild(colorSpan)

  // Add text
  const textSpan = document.createElement('span')
  textSpan.textContent = `${label}: ${value}`
  containerDiv.appendChild(textSpan)

  el.appendChild(containerDiv)

  const rect = canvas.getBoundingClientRect()
  const chartArea = chart.chartArea
  const chartCenterX = (chartArea.left + chartArea.right) / 2
  const showOnRight = segmentX < chartCenterX
  const mouseY = chart._lastEvent?.y ?? segmentCenterY

  if (showOnRight) {
    const x = rect.left + segmentX + 16
    el.style.left = `${x}px`
    el.style.transform = 'translateY(-50%)'
  } else {
    const x = rect.left + segmentX - 16
    el.style.left = `${x}px`
    el.style.transform = 'translateX(-100%) translateY(-50%)'
  }

  el.style.top = `${rect.top + mouseY - 24}px`
  el.style.opacity = '1'

  if (!perfTooltipMouseMoveHandler) {
    perfTooltipMouseMoveHandler = (e: MouseEvent) => {
      if (perfTooltipEl && perfTooltipEl.style.opacity !== '0') {
        perfTooltipEl.style.top = `${e.clientY - 24}px`
      }
    }
    canvas.addEventListener('mousemove', perfTooltipMouseMoveHandler)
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


const chartData = computed<any>(() => ({
  labels: props.labels,
  datasets: [
    {
      type: 'bar' as const,
      label: 'Monthly P/L',
      backgroundColor: barColors.value,
      data: props.monthlyBars,
      borderSkipped: false,
      borderRadius: (ctx: any) => barBorderRadius(ctx.parsed?.y ?? 0),
      order: 2
    },
    {
      type: 'line' as const,
      label: 'Cumulative P/L',
      borderColor: '#45AAF2',
      backgroundColor: 'rgba(69,170,242,0.2)',
      data: props.cumulativeLine,
      yAxisID: 'y',
      tension: 0.3,
      cubicInterpolationMode: 'monotone',
      pointRadius: 4,
      pointHoverRadius: 5,
      pointBackgroundColor: '#45AAF2',
      pointBorderColor: '#45AAF2',
      order: 1
    }
  ]
}))

const chartOptions = computed<any>(() => {
  const values = [...(props.monthlyBars || []), ...(props.cumulativeLine || [])]
  const hasValues = values.length > 0
  const minVal = hasValues ? Math.min(0, ...values) : 0
  const maxVal = hasValues ? Math.max(0, ...values) : 0
  const pad = (maxVal - minVal) * 0.05
  const same = hasValues && Math.abs(maxVal - minVal) < 1e-12
  return ({
  responsive: true,
  maintainAspectRatio: false,
  animation: false, // Disable animations on data updates
  plugins: {
    legend: { display: false },
    customGridLines: false, // Disable extended baseline from realtime chart plugin
    barChartGridLines: {}, // Enable local grid plugin with baseline at chartArea.left
    tooltip: {
      enabled: false,
      external: renderPerformanceTooltip
    }
  },
  scales: {
    x: { stacked: false, border: { display: false }, grid: { display: false } },
    y: {
      stacked: false,
      border: { display: false },
      grid: { display: false }, // Custom plugin draws grid lines
        ...(hasValues
          ? (same
            ? { suggestedMin: minVal - 1, suggestedMax: maxVal + 1 }
            : { min: minVal - pad, max: maxVal + pad })
          : {}),
      ticks: {
        callback: (v: any, index: number, ticks: any[]) => {
          // Hide the bottom-most tick label (min boundary) to reduce y-axis clutter
          if (index === 0 && ticks.length > 2) return null
          const num = Number(v)
          return isMobile.value ? formatCurrencyAbbreviated(num) : props.formatCurrency(num)
        }
      }
    }
  }
  })
})

onBeforeUnmount(() => {
  window.removeEventListener('resize', updateWindowWidth)
  if (mobileTooltipCleanup) {
    mobileTooltipCleanup()
    mobileTooltipCleanup = null
  }
  if (perfTooltipCanvas && perfTooltipMouseMoveHandler) {
    perfTooltipCanvas.removeEventListener('mousemove', perfTooltipMouseMoveHandler)
  }
  if (perfTooltipEl?.parentNode) {
    perfTooltipEl.parentNode.removeChild(perfTooltipEl)
  }
  perfTooltipEl = null
  perfTooltipMouseMoveHandler = null
  perfTooltipCanvas = null
})
</script>

<style scoped>
.legend-cumulative {
  background-color: #45AAF2;
}
.legend-monthly {
  background: linear-gradient(90deg, #2BCBBA 0%, #2BCBBA 50%, #FC5C65 50%, #FC5C65 100%);
}
</style>


