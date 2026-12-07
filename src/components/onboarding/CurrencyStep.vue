<template>
  <div class="space-y-6 py-4 relative">
    <!-- Docs link: question mark in top right -->
    <a
      href="https://docs.finzen.org/getting-started/setup/#your-primary-currency"
      target="_blank"
      rel="noopener noreferrer"
      class="absolute top-0 right-0 p-1.5 rounded-full text-black/50 dark:text-white/50
             hover:text-black/80 dark:hover:text-white/80 hover:bg-black/5 dark:hover:bg-white/5
             transition-colors"
      title="Help &amp; documentation">
      <svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
        <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M8.228 9c.549-1.165 2.03-2 3.772-2 2.21 0 4 1.343 4 3 0 1.4-1.278 2.575-3.006 2.907-.542.104-.994.54-.994 1.093m0 3h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
      </svg>
    </a>
    <div class="text-center">
      <h2 class="text-2xl font-montserrat font-bold mb-2 text-black dark:text-white">
        Select Your Currency
      </h2>
      <p class="text-sm text-black/70 dark:text-white/70">
        Choose which currency you primarily use in your day-to-day life.
      </p>
    </div>

    <div class="max-w-md mx-auto space-y-4">
      <!-- Quick Select Currency Buttons -->
      <div v-if="!selectedCurrencyDisplay && !loading" class="space-y-2">
        <label class="block text-xs font-montserrat font-medium text-black/60 dark:text-white/60 mb-2">
          Popular Currencies
        </label>
        <div class="flex flex-wrap gap-2">
          <button
            v-for="currency in commonCurrencies"
            :key="currency.code"
            type="button"
            @click="selectCurrencyFromButton(currency)"
            :class="[
              'px-4 py-2 rounded-lg border-2 transition-all font-montserrat font-semibold text-sm flex items-center gap-1.5',
              selectedCurrency === currency.code
                ? 'border-indigo-500 bg-indigo-50 dark:bg-indigo-900/30 text-indigo-900 dark:text-indigo-300 shadow-sm'
                : 'border-black/10 dark:border-white/10 bg-[#F9F9F9] dark:bg-[#111111] text-black dark:text-white hover:border-indigo-400 dark:hover:border-indigo-600 hover:bg-indigo-50/50 dark:hover:bg-indigo-900/20'
            ]"
          >
            <span class="text-base">{{ currency.symbol }}</span>
            <span>{{ currency.code }}</span>
          </button>
        </div>
      </div>

      <!-- Currency Search -->
      <div>
        <label class="block text-sm font-montserrat font-medium text-black/80 dark:text-white/80 mb-2">
          Currency *
        </label>
        
        <!-- Selected Currency Display (when currency is selected) -->
        <div v-if="selectedCurrencyDisplay" class="mb-3 p-3 bg-indigo-100 dark:bg-indigo-900/30 rounded-lg">
          <div class="flex justify-between items-start">
            <div class="flex-1">
              <div class="font-montserrat font-semibold text-indigo-900 dark:text-indigo-300">
                {{ selectedCurrencyDisplay.name }} ({{ selectedCurrencyDisplay.code }})
              </div>
            </div>
            <button
              type="button"
              @click="clearSelectedCurrency"
              class="text-indigo-600 dark:text-indigo-400 hover:text-indigo-800 dark:hover:text-indigo-200 text-sm font-montserrat font-medium ml-2 transition-colors"
            >
              Change
            </button>
          </div>
        </div>
        
        <!-- Search Input (shown when no currency selected) -->
        <div v-if="!selectedCurrencyDisplay" class="relative currency-search-container">
          <input 
            ref="currencyInputRef"
            v-model="currencySearchQuery" 
            @input="handleCurrencySearch"
            @focus="showCurrencyResults = true"
            type="text" 
            placeholder="Type to search 160+ currencies..."
            :disabled="loading"
            :class="[
              'input w-full h-10 text-sm placeholder:text-black/50 dark:placeholder:text-white/50 font-montserrat font-medium border-0 bg-[#F9F9F9] dark:bg-[#111111]',
              attemptedSubmit && !selectedCurrency ? '!border-red-500 !ring-red-500' : ''
            ]"
            autocomplete="off"
          />
        </div>
        
        <!-- Currency Search Results Dropdown -->
        <Teleport to="body">
          <div 
            v-if="showCurrencyResults && (filteredCurrencies.length > 0 || currencySearchQuery.length > 0)"
            :style="currencyDropdownStyle"
            class="currency-search-dropdown bg-[#F9F9F9] dark:bg-[#111111] border-0 rounded-lg shadow-lg overflow-y-auto"
          >
            <div v-if="filteredCurrencies.length > 0">
              <button
                v-for="currency in filteredCurrencies.slice(0, 50)"
                :key="currency.code"
                type="button"
                @click="selectCurrency(currency)"
                class="w-full px-3 py-2 text-left hover:bg-[#F0F0F0] dark:hover:bg-[#1A1A1A] border-b border-black/10 dark:border-white/10 last:border-b-0 transition-colors"
              >
                <div class="flex justify-between items-center border-0">
                  <div class="flex-1 border-0">
                    <div class="font-montserrat font-semibold text-black dark:text-white text-sm border-0">{{ currency.code }}</div>
                    <div class="text-xs font-montserrat font-normal text-black/70 dark:text-white/70 truncate border-0">{{ currency.name }}</div>
                  </div>
                </div>
              </button>
              
              <div v-if="filteredCurrencies.length > 50" class="p-2 text-xs font-montserrat font-normal text-black/60 dark:text-white/60 text-center border-t border-black/10 dark:border-white/10">
                Showing 50 of {{ filteredCurrencies.length }} currencies. Keep typing to narrow results.
              </div>
            </div>
            
            <div v-else-if="currencySearchQuery.length > 2" class="p-3 text-center text-black/60 dark:text-white/60 text-sm font-montserrat border-0">
              No currencies found for "{{ currencySearchQuery }}"
            </div>
            
            <div v-else-if="currencySearchQuery.length === 0" class="p-3 text-center text-black/60 dark:text-white/60 text-sm font-montserrat border-0">
              Type to search through 160+ supported fiat currencies
            </div>
          </div>
        </Teleport>

        <!-- Validation Error -->
        <p v-if="attemptedSubmit && !selectedCurrency" class="text-red-600 dark:text-red-400
                                                              text-xs font-montserrat font-medium
                                                              mt-1.5 border-0">
          Please select a currency to continue
        </p>
      </div>

      <!-- Example Format -->
      <div v-if="selectedCurrency" class="p-3 bg-[#F9F9F9] dark:bg-[#111111] rounded-lg">
        <p class="text-xs text-black/60 dark:text-white/60 font-montserrat mb-1">
          Example format:
        </p>
        <p class="text-sm font-montserrat font-medium text-black dark:text-white">
          {{ formatExampleAmount }}
        </p>
      </div>

      <!-- Loading State -->
      <div v-if="loading" class="text-center py-4">
        <p class="text-sm text-black/50 dark:text-white/50 font-montserrat">
          Loading currencies...
        </p>
      </div>

      <!-- Error State -->
      <div v-if="error" class="p-3 bg-red-50 dark:bg-red-900/20 rounded-lg">
        <p class="text-sm text-red-600 dark:text-red-400 font-montserrat">
          {{ error }}
        </p>
      </div>
    </div>

    <!-- Currency Change Warning Modal -->
    <SkipWarningModal
      v-if="showCurrencyChangeWarning"
      type="currency_change"
      @close="handleCurrencyChangeCancel"
      @confirm="handleCurrencyChangeConfirm"
    />
  </div>
