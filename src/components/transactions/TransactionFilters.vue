<template>
  <div class="relative w-full">
    <div
      ref="filtersNav"
      @scroll="updateScrollState"
      class="flex items-center gap-3 max-[780px]:overflow-x-auto max-[780px]:scroll-smooth max-[780px]:scrollbar-hide min-[781px]:flex-wrap"
    >
      <!-- Scrollable content wrapper -->
      <div class="flex items-center gap-3 max-[780px]:flex-nowrap min-[781px]:flex-wrap">
    <!-- Add Transaction Button - Mobile (below 780px, leftmost in scrollable filters) -->
    <button 
      v-if="showAddButton"
      @click="$emit('openModal')" 
      class="hidden max-[780px]:inline-flex whitespace-nowrap text-xs px-3 py-1.5 rounded-full font-semibold transition-all duration-150 bg-black text-white dark:bg-white dark:text-black hover:ring-2 hover:ring-offset-2 hover:ring-black dark:hover:ring-white hover:ring-offset-transparent focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-black dark:focus:ring-white focus:ring-offset-transparent active:opacity-90 items-center gap-1.5 flex-shrink-0"
    >
      <svg class="w-3.5 h-3.5 mr-1.5" viewBox="0 0 16 16" fill="none" xmlns="http://www.w3.org/2000/svg">
        <circle cx="8" cy="8" r="7" stroke="currentColor" stroke-width="1.5" fill="none"/>
        <path d="M8 5v6M5 8h6" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>
      </svg>
      Add Transaction
    </button>
    
    <!-- Clear All button - Mobile (shown right after Add Transaction button on mobile) -->
    <button
      v-if="activeFilterCount > 0"
      type="button"
      class="hidden max-[780px]:inline-flex items-center gap-1 text-xs text-red-600 dark:text-red-400 underline hover:text-red-700 dark:hover:text-red-300 px-1 py-1 flex-shrink-0"
      @click="clearAll"
    >
      <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12" />
      </svg>
      Clear All ({{ activeFilterCount }})
    </button>
    
    <!-- Starred toggle -->
    <button
      type="button"
      class="sidebar-item basic3d-light dark:basic3d-dark dashboard-control text-xs py-1.5 px-3 max-[780px]:flex-shrink-0"
      :class="filters.isStarred ? 'text-yellow-600 dark:text-yellow-400' : ''"
      @click="toggleStarred"
      aria-label="Toggle starred filter"
      title="Starred"
    >
      <span class="inline-flex items-center">
        <svg class="w-3.5 h-3.5 star-icon" :fill="filters.isStarred ? 'currentColor' : 'none'" stroke="currentColor" stroke-width="1.75" viewBox="0 0 24 24">
          <path d="M12 2l2.91 5.88L21 9.27l-4.5 4.38 1.09 6.35L12 17.5l-5.59 2.5L7.5 13.65 3 9.27l6.09-1.39L12 2z" stroke-linejoin="round" stroke-linecap="round" />
        </svg>
      </span>
    </button>

    <!-- Date range -->
    <div class="max-[780px]:flex-shrink-0 max-[370px]:hidden">
      <DateRangePicker
        :from="local.dateFrom"
        :to="local.dateTo"
        @update="handleDateRangeUpdate"
      />
    </div>

    <!-- Account dropdown -->
    <div class="relative max-[780px]:flex-shrink-0" ref="accountDropdownRef">
      <button
        ref="accountButtonRef"
        type="button"
        class="sidebar-item basic3d-light dark:basic3d-dark dashboard-control text-xs py-1.5 px-3 flex items-center gap-2"
        @click="toggleAccountDropdown"
      >
        <span class="truncate max-w-[150px]" :title="accountLabel">{{ accountLabel }}</span>
        <svg class="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 9l-7 7-7-7" />
        </svg>
      </button>
      <Teleport to="body">
        <div
          v-if="showAccounts"
          ref="accountMenuRef"
          class="fixed z-[9999] bg-[#F9F9F9] dark:bg-[#111111] border border-black/10 dark:border-white/10 rounded-lg shadow-lg min-w-[190px] w-56 max-h-64 overflow-auto"
          :style="accountDropdownPosition"
        >
          <button
            type="button"
            class="block w-full text-left px-3 py-2 text-sm font-montserrat border-b border-black/5 dark:border-white/5 last:border-b-0 transition-colors hover:bg-[#F0F0F0] dark:hover:bg-[#1A1A1A] text-black dark:text-white"
            :class="!local.accountId ? 'bg-blue-100 dark:bg-blue-900/40 text-blue-800 dark:text-blue-200' : ''"
            @mousedown.prevent="selectAccount('')"
          >
            All Accounts
          </button>
          <button
            v-for="a in accounts"
            :key="a.id"
            type="button"
            class="block w-full text-left px-3 py-2 text-sm font-montserrat border-b border-black/5 dark:border-white/5 last:border-b-0 transition-colors hover:bg-[#F0F0F0] dark:hover:bg-[#1A1A1A] text-black dark:text-white"
            :class="local.accountId === a.id ? 'bg-blue-100 dark:bg-blue-900/40 text-blue-800 dark:text-blue-200' : ''"
            @mousedown.prevent="selectAccount(a.id)"
          >
            {{ a.name }}
          </button>
        </div>
      </Teleport>
    </div>

    <!-- Transaction type dropdown -->
    <div class="relative max-[780px]:flex-shrink-0" ref="typeDropdownRef">
      <button
        ref="typeButtonRef"
        type="button"
        class="sidebar-item basic3d-light dark:basic3d-dark dashboard-control text-xs py-1.5 px-3 flex items-center gap-2"
        @click="toggleTypeDropdown"
      >
        <span class="truncate max-w-[120px]">{{ transactionTypeLabel }}</span>
        <svg class="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 9l-7 7-7-7" />
        </svg>
      </button>
      <Teleport to="body">
        <div
          v-if="showTypes"
          ref="typeMenuRef"
          class="fixed z-[9999] bg-[#F9F9F9] dark:bg-[#111111] border border-black/10 dark:border-white/10 rounded-lg shadow-lg min-w-[170px] w-48 max-h-64 overflow-auto"
          :style="typeDropdownPosition"
        >
          <button
            v-for="type in transactionTypeOptions"
            :key="type.value"
            type="button"
            class="block w-full text-left px-3 py-2 text-sm font-montserrat border-b border-black/5 dark:border-white/5 last:border-b-0 transition-colors hover:bg-[#F0F0F0] dark:hover:bg-[#1A1A1A] text-black dark:text-white"
            :class="local.transactionTypeFilter === type.value ? 'bg-blue-100 dark:bg-blue-900/40 text-blue-800 dark:text-blue-200' : ''"
            @mousedown.prevent="selectTransactionType(type.value)"
          >
            {{ type.label }}
          </button>
        </div>
      </Teleport>
    </div>

    <!-- Categories multi-select (checkboxes) - shown only if categories table exists -->
    <div class="relative max-[780px]:flex-shrink-0" v-if="sortedCategories.length" ref="categoryDropdownRef">
      <button
        ref="categoryButtonRef"
        type="button"
        class="sidebar-item basic3d-light dark:basic3d-dark dashboard-control text-xs py-1.5 px-3"
        @click="toggleCategoryDropdown"
      >
        {{ categoryButtonLabel }}
        <svg class="w-3 h-3 ml-1.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 9l-7 7-7-7" />
        </svg>
      </button>
      <Teleport to="body">
        <div
          v-if="showCategories"
          ref="categoryMenuRef"
          class="fixed z-[9999] bg-white dark:bg-zinc-800 rounded-lg shadow-lg p-0 max-h-56 overflow-auto w-56"
          :style="categoryDropdownPosition"
          style="box-shadow: 0 4px 20px rgba(0,0,0,0.15);"
        >
          <div class="sticky top-0 bg-white dark:bg-zinc-800 p-2 border-b border-gray-200 dark:border-zinc-700 flex justify-between items-center gap-2">
            <button
              class="text-xs font-montserrat text-gray-600 dark:text-gray-400 hover:text-gray-800 dark:hover:text-gray-200"
              @click="toggleSelectAllCategories"
            >
              {{ allCategoriesSelected ? 'Deselect All' : 'Select All' }}
            </button>
            <div class="flex items-center gap-2">
              <button class="text-xs font-montserrat text-gray-600 dark:text-gray-400 hover:text-gray-800 dark:hover:text-gray-200" @click="clearCategories">Clear</button>
              <button class="text-xs font-montserrat text-blue-600 dark:text-blue-400 hover:text-blue-800 dark:hover:text-blue-300" @click="apply">Apply</button>
            </div>
          </div>
          <div class="p-2">
            <label v-for="c in sortedCategories" :key="c.id" class="flex items-center gap-2 py-1.5 px-2 rounded hover:bg-gray-100 dark:hover:bg-zinc-700 cursor-pointer">
              <input type="checkbox" :value="c.id" v-model="local.categoryIds" class="rounded text-blue-600 focus:ring-blue-500 dark:bg-zinc-700 dark:border-zinc-600" />
              <span class="text-xs font-montserrat text-gray-700 dark:text-gray-300">{{ c.name }}</span>
            </label>
          </div>
        </div>
      </Teleport>
    </div>

    <!-- Tag search with autocomplete -->
    <div class="relative max-[780px]:flex-shrink-0" ref="tagDropdownRef">
      <!-- Selected Tag Display -->
      <div
        v-if="selectedTag"
        class="rounded-full text-xs py-1.5 px-3 flex items-center gap-2 bg-white dark:bg-zinc-800 border border-transparent shadow-none"
        tabindex="0"
      >
        <span class="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-montserrat bg-blue-100 dark:bg-blue-900/40 text-blue-700 dark:text-blue-300">
          {{ selectedTag }}
        </span>
        <button
          type="button"
          @click="clearSelectedTag"
          class="text-gray-400 hover:text-gray-600 dark:hover:text-gray-300 text-xs"
        >
          ✕
        </button>
      </div>

      <!-- Tag Input (when no tag selected) -->
      <div v-else class="relative w-40 max-[1067px]:w-28">
        <input
          ref="tagInputRef"
          v-model="local.payeeSearch"
          @focus="handleTagInputFocus"
          @blur="handleTagInputBlur"
          @input="handleTagInput"
          @keydown="handleTagInputKeydown"
          placeholder="Search tags..."
          class="rounded-full text-xs py-1.5 pl-3 pr-8 w-full bg-white dark:bg-zinc-800 border border-transparent shadow-none focus:border-blue-400 focus:ring-1 focus:ring-blue-400/60 placeholder:text-gray-400 dark:placeholder:text-gray-500 text-gray-800 dark:text-gray-100"
        />
        <button
          v-if="local.payeeSearch.trim().length"
          type="button"
          class="absolute inset-y-0 right-2 my-auto h-5 w-5 rounded-full text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 flex items-center justify-center text-xs"
          @mousedown.prevent="clearPayeeInput"
          aria-label="Clear tag search"
        >
          ✕
        </button>
      </div>

      <!-- Tag Suggestions -->
      <Teleport to="body">
        <div
          v-if="!selectedTag && showTagSuggestions && (tagSuggestions.length > 0 || local.payeeSearch.trim())"
          class="fixed z-[9999] bg-white dark:bg-zinc-800 rounded-lg shadow-lg w-48 max-h-60 overflow-auto"
          :style="tagDropdownPosition"
          style="box-shadow: 0 4px 20px rgba(0,0,0,0.15);"
        >
          <!-- Popular Tags (bubbles) -->
          <div v-if="tagSuggestions.length > 0" class="p-3">
            <div class="text-xs font-montserrat text-gray-500 dark:text-gray-400 mb-2">Popular Tags</div>
            <div class="flex flex-wrap gap-1.5">
              <button
                v-for="tag in tagSuggestions"
                :key="tag.id"
                type="button"
                @mousedown.prevent="selectTagSuggestion(tag.tag_name)"
                class="px-2 py-1 text-xs font-montserrat rounded-full bg-gray-100 dark:bg-zinc-700 text-gray-700 dark:text-gray-300 hover:bg-gray-200 dark:hover:bg-zinc-600 transition-colors"
              >
                {{ tag.tag_name }}
              </button>
            </div>
          </div>

          <!-- New Tag Option -->
          <div v-if="local.payeeSearch.trim() && !isExactTagMatch" class="border-t border-gray-200 dark:border-zinc-700">
            <button
              type="button"
              @mousedown.prevent="selectTagSuggestion(local.payeeSearch.trim())"
              class="block w-full text-left px-3 py-2 text-xs font-montserrat hover:bg-gray-50 dark:hover:bg-zinc-700"
            >
              <span class="text-green-600 dark:text-green-400">Search for:</span>
              <span class="text-gray-700 dark:text-gray-300"> "{{ local.payeeSearch.trim() }}"</span>
            </button>
          </div>
        </div>
      </Teleport>
    </div>

    <!-- Clear All button - Desktop (shown at the end on desktop) -->
    <button
      v-if="activeFilterCount > 0"
      type="button"
      class="hidden min-[781px]:inline-flex items-center gap-1 text-xs text-red-600 dark:text-red-400 underline hover:text-red-700 dark:hover:text-red-300 px-1 py-1"
      @click="clearAll"
    >
      <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12" />
      </svg>
      Clear All ({{ activeFilterCount }}) Filters
    </button>
      </div>
    </div>
    
    <!-- Left fade gradient - fixed to wrapper viewport -->
    <div 
      v-if="showLeftFade"
      class="max-[780px]:absolute max-[780px]:inset-y-0 max-[780px]:left-0 max-[780px]:pointer-events-none max-[780px]:z-20 max-[780px]:transition-opacity max-[780px]:duration-300 max-[780px]:w-12"
      :style="{
        willChange: 'opacity',
        background: 'linear-gradient(to right, rgb(var(--color-surface-secondary)) 0%, transparent 100%)'
      }"
    ></div>
    <!-- Right fade gradient - fixed to wrapper viewport -->
    <div 
      v-if="showRightFade"
      class="max-[780px]:absolute max-[780px]:inset-y-0 max-[780px]:pointer-events-none max-[780px]:z-20 max-[780px]:transition-opacity max-[780px]:duration-300 max-[780px]:w-12"
      :style="{
        willChange: 'opacity',
        right: '-1px',
        background: 'linear-gradient(to left, rgb(var(--color-surface-secondary)) 0%, transparent 100%)'
      }"
    ></div>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, onBeforeUnmount, reactive, ref, watch } from 'vue'
