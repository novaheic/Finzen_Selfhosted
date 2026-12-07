<template>
  <div v-if="isVisible" class="fixed inset-0 flex items-center justify-center bg-[#E9E9E9]/80 dark:bg-[#121212]/80 backdrop-blur-sm z-[100] border-0" @click.self="cancel">
    <div class="bg-[#ECECEC] dark:bg-[#1B1B1B] rounded-[15px] p-8 w-full max-w-md mx-4 shadow-[2px_4px_25px_0px_rgba(0,0,0,0.12)] dark:shadow-[2px_4px_30px_0px_rgba(0,0,0,0.09)] border-0">
      <!-- Header -->
      <div class="mb-6 border-0">
        <h3 class="text-xl font-montserrat font-semibold text-center text-black dark:text-white border-0">Update Balance</h3>
        <p class="text-sm font-montserrat font-medium text-center text-black/70 dark:text-white/70 mt-2 border-0">{{ account?.name }}</p>
      </div>

      <!-- Body -->
      <div class="space-y-4 border-0">
        <!-- Current Balance Display -->
        <div class="bg-[#F9F9F9] dark:bg-[#111111] rounded-lg p-4 border-0">
          <label class="block text-xs font-montserrat font-medium text-black/60 dark:text-white/60 mb-2 border-0">Current Balance</label>
          <div class="text-lg font-montserrat font-semibold text-black dark:text-white border-0">
            {{ formatCurrentBalance() }}
          </div>
        </div>

        <!-- New Balance Input -->
        <div class="border-0">
          <label for="newBalance" class="block text-sm font-montserrat font-medium text-black/80 dark:text-white/80 mb-2 border-0">
            New Balance
          </label>
          <div class="relative border-0">
            <input
              id="newBalance"
              ref="balanceInput"
              type="number"
              :step="getStep()"
              v-model.number="newBalance"
              :placeholder="`0${getStep() < 1 ? '.00' : ''}`"
              class="input w-full h-10 pr-16 text-sm placeholder:text-black/50 dark:placeholder:text-white/50 font-montserrat font-medium border-0 bg-[#F9F9F9] dark:bg-[#111111] [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
              @keydown.enter="save"
              @keydown.escape="cancel"
            />
            <div class="absolute inset-y-0 right-0 flex items-center pr-3 pointer-events-none border-0">
              <span class="text-black/50 dark:text-white/50 text-sm font-montserrat font-medium border-0">{{ getUnits() }}</span>
            </div>
          </div>
          <p class="text-xs font-montserrat font-normal text-black/60 dark:text-white/60 mt-1.5 border-0">
            {{ getBalanceHint() }}
          </p>
        </div>

        <!-- Error Message -->
        <div v-if="error" class="text-red-600 dark:text-red-400 text-sm font-montserrat font-medium border-0 text-center p-3 bg-red-50 dark:bg-red-900/20 rounded-lg">
          {{ error }}
        </div>
      </div>

      <!-- Footer -->
      <div class="mt-6 flex gap-3 border-0">
        <button
          @click="cancel"
          class="flex-1 px-4 py-2.5 text-sm font-montserrat font-semibold text-black/70 dark:text-white/70 bg-[#F9F9F9] dark:bg-[#111111] rounded-lg hover:opacity-90 transition-opacity border-0"
          :disabled="saving"
        >
          Cancel
        </button>
        <button
          @click="save"
          class="flex-1 px-4 py-2.5 text-sm font-montserrat font-semibold bg-black text-white dark:bg-white dark:text-black rounded-lg hover:opacity-90 transition-opacity disabled:opacity-50 border-0"
          :disabled="saving || !isValidBalance"
        >
          {{ saving ? 'Saving...' : 'Save' }}
        </button>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, nextTick, watch } from 'vue'
import { useAccounts } from '@/composables/useAccounts'
import { useTransactions } from '@/composables/useTransactions'
import { useBudgetCategories } from '@/composables/useBudgetCategories'
import { fetchPriceHub } from '@/services/priceHub'
import { currencyService } from '@/services/currencyService'
import { getLocalDateString } from '@/utils/dates'
import type { Account } from '@/types'

interface Props {
  account: Account | null
  isVisible: boolean
}

const props = defineProps<Props>()
const emit = defineEmits<{
  (e: 'close'): void
  (e: 'updated'): void
}>()

const accountsComposable = useAccounts()
const { formatBalance, userPrimaryCurrency } = accountsComposable
const { add } = useTransactions()
const bc = useBudgetCategories()
const { balanceCategory, fetchCategories, ensureUncategorizedSub } = bc

