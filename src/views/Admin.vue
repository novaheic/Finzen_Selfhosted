<template>
  <div class="min-h-screen bg-gray-50 dark:bg-gray-900 py-8 px-4 sm:px-6 lg:px-8">
    <div class="max-w-7xl mx-auto">
      <!-- Header -->
      <div class="mb-8">
        <h1 class="text-3xl font-bold text-gray-900 dark:text-white">
          Admin Dashboard
        </h1>
        <p class="mt-2 text-sm text-gray-600 dark:text-gray-400">
          Platform analytics and user metrics
        </p>
      </div>

      <!-- Currently Active Banner -->
      <AdminCurrentlyActive
        class="mb-6"
      />

      <!-- Activity Timeline Chart (Hourly/Daily Toggle) -->
      <AdminActivityTimelineChart
        :loading="loading"
        class="mb-8"
      />

      <!-- Time Range Selector -->
      <AdminTimeRangeSelector
        v-model="timeRange"
        class="mb-6"
      />

      <!-- Overview Cards -->
      <AdminOverviewCards
        :time-range="timeRange"
        :loading="loading"
        class="mb-6"
      />

      <!-- Funnel Visualization -->
      <AdminFunnelChart
        :time-range="timeRange"
        :loading="loading"
        class="mb-8"
      />

      <!-- Charts Section -->
      <div class="space-y-8">
        <!-- Growth Over Time Chart -->
        <AdminGrowthChart
          :loading="loading"
        />

        <!-- Activity Trend Chart (DAU/WAU/MAU) -->
        <AdminActivityChart
          :loading="loading"
        />

        <!-- Retention Metrics -->
        <AdminRetentionMetrics
          :loading="loading"
        />

        <!-- Retention & Churn Chart -->
        <AdminRetentionChart
          :retention-data="retentionChartData"
          :selected-range="retentionTimeRange"
          :loading="chartLoading"
          @update:time-range="handleRetentionTimeRangeChange"
        />
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, onMounted } from 'vue'
import AdminTimeRangeSelector from '@/components/admin/AdminTimeRangeSelector.vue'
import AdminCurrentlyActive from '@/components/admin/AdminCurrentlyActive.vue'
import AdminActivityTimelineChart from '@/components/admin/AdminActivityTimelineChart.vue'
import AdminOverviewCards from '@/components/admin/AdminOverviewCards.vue'
import AdminGrowthChart from '@/components/admin/AdminGrowthChart.vue'
import AdminActivityChart from '@/components/admin/AdminActivityChart.vue'
import AdminFunnelChart from '@/components/admin/AdminFunnelChart.vue'
import AdminRetentionMetrics from '@/components/admin/AdminRetentionMetrics.vue'
import AdminRetentionChart from '@/components/admin/AdminRetentionChart.vue'
import { useAdminMetrics } from '@/composables/useAdminMetrics'

export type TimeRange = '24h' | '7d' | '30d' | '90d' | '1y' | 'all'

const timeRange = ref<TimeRange>('30d')
const loading = ref(false)

const { retentionChartData, fetchRetentionChart } = useAdminMetrics('30d')
const chartLoading = ref(false)
const retentionTimeRange = ref('30')

onMounted(async () => {
  chartLoading.value = true
  await fetchRetentionChart(30)
  chartLoading.value = false
})

const handleRetentionTimeRangeChange = async (range: string) => {
  retentionTimeRange.value = range
  chartLoading.value = true

  const days = range === 'all' ? 3650 : parseInt(range) // 10 years for "all"
  await fetchRetentionChart(days)

  chartLoading.value = false
}
</script>
