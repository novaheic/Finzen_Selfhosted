<template>
  <div class="bg-white dark:bg-gray-800 rounded-lg shadow p-6">
    <h2 class="text-lg font-semibold text-gray-900 dark:text-white mb-4">
      User Growth Over Time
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
  Legend,
  Filler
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
  Legend,
  Filler
)

interface Props {
  timeRange?: TimeRange
  loading?: boolean
}

const props = defineProps<Props>()

const { growthData, loading: dataLoading } = useAdminMetrics(props.timeRange || 'all')

const loading = computed(() => props.loading || dataLoading.value)

const chartData = computed(() => {
  if (!growthData.value || growthData.value.length === 0) {
    return null
  }

  const labels = growthData.value.map(d => format(new Date(d.date), 'MMM d'))

  // Calculate cumulative values
  let cumulativeSignups = 0
  let cumulativeOnboarding = 0
  let cumulativeActivated = 0

  const signupsData = growthData.value.map(d => {
    cumulativeSignups += d.signups
    return cumulativeSignups
  })

  const onboardingData = growthData.value.map(d => {
    cumulativeOnboarding += d.onboarding_completed
    return cumulativeOnboarding
  })

  const activatedData = growthData.value.map(d => {
    cumulativeActivated += d.activated
    return cumulativeActivated
  })

  return {
    labels,
    datasets: [
      {
        label: 'Total Signups',
        data: signupsData,
        borderColor: 'rgb(59, 130, 246)',
        backgroundColor: 'rgba(59, 130, 246, 0.1)',
        fill: true,
        tension: 0.4
      },
      {
        label: 'Total Onboarding Completed',
        data: onboardingData,
        borderColor: 'rgb(34, 197, 94)',
        backgroundColor: 'rgba(34, 197, 94, 0.1)',
        fill: true,
        tension: 0.4
      },
      {
        label: 'Total Activated (30+ transactions)',
        data: activatedData,
        borderColor: 'rgb(168, 85, 247)',
        backgroundColor: 'rgba(168, 85, 247, 0.1)',
        fill: true,
        tension: 0.4
      }
    ]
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
