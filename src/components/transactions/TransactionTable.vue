<template>
  <div class="flex flex-col h-full pt-2">
    <div ref="scrollContainer" class="overflow-auto pr-4 flex-1 min-h-0" @scroll="handleScroll">
      <table class="min-w-full text-sm transaction-table" style="border-collapse: separate; border-spacing: 0;">
        <thead class="sticky top-0 z-10 bg-[#ECECEC] dark:bg-[#1B1B1B] max-[800px]:hidden">
          <tr class="text-xs max-[1330px]:text-[10px] font-montserrat font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wider">
            <th class="text-left px-2 max-[1330px]:px-1 pb-3 w-8"></th>
            <th class="text-left px-2 max-[1330px]:px-1 pb-3 w-24 max-[1330px]:w-20 cursor-pointer" @click="onSort('date')">
              <span class="inline-flex items-center font-semibold">Date
                <svg v-if="sort.key==='date' && sort.direction==='asc'" viewBox="0 0 20 20" fill="currentColor" class="w-3 h-3 max-[1330px]:w-2.5 max-[1330px]:h-2.5 ml-1 max-[1330px]:ml-0.5"><path d="M3 12l7-8 7 8H3z"/></svg>
                <svg v-else-if="sort.key==='date' && sort.direction==='desc'" viewBox="0 0 20 20" fill="currentColor" class="w-3 h-3 max-[1330px]:w-2.5 max-[1330px]:h-2.5 ml-1 max-[1330px]:ml-0.5"><path d="M3 8l7 8 7-8H3z"/></svg>
              </span>
            </th>
            <th class="text-left px-2 max-[1330px]:px-1 pb-3 w-48 max-[1330px]:w-36 cursor-pointer" @click="onSort('from_account_id')">
              <span class="inline-flex items-center font-semibold">Account
                <svg v-if="sort.key==='from_account_id' && sort.direction==='asc'" viewBox="0 0 20 20" fill="currentColor" class="w-3 h-3 max-[1330px]:w-2.5 max-[1330px]:h-2.5 ml-1 max-[1330px]:ml-0.5"><path d="M3 12l7-8 7 8H3z"/></svg>
                <svg v-else-if="sort.key==='from_account_id' && sort.direction==='desc'" viewBox="0 0 20 20" fill="currentColor" class="w-3 h-3 max-[1330px]:w-2.5 max-[1330px]:h-2.5 ml-1 max-[1330px]:ml-0.5"><path d="M3 8l7 8 7-8H3z"/></svg>
              </span>
            </th>
            <th class="text-left px-2 max-[1330px]:px-1 pb-3 w-40 max-[1330px]:w-32 cursor-pointer" @click="onSort('budget_category_id')">
              <span class="inline-flex items-center font-semibold">Category
                <svg v-if="sort.key==='budget_category_id' && sort.direction==='asc'" viewBox="0 0 20 20" fill="currentColor" class="w-3 h-3 max-[1330px]:w-2.5 max-[1330px]:h-2.5 ml-1 max-[1330px]:ml-0.5"><path d="M3 12l7-8 7 8H3z"/></svg>
                <svg v-else-if="sort.key==='budget_category_id' && sort.direction==='desc'" viewBox="0 0 20 20" fill="currentColor" class="w-3 h-3 max-[1330px]:w-2.5 max-[1330px]:h-2.5 ml-1 max-[1330px]:ml-0.5"><path d="M3 8l7 8 7-8H3z"/></svg>
              </span>
            </th>
            <th class="text-left px-2 max-[1330px]:px-1 pb-3 w-48 max-[1330px]:w-36 cursor-pointer" @click="onSort('payee')">
              <span class="inline-flex items-center font-semibold">Tag
                <svg v-if="sort.key==='payee' && sort.direction==='asc'" viewBox="0 0 20 20" fill="currentColor" class="w-3 h-3 max-[1330px]:w-2.5 max-[1330px]:h-2.5 ml-1 max-[1330px]:ml-0.5"><path d="M3 12l7-8 7 8H3z"/></svg>
                <svg v-else-if="sort.key==='payee' && sort.direction==='desc'" viewBox="0 0 20 20" fill="currentColor" class="w-3 h-3 max-[1330px]:w-2.5 max-[1330px]:h-2.5 ml-1 max-[1330px]:ml-0.5"><path d="M3 8l7 8 7-8H3z"/></svg>
              </span>
            </th>
            <th class="text-right pl-2 max-[1330px]:pl-1 pr-0 pb-3 w-28 max-[1330px]:w-24 cursor-pointer" @click="onSort('amount')">
              <span class="inline-flex items-center justify-end font-semibold">Outflow
                <svg v-if="sort.key==='amount' && sort.direction==='asc'" viewBox="0 0 20 20" fill="currentColor" class="w-3 h-3 max-[1330px]:w-2.5 max-[1330px]:h-2.5 ml-1 max-[1330px]:ml-0.5"><path d="M3 12l7-8 7 8H3z"/></svg>
                <svg v-else-if="sort.key==='amount' && sort.direction==='desc'" viewBox="0 0 20 20" fill="currentColor" class="w-3 h-3 max-[1330px]:w-2.5 max-[1330px]:h-2.5 ml-1 max-[1330px]:ml-0.5"><path d="M3 8l7 8 7-8H3z"/></svg>
              </span>
            </th>
            <th class="text-right pl-2 max-[1330px]:pl-1 pr-0 pb-3 w-28 max-[1330px]:w-24 cursor-pointer" @click="onSort('fiat_amount')">
              <span class="inline-flex items-center justify-end font-semibold">Inflow
                <svg v-if="sort.key==='fiat_amount' && sort.direction==='asc'" viewBox="0 0 20 20" fill="currentColor" class="w-3 h-3 max-[1330px]:w-2.5 max-[1330px]:h-2.5 ml-1 max-[1330px]:ml-0.5"><path d="M3 12l7-8 7 8H3z"/></svg>
                <svg v-else-if="sort.key==='fiat_amount' && sort.direction==='desc'" viewBox="0 0 20 20" fill="currentColor" class="w-3 h-3 max-[1330px]:w-2.5 max-[1330px]:h-2.5 ml-1 max-[1330px]:ml-0.5"><path d="M3 8l7 8 7-8H3z"/></svg>
              </span>
            </th>
            <th class="text-center px-2 max-[1330px]:px-1 pb-3 w-28 max-[1330px]:w-20"></th>
          </tr>
        </thead>
        <tbody>
          <TransactionFormRow v-if="showAdd" @cancel="$emit('update:showAdd', false)" @added="handleAdded" />

          <TransactionRow
            v-for="(t, index) in transactions"
            :key="t.id"
            :transaction="t"
            :editing-id="editingId"
            :index="showAdd ? index + 1 : index"
            :menu-active="activeMenuId === t.id"
            @edit="setEditing"
            @toggle-menu="toggleMenu"
            @close-menu="activeMenuId = null"
            @refresh="$emit('refresh')"
          />
        </tbody>
      </table>

      <!-- Main loading indicator -->
      <div v-if="loading && transactions.length === 0" class="flex justify-center items-center py-12">
        <svg class="w-8 h-8 animate-spin text-gray-400" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
          <circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4"></circle>
          <path class="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
        </svg>
      </div>

      <!-- Loading indicator for pagination -->
      <div v-if="loadingMore" class="flex justify-center items-center py-4">
        <svg class="w-6 h-6 animate-spin text-gray-400" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
          <circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4"></circle>
          <path class="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
        </svg>
      </div>

      <!-- Empty state when no transactions match filters -->
      <div v-if="!loading && !loadingMore && transactions.length === 0" class="text-center py-12">
        <div class="text-gray-400 dark:text-gray-500 mb-4">
          <svg class="w-12 h-12 mx-auto" fill="currentColor" viewBox="0 0 20 20">
            <path d="M4 4a2 2 0 00-2 2v1h16V6a2 2 0 00-2-2H4zM18 9H2v5a2 2 0 002 2h12a2 2 0 002-2V9zM4 13a1 1 0 011-1h1a1 1 0 110 2H5a1 1 0 01-1-1zm5-1a1 1 0 100 2h1a1 1 0 100-2H9z"/>
          </svg>
        </div>
        <p class="text-base font-montserrat font-medium text-gray-600 dark:text-gray-400">No transactions found</p>
        <p class="text-sm font-montserrat text-gray-500 dark:text-gray-500 mt-1">Try adjusting your filters</p>
      </div>

      <!-- End of list indicator -->
      <div v-if="!hasMore && transactions.length > 0" class="text-center py-4 text-xs font-montserrat text-gray-400 dark:text-gray-500">
        No more transactions
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, onMounted, onUnmounted, computed, watch } from 'vue'
import { storeToRefs } from 'pinia'
import { useTransactionsStore } from '@/stores/transactions'
import TransactionRow from './TransactionRow.vue'
import TransactionFormRow from './TransactionFormRow.vue'

