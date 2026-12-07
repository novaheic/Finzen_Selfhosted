<template>
  <div class="bg-gradient-to-r from-green-500 to-green-600 dark:from-green-600 dark:to-green-700 rounded-lg shadow-md p-4">
    <div class="flex items-center justify-between">
      <div class="flex items-center space-x-4">
        <div class="flex items-center justify-center w-10 h-10 bg-white/20 rounded-full">
          <span class="text-2xl">🟢</span>
        </div>
        <div>
          <h3 class="text-sm font-medium text-white/90">
            Currently Active Users
          </h3>
          <p class="text-xs text-white/70 mt-0.5">
            Active in the last 5 minutes
          </p>
        </div>
      </div>
      <div class="text-right">
        <div v-if="loading" class="animate-pulse">
          <div class="h-10 w-20 bg-white/20 rounded"></div>
        </div>
        <div v-else class="text-4xl font-bold text-white">
          {{ currentlyActive.toLocaleString() }}
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { useAdminMetrics } from '@/composables/useAdminMetrics'

const { currentlyActive, loading } = useAdminMetrics('30d')
</script>
