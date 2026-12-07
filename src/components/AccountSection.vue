<template>
  <div class="card py-4 pr-4 pl-8 max-[674px]:pl-4 max-[674px]:pr-2">
    <!-- Collapsible Section Header -->
    <div :class="['flex items-center cursor-pointer select-none relative', props.collapsed ? '' : 'mb-4']" @click="props.toggleCollapse">
      <div class="flex items-center flex-1 min-w-0">
        <svg :class="['w-4 h-4 mr-4 transition-transform text-gray-700 dark:text-gray-300 flex-shrink-0', props.collapsed ? '' : 'rotate-90']" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M9 5l7 7-7 7"/></svg>
        <div class="w-3 h-3 rounded-full mr-2 flex-shrink-0" :style="{ backgroundColor: getAccountDotColor(category) }"></div>
        <div class="min-w-0 flex-1">
          <h3 class="text-sm font-montserrat font-semibold text-gray-700 dark:text-gray-300 truncate max-[749px]:max-w-[120px] max-[449px]:max-w-[180px]">
            <span class="max-[439px]:inline min-[440px]:hidden">{{ title === 'Cryptocurrency' ? 'Crypto' : title }}</span>
            <span class="min-[440px]:inline max-[439px]:hidden">{{ title }}</span>
          </h3>
        </div>
      </div>
      <div class="absolute right-1/2 max-[674px]:right-[calc(50%-1.25rem)] max-[599px]:right-2 text-right">
        <p class="text-base font-montserrat font-semibold text-gray-700 dark:text-gray-300">
          {{ accountsComposable.formatCurrency(total) }}
        </p>
      </div>
      <div class="flex-1 flex justify-end items-center pr-10 max-[674px]:pr-4">
        <div class="hidden min-[600px]:block w-[150px] min-[700px]:w-[200px] min-[800px]:w-[235px] min-[900px]:w-[280px] min-[1000px]:w-[300px] min-[1005px]:w-[285px] min-[1010px]:w-[275px] min-[1015px]:w-[270px] min-[1024px]:w-[270px] min-[1025px]:w-[265px] min-[1030px]:w-[270px] min-[1040px]:w-[275px] min-[1050px]:w-[280px] min-[1060px]:w-[285px] min-[1100px]:w-[310px] min-[1150px]:w-[330px] min-[1200px]:w-[350px] min-[1250px]:w-[365px] min-[1300px]:w-[23.75rem] min-[1920px]:w-[28rem] min-[2560px]:w-[42rem] min-[3440px]:w-[84rem] h-2.5 rounded-full overflow-hidden bg-gray-300 dark:bg-gray-700">
          <div class="h-full rounded-full" 
               :style="{ 
                 width: `${calculatePercentage(total)}%`,
                 backgroundColor: getAccountDotColor(category)
               }">
          </div>
        </div>
      </div>
    </div>
    <!-- Accounts List -->
    <div v-if="accounts.length > 0 && !props.collapsed" class="space-y-3 pr-10 max-[674px]:pr-4">
      <div 
        v-for="account in accounts" 
        :key="account.id"
        class="flex items-center pr-3 pl-[3.25rem] max-[674px]:pl-4 max-[674px]:pr-2 bg-[#E8E8E8] dark:bg-[#171717] rounded-lg hover:bg-gray-200 dark:hover:bg-gray-800 transition-colors cursor-pointer group relative"
        @click="handleRowClick(account.id)"
      >
        <!-- Account Info -->
        <div class="flex items-center gap-3 flex-1">
          <!-- Account Dot -->
          <div class="w-2 h-2 rounded-full"
               :style="{ backgroundColor: getAccountDotColor(category) }">
          </div>
          
          <!-- Account Details -->
          <div>
            <template v-if="editingAccountId === account.id">
              <div class="flex items-center gap-2" :ref="el => setEditRef(el as HTMLElement | null)">
                <input 
                  class="border border-gray-300 dark:border-gray-600 rounded px-2 py-1 w-48 font-montserrat text-sm bg-white dark:bg-[#0d0d0d] text-gray-900 dark:text-gray-100 focus:outline-none focus:ring-2 focus:ring-blue-500 dark:focus:ring-blue-400"
                  v-model="nameDraft"
                  @keydown.enter.prevent="commitRename(account)"
                  @keydown.esc.prevent="cancelRename"
                  @click.stop
                />
                <button class="text-[10px] font-montserrat text-blue-600 dark:text-blue-400 underline" @click.stop="commitRename(account)">Save</button>
                <button class="text-[10px] font-montserrat text-gray-500 dark:text-gray-400 underline" @click.stop="cancelRename">Cancel</button>
              </div>
            </template>
            <template v-else>
              <h4 class="text-[0.83rem] font-montserrat font-semibold group-hover:text-primary-600 transition-colors opacity-90 text-gray-700 dark:text-gray-300">{{ account.name }}</h4>
            </template>
          </div>
        </div>

        <!-- Account Balance (Right edge at page center, right-aligned) -->
        <div class="absolute min-[600px]:right-[calc(50%-1.25rem)] min-[475px]:max-[599px]:right-16 max-[474px]:right-12 max-[414px]:right-10 text-right">
          <!-- Primary Currency Value (larger, prominent) -->
          <div class="text-[0.83rem] font-montserrat font-semibold opacity-90 text-gray-700 dark:text-gray-300">
            <!-- Loading state for investment accounts without fiat value -->
            <div v-if="shouldShowLoadingState(account)" class="flex items-center justify-end gap-2">
              <div class="animate-spin rounded-full h-4 w-4 border-2 border-primary-600 border-t-transparent"></div>
              <span class="text-xs font-montserrat text-gray-500 dark:text-gray-400">Loading...</span>
            </div>
            <!-- Normal balance display -->
            <p v-else class="flex items-end justify-end gap-1 leading-none">
              <span v-if="getBalancePrefix(account)" class="text-[10px] font-montserrat text-gray-500 dark:text-gray-400 font-normal leading-none">
                {{ getBalancePrefix(account) }}
              </span>
              <span class="leading-none">
                {{ accountsComposable.formatCurrency(account.current_balance_fiat || 0) }}
              </span>
            </p>
          </div>
        </div>

        <!-- Account Actions -->
        <div class="flex justify-end flex-1 items-center gap-4">
          <div class="hidden min-[600px]:block w-[126px] min-[700px]:w-[168px] min-[800px]:w-[198px] min-[900px]:w-[236px] min-[1000px]:w-[253px] min-[1005px]:w-[240px] min-[1010px]:w-[232px] min-[1015px]:w-[227px] min-[1024px]:w-[227px] min-[1025px]:w-[223px] min-[1030px]:w-[227px] min-[1040px]:w-[232px] min-[1050px]:w-[236px] min-[1060px]:w-[240px] min-[1100px]:w-[261px] min-[1150px]:w-[278px] min-[1200px]:w-[295px] min-[1250px]:w-[307px] min-[1300px]:w-80 min-[1920px]:w-96 min-[2560px]:w-[576px] min-[3440px]:w-[1152px] h-1.5 rounded-full overflow-hidden bg-gray-300 dark:bg-gray-700">
            <div class="h-full rounded-full" 
                 :style="{ 
                   width: `${calculatePercentage(account.current_balance_fiat || 0)}%`,
                   backgroundColor: '#C5C5C5'
                 }">
            </div>
          </div>
          <div class="relative" :ref="el => setMenuRef(account.id, el as HTMLElement | null)">
            <button 
              @click.stop="toggleAccountActions(account.id)"
              class="p-2 rounded-full hover:bg-gray-200 dark:hover:bg-gray-700 transition-colors"
              :class="{ 'bg-gray-200 dark:bg-gray-700': activeAccountMenu === account.id }"
            >
              <svg class="w-4 h-4 text-gray-600 dark:text-gray-400" fill="currentColor" viewBox="0 0 20 20">
                <path d="M10 6a2 2 0 110-4 2 2 0 010 4zM10 12a2 2 0 110-4 2 2 0 010 4zM10 18a2 2 0 110-4 2 2 0 010 4z"/>
              </svg>
            </button>

            <!-- Actions Menu -->
            <div v-if="activeAccountMenu === account.id" 
                 class="absolute right-0 mt-2 w-48 bg-white dark:bg-gray-800 rounded-lg shadow-lg border border-gray-200 dark:border-gray-700 z-[60]"
                 @click.stop>
              <div class="py-1">
                <button 
                  @click="editAccount(account)"
                  class="block w-full text-left px-4 py-2 text-xs font-montserrat text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700"
                >
                  Edit Account
                </button>
                <button 
                  @click="updateBalance(account)"
                  class="block w-full text-left px-4 py-2 text-xs font-montserrat text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700"
                >
                  Update Balance
                </button>
                <hr class="my-1 border-gray-200 dark:border-gray-700">
                <button 
                  @click="deleteAccount(account)"
                  class="block w-full text-left px-4 py-2 text-xs font-montserrat text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-900/20"
                >
                  Delete Account
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>

    <!-- Empty State for Category -->
    <div v-else-if="!props.collapsed" class="text-center py-8 text-gray-500 dark:text-gray-400">
      <p class="text-xs font-montserrat">No {{ title.toLowerCase() }} yet</p>
    </div>
  </div>
  
  <!-- Balance Update Modal -->
  <BalanceUpdateModal 
    :account="selectedAccountForBalance" 
    :is-visible="showBalanceModal"
    @close="closeBalanceModal"
    @updated="handleBalanceUpdated"
  />

  <!-- Account Edit Modal (for screens under 1350px) -->
  <AccountModal
    v-if="showEditModal"
    :account-to-edit="accountToEdit"
    :name-only="true"
    @close="closeEditModal"
    @accountUpdated="handleAccountUpdated"
  />