const getUncategorizedId = async (): Promise<string | undefined> => {
  await ensureUncategorizedSub()
  const cats = bc.categories.value
  // // const master = cats.find(c => !c.parent_id && c.name.toLowerCase() === 'other')
  const sub = cats.find(c => c.parent_id && c.name.toLowerCase() === 'uncategorized')
  return sub?.id || balanceCategory.value?.id
}

const newBalance = ref<number | undefined>(undefined)
const saving = ref(false)
const error = ref('')
const balanceInput = ref<HTMLInputElement>()

// Watch for modal visibility to focus input and reset form
watch(() => props.isVisible, async (visible) => {
  if (visible && props.account) {
    newBalance.value = undefined
    error.value = ''
    // Ensure Balance/Uncategorized categories exist
    await fetchCategories()
    try { await ensureUncategorizedSub() } catch {}
    await nextTick()
    balanceInput.value?.focus()
  }
})

const isValidBalance = computed(() => {
  return newBalance.value !== undefined
})

const formatCurrentBalance = () => {
  if (!props.account) return ''
  
  const account = props.account
  const category = account.account_type_id
  
  // For stocks & ETFs: show amount (shares) and ticker (matching AccountSection format)
  if (category === 'stocks' && account.asset_symbol && account.current_balance) {
    // Format shares: 4 decimals if < 1 share, 2 decimals if >= 1 share
    const decimals = account.current_balance < 1 ? 4 : 2
    const formatted = account.current_balance.toFixed(decimals).replace(/\.?0+$/, '')
    return `${formatted} ${account.asset_symbol}`
  }
  
  // For commodities, show amount with commodity name (matching AccountSection format)
  if (category === 'commodities' && account.asset_symbol) {
    const commodityName = account.asset_symbol.charAt(0).toUpperCase() + account.asset_symbol.slice(1)
    const formatted = (account.current_balance || 0).toFixed(2)
    return `${formatted} ${commodityName} (g)`
  }
  
  // For other investment accounts, show native units
  if (['crypto', 'forex'].includes(category)) {
    return formatBalance(account.current_balance, account.currency_code)
  }
  
  // For regular accounts, show fiat amount
  return accountsComposable.formatCurrency(account.current_balance_fiat || account.current_balance)
}

const getStep = () => {
  if (!props.account) return 0.01
  
  const type = props.account.account_type_id
  if (type === 'stocks') return 0.0001
  if (type === 'crypto') return 0.00000001
  if (type === 'commodities') return 0.001
  return 0.01
}

const getUnits = () => {
  if (!props.account) return ''
  
  const account = props.account
  const type = account.account_type_id
  
  if (type === 'stocks') return account.asset_symbol || account.currency_code || ''
  if (type === 'crypto') return account.currency_code || ''
  if (type === 'commodities') {
    // Match the display format from AccountSection: "Gold (g)", "Silver (g)", etc.
    if (account.asset_symbol) {
      const commodityName = account.asset_symbol.charAt(0).toUpperCase() + account.asset_symbol.slice(1)
      return `${commodityName} (g)`
    }
    return account.currency_code || ''
  }
  if (type === 'forex') return account.currency_code || ''
  
  return account.currency_code || ''
}

const getBalanceHint = () => {
  if (!props.account) return ''
  
  const type = props.account.account_type_id
  
  if (type === 'stocks') return 'Enter the number of shares you currently own'
  if (type === 'crypto') return 'Enter the amount of cryptocurrency you currently own'
  if (type === 'commodities') return 'Enter the amount in grams'
  if (type === 'forex') return 'Enter the amount in foreign currency'
  
  return 'Enter your current account balance'
}

const calculateBalanceDifference = () => {
  if (!props.account || newBalance.value === undefined) return 0

  const currentBalance = props.account.current_balance || 0
  const diff = newBalance.value - currentBalance

  // Round to appropriate precision to avoid floating-point errors (e.g., 0.15 - 0.1 = 0.04999...)
  const type = props.account.account_type_id
  const precision = type === 'crypto' ? 8 : type === 'stocks' ? 4 : type === 'commodities' ? 3 : 2
  return Number(diff.toFixed(precision))
}