import { storeToRefs } from 'pinia'
import { useTransactionsStore } from '@/stores/transactions'
import { useAccountsStore } from '@/stores/accounts'
import { useTransactionTags } from '@/composables/useTransactionTags'
import DateRangePicker from '@/components/DateRangePicker.vue'
import type { BudgetCategory, TransactionType, TransactionTag } from '@/types'

// Props
defineProps<{
  showAddButton?: boolean
  isAddOpen?: boolean
}>()

defineEmits<{
  toggleAdd: []
  openModal: []
}>()

const tStore = useTransactionsStore()
const aStore = useAccountsStore()
const { filterTags, fetchTags } = useTransactionTags()

const { filters } = storeToRefs(tStore)
const { accounts } = storeToRefs(aStore)

const categories = ref<BudgetCategory[]>([])
const showCategories = ref(false)
const categoryDropdownRef = ref<HTMLElement | null>(null)
const categoryButtonRef = ref<HTMLElement | null>(null)
const categoryMenuRef = ref<HTMLElement | null>(null)
const showAccounts = ref(false)
const accountDropdownRef = ref<HTMLElement | null>(null)
const accountButtonRef = ref<HTMLElement | null>(null)
const accountMenuRef = ref<HTMLElement | null>(null)
const showTypes = ref(false)
const typeDropdownRef = ref<HTMLElement | null>(null)
const typeButtonRef = ref<HTMLElement | null>(null)
const typeMenuRef = ref<HTMLElement | null>(null)
const tagDropdownRef = ref<HTMLElement | null>(null)

