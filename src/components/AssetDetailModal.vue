<template>
  <div class="fixed inset-0 flex items-center justify-center bg-[#E9E9E9]/80 dark:bg-[#121212]/80 backdrop-blur-sm z-[100] p-4" @click.self="$emit('close')">
    <div class="relative bg-[#ECECEC] dark:bg-[#1B1B1B] rounded-lg shadow-lg w-full max-w-4xl max-h-[90vh] flex flex-col font-montserrat">
      <!-- Close button (top right) -->
      <button
        @click="$emit('close')"
        class="absolute top-4 right-4 text-gray-400 hover:text-gray-600 dark:hover:text-gray-300 p-1 z-10"
      >
        <svg class="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12"/>
        </svg>
      </button>

      <!-- Loading state -->
      <div v-if="loading" class="flex items-center justify-center py-24">
        <div class="animate-spin rounded-full h-8 w-8 border-b-2 border-indigo-600"></div>
      </div>

      <!-- Error state -->
      <div v-else-if="error" class="text-center py-24 text-red-500">
        {{ error }}
      </div>

      <!-- Main Content - Two Column Layout -->
      <div v-else-if="summary" class="flex flex-col flex-1 min-h-0 max-[700px]:overflow-y-auto max-[700px]:min-h-0">
        <!-- Asset Name & Symbol Header - Always at top -->
        <div class="p-6 max-[700px]:p-4 pb-4 border-b border-gray-300 dark:border-zinc-700">
          <div class="flex items-center gap-2 flex-wrap">
            <h2 class="text-2xl max-[700px]:text-xl font-bold text-gray-900 dark:text-gray-100">{{ summary.name }}</h2>
            <span 
              class="inline-flex items-center px-2.5 py-0.5 rounded-full text-sm max-[700px]:text-xs font-semibold"
              :style="getTagStyle(summary.assetType)"
            >
              {{ formatSymbolTag(summary) }}
            </span>
          </div>
        </div>

        <!-- Content Row - Two Column Layout -->
        <div class="flex flex-1 min-h-0 max-[700px]:flex-col max-[700px]:flex-none">
          <!-- Left Column (1/3) - Transactions -->
          <div class="w-1/3 max-[700px]:w-full max-[700px]:order-2 border-r max-[700px]:border-r-0 max-[700px]:border-t border-gray-300 dark:border-zinc-700 flex flex-col">
            <!-- Transaction History - Scrollable with left scrollbar -->
            <div class="flex-1 overflow-y-auto px-4 max-[700px]:px-4 pb-4 scrollbar-left max-[700px]:overflow-y-visible max-[700px]:flex-none">
            <div v-if="transactions.length === 0" class="text-center py-8 text-gray-500 dark:text-gray-400">
              No transactions found
            </div>
            
            <div v-else class="space-y-2">
              <div 
                v-for="tx in transactions" 
                :key="tx.id"
                class="bg-[#E8E8E8] dark:bg-[#171717] rounded-lg p-2.5"
              >
                <!-- Row 1: Date & Type -->
                <div class="flex justify-between items-center mb-1.5">
                  <span class="text-xs text-gray-600 dark:text-gray-400">{{ formatDateCompact(tx) }}</span>
                  <span 
                    class="text-sm font-bold"
                    :class="tx.type === 'buy' || tx.type === 'transfer_in' ? 'text-[#2BCBBA]' : 'text-[#EB3B5A]'"
                  >
                    {{ tx.type === 'buy' || tx.type === 'transfer_in' ? 'BUY' : 'SELL' }}
                  </span>
                </div>
                <!-- Row 2: Received -->
                <div class="flex justify-between items-center text-xs">
                  <span class="text-gray-500 dark:text-gray-500">{{ tx.type === 'buy' || tx.type === 'transfer_in' ? 'Received' : 'Sold' }}</span>
                  <span class="text-gray-800 dark:text-gray-200 font-medium">
                    {{ tx.type === 'buy' || tx.type === 'transfer_in' ? '+' : '-' }} {{ formatTransactionQuantity(tx.quantity, summary) }}
                  </span>
                </div>
                <!-- Row 3: Spent/Received -->
                <div class="flex justify-between items-center text-xs">
                  <span class="text-gray-500 dark:text-gray-500">{{ tx.type === 'buy' || tx.type === 'transfer_in' ? 'Spent' : 'Received' }}</span>
                  <span class="text-gray-800 dark:text-gray-200 font-medium">
                    {{ tx.type === 'buy' || tx.type === 'transfer_in' ? '-' : '+' }} {{ formatCurrency(tx.totalFiat) }}
                  </span>
                </div>
                <!-- Row 4: Price -->
                <div class="flex justify-between items-center text-xs">
                  <span class="text-gray-500 dark:text-gray-500">Price</span>
                  <span class="text-gray-800 dark:text-gray-200 font-medium">{{ formatCurrency(tx.pricePerUnit) }}</span>
                </div>
              </div>
            </div>
          </div>
        </div>

        <!-- Right Column (2/3) - Metrics + Returns + Chart -->
        <div class="w-2/3 max-[700px]:w-full max-[700px]:order-1 flex flex-col p-6 max-[765px]:p-4">
          <!-- Metrics Grid (3 cols x 2 rows) -->
          <div class="grid grid-cols-3 gap-4 max-[765px]:gap-2 mb-6 max-[765px]:mb-4">
            <!-- Row 1 -->
            <div class="text-center">
              <div class="text-xs max-[765px]:text-[10px] text-gray-500 dark:text-gray-400 uppercase tracking-wide mb-1">Price</div>
              <div class="text-lg max-[765px]:text-sm font-semibold text-gray-900 dark:text-gray-100">{{ formatCurrency(summary.currentPricePerUnit) }}</div>
            </div>
            <div class="text-center">
              <div class="text-xs max-[765px]:text-[10px] text-gray-500 dark:text-gray-400 uppercase tracking-wide mb-1">Holdings</div>
              <div class="text-lg max-[765px]:text-sm font-semibold text-gray-900 dark:text-gray-100">{{ formatQuantity(summary.quantity) }}</div>
            </div>
            <div class="text-center">
              <div class="text-xs max-[765px]:text-[10px] text-gray-500 dark:text-gray-400 uppercase tracking-wide mb-1">Value</div>
              <div class="text-lg max-[765px]:text-sm font-semibold text-gray-900 dark:text-gray-100">{{ formatCurrency(summary.currentValue) }}</div>
            </div>
            <!-- Row 2 -->
            <div class="text-center">
              <div class="text-xs max-[765px]:text-[10px] text-gray-500 dark:text-gray-400 uppercase tracking-wide mb-1">Invested</div>
              <div class="text-lg max-[765px]:text-sm font-semibold text-gray-900 dark:text-gray-100">{{ formatCurrency(totalInvested) }}</div>
            </div>
            <div class="text-center">
              <div class="text-xs max-[765px]:text-[10px] text-gray-500 dark:text-gray-400 uppercase tracking-wide mb-1">Withdrawn</div>
              <div class="text-lg max-[765px]:text-sm font-semibold text-gray-900 dark:text-gray-100">{{ formatCurrency(totalWithdrawn) }}</div>
            </div>
            <div class="text-center">
              <div class="text-xs max-[765px]:text-[10px] text-gray-500 dark:text-gray-400 uppercase tracking-wide mb-1">Unrealized P/L</div>
              <div class="text-lg max-[765px]:text-sm font-semibold text-gray-900 dark:text-gray-100">
                {{ unrealizedPnl >= 0 ? '+' : '' }}{{ formatCurrency(unrealizedPnl) }}
              </div>
            </div>
          </div>

          <!-- Returns Row -->
          <div class="flex items-center justify-between mb-6 max-[765px]:mb-4 py-4 max-[765px]:py-3 pl-8 max-[765px]:pl-4 border-t border-b border-gray-300 dark:border-zinc-700">
            <span class="text-2xl max-[765px]:text-lg font-bold text-gray-900 dark:text-gray-100">Returns :</span>
            <div class="text-right">
              <!-- Percentage indicator above -->
              <div 
                class="text-sm max-[765px]:text-xs font-semibold mb-0.5"
                :class="totalReturns >= 0 ? 'text-[#2BCBBA]' : 'text-[#EB3B5A]'"
              >
                {{ totalReturns >= 0 ? '+' : '' }}{{ (getReturnsPercentage() * 100).toFixed(2) }}%
              </div>
              <!-- Amount in fiat -->
              <div 
                class="text-3xl max-[765px]:text-xl font-bold"
                :class="totalReturns >= 0 ? 'text-[#2BCBBA]' : 'text-[#EB3B5A]'"
              >
                {{ totalReturns >= 0 ? '+' : '' }}{{ formatCurrency(Math.abs(totalReturns)) }}{{ totalReturns < 0 ? '' : '' }}
              </div>
            </div>
          </div>

          <!-- Performance Chart Section -->
          <div class="flex-1 min-h-0 flex flex-col max-[765px]:min-h-[150px]">
            <!-- Chart Header with Select3D dropdown -->
            <div class="flex items-center justify-end mb-2 max-[765px]:mb-1">
              <Select3D
                :model-value="chartRange"
                :options="chartRangeOptions"
                class="max-[765px]:text-[10px]"
                @update:model-value="(v) => chartRange = v"
              />
            </div>

            <!-- Chart Container -->
            <div class="flex-1 min-h-[200px] max-[765px]:min-h-[120px] relative">
              <!-- Loading state for chart -->
              <div v-if="chartLoading" class="absolute inset-0 flex items-center justify-center bg-gray-50 dark:bg-zinc-800 rounded-lg">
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
        </div>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, onMounted, onBeforeUnmount, watch, nextTick } from 'vue'

