<template>
  <div class="bg-white dark:bg-gray-800 rounded-lg shadow p-6">
    <h2 class="text-lg font-semibold text-gray-900 dark:text-white mb-4">
      Active Users Trend
    </h2>
    <div v-if="loading" class="h-64 flex items-center justify-center">
      <div class="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600"></div>
    </div>
    <div v-else-if="!chartData" class="h-64 flex items-center justify-center text-gray-500">
      No data available
    </div>
    <div v-else class="h-64">
      <Line :data="chartData" :options="chartOptions" />
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { Line } from 'vue-chartjs'
import {
  Chart as ChartJS,
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  Title,
  Tooltip,
  Legend
} from 'chart.js'
import { format } from 'date-fns'
import { useAdminMetrics, type TimeRange } from '@/composables/useAdminMetrics'

ChartJS.register(
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  Title,
  Tooltip,
  Legend
)

interface Props {
  timeRange?: TimeRange
  loading?: boolean
}

const props = defineProps<Props>()

const { dauData, wauData, mauData, loading: dataLoading } = useAdminMetrics(props.timeRange || 'all')

const loading = computed(() => props.loading || dataLoading.value)

const chartData = computed(() => {
  // Use DAU data as primary dataset for labels
  if (!dauData.value || dauData.value.length === 0) {
    return null
  }

  const labels = dauData.value.map(d => format(new Date(d.date), 'MMM d'))

  const datasets = []

  // Add DAU dataset
  if (dauData.value.length > 0) {
    datasets.push({
      label: 'DAU',
      data: dauData.value.map(d => d.active_users),
      borderColor: 'rgb(99, 102, 241)',
      backgroundColor: 'rgba(99, 102, 241, 0.1)',
      tension: 0.4,
      borderWidth: 2
    })
  }

  // Add WAU dataset if available
  if (wauData.value && wauData.value.length > 0) {
    datasets.push({
      label: 'WAU',
      data: wauData.value.map(d => d.active_users),
      borderColor: 'rgb(6, 182, 212)',
      backgroundColor: 'rgba(6, 182, 212, 0.1)',
      tension: 0.4,
      borderWidth: 2
    })
  }

  // Add MAU dataset if available
  if (mauData.value && mauData.value.length > 0) {
    datasets.push({
      label: 'MAU',
      data: mauData.value.map(d => d.active_users),
      borderColor: 'rgb(20, 184, 166)',
      backgroundColor: 'rgba(20, 184, 166, 0.1)',
      tension: 0.4,
      borderWidth: 2
    })
  }

  return {
    labels,
    datasets
  }
})

const chartOptions = computed(() => ({
  responsive: true,
  maintainAspectRatio: false,
  plugins: {
    legend: {
      display: true,
      position: 'top' as const,
      labels: {
        color: 'rgb(156, 163, 175)'
      }
    },
    tooltip: {
      mode: 'index' as const,
      intersect: false
    }
  },
  scales: {
    x: {
      grid: {
        color: 'rgba(156, 163, 175, 0.1)'
      },
      ticks: {
        color: 'rgb(156, 163, 175)'
      }
    },
    y: {
      beginAtZero: true,
      grid: {
        color: 'rgba(156, 163, 175, 0.1)'
      },
      ticks: {
        color: 'rgb(156, 163, 175)',
        precision: 0
      }
    }
  },
  interaction: {
    mode: 'nearest' as const,
    axis: 'x' as const,
    intersect: false
  }
}))
</script>
