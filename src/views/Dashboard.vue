<template>
  <div class="p-8 pb-16 max-[549px]:px-4 max-[549px]:pt-4 max-[549px]:pb-16">
    <!-- Loading State -->
    <div v-if="loading && accounts.length === 0" class="text-center py-12">
      <div class="loading-shimmer w-full h-32 rounded-lg mb-4"></div>
      <p class="text-gray-500">Loading your accounts...</p>
    </div>

    <!-- Error State -->
    <div v-else-if="error && accounts.length === 0" class="text-center py-12">
      <div class="text-red-500 mb-4">
        <p class="text-lg font-semibold">Unable to load accounts</p>
        <p class="text-sm">{{ error }}</p>
      </div>
      <button @click="() => initialize()" class="btn btn-primary">
        Try Again
      </button>
    </div>

    <!-- Dashboard Content -->
    <div v-else>
      <!-- Net Worth Overview Row: left 60% realtime chart, right 40% summary module -->
      <div class="grid grid-cols-1 md:grid-cols-5 gap-6 mb-8">
        <!-- Realtime Net Worth Chart -->
        <div class="card p-4 md:col-span-3">
          <div class="flex items-start justify-between mb-3">
            <div>
              <div class="flex flex-col">
                <div class="text-2xl font-bold text-gray-900 dark:text-gray-100 font-montserrat"><AnimatedNumber :value="rtHeaderValue" :formatter="formatCurrency" /></div>
                <div class="text-[10px] font-semibold font-montserrat mt-0.5" :class="rtChangeAbs >= 0 ? 'text-profit' : 'text-loss'">
                  <span>{{ rtChangeAbs >= 0 ? '▲' : '▼' }}</span>
                  <span class="ml-1">{{ formatCurrency(Math.abs(rtChangeAbs)) }}</span>
                  <span class="ml-1">({{ (rtChangePct * 100).toFixed(2) }}%)</span>
                </div>
              </div>
            </div>
            <div>
              <Select3D
                :model-value="mapInternalToDisplay(rtRange)"
                :options="rtDisplayOptions.map(opt => ({ label: opt, value: opt }))"
                @update:model-value="handleRtChange"
              />
            </div>
          </div>
          <NetWorthRealtimeChart
            :labels="rtLabels"
            :values="rtValues"
            :range="mapInternalToDisplay(rtRange)"
            :format-currency="formatCurrency"
            :hide-header="true"
            height-class="h-full min-h-[280px]"
            @update:hoverIndex="(i: number | null) => rtHoverIndex = i"
            @update:hoverValue="(v: number | null) => rtHoverValue = v"
          />
        </div>

        <!-- Summary Module on the right -->
        <div class="card p-4 md:col-span-2 flex flex-col gap-4">
          <!-- Top row: On-Budget, Investments, and Debts -->
          <div class="flex items-center py-2">
            <div class="flex-1 text-center">
              <h3 class="text-xs font-light text-gray-700 dark:text-gray-400 mb-1 font-montserrat">On-Budget</h3>
              <p class="text-xl font-semibold font-montserrat" style="color: #2BCBBA">
                {{ summaryCardFormatter(onBudgetTotal) }}
              </p>
            </div>
            <div class="w-px h-7 bg-gray-300 dark:bg-zinc-600"></div>
            <div class="flex-1 text-center">
              <h3 class="text-xs font-light text-gray-700 dark:text-gray-400 mb-1 font-montserrat">Investments</h3>
              <p class="text-xl font-semibold font-montserrat" style="color: #3867d6">
                <AnimatedNumber :value="offBudgetTotal" :formatter="summaryCardFormatter" />
              </p>
            </div>
            <div class="w-px h-7 bg-gray-300 dark:bg-zinc-600"></div>
            <div class="flex-1 text-center">
              <h3 class="text-xs font-light text-gray-700 dark:text-gray-400 mb-1 font-montserrat">Debts</h3>
              <p class="text-xl font-semibold font-montserrat" style="color: #FC5C65">
                {{ summaryCardFormatter(totalDebts) }}
              </p>
            </div>
          </div>

          <!-- Middle row: Runway gauge on left, spending/income on right -->
          <div class="flex justify-center min-[390px]:max-[767px]:justify-around gap-28 min-[1500px]:gap-28 max-[1499px]:gap-16 max-[1200px]:gap-12 max-[900px]:gap-8 max-[767px]:gap-10 max-[389px]:gap-4 pt-4 pb-2 pl-8 max-[900px]:pl-4 max-[600px]:pl-2 max-[390px]:pl-2 pr-8 max-[900px]:pr-4 max-[600px]:pr-2 max-[390px]:pr-2">
            <!-- Runway Gauge -->
            <div class="flex items-center justify-center">
              <MonthsRemainingGauge :value="monthsRemaining" :loading="cfLoading" />
            </div>
            
            <!-- Spending and Income -->
            <div class="flex flex-col justify-center gap-3">
              <div>
                <div class="text-xs max-[900px]:text-[10px] font-normal text-gray-500 dark:text-gray-400 mb-1 font-montserrat">Ø Monthly Spending</div>
                <div v-if="cfLoading" class="h-6 max-[1200px]:h-5 max-[900px]:h-4 w-20 bg-gray-200 dark:bg-gray-700 rounded animate-pulse"></div>
                <div v-else class="text-lg max-[1500px]:text-base max-[1200px]:text-sm max-[900px]:text-xs font-semibold text-gray-700 dark:text-gray-300 font-montserrat">
                  {{ formatCurrency(avgMonthlySpending3M) }}
                </div>
              </div>
              <div>
                <div class="text-xs max-[900px]:text-[10px] font-normal text-gray-500 dark:text-gray-400 mb-1 font-montserrat">Ø Monthly Income</div>
                <div v-if="cfLoading" class="h-6 max-[1200px]:h-5 max-[900px]:h-4 w-20 bg-gray-200 dark:bg-gray-700 rounded animate-pulse"></div>
                <div v-else class="text-lg max-[1500px]:text-base max-[1200px]:text-sm max-[900px]:text-xs font-semibold text-gray-700 dark:text-gray-300 font-montserrat">
                  {{ formatCurrency(avgMonthlyIncome3M) }}
                </div>
              </div>
            </div>
          </div>

          <!-- Asset Allocation Bar -->
          <div class="pt-1.5">
            <h3 class="text-sm font-semibold text-gray-700 dark:text-gray-300 mb-2 font-montserrat">Asset Allocation</h3>
            <AssetAllocationBar
              :labels="allocationLabels"
              :values="allocationValues"
              :colors="allocationColors"
              :format-currency="formatCurrency"
            />
          </div>
        </div>
      </div>

      <!-- Accounts Header with Add Button -->
      <div class="flex justify-between items-center mb-2">
        <h2 class="font-montserrat font-extrabold text-2xl text-[#959595] dark:text-[#717171] pl-8">Accounts</h2>
        <button 
          @click="showAccountModal = true"
          class="sidebar-item basic3d-light dark:basic3d-dark dashboard-control text-xs py-1"
        >
          <svg class="w-3.5 h-3.5 mr-1.5" viewBox="0 0 16 16" fill="none" xmlns="http://www.w3.org/2000/svg">
            <circle cx="8" cy="8" r="7" stroke="currentColor" stroke-width="1.5" fill="none"/>
            <path d="M8 5v6M5 8h6" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>
          </svg>
          Add Account
        </button>
      </div>

      <!-- Accounts by Category -->
      <div class="space-y-4">
        <!-- On-Budget Accounts -->
        <AccountSection
          :collapsed="collapsed['on_budget']"
          :toggleCollapse="() => toggleCollapse('on_budget')"
          title="On-Budget"
          description="Accounts that affect your budget"
          :accounts="sortedAccountsByCategory.on_budget"
          :total="onBudgetTotal"
          :total-net-worth="totalNetWorth"
          category="on_budget"
          @accountUpdated="handleAccountUpdated"
        />

        <!-- Off-Budget Main Currency -->
        <AccountSection
          v-if="sortedAccountsByCategory.off_budget_main_currency.length > 0"
          :collapsed="collapsed['off_budget_main_currency']"
          :toggleCollapse="() => toggleCollapse('off_budget_main_currency')"
          title="Off-Budget"
          description="Savings that don't affect budget calculations"
          :accounts="sortedAccountsByCategory.off_budget_main_currency"
          :total="getCategoryTotal('off_budget_main_currency')"
          :total-net-worth="totalNetWorth"
          category="off_budget_main_currency"
          @accountUpdated="handleAccountUpdated"
        />

        <!-- Investment Accounts -->
        <div v-if="hasInvestmentAccounts" class="space-y-4">
          <AccountSection
            v-if="sortedAccountsByCategory.stocks.length > 0"
            :collapsed="collapsed['stocks']"
            :toggleCollapse="() => toggleCollapse('stocks')"
            title="Stocks & ETFs"
            :accounts="sortedAccountsByCategory.stocks"
            :total="getCategoryTotal('stocks')"
            :total-net-worth="totalNetWorth"
            category="stocks"
            @accountUpdated="handleAccountUpdated"
          />
          <AccountSection
            v-if="sortedAccountsByCategory.crypto.length > 0"
            :collapsed="collapsed['crypto']"
            :toggleCollapse="() => toggleCollapse('crypto')"
            title="Cryptocurrency"
            :accounts="sortedAccountsByCategory.crypto"
            :total="getCategoryTotal('crypto')"
            :total-net-worth="totalNetWorth"
            category="crypto"
            @accountUpdated="handleAccountUpdated"
          />
          <AccountSection
            v-if="sortedAccountsByCategory.commodities.length > 0"
            :collapsed="collapsed['commodities']"
            :toggleCollapse="() => toggleCollapse('commodities')"
            title="Commodities"
            :accounts="sortedAccountsByCategory.commodities"
            :total="getCategoryTotal('commodities')"
            :total-net-worth="totalNetWorth"
            category="commodities"
            @accountUpdated="handleAccountUpdated"
          />
          <AccountSection
            v-if="sortedAccountsByCategory.real_estate.length > 0"
            :collapsed="collapsed['real_estate']"
            :toggleCollapse="() => toggleCollapse('real_estate')"
            title="Real Estate"
            :accounts="sortedAccountsByCategory.real_estate"
            :total="getCategoryTotal('real_estate')"
            :total-net-worth="totalNetWorth"
            category="real_estate"
            @accountUpdated="handleAccountUpdated"
          />
          <AccountSection
            v-if="sortedAccountsByCategory.forex.length > 0"
            :collapsed="collapsed['forex']"
            :toggleCollapse="() => toggleCollapse('forex')"
            title="Foreign Exchange"
            :accounts="sortedAccountsByCategory.forex"
            :total="getCategoryTotal('forex')"
            :total-net-worth="totalNetWorth"
            category="forex"
            @accountUpdated="handleAccountUpdated"
          />
          <AccountSection
            v-if="sortedAccountsByCategory.other.length > 0"
            :collapsed="collapsed['other']"
            :toggleCollapse="() => toggleCollapse('other')"
            title="Other Assets"
            :accounts="sortedAccountsByCategory.other"
            :total="getCategoryTotal('other')"
            :total-net-worth="totalNetWorth"
            category="other"
            @accountUpdated="handleAccountUpdated"
          />
        </div>

        <!-- Empty State -->
        <div v-if="accounts.length === 0" class="text-center py-12">
          <div class="text-gray-400 mb-4">
            <svg class="w-16 h-16 mx-auto mb-4" fill="currentColor" viewBox="0 0 20 20">
              <path d="M4 4a2 2 0 00-2 2v1h16V6a2 2 0 00-2-2H4zM18 9H2v5a2 2 0 002 2h12a2 2 0 002-2V9zM4 13a1 1 0 011-1h1a1 1 0 110 2H5a1 1 0 01-1-1zm5-1a1 1 0 100 2h1a1 1 0 100-2H9z"/>
            </svg>
          </div>
          <h3 class="text-lg font-semibold text-gray-700 mb-2">No accounts yet</h3>
          <p class="text-gray-500 mb-4">
            Get started by adding your first account to track your finances.
          </p>
          <button 
            @click="showAccountModal = true"
            class="btn btn-primary"
          >
            Add Your First Account
          </button>
        </div>
      </div>
    </div>

    <!-- Account Modal -->
    <AccountModal 
      v-if="showAccountModal" 
      @close="handleModalClose"
      @accountCreated="handleAccountCreated"
    />
  </div>
