<template>
  <tr class="transaction-row transaction-row-even editing-active">
    <!-- Star -->
    <td class="px-2 py-2 w-8 text-center">
      <button @click="form.is_starred = !form.is_starred" class="text-yellow-500 transition-colors star-button translate-y-[2px]">
        <svg class="w-4 h-4" :fill="form.is_starred ? 'currentColor' : 'none'" stroke="currentColor" stroke-width="1.75" viewBox="0 0 24 24">
          <path d="M12 2l2.91 5.88L21 9.27l-4.5 4.38 1.09 6.35L12 17.5l-5.59 2.5L7.5 13.65 3 9.27l6.09-1.39L12 2z" stroke-linejoin="round" stroke-linecap="round" />
        </svg>
      </button>
    </td>

    <!-- Date -->
    <td class="pl-2 pr-2 py-2 w-24">
      <!-- Native date input for mobile -->
      <div v-if="isMobileInput" class="relative">
        <input
          type="date"
          :value="form.date"
          @input="handleNativeDateInput"
          class="border-none rounded px-2 py-1 text-[0.83rem] w-full dark:bg-zinc-700 dark:border-zinc-600 dark:text-gray-200"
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
          class="border-none rounded px-2 pr-7 py-1 text-[0.83rem] w-full dark:bg-zinc-700 dark:border-zinc-600 dark:text-gray-200"
        />
        <button
          type="button"
          @click.stop="showDatePicker = !showDatePicker"
          class="absolute right-2 p-0.5 text-gray-400 hover:text-gray-600 dark:hover:text-gray-300"
        >
          <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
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
    </td>

    <!-- From Account -->
    <td class="pl-2 pr-2 py-2 w-48">
      <div class="flex flex-col">
        <SearchableDropdown
          ref="fromAccountRef"
          v-model="form.from_account_id"
          :options="accountOptions"
          placeholder="Account"
          :error-class="validationErrors.fromAccount ? 'error-border' : ''"
          :clear-on-focus="fromAccountPreFilled"
          @update:model-value="fromAccountPreFilled = false"
        />
        <div v-if="validationErrors.fromAccount" class="error-text">Account is required</div>
      </div>
    </td>

    <!-- Category selector (hybrid input + dropdown) -->
    <td class="pl-2 pr-2 py-2 w-40">
      <div class="relative" ref="categoryRef">
        <div class="flex flex-col">
          <input
            v-model="selector.search"
            @focus="selector.open = true"
            @input="selector.open = true"
            @keydown="handleCategoryKeydown"
            :placeholder="selectorLabel || 'Select: Inflow, Transfer, or Category'"
            :class="[
              'border-none rounded px-2 py-1 text-[0.83rem] w-full',
              'dark:bg-zinc-700 dark:border-zinc-600 dark:text-gray-200',
              validationErrors.category ? 'error-border' : ''
            ]"
          />
        <div v-if="selector.open" class="absolute z-20 mt-8 bg-[#F9F9F9] dark:bg-[#111111] border border-black/10 dark:border-white/10 rounded-lg shadow-lg w-full max-h-60 overflow-auto">
          <!-- All options from allCategoryOptions, with appropriate filtering -->
          <template v-for="(option, index) in allCategoryOptions" :key="`${option.type}-${option.value}`">
            <!-- Type options (Inflow, Transfer, Outflow) -->
            <div
              v-if="option.type === 'type'"
              @mousedown="option.value === 'inflow' ? selectInflow() : option.value === 'transfer' ? selectTransfer() : selectOutflow()"
              @mouseenter="categoryHighlightedIndex = index"
              :class="[
                'block w-full text-left px-3 py-2 cursor-pointer text-sm font-montserrat border-b border-black/5 dark:border-white/5 last:border-b-0 transition-colors',
                index === categoryHighlightedIndex 
                  ? 'bg-blue-100 dark:bg-blue-900/40 text-blue-800 dark:text-blue-200' 
                  : 'hover:bg-[#F0F0F0] dark:hover:bg-[#1A1A1A] text-black dark:text-white'
              ]"
            >
              {{ option.label }}
            </div>
          </template>
          
          <!-- Outflow Categories Section (only for on-budget accounts with categories) -->
          <template v-if="fromIsOnBudget && allCategoryOptions.some(opt => opt.type === 'category')">
            <div class="px-3 py-1.5 text-xs text-gray-500 dark:text-gray-400 border-t border-black/10 dark:border-white/10 bg-transparent">Outflow</div>
            <template v-for="(option, index) in allCategoryOptions" :key="`category-${option.type}-${option.value}`">
              <div
                v-if="option.type === 'category'"
                @mousedown="selectCategory(option.category)"
                @mouseenter="categoryHighlightedIndex = index"
                :class="[
                  'block w-full text-left px-3 py-2 cursor-pointer text-sm font-montserrat border-b border-black/5 dark:border-white/5 last:border-b-0 transition-colors',
                  index === categoryHighlightedIndex 
                    ? 'bg-blue-100 dark:bg-blue-900/40 text-blue-800 dark:text-blue-200' 
                    : 'hover:bg-[#F0F0F0] dark:hover:bg-[#1A1A1A] text-black dark:text-white'
                ]"
              >
                {{ option.label }}
              </div>
            </template>
          </template>
          
          <!-- No categories message (only for on-budget accounts without categories) -->
          <div v-if="fromIsOnBudget && !allCategoryOptions.some(opt => opt.type === 'category')" class="px-3 py-2 text-xs text-gray-400 dark:text-gray-500">No categories</div>
        </div>
        <div v-if="validationErrors.category" class="error-text">Category is required</div>
        </div>
      </div>
    </td>

    <!-- Tag -->
    <td class="pl-2 pr-2 py-2 w-48">
      <div class="flex flex-col">
        <div class="flex gap-2">
          <SearchableDropdown
            v-if="isTransfer"
            v-model="form.to_account_id"
            :options="accountOptions"
            placeholder="To account"
            :error-class="validationErrors.toAccount ? 'error-border' : ''"
            :clear-on-focus="toAccountPreFilled"
            @update:model-value="toAccountPreFilled = false"
          />
          <TagInput
            v-else-if="isInflow || isOutflow"
            v-model="form.payee"
            :transaction-type="isInflow ? 'inflow' : 'outflow'"
            :category-id="isOutflow ? form.budget_category_id : undefined"
            :placeholder="isInflow ? 'Income source...' : 'Tag...'"
            :readonly="isTagReadonly"
          />
          <input
            v-else
            v-model="form.payee"
            placeholder="Tag"
            class="border-none rounded px-2 py-1 text-[0.83rem] w-full dark:bg-zinc-700 dark:border-zinc-600 dark:text-gray-200"
          />
        </div>
        <div v-if="validationErrors.toAccount && !validationErrors.sameAccount" class="error-text">To account is required</div>
        <div v-if="validationErrors.sameAccount" class="error-text">Cannot transfer to the same account</div>
        <div v-if="validationErrors.multipleTags" class="error-text">Outflow transactions can only have one tag</div>
      </div>
    </td>

    <!-- Outflow with unit hint -->
    <td class="pl-2 pr-1 py-2 w-28">
      <div class="flex flex-col ml-auto">
        <div class="relative flex items-center">
          <span v-if="outHint" class="absolute left-2 text-xs text-gray-500 pointer-events-none">{{ outHint }}</span>
          <input
            type="number"
            :step="outStep"
            v-model.number="form.outflow"
            :class="[
              'border-none rounded py-1 text-[0.83rem] text-right w-full no-spinner',
              'dark:bg-zinc-700 dark:border-zinc-600 dark:text-gray-200',
              validationErrors.outflow ? 'error-border' : '',
              outHint ? 'pl-12 pr-2' : 'px-2'
            ]" 
            placeholder="0.00" 
            @keydown.enter="handleAmountEnter" 
          />
        </div>
        <div v-if="validationErrors.outflow" class="error-text text-right">Amount required</div>
      </div>
    </td>

    <!-- Inflow with unit hint -->
    <td class="pl-2 pr-1 py-2 w-28">
      <div class="flex flex-col ml-auto">
        <div class="relative flex items-center">
          <span v-if="inHint" class="absolute left-2 text-xs text-gray-500 pointer-events-none">{{ inHint }}</span>
          <input
            type="number"
            :step="inStep"
            v-model.number="form.inflow"
            :class="[
              'border-none rounded py-1 text-[0.83rem] text-right w-full no-spinner',
              'dark:bg-zinc-700 dark:border-zinc-600 dark:text-gray-200',
              validationErrors.inflow ? 'error-border' : '',
              inflowSuggestionClass,
              inHint ? 'pl-12 pr-2' : 'px-2'
            ]" 
            placeholder="0.00" 
            @keydown.enter="handleAmountEnter" 
          />
        </div>
        <div v-if="validationErrors.inflow" class="error-text text-right">Amount required</div>
      </div>
    </td>

    <!-- Save/Cancel -->
    <td class="px-2 py-2 w-28 text-right">
      <div class="flex justify-end gap-2">
        <button class="text-blue-600" @click="save" :disabled="saving">Add</button>
        <button class="text-gray-600" @click="$emit('cancel')">Cancel</button>
      </div>
    </td>
  </tr>
