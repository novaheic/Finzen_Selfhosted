<template>
  <div class="relative" ref="rootRef">
    <input
      ref="inputRef"
      v-model="searchTerm"
      @focus="handleFocus"
      @blur="handleBlur"
      @keydown="handleKeydown"
      :placeholder="placeholder"
      :class="[
        inputClasses,
        errorClass
      ]"
      autocomplete="off"
    />

    <!-- Non-teleported dropdown (default) -->
    <div
      v-if="!teleport && showDropdown && filteredOptions.length > 0"
      class="absolute z-20 mt-1 bg-[#F9F9F9] dark:bg-[#111111] border border-black/10 dark:border-white/10 rounded-lg shadow-lg w-full max-h-60 overflow-auto"
    >
      <div
        v-for="(option, index) in filteredOptions"
        :key="option.value"
        @mousedown="selectOption(option)"
        @mouseenter="highlightedIndex = index"
        :class="[
          'px-3 py-2 cursor-pointer text-sm font-montserrat border-b border-black/5 dark:border-white/5 last:border-b-0 transition-colors',
          index === highlightedIndex
            ? 'bg-blue-100 dark:bg-blue-900/40 text-blue-800 dark:text-blue-200'
            : 'hover:bg-[#F0F0F0] dark:hover:bg-[#1A1A1A] text-black dark:text-white'
        ]"
      >
        {{ option.label }}
      </div>
    </div>

    <!-- Teleported dropdown (for modals on desktop) -->
    <Teleport to="body" :disabled="!shouldTeleport">
      <div
        v-if="teleport && showDropdown && filteredOptions.length > 0"
        ref="dropdownRef"
        :style="shouldTeleport ? dropdownStyle : {}"
        :class="[
          'bg-[#F9F9F9] dark:bg-[#111111] border border-black/10 dark:border-white/10 rounded-lg shadow-lg overflow-auto',
          shouldTeleport ? '' : 'absolute z-20 mt-1 w-full max-h-60'
        ]"
      >
        <div
          v-for="(option, index) in filteredOptions"
          :key="option.value"
          @mousedown="selectOption(option)"
          @mouseenter="highlightedIndex = index"
          :class="[
            'px-3 py-2 cursor-pointer text-sm font-montserrat border-b border-black/5 dark:border-white/5 last:border-b-0 transition-colors',
            index === highlightedIndex
              ? 'bg-blue-100 dark:bg-blue-900/40 text-blue-800 dark:text-blue-200'
              : 'hover:bg-[#F0F0F0] dark:hover:bg-[#1A1A1A] text-black dark:text-white'
          ]"
        >
          {{ option.label }}
        </div>
      </div>
    </Teleport>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, watch, nextTick, onMounted, onUnmounted } from 'vue'
import { useDropdownPosition } from '@/composables/useDropdownPosition'

interface Option {
  value: string
  label: string
}

interface Props {
  modelValue: string
  options: Option[]
  placeholder?: string
  errorClass?: string
  clearOnFocus?: boolean // Clear value when input is focused
  teleport?: boolean // Teleport dropdown to body (useful in modals)
  variant?: 'inline' | 'modal' // Styling variant: inline (default) for tables, modal for modals
}

interface Emits {
  (e: 'update:modelValue', value: string): void
  (e: 'select', option: Option): void
}

const props = withDefaults(defineProps<Props>(), {
  clearOnFocus: false,
  teleport: false,
  variant: 'inline'
})

// Computed input classes based on variant
const inputClasses = computed(() => {
  if (props.variant === 'modal') {
    return 'input w-full h-10 text-sm placeholder:text-black/50 dark:placeholder:text-white/50 font-montserrat font-medium border-0 bg-[#F9F9F9] dark:bg-[#111111]'
  }
  // Default inline variant (original styling)
  return 'border-none rounded px-2 py-1 text-[0.83rem] w-full dark:bg-zinc-700 dark:border-zinc-600 dark:text-gray-200'
})
const emit = defineEmits<Emits>()

const inputRef = ref<HTMLInputElement | null>(null)
const rootRef = ref<HTMLElement | null>(null)
const dropdownRef = ref<HTMLElement | null>(null)
const searchTerm = ref('')
const showDropdown = ref(false)
const highlightedIndex = ref(0)

// Detect if we should teleport (desktop only)
const shouldTeleport = ref(window.innerWidth >= 1024)

// Update on resize
const handleResize = () => {
  shouldTeleport.value = window.innerWidth >= 1024
}

// Use improved dropdown positioning (only when teleported)
const { dropdownStyle, updatePosition } = useDropdownPosition({
  triggerRef: inputRef,
  isOpen: showDropdown
})