</template>

<script setup lang="ts">
import { ref, shallowRef, computed, onMounted, onUnmounted, onActivated, watch } from 'vue'
import { useWindowSize } from '@vueuse/core'
import { useAccounts } from '@/composables/useAccounts'
import AccountModal from '@/components/AccountModal.vue'
import AccountSection from '@/components/AccountSection.vue'
import NetWorthRealtimeChart from '@/components/NetWorthRealtimeChart.vue'
import MonthsRemainingGauge from '@/components/MonthsRemainingGauge.vue'
import AssetAllocationBar from '@/components/AssetAllocationBar.vue'
import Select3D from '@/components/Select3D.vue'
import AnimatedNumber from '@/components/AnimatedNumber.vue'
import { useNetWorthRealtime } from '@/composables/useNetWorthRealtime'
import type { RealtimeRange } from '@/utils/timeRanges'
import { useRealtimeStore } from '@/stores/realtime'
import { useLoadingStore } from '@/stores/loading'
import type { AccountCategory } from '@/types'
import { REFRESH } from '@/constants'
import { supabase } from '@/supabase/client'
import { useAuthStore } from '@/stores/auth'
import { storeToRefs } from 'pinia'
import type { Transaction } from '@/types'
import { encryption, type EncryptableField } from '@/utils/encryption'

