<template>
  <div v-if="open" class="fixed inset-0 flex items-center justify-center bg-[#E9E9E9]/80 dark:bg-[#121212]/80 backdrop-blur-sm z-[70] p-4 border-0" @mousedown.self="handleBackdropMouseDown" @mouseup.self="handleBackdropMouseUp">
    <div class="bg-[#ECECEC] dark:bg-[#1B1B1B] rounded-[15px] shadow-[2px_4px_25px_0px_rgba(0,0,0,0.12)] dark:shadow-[2px_4px_30px_0px_rgba(0,0,0,0.09)] w-full max-w-md max-h-[90vh] flex flex-col border-0">
      <!-- Fixed Header -->
      <div class="flex justify-between items-center px-8 pt-8 pb-4 border-0">
        <h2 class="text-xl font-montserrat font-semibold text-black dark:text-white border-0">{{ isEdit ? 'Edit Category' : 'Add Category' }}</h2>
        <button
          @click="$emit('close')"
          class="text-black/60 dark:text-white/60 hover:text-black dark:hover:text-white text-2xl font-bold leading-none border-0 transition-colors"
        >
          ×
        </button>
      </div>

      <form @submit.prevent="save" class="flex flex-col flex-1 min-h-0 border-0">
        <!-- Scrollable Form Content with scroll indicators -->
        <div class="relative flex-1 min-h-0 flex flex-col">
          <!-- Shadow overlays (positioned above scroll content) -->
          <div class="pointer-events-none absolute inset-x-0 top-0 h-6 z-10 scroll-shadow-top transition-opacity duration-200" :class="canScrollUp ? 'opacity-100' : 'opacity-0'" />
          <div class="pointer-events-none absolute inset-x-0 bottom-0 h-6 z-10 scroll-shadow-bottom transition-opacity duration-200" :class="canScrollDown ? 'opacity-100' : 'opacity-0'" />
          <!-- Scroll container -->
          <div
            ref="scrollContainerRef"
            class="flex-1 min-h-0 overflow-y-auto px-8 space-y-4 border-0"
            @scroll="handleScroll"
            @focusin="handleFocusIn"
            @keydown="handleKeyDown"
          >
          <!-- Category Type Selection (hidden when initialKind is provided) -->
          <div v-if="!props.initialKind" class="border-0">
            <label class="block text-sm font-montserrat font-medium text-black/80 dark:text-white/80 mb-2 border-0">
              Category Type *
            </label>
            <div class="grid grid-cols-2 gap-2 pb-1 border-0">
              <button
                type="button"
                @click="kind = 'master'"
                :class="[
                  'px-3 py-2.5 text-sm font-montserrat font-semibold rounded-lg transition-all border-0',
                  kind === 'master'
                    ? 'bg-blue-100 dark:bg-blue-900/30 text-blue-800 dark:text-blue-300 shadow-sm'
                    : 'bg-[#F9F9F9] dark:bg-[#111111] text-black/70 dark:text-white/70 hover:ring-1 hover:ring-black/15 dark:hover:ring-white/30',
                  isTypeInvalid ? 'ring-2 ring-red-500' : ''
                ]"
              >
                Master Category
              </button>
              <button
                type="button"
                @click="kind = 'sub'"
                :class="[
                  'px-3 py-2.5 text-sm font-montserrat font-semibold rounded-lg transition-all border-0',
                  kind === 'sub'
                    ? 'bg-purple-100 dark:bg-purple-900/30 text-purple-800 dark:text-purple-300 shadow-sm'
                    : 'bg-[#F9F9F9] dark:bg-[#111111] text-black/70 dark:text-white/70 hover:ring-1 hover:ring-black/15 dark:hover:ring-white/30',
                  isTypeInvalid ? 'ring-2 ring-red-500' : ''
                ]"
              >
                Sub-Category
              </button>
            </div>
            <p v-if="isTypeInvalid" class="text-red-600 dark:text-red-400 text-xs font-montserrat font-medium mt-1.5 border-0">
              Please select a category type
            </p>
          </div>

          <!-- Master Category Selection (for sub-categories) -->
          <div v-if="kind === 'sub'" class="border-0">
            <label class="block text-sm font-montserrat font-medium text-black/80 dark:text-white/80 mb-2 border-0">
              Master Category *
            </label>
            
            <!-- Master Category Dropdown -->
            <div class="relative master-dropdown-container border-0">
              <!-- Selected or Placeholder Display -->
              <button
                ref="masterInputRef"
                type="button"
                @click="toggleMasterDropdown"
                @keydown="handleMasterDropdownKeyDown"
                :class="[
                  'w-full h-10 text-sm font-montserrat font-medium border-0 bg-[#F9F9F9] dark:bg-[#111111] rounded-lg px-3 text-left flex items-center justify-between focus:outline-none transition-all',
                  isParentInvalid ? 'ring-2 !ring-red-500 !border-red-500' : 'focus:ring-2 focus:ring-blue-500 dark:focus:ring-blue-400'
                ]"
              >
                <span :class="parentId ? 'text-black dark:text-white' : 'text-black/50 dark:text-white/50'">
                  {{ parentId ? masters.find(m => m.id === parentId)?.name : 'Select master category' }}
                </span>
                <svg 
                  :class="['w-5 h-5 transition-transform', showMasterDropdown ? 'rotate-180' : '']"
                  fill="none" 
                  stroke="currentColor" 
                  viewBox="0 0 24 24"
                >
                  <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 9l-7 7-7-7"/>
                </svg>
              </button>
            </div>
            
            <!-- Dropdown Menu (Teleported to body to avoid clipping) -->
            <Teleport to="body">
              <div
                v-if="showMasterDropdown"
                :style="masterDropdownStyle"
                class="master-dropdown-menu bg-[#F9F9F9] dark:bg-[#111111] border-0 rounded-lg shadow-lg max-h-60 overflow-y-auto"
              >
                <button
                  v-for="(master, index) in masters"
                  :key="master.id"
                  type="button"
                  @click="selectMasterCategory(master)"
                  @mouseenter="masterDropdownSelectedIndex = index"
                  :class="[
                    'w-full px-3 py-2 text-left border-b border-black/10 dark:border-white/10 last:border-b-0 transition-colors',
                    masterDropdownSelectedIndex === index
                      ? 'bg-blue-100 dark:bg-blue-900/40'
                      : 'hover:ring-1 hover:ring-black/15 dark:hover:ring-white/30'
                  ]"
                >
                  <div class="font-montserrat font-semibold text-black dark:text-white text-sm border-0">{{ master.name }}</div>
                </button>
              </div>
            </Teleport>
            
            <p v-if="isParentInvalid" class="text-red-600 dark:text-red-400 text-xs font-montserrat font-medium mt-1.5 border-0">
              Please select a master category
            </p>
          </div>

          <!-- Category Name (shown after type selection) -->
          <div v-if="kind" class="border-0 pb-4">
            <label class="block text-sm font-montserrat font-medium text-black/80 dark:text-white/80 mb-2 border-0">
              Name *
            </label>
            <input
              v-model="name"
              type="text"
              :placeholder="namePlaceholder"
              :class="[
                'input w-full h-10 text-sm placeholder:text-black/50 dark:placeholder:text-white/50 font-montserrat font-medium border-0 bg-[#F9F9F9] dark:bg-[#111111]',
                (isNameInvalid || isDuplicateError) ? '!border-red-500 !ring-red-500' : ''
              ]"
            />
            <p v-if="isNameInvalid" class="text-red-600 dark:text-red-400 text-xs font-montserrat font-medium mt-1.5 border-0">
              Name is required
            </p>
            <p v-if="isDuplicateError" class="text-red-600 dark:text-red-400 text-xs font-montserrat font-medium mt-1.5 border-0">
              Can't create same category twice
            </p>
            
            <!-- Additional Name Fields -->
            <div v-for="(_, index) in additionalNames" :key="index" class="mt-3 flex items-center gap-2 border-0">
              <input
                :ref="(el) => { if (el) additionalInputRefs[index] = el as HTMLInputElement }"
                v-model="additionalNames[index]"
                type="text"
                :placeholder="namePlaceholder"
                :class="[
                  'input flex-1 h-10 text-sm placeholder:text-black/50 dark:placeholder:text-white/50 font-montserrat font-medium border-0 bg-[#F9F9F9] dark:bg-[#111111]',
                  duplicateErrors[index] ? '!border-red-500 !ring-red-500' : ''
                ]"
              />
              <button
                type="button"
                @click="removeAdditionalName(index)"
                class="flex-shrink-0 w-8 h-8 flex items-center justify-center text-black/60 dark:text-white/60 hover:text-black dark:hover:text-white hover:ring-1 hover:ring-black/15 dark:hover:ring-white/30 rounded transition-colors border-0"
              >
                <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12"/>
                </svg>
              </button>
            </div>
            <p v-if="duplicateErrors.some(e => e)" class="text-red-600 dark:text-red-400 text-xs font-montserrat font-medium mt-1.5 border-0">
              Can't create same category twice
            </p>
            
            <!-- Add Multiple Button (only in create mode, shown below all name inputs) -->
            <button
              v-if="!isEdit"
              type="button"
              @click="addAnotherName"
              class="mt-3 text-sm font-montserrat font-medium text-gray-400 dark:text-gray-400 hover:text-gray-500 dark:hover:text-gray-300 transition-colors border-0 bg-transparent p-0"
            >
              + Add multiple
            </button>
          </div>

          </div>
        </div>

        <!-- Fixed Footer -->
        <div class="px-8 pt-6 pb-8 border-0">
          <div class="flex justify-center border-0">
            <button
              type="submit"
              :class="[
                'px-12 py-2.5 text-sm font-montserrat font-semibold bg-black text-white dark:bg-white dark:text-black rounded-lg transition-opacity border-0',
                saving ? 'opacity-50' : (!isFormValid ? 'opacity-40' : 'hover:opacity-90')
              ]"
              :disabled="saving"
            >
              {{ saving ? 'Saving...' : 'Save' }}
            </button>
          </div>
        </div>
      </form>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, ref, watch, onMounted, onUnmounted, nextTick } from 'vue'