</template>

<style scoped>
/* Hide number input spinner arrows */
.no-spinner::-webkit-outer-spin-button,
.no-spinner::-webkit-inner-spin-button {
  -webkit-appearance: none;
  margin: 0;
}

.no-spinner[type=number] {
  -moz-appearance: textfield;
}

/* Error styling */
.error-border {
  border-color: #ef4444 !important;
  box-shadow: 0 0 0 1px #ef4444;
}

.error-text {
  color: #ef4444;
  font-size: 0.75rem;
  margin-top: 0.25rem;
}

/* Star hover fill effect */
.star-button:hover svg {
  fill: currentColor;
  opacity: 0.5;
}

.star-button:hover svg[fill="currentColor"] {
  opacity: 1;
}
</style>

<script setup lang="ts">
import { computed, reactive, ref, watch, onMounted, onUnmounted, nextTick } from 'vue'
import { storeToRefs } from 'pinia'
import { useAccountsStore } from '@/stores/accounts'
import { useTransactionsStore } from '@/stores/transactions'
import { useTransactions } from '@/composables/useTransactions'
import { useBudgetCategories } from '@/composables/useBudgetCategories'
import type { BudgetCategory } from '@/composables/useBudgetCategories'
import { StockService } from '@/services/stockService'
import CryptoService from '@/services/cryptoService'
import CommodityService from '@/services/commodityService'
import { currencyService } from '@/services/currencyService'
import TagInput from '@/components/TagInput.vue'
import SearchableDropdown from '@/components/SearchableDropdown.vue'
import DatePicker from '@/components/DatePicker.vue'
import { getLocalDateString, formatDateDDMMYYYY, parseDDMMYYYY } from '@/utils/dates'
import { TIME } from '@/constants'

// Type for category dropdown options (discriminated union)
type CategoryOption =
  | { type: 'type'; value: string; label: string }
  | { type: 'category'; value: string; label: string; category: BudgetCategory }

const emit = defineEmits<{ (e: 'cancel'): void; (e: 'added'): void }>()

const categoryRef = ref<HTMLElement | null>(null)