// Composables
const {
  accounts,
  accountsByCategory,
  totalNetWorth,
  onBudgetTotal,
  offBudgetTotal,
  loading,
  error,
  accountTypes,
  userPrimaryCurrency,

  formatCurrency,
  getCurrencySymbol,
  refreshAccountFiatValue,
  getAccountById,
  refreshInvestmentPrices: _refreshInvestmentPrices,
  refreshCryptoPrices: _refreshCryptoPrices,
  refreshForexBalances: _refreshForexBalances,
  refreshCommodityPrices: _refreshCommodityPrices,
  initialize
} = useAccounts()

const auth = useAuthStore()

// Track window width for responsive formatting
const { width: windowWidth } = useWindowSize()

// Abbreviated currency formatter for summary card
const formatCurrencyAbbreviated = (amount: number): string => {
  const absAmount = Math.abs(amount)
  const sign = amount < 0 ? '-' : ''
  
  // Get currency symbol from currency data
  const currencyCode = userPrimaryCurrency.value || 'USD'
  const currencySymbol = getCurrencySymbol(currencyCode)
  
  const isCompact = shouldUseCompactAbbreviations.value
  
  if (absAmount >= 1_000_000_000) {
    // Billions: 3 decimals normally, 2 decimals in compact mode
    const value = absAmount / 1_000_000_000
    const decimals = isCompact ? 2 : 3
    const formatted = Number(value.toFixed(decimals))
    return `${sign}${currencySymbol}${formatted.toLocaleString('en-US', { minimumFractionDigits: decimals, maximumFractionDigits: decimals })}B`
  } else if (absAmount >= 1_000_000) {
    // Millions: 3 decimals normally, 2 decimals in compact mode
    const value = absAmount / 1_000_000
    const decimals = isCompact ? 2 : 3
    const formatted = Number(value.toFixed(decimals))
    return `${sign}${currencySymbol}${formatted.toLocaleString('en-US', { minimumFractionDigits: decimals, maximumFractionDigits: decimals })}M`
  } else if (absAmount >= 10_000) {
    // 10k-999.99k: 2 decimals normally, no decimals in compact mode
    const value = absAmount / 1_000
    if (isCompact) {
      return `${sign}${currencySymbol}${Math.round(value).toLocaleString('en-US')}k`
    } else {
      const formatted = Number(value.toFixed(2))
      return `${sign}${currencySymbol}${formatted.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}k`
    }
  } else if (absAmount >= 1_000) {
    // 1k-9.99k: drop cents, no k suffix
    return `${sign}${currencySymbol}${Math.round(absAmount).toLocaleString('en-US')}`
  } else {
    // Below 1k: use normal formatting with decimals
    return formatCurrency(amount)
  }
}

