<template>
  <div>
    <!-- Controls: optional grouping on left, range on right -->
    <div :class="['flex items-center gap-2', showGrouping ? 'mb-3' : 'mb-4']">
      <div v-if="showGrouping" class="pill-selector-group">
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

      <div v-if="showRangeControls" class="ml-auto">
        <Select3D
          :model-value="range"
          :options="rangeOptions"
          @update:model-value="(v) => $emit('update:range', v as SpendingRange)"
        />
      </div>
    </div>

    <div :class="heightClass">
      <Doughnut ref="doughnutRef" :data="chartData" :options="chartOptions" />
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, ref, onMounted, onBeforeUnmount, watch } from 'vue'
import { Doughnut } from 'vue-chartjs'
import Select3D from '@/components/Select3D.vue'
import {
  Chart as ChartJS,
  ArcElement,
  Tooltip,
  Legend,
  Chart
} from 'chart.js'
import type { SpendingRange, SpendingGrouping } from '@/composables/useSpending'

ChartJS.register(ArcElement, Tooltip, Legend)

const props = defineProps<{
  labels: string[]
  values: number[]
  colors: string[]
  range: SpendingRange
  formatCurrency: (n: number) => string
  showGrouping?: boolean
  grouping?: SpendingGrouping
  hoverLabel?: string | null
  showRange?: boolean
  disabledLabels?: string[]
  topPadding?: number
  bottomPadding?: number
  heightClass?: string
  rangeOptions?: { label: string; value: string }[]
}>()

const emit = defineEmits<{
  (e: 'update:range', v: SpendingRange): void
  (e: 'update:grouping', v: SpendingGrouping): void
}>()

const showRangeControls = computed(() => props.showRange !== false)

const defaultRangeOptions = [
  { label: 'This Month', value: 'this_month' },
  { label: 'Last Month', value: 'last_month' },
  { label: 'Latest 3 M', value: 'latest_3m' },
  { label: 'This Year', value: 'this_year' },
  { label: 'Last Year', value: 'last_year' },
  { label: 'All Dates', value: 'all' }
]

const rangeOptions = computed(() => props.rangeOptions ?? defaultRangeOptions)

const heightClass = computed(() => props.heightClass || 'h-[79vh] min-h-[550px]')

const chartData = computed(() => {
  const disabled = new Set((props.disabledLabels || []).map(l => String(l)))
  const data = props.labels.map((label, i) => (disabled.has(String(label)) ? 0 : Number(props.values[i] || 0)))
  const isDark = document.documentElement.classList.contains('dark')
  return {
    labels: props.labels,
    datasets: [
      {
        data,
        backgroundColor: props.colors,
        // Remove slice outlines for a cleaner, gapless donut
        borderWidth: 0,
        borderColor: isDark ? '#27272a00' : '#ffffff00'
      }
    ]
  }
})

