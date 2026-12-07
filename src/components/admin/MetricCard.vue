<template>
  <div class="bg-white dark:bg-gray-800 rounded-lg shadow p-6">
    <div class="flex items-center justify-between">
      <div class="flex-1">
        <p class="text-sm font-medium text-gray-600 dark:text-gray-400">
          {{ title }}
        </p>
        <div class="mt-2">
          <div v-if="loading" class="animate-pulse">
            <div class="h-8 bg-gray-200 dark:bg-gray-700 rounded w-20"></div>
          </div>
          <p v-else class="text-3xl font-semibold" :class="valueColor">
            {{ formattedValue }}
          </p>
        </div>
        <p v-if="subtitle" class="mt-2 text-xs text-gray-500 dark:text-gray-400">
          {{ subtitle }}
        </p>
      </div>
      <div
        class="flex-shrink-0 w-12 h-12 flex items-center justify-center rounded-lg text-2xl"
        :class="iconBgColor"
      >
        {{ icon }}
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'

interface Props {
  title: string
  value: number
  loading?: boolean
  icon?: string
  color?: 'blue' | 'green' | 'purple' | 'indigo' | 'cyan' | 'teal' | 'red' | 'orange'
  subtitle?: string
}

const props = withDefaults(defineProps<Props>(), {
  loading: false,
  icon: '📊',
  color: 'blue'
})

const formattedValue = computed(() => {
  return props.value.toLocaleString()
})

const valueColor = computed(() => {
  const colors = {
    blue: 'text-blue-600 dark:text-blue-400',
    green: 'text-green-600 dark:text-green-400',
    purple: 'text-purple-600 dark:text-purple-400',
    indigo: 'text-indigo-600 dark:text-indigo-400',
    cyan: 'text-cyan-600 dark:text-cyan-400',
    teal: 'text-teal-600 dark:text-teal-400',
    red: 'text-red-600 dark:text-red-400',
    orange: 'text-orange-600 dark:text-orange-400'
  }
  return colors[props.color]
})

const iconBgColor = computed(() => {
  const colors = {
    blue: 'bg-blue-100 dark:bg-blue-900',
    green: 'bg-green-100 dark:bg-green-900',
    purple: 'bg-purple-100 dark:bg-purple-900',
    indigo: 'bg-indigo-100 dark:bg-indigo-900',
    cyan: 'bg-cyan-100 dark:bg-cyan-900',
    teal: 'bg-teal-100 dark:bg-teal-900',
    red: 'bg-red-100 dark:bg-red-900',
    orange: 'bg-orange-100 dark:bg-orange-900'
  }
  return colors[props.color]
})
</script>
