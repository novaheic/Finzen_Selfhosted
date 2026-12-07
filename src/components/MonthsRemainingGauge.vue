<template>
  <div class="flex flex-col items-center justify-center h-full">
    <div 
      class="relative w-36 h-36 max-[1500px]:w-32 max-[1500px]:h-32 max-[1200px]:w-28 max-[1200px]:h-28 max-[900px]:w-24 max-[900px]:h-24 min-[400px]:max-[767px]:w-28 min-[400px]:max-[767px]:h-28 max-[600px]:w-20 max-[600px]:h-20 overflow-visible" 
      role="img" 
      aria-label="Months remaining gauge"
      @mouseenter="isHovered = true"
      @mouseleave="isHovered = false"
    >
      <!-- Background circle -->
      <svg viewBox="0 0 100 100" class="absolute inset-0 w-full h-full -rotate-90 overflow-visible">
        <circle
          cx="50"
          cy="50"
          r="42"
          fill="none"
          :stroke="backgroundStroke"
          stroke-width="3"
        />
        <!-- Filled arc -->
        <circle
          cx="50"
          cy="50"
          r="42"
          fill="none"
          :stroke="fillColor"
          stroke-width="10"
          stroke-linecap="round"
          :stroke-dasharray="`${filledLength} 263.89`"
          :style="ringStyle"
        />
      </svg>
      <!-- Center text -->
      <div class="absolute inset-0 flex items-center justify-center">
        <div class="text-center">
          <div class="text-xs max-[1200px]:text-[10px] max-[900px]:text-[9px] font-semibold text-gray-500 dark:text-gray-400 mb-0.5">Runway</div>
          <div class="text-2xl max-[1500px]:text-xl max-[1200px]:text-lg max-[900px]:text-base max-[600px]:text-sm font-bold text-gray-900 dark:text-gray-100">{{ displayValue }}</div>
          <div class="text-xs max-[1200px]:text-[10px] max-[900px]:text-[9px] text-gray-500 dark:text-gray-400">Months</div>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'

const props = defineProps<{
  value: number
  loading?: boolean
}>()

const isHovered = ref(false)

// Reactive dark mode detection with MutationObserver
const isDark = ref(false)
let darkModeObserver: MutationObserver | null = null

onMounted(() => {
  // Initial check
  if (typeof window !== 'undefined') {
    isDark.value = document.documentElement.classList.contains('dark')
    
    // Watch for class changes on documentElement
    darkModeObserver = new MutationObserver(() => {
      isDark.value = document.documentElement.classList.contains('dark')
    })
    darkModeObserver.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['class']
    })
  }
})

onUnmounted(() => {
  if (darkModeObserver) {
    darkModeObserver.disconnect()
    darkModeObserver = null
  }
})

// Dynamic background stroke color (adapts to dark mode)
const backgroundStroke = computed(() => {
  return isDark.value ? '#404040' : '#DCDCDC'
})

// Calculate percentage: 0 months = 0%, 3 months = 75%, 6 months = 100%
// Linear interpolation: percent = (value / 6) * 100, capped at 100%
const percent = computed(() => {
  const v = Number(props.value || 0)
  if (!isFinite(v) || v <= 0) return 0
  // At 3 months = 75%, so: percent = (value / 3) * 0.75 for values <= 3
  // At 6 months = 100%, so: percent = 0.75 + ((value - 3) / 3) * 0.25 for values > 3
  if (v <= 3) {
    return (v / 3) * 0.75
  } else if (v <= 6) {
    return 0.75 + ((v - 3) / 3) * 0.25
  } else {
    return 1.0
  }
})

// Circumference of circle with radius 42: 2 * π * 42 ≈ 263.89
const filledLength = computed(() => 263.89 * percent.value)

// Helper function to interpolate between two colors
const interpolateColor = (color1: string, color2: string, factor: number): string => {
  // Clamp factor between 0 and 1
  factor = Math.max(0, Math.min(1, factor))
  
  // Parse hex colors to RGB
  const hex1 = color1.replace('#', '')
  const hex2 = color2.replace('#', '')
  
  const r1 = parseInt(hex1.substring(0, 2), 16)
  const g1 = parseInt(hex1.substring(2, 4), 16)
  const b1 = parseInt(hex1.substring(4, 6), 16)
  
  const r2 = parseInt(hex2.substring(0, 2), 16)
  const g2 = parseInt(hex2.substring(2, 4), 16)
  const b2 = parseInt(hex2.substring(4, 6), 16)
  
  // Interpolate
  const r = Math.round(r1 + (r2 - r1) * factor)
  const g = Math.round(g1 + (g2 - g1) * factor)
  const b = Math.round(b1 + (b2 - b1) * factor)
  
  // Convert back to hex
  return `#${[r, g, b].map(x => x.toString(16).padStart(2, '0')).join('')}`
}

// Colors from spending trends palette
const PALETTE_RED = '#fc5c65'    // Red for low values (0 months)
const PALETTE_YELLOW = '#f7b731'  // Yellow/orange for medium values (3 months)
const PALETTE_TEAL = '#2bcbba'    // Teal for high values (6+ months) - matches theme

const fillColor = computed(() => {
  const v = Number(props.value || 0)
  if (!isFinite(v) || v <= 0) return PALETTE_RED // red at 0
  
  // Smooth gradient using palette colors: red (0) -> yellow (3) -> teal (4+)
  if (v <= 3) {
    // Interpolate between red and yellow
    const factor = v / 3
    return interpolateColor(PALETTE_RED, PALETTE_YELLOW, factor)
  } else if (v <= 4) {
    // Interpolate between yellow and teal
    const factor = (v - 3) / 1
    return interpolateColor(PALETTE_YELLOW, PALETTE_TEAL, factor)
  } else {
    return PALETTE_TEAL // teal at 4+ months
  }
})

const displayValue = computed(() => {
  if (props.loading) return '--'
  const v = Number(props.value || 0)
  if (!isFinite(v)) return '0.0'
  return v.toFixed(1)
})

const ringStyle = computed(() => ({
  filter: isHovered.value ? `drop-shadow(0 0 8px ${fillColor.value}66)` : 'none',
  transition: 'filter 120ms ease-out'
}))
</script>