// Outside labels plugin (draws two columns of labels left/right of the donut)
const outsideLabelsPlugin = {
  id: 'outsideLabels',
  afterDatasetsDraw(chart: Chart, _args: any, opts: any) {
    const { ctx, chartArea } = chart as any
    const ds: any = chart.data.datasets[0]
    const labels: string[] = chart.data.labels as string[]
    if (!ds || !labels || labels.length === 0) return
    const colors: string[] = (ds.backgroundColor as string[]) || []
    const dataVals: number[] = (ds.data as number[]) || []
    const meta: any = chart.getDatasetMeta(0)
    const arcs = meta.data || []
    if (!arcs || arcs.length === 0) return

    // Get donut center and radius for positioning labels closer
    const firstArc = arcs[0]
    const cx = firstArc.x
    const cy = firstArc.y
    const outerRadius = firstArc.outerRadius

    // Get highlighted index for fading non-highlighted labels
    const highlightedIdx = (chart as any)._finzenHighlightedIndex

    // Build items with anchor points on arc outer edge
    const items = arcs.map((arc: any, i: number) => {
      const start = arc.startAngle
      const end = arc.endAngle
      const mid = (start + end) / 2
      const r = arc.outerRadius
      const ax = cx + Math.cos(mid) * r
      const ay = cy + Math.sin(mid) * r
      const sideRight = Math.cos(mid) >= 0
      return {
        index: i, // Track original index for highlight comparison
        label: labels[i],
        amount: Number(dataVals[i] || 0),
        color: colors[i] || '#3b82f6',
        mid,
        ax,
        ay,
        y: ay,
        side: sideRight ? 'right' : 'left'
      }
    }).filter((it: any) => it.amount > 0)

    const left = items.filter((it: any) => it.side === 'left').sort((a: any, b: any) => a.y - b.y)
    const right = items.filter((it: any) => it.side === 'right').sort((a: any, b: any) => a.y - b.y)
    
    // Padding and spacing constants
    const pad = 20
    const lineH = 15
    const minLabelSpacing = lineH * 2.5 // Spacing between labels
    const labelOffset = 200 // Distance from donut edge to labels

    const isDark = document.documentElement.classList.contains('dark')
    const bgColor = isDark ? '#1B1B1B' : '#ECECEC'

    // Light collision avoidance - only push labels apart if they overlap
    // Don't clamp to chart boundaries - allow labels near edges
    const distributeLabels = (arr: any[]) => {
      if (arr.length === 0) return

      // Only push labels apart to prevent overlap, don't force into bounds
      for (let pass = 0; pass < 3; pass++) {
        for (let i = 1; i < arr.length; i++) {
          const prev = arr[i - 1]
          const curr = arr[i]
          const minY = prev.y + minLabelSpacing
          if (curr.y < minY) {
            // Split the difference - push both labels apart equally
            const overlap = minY - curr.y
            prev.y -= overlap / 2
            curr.y += overlap / 2
          }
        }
      }
    }

    // Calculate label X positions relative to donut
    const leftLabelX = cx - outerRadius - labelOffset
    const rightLabelX = cx + outerRadius + labelOffset
    
    // Clamp X to chart area bounds only
    const finalLeftX = Math.max(chartArea.left + pad, leftLabelX)
    const finalRightX = Math.min(chartArea.right - pad, rightLabelX)

    // Distribute labels
    distributeLabels(left)
    distributeLabels(right)

    // Clamp labels to chart bounds to prevent vertical clipping
    const bgPadY = 2
    const minY = chartArea.top + lineH / 2 + bgPadY
    const maxY = chartArea.bottom - lineH / 2 - bgPadY

    for (const it of left) {
      it.y = Math.max(minY, Math.min(maxY, it.y))
    }
    for (const it of right) {
      it.y = Math.max(minY, Math.min(maxY, it.y))
    }

    // Calculate line endpoints for each item
    // Turn point is always outside the donut at a fixed distance from center
    const turnDistance = outerRadius + 25 // 25px outside the donut edge
    
    const calcLineEndpoints = (arr: any[], labelX: number, isRight: boolean) => {
      for (const it of arr) {
        // Turn point X: always outside the donut, then horizontal to label
        // Simple \___ shape: diagonal out from arc, then flat horizontal
        const turnX = isRight 
          ? cx + turnDistance  // Right side: fixed distance right of center
          : cx - turnDistance  // Left side: fixed distance left of center
        it.turnX = turnX
        it.hx = labelX
        it.labelX = labelX
      }
    }

    calcLineEndpoints(left, finalLeftX, false)
    calcLineEndpoints(right, finalRightX, true)

    // DRAW ORDER: Lines first, then labels with backgrounds
    
    // Step 1: Draw all leader lines
    const drawLines = (arr: any[]) => {
      for (const it of arr) {
        // Line path: arc → turn point (at label Y) → horizontal under label
        // Straight diagonal from arc, then horizontal to label
        ctx.strokeStyle = it.color
        ctx.lineWidth = 1
        ctx.beginPath()
        ctx.moveTo(it.ax, it.ay)           // Start at arc edge
        ctx.lineTo(it.turnX, it.y)         // Diagonal to turn point at label's Y level
        ctx.lineTo(it.hx, it.y)            // Horizontal to under label
        ctx.stroke()

        // Small marker dot at end of leader line (will be hidden under label background)
        ctx.fillStyle = it.color
        ctx.beginPath()
        ctx.arc(it.hx, it.y, 2.5, 0, Math.PI * 2)
        ctx.fill()
      }
    }

    // Step 2: Collision detection - check if any label would overlap with the donut
    const checkCollision = (arr: any[], alignRight: boolean) => {
      ctx.textBaseline = 'middle'
      ctx.textAlign = alignRight ? 'right' : 'left'

      for (const it of arr) {
        // Measure text for background
        ctx.font = 'bold 12px system-ui, -apple-system, Segoe UI, Roboto, sans-serif'
        const labelWidth = ctx.measureText(String(it.label)).width
        ctx.font = '11px system-ui, -apple-system, Segoe UI, Roboto, sans-serif'
        const amountText = opts?.formatCurrency ? opts.formatCurrency(it.amount) : String(it.amount)
        const amountWidth = ctx.measureText(amountText).width
        const maxTextWidth = Math.max(labelWidth, amountWidth)

        const bgPadX = 4
        // Calculate the label's left edge (for right-aligned) or right edge (for left-aligned)
        const labelEdgeX = alignRight ? it.labelX - maxTextWidth - bgPadX : it.labelX + maxTextWidth + bgPadX

        // Check if label would extend into the donut
        // For right side: label extends left, check if it goes past donut's right edge
        // For left side: label extends right, check if it goes past donut's left edge
        if (alignRight) {
          // Right side: label background's left edge must not go past donut's right edge
          if (labelEdgeX < cx + outerRadius) {
            return true // Collision detected
          }
        } else {
          // Left side: label background's right edge must not go past donut's left edge
          if (labelEdgeX > cx - outerRadius) {
            return true // Collision detected
          }
        }
      }
      return false // No collision
    }

    // Check for collisions on both sides
    const hasCollision = checkCollision(left, false) || checkCollision(right, true)

    // Only draw labels and lines if no collision detected
    if (!hasCollision) {
      drawLines(left)
      drawLines(right)

      // Step 3: Draw labels with background knockout (drawn after lines so they appear on top)
      const drawLabels = (arr: any[], alignRight: boolean) => {
        ctx.textBaseline = 'middle'
        ctx.textAlign = alignRight ? 'right' : 'left'

        for (const it of arr) {
          // Check if this label should be faded (when another segment is highlighted)
          const isFaded = highlightedIdx !== null && highlightedIdx !== undefined && it.index !== highlightedIdx

          // Measure text for background
          ctx.font = 'bold 12px system-ui, -apple-system, Segoe UI, Roboto, sans-serif'
          const labelWidth = ctx.measureText(String(it.label)).width
          ctx.font = '11px system-ui, -apple-system, Segoe UI, Roboto, sans-serif'
          const amountText = opts?.formatCurrency ? opts.formatCurrency(it.amount) : String(it.amount)
          const amountWidth = ctx.measureText(amountText).width
          const maxTextWidth = Math.max(labelWidth, amountWidth)

          // Draw background rectangle to knock out any overlapping lines
          const bgPadX = 4
          const bgPadY = 2
          const bgX = alignRight ? it.labelX - maxTextWidth - bgPadX : it.labelX - bgPadX
          const bgY = it.y - lineH / 2 - bgPadY
          const bgW = maxTextWidth + bgPadX * 2
          const bgH = lineH * 2 + bgPadY * 2

          ctx.fillStyle = bgColor
          ctx.fillRect(bgX, bgY, bgW, bgH)

          // Draw label text (faded if not highlighted)
          if (isFaded) {
            ctx.fillStyle = isDark ? '#6b7280' : '#9ca3af'
          } else {
            ctx.fillStyle = isDark ? '#e5e7eb' : '#111827'
          }
          ctx.font = 'bold 12px system-ui, -apple-system, Segoe UI, Roboto, sans-serif'
          ctx.fillText(String(it.label), it.labelX, it.y)

          // Draw amount text (faded if not highlighted)
          if (isFaded) {
            ctx.fillStyle = isDark ? '#4b5563' : '#d1d5db'
          } else {
            ctx.fillStyle = isDark ? '#9ca3af' : '#6b7280'
          }
          ctx.font = '11px system-ui, -apple-system, Segoe UI, Roboto, sans-serif'
          ctx.fillText(amountText, it.labelX, it.y + lineH)
        }
      }

      drawLabels(left, false)
      drawLabels(right, true)
    }
  }
} as any

