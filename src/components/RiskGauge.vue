<template>
  <ArchGauge
    :value="visualValue"
    :min="0"
    :max="100"
    :segments="segments"
    :tooltips="tooltips"
    aria-label="Risk-adjusted returns gauge"
  >
    <template #value>
      <div class="text-2xl font-semibold leading-none">{{ displayValue }}</div>
    </template>
  </ArchGauge>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import ArchGauge, { type Segment, type SegmentTooltip } from './ArchGauge.vue'

const props = defineProps<{
  value: number
}>()

// Equal visual segments (each takes 1/3 of the arc)
const segments: Segment[] = [
  { start: 0,     end: 33.33, color: '#FC5C65' },  // Red - bad (-2 to 0)
  { start: 33.33, end: 66.67, color: '#fa8231' },  // Orange - fair (0 to 1)
  { start: 66.67, end: 100,   color: '#2BCBBA' },  // Green - good (1 to 4)
]

// Tooltip content for each segment
const tooltips: SegmentTooltip[] = [
  { title: 'Under 0', content: 'Poor – Risk outweighs returns.' },
  { title: '0–1', content: 'Weak – Optimize allocation.' },
  { title: '1+', content: 'Good – Keep going.' },
]

// Value thresholds and corresponding visual positions
const segmentMap = [
  { valStart: -2, valEnd: 0, visStart: 0,     visEnd: 33.33 },
  { valStart: 0,  valEnd: 1, visStart: 33.33, visEnd: 66.67 },
  { valStart: 1,  valEnd: 4, visStart: 66.67, visEnd: 100 },
]

// Convert actual value to visual scale (0-100) with equal segment widths
const valueToVisual = (val: number): number => {
  if (val <= -2) return 0
  if (val >= 4) return 100

  for (const seg of segmentMap) {
    if (val >= seg.valStart && val < seg.valEnd) {
      const valProgress = (val - seg.valStart) / (seg.valEnd - seg.valStart)
      return seg.visStart + valProgress * (seg.visEnd - seg.visStart)
    }
  }
  return 100
}

const visualValue = computed(() => {
  const v = Number(props.value || 0)
  if (!isFinite(v)) return 0
  return valueToVisual(v)
})

const displayValue = computed(() => {
  const v = Number(props.value || 0)
  if (!isFinite(v)) return '0.00'
  return v.toFixed(2)
})
</script>