const aStore = useAccountsStore()
const tStore = useTransactionsStore()
const { accounts, userPrimaryCurrency } = storeToRefs(aStore)
const { filters } = storeToRefs(tStore)
const { add } = useTransactions()
const { categories, fetchCategories } = useBudgetCategories()

const form = reactive({
  is_starred: false,
  date: getLocalDateString(),
  from_account_id: '',
  to_account_id: '',
  payee: '',
  categoryText: '', // used only for payee free text when type is outflow and no category chosen
  inflow: undefined as number | undefined,
  outflow: undefined as number | undefined,
  type: 'outflow' as 'inflow' | 'outflow' | 'transfer' | 'investment',
  budget_category_id: undefined as string | undefined
})

// Track if account fields were pre-filled from filter
const fromAccountPreFilled = ref(false)
const toAccountPreFilled = ref(false)

const isTransfer = computed(() => form.type === 'transfer')
const isInflow = computed(() => form.type === 'inflow')
const isOutflow = computed(() => form.type === 'outflow')

// Check if TagInput should be readonly (for "Off-budget" tag on investment account outflows)
const isTagReadonly = computed(() => {
  if (form.type !== 'outflow' || !form.from_account_id) return false
  
  const selectedAccount = accounts.value.find(a => a.id === form.from_account_id)
  if (!selectedAccount) return false
  
  const isInvestmentAccount = ['stocks', 'crypto', 'commodities', 'real_estate', 'forex'].includes(selectedAccount.account_type_id)
  return isInvestmentAccount && form.payee === 'Off-budget'
})

const fromAccount = computed(() => accounts.value.find(a => a.id === form.from_account_id))
const toAccount = computed(() => accounts.value.find(a => a.id === form.to_account_id))
const currencyCode = computed(() => fromAccount.value?.currency_code || userPrimaryCurrency.value || 'USD')

// Account options for searchable dropdowns
const accountOptions = computed(() => 
  accounts.value.map(account => ({
    value: account.id,
    label: account.name
  }))
)
const fromIsOnBudget = computed(() => {
  const acc = fromAccount.value
  if (!acc) return true
  const typeId = acc.account_type_id
  return typeId === 'on_budget'
})

// Detect mobile devices for native date picker
const isMobileInput = computed(() => {
  const isTouchDevice = window.matchMedia("(pointer: coarse)").matches
  const isSmallScreen = window.innerWidth < 768
  return isTouchDevice && isSmallScreen
})

// Unit hints and step per account type
const decimalsFor = (acc?: any) => {
  if (!acc) return 2
  const type = acc.account_type_id
  // We need the category; we can infer via id prefix conventions in this repo or default
  // Fallback: stocks 4, crypto 8, commodities 3, forex 2, else 2
  if (type === 'stocks') return 4
  if (type === 'crypto') return 8
  if (type === 'commodities') return 3
  if (type === 'forex') return 2
  return 2
}

const stepFor = (acc?: any) => Number('0.' + '0'.repeat(Math.max(decimalsFor(acc) - 1, 0)) + '1')

const outStep = computed(() => stepFor(fromAccount.value))
const inStep = computed(() => stepFor(toAccount.value || fromAccount.value))

// Cash/investment helpers
const isCashLike = (acc?: any) => acc && (
  acc.account_type_id === 'on_budget' ||
  acc.account_type_id === 'off_budget_main_currency' ||
  acc.account_type_id === 'off_budget'
)
const isInvestmentAcc = (acc?: any) => acc && ['stocks','crypto','commodities','real_estate','forex'].includes(acc.account_type_id)
const isFiatToFiat = computed(() => {
  const from = fromAccount.value
  const to = toAccount.value
  if (!from || !to) return false
  if (!(isCashLike(from) && isCashLike(to))) return false
  const fromCode = from.currency_code || (userPrimaryCurrency.value || 'USD')
  const toCode = to.currency_code || (userPrimaryCurrency.value || 'USD')
  return fromCode === toCode
})
const isInvestmentPair = computed(() => (isCashLike(fromAccount.value) && isInvestmentAcc(toAccount.value)) || (isInvestmentAcc(fromAccount.value) && isCashLike(toAccount.value)))

const symbolForAccount = (account?: any) => {
  if (!account) return ''
  const type = account.account_type_id
  // Use short symbols in UI
  if (type === 'stocks') return (account.asset_symbol || account.currency_code || '').toUpperCase()
  if (type === 'crypto') return (account.currency_code || account.asset_symbol || '').toUpperCase()
  if (type === 'commodities') {
    const ticker = (account.currency_code || account.asset_symbol || '').toUpperCase()
    return ticker ? `${ticker} g` : ''
  }
  if (type === 'forex') return (account.currency_code || '').toUpperCase()
  return (account.currency_code || '').toUpperCase()
}

const outHint = computed(() => {
  if (fromAccount.value) return symbolForAccount(fromAccount.value)
  // Show default currency when no account is selected, like inHint does
  if (form.type === 'inflow' || form.type === 'outflow') return currencyCode.value
  return ''
})

const inHint = computed(() => {
  if (toAccount.value) return symbolForAccount(toAccount.value)
  if (form.type === 'inflow' || form.type === 'outflow') return symbolForAccount(fromAccount.value) || currencyCode.value
  return ''
})

// Validation logic
const validationErrors = reactive({
  category: false,
  fromAccount: false,
  toAccount: false,
  outflow: false,
  inflow: false,
  sameAccount: false,
  multipleTags: false
})