ChartJS.register(outsideLabelsPlugin)

const enableToggleAnimation = ref(false)

const chartOptions = computed(() => ({
  responsive: true,
  maintainAspectRatio: false,
  animation: enableToggleAnimation.value ? toggleAnimation : false,
  rotation: -90, // Start at top (12 o'clock) for better label distribution
  layout: { padding: { top: props.topPadding ?? 48, bottom: props.bottomPadding ?? 48 } },
  plugins: {
    legend: { display: false },
    tooltip: { enabled: false },
    outsideLabels: { formatCurrency: props.formatCurrency }
  },
  // Hook into native Chart.js hover to detect active elements
  onHover: (event: any, active: any[], chart: any) => handleHover(event, active, chart)
}))

let chartInstance: any = null
const doughnutRef = ref<any>(null)
const toggleAnimation = { duration: 320, easing: 'easeOutCubic' as const }

// Plugin to draw percentage in center of donut when a segment is highlighted
// Uses chart._finzenHighlightedIndex so each chart instance tracks its own state
const centerPercentagePlugin = {
  id: 'centerPercentage',
  afterDatasetsDraw(chart: Chart) {
    const idx = (chart as any)._finzenHighlightedIndex
    if (idx === null || idx === undefined) return

    const { ctx, chartArea } = chart as any
    const ds: any = chart.data.datasets[0]
    const dataVals: number[] = (ds.data as number[]) || []
    const labels: string[] = (chart.data.labels as string[]) || []

    // Calculate total (only non-zero/non-disabled values)
    const total = dataVals.reduce((sum, val) => sum + (val > 0 ? val : 0), 0)
    if (total === 0) return

    const value = dataVals[idx] || 0
    if (value <= 0) return

    const percentage = ((value / total) * 100).toFixed(1)
    const label = labels[idx] || ''

    // Get center of donut
    const meta: any = chart.getDatasetMeta(0)
    const arcs = meta.data || []
    if (!arcs || arcs.length === 0) return

    const arc = arcs[0]
    const cx = arc.x
    const cy = arc.y

    // Calculate responsive font sizes based on chart height
    // Base sizes: 13px for label, 32px for percentage (for ~550px+ height)
    // Use a gentler scaling curve that keeps text readable on small screens
    const chartHeight = chartArea ? (chartArea.bottom - chartArea.top) : 550
    const baseHeight = 550 // Reference height for base font sizes
    // Use square root scaling for gentler reduction on small screens
    // This keeps text larger and more readable while still scaling down
    const linearScale = Math.max(0.4, Math.min(1.0, chartHeight / baseHeight))
    const scaleFactor = Math.sqrt(linearScale) // Square root for gentler scaling
    
    const labelFontSize = Math.round(13 * scaleFactor)
    const percentageFontSize = Math.round(32 * scaleFactor)

    const isDark = document.documentElement.classList.contains('dark')
    ctx.save()
    ctx.textAlign = 'center'

    // Draw label above center
    ctx.textBaseline = 'bottom'
    ctx.fillStyle = isDark ? '#9ca3af' : '#6b7280'
    ctx.font = `500 ${labelFontSize}px Montserrat, system-ui, sans-serif`
    ctx.fillText(label, cx, cy - 4 * scaleFactor)

    // Draw percentage below label
    ctx.textBaseline = 'top'
    ctx.fillStyle = isDark ? '#f3f4f6' : '#111827'
    ctx.font = `bold ${percentageFontSize}px Montserrat, system-ui, sans-serif`
    ctx.fillText(`${percentage}%`, cx, cy)

    ctx.restore()
  }
} as any

