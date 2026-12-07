<template>
  <div class="bg-white dark:bg-gray-800 rounded-lg shadow p-6">
    <h2 class="text-lg font-semibold text-gray-900 dark:text-white mb-4">
      User Funnel
    </h2>
    <div v-if="loading" class="h-96 flex items-center justify-center">
      <div class="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600"></div>
    </div>
    <div v-else-if="!funnelData || funnelData.length === 0" class="h-96 flex items-center justify-center text-gray-500">
      No data available
    </div>
    <div v-else class="space-y-6 py-4">
      <div
        v-for="(stage, index) in funnelData"
        :key="stage.stage"
        class="relative"
      >
        <!-- Stage Container -->
        <div class="flex items-center gap-4">
          <!-- Stage Number -->
          <div class="flex-shrink-0 w-12 h-12 flex items-center justify-center rounded-full font-bold"
               :class="getStageColor(index)">
            {{ index + 1 }}
          </div>

          <!-- Funnel Bar -->
          <div class="flex-1">
            <div class="mb-2 flex items-center justify-between">
              <span class="text-sm font-medium text-gray-700 dark:text-gray-300">
                {{ stage.stage }}
              </span>
              <span class="text-sm font-semibold" :class="getTextColor(index)">
                {{ stage.user_count.toLocaleString() }} users ({{ stage.conversion_rate }}%)
              </span>
            </div>
            <div class="relative w-full h-12 bg-gray-200 dark:bg-gray-700 rounded-lg overflow-hidden">
              <div
                class="absolute inset-y-0 left-0 transition-all duration-500 flex items-center justify-center text-white font-semibold text-sm"
                :class="getBarColor(index)"
                :style="{ width: `${stage.conversion_rate}%` }"
              >
                <span v-if="stage.conversion_rate > 15">{{ stage.conversion_rate }}%</span>
              </div>
            </div>
          </div>
        </div>

        <!-- Drop-off Indicator -->
        <div
          v-if="index < funnelData.length - 1"
          class="ml-6 mt-2 flex items-center text-sm text-gray-500 dark:text-gray-400"
        >
          <svg class="w-4 h-4 mr-1" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 9l-7 7-7-7" />
          </svg>
          {{ getDropoffText(index) }}
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, toRef } from 'vue'
import { useAdminMetrics, type TimeRange } from '@/composables/useAdminMetrics'

interface Props {
  timeRange: TimeRange
  loading?: boolean
}

const props = defineProps<Props>()

const { funnelData, loading: dataLoading } = useAdminMetrics(toRef(props, 'timeRange'))

const loading = computed(() => props.loading || dataLoading.value)

const getStageColor = (index: number) => {
  const colors = [
    'bg-blue-600 text-white',
    'bg-green-600 text-white',
    'bg-purple-600 text-white'
  ]
  return colors[index] || 'bg-gray-600 text-white'
}

const getTextColor = (index: number) => {
  const colors = [
    'text-blue-600 dark:text-blue-400',
    'text-green-600 dark:text-green-400',
    'text-purple-600 dark:text-purple-400'
  ]
  return colors[index] || 'text-gray-600 dark:text-gray-400'
}

const getBarColor = (index: number) => {
  const colors = [
    'bg-blue-600',
    'bg-green-600',
    'bg-purple-600'
  ]
  return colors[index] || 'bg-gray-600'
}

const getDropoffText = (index: number) => {
  if (!funnelData.value || index >= funnelData.value.length - 1) return ''

  const current = funnelData.value[index]
  const next = funnelData.value[index + 1]
  const dropoff = current.user_count - next.user_count
  const dropoffRate = ((dropoff / current.user_count) * 100).toFixed(1)

  return `${dropoff.toLocaleString()} users dropped off (${dropoffRate}%)`
}
</script>