const validateForm = () => {
  // Reset errors
  Object.keys(validationErrors).forEach(key => {
    validationErrors[key as keyof typeof validationErrors] = false
  })

  let isValid = true

  // Rule 1: No transfers to the same account
  if (isTransfer.value && form.from_account_id && form.to_account_id && form.from_account_id === form.to_account_id) {
    validationErrors.sameAccount = true
    validationErrors.toAccount = true
    isValid = false
  }

  // Rule 2: Category field is mandatory for outflows from on-budget accounts only
  if (isOutflow.value && !form.budget_category_id) {
    // Only require budget category for on-budget account outflows
    if (fromIsOnBudget.value) {
      validationErrors.category = true
      isValid = false
    }
  }

  // Rule 3: From account is always required
  if (!form.from_account_id) {
    validationErrors.fromAccount = true
    isValid = false
  }

  // Rule 4: For transfers, to account is required
  if (isTransfer.value && !form.to_account_id) {
    validationErrors.toAccount = true
    isValid = false
  }

  // Rule 5: Single tag validation for outflow transactions
  if (isOutflow.value && form.payee && form.payee.includes(',')) {
    validationErrors.multipleTags = true
    isValid = false
  }

  // Rule 6: Amount validation based on transaction type
  // For outflow transactions: outflow is required, inflow is optional
  if (isOutflow.value && (!form.outflow || form.outflow <= 0)) {
    validationErrors.outflow = true
    isValid = false
  }

  // For inflow transactions: inflow is required, outflow is optional  
  if (isInflow.value && (!form.inflow || form.inflow <= 0)) {
    validationErrors.inflow = true
    isValid = false
  }

  if (isTransfer.value) {
    if (!form.outflow || form.outflow <= 0) {
      validationErrors.outflow = true
      isValid = false
    }
    if (!form.inflow || form.inflow <= 0) {
      validationErrors.inflow = true
      isValid = false
    }
  }

  // Edge case: When no transaction type has been determined yet
  // Only require outflow amount for default outflow type
  if (!form.budget_category_id && !isTransfer.value && !isInflow.value && form.type === 'outflow') {
    if (!form.outflow || form.outflow <= 0) {
      validationErrors.outflow = true
      isValid = false
    }
    // Don't require inflow amount - it's optional
  }

  return isValid
}

// Track unsaved changes for beforeunload warning
const hasUnsavedChanges = computed(() => {
  // Check if any form field has been filled out
  return (
    form.from_account_id !== '' ||
    form.to_account_id !== '' ||
    form.budget_category_id !== undefined ||
    form.payee !== '' ||
    (form.outflow !== undefined && form.outflow > 0) ||
    (form.inflow !== undefined && form.inflow > 0) ||
    form.type !== 'outflow' // Default type is outflow
  )
})

// Beforeunload warning for unsaved changes
const handleBeforeUnload = (event: BeforeUnloadEvent) => {
  if (hasUnsavedChanges.value) {
    event.preventDefault()
    event.returnValue = 'You have unsaved changes. Are you sure you want to leave this page? Unsaved data may be lost.'
    return event.returnValue
  }
}

onMounted(() => {
  window.addEventListener('beforeunload', handleBeforeUnload)
})

onUnmounted(() => {
  window.removeEventListener('beforeunload', handleBeforeUnload)
})

// Reactive validation - clear errors when fields are filled
watch(() => form.from_account_id, (newValue) => {
  if (newValue) {
    validationErrors.fromAccount = false
    
    // Handle payee field based on account type and transaction type
    const selectedAccount = accounts.value.find(a => a.id === newValue)
    if (selectedAccount) {
      const isInvestmentAccount = ['stocks', 'crypto', 'commodities', 'real_estate', 'forex'].includes(selectedAccount.account_type_id)
      
      if (form.type === 'outflow' && isInvestmentAccount) {
        // Set "Off-budget" for outflow transactions from investment accounts
        form.payee = 'Off-budget'
      } else {
        // Clear payee for on-budget accounts or non-outflow transactions
        form.payee = ''
      }
    }
  }
})

watch(() => form.to_account_id, (newValue) => {
  if (newValue && form.from_account_id !== newValue) {
    validationErrors.toAccount = false
    validationErrors.sameAccount = false
  }
  // Check for same account error
  if (newValue && form.from_account_id === newValue) {
    validationErrors.sameAccount = true
    validationErrors.toAccount = true
  }
})

watch(() => form.budget_category_id, (newValue) => {
  if (newValue) {
    validationErrors.category = false
  }
})

// Clear category error and amount errors based on transaction type selection
watch(() => form.type, (newType) => {
  // Clear category error when any transaction type is selected
  if (newType === 'inflow' || newType === 'transfer' || newType === 'outflow') {
    validationErrors.category = false
  }
  
  // Handle payee field based on transaction type and account type
  if (form.from_account_id) {
    const selectedAccount = accounts.value.find(a => a.id === form.from_account_id)
    if (selectedAccount) {
      const isInvestmentAccount = ['stocks', 'crypto', 'commodities', 'real_estate', 'forex'].includes(selectedAccount.account_type_id)
      
      if (newType === 'outflow' && isInvestmentAccount) {
        // Set "Off-budget" for outflow transactions from investment accounts
        form.payee = 'Off-budget'
      } else {
        // Clear payee for non-outflow transactions or on-budget accounts
        form.payee = ''
      }
    }
  }
  
  if (newType === 'inflow') {
    // Only inflow amount is required
    validationErrors.outflow = false
    if (form.inflow && form.inflow > 0) {
      validationErrors.inflow = false
    }
  } else if (newType === 'outflow') {
    // Only outflow amount is required  
    validationErrors.inflow = false
    if (form.outflow && form.outflow > 0) {
      validationErrors.outflow = false
    }
  } else if (newType === 'transfer') {
    // Both amounts required for transfers - clear errors only if values exist
    if (form.outflow && form.outflow > 0) {
      validationErrors.outflow = false
    }
    if (form.inflow && form.inflow > 0) {
      validationErrors.inflow = false
    }
  }
})