// Helper function to get unit price in user's primary currency using price hub
const getUnitPriceInPrimary = async (acc: Account, userPrimary: string): Promise<number> => {
  if (!acc) return 0
  const type = acc.account_type_id

  try {
    if (type === 'stocks' && acc.asset_symbol) {
      // Stocks: get price from Price Hub
      const hub = await fetchPriceHub({ stockSymbols: [acc.asset_symbol], mode: 'manual' })
      if (hub?.stocks?.[acc.asset_symbol]?.price) {
        const unitPriceInNative = hub.stocks[acc.asset_symbol].price
        const nativeCur = hub.stocks[acc.asset_symbol].currency || 'USD'
        return await currencyService.convertCurrency(unitPriceInNative, nativeCur, userPrimary)
      }
    } else if (type === 'crypto' && acc.asset_symbol) {
      // Crypto: get price from Price Hub
      const hub = await fetchPriceHub({ cryptoIds: [acc.asset_symbol], mode: 'manual' })
      if (hub?.crypto?.[acc.asset_symbol]?.price) {
        const unitPriceUSD = hub.crypto[acc.asset_symbol].price
        return await currencyService.convertCurrency(unitPriceUSD, 'USD', userPrimary)
      }
    } else if (type === 'commodities' && acc.currency_code) {
      // Commodities: get price from Price Hub
      const metalSymbol = acc.currency_code // XAU, XAG, XPD, XCU
      const hub = await fetchPriceHub({ metalSymbols: [metalSymbol], mode: 'manual' })
      if (hub?.metals?.[metalSymbol]?.pricePerOz) {
        const usdPerOz = hub.metals[metalSymbol].pricePerOz
        return await currencyService.convertCurrency(usdPerOz, 'USD', userPrimary)
      }
    } else if (type === 'forex' && acc.currency_code) {
      // Forex: convert from foreign currency to primary
      return await currencyService.convertCurrency(1, acc.currency_code, userPrimary)
    }
  } catch (error) {
    console.warn('Price hub failed for balance adjustment:', error)
  }

  return 0
}

const save = async () => {
  if (!props.account || !isValidBalance.value) return
  
  saving.value = true
  error.value = ''
  
  try {
    const difference = calculateBalanceDifference()
    
    if (Math.abs(difference) < 0.00000001) {
      // No change needed
      emit('close')
      return
    }
    
    // Create a balance adjustment transaction
    const transactionType = difference > 0 ? 'inflow' : 'outflow'
    const amount = Math.abs(difference)
    
    // For investment accounts, we need to create the transaction with proper asset_quantity
    const isInvestmentAccount = ['stocks', 'crypto', 'commodities', 'forex'].includes(props.account.account_type_id)
    
    if (isInvestmentAccount) {
      // For investment accounts, calculate fiat amount from native units (same as manual transactions)
      const unitPrice = await getUnitPriceInPrimary(props.account, userPrimaryCurrency.value || 'EUR')
      const fiatAmount = Number((amount * unitPrice).toFixed(2))
      
      // For investment accounts, store fiat amount in the appropriate field based on transaction type
      await add({
        transaction_type: transactionType,
        from_account_id: props.account.id,
        amount: transactionType === 'outflow' ? fiatAmount : 0,        // Outflow amount (only for outflows)
        currency_code: userPrimaryCurrency.value || 'EUR',
        fiat_amount: transactionType === 'inflow' ? fiatAmount : 0,   // Inflow amount (only for inflows)
        asset_quantity: amount, // Native units (for balance effects)
        asset_price: unitPrice, // Price per unit in user's primary currency
        asset_symbol: props.account.asset_symbol,
        date: getLocalDateString(),
        payee: transactionType === 'outflow' ? 'Balance' : 'Uncategorized',
        budget_category_id: transactionType === 'outflow' ? (await getUncategorizedId()) : undefined,
        is_starred: false
      })
    } else {
      // For regular accounts, the amount is in fiat
      await add({
        transaction_type: transactionType,
        from_account_id: props.account.id,
        amount: transactionType === 'outflow' ? amount : 0,        // Outflow amount (only for outflows)
        currency_code: props.account.currency_code,
        fiat_amount: transactionType === 'inflow' ? amount : 0,   // Inflow amount (only for inflows)
        date: getLocalDateString(),
        payee: transactionType === 'outflow' ? 'Balance' : 'Uncategorized',
        budget_category_id: transactionType === 'outflow' ? (await getUncategorizedId()) : undefined,
        is_starred: false
      })
    }
    
    emit('updated')
    emit('close')
  } catch (e) {
    error.value = e instanceof Error ? e.message : 'Failed to update balance'
  } finally {
    saving.value = false
  }
}

const cancel = () => {
  emit('close')
}
</script>
