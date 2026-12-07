<template>
  <div class="bg-white dark:bg-gray-800 rounded-lg shadow p-6">
    <div class="flex items-center justify-between mb-6">
      <div>
        <h2 class="text-lg font-semibold text-gray-900 dark:text-white">
          User Retention & Churn
        </h2>
        <p class="text-sm text-gray-600 dark:text-gray-400 mt-1">
          Track active, at-risk, and churned users over time
        </p>
      </div>

      <!-- Time Range Selector -->
      <div class="flex gap-2">
        <button
          v-for="range in timeRanges"
          :key="range.value"
          @click="$emit('update:timeRange', range.value)"
          :class="[
            'px-3 py-1.5 text-sm font-medium rounded-lg transition-colors',
            selectedRange === range.value
              ? 'bg-blue-600 text-white'
              : 'bg-gray-100 dark:bg-gray-800 text-gray-700 dark:text-gray-300 hover:bg-gray-200 dark:hover:bg-gray-700'
          ]"
        >
          {{ range.label }}
        </button>
      </div>
    </div>

    <div v-if="loading" class="h-80 flex items-center justify-center">
      <div class="text-gray-500 dark:text-gray-400">Loading retention data...</div>
    </div>

    <div v-else-if="hasData" class="h-80">
      <Line :data="chartData" :options="chartOptions" />
    </div>

    <div v-else class="h-80 flex items-center justify-center">
      <div class="text-gray-500 dark:text-gray-400">No retention data available</div>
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
  retentionData: Array<{
    date: string
    active_7d_count: number
    at_risk_count: number
    churned_count: number
    total_users: number
  }>
  selectedRange: string
  loading?: boolean
}

const props = defineProps<Props>()

defineEmits<{
  'update:timeRange': [value: string]
}>()

const timeRanges = [
  { label: '7D', value: '7' },
  { label: '30D', value: '30' },
  { label: '1Y', value: '365' },
  { label: 'All', value: 'all' }
]

const hasData = computed(() => props.retentionData.length > 0)

const chartData = computed(() => {
  const labels = props.retentionData.map(d => {
    const date = new Date(d.date)
    return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
  })

  return {
    labels,
    datasets: [
      {
        label: 'Active (7D)',
        data: props.retentionData.map(d => d.active_7d_count),
        borderColor: 'rgb(34, 197, 94)',
        backgroundColor: 'rgba(34, 197, 94, 0.1)',
        tension: 0.4,
        fill: true
      },
      {
        label: 'At Risk',
        data: props.retentionData.map(d => d.at_risk_count),
        borderColor: 'rgb(251, 146, 60)',
        backgroundColor: 'rgba(251, 146, 60, 0.1)',
        tension: 0.4,
        fill: true
      },
      {
        label: 'Churned',
        data: props.retentionData.map(d => d.churned_count),
        borderColor: 'rgb(239, 68, 68)',
        backgroundColor: 'rgba(239, 68, 68, 0.1)',
        tension: 0.4,
        fill: true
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
        usePointStyle: true,
        padding: 15,
        color: 'rgb(107, 114, 128)'
      }
    },
    tooltip: {
      mode: 'index' as const,
      intersect: false,
      callbacks: {
        label: (context: any) => {
          return `${context.dataset.label}: ${context.parsed.y} users`
        }
      }
    }
  },
  scales: {
    x: {
      grid: {
        display: false
      },
      ticks: {
        color: 'rgb(107, 114, 128)'
      }
    },
    y: {
      beginAtZero: true,
      ticks: {
        color: 'rgb(107, 114, 128)',
        callback: (value: any) => Math.floor(value)
      },
      grid: {
        color: 'rgba(107, 114, 128, 0.1)'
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
