<template>
  <div class="flex items-center justify-center h-full" style="pointer-events: none;">
    <div style="transform: scale(1.25); transform-origin: center center; pointer-events: auto;">
      <ArchGauge
        :value="visualValue"
        :min="0"
        :max="100"
        :segments="segments"
        :tooltips="tooltips"
        aria-label="Time in account gauge"
      >
        <template #value>
          <div class="text-2xl font-bold leading-none">{{ displayValue }}</div>
          <div class="text-[10px] text-gray-500 dark:text-gray-400">days</div>
        </template>
      </ArchGauge>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import ArchGauge, { type Segment, type SegmentTooltip } from './ArchGauge.vue'

const props = defineProps<{
  value: number
}>()

// Visual segments: 4 regular (1/6 each) + 1 double-width green (2/6)
// Total: 4 * 16.67 + 33.33 = 100
const segments: Segment[] = [
  { start: 0,     end: 16.67, color: '#FC5C65' },  // Red - too short (0-14 days)
  { start: 16.67, end: 33.33, color: '#fa8231' },  // Orange - getting better (14-30 days)
  { start: 33.33, end: 66.67, color: '#2BCBBA' },  // Green - optimal (30-120 days) - 2x width
  { start: 66.67, end: 83.33, color: '#fa8231' },  // Orange - getting long (120-240 days)
  { start: 83.33, end: 100,   color: '#FC5C65' },  // Red - too long (240-300+ days)
]

// Tooltip content for each segment
const tooltips: SegmentTooltip[] = [
  { title: '0–14 days', content: 'Fast – Cut spending!' },
  { title: '14–30 days', content: 'Thin – Build a buffer.' },
  { title: '30–120 days', content: 'Healthy – Keep steady.' },
  { title: '120–240 days', content: 'Idle – Consider investing.' },
  { title: '240+ days', content: 'Stale – Invest excess!' },
]

// Day thresholds and corresponding visual positions
const segmentMap = [
  { dayStart: 0,   dayEnd: 14,  visStart: 0,     visEnd: 16.67 },
  { dayStart: 14,  dayEnd: 30,  visStart: 16.67, visEnd: 33.33 },
  { dayStart: 30,  dayEnd: 120, visStart: 33.33, visEnd: 66.67 },
  { dayStart: 120, dayEnd: 240, visStart: 66.67, visEnd: 83.33 },
  { dayStart: 240, dayEnd: 300, visStart: 83.33, visEnd: 100 },
]

// Convert actual days to visual scale (0-100) with proportional segment widths
const daysToVisual = (days: number): number => {
  if (days <= 0) return 0
  if (days >= 300) return 100

  for (const seg of segmentMap) {
    if (days >= seg.dayStart && days < seg.dayEnd) {
      const dayProgress = (days - seg.dayStart) / (seg.dayEnd - seg.dayStart)
      return seg.visStart + dayProgress * (seg.visEnd - seg.visStart)
    }
  }
  return 100
}

const visualValue = computed(() => {
  const v = Number(props.value || 0)
  if (!isFinite(v)) return 0
  return daysToVisual(v)
})

const displayValue = computed(() => {
  const v = Number(props.value || 0)
  if (!isFinite(v)) return '0'
  if (v >= 300) return '300+'
  return Math.round(v).toString()
})
</script>