// Mobile detection for responsive chart sizing
const windowWidth = ref(window.innerWidth)
const updateWindowWidth = () => {
  windowWidth.value = window.innerWidth
}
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
import { useAssetDetail, type AssetTransaction, type AssetSummary, type AssetChartRange, type AssetValueHistory } from '@/composables/useAssetDetail'
import { useAccounts } from '@/composables/useAccounts'
import { usePortfolioMetrics } from '@/composables/usePortfolioMetrics'
import { storeToRefs } from 'pinia'
import { useRealtimeStore } from '@/stores/realtime'
import Select3D from '@/components/Select3D.vue'

ChartJS.register(CategoryScale, LinearScale, PointElement, LineElement, Filler, Tooltip)

// External tooltip handler for frosted glass effect (matching real-time chart)
let tooltipEl: HTMLDivElement | null = null

const getOrCreateTooltip = (chart: any): HTMLDivElement => {
  let el = chart.canvas.parentNode.querySelector('#asset-detail-tooltip')

  if (!el) {
    el = document.createElement('div')
    el.id = 'asset-detail-tooltip'
    el.style.pointerEvents = 'none'
    el.style.position = 'absolute'
    el.style.transition = 'all .15s ease'
    el.style.zIndex = '100'
    
    const inner = document.createElement('div')
    inner.id = 'asset-detail-tooltip-inner'
    el.appendChild(inner)
    chart.canvas.parentNode.appendChild(el)
  }

  tooltipEl = el
  return el
}