</template>

<script setup lang="ts">
import { ref, computed, onMounted, onUnmounted, watch } from 'vue'
import { useOnboarding } from '@/composables/useOnboarding'
import { currencyService } from '@/services/currencyService'
import { supabaseRequest } from '@/supabase/request'
import SkipWarningModal from '@/components/onboarding/SkipWarningModal.vue'

const { onboardingData, setCurrency, decrementAccountCount } = useOnboarding()

const selectedCurrency = ref(onboardingData.value.currency || '')
const attemptedSubmit = ref(false)
const loading = ref(false)
const error = ref<string | null>(null)
const showCurrencyChangeWarning = ref(false)

// Currency search state
const fiatCurrencies = ref<Array<{code: string, name: string}>>([])
const currencySearchQuery = ref('')
const showCurrencyResults = ref(false)
const currencyInputRef = ref<HTMLInputElement | null>(null)
const currencyDropdownStyle = ref<Record<string, string>>({})
const selectedCurrencyDisplay = ref<{code: string, name: string} | null>(null)

// Helper to get currency symbol
const getCurrencySymbol = (currencyCode: string): string => {
  try {
    const formatter = new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: currencyCode,
      minimumFractionDigits: 0,
      maximumFractionDigits: 0,
      currencyDisplay: 'symbol'
    })
    const formatted = formatter.format(0)
    // Extract symbol (everything except digits, spaces, and common separators)
    const symbol = formatted.replace(/[\d\s.,]/g, '').trim()
    return symbol || currencyCode
  } catch {
    // Fallback symbols for common currencies
    const fallbackSymbols: Record<string, string> = {
      'USD': '$',
      'EUR': '€',
      'GBP': '£',
      'JPY': '¥',
      'CAD': 'C$'
    }
    return fallbackSymbols[currencyCode] || currencyCode
  }
}

