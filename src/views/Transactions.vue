<template>
  <div class="px-8 pt-0 pb-0 max-[549px]:px-4 h-full flex flex-col">
    <!-- Filters Card -->
    <div class="card px-6 pt-10 pb-4 mb-4 flex justify-between items-start flex-shrink-0 -mt-6 rounded-t-none">
      <TransactionFilters 
        :show-add-button="true" 
        :is-add-open="showAdd" 
        @toggle-add="showAdd = !showAdd"
        @open-modal="openAddTransactionModal?.()"
      />
      
      <!-- Add Transaction Button - Desktop (>= 1230px) -->
      <button 
        @click="showAdd = !showAdd" 
        class="hidden min-[1230px]:inline-flex ml-4 whitespace-nowrap text-xs px-3 py-1.5 rounded-full font-semibold transition-all duration-150 bg-black text-white dark:bg-white dark:text-black hover:ring-2 hover:ring-offset-2 hover:ring-black dark:hover:ring-white hover:ring-offset-transparent focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-black dark:focus:ring-white focus:ring-offset-transparent active:opacity-90 items-center gap-1.5"
      >
        <template v-if="showAdd">
          <svg class="w-3.5 h-3.5 mr-1.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12" />
          </svg>
          Close
        </template>
        <template v-else>
          <svg class="w-3.5 h-3.5 mr-1.5" viewBox="0 0 16 16" fill="none" xmlns="http://www.w3.org/2000/svg">
            <circle cx="8" cy="8" r="7" stroke="currentColor" stroke-width="1.5" fill="none"/>
            <path d="M8 5v6M5 8h6" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>
          </svg>
          Add Transaction
        </template>
      </button>
    </div>

    <!-- Add Transaction Button - Tablet (1024px - 1229px) -->
    <div class="hidden min-[1024px]:flex min-[1230px]:hidden justify-end mb-4 flex-shrink-0">
      <button 
        @click="showAdd = !showAdd" 
        class="whitespace-nowrap text-xs px-3 py-1.5 rounded-full font-semibold transition-all duration-150 bg-black text-white dark:bg-white dark:text-black hover:ring-2 hover:ring-offset-2 hover:ring-black dark:hover:ring-white hover:ring-offset-transparent focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-black dark:focus:ring-white focus:ring-offset-transparent active:opacity-90 inline-flex items-center gap-1.5"
      >
        <template v-if="showAdd">
          <svg class="w-3.5 h-3.5 mr-1.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12" />
          </svg>
          Close
        </template>
        <template v-else>
          <svg class="w-3.5 h-3.5 mr-1.5" viewBox="0 0 16 16" fill="none" xmlns="http://www.w3.org/2000/svg">
            <circle cx="8" cy="8" r="7" stroke="currentColor" stroke-width="1.5" fill="none"/>
            <path d="M8 5v6M5 8h6" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>
          </svg>
          Add Transaction
        </template>
      </button>
    </div>

    <!-- Transactions Table -->
    <TransactionTable v-model:showAdd="showAdd" @refresh="refresh" class="flex-1 min-h-0" />
  </div>
</template>

<script setup lang="ts">
import TransactionFilters from '@/components/transactions/TransactionFilters.vue'
import TransactionTable from '@/components/transactions/TransactionTable.vue'
import { onMounted, onActivated, onDeactivated, watch, ref, inject } from 'vue'
import { useRoute } from 'vue-router'
import { useTransactions } from '@/composables/useTransactions'
import { useAccounts } from '@/composables/useAccounts'
import { useBudgetCategories } from '@/composables/useBudgetCategories'
import { useTransactionsStore } from '@/stores/transactions'

const route = useRoute()
const tStore = useTransactionsStore()
const showAdd = ref(false)

// Inject function to open add transaction modal
const openAddTransactionModal = inject<() => void>('openAddTransactionModal')

// Track if component is active (for KeepAlive support)
// This prevents watchers from triggering fetches when navigating away
const isActive = ref(true)
// Track if this is the first mount to ensure we always fetch complete data on initial load
const isFirstMount = ref(true)

const { fetch } = useTransactions()
const { initialize } = useAccounts()
const { fetchCategories } = useBudgetCategories()

const refresh = () => fetch()