watch(() => form.outflow, (newValue) => {
  if (newValue && newValue > 0) {
    validationErrors.outflow = false
  }
})

watch(() => form.inflow, (newValue) => {
  if (newValue && newValue > 0) {
    validationErrors.inflow = false
  }
})

// Clear multiple tags error when user fixes the issue
watch(() => form.payee, (newValue) => {
  if (isOutflow.value && newValue && !newValue.includes(',')) {
    validationErrors.multipleTags = false
  }
})

// Pre-fill account fields based on active account filter
watch([() => filters.value.accountId, () => form.type], ([accountId, transactionType]) => {
  if (!accountId) {
    // Filter cleared - remove pre-fill
    if (fromAccountPreFilled.value) {
      form.from_account_id = ''
      fromAccountPreFilled.value = false
    }
    if (toAccountPreFilled.value) {
      form.to_account_id = ''
      toAccountPreFilled.value = false
    }
    return
  }

  // Pre-fill based on transaction type
  // Note: from_account_id is the primary account field for all transaction types (inflow, outflow, transfer)
  // to_account_id is only used for transfer transactions
  if (transactionType === 'inflow' || transactionType === 'outflow' || transactionType === 'transfer') {
    // Pre-fill from_account for all types
    if (!form.from_account_id || fromAccountPreFilled.value) {
      form.from_account_id = accountId
      fromAccountPreFilled.value = true
    }
    // Clear to_account pre-fill (it's only used for transfers, which user fills manually)
    if (toAccountPreFilled.value) {
      form.to_account_id = ''
      toAccountPreFilled.value = false
    }
  }
}, { immediate: true })

const saving = ref(false)
const fromAccountRef = ref<InstanceType<typeof SearchableDropdown>>()

// Helper function to get unit price in user's primary currency
const getUnitPriceInPrimary = async (acc: any, userPrimary: string): Promise<number> => {
  if (!acc) return 0
  const type = acc.account_type_id

  // Stocks/ETFs: price returned in its market currency
  if (type === 'stocks') {
    const q = await StockService.getCurrentPrice(acc.asset_symbol || '')
    if (!q) return 0
    const unitPriceInNative = q.price
    const nativeCur = q.currency || 'USD'
    return await currencyService.convertCurrency(unitPriceInNative, nativeCur, userPrimary)
  }

  // Crypto: price in USD
  if (type === 'crypto') {
    const p = await CryptoService.getCryptoPrice(acc.asset_symbol || '')
    if (!p) return 0
    const unitPriceUSD = p.current_price
    return await currencyService.convertCurrency(unitPriceUSD, 'USD', userPrimary)
  }

  // Commodities: price per oz in USD; account uses metal symbol (XAU / XAG) as currency_code
  if (type === 'commodities') {
    const usdPerOz = await CommodityService.getMetalPrice(acc.currency_code || 'XAU')
    if (usdPerOz == null) return 0
    return await currencyService.convertCurrency(usdPerOz, 'USD', userPrimary)
  }

  // Forex: 1 unit of foreign currency to user's primary currency
  if (type === 'forex') {
    // acc.currency_code is the foreign currency
    return await currencyService.convertCurrency(1, acc.currency_code, userPrimary)
  }

  return 0
}

// Category dropdown state
const selector = reactive({ open: false, search: '' })
const categoryHighlightedIndex = ref(0)

// Fetch categories on component mount
fetchCategories()

// All category options for keyboard navigation (types + categories)
const allCategoryOptions = computed<CategoryOption[]>(() => {
  const options: CategoryOption[] = []
  const q = selector.search.trim().toLowerCase()
  
  // Include type options if they match the search or search is empty
  if (!q || 'inflow'.includes(q)) {
    options.push({ type: 'type', value: 'inflow', label: 'Inflow' })
  }
  if (!q || 'transfer'.includes(q)) {
    options.push({ type: 'type', value: 'transfer', label: 'Transfer' })
  }
  
  // Add categories if from account is on-budget
  if (fromIsOnBudget.value) {
    // Limit to sub-categories only (parent_id present), active, not archived, and exclude auto-assigned categories
    const base = categories.value.filter(c => {
      const name = c.name.toLowerCase()
      return c.parent_id && c.is_active && !c.archived_at &&
        name !== 'investments' && name !== 'savings' && name !== 'debts'
    })
    const categoriesToShow = !q ? base : base.filter(c => c.name.toLowerCase().includes(q))
    categoriesToShow
      .slice()
      .sort((a, b) => a.name.localeCompare(b.name))
      .forEach(category => {
      options.push({ type: 'category', value: category.id, label: category.name, category })
      })
  } else {
    if (!q || 'outflow'.includes(q)) {
      options.push({ type: 'type', value: 'outflow', label: 'Outflow' })
    }
  }
  
  return options
})

// Handle keyboard navigation in category field
const handleCategoryKeydown = (event: KeyboardEvent) => {
  if (!selector.open) {
    if (event.key === 'ArrowDown' || event.key === 'Enter') {
      selector.open = true
      categoryHighlightedIndex.value = 0
      event.preventDefault()
      return
    }
    return
  }

  switch (event.key) {
    case 'ArrowDown':
      event.preventDefault()
      categoryHighlightedIndex.value = (categoryHighlightedIndex.value + 1) % allCategoryOptions.value.length
      break
      
    case 'ArrowUp':
      event.preventDefault()
      categoryHighlightedIndex.value = categoryHighlightedIndex.value === 0 
        ? allCategoryOptions.value.length - 1 
        : categoryHighlightedIndex.value - 1
      break
      
    case 'Enter':
      event.preventDefault()
      const selectedOption = allCategoryOptions.value[categoryHighlightedIndex.value]
      if (selectedOption) {
        if (selectedOption.type === 'type') {
          if (selectedOption.value === 'inflow') selectInflow()
          else if (selectedOption.value === 'transfer') selectTransfer()
          else if (selectedOption.value === 'outflow') selectOutflow()
        } else if (selectedOption.category) {
          selectCategory(selectedOption.category)
        }
      }
      break
      
    case 'Escape':
      event.preventDefault()
      selector.open = false
      break
  }
}