// Use abbreviated format in ranges: 1600px-767px and below 550px
const shouldUseAbbreviated = computed(() => {
  const w = windowWidth.value
  return (w <= 1600 && w >= 767) || w < 550
})

// Use compact abbreviations (no decimals for k, 2 decimals for M/B) in tighter ranges
const shouldUseCompactAbbreviations = computed(() => {
  const w = windowWidth.value
  return (w <= 1370 && w >= 767) || w < 460
})

// Summary card formatter - returns a function
const summaryCardFormatter = computed(() => {
  if (shouldUseAbbreviated.value) {
    return formatCurrencyAbbreviated
  }
  // formatCurrency is already a function wrapper
  return formatCurrency
})

// Cashflow data for 3M averages (reusing Statistics.vue pattern)
// Use shallowRef for large data arrays - we always replace entirely, no deep reactivity needed
const cfAllTxAll = shallowRef<Transaction[]>([])
const cfBuckets = shallowRef<{ in: number; out: number; date: Date }[]>([])
const cfLoading = ref(true) // Start as true - loading until ensureCfTxLoaded completes

// Helper to check if transaction is starting balance
const isStartingBalanceTransaction = (t: Transaction) => {
  return String(t.payee || '').toLowerCase() === 'starting balance'
}

// Realtime net worth series for chart
const { buildSeries: buildRt } = useNetWorthRealtime()
const realtimeStore = useRealtimeStore()
const loadingStore = useLoadingStore()

// Storage key for persisting selected range
// Use the same localStorage key as sidebar to ensure consistency
// This ensures the preloader loads the correct timeframe data
const STORAGE_KEY = 'finzen.sidebarRange'

// Initialize range from localStorage or default to '1D'
const getInitialRange = (): RealtimeRange => {
  if (typeof window !== 'undefined') {
    try {
      const saved = localStorage.getItem(STORAGE_KEY)
      if (saved) {
        const validRanges: RealtimeRange[] = ['1H', '1D', '1W', '1M', '3M', '6M', '1Y', 'All-time']
        if (validRanges.includes(saved as RealtimeRange)) {
          return saved as RealtimeRange
        }
      }
    } catch (err) {
      console.warn('Failed to read saved range from localStorage:', err)
    }
  }
  return '1D'
}

let rtRange = ref<RealtimeRange>(getInitialRange())
// Use shallowRef for chart data arrays - we always replace entirely, no deep reactivity needed
const rtLabels = shallowRef<string[]>([])
const rtValues = shallowRef<(number | null)[]>([])
const rtBaselineValue = ref<number | null>(null)
let rtTimer: number | null = null
let rtHoverIndex = ref<number | null>(null)
let rtHoverValue = ref<number | null>(null)

// Keep the latest realtime point aligned with live net worth immediately after any valuation changes
watch(totalNetWorth, (v) => {
  if (rtValues.value.length > 0) {
    const next = rtValues.value.slice()
    next[next.length - 1] = Number(v || 0)
    rtValues.value = next
  }
})

// Watch for cache invalidation (global refresh) and reload chart data
// This ensures the chart updates when sidebar refresh completes
const { _cacheVersion } = storeToRefs(realtimeStore)
watch(_cacheVersion, async () => {
  await refreshRt()
})

const rtDisplayOptions: Array<'1H' | '24H' | '1W' | '1M' | '3M' | '6M' | '1Y' | 'All'> = ['1H','24H','1W','1M','3M','6M','1Y','All']
const mapDisplayToInternal = (display: string): RealtimeRange => {
  if (display === '24H') return '1D'
  if (display === 'All') return 'All-time'
  return display as RealtimeRange
}
const mapInternalToDisplay = (internal: RealtimeRange): '1H' | '24H' | '1W' | '1M' | '3M' | '6M' | '1Y' | 'All' => {
  if (internal === '1D') return '24H'
  if (internal === 'All-time') return 'All'
  return internal as any
}

