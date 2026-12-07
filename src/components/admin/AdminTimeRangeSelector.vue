<template>
  <div class="bg-white dark:bg-gray-800 rounded-lg shadow p-4">
    <div class="flex items-center justify-between flex-wrap gap-4">
      <div class="flex items-center space-x-2">
        <span class="text-sm font-medium text-gray-700 dark:text-gray-300">
          Time Range:
        </span>
      </div>
      <div class="flex flex-wrap gap-2">
        <button
          v-for="range in timeRanges"
          :key="range.value"
          @click="$emit('update:modelValue', range.value)"
          :class="[
            'px-4 py-2 rounded-md text-sm font-medium transition-colors',
            modelValue === range.value
              ? 'bg-blue-600 text-white'
              : 'bg-gray-100 dark:bg-gray-700 text-gray-700 dark:text-gray-300 hover:bg-gray-200 dark:hover:bg-gray-600'
          ]"
        >
          {{ range.label }}
        </button>
      </div>
    </div>
    <div class="mt-3 text-sm text-gray-600 dark:text-gray-400">
      {{ dateRangeText }}
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { format, subDays } from 'date-fns'

export type TimeRange = '24h' | '7d' | '30d' | '90d' | '1y' | 'all'

interface Props {
  modelValue: TimeRange
}

const props = defineProps<Props>()

defineEmits<{
  'update:modelValue': [value: TimeRange]
}>()

const timeRanges = [
  { label: 'Last 24 Hours', value: '24h' as TimeRange },
  { label: 'Last 7 Days', value: '7d' as TimeRange },
  { label: 'Last 30 Days', value: '30d' as TimeRange },
  { label: 'Last 90 Days', value: '90d' as TimeRange },
  { label: 'Last Year', value: '1y' as TimeRange },
  { label: 'All Time', value: 'all' as TimeRange }
]

const dateRangeText = computed(() => {
  const now = new Date()
  let startDate: Date

  switch (props.modelValue) {
    case '24h':
      startDate = subDays(now, 1)
      break
    case '7d':
      startDate = subDays(now, 7)
      break
    case '30d':
      startDate = subDays(now, 30)
      break
    case '90d':
      startDate = subDays(now, 90)
      break
    case '1y':
      startDate = subDays(now, 365)
      break
    case 'all':
      return 'Showing data from all time'
    default:
      startDate = subDays(now, 30)
  }

  return `${format(startDate, 'MMM d, yyyy')} - ${format(now, 'MMM d, yyyy')}`
})
</script>