// Reset highlighted index when options change
watch(allCategoryOptions, () => {
  categoryHighlightedIndex.value = 0
})

const selectorLabel = computed(() => {
  if (form.type === 'inflow') return 'Inflow'
  if (form.type === 'transfer') return 'Transfer'
  if (form.budget_category_id) {
    const c = categories.value.find(x => x.id === form.budget_category_id)
    return c?.name || 'Outflow'
  }
  return ''
})

const selectInflow = () => {
  form.type = 'inflow'
  form.budget_category_id = undefined
  selector.search = 'Inflow'
  selector.open = false
}

const selectTransfer = () => {
  form.type = 'transfer'
  form.budget_category_id = undefined
  selector.search = 'Transfer'
  selector.open = false
}

const selectCategory = (c: { id: string; name: string }) => {
  form.type = 'outflow'
  form.budget_category_id = c.id
  selector.search = c.name
  selector.open = false
}

const selectOutflow = () => {
  form.type = 'outflow'
  form.budget_category_id = undefined
  selector.search = 'Outflow'
  selector.open = false
}

const save = async () => {
  // Validate form before saving
  if (!validateForm()) {
    return // Don't save if validation fails
  }

  saving.value = true
  try {

    if (isTransfer.value) {
      if (!form.to_account_id) return
      if (isFiatToFiat.value) {
        // Save actual amounts entered by user (may be different for fees, etc.)
        const outflowAmount = Number(form.outflow || 0)
        const inflowAmount = Number(form.inflow || 0)
        
        await add({
          transaction_type: 'transfer',
          from_account_id: form.from_account_id,
          to_account_id: form.to_account_id,
          amount: outflowAmount, // Amount leaving the from_account
          currency_code: currencyCode.value,
          fiat_amount: inflowAmount, // Amount entering the to_account (may differ due to fees)
          date: form.date,
          payee: 'Transfer',
          is_starred: form.is_starred
        })
      } else if (isInvestmentPair.value) {
        // Investment transfer: save as transfer type with proper native unit handling
        const fromIsCash = isCashLike(fromAccount.value)
        const fiat = Number((fromIsCash ? form.outflow : form.inflow) || 0)
        const qty = Number((fromIsCash ? form.inflow : form.outflow) || 0)
        
        // Get the investment account to fetch its current price
        const investmentAccount = fromIsCash ? toAccount.value : fromAccount.value
        const unitPrice = await getUnitPriceInPrimary(investmentAccount, userPrimaryCurrency.value || 'EUR')
        
        if (fromIsCash) {
          // Transfer from cash to investment: fiat outflow, native inflow
          await add({
            transaction_type: 'transfer',
            from_account_id: form.from_account_id,
            to_account_id: form.to_account_id,
            amount: fiat, // Fiat amount leaving cash account
            currency_code: currencyCode.value,
            fiat_amount: qty * unitPrice, // Fiat equivalent of native units received
            asset_quantity: qty,
            asset_price: unitPrice,
            asset_symbol: investmentAccount?.asset_symbol,
            date: form.date,
            payee: `To: ${toAccount.value?.name}`,
            is_starred: form.is_starred
          })
        } else {
          // Transfer from investment to cash: native outflow, fiat inflow
          await add({
            transaction_type: 'transfer',
            from_account_id: form.from_account_id,
            to_account_id: form.to_account_id,
            amount: qty * unitPrice, // Fiat equivalent of native units leaving
            currency_code: currencyCode.value,
            fiat_amount: fiat, // Fiat amount entering cash account
            asset_quantity: qty,
            asset_price: unitPrice,
            asset_symbol: investmentAccount?.asset_symbol,
            date: form.date,
            payee: `To: ${toAccount.value?.name}`,
            is_starred: form.is_starred
          })
        }
      } else {
        // Different currency fiat-to-fiat or other combos → require manual amounts; treat as transfer without mirroring
        const amount = Number(form.outflow || 0)
        await add({
          transaction_type: 'transfer',
          from_account_id: form.from_account_id,
          to_account_id: form.to_account_id,
          amount,
          currency_code: currencyCode.value,
          fiat_amount: amount,
          date: form.date,
          payee: 'Transfer',
          is_starred: form.is_starred
        })
      }
    } else if (false) {
      // Outflow is fiat (primary currency), inflow is native units
      const fiat = Number(form.outflow || 0)
      const qty = Number(form.inflow || 0)
      await add({
        transaction_type: 'investment',
        from_account_id: form.from_account_id,
        to_account_id: form.to_account_id || undefined,
        amount: fiat,
        currency_code: currencyCode.value,
        fiat_amount: fiat,
        asset_quantity: qty || undefined,
        date: form.date,
        payee: 'Investment',
        is_starred: form.is_starred
      })
    } else {
      // Cashflow inflow/outflow with dual amounts support
      const inflow = Number(form.inflow || 0)
      const outflow = Number(form.outflow || 0)
      const type = form.type

      const isInv = isInvestmentAcc(fromAccount.value)
      if (isInv) {
        // For investment accounts, both amounts are native units
        const unitPrice = await getUnitPriceInPrimary(fromAccount.value, userPrimaryCurrency.value || 'EUR')
        
        // Store both amounts as native units to avoid precision errors
        const primaryNative = type === 'inflow' ? inflow : outflow
        const secondaryNative = type === 'inflow' ? outflow : inflow
        
        // Calculate fiat amounts for display purposes only
        const outflowFiat = outflow > 0 ? Number((outflow * unitPrice).toFixed(2)) : 0
        const inflowFiat = inflow > 0 ? Number((inflow * unitPrice).toFixed(2)) : 0
        
        await add({
          transaction_type: type,
          from_account_id: form.from_account_id,
          amount: outflowFiat,        // Outflow amount in fiat (for display)
          currency_code: userPrimaryCurrency.value || 'EUR',
          fiat_amount: inflowFiat,    // Inflow amount in fiat (for display)
          asset_quantity: primaryNative, // Primary native units
          asset_price: unitPrice,
          asset_symbol: fromAccount.value?.asset_symbol,
          // Store secondary native amount in memo field to avoid precision errors
          memo: secondaryNative > 0 ? `secondary_native:${secondaryNative}` : undefined,
          date: form.date,
          payee: form.payee || undefined,
          budget_category_id: form.budget_category_id,
          is_starred: form.is_starred
        })
      } else {
        // Regular cash accounts: store amounts exactly as entered
        await add({
          transaction_type: type,
          from_account_id: form.from_account_id,
          amount: outflow || 0,        // Outflow amount (may be 0)
          currency_code: currencyCode.value,
          fiat_amount: inflow || 0,    // Inflow amount (may be 0)
          date: form.date,
          payee: form.payee || undefined,
          budget_category_id: form.budget_category_id,
          is_starred: form.is_starred
        })
      }
    }
    
    // Reset form after successful save
    resetForm()
    emit('added')
  } finally {
    saving.value = false
  }
}

