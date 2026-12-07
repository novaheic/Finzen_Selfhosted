<template>
  <div>
    <!-- Legend + current values -->
    <div class="flex flex-wrap items-center gap-6 max-[765px]:gap-3 mb-3">
      <div class="flex items-center gap-2">
        <span class="inline-block w-3 h-3 max-[765px]:w-2.5 max-[765px]:h-2.5 rounded-sm legend-debts"></span>
        <span class="text-sm max-[765px]:text-xs text-gray-600 dark:text-gray-400">Debts</span>
        <span class="ml-2 max-[765px]:ml-1 max-[765px]:text-xs font-semibold text-gray-800 dark:text-gray-200">{{ formatCurrency(liveDebts) }}</span>
      </div>
      <div class="flex items-center gap-2">
        <span class="inline-block w-3 h-3 max-[765px]:w-2.5 max-[765px]:h-2.5 rounded-sm legend-assets"></span>
        <span class="text-sm max-[765px]:text-xs text-gray-600 dark:text-gray-400">Assets</span>
        <span class="ml-2 max-[765px]:ml-1 max-[765px]:text-xs font-semibold text-gray-800 dark:text-gray-200">{{ formatCurrency(liveAssets) }}</span>
      </div>
      <div class="flex items-center gap-2">
        <span class="inline-block w-3 h-3 max-[765px]:w-2.5 max-[765px]:h-2.5 rounded-sm legend-networth"></span>
        <span class="text-sm max-[765px]:text-xs text-gray-600 dark:text-gray-400">Net Worth</span>
        <span class="ml-2 max-[765px]:ml-1 max-[765px]:text-xs font-semibold text-gray-800 dark:text-gray-200">{{ formatCurrency(liveNetWorth) }}</span>
      </div>

      <!-- Timeframe controls -->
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

    <div :class="heightClass">
      <Bar :data="barData as any" :options="barOptions as any" :plugins="[barChartGridPlugin]" />
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, watch, onBeforeUnmount, ref, onMounted } from 'vue'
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
import type { NetWorthPoint, NetWorthRange } from '@/composables/useNetWorth'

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

const props = withDefaults(defineProps<{
  points: NetWorthPoint[]
  range: NetWorthRange
  formatCurrency: (n: number) => string
  liveAssets: number
  liveDebts: number
  liveNetWorth: number
  heightClass?: string
}>(), {
  heightClass: 'h-[79vh] min-h-[550px]'
})

defineEmits<{ (e: 'update:range', v: NetWorthRange): void }>()

const ranges: NetWorthRange[] = ['3m', '1y', 'max']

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

const labels = computed(() => props.points.map(p => p.label))
const debtsData = computed(() => props.points.map(p => p.debts))
const assetsData = computed(() => props.points.map(p => p.assets))
const netWorthData = computed(() => props.points.map(p => p.netWorth))

// Shared tooltip element for this chart
let netWorthTooltipEl: HTMLDivElement | null = null
let netWorthTooltipMouseMoveHandler: ((e: MouseEvent) => void) | null = null
let netWorthTooltipCanvas: HTMLCanvasElement | null = null
let mobileTooltipCleanup: (() => void) | null = null

const renderNetWorthTooltip = (context: any) => {
  const { chart, tooltip } = context

  if (!netWorthTooltipEl) {
    netWorthTooltipEl = document.createElement('div')
    netWorthTooltipEl.style.position = 'fixed'
    netWorthTooltipEl.style.pointerEvents = 'none'
    netWorthTooltipEl.style.zIndex = '9999'
    netWorthTooltipEl.style.transition = 'opacity 0.1s ease'
    document.body.appendChild(netWorthTooltipEl)
  }

  const el = netWorthTooltipEl
  const canvas = chart.canvas as HTMLCanvasElement
  netWorthTooltipCanvas = canvas

  if (tooltip.opacity === 0) {
    el.style.opacity = '0'
    if (netWorthTooltipMouseMoveHandler) {
      canvas.removeEventListener('mousemove', netWorthTooltipMouseMoveHandler)
      netWorthTooltipMouseMoveHandler = null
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

  if (!netWorthTooltipMouseMoveHandler) {
    netWorthTooltipMouseMoveHandler = (e: MouseEvent) => {
      if (netWorthTooltipEl && netWorthTooltipEl.style.opacity !== '0') {
        netWorthTooltipEl.style.top = `${e.clientY - 24}px`
      }
    }
    canvas.addEventListener('mousemove', netWorthTooltipMouseMoveHandler)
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

const barData = computed(() => ({
  labels: labels.value,
  datasets: [
    {
      type: 'bar' as const,
      label: 'Debts',
      backgroundColor: '#FC5C65',
      data: debtsData.value,
      categoryPercentage: 0.8,
      barPercentage: 1,
      borderRadius: { topLeft: 8, topRight: 8, bottomLeft: 0, bottomRight: 0 },
      borderSkipped: false,
      order: 2
    },
    {
      type: 'bar' as const,
      label: 'Assets',
      backgroundColor: '#45AAF2',
      data: assetsData.value,
      categoryPercentage: 0.8,
      barPercentage: 1,
      borderRadius: { topLeft: 8, topRight: 8, bottomLeft: 0, bottomRight: 0 },
      borderSkipped: false,
      order: 3
    },
    {
      type: 'line' as const,
      label: 'Net Worth',
      borderColor: '#2BCBBA',
      backgroundColor: 'rgba(43,203,186,0.2)',
      pointBackgroundColor: '#2BCBBA',
      pointBorderColor: '#2BCBBA',
      data: netWorthData.value,
      yAxisID: 'y',
      tension: 0.3,
      pointRadius: 4,
      pointHoverRadius: 5,
      order: 1
    }
  ]
}))

const barOptions = computed(() => ({
  responsive: true,
  maintainAspectRatio: false,
  animation: false,
  plugins: {
    legend: { display: false },
    customGridLines: false, // Disable global plugin that extends baseline
    barChartGridLines: {}, // Enable local grid plugin
    tooltip: {
      enabled: false,
      external: renderNetWorthTooltip
    }
  },
  scales: {
    x: { stacked: false, grid: { display: false } },
    y: {
      stacked: false,
      border: { display: false },
      grid: { display: false },
      ticks: { 
        callback: (v: any) => {
          const num = Number(v)
          return isMobile.value ? formatCurrencyAbbreviated(num) : props.formatCurrency(num)
        }
      }
    }
  }
}))

onBeforeUnmount(() => {
  window.removeEventListener('resize', updateWindowWidth)
  if (mobileTooltipCleanup) {
    mobileTooltipCleanup()
    mobileTooltipCleanup = null
  }
  if (netWorthTooltipCanvas && netWorthTooltipMouseMoveHandler) {
    netWorthTooltipCanvas.removeEventListener('mousemove', netWorthTooltipMouseMoveHandler)
  }
  if (netWorthTooltipEl?.parentNode) {
    netWorthTooltipEl.parentNode.removeChild(netWorthTooltipEl)
  }
  netWorthTooltipEl = null
  netWorthTooltipMouseMoveHandler = null
  netWorthTooltipCanvas = null
})

watch(() => props.range, () => {}, { immediate: true })
</script>

<style scoped>
.legend-debts {
  background-color: #FC5C65;
}
.legend-assets {
  background-color: #45AAF2;
}
.legend-networth {
  background-color: #2BCBBA;
}
</style>


