<template>
  <div class="bg-white dark:bg-gray-800 rounded-lg shadow p-6">
    <!-- Header with Toggle and Year Selector -->
    <div class="flex items-center justify-between mb-4">
      <h2 class="text-lg font-semibold text-gray-900 dark:text-white">
        {{ viewMode === 'hourly' ? 'Hourly Activity (Last 7 Days)' : 'Daily Activity' }}
      </h2>

      <div class="flex items-center gap-3">
        <!-- View Mode Toggle -->
        <div class="inline-flex rounded-lg border border-gray-300 dark:border-gray-600 p-1 bg-gray-50 dark:bg-gray-700">
          <button
            @click="viewMode = 'hourly'"
            :class="[
              'px-4 py-1.5 text-sm font-medium rounded-md transition-colors',
              viewMode === 'hourly'
                ? 'bg-white dark:bg-gray-600 text-gray-900 dark:text-white shadow-sm'
                : 'text-gray-600 dark:text-gray-300 hover:text-gray-900 dark:hover:text-white'
            ]"
          >
            Hourly
          </button>
          <button
            @click="viewMode = 'daily'"
            :class="[
              'px-4 py-1.5 text-sm font-medium rounded-md transition-colors',
              viewMode === 'daily'
                ? 'bg-white dark:bg-gray-600 text-gray-900 dark:text-white shadow-sm'
                : 'text-gray-600 dark:text-gray-300 hover:text-gray-900 dark:hover:text-white'
            ]"
          >
            Daily
          </button>
        </div>

        <!-- Year Selector (only shown in daily mode) -->
        <select
          v-if="viewMode === 'daily'"
          v-model="selectedYear"
          class="px-3 py-1.5 text-sm border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 text-gray-900 dark:text-white focus:ring-2 focus:ring-blue-500 focus:border-transparent"
        >
          <option v-for="year in availableYears" :key="year" :value="year">
            {{ year }}
          </option>
        </select>
      </div>
    </div>

    <!-- Chart Area -->
    <div v-if="loading" class="h-80 flex items-center justify-center">
      <div class="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600"></div>
    </div>
    <div v-else-if="error" class="h-80 flex items-center justify-center">
      <div class="text-center">
        <p class="text-red-500 font-medium">{{ error }}</p>
        <p class="text-sm text-gray-500 mt-2">
          Make sure you've run the migration: replace_activity_logs_with_aggregates.sql
        </p>
      </div>
    </div>
    <div v-else-if="!chartData" class="h-80 flex items-center justify-center">
      <div class="text-center">
        <p class="text-gray-500">No data available</p>
        <p class="text-sm text-gray-400 mt-2">
          {{ viewMode === 'hourly'
            ? `Data: ${hourlyData?.length || 0} hours`
            : `Data: ${dailyActivityData?.length || 0} days`
          }}
        </p>
      </div>
    </div>
    <div v-else class="h-80">
      <Bar :data="chartData" :options="chartOptions" />
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, watch, onMounted, onUnmounted } from 'vue'
import { Bar } from 'vue-chartjs'
import {
  Chart as ChartJS,
  CategoryScale,
  LinearScale,
  BarElement,
  Title,
  Tooltip,
  Legend
} from 'chart.js'
import { format, isToday, isThisHour } from 'date-fns'
import { useAdminMetrics } from '@/composables/useAdminMetrics'

ChartJS.register(
  CategoryScale,
  LinearScale,
  BarElement,
  Title,
  Tooltip,
  Legend
)

interface Props {
  loading?: boolean
}

const props = defineProps<Props>()

const viewMode = ref<'hourly' | 'daily'>('hourly')
const selectedYear = ref<number>(new Date().getFullYear())

const {
  hourlyData,
  dailyActivityData,
  activityYears,
  loading: dataLoading,
  error,
  fetchHourlyActivity,
  fetchDailyActivity,
  fetchActivityYears
} = useAdminMetrics('7d')

const loading = computed(() => props.loading || dataLoading.value)

const availableYears = computed(() => {
  // If we have years from the database, use those
  if (activityYears.value.length > 0) {
    return activityYears.value
  }
  // Otherwise, default to current year
  return [new Date().getFullYear()]
})

// Fetch available years when component mounts
onMounted(() => {
  void fetchActivityYears()
})

// Auto-refresh data every minute
let refreshInterval: ReturnType<typeof setInterval> | null = null