const refreshRt = async () => {
  // If we somehow have a cached series that's all zeros while the live net worth
  // is non-zero (seen on first load after cache clear), force a cache bust so we
  // refetch instead of rendering a zero line.
  // SKIP this check during initial load to avoid race condition with preloader
  const cached = realtimeStore.getNetWorthSeries(rtRange.value)
  const netWorthNow = Number(totalNetWorth.value || 0)
  const cachedAllZero = !!cached && cached.values.length > 0 && cached.values.every(v => v === null || v === 0)
  if (cachedAllZero && Math.abs(netWorthNow) > 1e-6 && !loadingStore.isInitialLoading) {
    realtimeStore.invalidateCache(rtRange.value)
  }

  // buildRt internally uses realtimeStore.loadRangeData which checks sessionStorage cache
  // If data is cached and fresh, it returns immediately without fetching
  const pts = await buildRt(rtRange.value)
  rtLabels.value = pts.map(p => p.t)
  rtValues.value = pts.map(p => (p.v === null ? null : p.v))

  // Align last point with current net worth for consistency
  if (rtValues.value.length > 0) {
    rtValues.value[rtValues.value.length - 1] = Number(totalNetWorth.value || 0)
  }
  // Capture baseline: first valid value
  let baseline: number | null = null
  for (const v of rtValues.value) {
    if (typeof v === 'number' && isFinite(v)) { baseline = v; break }
  }
  rtBaselineValue.value = baseline
}

const scheduleRtRefresh = () => {
  if (rtTimer !== null) window.clearTimeout(rtTimer)
  
  // Granular update intervals synced with data resolution
  let delay: number
  switch (rtRange.value) {
    case '1H':
      // 1H uses minute data - update every 60s (aligned with minute buckets)
      delay = REFRESH.INTERVAL_1H
      break
    case '1D':
      // 1D uses 10-min data - update every 10 minutes (aligned with 10-min buckets)
      delay = REFRESH.INTERVAL_1D
      break
    case '1W':
    case '1M':
      // 1W/1M use hourly data - update every hour
      delay = REFRESH.INTERVAL_1W_1M
      break
    default:
      // Longer ranges use daily data - update every 30 minutes (sufficient for daily buckets)
      delay = REFRESH.INTERVAL_DAILY
  }
  
  rtTimer = window.setTimeout(async () => {
    await refreshRt()
    scheduleRtRefresh()
  }, delay)
}

const handleRtChange = async (val: string) => {
  const internal = mapDisplayToInternal(val)
  rtRange.value = internal
  
  // Save to localStorage
  if (typeof window !== 'undefined') {
    try {
      localStorage.setItem(STORAGE_KEY, internal)
    } catch (err) {
      console.warn('Failed to save range to localStorage:', err)
    }
  }
  
  if (rtTimer !== null) { window.clearTimeout(rtTimer); rtTimer = null }
  await refreshRt()
  scheduleRtRefresh()
}

const rtLastValue = computed<number>(() => {
  for (let i = rtValues.value.length - 1; i >= 0; i--) {
    const v = rtValues.value[i]
    if (typeof v === 'number' && isFinite(v)) return Number(v)
  }
  return Number(totalNetWorth.value || 0)
})
// Use the hovered value directly from the chart (resampled/interpolated value)
// This matches what the tooltip shows
const rtHoverValueComputed = computed<number | null>(() => {
  return rtHoverValue.value
})
const rtFirstValue = computed<number | null>(() => {
  if (typeof rtBaselineValue.value === 'number' && isFinite(rtBaselineValue.value)) return rtBaselineValue.value
  for (const v of rtValues.value) { if (typeof v === 'number' && isFinite(v)) return Number(v) }
  return null
})
const rtHeaderValue = computed<number>(() => {
  return (typeof rtHoverValueComputed.value === 'number') ? rtHoverValueComputed.value : rtLastValue.value
})
const rtChangeAbs = computed<number>(() => {
  const a = rtFirstValue.value
  const b = (typeof rtHoverValueComputed.value === 'number') ? rtHoverValueComputed.value : rtLastValue.value
  if (typeof a !== 'number' || !isFinite(a)) return 0
  return b - a
})
const rtChangePct = computed<number>(() => {
  const a = rtFirstValue.value
  const b = (typeof rtHoverValueComputed.value === 'number') ? rtHoverValueComputed.value : rtLastValue.value
  if (typeof a !== 'number' || !isFinite(a) || a === 0) return 0
  return (b - a) / a
})

// Local state
const showAccountModal = ref(false)
// removed per global refresh in sidebar

// Collapsed state for main and subcategories
const collapsed = ref<Record<string, boolean>>({})
const toggleCollapse = (key: string) => {
  collapsed.value[key] = !collapsed.value[key]
}

// Computed: sorted accounts by value (descending) for each category
const sortedAccountsByCategory = computed(() => {
  const sorted: Record<string, any[]> = {}
  for (const [cat, list] of Object.entries(accountsByCategory.value)) {
    sorted[cat] = [...list].sort((a, b) => (b.current_balance_fiat || 0) - (a.current_balance_fiat || 0))
  }
  return sorted
})

// Computed properties
const hasInvestmentAccounts = computed(() => {
  const investmentCategories: AccountCategory[] = [
    'stocks', 'crypto', 'commodities', 'real_estate', 'forex', 'other'
  ]
  return investmentCategories.some(category => 
    accountsByCategory.value[category].length > 0
  )
})

// Methods
const getCategoryTotal = (category: AccountCategory) => {
  return accountsByCategory.value[category].reduce((total, account) => {
    return total + (account.current_balance_fiat || 0)
  }, 0)
}

// Calculate total debts (sum of all accounts with negative balances)
const totalDebts = computed(() => {
  return accounts.value.reduce((sum, account) => {
    const v = account.current_balance_fiat || 0
    return sum + (v < 0 ? Math.abs(v) : 0)
  }, 0)
})