ChartJS.register(centerPercentagePlugin)

onMounted(() => {
  chartInstance = doughnutRef.value?.chart || null
  setTimeout(() => { if (!chartInstance) chartInstance = doughnutRef.value?.chart || null }, 0)
})

function highlightCategory(label: string | null) {
  const chart = chartInstance || doughnutRef.value?.chart || null
  if (!chart) return
  const idx = chart.data.labels.findIndex((l: string) => l === label)

  // Update highlighted index on chart instance for center percentage display
  chart._finzenHighlightedIndex = label !== null && idx >= 0 ? idx : null

  const ds: any = chart.data.datasets[0]
  const baseColors: string[] = (ds._finzenBaseColors as string[]) || props.colors
  ds._finzenBaseColors = baseColors
  ds.backgroundColor = chart.data.labels.map((_l: any, i: number) => {
    const color = baseColors[i] || '#3b82f6'
    if (label === null) return color
    return i === idx ? color : toRgbaWithAlpha(color, 0.2)
  })
  chart.update('none')
}

function toRgbaWithAlpha(color: string, a: number) {
  if (color.startsWith('#')) {
    const r = parseInt(color.slice(1, 3), 16)
    const g = parseInt(color.slice(3, 5), 16)
    const b = parseInt(color.slice(5, 7), 16)
    return `rgba(${r}, ${g}, ${b}, ${a})`
  }
  return color
}