const externalTooltipHandler = (context: any) => {
  const { chart, tooltip } = context
  const el = getOrCreateTooltip(chart)

  // Hide if no tooltip
  if (tooltip.opacity === 0) {
    el.style.opacity = '0'
    return
  }

  // Set content
  if (tooltip.body) {
    const bodyLines = tooltip.body.map((b: any) => b.lines)

    const inner = el.querySelector('#asset-detail-tooltip-inner') as HTMLElement
    if (inner) {
      const isDark = document.documentElement.classList.contains('dark')
      
      // Frosted glass styling
      inner.style.cssText = `
        padding: 12px 16px;
        border-radius: 10px;
        text-align: center;
        font-family: Montserrat, sans-serif;
        backdrop-filter: blur(5px);
        -webkit-backdrop-filter: blur(5px);
        ${isDark 
          ? `background: rgba(40, 40, 40, 0.15);
             box-shadow: 0 0 4.2px 0 rgba(255, 255, 255, 0.15);
             border: 1px solid rgba(255, 255, 255, 0.1);`
          : `background: rgba(236, 236, 236, 0.01);
             box-shadow: 0 0 4.2px 0 rgba(0, 0, 0, 0.25);
             border: 1px solid rgba(255, 255, 255, 0.3);`
        }
      `
      
      // Format tooltip title based on chartRange using raw timestamp
      let formattedTitle = ''
      if (tooltip.dataPoints && tooltip.dataPoints.length > 0) {
        const dataIndex = tooltip.dataPoints[0].dataIndex
        const timestamp = chartData.value.timestamps[dataIndex]
        if (timestamp) {
          const date = new Date(timestamp)
          const day = String(date.getDate()).padStart(2, '0')
          const month = String(date.getMonth() + 1).padStart(2, '0')
          const year = date.getFullYear()
          const hours = String(date.getHours()).padStart(2, '0')
          const minutes = String(date.getMinutes()).padStart(2, '0')
          
          // Format based on range:
          // 1H-1M: DD.MM HH:MM
          // 3M-ALL: DD.MM.YYYY
          if (chartRange.value === '1H' || chartRange.value === '1D' || chartRange.value === '1W' || chartRange.value === '1M') {
            formattedTitle = `${day}.${month} ${hours}:${minutes}`
          } else {
            // 3M, 6M, 1Y, ALL
            formattedTitle = `${day}.${month}.${year}`
          }
        }
      }
      
      // Clear existing content
      inner.innerHTML = ''

      // Add title if available
      if (formattedTitle) {
        const titleDiv = document.createElement('div')
        titleDiv.textContent = formattedTitle
        titleDiv.style.fontSize = '11px'
        titleDiv.style.fontWeight = '500'
        titleDiv.style.color = isDark ? '#a1a1aa' : '#6b7280'
        titleDiv.style.marginBottom = '4px'
        inner.appendChild(titleDiv)
      }

      // Add body lines
      bodyLines.forEach((body: string[]) => {
        body.forEach((line: string) => {
          const bodyDiv = document.createElement('div')
          bodyDiv.textContent = line
          bodyDiv.style.fontSize = '14px'
          bodyDiv.style.fontWeight = '700'
          bodyDiv.style.color = isDark ? '#f4f4f5' : '#111827'
          inner.appendChild(bodyDiv)
        })
      })

      // Add change indicator comparing to total invested (cost basis)
      // This matches the sidebar P/L calculation
      const baselineValue = totalInvested.value > 0 ? totalInvested.value : null
      if (baselineValue != null && typeof baselineValue === 'number' && isFinite(baselineValue) &&
          tooltip.dataPoints && tooltip.dataPoints.length > 0) {
        const currentValue = tooltip.dataPoints[0].parsed?.y
        if (typeof currentValue === 'number' && isFinite(currentValue) && baselineValue !== 0) {
          const changeAbs = currentValue - baselineValue
          const changePct = (changeAbs / baselineValue) * 100
          const isPositive = changeAbs >= 0
          const changeColor = isPositive ? '#2BCBBA' : '#EB3B5A'

          const changeDiv = document.createElement('div')
          changeDiv.style.fontSize = '11px'
          changeDiv.style.fontWeight = '600'
          changeDiv.style.marginTop = '6px'
          changeDiv.style.paddingTop = '6px'
          changeDiv.style.borderTop = `1px solid ${isDark ? 'rgba(255, 255, 255, 0.1)' : 'rgba(0, 0, 0, 0.1)'}`
          changeDiv.style.display = 'flex'
          changeDiv.style.alignItems = 'center'
          changeDiv.style.justifyContent = 'center'
          changeDiv.style.gap = '6px'

          const arrowSpan = document.createElement('span')
          arrowSpan.textContent = isPositive ? '▲' : '▼'
          arrowSpan.style.color = changeColor
          changeDiv.appendChild(arrowSpan)

          const valueSpan = document.createElement('span')
          valueSpan.textContent = formatCurrency(Math.abs(changeAbs))
          valueSpan.style.color = changeColor
          changeDiv.appendChild(valueSpan)

          const percentSpan = document.createElement('span')
          percentSpan.textContent = `(${changePct >= 0 ? '+' : ''}${changePct.toFixed(2)}%)`
          percentSpan.style.color = isDark ? '#9ca3af' : '#6b7280'
          changeDiv.appendChild(percentSpan)

          inner.appendChild(changeDiv)
        }
      }
    }
  }

  // Position tooltip above the data point
  const { offsetLeft: positionX, offsetTop: positionY } = chart.canvas
  const chartArea = chart.chartArea
  const chartRight = positionX + chartArea.right
  
  el.style.opacity = '1'
  el.style.left = positionX + tooltip.caretX + 'px'
  el.style.top = positionY + tooltip.caretY + 'px'
  el.style.transform = 'translate(-50%, calc(-100% - 15px))'
  
  // Adjust if tooltip would go beyond chart area
  const tooltipRect = el.getBoundingClientRect()
  const tooltipCenterX = positionX + tooltip.caretX
  const tooltipRightEdge = tooltipCenterX + (tooltipRect.width / 2)
  const tooltipLeftEdge = tooltipCenterX - (tooltipRect.width / 2)
  const chartLeft = positionX + chartArea.left
  
  if (tooltipRightEdge > chartRight) {
    el.style.transform = 'translate(-100%, calc(-100% - 15px))'
    el.style.left = (positionX + tooltip.caretX + 10) + 'px'
  } else if (tooltipLeftEdge < chartLeft) {
    el.style.transform = 'translate(0%, calc(-100% - 15px))'
    el.style.left = (positionX + tooltip.caretX - 10) + 'px'
  }
}

