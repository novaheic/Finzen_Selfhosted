<template>
  <!-- Scrollable backdrop with modal that maintains appearance on all screen sizes -->
  <div 
    class="fixed inset-0 bg-[#E9E9E9]/80 dark:bg-[#121212]/80 backdrop-blur-sm z-[100]
           flex items-start sm:items-center justify-center p-4 sm:p-6
           overflow-y-auto"
    @mousedown.self="handleBackdropMouseDown" 
    @mouseup.self="handleBackdropMouseUp">
    <div class="bg-[#ECECEC] dark:bg-[#1B1B1B] rounded-[15px] shadow-[2px_4px_25px_0px_rgba(0,0,0,0.12)] dark:shadow-[2px_4px_30px_0px_rgba(0,0,0,0.09)] w-full max-w-md border-0
                lg:max-h-[90vh] lg:flex lg:flex-col
                my-4 sm:my-0">
      <!-- Fixed Header -->
      <div class="flex justify-between items-center px-8 pt-8 pb-4 border-0">
        <h2 class="text-xl font-montserrat font-semibold text-black dark:text-white border-0">
          {{ transactionToEdit ? 'Edit Transaction' : 'Add Transaction' }}
        </h2>
        <button
          @click="$emit('close')"
          class="text-black/60 dark:text-white/60 hover:text-black dark:hover:text-white text-2xl font-bold leading-none border-0 transition-colors"
        >
          &times;
        </button>
      </div>

      <form @submit.prevent="save" class="border-0 lg:flex lg:flex-col lg:flex-1 lg:min-h-0">
        <!-- Scrollable Form Content with scroll indicators (desktop only) -->
        <div class="relative lg:flex-1 lg:min-h-0 lg:flex lg:flex-col">
          <!-- Shadow overlays (positioned above scroll content) - Desktop only -->
          <div class="pointer-events-none absolute inset-x-0 top-0 h-6 z-10 scroll-shadow-top transition-opacity duration-200 hidden lg:block" :class="canScrollUp ? 'opacity-100' : 'opacity-0'" />
          <div class="pointer-events-none absolute inset-x-0 bottom-0 h-6 z-10 scroll-shadow-bottom transition-opacity duration-200 hidden lg:block" :class="canScrollDown ? 'opacity-100' : 'opacity-0'" />
          <!-- Scroll container - overflow only on desktop, natural height on mobile -->
          <div
            ref="scrollContainerRef"
            class="px-8 space-y-4 border-0 pb-2
                   lg:flex-1 lg:min-h-0 lg:overflow-y-auto"
            @scroll="handleScroll"
            @focusin="handleFocusIn"
            @keydown="handleKeyDown"
          >

          <!-- Date -->
          <div class="border-0">
            <label class="block text-sm font-montserrat font-medium text-black/80 dark:text-white/80 mb-2 border-0">
              Date
            </label>
            <!-- Native date input for mobile -->
            <div v-if="isMobileInput" class="relative">
              <input
                type="date"
                :value="form.date"
                @input="handleNativeDateInput"
                class="input w-full h-10 text-sm font-montserrat font-medium border-0 bg-[#F9F9F9] dark:bg-[#111111]"
              />
            </div>
            <!-- Custom date input for desktop -->
            <div v-else class="relative flex items-center">
              <input
                type="text"
                ref="dateTextInput"
                :value="formatDateDDMMYYYY(form.date)"
                @input="handleDateInput($event)"
                @blur="handleDateBlur"
                placeholder="DD.MM.YYYY"
                class="input w-full h-10 text-sm placeholder:text-black/50 dark:placeholder:text-white/50 font-montserrat font-medium border-0 bg-[#F9F9F9] dark:bg-[#111111] pr-10"
              />
              <button
                type="button"
                @click.stop="showDatePicker = !showDatePicker"
                class="absolute right-3 p-0.5 text-gray-400 hover:text-gray-600 dark:hover:text-gray-300"
              >
                <svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
                </svg>
              </button>
              <DatePicker
                v-if="showDatePicker"
                :model-value="form.date"
                @update:model-value="handleDatePickerSelect"
                :trigger-mode="true"
                @close="showDatePicker = false"
              />
            </div>
          </div>

          <!-- From Account -->
          <div class="border-0">
            <label class="block text-sm font-montserrat font-medium text-black/80 dark:text-white/80 mb-2 border-0">
              Account *
            </label>
            <SearchableDropdown
              ref="fromAccountRef"
              v-model="form.from_account_id"
              :options="accountOptions"
              placeholder="Select account"
              :error-class="validationErrors.fromAccount ? 'error-border' : ''"
              :teleport="true"
              variant="modal"
            />
            <p v-if="validationErrors.fromAccount" class="text-red-600 dark:text-red-400 text-xs font-montserrat font-medium mt-1.5 border-0">
              Account is required
            </p>
          </div>

          <!-- Transaction Type -->
          <div class="border-0">
            <label class="block text-sm font-montserrat font-medium text-black/80 dark:text-white/80 mb-2 border-0">
              Type *
            </label>
            <div class="grid grid-cols-3 gap-2 border-0">
              <button
                type="button"
                @click="selectType('inflow')"
                :class="[
                  'px-3 py-2.5 text-sm font-montserrat font-semibold rounded-lg transition-all border-0',
                  form.type === 'inflow'
                    ? 'bg-green-100 dark:bg-green-900/30 text-green-800 dark:text-green-300 shadow-sm'
                    : 'bg-[#F9F9F9] dark:bg-[#111111] text-black/70 dark:text-white/70 hover:ring-1 hover:ring-black/15 dark:hover:ring-white/30'
                ]"
              >
                Inflow
              </button>
              <button
                type="button"
                @click="selectType('outflow')"
                :class="[
                  'px-3 py-2.5 text-sm font-montserrat font-semibold rounded-lg transition-all border-0',
                  form.type === 'outflow'
                    ? 'bg-red-100 dark:bg-red-900/30 text-red-800 dark:text-red-300 shadow-sm'
                    : 'bg-[#F9F9F9] dark:bg-[#111111] text-black/70 dark:text-white/70 hover:ring-1 hover:ring-black/15 dark:hover:ring-white/30'
                ]"
              >
                Outflow
              </button>
              <button
                type="button"
                @click="selectType('transfer')"
                :class="[
                  'px-3 py-2.5 text-sm font-montserrat font-semibold rounded-lg transition-all border-0',
                  form.type === 'transfer'
                    ? 'bg-blue-100 dark:bg-blue-900/30 text-blue-800 dark:text-blue-300 shadow-sm'
                    : 'bg-[#F9F9F9] dark:bg-[#111111] text-black/70 dark:text-white/70 hover:ring-1 hover:ring-black/15 dark:hover:ring-white/30'
                ]"
              >
                Transfer
              </button>
            </div>
            <p v-if="validationErrors.type" class="text-red-600 dark:text-red-400 text-xs font-montserrat font-medium mt-1.5 border-0">
              Please select a transaction type
            </p>
          </div>

          <!-- Category (for outflows from on-budget accounts) -->
          <div v-if="showCategoryField" class="border-0">
            <label class="block text-sm font-montserrat font-medium text-black/80 dark:text-white/80 mb-2 border-0">
              Category *
            </label>
            <div class="relative" ref="categoryRef">
              <input
                ref="categoryInputRef"
                v-model="categorySearch"
                @focus="handleCategoryFocus"
                @input="showCategoryDropdown = true"
                @keydown="handleCategoryKeyDown"
                :placeholder="selectedCategoryName || 'Select a category'"
                :class="[
                  'input w-full h-10 text-sm placeholder:text-black/50 dark:placeholder:text-white/50 font-montserrat font-medium border-0 bg-[#F9F9F9] dark:bg-[#111111]',
                  validationErrors.category ? 'ring-2 ring-red-500' : ''
                ]"
              />
              <!-- Category dropdown - teleported on desktop only -->
              <Teleport to="body" :disabled="!shouldTeleportDropdowns">
                <div
                  v-if="showCategoryDropdown"
                  :class="[
                    'bg-[#F9F9F9] dark:bg-[#111111] border border-black/10 dark:border-white/10 rounded-lg shadow-lg overflow-auto',
                    shouldTeleportDropdowns ? 'category-dropdown-teleported' : 'absolute z-20 mt-1 w-full max-h-60'
                  ]"
                  :style="shouldTeleportDropdowns ? categoryDropdownStyle : {}"
                >
                  <div
                    v-for="(category, index) in filteredCategories"
                    :key="category.id"
                    @mousedown="selectCategory(category)"
                    @mouseenter="categoryDropdownSelectedIndex = index"
                    :class="[
                      'px-3 py-2 cursor-pointer text-sm font-montserrat text-black dark:text-white',
                      categoryDropdownSelectedIndex === index
                        ? 'bg-blue-100 dark:bg-blue-900/40'
                        : 'hover:bg-[#F0F0F0] dark:hover:bg-[#1A1A1A]'
                    ]"
                  >
                    {{ category.name }}
                  </div>
                  <div v-if="filteredCategories.length === 0" class="px-3 py-2 text-xs text-gray-400 dark:text-gray-500">No categories found</div>
                </div>
              </Teleport>
            </div>
            <p v-if="validationErrors.category" class="text-red-600 dark:text-red-400 text-xs font-montserrat font-medium mt-1.5 border-0">
              Category is required
            </p>
          </div>

          <!-- To Account (for transfers) -->
          <div v-if="form.type === 'transfer'" class="border-0">
            <label class="block text-sm font-montserrat font-medium text-black/80 dark:text-white/80 mb-2 border-0">
              To Account *
            </label>
            <SearchableDropdown
              v-model="form.to_account_id"
              :options="accountOptions"
              placeholder="Select destination account"
              :error-class="validationErrors.toAccount ? 'error-border' : ''"
              :teleport="true"
              variant="modal"
            />
            <p v-if="validationErrors.toAccount && !validationErrors.sameAccount" class="text-red-600 dark:text-red-400 text-xs font-montserrat font-medium mt-1.5 border-0">
              To account is required
            </p>
            <p v-if="validationErrors.sameAccount" class="text-red-600 dark:text-red-400 text-xs font-montserrat font-medium mt-1.5 border-0">
              Cannot transfer to the same account
            </p>
          </div>

          <!-- Tag/Payee (for inflows and outflows, only when type selected) -->
          <div v-if="form.type && form.type !== 'transfer'" class="border-0">
            <label class="block text-sm font-montserrat font-medium text-black/80 dark:text-white/80 mb-2 border-0">
              {{ form.type === 'inflow' ? 'Income Source' : 'Tag' }}
            </label>
            <TagInput
              v-model="form.payee"
              :transaction-type="form.type"
              :category-id="form.type === 'outflow' ? form.budget_category_id : undefined"
              :placeholder="form.type === 'inflow' ? 'Income source...' : 'Tag...'"
              :readonly="isTagReadonly"
              variant="modal"
              :teleport="true"
            />
            <p v-if="validationErrors.multipleTags" class="text-red-600 dark:text-red-400 text-xs font-montserrat font-medium mt-1.5 border-0">
              Outflow transactions can only have one tag
            </p>
          </div>

          <!-- Amount (Outflow for transfers, primary for inflow/outflow) - only when type selected -->
          <div v-if="form.type" class="border-0">
            <label class="block text-sm font-montserrat font-medium text-black/80 dark:text-white/80 mb-2 border-0">
              {{ form.type === 'transfer' ? 'Outflow Amount' : (form.type === 'inflow' ? 'Inflow Amount' : 'Outflow Amount') }} *
            </label>
            <div class="relative">
              <span class="absolute left-3 top-1/2 transform -translate-y-1/2 text-black/50 dark:text-white/50 font-montserrat font-medium text-sm border-0">
                {{ amountHint }}
              </span>
              <input
                type="number"
                :step="primaryAmountStep"
                v-model.number="primaryAmount"
                :class="[
                  'input w-full h-10 text-sm placeholder:text-black/50 dark:placeholder:text-white/50 font-montserrat font-medium border-0 bg-[#F9F9F9] dark:bg-[#111111] pl-12 text-right [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none',
                  validationErrors.amount ? 'ring-2 ring-red-500' : ''
                ]"
                placeholder="0.00"
              />
            </div>
            <p v-if="validationErrors.amount" class="text-red-600 dark:text-red-400 text-xs font-montserrat font-medium mt-1.5 border-0">
              Amount is required
            </p>
          </div>

          <!-- Inflow Amount (always shown for transfers) -->
          <div v-if="form.type === 'transfer'" class="border-0">
            <label class="block text-sm font-montserrat font-medium text-black/80 dark:text-white/80 mb-2 border-0">
              Inflow Amount *
            </label>
            <div class="relative">
              <span class="absolute left-3 top-1/2 transform -translate-y-1/2 text-black/50 dark:text-white/50 font-montserrat font-medium text-sm border-0">
                {{ secondaryAmountHint }}
              </span>
              <input
                type="number"
                :step="inflowAmountStep"
                v-model.number="form.inflow"
                :class="[
                  'input w-full h-10 text-sm placeholder:text-black/50 dark:placeholder:text-white/50 font-montserrat font-medium border-0 bg-[#F9F9F9] dark:bg-[#111111] pl-12 text-right [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none',
                  isInflowSuggested ? 'text-black/40 dark:text-white/40' : '',
                  validationErrors.inflowAmount ? 'ring-2 ring-red-500' : ''
                ]"
                placeholder="0.00"
                @input="handleInflowManualEdit"
              />
            </div>
            <p v-if="validationErrors.inflowAmount" class="text-red-600 dark:text-red-400 text-xs font-montserrat font-medium mt-1.5 border-0">
              Inflow amount is required
            </p>
          </div>

          </div>
        </div>

        <!-- Fixed Footer -->
        <div class="px-8 pt-4 pb-8 space-y-3 border-0">
          <div class="flex gap-3 border-0">
            <button
              type="button"
              @click="$emit('close')"
              class="flex-1 px-4 py-2.5 text-sm font-montserrat font-semibold text-black/70 dark:text-white/70 bg-[#F9F9F9] dark:bg-[#111111] rounded-lg hover:opacity-90 transition-opacity border-0"
              :disabled="saving"
            >
              Cancel
            </button>
            <button
              type="submit"
              :class="[
                'flex-1 px-4 py-2.5 text-sm font-montserrat font-semibold bg-black text-white dark:bg-white dark:text-black rounded-lg transition-opacity border-0',
                saving ? 'opacity-50' : 'hover:opacity-90'
              ]"
              :disabled="saving"
            >
              {{ saving ? (transactionToEdit ? 'Saving...' : 'Adding...') : (transactionToEdit ? 'Save Changes' : 'Add Transaction') }}
            </button>
          </div>

          <!-- Error Message -->
          <div v-if="error" class="text-red-600 dark:text-red-400 text-sm font-montserrat font-medium p-3 bg-red-50 dark:bg-red-900/20 rounded-lg border-0">
            {{ error }}
          </div>
        </div>
      </form>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, reactive, ref, watch, onMounted, onUnmounted, nextTick } from 'vue'
