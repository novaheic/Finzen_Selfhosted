<template>
  <div class="space-y-6 py-4 relative">
    <!-- Docs link: question mark in top right -->
    <a
      href="https://docs.finzen.org/accounts/adding-accounts"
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
        Add Your Accounts
      </h2>
      <p class="text-sm text-black/70 dark:text-white/70">
        Start Tracking Budget, Off-Budget, Investment Accounts
      </p>
    </div>

    <!-- Add Account Button -->
    <div class="max-w-md mx-auto">
      <button
        @click="showAccountModal = true"
        class="w-full px-4 py-3 bg-black dark:bg-white
               text-white dark:text-black font-montserrat font-semibold rounded-lg
               hover:opacity-90 transition-opacity flex items-center
               justify-center gap-2">
        <span class="text-xl">+</span>
        Add Account
      </button>
    </div>

    <!-- Error Message -->
    <div
      v-if="deleteError"
      class="max-w-md mx-auto p-3 bg-red-50 dark:bg-red-900/20 rounded-lg">
      <p class="text-sm text-red-600 dark:text-red-400 font-montserrat">
        {{ deleteError }}
      </p>
    </div>

    <!-- Created Accounts List -->
    <div
      v-if="accounts.length > 0"
      class="max-w-md mx-auto space-y-2">
      <h3 class="font-montserrat font-medium text-sm text-black/70 dark:text-white/70">
        Your Accounts ({{ accounts.length }})
      </h3>
      <div class="space-y-2">
        <div
          v-for="account in accounts"
          :key="account.id"
          class="flex items-center gap-3 p-3
                 bg-[#E8E8E8] dark:bg-[#171717] rounded-lg group
                 hover:bg-gray-200 dark:hover:bg-gray-800 transition-colors">
          <!-- Account Details -->
          <div class="flex-1 min-w-0">
            <p class="text-[0.83rem] font-montserrat font-semibold text-black dark:text-white">
              {{ account.name }}
            </p>
            <p class="text-xs text-black/60 dark:text-white/60 font-montserrat">
              {{ getCategoryLabel(account.account_type?.category) }}
            </p>
          </div>

          <!-- Balance and Actions -->
          <div class="flex items-center gap-4">
            <div class="text-right">
              <!-- For investment accounts: show native units + primary currency -->
              <template v-if="isInvestmentAccount(account.account_type?.category)">
                <p v-if="getNativeUnitsDisplay(account)" class="text-[10px] font-montserrat text-black/60 dark:text-white/60 font-normal leading-none mb-0.5">
                  {{ getNativeUnitsDisplay(account) }}
                </p>
                <p class="text-[0.83rem] font-montserrat font-semibold text-black dark:text-white whitespace-nowrap leading-none">
                  {{ accountsComposable.formatCurrency(account.current_balance_fiat || 0) }}
                </p>
              </template>
              <!-- For on-budget/off-budget: show primary currency only -->
              <template v-else>
                <p class="text-[0.83rem] font-montserrat font-semibold text-black dark:text-white whitespace-nowrap">
                  {{ accountsComposable.formatCurrency(account.current_balance || 0) }}
                </p>
              </template>
            </div>
            <div class="flex items-center gap-1">
              <button
                @click="editAccount(account)"
                class="p-1.5 hover:bg-blue-50 dark:hover:bg-blue-900/20 rounded
                       transition-colors text-black/60 dark:text-white/60
                       hover:text-blue-600 dark:hover:text-blue-400">
                <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg">
                  <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
                </svg>
              </button>
              <button
                @click="deleteAccount(account.id)"
                class="p-1.5 hover:bg-red-50 dark:hover:bg-red-900/20 rounded
                       transition-colors text-black/60 dark:text-white/60
                       hover:text-red-600 dark:hover:text-red-400">
                <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg">
                  <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>

    <!-- Empty State -->
    <div v-else class="max-w-md mx-auto text-center py-8">
      <p class="text-black/50 dark:text-white/50 text-sm font-montserrat">
        No accounts added yet. Add your first account to get started!
      </p>
    </div>

    <!-- Skip Option (only show if no accounts) -->
    <div v-if="accounts.length === 0" class="text-center">
      <button
        @click="showSkipModal = true"
        class="text-sm text-black/50 dark:text-white/50 font-montserrat
               hover:text-black/70 dark:hover:text-white/70
               transition-colors">
        Skip for now →
      </button>
    </div>

    <!-- Full AccountModal -->
    <AccountModal
      v-if="showAccountModal"
      :account-to-edit="accountToEdit"
      @close="closeAccountModal"
      @accountCreated="handleAccountCreated"
      @accountUpdated="handleAccountUpdated"
    />

    <!-- Skip Warning Modal -->
    <SkipWarningModal
      v-if="showSkipModal"
      type="accounts"
      @close="showSkipModal = false"
      @confirm="handleSkip"
    />
  </div>
</template>

<script setup lang="ts">
import { ref, onMounted, watch } from 'vue'
import { useAccounts } from '@/composables/useAccounts'
import { useOnboarding } from '@/composables/useOnboarding'
import { supabaseRequest } from '@/supabase/request'
import AccountModal from '@/components/AccountModal.vue'
import SkipWarningModal from '@/components/onboarding/SkipWarningModal.vue'
import type { Account } from '@/types'

const accountsComposable = useAccounts()
const { onboardingData, incrementAccountCount, decrementAccountCount, skipAccounts, nextStep } = useOnboarding()

// Use accounts directly from the store (already decrypted and reactive)
const accounts = accountsComposable.accounts
const showAccountModal = ref(false)
const showSkipModal = ref(false)
const deleteError = ref<string | null>(null)
const accountToEdit = ref<Account | null>(null)

// Check if account is an investment account
const isInvestmentAccount = (category: string | undefined): boolean => {
  if (!category) return false
  return ['stocks', 'crypto', 'commodities', 'forex', 'real_estate', 'other'].includes(category)
}

// Get category label for display
const getCategoryLabel = (category: string | undefined): string => {
  if (!category) return 'Account'
  
  const labels: Record<string, string> = {
    'on_budget': 'On Budget',
    'off_budget_main_currency': 'Off Budget',
    'stocks': 'Stocks',
    'crypto': 'Crypto',
    'commodities': 'Commodities',
    'forex': 'Forex',
    'real_estate': 'Real Estate',
    'other': 'Other'
  }
  
  return labels[category] || category
}

// Get native units display for investment accounts (similar to AccountSection.getBalancePrefix)
const getNativeUnitsDisplay = (account: Account): string | null => {
  const category = account.account_type?.category
  
  if (!category || !isInvestmentAccount(category)) {
    return null
  }
  
  // Stocks & ETFs: show amount (shares) and ticker
  if (category === 'stocks' && account.asset_symbol && account.current_balance) {
    const decimals = account.current_balance < 1 ? 4 : 2
    const formatted = account.current_balance.toFixed(decimals).replace(/\.?0+$/, '')
    return `${formatted} ${account.asset_symbol}`
  }
  
  // Crypto: show amount with currency code (e.g., "0.5453 ETH")
  if (category === 'crypto' && account.current_balance && account.currency_code) {
    const formatted = account.current_balance.toFixed(8).replace(/\.?0+$/, '')
    return `${formatted} ${account.currency_code}`
  }
  
  // Commodities: show amount with commodity name and unit (e.g., "123.45 Gold (g)")
  if (category === 'commodities' && account.current_balance && account.asset_symbol) {
    const commodityName = account.asset_symbol.charAt(0).toUpperCase() + account.asset_symbol.slice(1)
    const formatted = account.current_balance.toFixed(2)
    return `${formatted} ${commodityName} (g)`
  }
  
  // Forex: show foreign currency amount with symbol or ticker
  if (category === 'forex' && account.current_balance && account.currency_code) {
    const symbol = accountsComposable.getCurrencySymbol(account.currency_code)
    const formattedAmount = account.current_balance.toFixed(2)
    
    if (symbol && symbol !== account.currency_code) {
      return `${symbol}${formattedAmount}`
    } else {
      return `${formattedAmount} ${account.currency_code}`
    }
  }
  
  return null
}

// Edit account function
const editAccount = (account: Account) => {
  accountToEdit.value = account
  showAccountModal.value = true
}

const handleAccountCreated = async (_account: Account) => {
  // Balance is already updated by the time this event fires (modal waits 800ms)
  incrementAccountCount()
  accountToEdit.value = null
  showAccountModal.value = false
}

const handleAccountUpdated = async (_account: Account) => {
  // No need to manually reload - accounts are already in the store and reactive
  accountToEdit.value = null
  showAccountModal.value = false
}

const deleteAccount = async (accountId: string) => {
  deleteError.value = null
  
  try {
    const { useAuthStore } = await import('@/stores/auth')
    const auth = useAuthStore()
    
    if (!auth.user) {
      deleteError.value = 'You must be logged in to delete accounts'
      return
    }

    // During onboarding, delete associated transactions first
    // This allows users to clean up test data or initial balance adjustments
    await supabaseRequest(
      client =>
        client
          .from('transactions')
          .delete()
          .eq('user_id', auth.user!.id)
          .or(`from_account_id.eq.${accountId},to_account_id.eq.${accountId}`),
      { context: 'onboarding.deleteAccountTransactions', retries: 1 }
    )

    // Use the store's deleteAccount method to properly update state
    const result = await accountsComposable.deleteAccount(accountId)
    
    if (result?.error) {
      deleteError.value = result.error
      return
    }

    // Decrement the count
    decrementAccountCount()
  } catch (error) {
    console.error('Error deleting account:', error)
    deleteError.value = 'Failed to delete account. Please try again.'
    
    // Clear error after 5 seconds
    setTimeout(() => {
      deleteError.value = null
    }, 5000)
  }
}

const closeAccountModal = () => {
  accountToEdit.value = null
  showAccountModal.value = false
}

const handleSkip = () => {
  skipAccounts()
  showSkipModal.value = false
  nextStep()
}

// Watch for currency changes and update store's primary currency
watch(() => onboardingData.value.currency, async (newCurrency) => {
  if (newCurrency) {
    // Directly set the store's primary currency (not yet saved to database during onboarding)
    accountsComposable.userPrimaryCurrency.value = newCurrency
    
    // Refresh fiat values for existing investment accounts with new currency
    for (const account of accounts.value) {
      const category = account.account_type?.category
      if (category && ['stocks', 'crypto', 'commodities', 'forex', 'real_estate', 'other'].includes(category)) {
        // Refresh fiat value for investment accounts
        try {
          await accountsComposable.refreshAccountFiatValue(account)
          // The store's accounts are reactive, so changes will reflect automatically
        } catch (error) {
          console.error(`Error refreshing fiat value for account ${account.id}:`, error)
        }
      }
    }
  }
}, { immediate: false })

// Load accounts on mount using the store (handles encryption automatically)
onMounted(async () => {
  // Always fetch fresh accounts from database in case they were cleared
  // (e.g., user went back to currency step and changed currency)
  await accountsComposable.fetchAccounts()
  
  // Initialize other store data if needed (account types, currencies)
  if (!accountsComposable.initialized.value) {
    await accountsComposable.initialize()
  }
  
  // If onboarding has a currency selected, override the store's primary currency
  // (during onboarding, currency is not yet saved to database)
  if (onboardingData.value.currency) {
    accountsComposable.userPrimaryCurrency.value = onboardingData.value.currency
  }
  
  // Update count based on loaded accounts
  onboardingData.value.accountsCreated = accounts.value.length
})
</script>