defineProps<{
  showAdd: boolean
}>()

const emit = defineEmits<{
  (e: 'update:showAdd', value: boolean): void
  (e: 'refresh'): void
}>()

const tStore = useTransactionsStore()
const { sortedFiltered: transactions, sort, loading, loadingMore, hasMore } = storeToRefs(tStore)

// Track window width for mobile detection
const windowWidth = ref(typeof window !== 'undefined' ? window.innerWidth : 1920)
const isMobile = computed(() => windowWidth.value < 800)

// Ensure mobile view always sorts by date descending
watch(isMobile, (mobile) => {
  if (mobile) {
    // Ensure sort is always date desc on mobile
    if (sort.value.key !== 'date') {
      // Set to date (defaults to desc per store logic)
      tStore.setSort('date')
    } else if (sort.value.direction !== 'desc') {
      // Already on date but wrong direction, toggle to desc
      tStore.setSort('date')
    }
  }
}, { immediate: true })

const handleResize = () => {
  windowWidth.value = window.innerWidth
}

const editingId = ref<string | null>(null)
const activeMenuId = ref<string | null>(null)
// @ts-expect-error - used in template ref
const scrollContainer = ref<HTMLElement | null>(null)

const setEditing = (id: string) => {
  editingId.value = id || null
  // Close menu when editing starts
  if (id) {
    activeMenuId.value = null
  }
}