// Cleanup tooltip on unmount
onBeforeUnmount(() => {
  window.removeEventListener('resize', updateWindowWidth)
  if (tooltipEl?.parentNode) {
    tooltipEl.parentNode.removeChild(tooltipEl)
  }
  tooltipEl = null
})

const props = defineProps<{
  accountId: string
}>()

defineEmits<{
  close: []
}>()

const { formatCurrency, accounts } = useAccounts()
const { loading, error, getAssetTransactions, getAssetSummary, getAssetValueHistory } = useAssetDetail()

// Get reactive portfolio metrics to watch for updates
const portfolio = usePortfolioMetrics()

// Get reactive cache version from realtime store to watch for price updates
const realtimeStore = useRealtimeStore()
const { _cacheVersion } = storeToRefs(realtimeStore)

const summary = ref<AssetSummary | null>(null)
const transactions = ref<AssetTransaction[]>([])

// Chart state
const chartRange = ref<AssetChartRange>('3M')
const chartRangeOptions = [
  { label: '1H', value: '1H' },
  { label: '24H', value: '1D' },
  { label: '1W', value: '1W' },
  { label: '1M', value: '1M' },
  { label: '3M', value: '3M' },
  { label: '6M', value: '6M' },
  { label: '1Y', value: '1Y' },
  { label: 'All', value: 'ALL' }
]
const chartLoading = ref(false)
const chartData = ref<AssetValueHistory>({ labels: [], values: [], timestamps: [] })

