<template>
  <aside class="w-full md:w-80 md:pl-6 md:h-full md:min-h-0">
    <div class="card p-3 md:max-h-[70vh] md:overflow-y-auto md:thin-scroll max-[765px]:mb-3">
      <div class="flex items-center justify-between mb-2">
        <h3 class="text-sm font-semibold text-gray-700 dark:text-gray-300">Assets</h3>
      </div>
      <div>
        <template v-for="group in groups" :key="group.category">
          <div class="mb-3 bg-[#E8E8E8] dark:bg-[#171717] rounded-lg overflow-hidden">
            <!-- Collapsible Section Header -->
            <div
              class="grid grid-cols-[1fr_auto_auto_auto] gap-0 items-center cursor-pointer select-none relative header-row transition-colors p-3 -mx-0"
              :class="[collapsedGroups[group.category] ? '' : 'mb-1.5']"
              @click="toggleCollapse(group.category)"
            >
              <!-- Asset Class Name with Dropdown -->
              <div class="flex items-center min-w-0">
                <!-- Dropdown Button -->
                <svg
                  :class="['w-3 h-3 mr-2 transition-transform text-gray-700 dark:text-gray-300 flex-shrink-0', collapsedGroups[group.category] ? '' : 'rotate-90']"
                  fill="none"
                  stroke="currentColor"
                  stroke-width="2"
                  viewBox="0 0 24 24"
                >
                  <path stroke-linecap="round" stroke-linejoin="round" d="M9 5l7 7-7 7"/>
                </svg>
                 <h3 
                   class="font-montserrat font-semibold text-gray-700 dark:text-gray-300 truncate"
                   :class="group.category === 'stocks' || group.category === 'commodities' ? 'text-[10px]' : 'text-[11px]'"
                 >
                   {{ group.label }}
                 </h3>
              </div>
              <!-- Total Value -->
              <p class="text-[10px] font-montserrat font-semibold text-gray-700 dark:text-gray-300 whitespace-nowrap text-right">
                {{ formatCurrency(group.totalFiat) }}
              </p>
              <!-- Mini Progress Bar (extends to align with chevron) -->
              <div
                class="w-[4rem] h-2 rounded-full overflow-hidden bg-gray-300 dark:bg-gray-700 ml-6 -mr-4"
                :title="`${Math.round(calculatePercentage(group.totalFiat))}% of portfolio`"
              >
                <div
                  class="h-full rounded-full"
                  :style="{
                    width: `${calculatePercentage(group.totalFiat)}%`,
                    backgroundColor: colorFor(group.category)
                  }"
                >
                </div>
              </div>
              <!-- Spacer for grid alignment (progress bar overlaps this) -->
              <div class="w-4"></div>
            </div>
            <!-- Assets List -->
            <div v-if="!collapsedGroups[group.category] && group.accounts.length > 0" class="space-y-0 px-3">
              <template v-for="(acc, index) in group.accounts" :key="acc.id">
                <div
                  class="grid grid-cols-[1fr_auto_auto_auto] gap-0 cursor-pointer transition-colors asset-row -mx-3 px-3 relative"
                  :class="index === group.accounts.length - 1 ? 'rounded-b-lg pb-3' : ''"
                  @click="$emit('select-asset', acc.id)"
                >
                  <!-- Divider line -->
                  <div 
                    v-if="index < group.accounts.length - 1"
                    class="absolute bottom-0 left-0 right-0 h-[1px] bg-gray-400/30 dark:bg-gray-500/30"
                  ></div>
                  <!-- Row 1: Account Name, Native Units, Percentage Change, Icon -->
                  <div class="text-[10px] leading-tight text-gray-800 dark:text-gray-200 truncate pt-1.5 pb-0.5 pl-5 asset-cell">{{ acc.name }}</div>
                  <div class="text-[10px] leading-tight text-gray-500 dark:text-gray-400 text-right whitespace-nowrap pt-1.5 pb-0.5 asset-cell">
                    <template v-if="group.category === 'commodities'">
                      {{ formatQuantityWithoutUnit(acc.quantity, group.category) }}
                    </template>
                    <template v-else>
                      {{ formatQuantity(acc.quantity, group.category) }}
                    </template>
                  </div>
                  <div :class="['text-[10px] leading-tight text-right pt-1.5 pr-2 pb-0.5 w-[4.5rem] asset-cell', acc.profitPct >= 0 ? 'text-profit' : 'text-loss']">
                    {{ (acc.profitPct * 100).toFixed(2) }}%
                  </div>
                  <div class="flex items-center justify-center row-span-2 w-4 asset-cell">
                    <svg class="w-3 h-3 text-gray-400 dark:text-gray-500 eye-icon transition-colors" fill="currentColor" viewBox="0 0 24 24">
                      <path d="M12 4.5C7 4.5 2.73 7.61 1 12c1.73 4.39 6 7.5 11 7.5s9.27-3.11 11-7.5c-1.73-4.39-6-7.5-11-7.5zM12 17c-2.76 0-5-2.24-5-5s2.24-5 5-5 5 2.24 5 5-2.24 5-5 5zm0-8c-1.66 0-3 1.34-3 3s1.34 3 3 3 3-1.34 3-3-1.34-3-3-3z"/>
                    </svg>
                  </div>

                  <!-- Row 2: Asset Name/Ticker, Primary Currency, Absolute Change -->
                  <div class="text-[10px] leading-tight text-gray-500 dark:text-gray-400 truncate pb-1.5 pl-5 asset-cell">
                    {{ acc.unitLabel }}
                  </div>
                  <div class="text-[10px] leading-tight text-gray-800 dark:text-gray-200 text-right whitespace-nowrap pb-1.5 asset-cell">
                    {{ formatCurrency(acc.fiatValue) }}
                  </div>
                  <div :class="['text-[10px] leading-tight text-right whitespace-nowrap pr-2 pb-1.5 w-[4.5rem] asset-cell', acc.profitFiat >= 0 ? 'text-profit' : 'text-loss']">
                    {{ formatCurrency(acc.profitFiat) }}
                  </div>
                </div>
              </template>
            </div>
          </div>
        </template>
      </div>
    </div>
  </aside>