import type { BudgetCategory } from '@/types'
import { supabaseRequest } from '@/supabase/request'

const props = defineProps<{ open: boolean; masters: BudgetCategory[]; edit?: BudgetCategory | null; initialKind?: 'master' | 'sub' | '' }>()
const emit = defineEmits<{ (e: 'close'): void; (e: 'saved'): void }>()

const isEdit = computed(() => !!props.edit)
const kind = ref<'master' | 'sub' | ''>('')

// Placeholder suggestions
const masterPlaceholders = ['Needs', 'Wants', 'Bills', 'Savings', 'Entertainment', 'Health', 'Education']
const subPlaceholders = ['Clothing', 'Transportation', 'Groceries', 'Rent', 'Utilities', 'Dining', 'Shopping', 'Travel']

const namePlaceholder = computed(() => {
  if (kind.value === 'master') {
    return masterPlaceholders.join(', ') + '...'
  } else if (kind.value === 'sub') {
    return subPlaceholders.join(', ') + '...'
  }
  return 'e.g., Groceries, Rent, Entertainment'
})
const name = ref('')
const parentId = ref('')
const additionalNames = ref<string[]>([])
const additionalInputRefs = ref<HTMLInputElement[]>([])
const attemptedSubmit = ref(false)
const saving = ref(false)