// Use flush: 'sync' to ensure highlight updates immediately when prop changes
watch(() => props.hoverLabel, (v) => highlightCategory(v ?? null), { flush: 'sync' })

watch(() => props.disabledLabels, () => {
  enableToggleAnimation.value = true
  requestAnimationFrame(() => {
    enableToggleAnimation.value = false
  })
}, { deep: true, flush: 'sync' })

// Clear cached base colors when props.colors changes (e.g., range switch)
// This prevents stale colors from being restored after data updates
watch(() => props.colors, () => {
  const chart = chartInstance || doughnutRef.value?.chart
  if (chart?.data?.datasets?.[0]) {
    delete chart.data.datasets[0]._finzenBaseColors
  }
}, { deep: true })

defineExpose({ highlightCategory })

// Reset all hover state (highlight + cursor) when leaving the chart
function clearHoverState() {
  // Respect external hover control from sidebar
  if (!props.hoverLabel) {
    highlightCategory(null)
  }
  const c = chartInstance || doughnutRef.value?.chart
  const canvas = c?.canvas as HTMLCanvasElement | undefined
  if (canvas) {
    canvas.style.cursor = 'default'
  }
}

// Hover behavior on slices → dim others like sidebar
// When an external hoverLabel prop is set (from sidebar), defer to it entirely
const handleHover = (_evt: any, elements: any[], chart: any) => {
  const c = chart || chartInstance || doughnutRef.value?.chart
  if (!c) return
  
  // If external hoverLabel is controlling the highlight, don't interfere
  if (props.hoverLabel) {
    return
  }
  
  if (elements && elements.length > 0) {
    const idx = elements[0].index
    const label = (c.data.labels?.[idx] as string) || null
    highlightCategory(label)
    // cursor pointer over active slice
    const canvas = c.canvas as HTMLCanvasElement
    if (canvas) canvas.style.cursor = 'pointer'
  } else {
    clearHoverState()
  }
}

// Attach robust leave listeners to reliably clear highlight even on fast exits
onMounted(() => {
  const setupListeners = () => {
    const c = doughnutRef.value?.chart
    const canvas = c?.canvas as HTMLCanvasElement | undefined
    if (!canvas) {
      // Retry shortly if chart not ready yet
      setTimeout(setupListeners, 50)
      return
    }
    const leave = () => clearHoverState()
    canvas.addEventListener('mouseleave', leave)
    canvas.addEventListener('mouseout', leave) // backup for quick movements
    ;(canvas as any)._finzenLeave = leave
    ;(canvas as any)._finzenOut = leave

    // Global mouseout: when leaving the window entirely (relatedTarget === null)
    const globalOut = (evt: MouseEvent) => {
      if (!evt.relatedTarget) clearHoverState()
    }
    window.addEventListener('mouseout', globalOut)
    ;(window as any)._finzenDonutWinOut = globalOut
  }
  setupListeners()
})

onBeforeUnmount(() => {
  const c = doughnutRef.value?.chart
  const canvas = c?.canvas as any
  if (canvas) {
    if (canvas._finzenLeave) {
      canvas.removeEventListener('mouseleave', canvas._finzenLeave)
    }
    if (canvas._finzenOut) {
      canvas.removeEventListener('mouseout', canvas._finzenOut)
    }
  }
  const winOut = (window as any)._finzenDonutWinOut
  if (winOut) {
    window.removeEventListener('mouseout', winOut)
  }
  // Explicitly destroy Chart.js instance to prevent memory leaks
  if (chartInstance) {
    chartInstance.destroy()
    chartInstance = null
  }
})
</script>

<style scoped>
</style>


