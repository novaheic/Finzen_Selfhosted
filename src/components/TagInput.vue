<template>
  <div class="relative" ref="rootRef">
    <!-- Selected Tag Display -->
    <div
      v-if="selectedTag"
      :class="[selectedTagClasses, 'flex items-center justify-between']"
      tabindex="0"
      @keydown="handleKeydown"
    >
      <span class="inline-flex items-center px-2 py-1 rounded-full text-xs bg-blue-100 text-blue-800 dark:bg-blue-900/40 dark:text-blue-100">
        {{ selectedTag }}
      </span>
      <button
        v-if="!props.readonly"
        type="button"
        @click.stop="clearSelectedTag"
        @mousedown.stop
        class="ml-2 text-gray-400 hover:text-gray-600 text-xs"
      >
        ✕
      </button>
    </div>

    <!-- Tag Input (when no tag selected) -->
    <input
      v-else
      ref="inputRef"
      v-model="inputValue"
      @focus="handleFocus"
      @blur="handleBlur"
      @keydown="handleKeydown"
      @input="handleInput"
      :placeholder="placeholder"
      :disabled="props.readonly"
      :class="[
        inputClasses,
        props.readonly ? 'opacity-50 cursor-not-allowed' : ''
      ]"
    />

    <!-- Tag Suggestions (non-teleported) -->
    <div
      v-if="!teleport && !selectedTag && showSuggestions && (displayTags.length > 0 || inputValue.trim())"
      :class="dropdownClasses"
    >
      <!-- Recent Tags (bubbles) -->
      <div v-if="displayTags.length > 0" class="p-2">
        <div class="text-xs text-gray-500 dark:text-gray-400 mb-2">Recent Tags</div>
        <div class="flex flex-wrap gap-1">
          <button
            v-for="tag in displayTags"
            :key="tag.id"
            type="button"
            @mousedown.prevent="selectTag(tag.tag_name)"
            :class="[
              'px-2 py-1 text-xs rounded-full transition-colors focus:outline-none focus:ring-0 focus-visible:ring-0',
              selectedIndex === displayTags.indexOf(tag)
                ? 'bg-blue-100 text-blue-700 dark:bg-blue-900/40 dark:text-blue-200'
                : 'bg-gray-100 text-gray-700 hover:bg-gray-200 dark:bg-zinc-700 dark:text-gray-200 dark:hover:bg-zinc-600'
            ]"
          >
            {{ tag.tag_name }}
          </button>
        </div>
      </div>

      <!-- New Tag Option -->
      <div v-if="inputValue.trim() && !isExactMatch" class="border-t border-black/10 dark:border-white/10">
        <button
          type="button"
          @mousedown.prevent="selectTag(inputValue.trim())"
          :class="[
            'block w-full text-left px-3 py-2 text-sm font-montserrat transition-colors text-black dark:text-white focus:outline-none focus:ring-0 focus-visible:ring-0',
            selectedIndex === displayTags.length
              ? 'bg-blue-100 dark:bg-blue-900/40 text-blue-800 dark:text-blue-200'
              : 'hover:bg-[#F0F0F0] dark:hover:ring-1 dark:hover:ring-white/30'
          ]"
        >
          <span class="text-green-600 dark:text-green-400">+ Create:</span> "{{ inputValue.trim() }}"
        </button>
      </div>
    </div>

    <!-- Tag Suggestions (teleported to body on desktop only) -->
    <Teleport to="body" :disabled="!shouldTeleport">
      <div
        v-if="teleport && !selectedTag && showSuggestions && (displayTags.length > 0 || inputValue.trim())"
        :class="shouldTeleport ? dropdownClasses : 'absolute z-20 mt-1 bg-[#F9F9F9] dark:bg-[#111111] border border-black/10 dark:border-white/10 rounded-lg shadow-lg w-full max-h-48 overflow-auto'"
        :style="shouldTeleport ? dropdownStyle : {}"
      >
        <!-- Recent Tags (bubbles) -->
        <div v-if="displayTags.length > 0" class="p-2">
          <div class="text-xs text-gray-500 dark:text-gray-400 mb-2">Recent Tags</div>
          <div class="flex flex-wrap gap-1">
            <button
              v-for="tag in displayTags"
              :key="tag.id"
              type="button"
              @mousedown.prevent="selectTag(tag.tag_name)"
              :class="[
                'px-2 py-1 text-xs rounded-full transition-colors focus:outline-none focus:ring-0 focus-visible:ring-0',
                selectedIndex === displayTags.indexOf(tag)
                  ? 'bg-blue-100 text-blue-700 dark:bg-blue-900/40 dark:text-blue-200'
                  : 'bg-gray-100 text-gray-700 hover:bg-gray-200 dark:bg-zinc-700 dark:text-gray-200 dark:hover:bg-zinc-600'
              ]"
            >
              {{ tag.tag_name }}
            </button>
          </div>
        </div>

        <!-- New Tag Option -->
        <div v-if="inputValue.trim() && !isExactMatch" class="border-t border-black/10 dark:border-white/10">
          <button
            type="button"
            @mousedown.prevent="selectTag(inputValue.trim())"
            :class="[
              'block w-full text-left px-3 py-2 text-sm font-montserrat transition-colors text-black dark:text-white focus:outline-none focus:ring-0 focus-visible:ring-0',
              selectedIndex === displayTags.length
                ? 'bg-blue-100 dark:bg-blue-900/40 text-blue-800 dark:text-blue-200'
                : 'hover:bg-[#F0F0F0] dark:hover:ring-1 dark:hover:ring-white/30'
            ]"
          >
            <span class="text-green-600 dark:text-green-400">+ Create:</span> "{{ inputValue.trim() }}"
          </button>
        </div>
      </div>
    </Teleport>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, watch, nextTick, onMounted, onUnmounted } from 'vue'