// Fetch data when switching modes or changing year
watch([viewMode, selectedYear], ([mode, year]) => {
  // Clear existing interval
  if (refreshInterval) {
    clearInterval(refreshInterval)
    refreshInterval = null
  }

  if (mode === 'hourly') {
    // Hourly mode: always auto-refresh (current hour is accumulating)
    refreshInterval = setInterval(() => {
      void fetchHourlyActivity()
    }, 60 * 1000) // Refresh every 1 minute
  } else if (mode === 'daily') {
    void fetchDailyActivity(year)

    // Daily mode: auto-refresh if viewing current year (today is accumulating)
    if (year === new Date().getFullYear()) {
      refreshInterval = setInterval(() => {
        void fetchDailyActivity(year)
      }, 60 * 1000) // Refresh every 1 minute
    }
  }
})

onUnmounted(() => {
  if (refreshInterval) {
    clearInterval(refreshInterval)
  }
})

const chartData = computed(() => {
  if (viewMode.value === 'hourly') {
    if (!hourlyData.value || hourlyData.value.length === 0) {
      return null
    }

    const labels = hourlyData.value.map(d => {
      const date = new Date(d.hour_start)
      return format(date, 'MMM d, ha')
    })

    const data = hourlyData.value.map(d => d.active_users)

    // Color current hour differently to indicate it's live data
    const backgroundColors = hourlyData.value.map(d => {
      const date = new Date(d.hour_start)
      return isThisHour(date)
        ? 'rgba(16, 185, 129, 0.8)' // Green for current hour (live)
        : 'rgba(59, 130, 246, 0.7)' // Blue for historical
    })

    const borderColors = hourlyData.value.map(d => {
      const date = new Date(d.hour_start)
      return isThisHour(date)
        ? 'rgb(16, 185, 129)' // Green for current hour (live)
        : 'rgb(59, 130, 246)' // Blue for historical
    })

    return {
      labels,
      datasets: [
        {
          label: 'Active Users',
          data,
          backgroundColor: backgroundColors,
          borderColor: borderColors,
          borderWidth: 1
        }
      ]
    }
  } else {
    // Daily mode
    if (!dailyActivityData.value || dailyActivityData.value.length === 0) {
      return null
    }

    const labels = dailyActivityData.value.map(d => {
      const date = new Date(d.date)
      return format(date, 'MMM d')
    })

    const data = dailyActivityData.value.map(d => d.active_users)

    // Color today's bar differently to indicate it's live data
    const backgroundColors = dailyActivityData.value.map(d => {
      const date = new Date(d.date)
      return isToday(date)
        ? 'rgba(59, 130, 246, 0.8)' // Blue for today (live)
        : 'rgba(16, 185, 129, 0.7)' // Green for historical
    })

    const borderColors = dailyActivityData.value.map(d => {
      const date = new Date(d.date)
      return isToday(date)
        ? 'rgb(59, 130, 246)' // Blue for today (live)
        : 'rgb(16, 185, 129)' // Green for historical
    })

    return {
      labels,
      datasets: [
        {
          label: 'Active Users',
          data,
          backgroundColor: backgroundColors,
          borderColor: borderColors,
          borderWidth: 1
        }
      ]
    }
  }
})

const chartOptions = computed(() => ({
  responsive: true,
  maintainAspectRatio: false,
  plugins: {
    legend: {
      display: false
    },
    tooltip: {
      mode: 'index' as const,
      intersect: false,
      callbacks: {
        title: (context: any) => {
          if (context[0]) {
            const index = context[0].dataIndex
            if (viewMode.value === 'hourly') {
              const hourStart = new Date(hourlyData.value[index].hour_start)
              const hourStr = format(hourStart, 'EEEE, MMMM d, yyyy - h:00 a')
              return isThisHour(hourStart) ? `${hourStr} (Live - updates every 1 min)` : hourStr
            } else {
              const date = new Date(dailyActivityData.value[index].date)
              const dateStr = format(date, 'EEEE, MMMM d, yyyy')
              return isToday(date) ? `${dateStr} (Live - updates every 1 min)` : dateStr
            }
          }
          return ''
        },
        label: (context: any) => {
          return `Active Users: ${context.parsed.y}`
        }
      }
    }
  },
  scales: {
    x: {
      grid: {
        color: 'rgba(156, 163, 175, 0.1)'
      },
      ticks: {
        color: 'rgb(156, 163, 175)',
        maxRotation: 45,
        minRotation: 45,
        autoSkip: true,
        maxTicksLimit: viewMode.value === 'hourly' ? 24 : 30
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
