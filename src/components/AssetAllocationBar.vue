<template>
  <div class="w-full" ref="containerRef">
    <div class="flex items-center h-[16px] rounded-[30px] overflow-visible bg-gray-300 dark:bg-gray-700 relative">
      <!-- Background bar (for rounded corners and track) -->
      <div class="absolute inset-0 rounded-[30px] overflow-hidden pointer-events-none z-0">
        <div class="flex items-center h-full w-full">
          <!-- Left grouped small segments -->
          <div
            v-if="leftGroup.length > 0"
            :style="{
              width: `${leftGroupPercent}%`,
              minWidth: leftGroupPercent > 0 ? '2px' : '0'
            }"
            class="h-full flex rounded-l-[30px] overflow-hidden"
          >
            <div
              v-for="(seg, idx) in leftGroup"
              :key="`bg-left-${idx}`"
              :style="{
                width: `${(seg.percent / leftGroupPercent) * 100}%`,
                backgroundColor: seg.color
              }"
              class="h-full"
              :class="{
                'rounded-l-[30px]': idx === 0
              }"
            />
          </div>
          <!-- Normal segments -->
          <div
            v-for="(segment, index) in normalSegments"
            :key="`bg-${index}`"
            :style="{
              width: `${segment.percent}%`,
              backgroundColor: segment.color,
              minWidth: segment.percent > 0 ? '2px' : '0'
            }"
            class="h-full"
            :class="{
              'rounded-l-[30px]': leftGroup.length === 0 && index === 0,
              'rounded-r-[30px]': rightGroup.length === 0 && index === normalSegments.length - 1,
              'rounded-[30px]': leftGroup.length === 0 && rightGroup.length === 0 && normalSegments.length === 1
            }"
          />
          <!-- Right grouped small segments -->
          <div
            v-if="rightGroup.length > 0"
            :style="{
              width: `${rightGroupPercent}%`,
              minWidth: rightGroupPercent > 0 ? '2px' : '0'
            }"
            class="h-full flex rounded-r-[30px] overflow-hidden"
          >
            <div
              v-for="(seg, idx) in rightGroup"
              :key="`bg-right-${idx}`"
              :style="{
                width: `${(seg.percent / rightGroupPercent) * 100}%`,
                backgroundColor: seg.color
              }"
              class="h-full"
              :class="{
                'rounded-r-[30px]': idx === rightGroup.length - 1
              }"
            />
          </div>
        </div>
      </div>
      <!-- Segments with glow (on top, can extend beyond bounds) -->
      <!-- Left grouped small segments -->
      <div
        v-if="leftGroup.length > 0"
        :style="{
          width: `${leftGroupPercent}%`,
          minWidth: leftGroupPercent > 0 ? '2px' : '0'
        }"
        class="h-full flex rounded-l-[30px] overflow-visible relative"
      >
        <!-- Glow layer (outside clipped container) -->
        <template v-for="(seg, idx) in leftGroup" :key="`glow-${idx}`">
          <div
            v-if="seg && hoveredSegmentIndex === seg.originalIndex"
            :style="{
              position: 'absolute',
              left: idx === 0 ? '0' : `${leftGroup.slice(0, idx).reduce((sum, s) => s ? sum + (s.percent / leftGroupPercent) * 100 : sum, 0)}%`,
              width: `${(seg.percent / leftGroupPercent) * 100}%`,
              height: '100%',
              borderRadius: idx === 0 ? '30px 0 0 30px' : '0',
              boxShadow: `0 0 8px ${seg.color}66`,
              pointerEvents: 'none',
              zIndex: 5
            }"
          />
        </template>
        <!-- Clipped segments container -->
        <div class="h-full w-full flex rounded-l-[30px] overflow-hidden relative z-10">
          <div
            v-for="(seg, idx) in leftGroup"
            :key="idx"
            :style="{
              width: `${(seg.percent / leftGroupPercent) * 100}%`,
              backgroundColor: seg.color
            }"
            class="h-full cursor-pointer"
            :class="{
              'rounded-l-[30px]': idx === 0
            }"
            :title="`${seg.label}: ${props.formatCurrency(seg.value)} (${seg.percent.toFixed(1)}%)`"
            @mouseenter="hoveredSegmentIndex = seg.originalIndex"
            @mouseleave="hoveredSegmentIndex = null"
          />
        </div>
      </div>
      <!-- Normal segments -->
      <div
        v-for="(segment, index) in normalSegments"
        :key="index"
        :style="{
          width: `${segment.percent}%`,
          backgroundColor: segment.color,
          minWidth: segment.percent > 0 ? '2px' : '0',
          filter: hoveredSegmentIndex === segment.originalIndex ? `drop-shadow(0 0 8px ${segment.color}66)` : 'none',
          transition: 'filter 120ms ease-out'
        }"
        class="h-full transition-all relative cursor-pointer z-10"
        :class="{
          'rounded-l-[30px]': leftGroup.length === 0 && index === 0,
          'rounded-r-[30px]': rightGroup.length === 0 && index === normalSegments.length - 1,
          'rounded-[30px]': leftGroup.length === 0 && rightGroup.length === 0 && normalSegments.length === 1
        }"
        :title="`${segment.label}: ${props.formatCurrency(segment.value)} (${(segment.percent).toFixed(1)}%)`"
        @mouseenter="hoveredSegmentIndex = segment.originalIndex"
        @mouseleave="hoveredSegmentIndex = null"
      >
        <span
          v-if="segment.percent >= 5"
          class="absolute inset-0 flex items-center justify-center text-[9px] font-medium whitespace-nowrap"
          :style="{ color: darkenColor(segment.color) }"
        >
          {{ segment.percent.toFixed(1) }}%
        </span>
      </div>
      <!-- Right grouped small segments -->
      <div
        v-if="rightGroup.length > 0"
        :style="{
          width: `${rightGroupPercent}%`,
          minWidth: rightGroupPercent > 0 ? '2px' : '0'
        }"
        class="h-full flex rounded-r-[30px] overflow-visible relative"
      >
        <!-- Glow layer (outside clipped container) -->
        <template v-for="(seg, idx) in rightGroup" :key="`glow-${idx}`">
          <div
            v-if="seg && hoveredSegmentIndex === seg.originalIndex"
            :style="{
              position: 'absolute',
              left: `${rightGroup.slice(0, idx).reduce((sum, s) => s ? sum + (s.percent / rightGroupPercent) * 100 : sum, 0)}%`,
              width: `${(seg.percent / rightGroupPercent) * 100}%`,
              height: '100%',
              borderRadius: idx === rightGroup.length - 1 ? '0 30px 30px 0' : '0',
              boxShadow: `0 0 8px ${seg.color}66`,
              pointerEvents: 'none',
              zIndex: 5
            }"
          />
        </template>
        <!-- Clipped segments container -->
        <div class="h-full w-full flex rounded-r-[30px] overflow-hidden relative z-10">
          <div
            v-for="(seg, idx) in rightGroup"
            :key="idx"
            :style="{
              width: `${(seg.percent / rightGroupPercent) * 100}%`,
              backgroundColor: seg.color
            }"
            class="h-full cursor-pointer"
            :class="{
              'rounded-r-[30px]': idx === rightGroup.length - 1
            }"
            :title="`${seg.label}: ${props.formatCurrency(seg.value)} (${seg.percent.toFixed(1)}%)`"
            @mouseenter="hoveredSegmentIndex = seg.originalIndex"
            @mouseleave="hoveredSegmentIndex = null"
          />
        </div>
      </div>
    </div>
    <div class="flex flex-wrap gap-x-4 gap-y-1 mt-2 text-[10px]">
      <div
        v-for="(segment, index) in visibleSegments"
        :key="index"
        class="flex items-center gap-1.5"
      >
        <div
          class="w-2.5 h-2.5 rounded-[2.5px]"
          :style="{ backgroundColor: segment.color }"
          :title="`${segment.label}: ${props.formatCurrency(segment.value)} (${segment.percent.toFixed(2)}%)`"
        />
        <span class="text-gray-600 dark:text-gray-400">{{ segment.label }}</span>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, ref, onMounted, onUnmounted, nextTick } from 'vue'