</template>

<script setup lang="ts">
import { ref, onMounted, onUnmounted, computed } from 'vue'
import { useRouter } from 'vue-router'
import { useAccounts } from '@/composables/useAccounts'
import type { Account, AccountCategory } from '@/types'
import BalanceUpdateModal from './BalanceUpdateModal.vue'
import AccountModal from './AccountModal.vue'
import { useConfirm } from '@/composables/useConfirm'
import { useToastStore } from '@/stores/toast'

// Props
interface Props {
  title: string
  description?: string
  accounts: Account[]
  total: number
  category: AccountCategory
  collapsed?: boolean
  toggleCollapse?: () => void
  totalNetWorth?: number
}

const props = defineProps<Props>()
const emit = defineEmits<{
  (e: 'accountUpdated'): void
}>()

const calculatePercentage = (value: number) => {
  if (!props.totalNetWorth || props.totalNetWorth === 0) return 0
  const pct = (value / props.totalNetWorth) * 100
  return Math.min(Math.max(pct, 0), 100)
}

// Composables
const accountsComposable = useAccounts()
const router = useRouter()
const { confirm } = useConfirm()
const toast = useToastStore()

// Local state
const activeAccountMenu = ref<string | null>(null)
const editingAccountId = ref<string | null>(null)
const nameDraft = ref('')
// TODO: Add crypto images when price hub supports them
const showBalanceModal = ref(false)
const selectedAccountForBalance = ref<Account | null>(null)
const menuRefs = ref<Map<string, HTMLElement>>(new Map())
const editRef = ref<HTMLElement | null>(null)
const showEditModal = ref(false)
const accountToEdit = ref<Account | null>(null)
const windowWidth = ref(typeof window !== 'undefined' ? window.innerWidth : 1920)