// Dropdown position state (updated when dropdowns open)
const accountDropdownPosition = ref<{ top: string; left: string }>({ top: '0px', left: '0px' })
const typeDropdownPosition = ref<{ top: string; left: string }>({ top: '0px', left: '0px' })
const categoryDropdownPosition = ref<{ top: string; left: string }>({ top: '0px', left: '0px' })
const tagDropdownPosition = ref<{ top: string; left: string }>({ top: '0px', left: '0px' })

// Scroll fade state for mobile filters
const filtersNav = ref<HTMLElement | null>(null)
const showLeftFade = ref(false)
const showRightFade = ref(false)

const updateScrollState = () => {
  if (!filtersNav.value) return
  
  const { scrollLeft, scrollWidth, clientWidth } = filtersNav.value
  const isScrollable = scrollWidth > clientWidth
  // Use a small threshold (1px) to account for rounding and sub-pixel rendering
  const threshold = 1
  
  // Show left fade if scrolled right (with threshold)
  showLeftFade.value = isScrollable && scrollLeft > threshold
  
  // Show right fade if there's more content to scroll (with threshold)
  showRightFade.value = isScrollable && (scrollLeft + clientWidth) < (scrollWidth - threshold)
}

// If budget_categories table doesn't exist yet, ignore errors
import { supabase } from '@/supabase/client'
import { encryption, type EncryptableField } from '@/utils/encryption'