// Computed values for metrics
const totalInvested = computed(() => {
  return transactions.value
    .filter(tx => tx.type === 'buy' || tx.type === 'transfer_in')
    .reduce((sum, tx) => sum + tx.totalFiat, 0)
})

const totalWithdrawn = computed(() => {
  return transactions.value
    .filter(tx => tx.type === 'sell' || tx.type === 'transfer_out')
    .reduce((sum, tx) => sum + tx.totalFiat, 0)
})

// Unrealized P/L = Current Value - Net Investment (Invested - Withdrawn)
const unrealizedPnl = computed(() => {
  if (!summary.value) return 0
  const netInvestment = totalInvested.value - totalWithdrawn.value
  return summary.value.currentValue - netInvestment
})

const totalReturns = computed(() => {
  // Returns = Current Value - Net Investment (Invested - Withdrawn)
  // This is the same as: Unrealized P/L + Withdrawn
  if (!summary.value) return 0
  return summary.value.currentValue - (totalInvested.value - totalWithdrawn.value)
})

// Returns percentage based on net investment (invested - withdrawn)
const getReturnsPercentage = (): number => {
  if (!summary.value) return 0
  const netInvestment = totalInvested.value - totalWithdrawn.value
  if (netInvestment === 0) return 0
  return totalReturns.value / netInvestment
}