// Apply filters from route - extracted to reuse in onMounted and onActivated
const applyRouteFilters = (isInitialMount = false) => {
  // Read all route filters
  const accountId = route.params.accountId as string | undefined
  const accountIds = route.query.accountIds as string | undefined
  const categoryId = route.query.categoryId as string | undefined
  const categoryIds = route.query.categoryIds as string | undefined
  const transactionType = route.query.transactionType as string | undefined
  const payee = route.query.payee as string | undefined
  const dateFrom = route.query.dateFrom as string | undefined
  const dateTo = route.query.dateTo as string | undefined
  
  const hasRouteFilters = !!(
    (accountId && accountId !== 'all') || 
    accountIds ||
    categoryId || 
    categoryIds || 
    transactionType || 
    payee ||
    dateFrom ||
    dateTo
  )

  // Build combined filter object
  const combinedFilters: any = {}
  
  // Account filter - if accountIds is provided, use first one for route param compatibility
  // The actual filtering by multiple accounts will be done client-side
  if (accountIds) {
    const ids = accountIds.split(',').filter(id => id.trim())
    if (ids.length > 0) {
      combinedFilters.accountId = ids[0] // Use first for compatibility
      combinedFilters.accountIds = ids // Store all for filtering
    }
  } else if (accountId && accountId !== 'all') {
    combinedFilters.accountId = accountId
    combinedFilters.accountIds = undefined
  } else {
    combinedFilters.accountId = undefined
    combinedFilters.accountIds = undefined
  }
  
  // Category filters
  if (categoryIds) {
    combinedFilters.categoryIds = categoryIds.split(',')
    combinedFilters.categoryId = undefined
  } else if (categoryId) {
    combinedFilters.categoryId = categoryId
    combinedFilters.categoryIds = [categoryId]
  } else {
    combinedFilters.categoryId = undefined
    combinedFilters.categoryIds = undefined
  }
  
  // Transaction type filter
  if (transactionType === 'inflow') {
    combinedFilters.transactionTypes = ['inflow']
  } else if (transactionType === 'outflow') {
    combinedFilters.transactionTypes = ['outflow']
  } else if (transactionType === 'transfer') {
    combinedFilters.transactionTypes = ['transfer']
  } else {
    combinedFilters.transactionTypes = undefined
  }
  
  // Payee filter
  if (payee) {
    combinedFilters.payee = payee
  } else {
    combinedFilters.payee = undefined
  }
  
  // Date filters
  combinedFilters.dateFrom = dateFrom || undefined
  combinedFilters.dateTo = dateTo || undefined
  
  // Always apply filters and fetch when navigating to this page
  // This ensures route params are always respected
  if (hasRouteFilters) {
    tStore.setFilters(combinedFilters, { force: true })
  } else if (isInitialMount || !tStore.isFresh() || tStore.transactions.length === 0) {
    // On initial mount, always force fetch to ensure complete data
    // (snapshot might be incomplete or from a previous filtered view)
    // On reactivation, only fetch if data is stale or empty
    tStore.setFilters(combinedFilters, { force: true })
  }
  // If data is fresh and no route filters and not initial mount, keep existing data
}

onMounted(async () => {
  await initialize()
  await fetchCategories()
  applyRouteFilters(true) // Pass true to indicate initial mount
  isFirstMount.value = false
})

// KeepAlive support: onActivated runs when component is reactivated after being cached
onActivated(() => {
  isActive.value = true
  // Re-apply route filters when returning to this page
  // Not initial mount, so use normal freshness check
  applyRouteFilters(false)
})

// KeepAlive support: onDeactivated runs when component is cached (navigating away)
onDeactivated(() => {
  isActive.value = false
  // Don't clear filters or fetch when deactivating - just mark as inactive
})

// Watch for route changes - only act when component is active (KeepAlive aware)
// These watchers handle in-page navigation (e.g., changing filters via URL while on the page)
watch(() => route.params.accountId, (newId, oldId) => {
  if (!isActive.value || newId === oldId) return
  const accountId = newId as string | undefined
  if (accountId) {
    tStore.setFilters({ accountId })
  } else {
    tStore.setFilters({ accountId: undefined })
  }
}, { immediate: false })

watch(() => [route.query.categoryId, route.query.categoryIds], ([categoryId, categoryIds], [oldCategoryId, oldCategoryIds]) => {
  if (!isActive.value) return
  if (categoryId === oldCategoryId && categoryIds === oldCategoryIds) return
  
  const cid = categoryId as string | undefined
  const cids = categoryIds as string | undefined
  
  if (cids) {
    tStore.setFilters({ categoryIds: cids.split(',') })
  } else {
    tStore.setFilters({ categoryId: cid, categoryIds: cid ? [cid] : undefined })
  }
}, { immediate: false })

watch(() => route.query.transactionType, (transactionType, oldType) => {
  if (!isActive.value) return
  if (transactionType === oldType) return

  const type = transactionType as string | undefined
  if (type === 'inflow') {
    tStore.setFilters({ transactionTypes: ['inflow'] })
  } else if (type === 'outflow') {
    tStore.setFilters({ transactionTypes: ['outflow'] })
  } else if (type === 'transfer') {
    tStore.setFilters({ transactionTypes: ['transfer'] })
  } else {
    tStore.setFilters({ transactionTypes: undefined })
  }
}, { immediate: false })

watch(() => route.query.payee, (payee, oldPayee) => {
  if (!isActive.value) return
  if (payee === oldPayee) return
  
  const payeeValue = payee as string | undefined
  if (payeeValue) {
    tStore.setFilters({ payee: payeeValue })
  } else {
    tStore.setFilters({ payee: undefined })
  }
}, { immediate: false })

watch(() => [route.query.dateFrom, route.query.dateTo], ([dateFrom, dateTo], [oldDateFrom, oldDateTo]) => {
  if (!isActive.value) return
  if (dateFrom === oldDateFrom && dateTo === oldDateTo) return
  
  const from = dateFrom as string | undefined
  const to = dateTo as string | undefined
  tStore.setFilters({ dateFrom: from || undefined, dateTo: to || undefined })
}, { immediate: false })
</script>