// Calculate months remaining (runway) using 3M average spending
const monthsRemaining = computed(() => {
  const monthly = avgMonthlySpending3M.value
  if (!monthly || monthly === 0) return 0
  return (onBudgetTotal.value || 0) / monthly
})

// Load transactions for 1Y range (reusing Statistics.vue pattern)
const ensureCfTxLoaded = async () => {
  if (!auth.user) {
    cfAllTxAll.value = []
    cfLoading.value = false
    return
  }

  try {
    // Check cache first (valid for 3 minutes)
    const CACHE_KEY = `dashboard_cashflow_v2_${auth.user.id}` // v2 = includes decrypted fiat_amount
    const CACHE_DURATION = 3 * 60 * 1000 // 3 minutes
    try {
      const cached = localStorage.getItem(CACHE_KEY)
      if (cached) {
        const { data, timestamp } = JSON.parse(cached)
        if (Date.now() - timestamp < CACHE_DURATION) {
          cfAllTxAll.value = data
          updateCfBuckets()
          return
        }
      }
    } catch {}

    const now = new Date()
    const oneYearAgo = new Date(now.getFullYear(), now.getMonth() - 11, 1)
    const monthEnd = new Date(now.getFullYear(), now.getMonth() + 1, 0)
    const pad = (n: number) => (n < 10 ? `0${n}` : `${n}`)
    const ymd = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
    const startDate = ymd(oneYearAgo)
    const endDate = ymd(monthEnd)

    try {
      const { data, error } = await supabase
        .from('transactions')
        .select('id, date, transaction_type, from_account_id, to_account_id, amount_encrypted, fiat_amount_encrypted, payee_encrypted')
        .eq('user_id', auth.user.id)
        .gte('date', startDate)
        .lte('date', endDate)
        .order('date', { ascending: true })

      if (!error && data) {
        let transactions = data as unknown as Transaction[]

        // Decrypt results
        if (transactions.length > 0) {
          try {
            const fieldsToDecrypt: EncryptableField[] = ['amount', 'fiat_amount', 'payee']
            transactions = await encryption.decryptBatch(
              transactions as unknown as Record<string, unknown>[],
              fieldsToDecrypt,
              auth.user.id
            ) as unknown as typeof transactions
          } catch (e) {
            console.error('[Dashboard] Failed to decrypt cashflow transactions:', e)
          }
        }

        cfAllTxAll.value = transactions
        updateCfBuckets()

        // Cache for 3 minutes
        try {
          localStorage.setItem(CACHE_KEY, JSON.stringify({
            data: transactions,
            timestamp: Date.now()
          }))
        } catch {}
      }
    } catch (error) {
      console.error('[Dashboard] Error loading cashflow transactions:', error)
    }
  } finally {
    cfLoading.value = false
  }
}

// Update cashflow buckets (same logic as Statistics.vue for 1Y range - monthly buckets)
const updateCfBuckets = () => {
  const tx = cfAllTxAll.value || []
  const now = new Date()
  const startDate = new Date(now.getFullYear(), now.getMonth() - 11, 1)

  // Generate timeline for last 12 months (monthly buckets)
  const timeline: { date: Date; key: string }[] = []
  const current = new Date(startDate)
  // Include the current month even if it's not complete
  const endDate = new Date(now.getFullYear(), now.getMonth() + 1, 1)
  
  while (current < endDate) {
    const key = `${current.getFullYear()}-${String(current.getMonth() + 1).padStart(2, '0')}`
    timeline.push({ date: new Date(current), key })
    current.setMonth(current.getMonth() + 1)
  }

  const map = new Map<string, { in: number; out: number; date: Date }>()

  // Initialize all timeline entries with zeros
  for (const { date, key } of timeline) {
    map.set(key, { in: 0, out: 0, date: new Date(date) })
  }

  // Add transaction data (group by month)
  for (const t of tx) {
    if (isStartingBalanceTransaction(t)) continue
    const d = new Date(t.date + 'T00:00:00')
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
    
    if (map.has(key)) {
      const row = map.get(key)!
      // Include all inflows for dashboard
      if (t.transaction_type === 'inflow') row.in += Number(t.fiat_amount || t.amount || 0)
      if (t.transaction_type === 'outflow') row.out += Number(t.amount || 0)
    }
  }

  cfBuckets.value = timeline.map(({ key }) => map.get(key)!).filter(Boolean)
}

// Calculate averages (same logic as Statistics.vue cfAvgIn/cfAvgOut for 1Y - monthly view)
const getFirstTransactionDate = () => {
  const tx = cfAllTxAll.value || []
  if (tx.length === 0) return null
  
  const nonStartingBalanceTx = tx.filter(t => !isStartingBalanceTransaction(t))
  if (nonStartingBalanceTx.length === 0) return null
  
  return new Date(Math.min(...nonStartingBalanceTx.map(t => new Date(t.date).getTime())))
}