const fetchCategories = async () => {
  try {
    const { data, error, status: _status } = await supabase
      .from('budget_categories')
      .select('id, user_id, parent_id, name_encrypted, name_hash, sort_order, is_active')
      .not('parent_id', 'is', null)
      .eq('is_active', true)
      .order('sort_order', { ascending: true })
    if (!error && data) {
      let rows = (data || []) as any[]
      
      // Decrypt category names
      if (rows.length > 0) {
        try {
          const { useAuthStore } = await import('@/stores/auth')
          const userId = useAuthStore().user?.id
          if (userId) {
            const fieldsToDecrypt: EncryptableField[] = ['category_name']
            rows = await encryption.decryptBatch(rows as unknown as Record<string, unknown>[], fieldsToDecrypt, userId) as unknown as typeof rows
          }
        } catch (decryptErr) {
          console.error('[Encryption] Failed to decrypt category names in TransactionFilters:', decryptErr)
        }
      }
      
      // Extra guard to ensure only subcategories are shown
      categories.value = rows.filter((c: any) => !!c.parent_id)
    }
  } catch {
    // ignore - categories feature may not be set up yet
  }
}
fetchCategories()

const sortedCategories = computed(() => {
  return categories.value
    .slice()
    .sort((a, b) => (a.name || '').localeCompare(b.name || ''))
})

