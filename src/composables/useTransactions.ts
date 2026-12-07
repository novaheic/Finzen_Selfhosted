import { storeToRefs } from 'pinia'
import { useTransactionsStore } from '@/stores/transactions'
import { useAccounts } from '@/composables/useAccounts'
import type { CreateTransactionInput, TransactionFilters } from '@/types'

export const useTransactions = () => {
  const store = useTransactionsStore()
  const accountsComposable = useAccounts()

  const {
    transactions,
    loading,
    error,
    sort,
    filters,
    sortedFiltered
  } = storeToRefs(store)

  const { setSort, setFilters, fetchTransactions, addTransaction, deleteTransaction } = store

  const add = (input: CreateTransactionInput) => addTransaction(input)
  const update = (id: string, updates: Partial<CreateTransactionInput>) => store.updateTransaction(id, updates as any)
  const remove = (id: string) => deleteTransaction(id)
  const fetch = (f?: Partial<TransactionFilters>, options?: { persistFilters?: boolean }) => fetchTransactions(f, options)

  return {
    // state
    transactions,
    loading,
    error,
    sort,
    filters,
    sortedFiltered,
    // actions
    setSort,
    setFilters,
    fetch,
    add,
    update,
    remove,
    // helpers
    formatCurrency: accountsComposable.formatCurrency
  }
}


