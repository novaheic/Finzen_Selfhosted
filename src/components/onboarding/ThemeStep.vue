<template>
  <div class="space-y-6 py-4">
    <div class="text-center">
      <h2 class="text-2xl font-montserrat font-bold mb-2 text-black dark:text-white">
        Light mode or dark mode?
      </h2>
      <p class="text-sm text-black/70 dark:text-white/70">
        Don't know, don't care? Just hit continue.
      </p>
    </div>

    <div class="grid grid-cols-3 gap-4 max-w-lg mx-auto">
      <button
        v-for="option in themeOptions"
        :key="option.value"
        @click="selectTheme(option.value)"
        :class="[
          'sidebar-item basic3d-light dark:basic3d-dark px-6 py-8 text-base font-montserrat font-semibold rounded-lg transition-all duration-300 flex flex-col items-center justify-center gap-3',
          selectedTheme === option.value ? 'basic3d-light-active dark:basic3d-dark-active' : ''
        ]"
        :aria-label="`Switch to ${option.label} mode`"
        :aria-pressed="selectedTheme === option.value"
      >
        <!-- Light Theme Icon -->
        <svg
          v-if="option.value === 'light'"
          :class="[
            'w-8 h-8 transition-all duration-300',
            selectedTheme === option.value ? 'text-yellow-500' : 'text-content-secondary'
          ]"
          viewBox="0 0 24 24"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
        >
          <!-- Sun rays (animated when selected) -->
          <g v-if="selectedTheme === option.value" class="animate-spin-slow origin-center">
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
            :fill="selectedTheme === option.value ? 'currentColor' : 'none'"
            :stroke="selectedTheme === option.value ? 'currentColor' : 'currentColor'"
            :stroke-width="selectedTheme === option.value ? '0' : '2'"
            class="transition-all duration-300"
          />
        </svg>

        <!-- Dark Theme Icon -->
        <svg
          v-else-if="option.value === 'dark'"
          :class="[
            'w-8 h-8 transition-all duration-300',
            selectedTheme === option.value ? 'text-blue-400' : 'text-content-secondary'
          ]"
          viewBox="0 0 24 24"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
        >
          <!-- Moon shape -->
          <path
            d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"
            :fill="selectedTheme === option.value ? 'currentColor' : 'none'"
            :stroke="selectedTheme === option.value ? 'currentColor' : 'currentColor'"
            :stroke-width="selectedTheme === option.value ? '0' : '2'"
            class="transition-all duration-300"
          />
          <!-- Stars (appear when selected) -->
          <g v-if="selectedTheme === option.value" class="animate-pulse">
            <circle cx="17" cy="5" r="0.5" fill="currentColor" opacity="0.8" />
            <circle cx="19" cy="8" r="0.5" fill="currentColor" opacity="0.6" />
            <circle cx="16" cy="7" r="0.5" fill="currentColor" opacity="0.7" />
          </g>
        </svg>

        <!-- System Theme Icon -->
        <svg
          v-else-if="option.value === 'system'"
          :class="[
            'w-8 h-8 transition-all duration-300',
            selectedTheme === option.value ? 'text-content-primary' : 'text-content-secondary'
          ]"
          viewBox="0 0 24 24"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
        >
          <!-- Monitor/Laptop screen (outline only, subtle pulse when active) -->
          <rect
            x="2"
            y="4"
            width="20"
            height="14"
            rx="2"
            fill="none"
            stroke="currentColor"
            :stroke-width="selectedTheme === option.value ? '2.5' : '2'"
            :class="[
              'transition-all duration-300',
              selectedTheme === option.value ? 'animate-pulse-subtle' : ''
            ]"
          />
          <!-- Monitor stand -->
          <path
            d="M8 18v2M16 18v2M6 20h12"
            stroke="currentColor"
            stroke-width="2"
            stroke-linecap="round"
            :opacity="selectedTheme === option.value ? '0.8' : '0.5'"
            class="transition-all duration-300"
          />
          <!-- Light/Dark split indicator - alternating fade and scale animation when active -->
          <!-- Light side (yellow) -->
          <circle
            cx="8"
            cy="11"
            r="2"
            fill="#eab308"
            :opacity="selectedTheme === option.value ? '0.9' : '0'"
            :class="[
              'transition-opacity duration-300 origin-center',
              selectedTheme === option.value ? 'animate-fade-grow-alternate' : ''
            ]"
          />
          <!-- Dark side (blue) -->
          <circle
            cx="16"
            cy="11"
            r="2"
            fill="#60a5fa"
            :opacity="selectedTheme === option.value ? '0.9' : '0'"
            :class="[
              'transition-opacity duration-300 origin-center',
              selectedTheme === option.value ? 'animate-fade-grow-alternate-reverse' : ''
            ]"
          />
        </svg>

        <span class="transition-all duration-300">
          {{ option.label }}
        </span>
      </button>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref } from 'vue'
import { useTheme } from '@/composables/useTheme'
import { useOnboarding } from '@/composables/useOnboarding'

const { setTheme } = useTheme()
const { onboardingData, setTheme: setThemeInOnboarding } = useOnboarding()

const selectedTheme = ref(onboardingData.value.theme)

const themeOptions = [
  { value: 'light' as const, label: 'Light' },
  { value: 'dark' as const, label: 'Dark' },
  { value: 'system' as const, label: 'System' }
]

const selectTheme = (theme: any) => {
  selectedTheme.value = theme
  setThemeInOnboarding(theme)
  setTheme(theme as any)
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

@keyframes pulse-subtle {
  0%, 100% {
    opacity: 1;
  }
  50% {
    opacity: 0.85;
  }
}

.animate-pulse-subtle {
  animation: pulse-subtle 3s ease-in-out infinite;
}

@keyframes fade-grow-alternate {
  0%, 100% {
    opacity: 0.6;
    transform: scale(0.85);
  }
  50% {
    opacity: 1;
    transform: scale(1.15);
  }
}

@keyframes fade-grow-alternate-reverse {
  0%, 100% {
    opacity: 1;
    transform: scale(1.15);
  }
  50% {
    opacity: 0.6;
    transform: scale(0.85);
  }
}

.animate-fade-grow-alternate {
  animation: fade-grow-alternate 2.5s ease-in-out infinite;
}

.animate-fade-grow-alternate-reverse {
  animation: fade-grow-alternate-reverse 2.5s ease-in-out infinite;
}
</style>