const shouldShowLoadingState = (account: Account): boolean => {
  // Investment account types that need price fetching
  const investmentTypes = ['stocks', 'crypto', 'commodities', 'forex']
  const isInvestmentAccount = investmentTypes.includes(props.category)
  
  // No fiat value calculated yet (or is 0)
  const hasNoFiatValue = !account.current_balance_fiat || account.current_balance_fiat === 0
  
  // Has assets that need pricing (non-zero balance)
  const hasAssets = !!(account.current_balance && account.current_balance > 0)
  
  return isInvestmentAccount && hasNoFiatValue && hasAssets
}

const getBalancePrefix = (account: Account): string | null => {
  // On-budget and off-budget: no prefix
  if (props.category === 'on_budget' || props.category === 'off_budget_main_currency') {
    return null
  }
  
  // Stocks & ETFs: show amount (shares) and ticker
  if (props.category === 'stocks' && account.asset_symbol && account.current_balance) {
    // Format shares: 4 decimals if < 1 share, 2 decimals if >= 1 share
    const decimals = account.current_balance < 1 ? 4 : 2
    const formatted = account.current_balance.toFixed(decimals).replace(/\.?0+$/, '')
    return `${formatted} ${account.asset_symbol}`
  }
  
  // Crypto: show amount with currency code (e.g., "0.5453 ETH")
  if (props.category === 'crypto' && account.current_balance) {
    // Format with up to 8 decimal places for crypto (remove trailing zeros)
    const formatted = account.current_balance.toFixed(8).replace(/\.?0+$/, '')
    return `${formatted} ${account.currency_code}`
  }
  
  // Commodities: show amount with commodity name and unit (e.g., "123.45 Gold (g)")
  if (props.category === 'commodities' && account.current_balance && account.asset_symbol) {
    const commodityName = account.asset_symbol.charAt(0).toUpperCase() + account.asset_symbol.slice(1)
    const formatted = account.current_balance.toFixed(2)
    return `${formatted} ${commodityName} (g)`
  }
  
  // Forex: show foreign currency amount with symbol or ticker
  if (props.category === 'forex' && account.current_balance && account.currency_code) {
    const symbol = accountsComposable.getCurrencySymbol(account.currency_code)
    // Format with 2 decimal places (standard for most fiat currencies)
    const formattedAmount = account.current_balance.toFixed(2)
    
    if (symbol && symbol !== account.currency_code) {
      // Use symbol if available
      return `${symbol}${formattedAmount}`
    } else {
      // Fallback to currency code
      return `${formattedAmount} ${account.currency_code}`
    }
  }
  
  return null
}