import { useTransactionTags } from '@/composables/useTransactionTags'
import { useDropdownPosition } from '@/composables/useDropdownPosition'
import type { TransactionTag } from '@/types'

interface Props {
  modelValue: string
  transactionType: 'inflow' | 'outflow'
  categoryId?: string
  placeholder?: string
  readonly?: boolean
  variant?: 'inline' | 'modal' // Styling variant: inline (default) for tables, modal for modals
  teleport?: boolean // Use teleport to render dropdown in body (for modals)
}

interface Emits {
  (e: 'update:modelValue', value: string): void
}

const props = withDefaults(defineProps<Props>(), {
  placeholder: 'Enter tag...',
  readonly: false,
  variant: 'inline',
  teleport: false
})

const emit = defineEmits<Emits>()

// Computed classes based on variant
const inputClasses = computed(() => {
  if (props.variant === 'modal') {
    return 'input w-full h-10 text-sm placeholder:text-black/50 dark:placeholder:text-white/50 font-montserrat font-medium border-0 bg-[#F9F9F9] dark:bg-[#111111]'
  }
  // Default inline variant (original styling)
  return 'border-none rounded px-2 py-1 text-[0.83rem] w-full dark:bg-zinc-700 dark:border-zinc-600 dark:text-gray-200'
})

const selectedTagClasses = computed(() => {
  if (props.variant === 'modal') {
    return 'input w-full h-10 text-sm font-montserrat font-medium border-0 bg-[#F9F9F9] dark:bg-[#111111] px-3'
  }
  // Default inline variant (original styling)
  return 'border-none rounded px-2 py-1 text-sm w-full bg-gray-50 dark:bg-zinc-700 dark:border-zinc-600 dark:text-gray-200 focus:outline-none focus:ring-2 focus:ring-blue-500 dark:focus:ring-blue-500'
})

const dropdownClasses = computed(() => {
  if (props.teleport) {
    // Teleported dropdown - positioning handled by useDropdownPosition
    return 'bg-[#F9F9F9] dark:bg-[#111111] border border-black/10 dark:border-white/10 rounded-lg shadow-lg overflow-auto'
  }
  if (props.variant === 'modal') {
    return 'absolute z-20 mt-1 bg-[#F9F9F9] dark:bg-[#111111] border border-black/10 dark:border-white/10 rounded-lg shadow-lg w-full max-h-48 overflow-auto'
  }
  // Default inline variant (original styling)
  return 'absolute z-20 mt-2 bg-white dark:bg-zinc-800 border border-gray-200 dark:border-zinc-700 rounded shadow w-full max-h-48 overflow-auto'
})

const { tags, filterTags, fetchTags, fetchCategoryUsage } = useTransactionTags()

const inputRef = ref<HTMLInputElement | null>(null)
const rootRef = ref<HTMLElement | null>(null)
const inputValue = ref('')
const showSuggestions = ref(false)
const selectedIndex = ref(-1)
const selectedTag = ref(props.modelValue || '')

// Detect if we should teleport (desktop only)
const shouldTeleport = ref(window.innerWidth >= 1024)

// Update on resize
const handleResize = () => {
  shouldTeleport.value = window.innerWidth >= 1024
}

// Use improved dropdown positioning for teleport mode (only when teleported)
const { dropdownStyle, updatePosition } = useDropdownPosition({
  triggerRef: inputRef,
  isOpen: showSuggestions
})

// Get filtered tags based on input
const displayTags = computed(() => {
  return filterTags(
    props.transactionType,
    inputValue.value,
    props.categoryId,
    { categoryOnlyWhenEmpty: true }
  )
})

