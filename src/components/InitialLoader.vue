<template>
  <div class="fixed inset-0 z-[9999] bg-[#E9E9E9] dark:bg-[#121212] flex items-center justify-center border-0 p-4">
      <div class="flex flex-col items-center gap-12 sm:gap-24 border-0 w-full max-w-full">
        <!-- Logo and Title in one line -->
        <div class="flex items-center gap-3 sm:gap-8 border-0 px-2">
          <img :src="logoLight" alt="Finzen Logo" class="w-16 h-16 sm:w-24 sm:h-24 md:w-32 md:h-32 dark:hidden border-0 pointer-events-none flex-shrink-0" />
          <img :src="logoDark" alt="Finzen Logo" class="w-16 h-16 sm:w-24 sm:h-24 md:w-32 md:h-32 hidden dark:block border-0 pointer-events-none flex-shrink-0" />
          <h1 class="text-4xl sm:text-6xl md:text-8xl lg:text-9xl font-montserrat font-extrabold text-content-primary tracking-logo border-0 whitespace-nowrap">Finzen</h1>
        </div>

        <!-- Loading bar -->
        <div class="w-full sm:w-[528px] max-w-[75vw] sm:max-w-[70vw] border-0">
          <div class="h-4 sm:h-5 w-full bg-[#E9E9E9] dark:bg-[#121212] rounded-full overflow-hidden preloader-track border-0">
            <div
              class="h-4 sm:h-5 bg-black dark:bg-white rounded-full border-0"
              :class="{ 'progress-stuck': isProgressStuck }"
              :style="{ width: progressBarWidth }"
            ></div>
          </div>
        </div>
      </div>
    </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { storeToRefs } from 'pinia'
import { useLoadingStore } from '@/stores/loading'
// Import logos as assets - Vite will inline them automatically (under 6KB)
import logoLight from '@/assets/icons/logo-light.webp'
import logoDark from '@/assets/icons/logo-dark.webp'

const store = useLoadingStore()
const { progress, isProgressStuck } = storeToRefs(store)

const progressBarWidth = computed(() => `${Math.max(0, Math.min(100, progress.value))}%`)
</script>

<style scoped>
/* Loading bar track inset shadows */
.preloader-track {
  box-shadow:
    inset -2px -2px 3px 0px rgba(255, 255, 255, 0.8),
    inset 2px 2px 4px 0px rgba(0, 0, 0, 0.25);
}

/* Stuck progress animation - infinite looping segment when loading is stuck at 95%+ */
.progress-stuck {
  background: linear-gradient(
    90deg,
    currentColor 0%,
    currentColor 70%,
    rgba(255, 255, 255, 0.4) 85%,
    currentColor 100%
  ) !important;
  background-size: 200% 100% !important;
  animation: loading-loop 1.5s linear infinite;
}

/* Dark mode: adjust the highlight color for the looping segment */
:global(.dark) .progress-stuck {
  background: linear-gradient(
    90deg,
    currentColor 0%,
    currentColor 70%,
    rgba(0, 0, 0, 0.3) 85%,
    currentColor 100%
  ) !important;
  background-size: 200% 100% !important;
}

@keyframes loading-loop {
  0% {
    background-position: 200% 0;
  }
  100% {
    background-position: -100% 0;
  }
}
</style>

<style>
/* Dark mode shadows - unscoped to ensure it works */
.dark .preloader-track {
  box-shadow:
    inset 2px 2px 4px 0px rgba(0, 0, 0, 0.9),
    inset -1px -1px 3px 0px rgba(174, 174, 174, 0.25);
}
</style>


