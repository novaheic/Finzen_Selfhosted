<template>
  <div class="flex flex-col items-center justify-center">
    <div class="relative w-40 h-24" ref="gaugeContainer">
      <svg
        viewBox="0 0 200 120"
        class="w-full h-full overflow-visible"
        role="img"
        :aria-label="ariaLabel"
      >
        <!-- Background track -->
        <path
          :d="backgroundArcPath"
          fill="none"
          :stroke="backgroundStroke"
          stroke-width="32"
          stroke-linecap="butt"
        />

        <!-- Colored segments -->
        <path
          v-for="(segment, index) in segmentPaths"
          :key="index"
          :d="segment.path"
          fill="none"
          :stroke="segment.color"
          stroke-width="32"
          stroke-linecap="butt"
        />

        <!-- Invisible hover hit areas for segments (wider for easier hover) -->
        <path
          v-for="(segment, index) in segmentPaths"
          :key="'hit-' + index"
          :d="segment.path"
          fill="none"
          stroke="transparent"
          stroke-width="48"
          stroke-linecap="butt"
          class="cursor-pointer"
          @mouseenter="(e) => showTooltip(index, e)"
          @mousemove="(e) => updateTooltipPosition(e)"
          @mouseleave="hideTooltip"
        />

        <!-- Triangle indicator -->
        <polygon
          :points="trianglePoints"
          :class="indicatorClass"
        />
      </svg>
      <!-- Value display positioned inside the arch -->
      <div class="absolute inset-0 flex items-end justify-center pb-4 pointer-events-none">
        <div class="text-center">
          <slot name="value" :value="value" :displayValue="clampedValue">
            <div class="text-2xl font-semibold">{{ clampedValue }}</div>
          </slot>
        </div>
      </div>

    </div>

    <!-- Tooltip - teleported to body to avoid transform issues -->
    <Teleport to="body">
      <div
        v-if="tooltipVisible && activeTooltip"
        ref="tooltipEl"
        class="fixed z-50 pointer-events-none transition-opacity duration-100"
        :style="tooltipStyle"
      >
        <div
          class="px-3 py-2 rounded-lg shadow-lg max-w-[200px]"
          :class="isDark ? 'bg-zinc-800/95' : 'bg-white/95'"
          :style="{ boxShadow: isDark ? '0 10px 30px rgba(0,0,0,0.45)' : '0 10px 30px rgba(0,0,0,0.12)' }"
        >
          <div
            class="text-sm font-semibold mb-1"
            :class="isDark ? 'text-zinc-100' : 'text-gray-900'"
          >
            {{ activeTooltip.title }}
          </div>
          <div
            class="text-[11px] font-medium"
            :class="isDark ? 'text-zinc-400' : 'text-gray-500'"
          >
            {{ activeTooltip.content }}
          </div>
        </div>
      </div>
    </Teleport>

    <!-- Description below the gauge -->
    <slot name="description" />
  </div>
</template>

<script setup lang="ts">
import { computed, ref, onMounted, onUnmounted } from 'vue'

export interface Segment {
  start: number
  end: number
  color: string
}

export interface SegmentTooltip {
  title: string
  content: string
}

const props = defineProps<{
  value: number
  min: number
  max: number
  segments: Segment[]
  tooltips?: SegmentTooltip[]
  ariaLabel?: string
}>()

// Constants for SVG geometry
const CX = 100
const CY = 92  // Positioned so arc top has some margin
const RADIUS = 80

// Refs for tooltip
// @ts-expect-error - used in template ref
const gaugeContainer = ref<HTMLElement | null>(null)
// @ts-expect-error - used in template ref
const tooltipEl = ref<HTMLElement | null>(null)
const tooltipVisible = ref(false)
const activeTooltipIndex = ref<number | null>(null)
const tooltipPosition = ref({ x: 0, y: 0 })

// Active tooltip content
const activeTooltip = computed(() => {
  if (activeTooltipIndex.value === null || !props.tooltips) return null
  return props.tooltips[activeTooltipIndex.value]
})

// Tooltip positioning style
const tooltipStyle = computed(() => ({
  left: `${tooltipPosition.value.x}px`,
  top: `${tooltipPosition.value.y}px`,
  transform: 'translate(-50%, -100%) translateY(-8px)'
}))