// Track mousedown on backdrop to prevent closing when dragging from inside modal
const mouseDownOnBackdrop = ref(false)
const handleBackdropMouseDown = () => { mouseDownOnBackdrop.value = true }
const handleBackdropMouseUp = () => {
  if (mouseDownOnBackdrop.value) emit('close')
  mouseDownOnBackdrop.value = false
}
const isDuplicateError = ref(false)
const duplicateErrors = ref<boolean[]>([])

// Scroll indicator state
const scrollContainerRef = ref<HTMLElement | null>(null)
const canScrollUp = ref(false)
const canScrollDown = ref(false)

// Handle scroll to update shadow indicators
const handleScroll = () => {
  if (!scrollContainerRef.value) return
  const el = scrollContainerRef.value
  const scrollTop = el.scrollTop
  const scrollHeight = el.scrollHeight
  const clientHeight = el.clientHeight

  // Show top shadow if scrolled down
  canScrollUp.value = scrollTop > 5
  // Show bottom shadow if there's more content below
  canScrollDown.value = scrollTop + clientHeight < scrollHeight - 5
}

// Auto-scroll focused element into view
const handleFocusIn = (event: FocusEvent) => {
  const target = event.target as HTMLElement
  if (!target || !scrollContainerRef.value) return

  // Small delay to allow any layout changes to settle
  setTimeout(() => {
    target.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
  }, 50)
}