const cfAvgIn = computed(() => {
  const firstTxDate = getFirstTransactionDate()
  if (!firstTxDate) return 0

  const now = new Date()
  
  // For 1Y: monthly view - only count months >= first transaction month
  // Note: bucket dates are in LOCAL time, so use local time for comparison
  const firstTxMonthLocal = new Date(firstTxDate.getFullYear(), firstTxDate.getMonth(), 1)
  const validBuckets = cfBuckets.value.filter(b => {
    if (!b || !b.date) return false
    const bucketMonth = new Date(b.date.getFullYear(), b.date.getMonth(), 1)
    return bucketMonth >= firstTxMonthLocal
  })
  if (validBuckets.length === 0) return 0

  // Use local time for current month comparison
  const currentMonthStart = new Date(now.getFullYear(), now.getMonth(), 1)
  const daysInMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate()
  const elapsedDays = Math.max(1, now.getDate())
  const currentMonthWeight = Math.min(1, elapsedDays / daysInMonth)

  // Time-weighted average: count actual amounts (no run-rate projection) and
  // weight the in-progress month by how much of it has elapsed. This avoids
  // early-month spikes while still folding in real current-month activity as
  // the month progresses. Note: in the first-ever month (only the current
  // bucket exists) this reduces to the old run-rate projection, so that case
  // is unchanged.
  let sum = 0
  let weight = 0
  for (const b of validBuckets) {
    const bucketMonth = new Date(b.date.getFullYear(), b.date.getMonth(), 1)
    if (bucketMonth.getTime() === currentMonthStart.getTime()) {
      sum += b.in
      weight += currentMonthWeight
    } else {
      sum += b.in
      weight += 1
    }
  }
  return weight > 0 ? sum / weight : 0
})

const cfAvgOut = computed(() => {
  const firstTxDate = getFirstTransactionDate()
  if (!firstTxDate) return 0

  const now = new Date()
  
  // For 1Y: monthly view - only count months >= first transaction month
  // Note: bucket dates are in LOCAL time, so use local time for comparison
  const firstTxMonthLocal = new Date(firstTxDate.getFullYear(), firstTxDate.getMonth(), 1)
  const validBuckets = cfBuckets.value.filter(b => {
    if (!b || !b.date) return false
    const bucketMonth = new Date(b.date.getFullYear(), b.date.getMonth(), 1)
    return bucketMonth >= firstTxMonthLocal
  })
  if (validBuckets.length === 0) return 0

  // Use local time for current month comparison
  const currentMonthStart = new Date(now.getFullYear(), now.getMonth(), 1)
  const daysInMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate()
  const elapsedDays = Math.max(1, now.getDate())
  const currentMonthWeight = Math.min(1, elapsedDays / daysInMonth)

  // Time-weighted average: count actual amounts (no run-rate projection) and
  // weight the in-progress month by how much of it has elapsed. This avoids
  // early-month spikes (e.g. rent on the 1st) while still folding in real
  // current-month spending as the month progresses. Note: in the first-ever
  // month (only the current bucket exists) this reduces to the old run-rate
  // projection, so that case is unchanged.
  let sum = 0
  let weight = 0
  for (const b of validBuckets) {
    const bucketMonth = new Date(b.date.getFullYear(), b.date.getMonth(), 1)
    if (bucketMonth.getTime() === currentMonthStart.getTime()) {
      sum += b.out
      weight += currentMonthWeight
    } else {
      sum += b.out
      weight += 1
    }
  }
  return weight > 0 ? sum / weight : 0
})

// 1Y averages (matching Statistics.vue cashflow tab)
const avgMonthlySpending3M = computed(() => cfAvgOut.value)
const avgMonthlyIncome3M = computed(() => cfAvgIn.value)

// Calculate asset allocation (grouped by account type)
// Only includes positive balances (assets only, excludes debts)
const allocationLabels = computed(() => {
  const sums = new Map<string, number>()
  const accs = accounts.value || []
  
  for (const a of accs) {
    const t = accountTypes.value.find(tt => tt.id === a.account_type_id)
    const cat = t?.category || a.account_type?.category
    const v = Number(a.current_balance_fiat || 0)
    if (!cat || v <= 0) continue
    
    if (cat === 'on_budget') {
      sums.set('On-Budget', (sums.get('On-Budget') || 0) + v)
    } else if (cat === 'off_budget_main_currency') {
      sums.set('Off-Budget', (sums.get('Off-Budget') || 0) + v)
    } else if (['stocks', 'crypto', 'commodities', 'forex', 'real_estate', 'other'].includes(cat)) {
      const classMap: Record<string, string> = {
        stocks: 'Stocks/ETFs',
        crypto: 'Crypto',
        commodities: 'Commodities',
        forex: 'Forex',
        real_estate: 'Real Estate',
        other: 'Other'
      }
      const label = classMap[cat] || cat
      sums.set(label, (sums.get(label) || 0) + v)
    }
  }
  
  return Array.from(sums.entries())
    .sort((a, b) => b[1] - a[1])
    .map(([label]) => label)
})