// Date picker state and handlers
const showDatePicker = ref(false)
const dateTextInput = ref<HTMLInputElement | null>(null)

const handleDateInput = (event: Event) => {
  const target = event.target as HTMLInputElement
  let value = target.value
  
  // Remove non-digit and non-dot characters
  value = value.replace(/[^\d.]/g, '')
  
  // Auto-format as user types: DD.MM.YYYY
  if (value.length > 2 && value[2] !== '.') {
    value = value.slice(0, 2) + '.' + value.slice(2)
  }
  if (value.length > 5 && value[5] !== '.') {
    value = value.slice(0, 5) + '.' + value.slice(5)
  }
  
  // Limit to DD.MM.YYYY format (10 characters)
  if (value.length > 10) {
    value = value.slice(0, 10)
  }
  
  // Update input value
  target.value = value
  
  // Parse and update model if valid
  const parsed = parseDDMMYYYY(value)
  if (parsed) {
    form.date = parsed
  }
}

const handleDateBlur = (event: Event) => {
  const target = event.target as HTMLInputElement
  const parsed = parseDDMMYYYY(target.value)
  
  // If invalid, revert to current date or format current date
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
  // Update the text input display
  if (dateTextInput.value) {
    dateTextInput.value.value = formatDateDDMMYYYY(date)
  }
}

const handleNativeDateInput = (event: Event) => {
  const target = event.target as HTMLInputElement
  form.date = target.value // Native input already uses YYYY-MM-DD format
}

// Handle Enter key in amount fields to save transaction
const handleAmountEnter = () => {
  save()
}

// Reset form to initial state and focus first field
const resetForm = () => {
  form.is_starred = false
  form.date = getLocalDateString()
  form.from_account_id = ''
  form.to_account_id = ''
  form.payee = ''
  form.categoryText = ''
  form.inflow = undefined
  form.outflow = undefined
  form.type = 'outflow'
  form.budget_category_id = undefined
  selector.search = ''
  selector.open = false
  hasManualOverride.value = false
  hasManualOverrideInvestment.value = false
  investmentUnitPrice.value = null
  investmentUnitPriceAt.value = null
  investmentUnitPriceError.value = null
  transferSuggestion.value = ''

  // Reset pre-filled flags but keep the pre-fill behavior active
  // The watcher will re-apply pre-fills if filter is still active
  fromAccountPreFilled.value = false
  toAccountPreFilled.value = false

  // Auto-focus the from account field for next transaction
  nextTick(() => {
    fromAccountRef.value?.focus()
  })
}

// Close category dropdown on clicks outside its container so only one dropdown is open at a time
const handleCategoryClickOutside = (event: MouseEvent) => {
  if (!selector.open) return
  const target = event.target as HTMLElement | null
  if (!target || !categoryRef.value) return
  if (categoryRef.value.contains(target)) return
  selector.open = false
}

onMounted(() => {
  document.addEventListener('click', handleCategoryClickOutside)
})

onUnmounted(() => {
  document.removeEventListener('click', handleCategoryClickOutside)
})

// Track if user has manually overridden the auto-fill
const hasManualOverride = ref(false)
const isInflowSuggested = ref(false)
// Separate override tracking for investment autofill
const hasManualOverrideInvestment = ref(false)

// Reset override flag when transfer type or accounts change
watch([isTransfer, isFiatToFiat], () => {
  hasManualOverride.value = false
  isInflowSuggested.value = false
})

// Auto-fill inflow when outflow changes for same-currency transfers
watch(() => form.outflow, (newOutflow, oldOutflow) => {
  if (isTransfer.value && isFiatToFiat.value && newOutflow !== undefined && !hasManualOverride.value) {
    // Only auto-fill if inflow is empty/zero or equals the old outflow
    const shouldAutoFill = !form.inflow || form.inflow === 0 || form.inflow === oldOutflow
    
    if (shouldAutoFill) {
      form.inflow = newOutflow
      isInflowSuggested.value = true
    }
  }
})