// Check if current input exactly matches an existing tag
const isExactMatch = computed(() => {
  return displayTags.value.some((tag: TransactionTag) =>
    tag.tag_name.toLowerCase() === inputValue.value.toLowerCase().trim()
  )
})

// Watch for external changes to modelValue
watch(() => props.modelValue, (newValue) => {
  selectedTag.value = newValue || ''
  if (!newValue) {
    inputValue.value = ''
  }
})

// Watch for changes to selectedTag and emit to parent
watch(selectedTag, (newValue) => {
  emit('update:modelValue', newValue)
})

// Update dropdown position when opened (only for teleported/desktop)
watch(showSuggestions, (show) => {
  if (show && props.teleport && shouldTeleport.value) {
    // Double nextTick to ensure DOM is fully rendered
    nextTick(() => {
      nextTick(updatePosition)
    })
  }
})

// Watch for changes in displayTags to auto-select first item (like SearchableDropdown)
watch(displayTags, () => {
  if (showSuggestions.value) {
    if (displayTags.value.length > 0) {
      selectedIndex.value = 0
    } else if (inputValue.value.trim() && !isExactMatch.value) {
      selectedIndex.value = 0
    } else {
      selectedIndex.value = -1
    }
  }
})

// Total selectable items (tags + new tag option)
const totalSelectableItems = computed(() => {
  let count = displayTags.value.length
  if (inputValue.value.trim() && !isExactMatch.value) {
    count += 1 // Add "Create new" option
  }
  return count
})

// Helper function to find tag in a vertical direction (for inline mode)
const findTagInDirection = (direction: 'up' | 'down'): number => {
  const dropdown = rootRef.value?.querySelector('.absolute.z-20') || rootRef.value?.querySelector('.fixed')
  if (!dropdown) return -1

  const items = Array.from(dropdown.querySelectorAll('button.px-2, .px-3.py-2.cursor-pointer'))
  if (items.length === 0 || selectedIndex.value < 0) return -1

  const currentElement = items[selectedIndex.value] as HTMLElement
  if (!currentElement) return -1

  const currentRect = currentElement.getBoundingClientRect()
  const currentX = currentRect.left + currentRect.width / 2
  const currentY = currentRect.top + currentRect.height / 2

  let bestMatch = -1
  let bestDistance = Infinity

  for (let i = 0; i < items.length; i++) {
    if (i === selectedIndex.value) continue

    const element = items[i] as HTMLElement
    const rect = element.getBoundingClientRect()
    const x = rect.left + rect.width / 2
    const y = rect.top + rect.height / 2

    // Check if in correct vertical direction
    const isInDirection = direction === 'down' ? y > currentY + 5 : y < currentY - 5
    if (!isInDirection) continue

    // Calculate distance (prioritize horizontal alignment)
    const horizontalDist = Math.abs(x - currentX)
    const verticalDist = Math.abs(y - currentY)
    const distance = horizontalDist * 3 + verticalDist

    if (distance < bestDistance) {
      bestDistance = distance
      bestMatch = i
    }
  }

  return bestMatch
}

const handleFocus = () => {
  // Only show suggestions if no tag is already selected
  if (!selectedTag.value) {
    showSuggestions.value = true

    // Update position for teleported mode on desktop
    if (props.teleport && shouldTeleport.value) {
      nextTick(() => {
        nextTick(updatePosition)
      })
    }

    // Auto-select first item when opening dropdown (like SearchableDropdown)
    if (displayTags.value.length > 0) {
      selectedIndex.value = 0
    } else if (inputValue.value.trim() && !isExactMatch.value) {
      selectedIndex.value = 0
    } else {
      selectedIndex.value = -1
    }
  }
}

const handleInput = () => {
  showSuggestions.value = true
  
  // Auto-select first matching tag when typing (like SearchableDropdown)
  if (displayTags.value.length > 0) {
    selectedIndex.value = 0
  } else if (inputValue.value.trim() && !isExactMatch.value) {
    // If no existing tags match but there's input, select the "Create new" option
    selectedIndex.value = 0
  } else {
    selectedIndex.value = -1
  }
}

