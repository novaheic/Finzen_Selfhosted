<template>
  <div class="flex gap-2">
    <button
      v-for="option in themeOptions"
      :key="option.value"
      @click="handleThemeChange(option.value)"
      :class="[
        'sidebar-item basic3d-light dark:basic3d-dark px-3 py-2 text-sm font-montserrat font-semibold rounded-lg transition-all duration-300 flex items-center justify-center gap-2',
        theme === option.value ? 'basic3d-light-active dark:basic3d-dark-active' : ''
      ]"
      :aria-label="`Switch to ${option.label} mode`"
      :aria-pressed="theme === option.value"
    >
      <!-- Sun Icon -->
      <svg
        v-if="option.value === 'light'"
        :class="[
          'w-5 h-5 transition-all duration-300',
          theme === option.value ? 'text-yellow-500' : 'text-content-secondary'
        ]"
        viewBox="0 0 24 24"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
      >
        <!-- Sun rays (animated when selected) -->
        <g v-if="theme === option.value" class="animate-spin-slow origin-center">
          <line x1="12" y1="1" x2="12" y2="3" stroke="currentColor" stroke-width="2" stroke-linecap="round" />
          <line x1="12" y1="21" x2="12" y2="23" stroke="currentColor" stroke-width="2" stroke-linecap="round" />
          <line x1="4.22" y1="4.22" x2="5.64" y2="5.64" stroke="currentColor" stroke-width="2" stroke-linecap="round" />
          <line x1="18.36" y1="18.36" x2="19.78" y2="19.78" stroke="currentColor" stroke-width="2" stroke-linecap="round" />
          <line x1="1" y1="12" x2="3" y2="12" stroke="currentColor" stroke-width="2" stroke-linecap="round" />
          <line x1="21" y1="12" x2="23" y2="12" stroke="currentColor" stroke-width="2" stroke-linecap="round" />
          <line x1="4.22" y1="19.78" x2="5.64" y2="18.36" stroke="currentColor" stroke-width="2" stroke-linecap="round" />
          <line x1="18.36" y1="5.64" x2="19.78" y2="4.22" stroke="currentColor" stroke-width="2" stroke-linecap="round" />
        </g>
        <!-- Sun circle -->
        <circle
          cx="12"
          cy="12"
          r="5"
          :fill="theme === option.value ? 'currentColor' : 'none'"
          :stroke="theme === option.value ? 'currentColor' : 'currentColor'"
          :stroke-width="theme === option.value ? '0' : '2'"
          class="transition-all duration-300"
        />
      </svg>

      <!-- Moon Icon -->
      <svg
        v-else
        :class="[
          'w-5 h-5 transition-all duration-300',
          theme === option.value ? 'text-blue-400' : 'text-content-secondary'
        ]"
        viewBox="0 0 24 24"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
      >
        <!-- Moon shape -->
        <path
          d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"
          :fill="theme === option.value ? 'currentColor' : 'none'"
          :stroke="theme === option.value ? 'currentColor' : 'currentColor'"
          :stroke-width="theme === option.value ? '0' : '2'"
          class="transition-all duration-300"
        />
        <!-- Stars (appear when selected) -->
        <g v-if="theme === option.value" class="animate-pulse">
          <circle cx="17" cy="5" r="0.5" fill="currentColor" opacity="0.8" />
          <circle cx="19" cy="8" r="0.5" fill="currentColor" opacity="0.6" />
          <circle cx="16" cy="7" r="0.5" fill="currentColor" opacity="0.7" />
        </g>
      </svg>

      <span class="transition-all duration-300">
        {{ option.label }}
      </span>
    </button>
  </div>
</template>

<script setup lang="ts">
import { useTheme } from '@/composables/useTheme'

const { theme, setTheme } = useTheme()

const themeOptions = [
  { value: 'light' as const, label: 'Light' },
  { value: 'dark' as const, label: 'Dark' }
]

const handleThemeChange = async (newTheme: 'light' | 'dark') => {
  await setTheme(newTheme)
}
</script>

<style scoped>
@keyframes spin-slow {
  from {
    transform: rotate(0deg);
  }
  to {
    transform: rotate(360deg);
  }
}

.animate-spin-slow {
  animation: spin-slow 8s linear infinite;
}
</style>
