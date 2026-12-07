<template>
  <div class="asset-value-chart">
    <!-- Range selector -->
    <div class="flex items-center justify-between mb-3">
      <h3 class="text-sm font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wide">Value History</h3>
      <div class="flex items-center gap-1">
        <button
          v-for="r in ranges"
          :key="r"
          type="button"
          class="sidebar-item basic3d-light dark:basic3d-dark dashboard-control text-xs py-1 px-2"
          :class="selectedRange === r ? 'statistics-tab-active' : ''"
          @click="changeRange(r)"
        >
          {{ r === 'ALL' ? 'All' : r }}
        </button>
      </div>
    </div>

    <!-- Chart container -->
    <div class="h-48 relative">
      <!-- Loading state -->
      <div v-if="loading" class="absolute inset-0 flex items-center justify-center bg-gray-50 dark:bg-zinc-800 rounded-lg">
        <div class="animate-spin rounded-full h-6 w-6 border-b-2 border-indigo-600"></div>
      </div>

      <!-- No data state -->
      <div v-else-if="chartData.labels.length === 0" class="absolute inset-0 flex items-center justify-center bg-gray-50 dark:bg-zinc-800 rounded-lg">
        <span class="text-sm text-gray-400 dark:text-gray-500">No data available yet - check back later or try a different time range</span>
      </div>
      
      <!-- Chart -->
      <Line v-else :data="lineData" :options="lineOptions" />
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, watch, onMounted } from 'vue'
import { Line } from 'vue-chartjs'
import {
  Chart as ChartJS,
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  Filler,
  Tooltip
} from 'chart.js'
import { useAssetDetail, type AssetTransaction, type AssetChartRange, type AssetValueHistory } from '@/composables/useAssetDetail'
import { useAccounts } from '@/composables/useAccounts'

ChartJS.register(CategoryScale, LinearScale, PointElement, LineElement, Filler, Tooltip)

const props = defineProps<{
  accountId: string
  transactions: AssetTransaction[]
}>()

const { getAssetValueHistory } = useAssetDetail()
const { formatCurrency } = useAccounts()

const ranges: AssetChartRange[] = ['1D', '1W', '1M', '3M', '1Y', 'ALL']
const selectedRange = ref<AssetChartRange>('1M')
const loading = ref(false)
const chartData = ref<AssetValueHistory>({ labels: [], values: [], timestamps: [] })

const loadChartData = async () => {
  loading.value = true
  try {
    chartData.value = await getAssetValueHistory(props.accountId, props.transactions, selectedRange.value)
  } catch (e) {
    console.error('[AssetValueChart] Failed to load data:', e)
    chartData.value = { labels: [], values: [], timestamps: [] }
  } finally {
    loading.value = false
  }
}

const changeRange = (range: AssetChartRange) => {
  selectedRange.value = range
  loadChartData()
}

// Compute gradient color based on performance
const chartColor = computed(() => {
  if (chartData.value.values.length < 2) return '#6366f1' // indigo default
  const first = chartData.value.values[0]
  const last = chartData.value.values[chartData.value.values.length - 1]
  return last >= first ? '#10b981' : '#ef4444' // green if up, red if down
})

const lineData = computed(() => ({
  labels: chartData.value.labels,
  datasets: [
    {
      type: 'line' as const,
      label: 'Value',
      borderColor: chartColor.value,
      backgroundColor: `${chartColor.value}20`,
      fill: true,
      data: chartData.value.values,
      tension: 0.3,
      pointRadius: 0,
      pointHoverRadius: 4,
      pointHoverBackgroundColor: chartColor.value,
      pointHoverBorderColor: chartColor.value,
      pointHoverBorderWidth: 0,
      hitRadius: 8,
      borderWidth: 2
    }
  ]
}))

const lineOptions = computed<any>(() => ({
  responsive: true,
  maintainAspectRatio: false,
  animation: false,
  interaction: {
    mode: 'index',
    intersect: false
  },
  plugins: {
    legend: { display: false },
    tooltip: {
      enabled: true,
      backgroundColor: 'rgba(255, 255, 255, 0.95)',
      titleColor: '#6b7280',
      bodyColor: '#111827',
      borderColor: '#e5e7eb',
      borderWidth: 1,
      padding: 10,
      cornerRadius: 8,
      titleFont: { size: 11, weight: '500' },
      bodyFont: { size: 14, weight: '700' },
      callbacks: {
        label: (ctx: any) => formatCurrency(ctx.parsed.y)
      }
    }
  },
  scales: {
    x: {
      display: true,
      grid: { display: false },
      ticks: {
        maxRotation: 0,
        autoSkip: true,
        maxTicksLimit: 6,
        font: { size: 10 },
        color: '#9ca3af'
      }
    },
    y: {
      display: true,
      position: 'right',
      grid: {
        color: '#f3f4f6',
        drawBorder: false
      },
      ticks: {
        font: { size: 10 },
        color: '#9ca3af',
        callback: (value: number) => {
          if (value >= 1000000) return `${(value / 1000000).toFixed(1)}M`
          if (value >= 1000) return `${(value / 1000).toFixed(1)}K`
          return value.toFixed(0)
        }
      }
    }
  }
}))

// Load data on mount
onMounted(() => {
  loadChartData()
})

// Reload when accountId changes
watch(() => props.accountId, () => {
  loadChartData()
})
</script>

<style scoped>
.asset-value-chart {
  /* Ensure chart container has proper sizing */
}
</style>