// Update position when dropdown opens (only for teleported/desktop)
watch(showDropdown, (show) => {
  if (show && props.teleport && shouldTeleport.value) {
    // Double nextTick to ensure DOM is fully rendered
    nextTick(() => {
      nextTick(updatePosition)
    })
  }
})

// Filter options based on search term (case-insensitive, partial matches)
const filteredOptions = computed(() => {
  if (!searchTerm.value.trim()) {
    return props.options
  }
  
  const term = searchTerm.value.toLowerCase()
  return props.options.filter(option => 
    option.label.toLowerCase().includes(term)
  )
})

// Watch for external value changes
watch(() => props.modelValue, (newValue) => {
  const selectedOption = props.options.find(opt => opt.value === newValue)
  searchTerm.value = selectedOption?.label || ''
})

// Watch for options changes to update display if value is already set
watch(() => props.options, () => {
  if (props.modelValue) {
    const selectedOption = props.options.find(opt => opt.value === props.modelValue)
    if (selectedOption && searchTerm.value !== selectedOption.label) {
      searchTerm.value = selectedOption.label
    }
  }
}, { immediate: true })

// Reset highlighted index when filtered options change
watch(filteredOptions, () => {
  highlightedIndex.value = 0
})

const selectOption = (option: Option) => {
  searchTerm.value = option.label
  emit('update:modelValue', option.value)
  emit('select', option)
  showDropdown.value = false
  // Keep focus on input after selection
  nextTick(() => {
    inputRef.value?.focus()
  })
}

const handleKeydown = (event: KeyboardEvent) => {
  if (!showDropdown.value) {
    if (event.key === 'Enter') {
      showDropdown.value = true
      event.preventDefault()
      event.stopPropagation()
      return
    }
    return
  }

  // When dropdown is open, prevent event from bubbling to parent handlers
  if (['ArrowDown', 'ArrowUp', 'Enter', 'Escape'].includes(event.key)) {
    event.preventDefault()
    event.stopPropagation()
  }

  switch (event.key) {
    case 'ArrowDown':
      highlightedIndex.value = (highlightedIndex.value + 1) % filteredOptions.value.length
      // Scroll selected item into view
      nextTick(() => {
        const dropdown = props.teleport ? dropdownRef.value : rootRef.value?.querySelector('.absolute.z-20')
        const items = dropdown?.querySelectorAll('.px-3.py-2.cursor-pointer')
        const selected = items?.[highlightedIndex.value] as HTMLElement
        selected?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
      })
      break

    case 'ArrowUp':
      highlightedIndex.value = highlightedIndex.value === 0
        ? filteredOptions.value.length - 1
        : highlightedIndex.value - 1
      // Scroll selected item into view
      nextTick(() => {
        const dropdown = props.teleport ? dropdownRef.value : rootRef.value?.querySelector('.absolute.z-20')
        const items = dropdown?.querySelectorAll('.px-3.py-2.cursor-pointer')
        const selected = items?.[highlightedIndex.value] as HTMLElement
        selected?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
      })
      break

    case 'Enter':
      if (filteredOptions.value[highlightedIndex.value]) {
        selectOption(filteredOptions.value[highlightedIndex.value])
      }
      break

    case 'Escape':
      showDropdown.value = false
      break
  }
}

const handleFocus = () => {
  showDropdown.value = true

  // Immediately update position for teleported dropdowns on desktop
  if (props.teleport && shouldTeleport.value) {
    requestAnimationFrame(() => {
      updatePosition()
    })
  }

  // Clear value if clearOnFocus is enabled
  if (props.clearOnFocus && props.modelValue) {
    searchTerm.value = ''
    emit('update:modelValue', '')
  }
}

const handleBlur = () => {
  // Delay hiding dropdown to allow for option clicks
  setTimeout(() => {
    showDropdown.value = false
  }, 150)
}

// Close dropdown on clicks outside this component so only one dropdown is open at a time
const handleClickOutside = (event: MouseEvent) => {
  if (!showDropdown.value) return
  const target = event.target as HTMLElement | null
  if (!target || !rootRef.value) return
  if (rootRef.value.contains(target)) return
  // Also check if clicking inside teleported dropdown
  if (props.teleport && dropdownRef.value?.contains(target)) return
  showDropdown.value = false
}

onMounted(() => {
  document.addEventListener('click', handleClickOutside)
  window.addEventListener('resize', handleResize)
})

onUnmounted(() => {
  document.removeEventListener('click', handleClickOutside)
  window.removeEventListener('resize', handleResize)
})

// Expose focus method for parent components
const focus = () => {
  nextTick(() => {
    inputRef.value?.focus()
  })
}

defineExpose({ focus })
</script>