const local = reactive({
  isStarred: filters.value.isStarred ?? false,
  accountId: filters.value.accountId || '',
  dateFrom: filters.value.dateFrom || '',
  dateTo: filters.value.dateTo || '',
  categoryIds: filters.value.categoryIds ? [...filters.value.categoryIds] : [] as string[],
  transactionTypeFilter: 'all' as 'all' | 'inflow' | 'outflow' | 'transfer',
  payeeSearch: filters.value.payee || ''
})

const transactionTypeOptions = [
  { value: 'all', label: 'All Types' },
  { value: 'inflow', label: 'Inflow' },
  { value: 'outflow', label: 'Outflow' },
  { value: 'transfer', label: 'Transfer' }
] as const

const accountLabel = computed(() => {
  if (!local.accountId) return 'All Accounts'
  const acc = accounts.value.find(a => a.id === local.accountId)
  return acc?.name || 'All Accounts'
})

const transactionTypeLabel = computed(() => {
  const match = transactionTypeOptions.find(t => t.value === local.transactionTypeFilter)
  return match?.label || 'All Types'
})

// Tag search state
const showTagSuggestions = ref(false)
const tagInputRef = ref<HTMLInputElement | null>(null)
const selectedTag = ref(filters.value.payee || '')

// Initialize transaction type filter from store
const initTransactionTypeFilter = () => {
  const types = filters.value.transactionTypes
  if (!types || types.length === 0) return 'all'
  if (types.length === 1) {
    if (types[0] === 'inflow') return 'inflow'
    if (types[0] === 'outflow') return 'outflow'
  }
  if (types.length === 2 && types.includes('transfer') && types.includes('investment')) {
    return 'transfer'
  }
  return 'all'
}
local.transactionTypeFilter = initTransactionTypeFilter()