// Detect manual override when inflow is edited
watch(() => form.inflow, (newInflow, oldInflow) => {
  if (isTransfer.value && isFiatToFiat.value && newInflow !== undefined) {
    // If inflow doesn't match outflow and both have values, user made manual override
    if (form.outflow && newInflow !== form.outflow && oldInflow !== newInflow) {
      hasManualOverride.value = true
      isInflowSuggested.value = false
    }
  }
})

// ----- Investment transfer price-based autofill -----
const investmentUnitPrice = ref<number | null>(null) // price of 1 native unit in user's primary currency
const investmentUnitPriceAt = ref<number | null>(null)
const investmentUnitPriceError = ref<string | null>(null)
const investmentPriceFresh = computed(() => {
  return !!investmentUnitPriceAt.value && (Date.now() - (investmentUnitPriceAt.value as number) < TIME.HOUR)
})

const getInvestmentSideAccount = () => {
  if (!isInvestmentPair.value) return null
  // Prefer the investment account between from/to
  if (isInvestmentAcc(fromAccount.value)) return fromAccount.value
  if (isInvestmentAcc(toAccount.value)) return toAccount.value
  return null
}

const fetchInvestmentUnitPriceInPrimary = async () => {
  // Reset state
  investmentUnitPriceError.value = null
  investmentUnitPrice.value = null
  investmentUnitPriceAt.value = null
  transferSuggestion.value = ''

  const invAcc = getInvestmentSideAccount()
  if (!invAcc) return
  try {
    const userPrimary = userPrimaryCurrency.value || 'USD'
    let unitPriceInPrimary = 0
    const type = invAcc.account_type_id

    if (type === 'stocks') {
      const q = await StockService.getCurrentPrice(invAcc.asset_symbol || '')
      if (!q) throw new Error('No stock quote')
      unitPriceInPrimary = await currencyService.convertCurrency(q.price, q.currency || 'USD', userPrimary)
    } else if (type === 'crypto') {
      const p = await CryptoService.getCryptoPrice(invAcc.asset_symbol || '')
      if (!p) throw new Error('No crypto price')
      // Crypto price is in USD
      unitPriceInPrimary = await currencyService.convertCurrency(p.current_price, 'USD', userPrimary)
    } else if (type === 'commodities') {
      const usdPerOz = await CommodityService.getMetalPrice(invAcc.currency_code || 'XAU')
      if (usdPerOz == null) throw new Error('No metal price')
      unitPriceInPrimary = await currencyService.convertCurrency(usdPerOz, 'USD', userPrimary)
    } else if (type === 'forex') {
      // 1 unit of foreign currency to user's primary currency
      unitPriceInPrimary = await currencyService.convertCurrency(1, invAcc.currency_code, userPrimary)
    }

    if (unitPriceInPrimary && unitPriceInPrimary > 0) {
      investmentUnitPrice.value = unitPriceInPrimary
      investmentUnitPriceAt.value = Date.now()
    }
  } catch (e: unknown) {
    investmentUnitPriceError.value = e instanceof Error ? e.message : 'Failed to fetch price'
  }
}

// Reset investment override when transfer/investment pair context changes
watch([isTransfer, isInvestmentPair, () => form.from_account_id, () => form.to_account_id], async ([transfer, invPair]) => {
  hasManualOverrideInvestment.value = false
  if (transfer && invPair) {
    await fetchInvestmentUnitPriceInPrimary()
  } else {
    investmentUnitPrice.value = null
    investmentUnitPriceAt.value = null
    investmentUnitPriceError.value = null
    transferSuggestion.value = ''
    isInflowSuggested.value = false
  }
})

// Suggestion text for UI (non-blocking)
const transferSuggestion = ref('')

const updateInvestmentSuggestion = () => {
  // No hint needed per request; keep function to potentially extend or log in future
  transferSuggestion.value = ''
}

// Apply grey style for all suggested amounts (both fiat-to-fiat and investment transfers)
const inflowSuggestionClass = computed(() => isInflowSuggested.value ? 'suggested-amount' : '')

// Autofill logic when amounts change for investment transfers
// Flag to ignore our own programmatic updates when detecting manual overrides
const programmaticInflowUpdate = ref(false)

watch(() => form.outflow, (newOutflow) => {
  if (!(isTransfer.value && isInvestmentPair.value)) return
  if (!investmentPriceFresh.value || !investmentUnitPrice.value) return
  const price = investmentUnitPrice.value
  const fromIsCash = isCashLike(fromAccount.value)

  if (newOutflow === undefined) return

  // Only autofill when user hasn't manually overridden
  if (!hasManualOverrideInvestment.value) {
    programmaticInflowUpdate.value = true
    if (fromIsCash) {
      // cash -> investment: inflow (native units) mirrors outflow/price
      const decimals = decimalsFor(toAccount.value)
      const qty = (Number(newOutflow) || 0) / price
      form.inflow = Number(qty.toFixed(decimals))
    } else {
      // investment -> cash: inflow (fiat) mirrors outflow*price
      const fiat = (Number(newOutflow) || 0) * price
      form.inflow = Number(fiat.toFixed(2))
    }
    isInflowSuggested.value = true
    // Defer turning off the programmatic flag to ensure watchers see it
    nextTick(() => { programmaticInflowUpdate.value = false })
  }
  updateInvestmentSuggestion()
})

// Detect manual override when inflow is edited in investment transfers
watch(() => form.inflow, (newInflow, oldInflow) => {
  if (isTransfer.value && isInvestmentPair.value && newInflow !== undefined) {
    if (!programmaticInflowUpdate.value && oldInflow !== newInflow) {
      hasManualOverrideInvestment.value = true
      isInflowSuggested.value = false
    }
  }
  updateInvestmentSuggestion()
})
</script>