// Common currencies for quick selection
const commonCurrencyCodes = ['USD', 'EUR', 'GBP', 'JPY']
const commonCurrencies = computed(() => {
  return commonCurrencyCodes
    .map(code => {
      const currency = fiatCurrencies.value.find(c => c.code === code)
      if (!currency) return null
      return {
        code: currency.code,
        name: currency.name,
        symbol: getCurrencySymbol(currency.code)
      }
    })
    .filter((c): c is {code: string, name: string, symbol: string} => c !== null)
})

// Filter currencies based on search query
const filteredCurrencies = computed(() => {
  const query = currencySearchQuery.value.toLowerCase().trim()
  if (!query) return []
  
  return fiatCurrencies.value.filter(currency => 
    currency.code.toLowerCase().includes(query) ||
    currency.name.toLowerCase().includes(query)
  )
})

// Calculate dropdown position
const calculateDropdownPosition = (inputElement: HTMLInputElement | null) => {
  if (!inputElement) {
    return { position: 'fixed', left: '0px', top: '0px', width: '0px', maxHeight: '240px', zIndex: '9999' }
  }
  
  const rect = inputElement.getBoundingClientRect()
  const viewportHeight = window.innerHeight
  const spaceBelow = viewportHeight - rect.bottom - 20
  
  const preferredMaxHeight = 240
  const maxHeight = Math.min(preferredMaxHeight, Math.max(120, spaceBelow))
  
  return {
    position: 'fixed',
    left: `${rect.left}px`,
    top: `${rect.bottom + 4}px`,
    width: `${rect.width}px`,
    maxHeight: `${maxHeight}px`,
    zIndex: '9999'
  }
}

// Currency search methods
const handleCurrencySearch = () => {
  showCurrencyResults.value = true
  currencyDropdownStyle.value = calculateDropdownPosition(currencyInputRef.value)
}

const selectCurrency = async (currency: {code: string, name: string}) => {
  selectedCurrency.value = currency.code
  selectedCurrencyDisplay.value = currency
  currencySearchQuery.value = `${currency.code} - ${currency.name}`
  showCurrencyResults.value = false
  await setCurrency(currency.code)
  attemptedSubmit.value = false
}