// Get tag suggestions based on search input
const tagSuggestions = computed(() => {
  if (!local.payeeSearch.trim()) {
    // Show all tags when no search input, sorted by most commonly used
    return [...filterTags('inflow', ''), ...filterTags('outflow', '')]
      .filter((tag, index, self) =>
        index === self.findIndex((t) => t.tag_name === tag.tag_name)
      )
      .sort((a, b) => b.usage_count - a.usage_count)
      .slice(0, 10)
  }
  // Filter tags by search input
  const searchLower = local.payeeSearch.toLowerCase()
  return [...filterTags('inflow', searchLower), ...filterTags('outflow', searchLower)]
    .filter((tag, index, self) =>
      index === self.findIndex((t) => t.tag_name === tag.tag_name)
    )
    .slice(0, 10)
})

// Check if current input exactly matches an existing tag
const isExactTagMatch = computed(() => {
  return tagSuggestions.value.some((tag: TransactionTag) =>
    tag.tag_name.toLowerCase() === local.payeeSearch.toLowerCase().trim()
  )
})

const sameIdSet = (a?: string[], b?: string[]) => {
  if ((!a || a.length === 0) && (!b || b.length === 0)) return true
  if (!a || !b) return false
  if (a.length !== b.length) return false
  const setA = new Set(a)
  for (const id of b) if (!setA.has(id)) return false
  return true
}

const hasDateFilter = computed(() => !!(filters.value.dateFrom || filters.value.dateTo))
const hasCategoryChanges = () => !sameIdSet(local.categoryIds, filters.value.categoryIds)

watch(() => filters.value, (f) => {
  local.isStarred = f.isStarred ?? false
  local.accountId = f.accountId || ''
  local.dateFrom = f.dateFrom || ''
  local.dateTo = f.dateTo || ''
  if (!sameIdSet(local.categoryIds, f.categoryIds)) {
    local.categoryIds = f.categoryIds ? [...f.categoryIds] : []
  }
  local.transactionTypeFilter = initTransactionTypeFilter()
  selectedTag.value = f.payee || ''
  if (!f.payee) {
    local.payeeSearch = ''
  }
}, { deep: true })

const toggleStarred = () => {
  local.isStarred = !local.isStarred
  // Apply starred filter instantly
  tStore.setFilters({ isStarred: local.isStarred ? true : undefined })
}

// Helper to calculate dropdown position from button ref
// Ensures dropdown stays within viewport bounds
const calcDropdownPosition = (buttonRef: HTMLElement | null, dropdownWidth = 224): { top: string; left: string } => {
  if (!buttonRef) return { top: '0px', left: '0px' }
  const rect = buttonRef.getBoundingClientRect()
  const viewportWidth = window.innerWidth
  const padding = 8 // Minimum padding from viewport edge

  // Default: align with button's left edge
  let left = rect.left

  // If dropdown would overflow right edge, shift it left
  if (left + dropdownWidth > viewportWidth - padding) {
    left = viewportWidth - dropdownWidth - padding
  }

  // Ensure it doesn't go off the left edge either
  if (left < padding) {
    left = padding
  }

  return {
    top: `${rect.bottom + 8}px`,
    left: `${left}px`
  }
}

// Helper to scroll button into view if partially hidden, then show dropdown
const scrollIntoViewAndShow = (
  buttonRef: HTMLElement | null,
  positionRef: typeof accountDropdownPosition,
  showRef: typeof showAccounts,
  dropdownWidth = 224
) => {
  if (!buttonRef || !filtersNav.value) {
    positionRef.value = calcDropdownPosition(buttonRef, dropdownWidth)
    showRef.value = true
    return
  }

  const container = filtersNav.value
  const containerRect = container.getBoundingClientRect()
  const buttonRect = buttonRef.getBoundingClientRect()

  // Check if button is fully visible within the scroll container
  const isFullyVisible =
    buttonRect.left >= containerRect.left &&
    buttonRect.right <= containerRect.right

  if (!isFullyVisible) {
    // Scroll button into view (center it if possible)
    buttonRef.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' })
    // Wait for scroll to complete, then calculate position and show
    setTimeout(() => {
      positionRef.value = calcDropdownPosition(buttonRef, dropdownWidth)
      showRef.value = true
    }, 150)
  } else {
    // Calculate position first, then show
    positionRef.value = calcDropdownPosition(buttonRef, dropdownWidth)
    showRef.value = true
  }
}

const toggleAccountDropdown = () => {
  if (showAccounts.value) {
    showAccounts.value = false
  } else {
    showCategories.value = false
    showTypes.value = false
    scrollIntoViewAndShow(accountButtonRef.value, accountDropdownPosition, showAccounts)
  }
}