// Check scroll state on mount and when content changes
const checkScrollState = () => {
  if (!scrollContainerRef.value) return
  handleScroll()
}

// Scroll to first validation error
const scrollToFirstError = () => {
  if (!scrollContainerRef.value) return

  // Small delay to allow error states to render
  setTimeout(() => {
    // Find the first element with error styling
    const errorElement = scrollContainerRef.value?.querySelector('.ring-red-500, [class*="ring-red"], [class*="border-red"]')
    if (errorElement) {
      errorElement.scrollIntoView({ behavior: 'smooth', block: 'center' })
    } else {
      // Fallback: scroll to top if no error element found
      scrollContainerRef.value?.scrollTo({ top: 0, behavior: 'smooth' })
    }
  }, 50)
}

// Helper function to find nearest focusable element in a vertical direction
const findNearestElementInDirection = (
  currentElement: HTMLElement,
  elements: HTMLElement[],
  direction: 'up' | 'down'
): HTMLElement | null => {
  const currentRect = currentElement.getBoundingClientRect()
  const currentCenterX = currentRect.left + currentRect.width / 2
  const currentCenterY = currentRect.top + currentRect.height / 2

  let nearest: HTMLElement | null = null
  let nearestDistance = Infinity

  for (const element of elements) {
    if (element === currentElement) continue

    const rect = element.getBoundingClientRect()
    const centerX = rect.left + rect.width / 2
    const centerY = rect.top + rect.height / 2

    // Check if element is in the correct vertical direction
    const isAbove = centerY < currentCenterY - 5 // 5px threshold
    const isBelow = centerY > currentCenterY + 5

    if ((direction === 'up' && !isAbove) || (direction === 'down' && !isBelow)) {
      continue
    }

    // Calculate distance (prioritize vertical distance, then horizontal)
    const verticalDistance = Math.abs(centerY - currentCenterY)
    const horizontalDistance = Math.abs(centerX - currentCenterX)
    const distance = verticalDistance * 2 + horizontalDistance

    if (distance < nearestDistance) {
      nearestDistance = distance
      nearest = element
    }
  }

  return nearest
}