// Handle currency selection from quick-select buttons
const selectCurrencyFromButton = async (currency: {code: string, name: string}) => {
  await selectCurrency(currency)
}

// Check if accounts exist (always check database for accuracy)
const checkAccountsExist = async (): Promise<boolean> => {
  try {
    const { useAuthStore } = await import('@/stores/auth')
    const auth = useAuthStore()
    
    if (!auth.user) {
      return false
    }

    // Always check database to handle cases where:
    // - User hasn't visited account step yet (onboardingData.accountsCreated = 0)
    // - Page was refreshed (onboardingData might be stale)
    // - Accounts were created outside onboarding flow
    const accounts = await supabaseRequest<any[]>(
      client =>
        client
          .from('accounts')
          .select('id')
          .eq('user_id', auth.user!.id)
          .limit(1),
      { context: 'currencyStep.checkAccountsExist', retries: 1 }
    )

    return accounts ? accounts.length > 0 : false
  } catch (err) {
    console.error('Error checking accounts:', err)
    // If query fails, fallback to onboardingData as last resort
    return onboardingData.value.accountsCreated > 0
  }
}

// Clear all accounts and transactions
const clearAllAccountsAndTransactions = async (): Promise<void> => {
  try {
    const { useAuthStore } = await import('@/stores/auth')
    const auth = useAuthStore()
    
    if (!auth.user) {
      throw new Error('User not authenticated')
    }

    const userId = auth.user.id

    // Delete all transactions first (they reference accounts)
    await supabaseRequest(
      client =>
        client
          .from('transactions')
          .delete()
          .eq('user_id', userId),
      { context: 'currencyStep.clearAllTransactions', retries: 1 }
    )

    // Delete all accounts
    await supabaseRequest(
      client =>
        client
          .from('accounts')
          .delete()
          .eq('user_id', userId),
      { context: 'currencyStep.clearAllAccounts', retries: 1 }
    )

    // Reset account count in onboarding data
    while (onboardingData.value.accountsCreated > 0) {
      decrementAccountCount()
    }
  } catch (err) {
    console.error('Error clearing accounts and transactions:', err)
    throw err
  }
}

const clearSelectedCurrency = async () => {
  // Check if accounts exist before clearing currency
  const accountsExist = await checkAccountsExist()
  
  if (accountsExist) {
    // Show warning modal instead of clearing immediately
    showCurrencyChangeWarning.value = true
    return
  }
  
  // No accounts, safe to clear currency immediately
  selectedCurrency.value = ''
  selectedCurrencyDisplay.value = null
  currencySearchQuery.value = ''
  showCurrencyResults.value = false
}

// Handle currency change confirmation
const handleCurrencyChangeConfirm = async () => {
  try {
    // Clear all accounts and transactions
    await clearAllAccountsAndTransactions()
    
    // Clear the local currency selection (user will select new currency)
    selectedCurrency.value = ''
    selectedCurrencyDisplay.value = null
    currencySearchQuery.value = ''
    showCurrencyResults.value = false
    
    // Clear currency in database and onboarding data
    await setCurrency('')
    
    // Close modal
    showCurrencyChangeWarning.value = false
  } catch (err) {
    console.error('Error during currency change cleanup:', err)
    error.value = 'Failed to change currency. Please try again.'
    showCurrencyChangeWarning.value = false
    
    // Clear error after 5 seconds
    setTimeout(() => {
      error.value = null
    }, 5000)
  }
}

// Handle currency change cancellation
const handleCurrencyChangeCancel = () => {
  showCurrencyChangeWarning.value = false
  // Currency remains unchanged
}

// Watch for dropdown visibility to update position
watch(showCurrencyResults, (show) => {
  if (show) {
    currencyDropdownStyle.value = calculateDropdownPosition(currencyInputRef.value)
  }
})