</template>

<script setup lang="ts">
import { ref } from 'vue'
import type { SidebarGroup } from '@/utils/portfolioCalculations'

const props = defineProps<{
  groups: SidebarGroup[]
  formatCurrency: (n: number) => string
  totalPortfolioValue?: number
}>()

defineEmits<{
  'select-asset': [accountId: string]
}>()

// Collapsible state for each group
const collapsedGroups = ref<Record<string, boolean>>({})

const toggleCollapse = (category: string) => {
  collapsedGroups.value[category] = !collapsedGroups.value[category]
}

const calculatePercentage = (value: number) => {
  if (!props.totalPortfolioValue || props.totalPortfolioValue === 0) return 0
  const pct = (value / props.totalPortfolioValue) * 100
  return Math.min(Math.max(pct, 0), 100)
}

const colorFor = (cat: string) => {
  if (cat === 'stocks') return '#8854D0'
  if (cat === 'crypto') return '#FA8231'
  if (cat === 'commodities') return '#4b6584'
  if (cat === 'forex') return '#45AAF2'
  return '#6b7280' // default gray for other categories
}

const formatQuantity = (q: number, cat: string) => {
  // Format with appropriate precision, then remove trailing zeros
  const formatAndClean = (value: number, decimals: number) => {
    return value.toFixed(decimals).replace(/\.?0+$/, '')
  }
  
  if (cat === 'stocks') return formatAndClean(q, 4)
  if (cat === 'crypto') return formatAndClean(q, 8)
  if (cat === 'commodities') return `${formatAndClean(q, 2)} g`
  return formatAndClean(q, 2)
}

const formatQuantityWithoutUnit = (q: number, cat: string) => {
  // Format with appropriate precision, then remove trailing zeros (without unit)
  const formatAndClean = (value: number, decimals: number) => {
    return value.toFixed(decimals).replace(/\.?0+$/, '')
  }
  
  if (cat === 'stocks') return formatAndClean(q, 4)
  if (cat === 'crypto') return formatAndClean(q, 8)
  if (cat === 'commodities') return formatAndClean(q, 2)
  return formatAndClean(q, 2)
}
</script>

<style scoped>
.thin-scroll::-webkit-scrollbar { width: 6px; }
.thin-scroll::-webkit-scrollbar-thumb { background: rgba(0,0,0,0.15); border-radius: 4px; }
:root.dark .thin-scroll::-webkit-scrollbar-thumb { background: rgba(255,255,255,0.15); }

/* Hover effect for header row */
.header-row:hover {
  background-color: #E2E2E2;
}

:root.dark .header-row:hover {
  background-color: rgb(31 41 55); /* gray-800 */
}

/* Hover effect for asset rows */
.asset-row:hover {
  background-color: #E2E2E2;
}

:root.dark .asset-row:hover {
  background-color: rgb(31 41 55); /* gray-800 */
}

/* Eye icon hover effect */
html:not(.dark) .eye-icon:hover {
  color: rgb(17 24 39) !important; /* gray-900 - darker in light mode */
}

:root.dark .eye-icon:hover {
  color: rgb(255 255 255) !important; /* white - brighter in dark mode */
}

/* Force font-weight semibold on asset cells in dark mode only */
:root.dark .asset-cell {
  font-weight: 600 !important; /* Using semibold for better visibility at small sizes in dark mode */
}
</style>

<!-- Unscoped styles for light mode hover overrides to match Budget.vue -->
<style>
/* Light mode only: darker hover background to match Budget.vue */
html:not(.dark) .header-row:hover {
  background-color: #dde1e7 !important;
}

html:not(.dark) .asset-row:hover {
  background-color: #dde1e7 !important;
}
</style>