import { storeToRefs } from 'pinia'
import { useAccountsStore } from '@/stores/accounts'
import { useTransactions } from '@/composables/useTransactions'
import { useBudgetCategories } from '@/composables/useBudgetCategories'
import { useDropdownPosition } from '@/composables/useDropdownPosition'
import type { BudgetCategory } from '@/composables/useBudgetCategories'
import type { TransactionType } from '@/types'
import TagInput from '@/components/TagInput.vue'
import SearchableDropdown from '@/components/SearchableDropdown.vue'
import DatePicker from '@/components/DatePicker.vue'
import { getLocalDateString, formatDateDDMMYYYY, parseDDMMYYYY } from '@/utils/dates'
import { StockService } from '@/services/stockService'
import CryptoService from '@/services/cryptoService'
import CommodityService from '@/services/commodityService'
import { currencyService } from '@/services/currencyService'

import type { Transaction } from '@/types'

const props = defineProps<{
  transactionToEdit?: Transaction | null
}>()

const emit = defineEmits<{ (e: 'close'): void; (e: 'added'): void; (e: 'updated'): void }>()

const aStore = useAccountsStore()
const { accounts, userPrimaryCurrency } = storeToRefs(aStore)
const { add, update } = useTransactions()
const { categories, fetchCategories } = useBudgetCategories()