// Handle arrow key navigation between fields
const handleKeyDown = (event: KeyboardEvent) => {
  if (!['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(event.key)) return
  if (!scrollContainerRef.value) return

  const currentElement = document.activeElement as HTMLElement
  if (!currentElement) return

  // Handle left/right navigation within button groups only
  if (currentElement.tagName === 'BUTTON' && (event.key === 'ArrowLeft' || event.key === 'ArrowRight')) {
    const parent = currentElement.parentElement
    if (!parent) return

    // Get all visible sibling buttons in the same container
    const siblingButtons = Array.from(
      parent.querySelectorAll('button:not([disabled]):not([type="submit"])')
    ).filter((el) => {
      const element = el as HTMLElement
      return element.offsetParent !== null
    }) as HTMLElement[]

    if (siblingButtons.length <= 1) return

    const currentIndex = siblingButtons.indexOf(currentElement)
    if (currentIndex === -1) return

    event.preventDefault()

    let nextIndex: number
    if (event.key === 'ArrowRight') {
      nextIndex = currentIndex + 1
      if (nextIndex >= siblingButtons.length) nextIndex = 0
    } else {
      nextIndex = currentIndex - 1
      if (nextIndex < 0) nextIndex = siblingButtons.length - 1
    }

    siblingButtons[nextIndex]?.focus()
    return
  }

  // Handle up/down navigation: spatial navigation between all focusable elements
  if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
    // Get all focusable elements (inputs, buttons, and elements with tabindex)
    const allFocusable = Array.from(
      scrollContainerRef.value.querySelectorAll(
        'input:not([disabled]):not([type="hidden"]), button:not([disabled]):not([type="submit"]), [tabindex="0"]'
      )
    ).filter((el) => {
      const element = el as HTMLElement
      return element.offsetParent !== null
    }) as HTMLElement[]

    if (allFocusable.length === 0) return

    event.preventDefault()

    // Use spatial navigation to find nearest element above/below
    const nearestElement = findNearestElementInDirection(
      currentElement,
      allFocusable,
      event.key === 'ArrowUp' ? 'up' : 'down'
    )

    if (nearestElement) {
      nearestElement.focus()
    } else {
      // If no element found above/below, wrap around
      if (event.key === 'ArrowDown') {
        allFocusable[0]?.focus()
      } else {
        allFocusable[allFocusable.length - 1]?.focus()
      }
    }
  }
}

// ResizeObserver to detect content size changes
let resizeObserver: ResizeObserver | null = null

// Master category dropdown state
const showMasterDropdown = ref(false)
const masterInputRef = ref<HTMLElement | null>(null)
const masterDropdownStyle = ref<Record<string, string>>({})
const masterDropdownSelectedIndex = ref(0)

const toggleMasterDropdown = () => {
  showMasterDropdown.value = !showMasterDropdown.value
  if (showMasterDropdown.value) {
    masterDropdownSelectedIndex.value = 0
  }
}

// Calculate dropdown position relative to input
const calculateDropdownPosition = (inputElement: HTMLElement | null): Record<string, string> => {
  if (!inputElement) {
    return {
      position: 'fixed',
      top: '0px',
      left: '0px',
      width: '0px',
      zIndex: '9999'
    }
  }
  
  const rect = inputElement.getBoundingClientRect()
  return {
    position: 'fixed',
    top: `${rect.bottom + 4}px`,
    left: `${rect.left}px`,
    width: `${rect.width}px`,
    zIndex: '9999'
  }
}

// Update dropdown position when it opens
watch(showMasterDropdown, (show) => {
  if (show) {
    masterDropdownStyle.value = calculateDropdownPosition(masterInputRef.value)
  }
})

// Validation
const isTypeInvalid = computed(() => attemptedSubmit.value && !kind.value)
const isNameInvalid = computed(() => attemptedSubmit.value && !name.value.trim())
const isParentInvalid = computed(() => attemptedSubmit.value && kind.value === 'sub' && !parentId.value)
const isFormValid = computed(() => {
  if (!kind.value) return false
  if (!name.value.trim()) return false
  if (kind.value === 'sub' && !parentId.value) return false
  return true
})

watch(() => props.edit, (c) => {
  if (c) {
    name.value = c.name
    if (c.parent_id) {
      kind.value = 'sub'
      parentId.value = c.parent_id
    } else {
      kind.value = 'master'
      parentId.value = ''
    }
    additionalNames.value = []
    attemptedSubmit.value = false
    isDuplicateError.value = false
    duplicateErrors.value = []
  } else {
    // reset when edit cleared
    name.value = ''
    kind.value = ''
    parentId.value = ''
    additionalNames.value = []
    attemptedSubmit.value = false
    isDuplicateError.value = false
    duplicateErrors.value = []
  }
})

// Reset on open for new creates so the input isn't pre-filled
watch(() => props.open, (isOpen) => {
  if (isOpen && !props.edit) {
    name.value = ''
    kind.value = props.initialKind || ''
    parentId.value = ''
    additionalNames.value = []
    attemptedSubmit.value = false
    isDuplicateError.value = false
    duplicateErrors.value = []
  }

  // Auto-focus when modal opens
  if (isOpen) {
    setTimeout(() => {
      let focusedElement: HTMLElement | null = null

      // If kind is 'sub', focus the master category button
      if (kind.value === 'sub' && masterInputRef.value) {
        masterInputRef.value.focus()
        focusedElement = masterInputRef.value
      } else if (scrollContainerRef.value) {
        // Otherwise focus the first focusable element
        const firstFocusable = scrollContainerRef.value.querySelector<HTMLElement>(
          'input:not([disabled]):not([type="hidden"]), button:not([disabled]):not([type="submit"])'
        )
        if (firstFocusable) {
          firstFocusable.focus()
          focusedElement = firstFocusable
        }
      }

      // Trigger focus-visible by simulating keyboard interaction
      if (focusedElement) {
        focusedElement.dispatchEvent(new KeyboardEvent('keydown', {
          key: 'Tab',
          bubbles: true,
          cancelable: true
        }))
      }
    }, 100)
  }
})

// Close dropdown when kind changes
watch(kind, () => {
  showMasterDropdown.value = false
  // Reset additional names when kind changes
  additionalNames.value = []
  // Clear duplicate errors when kind changes
  isDuplicateError.value = false
  duplicateErrors.value = []
  // Recheck scroll state when content changes
  setTimeout(checkScrollState, 50)
})

// Reset validation when fields become valid
watch(kind, () => {
  if (attemptedSubmit.value && kind.value) {
    attemptedSubmit.value = false
  }
})

watch(name, () => {
  if (attemptedSubmit.value && name.value.trim()) {
    attemptedSubmit.value = false
  }
  // Clear duplicate error when name changes
  isDuplicateError.value = false
})

// Watch additional names to clear duplicate errors
watch(additionalNames, () => {
  duplicateErrors.value = []
}, { deep: true })

watch(parentId, () => {
  if (attemptedSubmit.value && parentId.value) {
    attemptedSubmit.value = false
  }
  // Clear duplicate error when parent changes
  isDuplicateError.value = false
  duplicateErrors.value = []
})

const selectMasterCategory = (master: BudgetCategory) => {
  parentId.value = master.id
  showMasterDropdown.value = false
  // Keep focus on button after selection
  nextTick(() => {
    (masterInputRef.value as HTMLElement)?.focus()
  })
}

// Handle master dropdown keyboard navigation
const handleMasterDropdownKeyDown = (event: KeyboardEvent) => {
  if (!showMasterDropdown.value && event.key === 'Enter') {
    // Open dropdown on Enter when closed
    event.preventDefault()
    event.stopPropagation()
    showMasterDropdown.value = true
    masterDropdownSelectedIndex.value = 0
    return
  }

  if (!showMasterDropdown.value) return

  // When dropdown is open, prevent event from bubbling to scroll container
  if (['ArrowDown', 'ArrowUp', 'Enter', 'Escape'].includes(event.key)) {
    event.preventDefault()
    event.stopPropagation()
  }

  if (event.key === 'ArrowDown') {
    masterDropdownSelectedIndex.value = Math.min(
      masterDropdownSelectedIndex.value + 1,
      props.masters.length - 1
    )
    // Scroll selected item into view
    nextTick(() => {
      const dropdown = document.querySelector('.master-dropdown-menu')
      const items = dropdown?.querySelectorAll('button[type="button"]')
      const selected = items?.[masterDropdownSelectedIndex.value] as HTMLElement
      selected?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
    })
  } else if (event.key === 'ArrowUp') {
    masterDropdownSelectedIndex.value = Math.max(
      masterDropdownSelectedIndex.value - 1,
      0
    )
    // Scroll selected item into view
    nextTick(() => {
      const dropdown = document.querySelector('.master-dropdown-menu')
      const items = dropdown?.querySelectorAll('button[type="button"]')
      const selected = items?.[masterDropdownSelectedIndex.value] as HTMLElement
      selected?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
    })
  } else if (event.key === 'Enter') {
    const selected = props.masters[masterDropdownSelectedIndex.value]
    if (selected) {
      selectMasterCategory(selected)
    }
  } else if (event.key === 'Escape') {
    showMasterDropdown.value = false
  }
}

// Additional names management
const addAnotherName = () => {
  additionalNames.value.push('')
  // Focus the new input after Vue updates the DOM
  nextTick(() => {
    const newIndex = additionalNames.value.length - 1
    additionalInputRefs.value[newIndex]?.focus()
  })
}

const removeAdditionalName = (index: number) => {
  additionalNames.value.splice(index, 1)
}

// Click outside handler for dropdown
const handleClickOutside = (event: Event) => {
  if (!showMasterDropdown.value) return
  
  const target = event.target as HTMLElement
  // Check if click is outside both the container and the teleported dropdown
  if (!target.closest('.master-dropdown-container')) {
    const dropdownElement = target.closest('.master-dropdown-menu')
    if (!dropdownElement) {
      showMasterDropdown.value = false
    }
  }
}

// Update dropdown position on scroll/resize
const updateDropdownPosition = () => {
  if (showMasterDropdown.value && masterInputRef.value) {
    masterDropdownStyle.value = calculateDropdownPosition(masterInputRef.value)
  }
}

onMounted(() => {
  document.addEventListener('click', handleClickOutside)
  window.addEventListener('resize', updateDropdownPosition)
  window.addEventListener('scroll', updateDropdownPosition, true)

  // Use ResizeObserver to detect content size changes and update scroll state
  if (scrollContainerRef.value) {
    resizeObserver = new ResizeObserver(() => {
      checkScrollState()
    })
    resizeObserver.observe(scrollContainerRef.value)
    // Also observe children for content changes
    const children = scrollContainerRef.value.children
    for (let i = 0; i < children.length; i++) {
      resizeObserver.observe(children[i])
    }
  }

  // Initial scroll state check with multiple delays to catch late renders
  setTimeout(checkScrollState, 50)
  setTimeout(checkScrollState, 150)
  setTimeout(checkScrollState, 300)
})

onUnmounted(() => {
  document.removeEventListener('click', handleClickOutside)
  window.removeEventListener('resize', updateDropdownPosition)
  window.removeEventListener('scroll', updateDropdownPosition, true)
  resizeObserver?.disconnect()
})

// Check if a category name already exists
const checkDuplicate = (categoryName: string, parentIdToCheck: string | null): boolean => {
  const nameLower = categoryName.trim().toLowerCase()

  if (kind.value === 'master') {
    // For master categories, check against all master categories (parent_id is null)
    return props.masters.some(
      master => !master.parent_id &&
                master.name?.toLowerCase() === nameLower &&
                (!isEdit.value || master.id !== props.edit?.id)
    )
  } else {
    // For subcategories, check against subcategories of the selected master
    const selectedMaster = props.masters.find(m => m.id === parentIdToCheck)
    if (!selectedMaster) return false

    const children = selectedMaster.children || []
    return children.some(
      child => child.name?.toLowerCase() === nameLower &&
               (!isEdit.value || child.id !== props.edit?.id)
    )
  }
}

const save = async () => {
  attemptedSubmit.value = true
  isDuplicateError.value = false
  duplicateErrors.value = []

  if (!isFormValid.value) {
    scrollToFirstError()
    return
  }
  
  // Check for duplicates before saving
  if (isEdit.value && props.edit) {
    // For edit mode, check if the new name conflicts (excluding the current category)
    const newName = name.value.trim()
    const checkParentId = kind.value === 'sub' ? parentId.value : null
    if (checkDuplicate(newName, checkParentId)) {
      isDuplicateError.value = true
      return
    }
  } else {
    // For create mode, check all names (main + additional)
    const allNames = [
      name.value.trim(),
      ...additionalNames.value.map(n => n.trim()).filter(n => n.length > 0)
    ]
    
    const checkParentId = kind.value === 'sub' ? parentId.value : null
    const hasDuplicates = allNames.some(n => checkDuplicate(n, checkParentId))
    
    if (hasDuplicates) {
      // Check which specific names are duplicates
      isDuplicateError.value = checkDuplicate(allNames[0], checkParentId)
      duplicateErrors.value = allNames.slice(1).map(n => checkDuplicate(n, checkParentId))
      return
    }
  }
  
  saving.value = true
  try {
    // Ensure user_id is set for RLS inserts
    const { useAuthStore } = await import('@/stores/auth')
    const a = useAuthStore()
    const userId = a.user?.id

    if (isEdit.value && props.edit) {
      // Edit mode: only update the single category
      const payload: any = {}
      if (kind.value === 'sub') payload.parent_id = parentId.value
      
      // Always encrypt - plaintext columns have been dropped
      if (userId) {
        const { encryption } = await import('@/utils/encryption')
        console.log('[BudgetCategoryModal] Update - userId:', userId)
        try {
          const key = await encryption.getUserKey(userId)
          payload.name_encrypted = await encryption.encrypt(name.value.trim(), key)
          payload.name_hash = await encryption.computeNameHash(name.value.trim(), userId)
          console.log('[BudgetCategoryModal] Update - Encrypted name')
        } catch (e) {
          console.error('[BudgetCategoryModal] Failed to encrypt category name:', e)
          throw new Error('Encryption is required but failed')
        }
      }
      console.log('[BudgetCategoryModal] Update payload:', { ...payload, name_encrypted: payload.name_encrypted ? 'SET' : undefined })
      
      const editId = props.edit.id
      await supabaseRequest(
        client => client.from('budget_categories').update(payload).eq('id', editId),
        { context: 'budgetCategory.update', retries: 1 }
      )
    } else {
      // Create mode: process all names (first required, additional optional)
      const allNames = [
        name.value.trim(),
        ...additionalNames.value.map(n => n.trim()).filter(n => n.length > 0)
      ]
      
      // Create payloads for all names
      const payloads = await Promise.all(allNames.map(async n => {
        const payload: any = {}
        if (userId) payload.user_id = userId
        if (kind.value === 'sub') payload.parent_id = parentId.value
        
        // Always encrypt - plaintext columns have been dropped
        if (userId) {
          const { encryption } = await import('@/utils/encryption')
          try {
            const key = await encryption.getUserKey(userId)
            payload.name_encrypted = await encryption.encrypt(n, key)
            payload.name_hash = await encryption.computeNameHash(n, userId)
          } catch (e) {
            console.error('[BudgetCategoryModal] Failed to encrypt category name:', e)
            throw new Error('Encryption is required but failed')
          }
        }
        
        return payload
      }))
      
      // Insert all categories at once
      await supabaseRequest(
        client => client.from('budget_categories').insert(payloads),
        { context: 'budgetCategory.insert', retries: 1 }
      )
    }

    // Clear form so next open starts blank
    name.value = ''
    kind.value = ''
    parentId.value = ''
    additionalNames.value = []
    attemptedSubmit.value = false
    isDuplicateError.value = false
    duplicateErrors.value = []
    emit('saved')
    emit('close')
  } catch (error: any) {
    console.error('[BudgetCategoryModal] Failed to save category:', error)
    
    // Check if it's a duplicate constraint error from database
    const errorMessage = error?.message || ''
    const errorCode = error?.code || ''
    
    if (errorCode === '23505' || 
        errorMessage.includes('unique_user_category_name') || 
        errorMessage.includes('budget_categories_user_parent_name_hash_active_key') ||
        errorMessage.includes('duplicate')) {
      isDuplicateError.value = true
      // If we have multiple names, mark all as potential duplicates
      if (additionalNames.value.length > 0) {
        duplicateErrors.value = new Array(additionalNames.value.length).fill(true)
      }
    }
    // Error is already logged by supabaseRequest, just prevent closing
  } finally {
    saving.value = false
  }
}
</script>

<style scoped>
/* Scroll shadow indicators - sharp edge with soft fade */
.scroll-shadow-top {
  background: linear-gradient(
    to bottom,
    rgba(0, 0, 0, 0.12) 0%,
    rgba(0, 0, 0, 0.08) 15%,
    rgba(0, 0, 0, 0.03) 50%,
    rgba(0, 0, 0, 0) 100%
  );
}

.scroll-shadow-bottom {
  background: linear-gradient(
    to top,
    rgba(0, 0, 0, 0.12) 0%,
    rgba(0, 0, 0, 0.08) 15%,
    rgba(0, 0, 0, 0.03) 50%,
    rgba(0, 0, 0, 0) 100%
  );
}

/* Dark mode scroll shadows - stronger for visibility */
:root.dark .scroll-shadow-top,
.dark .scroll-shadow-top {
  background: linear-gradient(
    to bottom,
    rgba(0, 0, 0, 0.4) 0%,
    rgba(0, 0, 0, 0.25) 15%,
    rgba(0, 0, 0, 0.1) 50%,
    rgba(0, 0, 0, 0) 100%
  );
}

:root.dark .scroll-shadow-bottom,
.dark .scroll-shadow-bottom {
  background: linear-gradient(
    to top,
    rgba(0, 0, 0, 0.4) 0%,
    rgba(0, 0, 0, 0.25) 15%,
    rgba(0, 0, 0, 0.1) 50%,
    rgba(0, 0, 0, 0) 100%
  );
}
</style>
