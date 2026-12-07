<script setup lang="ts">
import { useToastStore } from '@/stores/toast'
import { storeToRefs } from 'pinia'

const toast = useToastStore()
const { current } = storeToRefs(toast)

const bgColors = {
  error: 'bg-red-600 dark:bg-red-700',
  warning: 'bg-amber-500 dark:bg-amber-600',
  success: 'bg-green-600 dark:bg-green-700',
  info: 'bg-blue-600 dark:bg-blue-700'
}
</script>

<template>
  <Transition
    enter-active-class="transition-all duration-300 ease-out"
    enter-from-class="opacity-0 -translate-y-full"
    enter-to-class="opacity-100 translate-y-0"
    leave-active-class="transition-all duration-200 ease-in"
    leave-from-class="opacity-100 translate-y-0"
    leave-to-class="opacity-0 -translate-y-full"
  >
    <div
      v-if="current"
      class="fixed top-0 left-0 right-0 z-[9999] flex justify-center pointer-events-none"
    >
      <div
        :class="[
          bgColors[current.type],
          'mt-4 mx-4 px-4 py-3 rounded-lg shadow-lg flex items-center gap-3 pointer-events-auto max-w-md'
        ]"
      >
        <span class="text-white text-sm font-medium">{{ current.message }}</span>

        <button
          v-if="current.action"
          @click="current.action.handler(); toast.hide()"
          class="text-white/90 hover:text-white text-sm font-semibold underline underline-offset-2 whitespace-nowrap"
        >
          {{ current.action.label }}
        </button>

        <button
          @click="toast.hide()"
          class="text-white/70 hover:text-white ml-1 shrink-0"
          aria-label="Dismiss"
        >
          <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12" />
          </svg>
        </button>
      </div>
    </div>
  </Transition>
</template>