const formatQuantity = (qty: number): string => {
  if (qty === 0) return '0'
  if (qty >= 1000) return qty.toLocaleString('en-US', { maximumFractionDigits: 2 })
  if (qty >= 1) return qty.toFixed(4)
  return qty.toFixed(8)
}

const formatDateCompact = (tx: AssetTransaction): string => {
  // Use the user-selected transaction date (noon avoids TZ midnight shift)
  const date = new Date(tx.date + 'T12:00:00')
  const day = String(date.getDate()).padStart(2, '0')
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const year = date.getFullYear()
  return `${day}.${month}.${year}`
}

// Format the symbol tag based on asset type
const formatSymbolTag = (summary: AssetSummary): string => {
  // Get account data to access currency_code for crypto
  const accountData = accounts.value.find(a => a.id === summary.accountId)
  
  switch (summary.assetType) {
    case 'crypto':
      // For crypto: use currency_code (ticker like ETH) instead of asset_symbol (CoinGecko ID like ethereum)
      const cryptoTicker = accountData?.currency_code || summary.symbol
      return cryptoTicker.toUpperCase()
    case 'stocks':
      // For stocks: show ticker (AAPL, TSLA, etc.)
      return summary.symbol
    case 'forex':
      // For forex: show currency code
      return summary.symbol
    case 'commodities':
      // For commodities: show metal name + (g) for grams
      // Symbol is usually the ticker like XAU, XAG
      // Map common commodity tickers to friendly names
      const commodityNames: Record<string, string> = {
        'XAU': 'Gold',
        'XAG': 'Silver',
        'XPT': 'Platinum',
        'XPD': 'Palladium'
      }
      const metalName = commodityNames[summary.symbol.toUpperCase()] || summary.symbol
      return `${metalName} (g)`
    default:
      return summary.symbol
  }
}

// Get tag style colors based on asset type (matching sidebar progress bar colors)
const getTagStyle = (assetType: string): Record<string, string> => {
  const isDark = document.documentElement.classList.contains('dark')
  
  // Asset class colors matching PortfolioAssetsSidebar
  const colors: Record<string, { bg: string; bgDark: string; text: string; textDark: string }> = {
    stocks: { bg: '#8854D020', bgDark: '#8854D040', text: '#8854D0', textDark: '#A879E6' },
    crypto: { bg: '#FA823120', bgDark: '#FA823140', text: '#FA8231', textDark: '#FFB380' },
    commodities: { bg: '#4b658420', bgDark: '#4b658440', text: '#4b6584', textDark: '#8BA3BF' },
    forex: { bg: '#45AAF220', bgDark: '#45AAF240', text: '#45AAF2', textDark: '#7DC4F5' }
  }
  
  const colorSet = colors[assetType] || { bg: '#6b728020', bgDark: '#6b728040', text: '#6b7280', textDark: '#9CA3AF' }
  
  return {
    backgroundColor: isDark ? colorSet.bgDark : colorSet.bg,
    color: isDark ? colorSet.textDark : colorSet.text
  }
}

// Format transaction quantity with appropriate unit based on asset type
const formatTransactionQuantity = (qty: number, summary: AssetSummary): string => {
  // Helper to format and clean trailing zeros
  const formatAndClean = (value: number, decimals: number): string => {
    return value.toFixed(decimals).replace(/\.?0+$/, '')
  }
  
  // Get account data to access currency_code for crypto
  const accountData = accounts.value.find(a => a.id === summary.accountId)
  
  switch (summary.assetType) {
    case 'crypto':
      // For crypto: use currency_code (ticker like ETH) instead of asset_symbol (CoinGecko ID like ethereum)
      const cryptoTicker = accountData?.currency_code || summary.symbol
      return `${formatAndClean(qty, 8)} ${cryptoTicker.toUpperCase()}`
    case 'stocks':
      // For stocks: clean quantity + ticker
      return `${formatAndClean(qty, 4)} ${summary.symbol}`
    case 'forex':
      // For forex: clean quantity + currency code
      return `${formatAndClean(qty, 2)} ${summary.symbol}`
    case 'commodities':
      // For commodities: just show "g" for grams
      return `${formatAndClean(qty, 4)} g`
    default:
      return `${formatAndClean(qty, 4)} ${summary.symbol}`
  }
}