const toggleMenu = (id: string) => {
  activeMenuId.value = activeMenuId.value === id ? null : id
  // Close editing when menu opens
  if (activeMenuId.value === id) {
    editingId.value = null
  }
}

const handleAdded = () => {
  emit('update:showAdd', false)
}

const onSort = (key: string) => tStore.setSort(key)

// Infinite scroll handler
const handleScroll = (event: Event) => {
  const target = event.target as HTMLElement
  if (!target) return

  const scrollTop = target.scrollTop
  const scrollHeight = target.scrollHeight
  const clientHeight = target.clientHeight

  // Load more when scrolled to within 200px of bottom
  const threshold = 200
  if (scrollHeight - scrollTop - clientHeight < threshold) {
    if (hasMore.value && !loadingMore.value) {
      tStore.loadMore()
    }
  }
}

// Click outside handler to close menu
const handleClickOutside = (event: MouseEvent) => {
  if (activeMenuId.value) {
    const target = event.target as HTMLElement
    if (!target.closest('.relative')) {
      activeMenuId.value = null
    }
  }
}

onMounted(() => {
  document.addEventListener('click', handleClickOutside)
  window.addEventListener('resize', handleResize)
  handleResize() // Initial check
})

onUnmounted(() => {
  document.removeEventListener('click', handleClickOutside)
  window.removeEventListener('resize', handleResize)
})
</script>

<style scoped>
/* Ensure header cells use font-weight 600 (semibold) not 700 (bold) */
.transaction-table thead th {
  font-weight: 600 !important;
}

.transaction-table thead th span {
  font-weight: 600 !important;
}

/* Transaction row base styles */
.transaction-table {
  border-collapse: separate;
  border-spacing: 0;
}

.transaction-table tbody tr.transaction-row {
  transition: background-color 0.15s ease;
}

/* Increase z-index when menu is active to ensure dropdown appears above other rows */
.transaction-table tbody tr.transaction-row.menu-active {
  position: relative;
  z-index: 100 !important;
}