// Handle click outside to close dropdown
const handleClickOutside = (event: MouseEvent) => {
  const target = event.target as HTMLElement
  if (!target.closest('.currency-search-container') && !target.closest('.currency-search-dropdown')) {
    showCurrencyResults.value = false
  }
}

// Recalculate dropdown position on window resize or scroll
const handlePositionUpdate = () => {
  if (showCurrencyResults.value) {
    currencyDropdownStyle.value = calculateDropdownPosition(currencyInputRef.value)
  }
}

// Example amount formatter - use Intl.NumberFormat for currency symbol
const formatExampleAmount = computed(() => {
  if (!selectedCurrency.value) return ''
  
  const amount = 1234.56
  try {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: selectedCurrency.value
    }).format(amount)
  } catch {
    return `${selectedCurrency.value} ${amount.toFixed(2)}`
  }
})

// Load user's currency from database
const loadUserCurrency = async (): Promise<string | undefined> => {
  try {
    const { useAuthStore } = await import('@/stores/auth')
    const auth = useAuthStore()
    
    if (!auth.user) {
      return undefined
    }

    // Check if onboarding is complete - if not, ignore database default
    const userData = await supabaseRequest<{ primary_currency?: string, setup_completed?: boolean } | null>(
      client =>
        client
          .from('users')
          .select('primary_currency, setup_completed')
          .eq('id', auth.user!.id)
          .single(),
      { context: 'currencyStep.loadUserCurrency', retries: 1 }
    )

    if (!userData) {
      return undefined
    }

    // If onboarding is not complete, only return currency if it was explicitly set
    // (not the database default USD)
    if (userData.setup_completed === false) {
      // During onboarding, only use currency if it was explicitly set in onboardingData
      // This prevents showing USD for new users who haven't selected a currency yet
      return onboardingData.value.currency || undefined
    }

    // If onboarding is complete, use the database currency
    if (userData.primary_currency) {
      // Update onboardingData with loaded currency
      onboardingData.value.currency = userData.primary_currency
      return userData.primary_currency
    }
    
    return undefined
  } catch (err) {
    console.error('Error loading user currency:', err)
    return undefined
  }
}

// Load fiat currencies
const loadFiatCurrencies = async () => {
  loading.value = true
  error.value = null
  
  try {
    const allCurrencies = await currencyService.getSupportedCurrencies()
    // getSupportedCurrencies() already returns only fiat currencies
    fiatCurrencies.value = allCurrencies
    
    // Load currency from database first (persists across refreshes)
    const dbCurrency = await loadUserCurrency()
    
    // Use database currency if available, otherwise check onboardingData
    const currencyToUse = dbCurrency || onboardingData.value.currency
    
    // Set to user's previous selection if available
    if (currencyToUse) {
      const found = fiatCurrencies.value.find(c => c.code === currencyToUse)
      if (found) {
        selectedCurrency.value = found.code
        selectedCurrencyDisplay.value = found
        currencySearchQuery.value = `${found.code} - ${found.name}`
        // Update onboardingData to keep it in sync
        onboardingData.value.currency = found.code
      }
    }
  } catch (err) {
    error.value = 'Failed to load currencies. Please try again.'
    console.error('Error loading currencies:', err)
  } finally {
    loading.value = false
  }
}

onMounted(async () => {
  await loadFiatCurrencies()
  
  // Add event listeners for dropdown positioning
  if (typeof window !== 'undefined') {
    window.addEventListener('resize', handlePositionUpdate)
    window.addEventListener('scroll', handlePositionUpdate, true)
    document.addEventListener('click', handleClickOutside)
  }
})

onUnmounted(() => {
  // Remove event listeners
  if (typeof window !== 'undefined') {
    window.removeEventListener('resize', handlePositionUpdate)
    window.removeEventListener('scroll', handlePositionUpdate, true)
    document.removeEventListener('click', handleClickOutside)
  }
})
</script>
