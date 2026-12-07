<template>
  <span class="odometer" :style="{ '--digit-offset': offset }"><!--
    --><span
      v-for="(char, index) in displayChars"
      :key="index"
      class="odometer-char"
    ><!--
      --><template v-if="!char.isDigit">{{ char.value }}</template><!--
      --><span v-else class="odometer-digit"><span
          class="odometer-track"
          :class="{ 'odometer-spinning': isLoading }"
          :style="getTrackStyle(char.digit, index)"
        ><span class="odometer-value">0</span><span class="odometer-value">1</span><span class="odometer-value">2</span><span class="odometer-value">3</span><span class="odometer-value">4</span><span class="odometer-value">5</span><span class="odometer-value">6</span><span class="odometer-value">7</span><span class="odometer-value">8</span><span class="odometer-value">9</span></span></span><!--
 --></span><!--
--></span>
</template>

<script setup lang="ts">
import { ref, watch, computed } from 'vue'

const props = withDefaults(defineProps<{
  value: number
  duration?: number
  formatter?: (n: number) => string
  offset?: string
  isLoading?: boolean
}>(), {
  duration: 300,
  formatter: (n: number) => n.toFixed(2),
  offset: '0.15em',
  isLoading: false
})

// Current formatted value
const formattedValue = ref(props.formatter(props.value))

// Parse formatted string into characters
const displayChars = computed(() => {
  const chars: Array<{ value: string; isDigit: boolean; digit: number }> = []
  
  for (const char of formattedValue.value) {
    const isDigit = /\d/.test(char)
    chars.push({
      value: char,
      isDigit,
      digit: isDigit ? parseInt(char, 10) : 0
    })
  }
  
  return chars
})

const getTrackStyle = (digit: number, index: number) => {
  if (props.isLoading) {
    // When loading, use CSS animation (no inline transform)
    return {
      animationDelay: `${index * 80}ms`
    }
  }
  return {
    transform: `translateY(${-digit * 10}%)`,
    transition: `transform ${props.duration}ms cubic-bezier(0.4, 0, 0.2, 1)`
  }
}

// Watch for value changes
watch(() => props.value, (newValue) => {
  formattedValue.value = props.formatter(newValue)
}, { immediate: true })

// Watch for formatter changes
watch(() => props.formatter, (newFormatter) => {
  formattedValue.value = newFormatter(props.value)
})
</script>

<style scoped>
.odometer {
  display: inline;
  font-variant-numeric: tabular-nums;
  overflow: visible;
}

.odometer-char {
  display: inline;
}

.odometer-digit {
  display: inline-block;
  height: 1em;
  line-height: 1;
  overflow: hidden;
  vertical-align: baseline;
  position: relative;
  top: var(--digit-offset, 0.1em);
}

.odometer-track {
  display: block;
  will-change: transform;
}

.odometer-spinning {
  animation: digit-spin 600ms linear infinite;
}

@keyframes digit-spin {
  0% { transform: translateY(0); }
  100% { transform: translateY(-100%); }
}

.odometer-value {
  display: block;
  height: 1em;
  line-height: 1;
  text-align: center;
}
</style>