const form = reactive({
  date: getLocalDateString(),
  from_account_id: '',
  to_account_id: '',
  payee: '',
  inflow: undefined as number | undefined,
  outflow: undefined as number | undefined,
  type: '' as '' | 'inflow' | 'outflow' | 'transfer',
  budget_category_id: undefined as string | undefined
})

// Initialize form when editing
const initializeForm = (transaction: Transaction) => {
  form.date = transaction.date
  form.from_account_id = transaction.from_account_id || ''
  form.to_account_id = transaction.to_account_id || ''
  form.payee = transaction.payee || ''
  form.type = transaction.transaction_type as 'inflow' | 'outflow' | 'transfer'
  form.budget_category_id = transaction.budget_category_id || undefined
  
  // Extract amounts based on transaction type
  if (transaction.transaction_type === 'outflow') {
    form.outflow = transaction.amount || undefined
    form.inflow = transaction.fiat_amount || undefined
  } else if (transaction.transaction_type === 'inflow') {
    form.inflow = transaction.fiat_amount || undefined
    form.outflow = transaction.amount || undefined
  } else if (transaction.transaction_type === 'transfer') {
    form.outflow = transaction.amount || undefined
    form.inflow = transaction.fiat_amount || transaction.amount || undefined
  }
}

// Watch for transactionToEdit changes
watch(() => props.transactionToEdit, (transaction) => {
  if (transaction) {
    initializeForm(transaction)
  } else {
    // Reset form when not editing
    form.date = getLocalDateString()
    form.from_account_id = ''
    form.to_account_id = ''
    form.payee = ''
    form.inflow = undefined
    form.outflow = undefined
    form.type = ''
    form.budget_category_id = undefined
  }
}, { immediate: true })

