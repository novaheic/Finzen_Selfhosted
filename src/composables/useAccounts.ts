import { storeToRefs } from 'pinia'
import { computed } from 'vue'
import { useAccountsStore } from '@/stores/accounts'
import type { CreateAccountInput } from '@/types'

export const useAccounts = () => {
  const store = useAccountsStore()
  
  // Reactive refs from store
  const {
    accounts,
    accountTypes,
    currencies,
    userPrimaryCurrency,
    loading,
    error,
    initialized,
    pricesRefreshing,
    accountsByCategory,
    totalNetWorth,
    onBudgetTotal,
    offBudgetTotal
  } = storeToRefs(store)

  // Store actions
  const {
    fetchAccounts,
    fetchAccountTypes,
    fetchCurrencies,
    createAccount,
    updateAccount,
    deleteAccount,
    getAccountById,
    getAccountsByType,
    refreshAccountBalance,
    refreshInvestmentPrices,
    refreshCryptoPrices,
    refreshForexBalances,
    refreshCommodityPrices,
    refreshAllPricesFromHub,
    loadUserPrimaryCurrency,
    initialize,
    refreshAccountFiatValue
  } = store

  // Helper functions for components
  const getCurrencySymbol = (currencyCode: string) => {
    const currency = currencies.value.find(c => c.code === currencyCode)
    return currency?.symbol || currencyCode
  }

  const getAccountTypeName = (accountTypeId: string) => {
    const accountType = accountTypes.value.find(t => t.id === accountTypeId)
    return accountType?.name || accountTypeId
  }

  const formatBalance = (balance: number, currencyCode: string) => {
    const currency = currencies.value.find(c => c.code === currencyCode)
    const decimalPlaces = currency?.decimal_places || 2
    const symbol = currency?.symbol || currencyCode
    
    return `${symbol}${balance.toFixed(decimalPlaces)}`
  }

  // Reactive currency formatting using user's primary currency
  const formatCurrency = computed(() => {
    const primaryCurrency = userPrimaryCurrency.value || 'USD'
    
    return (amount: number) => {
      // Normalize negative zero to positive zero to prevent -€0.00 display
      // This handles floating-point precision issues where calculations like 54.13 + 0 - 54.13 
      // can result in -0.00000001 which rounds to -0.00
      const normalizedAmount = Object.is(amount, -0) || Math.abs(amount) < 0.005 ? 0 : amount
      
      return new Intl.NumberFormat('en-US', {
        style: 'currency',
        currency: primaryCurrency,
        minimumFractionDigits: 2,
        maximumFractionDigits: 2
      }).format(normalizedAmount)
    }
  })

  const isOnBudgetAccount = (accountTypeId: string) => {
    const accountType = accountTypes.value.find(t => t.id === accountTypeId)
    return accountType?.category === 'on_budget'
  }

  const getAvailableCurrencies = (accountTypeId: string) => {
    const accountType = accountTypes.value.find(t => t.id === accountTypeId)
    
    // For forex and other accounts, show all currencies
    if (accountType?.supports_multi_currency) {
      return currencies.value
    }
    
    // For specific investment types, filter to relevant currencies
    switch (accountType?.category) {
      case 'crypto':
        return currencies.value.filter(c => ['BTC', 'ETH'].includes(c.code))
      case 'stocks':
      case 'commodities':
      case 'real_estate':
        return currencies.value.filter(c => c.decimal_places <= 2) // Fiat currencies
      default:
        return currencies.value.filter(c => c.decimal_places <= 2) // Default to fiat
    }
  }

  // Create account with validation
  const createAccountWithValidation = async (input: CreateAccountInput) => {
    // Basic validation
    if (!input.name.trim()) {
      return { data: null, error: 'Account name is required' }
    }

    if (!input.account_type_id) {
      return { data: null, error: 'Account type is required' }
    }

    if (!input.currency_code) {
      return { data: null, error: 'Currency is required' }
    }

    // Check for duplicate account names within the same type
    const existingAccount = accounts.value.find(
      account => 
        account.name.toLowerCase() === input.name.toLowerCase() && 
        account.account_type_id === input.account_type_id &&
        account.currency_code === input.currency_code &&
        account.asset_symbol === input.asset_symbol
    )

    if (existingAccount) {
      return { data: null, error: 'An account with this name and type already exists' }
    }

    return await createAccount(input)
  }

  return {
    // State
    accounts,
    accountTypes,
    currencies,
    userPrimaryCurrency,
    loading,
    error,
    initialized,
    accountsByCategory,
    totalNetWorth,
    onBudgetTotal,
    offBudgetTotal,

    // Actions
    fetchAccounts,
    fetchAccountTypes,
    fetchCurrencies,
    createAccount: createAccountWithValidation,
    updateAccount,
    deleteAccount,
    getAccountById,
    getAccountsByType,
    refreshAccountBalance,
    refreshInvestmentPrices,
    refreshCryptoPrices,
    refreshForexBalances,
    refreshCommodityPrices,
    refreshAllPricesFromHub,
    loadUserPrimaryCurrency,
    initialize,
    refreshAccountFiatValue,

    // Helper functions
    getCurrencySymbol,
    getAccountTypeName,
    formatBalance,
    formatCurrency: (amount: number) => formatCurrency.value(amount), // Reactive wrapper function
    isOnBudgetAccount,
    getAvailableCurrencies,
    pricesRefreshing
  }
} 