const hoveredSegmentIndex = ref<number | null>(null)
const containerRef = ref<HTMLElement | null>(null)
const containerWidth = ref(0)

// Update container width on resize
const updateWidth = () => {
  if (containerRef.value) {
    containerWidth.value = containerRef.value.offsetWidth
  }
}

onMounted(() => {
  // Use nextTick to ensure DOM is rendered
  nextTick(() => {
    updateWidth()
  })
  window.addEventListener('resize', updateWidth)
  
  // Also use ResizeObserver for more accurate width tracking
  nextTick(() => {
    if (containerRef.value) {
      const resizeObserver = new ResizeObserver(() => {
        updateWidth()
      })
      resizeObserver.observe(containerRef.value)
      
      // Store observer for cleanup
      ;(containerRef.value as any).__resizeObserver = resizeObserver
    }
  })
})

onUnmounted(() => {
  window.removeEventListener('resize', updateWidth)
  if (containerRef.value && (containerRef.value as any).__resizeObserver) {
    ;(containerRef.value as any).__resizeObserver.disconnect()
  }
})

interface Segment {
  label: string
  value: number
  color: string
  percent: number
  originalIndex: number
}

interface GroupedSegment extends Segment {
  originalIndex: number
}

// Helper function to darken a hex color
const darkenColor = (hex: string, factor: number = 0.3): string => {
  // Remove # if present
  const color = hex.replace('#', '')
  
  // Parse RGB
  const r = parseInt(color.substring(0, 2), 16)
  const g = parseInt(color.substring(2, 4), 16)
  const b = parseInt(color.substring(4, 6), 16)
  
  // Darken by factor (0 = black, 1 = original)
  const darkenedR = Math.max(0, Math.floor(r * (1 - factor)))
  const darkenedG = Math.max(0, Math.floor(g * (1 - factor)))
  const darkenedB = Math.max(0, Math.floor(b * (1 - factor)))
  
  // Convert back to hex
  return `#${darkenedR.toString(16).padStart(2, '0')}${darkenedG.toString(16).padStart(2, '0')}${darkenedB.toString(16).padStart(2, '0')}`
}