// Show tooltip for a segment
const showTooltip = (index: number, e: MouseEvent) => {
  if (!props.tooltips || !props.tooltips[index]) return
  activeTooltipIndex.value = index
  tooltipVisible.value = true
  updateTooltipPosition(e)
}

// Update tooltip position to follow mouse
const updateTooltipPosition = (e: MouseEvent) => {
  tooltipPosition.value = { x: e.clientX, y: e.clientY }
}

// Hide tooltip
const hideTooltip = () => {
  tooltipVisible.value = false
  activeTooltipIndex.value = null
}

// Clamp value to range
const clampedValue = computed(() => {
  const v = Number(props.value || 0)
  if (!isFinite(v)) return props.min
  return Math.min(props.max, Math.max(props.min, v))
})

// Normalize value to 0-1 range
const normalizedValue = computed(() => {
  return (clampedValue.value - props.min) / (props.max - props.min)
})

// Convert a normalized value (0-1) to angle in radians
// 0 = left side (180 deg = PI), 1 = right side (0 deg)
const normalizedToAngle = (normalized: number): number => {
  return Math.PI * (1 - normalized)
}

// Convert angle to SVG coordinates
const angleToPoint = (angle: number, radius: number = RADIUS) => {
  return {
    x: CX + radius * Math.cos(angle),
    y: CY - radius * Math.sin(angle)
  }
}

// Create SVG arc path between two normalized values
const createArcPath = (startNorm: number, endNorm: number): string => {
  const startAngle = normalizedToAngle(startNorm)
  const endAngle = normalizedToAngle(endNorm)

  const start = angleToPoint(startAngle)
  const end = angleToPoint(endAngle)

  // Large arc flag: 1 if arc spans more than 180 degrees
  const angleDiff = Math.abs(endAngle - startAngle)
  const largeArc = angleDiff > Math.PI ? 1 : 0

  // Sweep flag: 1 for clockwise (curves upward in SVG coordinates)
  return `M ${start.x} ${start.y} A ${RADIUS} ${RADIUS} 0 ${largeArc} 1 ${end.x} ${end.y}`
}

// Background arc path (full semicircle)
const backgroundArcPath = computed(() => createArcPath(0, 1))

// Generate paths for each segment
const segmentPaths = computed(() => {
  return props.segments.map(seg => {
    // Normalize segment bounds to 0-1
    const startNorm = Math.max(0, Math.min(1, (seg.start - props.min) / (props.max - props.min)))
    const endNorm = Math.max(0, Math.min(1, (seg.end - props.min) / (props.max - props.min)))

    return {
      path: createArcPath(startNorm, endNorm),
      color: seg.color
    }
  })
})

// Triangle indicator pointing outward toward the arc
const trianglePoints = computed(() => {
  const angle = normalizedToAngle(normalizedValue.value)

  const tipRadius = RADIUS - 14  // Triangle tip (at inner edge of thick stroke)
  const baseRadius = RADIUS - 34 // Triangle base (toward center)
  const halfWidth = 8            // Half-width of triangle base

  // Triangle tip (points toward arc)
  const tip = angleToPoint(angle, tipRadius)

  // Base points (perpendicular to radius line)
  const perpAngle = angle + Math.PI / 2
  const base = angleToPoint(angle, baseRadius)

  const left = {
    x: base.x + halfWidth * Math.cos(perpAngle),
    y: base.y - halfWidth * Math.sin(perpAngle)
  }
  const right = {
    x: base.x - halfWidth * Math.cos(perpAngle),
    y: base.y + halfWidth * Math.sin(perpAngle)
  }

  return `${tip.x},${tip.y} ${left.x},${left.y} ${right.x},${right.y}`
})

// Reactive dark mode detection with MutationObserver
const isDark = ref(false)
let darkModeObserver: MutationObserver | null = null

onMounted(() => {
  // Initial check
  isDark.value = document.documentElement.classList.contains('dark')

  // Watch for class changes on documentElement
  darkModeObserver = new MutationObserver(() => {
    isDark.value = document.documentElement.classList.contains('dark')
  })
  darkModeObserver.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ['class']
  })
})

onUnmounted(() => {
  if (darkModeObserver) {
    darkModeObserver.disconnect()
    darkModeObserver = null
  }
})

const backgroundStroke = computed(() => isDark.value ? '#404040' : '#DCDCDC')
const indicatorClass = computed(() => isDark.value ? 'fill-gray-100' : 'fill-gray-900')
</script>