// Chart data and options
const chartColor = computed(() => {
  if (chartData.value.values.length < 2) return '#45AAF2' // Default blue
  const first = chartData.value.values[0]
  const last = chartData.value.values[chartData.value.values.length - 1]
  // Flat line (< 0.1% change) → neutral grey
  if (first > 0 && Math.abs(last - first) / first < 0.001) return '#9CA3AF'
  return last >= first ? '#2BCBBA' : '#EB3B5A' // Green if up, red if down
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

const lineOptions = computed<any>(() => {
  const isDark = document.documentElement.classList.contains('dark')
  return {
    responsive: true,
    maintainAspectRatio: false,
    animation: false,
    interaction: {
      mode: 'index',
      intersect: false
    },
    plugins: {
      legend: { display: false },
      customGridLines: false, // Disable the global custom grid plugin
      tooltip: {
        enabled: false,
        external: externalTooltipHandler,
        callbacks: {
          label: (ctx: any) => formatCurrency(ctx.parsed.y)
        }
      }
    },
    scales: {
      x: {
        display: true,
        border: { display: false },
        grid: { display: false },
        ticks: {
          maxRotation: 0,
          autoSkip: true,
          maxTicksLimit: windowWidth.value <= 765 ? 4 : 6,
          font: { 
            size: windowWidth.value <= 765 ? 9 : 10, 
            family: 'Montserrat' 
          },
          color: isDark ? '#71717a' : '#9ca3af'
        }
      },
      y: {
        display: true,
        position: 'right',
        border: { display: false },
        grid: {
          color: isDark ? 'rgba(255, 255, 255, 0.06)' : 'rgba(0, 0, 0, 0.06)',
          drawBorder: false,
          lineWidth: 1
        },
        ticks: {
          font: { 
            size: windowWidth.value <= 765 ? 9 : 10, 
            family: 'Montserrat' 
          },
          color: isDark ? '#71717a' : '#9ca3af',
          callback: (value: number) => {
            if (value >= 1000000) return `${(value / 1000000).toFixed(1)}M`
            if (value >= 1000) return `${(value / 1000).toFixed(1)}k`
            return value.toFixed(0)
          }
        }
      }
    }
  }
})

const loadChartData = async () => {
  if (!props.accountId) return
  chartLoading.value = true
  try {
    chartData.value = await getAssetValueHistory(props.accountId, transactions.value, chartRange.value)
  } catch (e) {
    console.error('[AssetDetailModal] Failed to load chart data:', e)
    chartData.value = { labels: [], values: [], timestamps: [] }
  } finally {
    chartLoading.value = false
  }
}

const updateSummary = () => {
  // Update summary from reactive sidebar groups (this will pick up latest values)
  if (props.accountId && transactions.value.length > 0) {
    summary.value = getAssetSummary(props.accountId, transactions.value)
  }
}

const updateChartLastPoint = () => {
  // Update the last data point in the chart with the current live value
  if (!summary.value || !chartData.value.values.length) return
  
  const now = new Date()
  const nowTimestamp = now.getTime()
  const currentValue = summary.value.currentValue
  
  if (currentValue <= 0) return // Skip if no valid value
  
  // Get the resolution to format the label correctly
  const resolution = getResolutionForRange(chartRange.value)
  
  // Format label for "now" based on resolution
  let nowLabel: string
  switch (resolution) {
    case '1m':
    case '10m':
      nowLabel = now.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' })
      break
    case '1h':
      nowLabel = now.toLocaleDateString('en-US', { weekday: 'short', hour: '2-digit' })
      break
    case '4h':
      nowLabel = now.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
      break
    case '1d':
    case '1w':
    default:
      nowLabel = now.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: '2-digit' })
  }
  
  // Check if the last point is a "now" point (within last 5 minutes) or if we need to append
  const lastTimestamp = chartData.value.timestamps.length > 0 
    ? chartData.value.timestamps[chartData.value.timestamps.length - 1] 
    : 0
  
  const fiveMinutesAgo = nowTimestamp - (5 * 60 * 1000)
  const isLastPointRecent = lastTimestamp >= fiveMinutesAgo
  
  // Create new array references to trigger Vue reactivity and Chart.js update
  if (isLastPointRecent && chartData.value.values.length > 0) {
    // Update the existing last point by creating new arrays
    const newValues = [...chartData.value.values]
    const newLabels = [...chartData.value.labels]
    const newTimestamps = [...chartData.value.timestamps]
    
    const lastIndex = newValues.length - 1
    newValues[lastIndex] = currentValue
    newLabels[lastIndex] = nowLabel
    newTimestamps[lastIndex] = nowTimestamp
    
    chartData.value = {
      labels: newLabels,
      values: newValues,
      timestamps: newTimestamps
    }
  } else if (lastTimestamp < nowTimestamp) {
    // Append a new "now" point if the last point is older
    chartData.value = {
      labels: [...chartData.value.labels, nowLabel],
      values: [...chartData.value.values, currentValue],
      timestamps: [...chartData.value.timestamps, nowTimestamp]
    }
  }
}

