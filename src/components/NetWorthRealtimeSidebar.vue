<template>
  <aside class="w-full md:w-80 md:pl-6">
    <div class="card p-3 mb-4">
      <div class="flex flex-col gap-1">
        <p class="text-sm text-gray-600 dark:text-gray-400">{{ titleOverride || 'Current Net Worth' }}</p>
        <p class="text-3xl font-bold" :class="displayValue >= 0 ? 'text-gray-900 dark:text-gray-100' : 'text-loss'">
          {{ formatCurrency(displayValue) }}
        </p>
      </div>

      <div class="mt-3">
        <div class="flex items-center gap-3">
          <span class="text-sm text-gray-600 dark:text-gray-400">Change</span>
          <span
            class="text-xs font-semibold"
            :class="changeAbs >= 0 ? 'text-profit' : 'text-loss'"
          >
            {{ changeAbs >= 0 ? '▲' : '▼' }} {{ formatCurrency(Math.abs(changeAbs)) }}
          </span>
          <span
            class="text-[10px] font-semibold"
            :class="changePct >= 0 ? 'text-profit' : 'text-loss'"
          >
            {{ (changePct * 100).toFixed(2) }}%
          </span>
        </div>
      </div>
    </div>
  </aside>
</template>

<script setup lang="ts">
import { computed } from 'vue'
const props = defineProps<{
  liveNetWorth: number
  changeAbs: number
  changePct: number
  titleOverride?: string
  valueOverride?: number
  formatCurrency: (n: number) => string
}>()

const displayValue = computed(() => {
  if (typeof props.valueOverride === 'number' && isFinite(props.valueOverride)) return props.valueOverride
  return Number(props.liveNetWorth || 0)
})
</script>

<style scoped>
</style>