const selectAccount = (id: string) => {
  local.accountId = id
  applyAccountFilter()
  showAccounts.value = false
}

const applyAccountFilter = () => {
  // Apply account filter instantly
  tStore.setFilters({ accountId: local.accountId || undefined })
}

const applyDateFilter = () => {
  // Apply date filters instantly
  tStore.setFilters({
    dateFrom: local.dateFrom || undefined,
    dateTo: local.dateTo || undefined
  })
}

const handleDateRangeUpdate = (payload: { from: string; to: string }) => {
  local.dateFrom = payload.from
  local.dateTo = payload.to
  applyDateFilter()
}

const applyTransactionTypeFilter = () => {
  // Map UI selection to transactionTypes array
  let types: TransactionType[] | undefined
  if (local.transactionTypeFilter === 'inflow') {
    types = ['inflow']
  } else if (local.transactionTypeFilter === 'outflow') {
    types = ['outflow']
  } else if (local.transactionTypeFilter === 'transfer') {
    types = ['transfer', 'investment']
  } else {
    types = undefined
  }
  tStore.setFilters({ transactionTypes: types })
}

const toggleTypeDropdown = () => {
  if (showTypes.value) {
    showTypes.value = false
  } else {
    showCategories.value = false
    showAccounts.value = false
    scrollIntoViewAndShow(typeButtonRef.value, typeDropdownPosition, showTypes, 192) // w-48
  }
}

const toggleCategoryDropdown = () => {
  if (showCategories.value) {
    showCategories.value = false
  } else {
    showAccounts.value = false
    showTypes.value = false
    scrollIntoViewAndShow(categoryButtonRef.value, categoryDropdownPosition, showCategories)
  }
}

const selectTransactionType = (value: (typeof transactionTypeOptions)[number]['value']) => {
  local.transactionTypeFilter = value
  applyTransactionTypeFilter()
  showTypes.value = false
}

const selectTagSuggestion = (tagName: string) => {
  selectedTag.value = tagName
  local.payeeSearch = ''
  showTagSuggestions.value = false
  // Apply the filter instantly when selecting a tag
  tStore.setFilters({ payee: tagName })
}

const clearSelectedTag = () => {
  selectedTag.value = ''
  local.payeeSearch = ''
  showTagSuggestions.value = false
  // Clear the filter (instant, no debounce)
  tStore.setFilters({ payee: undefined })
  // Don't auto-focus or show dropdown - user can click if they want to search again
}

const handleTagInput = () => {
  showTagSuggestions.value = true
  // Don't apply filter while typing - only filter suggestions
  // Filter will be applied when user selects a tag or presses Enter
}

const clearPayeeInput = () => {
  local.payeeSearch = ''
  showTagSuggestions.value = false
}

const clearCategories = () => {
  local.categoryIds = []
  // Apply immediately after clearing
  apply()
}

const allCategoriesSelected = computed(() => {
  if (!sortedCategories.value.length) return false
  return local.categoryIds.length === sortedCategories.value.length
})

const toggleSelectAllCategories = () => {
  if (allCategoriesSelected.value) {
    local.categoryIds = []
  } else {
    local.categoryIds = sortedCategories.value.map(c => c.id)
  }
}

const apply = () => {
  // Apply category filter instantly (no debounce - this is a deliberate button click)
  tStore.setFilters({
    categoryId: undefined,
    categoryIds: local.categoryIds.length ? [...local.categoryIds] : undefined
  })
  showCategories.value = false
}

const categoryButtonLabel = computed(() => {
  if (!local.categoryIds.length) return 'All Categories'
  return `${local.categoryIds.length} Categories`
})

// Count active filters
const activeFilterCount = computed(() => {
  let count = 0
  if (filters.value.accountId) count++
  if (filters.value.categoryId || (filters.value.categoryIds && filters.value.categoryIds.length > 0)) count++
  if (filters.value.transactionTypes && filters.value.transactionTypes.length > 0) count++
  if (filters.value.payee) count++
  if (hasDateFilter.value) count++
  if (filters.value.isStarred === true) count++
  return count
})

