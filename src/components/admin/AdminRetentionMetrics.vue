<template>
  <div class="bg-white dark:bg-gray-800 rounded-lg shadow p-6">
    <h2 class="text-lg font-semibold text-gray-900 dark:text-white mb-6">
      Retention & Churn Metrics
    </h2>

    <div v-if="loading" class="h-64 flex items-center justify-center">
      <div class="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600"></div>
    </div>

    <div v-else-if="!metrics" class="h-64 flex items-center justify-center text-gray-500">
      No data available
    </div>

    <div v-else class="space-y-6">
      <!-- Retention Rates -->
      <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div class="bg-green-50 dark:bg-green-900/20 border border-green-200 dark:border-green-800 rounded-lg p-4">
          <div class="flex items-center justify-between">
            <div>
              <p class="text-sm text-green-800 dark:text-green-200 font-medium">
                7-Day Retention Rate
              </p>
              <p class="text-3xl font-bold text-green-600 dark:text-green-400 mt-2">
                {{ metrics.retention_7_day }}%
              </p>
              <p class="text-xs text-green-700 dark:text-green-300 mt-1">
                {{ metrics.active_last_7_days.toLocaleString() }} active users
              </p>
            </div>
            <div class="text-4xl">📊</div>
          </div>
        </div>

        <div class="bg-blue-50 dark:bg-blue-900/20 border border-blue-200 dark:border-blue-800 rounded-lg p-4">
          <div class="flex items-center justify-between">
            <div>
              <p class="text-sm text-blue-800 dark:text-blue-200 font-medium">
                30-Day Retention Rate
              </p>
              <p class="text-3xl font-bold text-blue-600 dark:text-blue-400 mt-2">
                {{ metrics.retention_30_day }}%
              </p>
              <p class="text-xs text-blue-700 dark:text-blue-300 mt-1">
                {{ metrics.active_last_30_days.toLocaleString() }} active users
              </p>
            </div>
            <div class="text-4xl">📈</div>
          </div>
        </div>
      </div>

      <!-- User Activity Distribution -->
      <div>
        <h3 class="text-sm font-semibold text-gray-700 dark:text-gray-300 mb-4">
          User Activity Distribution
        </h3>
        <div class="space-y-3">
          <!-- Active (Last 7 Days) -->
          <div>
            <div class="flex items-center justify-between text-sm mb-1">
              <span class="text-gray-700 dark:text-gray-300">Active (Last 7 Days)</span>
              <span class="font-semibold text-green-600 dark:text-green-400">
                {{ metrics.active_last_7_days.toLocaleString() }} users
              </span>
            </div>
            <div class="w-full bg-gray-200 dark:bg-gray-700 rounded-full h-3">
              <div
                class="bg-green-500 h-3 rounded-full transition-all duration-500"
                :style="{ width: `${getPercentage(metrics.active_last_7_days)}%` }"
              ></div>
            </div>
          </div>

          <!-- At Risk (7-30 Days) -->
          <div>
            <div class="flex items-center justify-between text-sm mb-1">
              <span class="text-gray-700 dark:text-gray-300">At Risk (7-30 Days Inactive)</span>
              <span class="font-semibold text-orange-600 dark:text-orange-400">
                {{ metrics.inactive_7_to_30_days.toLocaleString() }} users
              </span>
            </div>
            <div class="w-full bg-gray-200 dark:bg-gray-700 rounded-full h-3">
              <div
                class="bg-orange-500 h-3 rounded-full transition-all duration-500"
                :style="{ width: `${getPercentage(metrics.inactive_7_to_30_days)}%` }"
              ></div>
            </div>
          </div>

          <!-- Churned (30+ Days) -->
          <div>
            <div class="flex items-center justify-between text-sm mb-1">
              <span class="text-gray-700 dark:text-gray-300">Churned (30+ Days Inactive)</span>
              <span class="font-semibold text-red-600 dark:text-red-400">
                {{ metrics.inactive_30_plus_days.toLocaleString() }} users
              </span>
            </div>
            <div class="w-full bg-gray-200 dark:bg-gray-700 rounded-full h-3">
              <div
                class="bg-red-500 h-3 rounded-full transition-all duration-500"
                :style="{ width: `${getPercentage(metrics.inactive_30_plus_days)}%` }"
              ></div>
            </div>
          </div>
        </div>
      </div>

      <!-- Summary Stats -->
      <div class="grid grid-cols-2 md:grid-cols-4 gap-4 pt-4 border-t border-gray-200 dark:border-gray-700">
        <div class="text-center">
          <p class="text-2xl font-bold text-gray-900 dark:text-white">
            {{ metrics.total_users.toLocaleString() }}
          </p>
          <p class="text-xs text-gray-500 dark:text-gray-400 mt-1">
            Total Users
          </p>
        </div>
        <div class="text-center">
          <p class="text-2xl font-bold text-green-600 dark:text-green-400">
            {{ metrics.active_last_7_days.toLocaleString() }}
          </p>
          <p class="text-xs text-gray-500 dark:text-gray-400 mt-1">
            Active (7D)
          </p>
        </div>
        <div class="text-center">
          <p class="text-2xl font-bold text-orange-600 dark:text-orange-400">
            {{ metrics.inactive_7_to_30_days.toLocaleString() }}
          </p>
          <p class="text-xs text-gray-500 dark:text-gray-400 mt-1">
            At Risk
          </p>
        </div>
        <div class="text-center">
          <p class="text-2xl font-bold text-red-600 dark:text-red-400">
            {{ metrics.inactive_30_plus_days.toLocaleString() }}
          </p>
          <p class="text-xs text-gray-500 dark:text-gray-400 mt-1">
            Churned
          </p>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useAdminMetrics, type TimeRange } from '@/composables/useAdminMetrics'

interface Props {
  timeRange?: TimeRange
  loading?: boolean
}

const props = defineProps<Props>()

const { retentionMetrics: metrics, loading: dataLoading } = useAdminMetrics(props.timeRange || 'all')

const loading = computed(() => props.loading || dataLoading.value)

const getPercentage = (value: number) => {
  if (!metrics.value || metrics.value.total_users === 0) return 0
  return (value / metrics.value.total_users) * 100
}
</script>