// Helper to get resolution for chart range (matching useAssetDetail logic)
const getResolutionForRange = (range: AssetChartRange): string => {
  switch (range) {
    case '1H':
      return '1m'
    case '1D':
      return '10m'
    case '1W':
      return '1h'
    case '1M':
      return '4h'
    case '3M':
    case '6M':
    case '1Y':
    case 'ALL':
    default:
      return '1d'
  }
}

const loadData = async () => {
  // Fetch transactions first (needed for avg cost calculation)
  const txs = await getAssetTransactions(props.accountId)
  transactions.value = txs
  
  // Get summary with transactions (for avg cost calculation)
  updateSummary()
  
  // Load chart data
  await loadChartData()
}

onMounted(() => {
  loadData()
  window.addEventListener('resize', updateWindowWidth)
})

// Reload if accountId changes
watch(() => props.accountId, () => {
  loadData()
})

// Watch sidebar groups for updates (when portfolio refreshes)
// This ensures modal stays in sync with portfolio tab updates
watch(() => portfolio.sidebarGroups.value, async () => {
  updateSummary()
  // Also update the chart's last data point with the new current value
  // Use nextTick to ensure Vue processes the reactivity change before Chart.js updates
  await nextTick()
  updateChartLastPoint()
}, { deep: true })

// Reload chart when range changes
watch(chartRange, () => {
  loadChartData()
})

// Watch for cache invalidation (when prices are refreshed)
// Only update the last point - historical points are already correct
watch(_cacheVersion, async () => {
  if (props.accountId && summary.value) {
    // Update summary to get latest current value
    updateSummary()
    // Update only the last chart point with new current value
    await nextTick()
    updateChartLastPoint()
  }
})
</script>

<style scoped>
/* Left-side scrollbar for transaction list */
.scrollbar-left {
  direction: rtl;
}
.scrollbar-left > * {
  direction: ltr;
}

/* Custom scrollbar styling */
.scrollbar-left::-webkit-scrollbar {
  width: 6px;
}
.scrollbar-left::-webkit-scrollbar-track {
  background: transparent;
}
.scrollbar-left::-webkit-scrollbar-thumb {
  background-color: rgba(156, 163, 175, 0.4);
  border-radius: 3px;
}
.scrollbar-left::-webkit-scrollbar-thumb:hover {
  background-color: rgba(156, 163, 175, 0.6);
}

/* Dark mode scrollbar */
.dark .scrollbar-left::-webkit-scrollbar-thumb {
  background-color: rgba(113, 113, 122, 0.4);
}
.dark .scrollbar-left::-webkit-scrollbar-thumb:hover {
  background-color: rgba(113, 113, 122, 0.6);
}
</style>