const getAccountDotColor = (category: AccountCategory): string => {
  const colors: Record<string, string> = {
    on_budget: '#2BCBBA',
    off_budget_main_currency: '#EB3B5A',
    stocks: '#8854D0',
    crypto: '#FA8231',
    commodities: '#4b6584',
    forex: '#45AAF2',
    real_estate: '#999999',
    other: '#999999'
  }
  return colors[category] || '#999999'
}

const setMenuRef = (accountId: string, el: HTMLElement | null) => {
  if (el) {
    menuRefs.value.set(accountId, el)
  } else {
    menuRefs.value.delete(accountId)
  }
}

const setEditRef = (el: HTMLElement | null) => {
  editRef.value = el
}

const toggleAccountActions = (accountId: string) => {
  activeAccountMenu.value = activeAccountMenu.value === accountId ? null : accountId
}

const handleClickOutside = (event: MouseEvent) => {
  // Handle closing the account menu dropdown
  if (activeAccountMenu.value) {
    const menuElement = menuRefs.value.get(activeAccountMenu.value)
    if (menuElement && !menuElement.contains(event.target as Node)) {
      activeAccountMenu.value = null
    }
  }
  
  // Handle closing the edit mode
  if (editingAccountId.value !== null && editRef.value) {
    if (!editRef.value.contains(event.target as Node)) {
      cancelRename()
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

// Check if screen is under 1350px
const isSmallScreen = computed(() => windowWidth.value < 1350)

// Update window width on resize
const handleResize = () => {
  windowWidth.value = window.innerWidth
}

// Account Actions
const editAccount = (account: Account) => {
  activeAccountMenu.value = null
  
  // Use modal for screens under 1350px, inline editing for larger screens
  if (isSmallScreen.value) {
    accountToEdit.value = account
    showEditModal.value = true
  } else {
    editingAccountId.value = account.id
    nameDraft.value = account.name
  }
}

const closeEditModal = () => {
  showEditModal.value = false
  accountToEdit.value = null
}

const handleAccountUpdated = () => {
  closeEditModal()
  emit('accountUpdated')
}

const cancelRename = () => {
  editingAccountId.value = null
  nameDraft.value = ''
}

const commitRename = async (account: Account) => {
  const trimmed = (nameDraft.value || '').trim()
  if (!trimmed) { cancelRename(); return }
  if (trimmed === account.name) { cancelRename(); return }
  // Fire-and-forget update; optimistic state already applied in store
  const priorName = account.name
  cancelRename()
  const result = await accountsComposable.updateAccount(account.id, { name: trimmed })
  const error = result?.error
  if (error) {
    // Revert local name if the update failed (store rolls back too)
    account.name = priorName
    toast.error(error)
  }
}

const updateBalance = (account: Account) => {
  activeAccountMenu.value = null
  selectedAccountForBalance.value = account
  showBalanceModal.value = true
}

const closeBalanceModal = () => {
  showBalanceModal.value = false
  selectedAccountForBalance.value = null
}

const handleBalanceUpdated = () => {
  // The modal will close itself, we just need to emit a refresh event
  // This will trigger the parent component to refresh account data
  emit('accountUpdated')
}

const deleteAccount = async (account: Account) => {
  activeAccountMenu.value = null
  const confirmed = await confirm(`Are you sure you want to delete "${account.name}"? This action cannot be undone.`, {
    title: 'Delete Account',
    confirmText: 'Delete',
    cancelText: 'Cancel',
    variant: 'danger'
  })
  
  if (confirmed) {
    const result = await accountsComposable.deleteAccount(account.id)
    if (result?.error) {
      toast.error(result.error)
      return
    }
    toast.success('Account deleted')
    // Optimistic state is already updated; totals recompute reactively
  }
}

const navigateToTransactions = (accountId: string) => {
  router.push({ name: 'transactions-account', params: { accountId } })
}

const handleRowClick = (accountId: string) => {
  if (editingAccountId.value) return
  navigateToTransactions(accountId)
}


// TODO: Load crypto images via price hub when it supports image URLs
// For now, we'll use emoji icons to avoid CORS errors from direct API calls
// @ts-expect-error unused
const loadCryptoImages = async () => {
  // Removed direct API calls to comply with price hub rule
  // Crypto images will be added to price hub in the future
}
</script> 