<template>
  <aside class="w-full md:w-80 md:pl-6 md:h-full md:min-h-0">
    <div class="card p-3 md:h-full flex flex-col md:min-h-0 max-[765px]:mb-3">
      <div class="flex items-baseline justify-between mb-3 pb-3 border-b border-gray-200 dark:border-zinc-700">
        <div>
          <p class="text-sm text-gray-600 dark:text-gray-400">Current Net Worth</p>
          <p class="text-3xl max-[450px]:text-2xl font-bold" :class="liveNetWorth >= 0 ? 'text-gray-900 dark:text-gray-100' : 'text-loss'">
            <AnimatedNumber :value="liveNetWorth" :formatter="formatCurrency" />
          </p>
        </div>
      </div>

      <div class="px-2 pb-2 mb-1">
        <div class="grid grid-cols-[1fr_auto] items-center text-xs text-gray-500 dark:text-gray-400">
          <span class="pl-8">Month</span>
          <span class="text-right">Net Worth</span>
        </div>
        <div class="mt-2 h-px w-full bg-gray-300 dark:bg-zinc-700/80"></div>
      </div>

      <div class="md:flex-1 md:min-h-0 md:overflow-y-auto md:thin-scroll">
        <ul class="space-y-1">
          <li
            v-for="(row, idx) in rows"
            :key="row.monthKey"
            class="flex items-center justify-between px-2 rounded-md min-w-0"
            :class="idx % 2 === 1 ? 'bg-[#e8e8e8] dark:bg-[#171717] py-1.5' : 'py-1'"
          >
            <div class="flex items-center gap-3 min-w-0">
              <span class="inline-flex items-center justify-center w-5 h-5" :title="changeTooltip(idx)">
                <svg v-if="changes[idx]?.abs > 0" class="w-3.5 h-3.5" viewBox="0 0 24 24" fill="#2BCBBA">
                  <path d="M12 5l7 12H5z"/>
                </svg>
                <svg v-else-if="changes[idx]?.abs < 0" class="w-3.5 h-3.5" viewBox="0 0 24 24" fill="#FC5C65">
                  <path d="M12 19L5 7h14z"/>
                </svg>
                <span v-else class="w-2.5 h-2.5 rounded-full bg-gray-400 dark:bg-gray-500 inline-block"></span>
              </span>
              <span class="text-sm text-gray-700 dark:text-gray-300 truncate">
                {{ row.label }}
              </span>
            </div>
            <div class="text-right flex flex-col items-end">
              <span class="text-sm font-medium" :class="row.netWorth >= 0 ? 'text-gray-800 dark:text-gray-200' : 'text-loss'">
                {{ formatCurrency(row.netWorth) }}
              </span>
            </div>
          </li>
        </ul>
      </div>
    </div>
  </aside>
</template>

<script setup lang="ts">
import AnimatedNumber from '@/components/AnimatedNumber.vue'
import type { NetWorthPoint } from '@/composables/useNetWorth'

const props = defineProps<{
  rows: NetWorthPoint[]
  changes: { abs: number; pct: number }[]
  liveNetWorth: number
  formatCurrency: (n: number) => string
}>()

const changeTooltip = (idx: number) => {
  const c = props.changes?.[idx]
  if (!c) return ''
  const absText = props.formatCurrency(Math.abs(c.abs))
  const pctText = typeof c.pct === 'number' ? `${(c.pct * 100).toFixed(2)}%` : null

  if (c.abs > 0) return pctText ? `▲ ${absText} (${pctText})` : `▲ ${absText}`
  if (c.abs < 0) return pctText ? `▼ ${absText} (${pctText})` : `▼ ${absText}`
  return pctText ? `${absText} (${pctText})` : 'No change'
}
</script>

<style scoped>
.thin-scroll::-webkit-scrollbar { width: 6px; }
.thin-scroll::-webkit-scrollbar-thumb { background: rgba(0,0,0,0.15); border-radius: 4px; }
:root.dark .thin-scroll::-webkit-scrollbar-thumb { background: rgba(255,255,255,0.15); }
</style>