/* Even rows: colored background with rounded corners */
/* Background is now applied to cells for rounded corners to work */
.transaction-table tbody tr.transaction-row-even {
  background-color: transparent;
}

.dark .transaction-table tbody tr.transaction-row-even {
  background-color: transparent;
}

/* Odd rows: transparent/page background */
.transaction-table tbody tr.transaction-row-odd {
  background-color: transparent;
}


.transaction-table tbody tr td {
  padding: 0.375rem 0.5rem;
}

@media (max-width: 1330px) {
  .transaction-table tbody tr td {
    padding-left: 0.25rem;
    padding-right: 0.25rem;
  }
}

/* Remove bottom borders since we're using spacing */
.transaction-table tbody tr {
  border-bottom: none;
}
</style>

<!-- Unscoped styles for row backgrounds and hover states -->
<style>
/* Apply background to all cells in a row for rounded corners to work */
html:not(.dark) .transaction-table tbody tr.transaction-row-even td {
  background-color: #e6e6e6 !important;
}

html:not(.dark) .transaction-table tbody tr.transaction-row-odd td {
  background-color: transparent !important;
}

html.dark .transaction-table tbody tr.transaction-row-even td {
  background-color: #171717 !important;
}

html.dark .transaction-table tbody tr.transaction-row-odd td {
  background-color: transparent !important;
}

/* Hover states - both even and odd rows get subtle hover */
/* Only apply on devices that support proper hover (desktop with mouse) */
@media (hover: hover) {
  html:not(.dark) .transaction-table tbody tr.transaction-row-even:hover td,
  html:not(.dark) .transaction-table tbody tr.transaction-row-odd:hover td {
    background-color: #dde1e7 !important;
  }

  html.dark .transaction-table tbody tr.transaction-row-even:hover td,
  html.dark .transaction-table tbody tr.transaction-row-odd:hover td {
    background-color: #1f2937 !important;
  }
}

/* Rounded corners - subtle rounded corners like a rectangle */
.transaction-table tbody tr.transaction-row td:first-child {
  border-top-left-radius: 0.5rem !important;
  border-bottom-left-radius: 0.5rem !important;
}

.transaction-table tbody tr.transaction-row td:last-child {
  border-top-right-radius: 0.5rem !important;
  border-bottom-right-radius: 0.5rem !important;
}

/* Font styling to match budget table and accounts list */
html:not(.dark) .transaction-table tbody tr td,
html:not(.dark) .transaction-table tbody tr td span {
  font-size: 0.83rem !important;
  font-family: 'Montserrat', sans-serif !important;
  font-weight: 500 !important;
  color: #000000 !important;
  opacity: 0.99 !important;
}

html.dark .transaction-table tbody tr td,
html.dark .transaction-table tbody tr td span {
  font-size: 0.83rem !important;
  font-family: 'Montserrat', sans-serif !important;
  font-weight: 500 !important;
  color: #f9f9fa !important;
  opacity: 1 !important;
}

@media (max-width: 1330px) {
  html:not(.dark) .transaction-table tbody tr td,
  html:not(.dark) .transaction-table tbody tr td span {
    font-size: 0.75rem !important;
  }

  html.dark .transaction-table tbody tr td,
  html.dark .transaction-table tbody tr td span {
    font-size: 0.75rem !important;
  }
}

/* Native units styling - override global font styling for smaller text */
html:not(.dark) .transaction-table tbody tr td span.transaction-native-units {
  font-size: 10px !important;
  font-weight: 400 !important;
  color: #6b7280 !important;
  opacity: 1 !important;
}

html.dark .transaction-table tbody tr td span.transaction-native-units {
  font-size: 10px !important;
  font-weight: 400 !important;
  color: #9ca3af !important;
  opacity: 1 !important;
}

@media (max-width: 1330px) {
  html:not(.dark) .transaction-table tbody tr td span.transaction-native-units {
    font-size: 9px !important;
  }

  html.dark .transaction-table tbody tr td span.transaction-native-units {
    font-size: 9px !important;
  }
}
</style>