const allocationValues = computed(() => {
  const map = new Map<string, number>()
  const accs = accounts.value || []
  
  for (const a of accs) {
    const t = accountTypes.value.find(tt => tt.id === a.account_type_id)
    const cat = t?.category || a.account_type?.category
    const v = Number(a.current_balance_fiat || 0)
    if (!cat || v <= 0) continue
    
    if (cat === 'on_budget') {
      map.set('On-Budget', (map.get('On-Budget') || 0) + v)
    } else if (cat === 'off_budget_main_currency') {
      map.set('Off-Budget', (map.get('Off-Budget') || 0) + v)
    } else if (['stocks', 'crypto', 'commodities', 'forex', 'real_estate', 'other'].includes(cat)) {
      const classMap: Record<string, string> = {
        stocks: 'Stocks/ETFs',
        crypto: 'Crypto',
        commodities: 'Commodities',
        forex: 'Forex',
        real_estate: 'Real Estate',
        other: 'Other'
      }
      const label = classMap[cat] || cat
      map.set(label, (map.get(label) || 0) + v)
    }
  }
  
  const labels = allocationLabels.value
  return labels.map(l => map.get(l) || 0)
})

const allocationColors = computed(() => {
  // Match colors to account list dots
  const colorMap: Record<string, string> = {
    'On-Budget': '#2BCBBA',
    'Off-Budget': '#EB3B5A',
    'Stocks/ETFs': '#8854D0',
    'Crypto': '#FA8231',
    'Commodities': '#4b6584',
    'Forex': '#45AAF2',
    'Real Estate': '#999999',
    'Other': '#999999'
  }
  
  return allocationLabels.value.map(label => colorMap[label] || '#999999')
})

// no-op: refresh moved to sidebar

const handleModalClose = () => {
  showAccountModal.value = false
  // Account should already be in store via optimistic update
  // No need to refresh all accounts
}

const handleAccountUpdated = async () => {
  // Refresh all account data after balance update
  await initialize()
}

const handleAccountCreated = async (account: any) => {
  // Account is already added to store via optimistic update
  // Only refresh fiat value for the new account
  if (!account) return
  try {
    // Look up the freshest instance from the store to avoid overwriting balances with stale data
    const fresh = getAccountById?.(account.id) || account
    await refreshAccountFiatValue(fresh)
  } catch (err) {
    console.warn('Error refreshing fiat value for new account:', err)
  }
}

// Initialize on mount (silent if already initialized to avoid UI flicker)
onMounted(async () => {
  await initialize({ silent: true })

  // Helper for cache fallback logic
  const getCompatibleFallbacks = (range: RealtimeRange): RealtimeRange[] => {
    switch (range) {
      case '1H': return [] // No compatible fallback for minute data
      case '1D': return [] // No compatible fallback for 10-min data
      case '1W': return ['1M'] // Hourly data - can fallback to 1M
      case '1M': return ['1W'] // Hourly data - can fallback to 1W
      case '3M': return ['6M', '1Y', 'All-time'] // Daily data
      case '6M': return ['3M', '1Y', 'All-time'] // Daily data
      case '1Y': return ['6M', '3M', 'All-time'] // Daily data
      case 'All-time': return ['1Y', '6M', '3M'] // Daily data
      default: return []
    }
  }

  // Try to use cached data for the user's selected range first (instant on reload)
  const cachedForRange = realtimeStore.getNetWorthSeries(rtRange.value)
  
  if (cachedForRange && cachedForRange.labels.length > 0) {
    rtLabels.value = cachedForRange.labels
    rtValues.value = cachedForRange.values
    let baseline: number | null = null
    for (const v of rtValues.value) {
      if (typeof v === 'number' && isFinite(v)) { baseline = v; break }
    }
    rtBaselineValue.value = baseline
  } else {
    // Try compatible fallbacks with same resolution
    const fallbacks = getCompatibleFallbacks(rtRange.value)
    let foundFallback = false
    for (const fallbackRange of fallbacks) {
      const fallbackCache = realtimeStore.getNetWorthSeries(fallbackRange)
      if (fallbackCache && fallbackCache.labels.length > 0) {
        rtLabels.value = fallbackCache.labels
        rtValues.value = fallbackCache.values
        let baseline: number | null = null
        for (const v of rtValues.value) {
          if (typeof v === 'number' && isFinite(v)) { baseline = v; break }
        }
        rtBaselineValue.value = baseline
        foundFallback = true
        break
      }
    }
    if (!foundFallback) {
      rtLabels.value = []
      rtValues.value = []
      rtBaselineValue.value = null
    }
  }

  // Run cashflow and chart data loading in parallel - they're independent
  await Promise.all([
    ensureCfTxLoaded(),
    refreshRt()
  ])
  scheduleRtRefresh()
})

// Handle KeepAlive activation - ensure chart data is loaded when navigating back
onActivated(async () => {
  // If chart data is empty or stale, refresh it
  if (rtLabels.value.length === 0 || rtValues.value.length === 0) {
    // Try to use cached data first
    const cached = realtimeStore.getNetWorthSeries(rtRange.value)
    if (cached && cached.labels.length > 0) {
      rtLabels.value = cached.labels
      rtValues.value = cached.values
      // Capture baseline from cached data
      let baseline: number | null = null
      for (const v of rtValues.value) {
        if (typeof v === 'number' && isFinite(v)) { baseline = v; break }
      }
      rtBaselineValue.value = baseline
    } else {
      // No cache - refresh the data
      await refreshRt()
    }
    // Ensure refresh timer is running
    scheduleRtRefresh()
  } else {
    // Data exists, but ensure refresh timer is running
    scheduleRtRefresh()
  }
})

onUnmounted(() => {
  if (rtTimer !== null) window.clearTimeout(rtTimer)
})
</script> 