// Clear all filters
const clearAll = () => {
  // Reset local state
  local.isStarred = false
  local.accountId = ''
  local.dateFrom = ''
  local.dateTo = ''
  local.categoryIds = []
  local.transactionTypeFilter = 'all'
  local.payeeSearch = ''
  selectedTag.value = ''

  // Apply all cleared filters at once
  tStore.setFilters({
    isStarred: undefined,
    accountId: undefined,
    dateFrom: undefined,
    dateTo: undefined,
    categoryId: undefined,
    categoryIds: undefined,
    transactionTypes: undefined,
    payee: undefined
  })
}

// Close on outside click and Escape
const handleClickOutside = (e: MouseEvent) => {
  const target = e.target as Node | null

  if (showCategories.value) {
    const button = categoryDropdownRef.value
    const menu = categoryMenuRef.value
    const clickedInside = (button && target instanceof Node && button.contains(target)) ||
                          (menu && target instanceof Node && menu.contains(target))
    if (!clickedInside) {
      // Apply only if changed; otherwise just close to avoid unnecessary refresh
      if (hasCategoryChanges()) {
        apply()
      } else {
        showCategories.value = false
      }
    }
  }

  if (showAccounts.value) {
    const button = accountDropdownRef.value
    const menu = accountMenuRef.value
    const clickedInside = (button && target instanceof Node && button.contains(target)) ||
                          (menu && target instanceof Node && menu.contains(target))
    if (!clickedInside) {
      showAccounts.value = false
    }
  }

  if (showTypes.value) {
    const button = typeDropdownRef.value
    const menu = typeMenuRef.value
    const clickedInside = (button && target instanceof Node && button.contains(target)) ||
                          (menu && target instanceof Node && menu.contains(target))
    if (!clickedInside) {
      showTypes.value = false
    }
  }
}

const handleKeydown = (e: KeyboardEvent) => {
  if (e.key !== 'Escape') return

  if (showCategories.value) {
    // Apply changes when pressing Escape (like clicking Apply) only if changed
    if (hasCategoryChanges()) {
      apply()
    } else {
      showCategories.value = false
    }
  }

  if (showAccounts.value) {
    showAccounts.value = false
  }

  if (showTypes.value) {
    showTypes.value = false
  }
}

const handleTagInputFocus = () => {
  scrollIntoViewAndShow(tagDropdownRef.value, tagDropdownPosition, showTagSuggestions, 192) // w-48
}

const handleTagInputBlur = () => {
  setTimeout(() => {
    showTagSuggestions.value = false
  }, 150)
}

const handleTagInputKeydown = (e: KeyboardEvent) => {
  if (e.key === 'Escape') {
    showTagSuggestions.value = false
    tagInputRef.value?.blur()
  } else if (e.key === 'Enter' && local.payeeSearch.trim()) {
    // Select the tag (either exact match or new search term)
    selectTagSuggestion(local.payeeSearch.trim())
    e.preventDefault()
  }
}

onMounted(() => {
  window.addEventListener('click', handleClickOutside, { capture: true })
  window.addEventListener('keydown', handleKeydown)
  // Fetch tags for autocomplete
  fetchTags()
  
  // Initialize scroll fade state
  setTimeout(() => {
    updateScrollState()
    
    // Watch for resize events
    window.addEventListener('resize', updateScrollState)
    
    // Use ResizeObserver to detect when nav size changes
    if (filtersNav.value) {
      const resizeObserver = new ResizeObserver(() => {
        updateScrollState()
      })
      resizeObserver.observe(filtersNav.value)
      
      // Store observer for cleanup
      ;(filtersNav.value as any).__resizeObserver = resizeObserver
    }
  }, 100)
})

onBeforeUnmount(() => {
  window.removeEventListener('click', handleClickOutside, { capture: true } as any)
  window.removeEventListener('keydown', handleKeydown)
  
  // Clean up scroll fade observers
  window.removeEventListener('resize', updateScrollState)
  if (filtersNav.value && (filtersNav.value as any).__resizeObserver) {
    ;(filtersNav.value as any).__resizeObserver.disconnect()
  }
})
</script>

<style scoped>
/* Star hover fill effect */
button:hover .star-icon {
  fill: currentColor !important;
  opacity: 0.5;
}

button:hover .star-icon[fill="currentColor"] {
  opacity: 1;
}
</style>