const saving = ref(false)
const error = ref<string | null>(null)
const showDatePicker = ref(false)

// Track mousedown on backdrop to prevent closing when dragging from inside modal
const mouseDownOnBackdrop = ref(false)
const handleBackdropMouseDown = () => { mouseDownOnBackdrop.value = true }
const handleBackdropMouseUp = () => {
  if (mouseDownOnBackdrop.value) emit('close')
  mouseDownOnBackdrop.value = false
}
const dateTextInput = ref<HTMLInputElement | null>(null)
// @ts-expect-error - used in template ref
const fromAccountRef = ref<InstanceType<typeof SearchableDropdown>>()
const categoryRef = ref<HTMLElement | null>(null)
const categoryInputRef = ref<HTMLInputElement | null>(null)
const showCategoryDropdown = ref(false)
const categorySearch = ref('')
const isInflowSuggested = ref(false)
const categoryDropdownSelectedIndex = ref(0)

// Detect if we should teleport dropdowns (desktop only)
const shouldTeleportDropdowns = ref(window.innerWidth >= 1024)

// Update on resize
const handleDropdownResize = () => {
  shouldTeleportDropdowns.value = window.innerWidth >= 1024
}

// Detect mobile devices for native date picker
const isMobileInput = computed(() => {
  const isTouchDevice = window.matchMedia("(pointer: coarse)").matches
  const isSmallScreen = window.innerWidth < 768
  return isTouchDevice && isSmallScreen
})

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