const props = defineProps<{
  labels: string[]
  values: number[]
  colors: string[]
  formatCurrency: (value: number) => string
}>()

// Threshold for grouping: segments smaller than 30px or 3% of width
const SMALL_SEGMENT_THRESHOLD_PX = 30
const SMALL_SEGMENT_THRESHOLD_PERCENT = 3

const allSegments = computed<Segment[]>(() => {
  const total = props.values.reduce((sum, v) => sum + Math.abs(v), 0)
  if (total === 0) return []
  
  return props.labels.map((label, i) => {
    const value = Math.abs(props.values[i] || 0)
    return {
      label,
      value,
      color: props.colors[i] || '#3b82f6',
      percent: total > 0 ? (value / total) * 100 : 0,
      originalIndex: i
    }
  }).filter(s => s.value > 0 && s.percent >= 0.1)
    .sort((a, b) => b.value - a.value)
})

// Check if a segment is small enough to be grouped
const isSmallSegment = (segment: Segment): boolean => {
  if (containerWidth.value === 0) return false
  const widthPx = (segment.percent / 100) * containerWidth.value
  return widthPx < SMALL_SEGMENT_THRESHOLD_PX || segment.percent < SMALL_SEGMENT_THRESHOLD_PERCENT
}

// Group small segments at the start and end
const groupedSegments = computed(() => {
  const segments = allSegments.value
  if (segments.length === 0) {
    return { leftGroup: [], rightGroup: [], normalSegments: [] }
  }

  const left: GroupedSegment[] = []
  const right: GroupedSegment[] = []
  const normal: Segment[] = []

  // Collect small segments from the start
  let i = 0
  while (i < segments.length && isSmallSegment(segments[i])) {
    left.push(segments[i] as GroupedSegment)
    i++
  }

  // Collect small segments from the end
  let j = segments.length - 1
  while (j >= i && isSmallSegment(segments[j])) {
    right.unshift(segments[j] as GroupedSegment)
    j--
  }

  // Everything in between is normal
  for (let k = i; k <= j; k++) {
    normal.push(segments[k])
  }

  return { leftGroup: left, rightGroup: right, normalSegments: normal }
})

const leftGroup = computed(() => groupedSegments.value.leftGroup)
const rightGroup = computed(() => groupedSegments.value.rightGroup)
const normalSegments = computed(() => groupedSegments.value.normalSegments)

const leftGroupPercent = computed(() => {
  return leftGroup.value.reduce((sum, seg) => sum + seg.percent, 0)
})

const rightGroupPercent = computed(() => {
  return rightGroup.value.reduce((sum, seg) => sum + seg.percent, 0)
})

// Show all segments in legend (including those < 1% that don't appear in the bar)
const visibleSegments = computed(() => {
  const total = props.values.reduce((sum, v) => sum + Math.abs(v), 0)
  if (total === 0) return []

  return props.labels.map((label, i) => {
    const value = Math.abs(props.values[i] || 0)
    return {
      label,
      value,
      color: props.colors[i] || '#3b82f6',
      percent: total > 0 ? (value / total) * 100 : 0
    }
  }).filter(s => s.value > 0)
    .sort((a, b) => b.value - a.value)
})
</script>