const handleKeydown = (event: KeyboardEvent) => {
  // Handle backspace when a tag is selected (clear the tag)
  if (selectedTag.value && event.key === 'Backspace' && !props.readonly) {
    clearSelectedTag()
    event.preventDefault()
    return
  }

  // Handle Enter when tag is selected (reopen dropdown to change tag)
  if (selectedTag.value && event.key === 'Enter' && !props.readonly) {
    clearSelectedTag()
    event.preventDefault()
    event.stopPropagation()
    // Show dropdown after clearing
    setTimeout(() => {
      showSuggestions.value = true
      inputRef.value?.focus()
    }, 10)
    return
  }

  if (!showSuggestions.value) {
    if (event.key === 'Enter') {
      handleFocus()
      event.preventDefault()
      event.stopPropagation()
      return
    }
    return
  }

  // When dropdown is open, prevent event from bubbling to parent handlers
  if (['ArrowDown', 'ArrowUp', 'ArrowLeft', 'ArrowRight', 'Enter', 'Escape'].includes(event.key)) {
    event.preventDefault()
    event.stopPropagation()
  }

  switch (event.key) {
    case 'ArrowDown':
      if (props.variant === 'modal') {
        // Grid navigation for modal: move down a row (approximately 5 tags per row)
        const tagsPerRow = 5
        selectedIndex.value = Math.min(selectedIndex.value + tagsPerRow, totalSelectableItems.value - 1)
      } else {
        // Inline: find tag directly below in next row
        const newIndex = findTagInDirection('down')
        if (newIndex >= 0) selectedIndex.value = newIndex
      }
      break
    case 'ArrowUp':
      if (props.variant === 'modal') {
        // Grid navigation for modal: move up a row (approximately 5 tags per row)
        const tagsPerRowUp = 5
        selectedIndex.value = Math.max(selectedIndex.value - tagsPerRowUp, 0)
      } else {
        // Inline: find tag directly above in previous row
        const newIndex = findTagInDirection('up')
        if (newIndex >= 0) selectedIndex.value = newIndex
      }
      break
    case 'ArrowRight':
      // Both variants: move to next tag sequentially
      selectedIndex.value = Math.min(selectedIndex.value + 1, totalSelectableItems.value - 1)
      break
    case 'ArrowLeft':
      // Both variants: move to previous tag sequentially
      selectedIndex.value = Math.max(selectedIndex.value - 1, 0)
      break
    case 'Enter':
      if (selectedIndex.value >= 0) {
        if (selectedIndex.value < displayTags.value.length) {
          // Select existing tag
          selectTag(displayTags.value[selectedIndex.value].tag_name)
        } else {
          // Create new tag
          selectTag(inputValue.value.trim())
        }
      } else if (inputValue.value.trim()) {
        // Create new tag if no selection but has input
        selectTag(inputValue.value.trim())
      }
      break
    case 'Escape':
      showSuggestions.value = false
      selectedIndex.value = -1
      inputRef.value?.blur()
      break
  }
}

const handleBlur = () => {
  // Commit pending input to model, but don't persist a new tag yet.
  // Tags are recorded when the transaction is actually saved.
  if (inputValue.value.trim() && !selectedTag.value) {
    const trimmedInput = inputValue.value.trim()

    // Prefer exact match if it exists, otherwise keep typed value
    const allTagsOfType = tags.value.filter(t => t.transaction_type === props.transactionType)
    const existingMatch = allTagsOfType.find((tag: TransactionTag) =>
      tag.tag_name.toLowerCase() === trimmedInput.toLowerCase()
    )

    const tagToUse = existingMatch ? existingMatch.tag_name : trimmedInput
    selectedTag.value = tagToUse
    inputValue.value = ''
  }

  // Delay hiding suggestions to allow for dropdown clicks
  setTimeout(() => {
    showSuggestions.value = false
    selectedIndex.value = -1
  }, 150)
}

// Close suggestions on clicks outside this component so only one dropdown is open at a time
const handleClickOutside = (event: MouseEvent) => {
  if (!showSuggestions.value) return
  const target = event.target as HTMLElement | null
  if (!target || !rootRef.value) return
  if (rootRef.value.contains(target)) return
  showSuggestions.value = false
  selectedIndex.value = -1
}

onMounted(() => {
  document.addEventListener('click', handleClickOutside)
  window.addEventListener('resize', handleResize)
})

onUnmounted(() => {
  document.removeEventListener('click', handleClickOutside)
  window.removeEventListener('resize', handleResize)
})

const selectTag = async (tagName: string) => {
  selectedTag.value = tagName
  inputValue.value = ''
  showSuggestions.value = false
  selectedIndex.value = -1

  // Ensure focus is maintained after async operations complete using setTimeout
  setTimeout(() => {
    const tagDisplay = rootRef.value?.querySelector('[tabindex="0"]') as HTMLElement
    tagDisplay?.focus()
  }, 50)
}

const clearSelectedTag = () => {
  selectedTag.value = ''
  inputValue.value = ''
  selectedIndex.value = -1
  // Focus the input after clearing
  nextTick(() => {
    inputRef.value?.focus()
  })
}

// Initialize tags on mount
fetchTags()
// Prefetch category usage for outflow with context
watch(() => props.categoryId, async (newVal) => {
  if (props.transactionType === 'outflow' && newVal) {
    await fetchCategoryUsage(newVal)
  }
}, { immediate: true })
</script>