// Auto-scroll focused element into view (scroll to bottom for amount fields)
const handleFocusIn = (event: FocusEvent) => {
  const target = event.target as HTMLElement
  if (!target || !scrollContainerRef.value) return

  // Small delay to allow any layout changes to settle
  setTimeout(() => {
    // Check if this is an amount input (number type near bottom of form)
    const isAmountInput = target.tagName === 'INPUT' && (target as HTMLInputElement).type === 'number'

    if (isAmountInput) {
      // Scroll to the very bottom for amount fields
      scrollContainerRef.value?.scrollTo({
        top: scrollContainerRef.value.scrollHeight,
        behavior: 'smooth'
      })
    } else {
      target.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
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
    const errorElement = scrollContainerRef.value?.querySelector('.error-border, .ring-red-500, [class*="ring-red"]')
    if (errorElement) {
      errorElement.scrollIntoView({ behavior: 'smooth', block: 'center' })
    } else {
      // Fallback: scroll to top if no error element found
      scrollContainerRef.value?.scrollTo({ top: 0, behavior: 'smooth' })
    }
  }, 50)
}

// ResizeObserver to detect content size changes
let resizeObserver: ResizeObserver | null = null

// Validation errors
const validationErrors = reactive({
  type: false,
  category: false,
  fromAccount: false,
  toAccount: false,
  amount: false,
  inflowAmount: false,
  sameAccount: false,
  multipleTags: false
})

// Investment price state for auto-fill
const investmentUnitPrice = ref<number | null>(null)
const hasManualInflowOverride = ref(false)

// Handle manual edit of inflow field
const handleInflowManualEdit = () => {
  hasManualInflowOverride.value = true
  isInflowSuggested.value = false
}

// Account options for searchable dropdowns
const accountOptions = computed(() =>
  accounts.value.map(account => ({
    value: account.id,
    label: account.name
  }))
)

const fromAccount = computed(() => accounts.value.find(a => a.id === form.from_account_id))
const toAccount = computed(() => accounts.value.find(a => a.id === form.to_account_id))
const currencyCode = computed(() => fromAccount.value?.currency_code || userPrimaryCurrency.value || 'USD')

// Check if from account is on-budget
const fromIsOnBudget = computed(() => {
  const acc = fromAccount.value
  if (!acc) return false
  return acc.account_type_id === 'on_budget'
})

// Show category field for outflows from on-budget accounts
const showCategoryField = computed(() => {
  return form.type === 'outflow' && fromIsOnBudget.value
})

// Filter categories for dropdown
const filteredCategories = computed(() => {
  const q = categorySearch.value.trim().toLowerCase()
  // Only show sub-categories (with parent_id), active, not archived, excluding auto-assigned categories
  const base = categories.value.filter(c => {
    const name = c.name.toLowerCase()
    return c.parent_id && c.is_active && !c.archived_at &&
      name !== 'investments' && name !== 'savings' && name !== 'debts'
  })
  const filtered = !q ? base : base.filter(c => c.name.toLowerCase().includes(q))
  return filtered.slice().sort((a, b) => a.name.localeCompare(b.name))
})

// Selected category name
const selectedCategoryName = computed(() => {
  if (!form.budget_category_id) return ''
  const cat = categories.value.find(c => c.id === form.budget_category_id)
  return cat?.name || ''
})

// Amount hint based on account type
const amountHint = computed(() => {
  if (fromAccount.value) {
    return symbolForAccount(fromAccount.value)
  }
  return currencyCode.value
})

// Secondary amount hint for transfers
const secondaryAmountHint = computed(() => {
  if (toAccount.value) {
    return symbolForAccount(toAccount.value)
  }
  return currencyCode.value
})

// Check if this is an investment transfer pair (cash <-> investment)
const isInvestmentPair = computed(() => {
  if (form.type !== 'transfer') return false
  const from = fromAccount.value
  const to = toAccount.value
  if (!from || !to) return false

  const fromIsCash = isCashLike(from)
  const toIsCash = isCashLike(to)
  const fromIsInv = isInvestmentAcc(from)
  const toIsInv = isInvestmentAcc(to)

  return (fromIsCash && toIsInv) || (fromIsInv && toIsCash)
})

// Primary amount getter/setter
const primaryAmount = computed({
  get: () => form.type === 'inflow' ? form.inflow : form.outflow,
  set: (val) => {
    if (form.type === 'inflow') {
      form.inflow = val
    } else {
      form.outflow = val
    }
  }
})

// Check if TagInput should be readonly (for "Off-budget" tag on investment account outflows)
const isTagReadonly = computed(() => {
  if (form.type !== 'outflow' || !form.from_account_id) return false
  const selectedAccount = fromAccount.value
  if (!selectedAccount) return false
  const isInvestmentAccount = ['stocks', 'crypto', 'commodities', 'real_estate', 'forex'].includes(selectedAccount.account_type_id)
  return isInvestmentAccount && form.payee === 'Off-budget'
})

// Helper functions
const isCashLike = (acc?: any) => acc && (
  acc.account_type_id === 'on_budget' ||
  acc.account_type_id === 'off_budget_main_currency' ||
  acc.account_type_id === 'off_budget'
)

const isInvestmentAcc = (acc?: any) => acc && ['stocks', 'crypto', 'commodities', 'real_estate', 'forex'].includes(acc.account_type_id)

const symbolForAccount = (account?: any) => {
  if (!account) return ''
  const type = account.account_type_id
  if (type === 'stocks') return (account.asset_symbol || account.currency_code || '').toUpperCase()
  if (type === 'crypto') return (account.currency_code || account.asset_symbol || '').toUpperCase()
  if (type === 'commodities') {
    const ticker = (account.currency_code || account.asset_symbol || '').toUpperCase()
    return ticker ? `${ticker} g` : ''
  }
  if (type === 'forex') return (account.currency_code || '').toUpperCase()
  return (account.currency_code || '').toUpperCase()
}

// Get unit price in user's primary currency
const getUnitPriceInPrimary = async (acc: any, userPrimary: string): Promise<number> => {
  if (!acc) return 0
  const type = acc.account_type_id

  if (type === 'stocks') {
    const q = await StockService.getCurrentPrice(acc.asset_symbol || '')
    if (!q) return 0
    return await currencyService.convertCurrency(q.price, q.currency || 'USD', userPrimary)
  }

  if (type === 'crypto') {
    const p = await CryptoService.getCryptoPrice(acc.asset_symbol || '')
    if (!p) return 0
    return await currencyService.convertCurrency(p.current_price, 'USD', userPrimary)
  }

  if (type === 'commodities') {
    const usdPerOz = await CommodityService.getMetalPrice(acc.currency_code || 'XAU')
    if (usdPerOz == null) return 0
    return await currencyService.convertCurrency(usdPerOz, 'USD', userPrimary)
  }

  if (type === 'forex') {
    return await currencyService.convertCurrency(1, acc.currency_code, userPrimary)
  }

  return 0
}

// Select transaction type
const selectType = (type: 'inflow' | 'outflow' | 'transfer') => {
  form.type = type
  validationErrors.type = false
  // Reset category for non-outflow types
  if (type !== 'outflow') {
    form.budget_category_id = undefined
    categorySearch.value = ''
  }
  // Handle payee for investment accounts
  if (form.from_account_id) {
    const selectedAccount = fromAccount.value
    if (selectedAccount) {
      const isInvestmentAccount = ['stocks', 'crypto', 'commodities', 'real_estate', 'forex'].includes(selectedAccount.account_type_id)
      if (type === 'outflow' && isInvestmentAccount) {
        form.payee = 'Off-budget'
      } else {
        form.payee = ''
      }
    }
  }
}

// Select category
const selectCategory = (category: BudgetCategory) => {
  form.budget_category_id = category.id
  categorySearch.value = category.name
  showCategoryDropdown.value = false
  validationErrors.category = false
  // Keep focus on input after selection
  nextTick(() => {
    categoryInputRef.value?.focus()
  })
}

// Handle category input focus
const handleCategoryFocus = () => {
  if (form.budget_category_id) {
    // If category is already selected, clicking opens dropdown without clearing
    showCategoryDropdown.value = true
    categoryDropdownSelectedIndex.value = 0
  } else {
    showCategoryDropdown.value = true
    categoryDropdownSelectedIndex.value = 0
  }
}

// Handle category dropdown keyboard navigation
const handleCategoryKeyDown = (event: KeyboardEvent) => {
  if (!showCategoryDropdown.value && event.key === 'Enter') {
    // Reopen dropdown on Enter when closed
    event.preventDefault()
    event.stopPropagation()
    showCategoryDropdown.value = true
    categoryDropdownSelectedIndex.value = 0
    return
  }

  if (!showCategoryDropdown.value) return

  // When dropdown is open, prevent event from bubbling to scroll container
  if (['ArrowDown', 'ArrowUp', 'Enter', 'Escape'].includes(event.key)) {
    event.preventDefault()
    event.stopPropagation()
  }

  if (event.key === 'ArrowDown') {
    categoryDropdownSelectedIndex.value = Math.min(
      categoryDropdownSelectedIndex.value + 1,
      filteredCategories.value.length - 1
    )
    // Scroll selected item into view
    nextTick(() => {
      const dropdown = document.querySelector('.category-dropdown-teleported')
      const items = dropdown?.querySelectorAll('.px-3.py-2.cursor-pointer')
      const selected = items?.[categoryDropdownSelectedIndex.value] as HTMLElement
      selected?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
    })
  } else if (event.key === 'ArrowUp') {
    categoryDropdownSelectedIndex.value = Math.max(
      categoryDropdownSelectedIndex.value - 1,
      0
    )
    // Scroll selected item into view
    nextTick(() => {
      const dropdown = document.querySelector('.category-dropdown-teleported')
      const items = dropdown?.querySelectorAll('.px-3.py-2.cursor-pointer')
      const selected = items?.[categoryDropdownSelectedIndex.value] as HTMLElement
      selected?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
    })
  } else if (event.key === 'Enter') {
    const selected = filteredCategories.value[categoryDropdownSelectedIndex.value]
    if (selected) {
      selectCategory(selected)
    }
  } else if (event.key === 'Escape') {
    showCategoryDropdown.value = false
  }
}

// Date handlers
const handleDateInput = (event: Event) => {
  const target = event.target as HTMLInputElement
  let value = target.value
  value = value.replace(/[^\d.]/g, '')
  if (value.length > 2 && value[2] !== '.') {
    value = value.slice(0, 2) + '.' + value.slice(2)
  }
  if (value.length > 5 && value[5] !== '.') {
    value = value.slice(0, 5) + '.' + value.slice(5)
  }
  if (value.length > 10) {
    value = value.slice(0, 10)
  }
  target.value = value
  const parsed = parseDDMMYYYY(value)
  if (parsed) {
    form.date = parsed
  }
}

const handleDateBlur = (event: Event) => {
  const target = event.target as HTMLInputElement
  const parsed = parseDDMMYYYY(target.value)
  if (!parsed && target.value) {
    target.value = formatDateDDMMYYYY(form.date)
  } else if (parsed) {
    form.date = parsed
    target.value = formatDateDDMMYYYY(parsed)
  } else {
    target.value = formatDateDDMMYYYY(form.date)
  }
}

const handleDatePickerSelect = (date: string) => {
  form.date = date
  showDatePicker.value = false
  if (dateTextInput.value) {
    dateTextInput.value.value = formatDateDDMMYYYY(date)
  }
}

const handleNativeDateInput = (event: Event) => {
  const target = event.target as HTMLInputElement
  form.date = target.value // Native input already uses YYYY-MM-DD format
}

// Validate form
const validateForm = () => {
  Object.keys(validationErrors).forEach(key => {
    validationErrors[key as keyof typeof validationErrors] = false
  })

  let isValid = true

  // Type required
  if (!form.type) {
    validationErrors.type = true
    isValid = false
  }

  // From account required
  if (!form.from_account_id) {
    validationErrors.fromAccount = true
    isValid = false
  }

  // To account required for transfers
  if (form.type === 'transfer' && !form.to_account_id) {
    validationErrors.toAccount = true
    isValid = false
  }

  // Same account check for transfers
  if (form.type === 'transfer' && form.from_account_id === form.to_account_id) {
    validationErrors.sameAccount = true
    validationErrors.toAccount = true
    isValid = false
  }

  // Category required for on-budget outflows
  if (form.type === 'outflow' && fromIsOnBudget.value && !form.budget_category_id) {
    validationErrors.category = true
    isValid = false
  }

  // Amount required (only check if type is selected)
  if (form.type) {
    const amount = form.type === 'inflow' ? form.inflow : form.outflow
    if (!amount || amount <= 0) {
      validationErrors.amount = true
      isValid = false
    }

    // Inflow amount required for transfers
    if (form.type === 'transfer' && (!form.inflow || form.inflow <= 0)) {
      validationErrors.inflowAmount = true
      isValid = false
    }
  }

  // Single tag for outflows
  if (form.type === 'outflow' && form.payee && form.payee.includes(',')) {
    validationErrors.multipleTags = true
    isValid = false
  }

  // Scroll to first error if validation failed
  if (!isValid) {
    scrollToFirstError()
  }

  return isValid
}

// Save transaction
const save = async () => {
  if (!validateForm()) return

  saving.value = true
  error.value = null

  const isEditing = !!props.transactionToEdit

  try {
    if (form.type === 'transfer') {
      const outflowAmount = Number(form.outflow || 0)
      const inflowAmount = Number(form.inflow || outflowAmount)

      // Check if investment transfer
      const fromIsCash = isCashLike(fromAccount.value)
      const toIsCash = isCashLike(toAccount.value)
      const fromIsInv = isInvestmentAcc(fromAccount.value)
      const toIsInv = isInvestmentAcc(toAccount.value)
      const isInvestmentPair = (fromIsCash && toIsInv) || (fromIsInv && toIsCash)

      if (isInvestmentPair) {
        const investmentAccount = fromIsCash ? toAccount.value : fromAccount.value
        const unitPrice = await getUnitPriceInPrimary(investmentAccount, userPrimaryCurrency.value || 'EUR')

        const fiat = Number((fromIsCash ? form.outflow : form.inflow) || 0)
        const qty = Number((fromIsCash ? form.inflow : form.outflow) || 0)

        const transferData = {
          transaction_type: 'transfer' as TransactionType,
          from_account_id: form.from_account_id,
          to_account_id: form.to_account_id,
          amount: fromIsCash ? fiat : qty * unitPrice,
          currency_code: currencyCode.value,
          fiat_amount: fromIsCash ? qty * unitPrice : fiat,
          asset_quantity: qty,
          asset_price: unitPrice,
          asset_symbol: investmentAccount?.asset_symbol,
          date: form.date,
          payee: `To: ${toAccount.value?.name}`
        }
        if (isEditing) {
          await update(props.transactionToEdit!.id, transferData)
        } else {
          await add(transferData)
        }
      } else {
        const regularTransferData = {
          transaction_type: 'transfer' as TransactionType,
          from_account_id: form.from_account_id,
          to_account_id: form.to_account_id,
          amount: outflowAmount,
          currency_code: currencyCode.value,
          fiat_amount: inflowAmount,
          date: form.date,
          payee: 'Transfer'
        }
        if (isEditing) {
          await update(props.transactionToEdit!.id, regularTransferData)
        } else {
          await add(regularTransferData)
        }
      }
    } else {
      const inflow = Number(form.inflow || 0)
      const outflow = Number(form.outflow || 0)

      const isInv = isInvestmentAcc(fromAccount.value)
      if (isInv) {
        const unitPrice = await getUnitPriceInPrimary(fromAccount.value, userPrimaryCurrency.value || 'EUR')
        const primaryNative = form.type === 'inflow' ? inflow : outflow
        const outflowFiat = outflow > 0 ? Number((outflow * unitPrice).toFixed(2)) : 0
        const inflowFiat = inflow > 0 ? Number((inflow * unitPrice).toFixed(2)) : 0

        const investmentData = {
          transaction_type: form.type as TransactionType,
          from_account_id: form.from_account_id,
          amount: outflowFiat,
          currency_code: userPrimaryCurrency.value || 'EUR',
          fiat_amount: inflowFiat,
          asset_quantity: primaryNative,
          asset_price: unitPrice,
          asset_symbol: fromAccount.value?.asset_symbol,
          date: form.date,
          payee: form.payee || undefined,
          budget_category_id: form.budget_category_id
        }
        if (isEditing) {
          await update(props.transactionToEdit!.id, investmentData)
        } else {
          await add(investmentData)
        }
      } else {
        const regularData = {
          transaction_type: form.type as TransactionType,
          from_account_id: form.from_account_id,
          amount: outflow || 0,
          currency_code: currencyCode.value,
          fiat_amount: inflow || 0,
          date: form.date,
          payee: form.payee || undefined,
          budget_category_id: form.budget_category_id
        }
        if (isEditing) {
          await update(props.transactionToEdit!.id, regularData)
        } else {
          await add(regularData)
        }
      }
    }

    if (isEditing) {
      emit('updated')
    } else {
      emit('added')
    }
    emit('close')
  } catch (err) {
    error.value = err instanceof Error ? err.message : 'Failed to add transaction'
    console.error('Error adding transaction:', err)
  } finally {
    saving.value = false
  }
}

// Use improved dropdown positioning for category dropdown
const { dropdownStyle: categoryDropdownStyle, updatePosition: updateCategoryDropdownPosition } = useDropdownPosition({
  triggerRef: categoryInputRef,
  isOpen: showCategoryDropdown
})

// Click outside handler for category dropdown
const handleClickOutside = (event: MouseEvent) => {
  if (!showCategoryDropdown.value) return
  const target = event.target as HTMLElement | null
  // Check if click is inside the category wrapper OR inside the teleported dropdown
  if (!target) return
  if (categoryRef.value?.contains(target)) return
  // Check if click is inside teleported dropdown (by class)
  if (target.closest('.category-dropdown-teleported')) return
  showCategoryDropdown.value = false
}

// Watch for from account changes
watch(() => form.from_account_id, (newValue) => {
  if (newValue) {
    validationErrors.fromAccount = false
    const selectedAccount = accounts.value.find(a => a.id === newValue)
    if (selectedAccount) {
      const isInvestmentAccount = ['stocks', 'crypto', 'commodities', 'real_estate', 'forex'].includes(selectedAccount.account_type_id)
      if (form.type === 'outflow' && isInvestmentAccount) {
        form.payee = 'Off-budget'
      } else if (form.payee === 'Off-budget') {
        form.payee = ''
      }
    }
  }
})

// Watch for to account changes
watch(() => form.to_account_id, (newValue) => {
  if (newValue && form.from_account_id !== newValue) {
    validationErrors.toAccount = false
    validationErrors.sameAccount = false
  }
  if (newValue && form.from_account_id === newValue) {
    validationErrors.sameAccount = true
    validationErrors.toAccount = true
  }
})

// Fetch investment price when transfer pair changes
watch([() => form.type, () => form.from_account_id, () => form.to_account_id], async () => {
  // Reset state
  hasManualInflowOverride.value = false
  investmentUnitPrice.value = null

  if (form.type !== 'transfer') return
  if (!isInvestmentPair.value) return

  // Get the investment account
  const from = fromAccount.value
  const to = toAccount.value
  const investmentAccount = isCashLike(from) ? to : from

  if (investmentAccount) {
    try {
      const price = await getUnitPriceInPrimary(investmentAccount, userPrimaryCurrency.value || 'EUR')
      if (price > 0) {
        investmentUnitPrice.value = price
      }
    } catch (e) {
      console.warn('Failed to fetch investment price:', e)
    }
  }
}, { immediate: true })

// Auto-fill inflow based on outflow
watch(() => form.outflow, (newOutflow) => {
  if (form.type !== 'transfer' || hasManualInflowOverride.value) return
  if (newOutflow === undefined || newOutflow <= 0) return

  const from = fromAccount.value
  const to = toAccount.value
  if (!from || !to) return

  // Investment transfer: calculate units from fiat or vice versa
  if (isInvestmentPair.value && investmentUnitPrice.value) {
    const fromIsCash = isCashLike(from)
    if (fromIsCash) {
      // Cash -> Investment: inflow is units = outflow / price
      const toDecimals = getDecimalsFor(to)
      const units = newOutflow / investmentUnitPrice.value
      form.inflow = Number(units.toFixed(toDecimals))
    } else {
      // Investment -> Cash: inflow is fiat = outflow * price
      form.inflow = Number((newOutflow * investmentUnitPrice.value).toFixed(2))
    }
    isInflowSuggested.value = true
  } else {
    // Same-currency fiat transfer: mirror amounts
    form.inflow = newOutflow
    isInflowSuggested.value = true
  }
})

// Clear inflow validation error when filled
watch(() => form.inflow, (newInflow) => {
  if (newInflow && newInflow > 0) {
    validationErrors.inflowAmount = false
  }
})

// Helper to get decimal places for account type
const getDecimalsFor = (acc?: any) => {
  if (!acc) return 2
  const type = acc.account_type_id
  if (type === 'stocks') return 4
  if (type === 'crypto') return 8
  if (type === 'commodities') return 3
  if (type === 'forex') return 2
  return 2
}

// Helper to calculate step value based on decimals
const getStepFor = (acc?: any) => {
  const decimals = getDecimalsFor(acc)
  return Number('0.' + '0'.repeat(Math.max(decimals - 1, 0)) + '1')
}

// Dynamic step values for amount inputs
const primaryAmountStep = computed(() => {
  if (form.type === 'inflow') {
    return getStepFor(fromAccount.value)
  } else {
    return getStepFor(fromAccount.value)
  }
})

const inflowAmountStep = computed(() => {
  return getStepFor(toAccount.value || fromAccount.value)
})

// Watch for category dropdown visibility to update position (only when teleported/desktop)
watch(showCategoryDropdown, (show) => {
  if (show && shouldTeleportDropdowns.value) {
    // Double nextTick to ensure DOM is fully rendered
    nextTick(() => {
      nextTick(updateCategoryDropdownPosition)
    })
  }
})

// Watch for form type changes to recheck scroll state (content changes)
watch(() => form.type, () => {
  // Delay to allow DOM to update
  setTimeout(checkScrollState, 50)
})

// Fetch categories on mount
onMounted(() => {
  fetchCategories()
  document.addEventListener('click', handleClickOutside)
  window.addEventListener('resize', handleDropdownResize)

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

  // Auto-focus the first field (date input) - use double RAF for better timing
  requestAnimationFrame(() => {
    requestAnimationFrame(() => {
      if (dateTextInput.value) {
        dateTextInput.value.focus()
        // Trigger focus-visible by simulating keyboard interaction
        dateTextInput.value.dispatchEvent(new KeyboardEvent('keydown', {
          key: 'Tab',
          bubbles: true,
          cancelable: true
        }))
      }
    })
  })
})

onUnmounted(() => {
  document.removeEventListener('click', handleClickOutside)
  window.removeEventListener('resize', handleDropdownResize)
  resizeObserver?.disconnect()
})
</script>

<style scoped>
/* Error styling */
.error-border {
  border-color: #ef4444 !important;
  box-shadow: 0 0 0 1px #ef4444;
}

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
