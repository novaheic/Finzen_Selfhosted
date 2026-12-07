import { defineStore } from 'pinia'
import { ref, computed } from 'vue'
import { supabase } from '@/supabase/client'
import { supabaseRequest } from '@/supabase/request'
import { StockService } from '@/services/stockService'
import { useDemoMode } from '@/composables/useDemoMode'
import { currencyService } from '@/services/currencyService'
import CryptoService from '@/services/cryptoService'
import CommodityService from '@/services/commodityService'
import { fetchPriceHub } from '@/services/priceHub'
import { appCacheGet, appCacheSet } from '@/utils/appCache'
import { useMetadataStore } from '@/stores/metadata'
import { TIME } from '@/constants'
import { encryption, type EncryptableField } from '@/utils/encryption'
import type { RealtimeChannel } from '@supabase/supabase-js'
import type {
  Account,
  CreateAccountInput,
  AccountType,
  Currency,
  AccountCategory
} from '@/types'

interface AccountsSnapshot {
  accounts: Account[]
  accountTypes: AccountType[]
  currencies: Currency[]
  userPrimaryCurrency: string
  timestamp: number
}

const ACCOUNTS_SNAPSHOT_KEY = 'accounts:v1'
let accountsSnapshotCache: AccountsSnapshot | null = null
let accountsSnapshotLoaded = false
let accountsSnapshotPromise: Promise<void> | null = null

export const loadAccountsSnapshot = async (): Promise<AccountsSnapshot | null> => {
  if (accountsSnapshotLoaded) return accountsSnapshotCache
  if (!accountsSnapshotPromise) {
    accountsSnapshotPromise = (async () => {
      try {
        accountsSnapshotCache = await appCacheGet<AccountsSnapshot>(ACCOUNTS_SNAPSHOT_KEY)
      } catch {
        accountsSnapshotCache = null
      } finally {
        accountsSnapshotLoaded = true
        accountsSnapshotPromise = null
      }
    })()
  }
  await accountsSnapshotPromise
  return accountsSnapshotCache
}

export const useAccountsStore = defineStore('accounts', () => {
  // State
  const accounts = ref<Account[]>([])
  const accountTypes = ref<AccountType[]>([])
  const currencies = ref<Currency[]>([])
  const userPrimaryCurrency = ref('USD')
  const loading = ref(false)
  const error = ref<string | null>(null)
  const pricesRefreshing = ref(false)
  const initialized = ref(false)
  
  // Track when we last attempted to refresh prices for each asset class
  // This is updated whenever we check for prices, even if no new prices come in
  const lastPriceRefreshAttempt = ref<{
    crypto: number | null
    stocks: number | null
    commodities: number | null
    forex: number | null
  }>({
    crypto: null,
    stocks: null,
    commodities: null,
    forex: null
  })
  let initInFlight: Promise<void> | null = null

  // Supabase Realtime subscription for cross-device sync
  let realtimeChannel: RealtimeChannel | null = null
  let currentUserId: string | null = null
  let realtimeRetryTimerId: ReturnType<typeof setTimeout> | null = null
  const REALTIME_RETRY_INITIAL_MS = 2000
  const REALTIME_RETRY_MAX_MS = 30000
  let realtimeRetryBackoffMs = REALTIME_RETRY_INITIAL_MS

  const SNAPSHOT_TTL = TIME.DAY
  const SNAPSHOT_FRESH_TTL = TIME.FIVE_MINUTES
  let snapshotHydrated = false
  let snapshotPersistTimer: number | null = null

  const persistSnapshot = () => {
    if (typeof window === 'undefined') return
    const payload: AccountsSnapshot = {
      accounts: accounts.value.map(account => ({ ...account })),
      accountTypes: accountTypes.value.map(type => ({ ...type })),
      currencies: currencies.value.map(currency => ({ ...currency })),
      userPrimaryCurrency: userPrimaryCurrency.value || 'USD',
      timestamp: Date.now()
    }
    accountsSnapshotCache = payload
    accountsSnapshotLoaded = true
    void appCacheSet(ACCOUNTS_SNAPSHOT_KEY, payload)
  }

  const schedulePersistSnapshot = () => {
    if (typeof window === 'undefined') return
    if (snapshotPersistTimer !== null) window.clearTimeout(snapshotPersistTimer)
    snapshotPersistTimer = window.setTimeout(() => {
      snapshotPersistTimer = null
      persistSnapshot()
    }, 250)
  }

  const hydrateFromSnapshot = async () => {
    if (snapshotHydrated) return
    const snapshot = await loadAccountsSnapshot()
    snapshotHydrated = true
    if (!snapshot) return
    const age = Date.now() - (snapshot.timestamp || 0)
    if (age > SNAPSHOT_TTL) return
    
    // CRITICAL: Decrypt accounts after loading from cache
    // Cached accounts have encrypted balances that must be decrypted before use
    const cachedAccounts = Array.isArray(snapshot.accounts) ? snapshot.accounts.slice() : []
    const decryptedAccounts = await decryptAccounts(cachedAccounts)
    accounts.value = decryptedAccounts
    
    if (Array.isArray(snapshot.accountTypes) && snapshot.accountTypes.length > 0) {
      accountTypes.value = snapshot.accountTypes.slice()
    }
    if (Array.isArray(snapshot.currencies) && snapshot.currencies.length > 0) {
      currencies.value = snapshot.currencies.slice()
    }
    if (snapshot.userPrimaryCurrency) {
      userPrimaryCurrency.value = snapshot.userPrimaryCurrency
    }
  }

  void hydrateFromSnapshot()

  // Supabase Realtime subscription for cross-device account sync
  const subscribeToAccountChanges = async (userId: string) => {
    // Don't subscribe if already subscribed for this user
    if (realtimeChannel && currentUserId === userId) return

    // Clean up any existing subscription
    await unsubscribeFromAccountChanges()

    currentUserId = userId

    realtimeChannel = supabase
      .channel(`accounts:${userId}`)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'accounts',
          filter: `user_id=eq.${userId}`
        },
        async (payload) => {
          const newAccount = payload.new as Account
          // Only add if not already in local state (avoid duplicates from optimistic updates)
          const exists = accounts.value.some(a => a.id === newAccount.id)
          if (!exists && newAccount.is_active) {
            // Decrypt before adding to local state
            const decrypted = await decryptAccounts([newAccount])
            // Double-check after async decrypt to prevent race condition
            // (another handler or optimistic update may have added it while decrypting)
            const stillMissing = !accounts.value.some(a => a.id === newAccount.id)
            if (stillMissing) {
              accounts.value.push(decrypted[0])
              schedulePersistSnapshot()
            }
          }
        }
      )
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'accounts',
          filter: `user_id=eq.${userId}`
        },
        async (payload) => {
          const updatedAccount = payload.new as Account
          const idx = accounts.value.findIndex(a => a.id === updatedAccount.id)
          if (idx >= 0) {
            // If account was deactivated (soft delete), remove it
            if (!updatedAccount.is_active) {
              accounts.value.splice(idx, 1)
            } else {
              // Decrypt before updating local state
              const decrypted = await decryptAccounts([updatedAccount])
              Object.assign(accounts.value[idx], decrypted[0])
            }
            schedulePersistSnapshot()
          } else if (updatedAccount.is_active) {
            // Account was reactivated or is new to this device - decrypt first
            const decrypted = await decryptAccounts([updatedAccount])
            accounts.value.push(decrypted[0])
            schedulePersistSnapshot()
          }
        }
      )
      .on(
        'postgres_changes',
        {
          event: 'DELETE',
          schema: 'public',
          table: 'accounts',
          filter: `user_id=eq.${userId}`
        },
        (payload) => {
          const deletedId = (payload.old as { id: string }).id
          const idx = accounts.value.findIndex(a => a.id === deletedId)
          if (idx >= 0) {
            accounts.value.splice(idx, 1)
            schedulePersistSnapshot()
          }
        }
      )
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') {
          realtimeRetryBackoffMs = REALTIME_RETRY_INITIAL_MS
          console.debug('[Accounts] Realtime subscription active for cross-device sync')
        } else if (status === 'CHANNEL_ERROR') {
          const channelToRemove = realtimeChannel
          realtimeChannel = null
          if (realtimeRetryTimerId !== null) {
            clearTimeout(realtimeRetryTimerId)
            realtimeRetryTimerId = null
          }
          if (channelToRemove) {
            supabase.removeChannel(channelToRemove).catch(() => {})
          }
          const delayMs = realtimeRetryBackoffMs
          realtimeRetryBackoffMs = Math.min(realtimeRetryBackoffMs * 2, REALTIME_RETRY_MAX_MS)
          console.warn(`[Accounts] Realtime subscription error - resubscribing in ${delayMs}ms`)
          realtimeRetryTimerId = setTimeout(() => {
            realtimeRetryTimerId = null
            if (currentUserId === userId) {
              void subscribeToAccountChanges(userId)
            }
          }, delayMs)
        }
      })
  }

  const unsubscribeFromAccountChanges = async () => {
    if (realtimeRetryTimerId !== null) {
      clearTimeout(realtimeRetryTimerId)
      realtimeRetryTimerId = null
    }
    realtimeRetryBackoffMs = REALTIME_RETRY_INITIAL_MS
    if (realtimeChannel) {
      try {
        await supabase.removeChannel(realtimeChannel)
      } catch (err) {
        console.warn('[Accounts] Failed to remove realtime channel:', err)
      }
      realtimeChannel = null
      currentUserId = null
    }
  }

  // Computed
  const accountsByCategory = computed(() => {
    const grouped: Record<AccountCategory, Account[]> = {
      on_budget: [],
      off_budget_main_currency: [],
      stocks: [],
      crypto: [],
      commodities: [],
      real_estate: [],
      forex: [],
      other: []
    }

    accounts.value.forEach(account => {
      const accountType = accountTypes.value.find(t => t.id === account.account_type_id)
      if (accountType) {
        grouped[accountType.category].push(account)
      }
    })

    return grouped
  })

  const totalNetWorth = computed(() => {
    return accounts.value.reduce((total, account) => {
      return total + (account.current_balance_fiat || 0)
    }, 0)
  })

  const onBudgetTotal = computed(() => {
    return accountsByCategory.value.on_budget.reduce((total, account) => {
      return total + (account.current_balance_fiat || 0)
    }, 0)
  })

  const offBudgetTotal = computed(() => {
    const categories: AccountCategory[] = [
      'off_budget_main_currency', 'stocks', 'crypto', 'commodities', 
      'real_estate', 'forex', 'other'
    ]
    
    return categories.reduce((total, category) => {
      return total + accountsByCategory.value[category].reduce((catTotal, account) => {
        const balance = account.current_balance_fiat || 0
        // Only include positive balances (negative balances are shown as debts separately)
        return catTotal + (balance > 0 ? balance : 0)
      }, 0)
    }, 0)
  })

  // Helper: Decrypt account fields
  const decryptAccounts = async (rows: Account[]): Promise<Account[]> => {
    if (rows.length === 0) {
      return rows
    }

    try {
      const { useAuthStore } = await import('@/stores/auth')
      const userId = useAuthStore().user?.id
      if (!userId) {
        return rows
      }

      const fieldsToDecrypt: EncryptableField[] = ['current_balance', 'current_balance_fiat', 'account_name']
      const decrypted = await encryption.decryptBatch(rows as unknown as Record<string, unknown>[], fieldsToDecrypt, userId) as unknown as Account[]
      return decrypted
    } catch (e) {
      console.error('[Encryption] Failed to decrypt accounts, falling back to plaintext:', e)
      return rows // Fall back to plaintext on error
    }
  }

  // Actions
  const fetchAccounts = async () => {
    try {
      const data = await supabaseRequest<any>(
        client => client
          .from('accounts')
          .select('id, user_id, account_type_id, name_encrypted, name_hash, current_balance_encrypted, current_balance_fiat_encrypted, currency_code, asset_symbol, asset_name, is_active, created_at, updated_at')
          .eq('is_active', true)
          .order('created_at', { ascending: true }),
        { context: 'accounts.fetchAccounts', retries: 1 }
      ) as Account[] | null

      // Decrypt accounts
      const decrypted = await decryptAccounts(data || [])
      accounts.value = decrypted
      schedulePersistSnapshot()
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : 'Failed to fetch accounts'
      console.error('Error fetching accounts:', err)
      throw new Error(errorMessage)
    }
  }

  const fetchAccountTypes = async () => {
    try {
      // Track if this is the first load (accountTypes was empty)
      const wasEmpty = accountTypes.value.length === 0
      
      // Use centralized metadata cache instead of local sessionStorage
      const { useMetadataStore } = await import('@/stores/metadata')
      const metadataStore = useMetadataStore()
      accountTypes.value = await metadataStore.getAccountTypes()
      schedulePersistSnapshot()

      // CRITICAL FIX: If accountTypes was empty and now populated, invalidate realtime cache
      // UNLESS we already have cached data from sessionStorage (page reload scenario)
      // This ensures any cached chart data computed without account types is recalculated
      // but preserves valid cache on page reload
      if (wasEmpty && accountTypes.value.length > 0) {
        try {
          const { useRealtimeStore } = await import('@/stores/realtime')
          const realtimeStore = useRealtimeStore()

          // Check if we have cached data from sessionStorage hydration
          // If we do, don't invalidate - it's valid and was computed with account types
          const hasHydratedCache = realtimeStore.hasRangeData('1D') || realtimeStore.hasRangeData('1Y')

          if (!hasHydratedCache) {
            // First ever load or cache was empty - invalidate to force recomputation with account types
            realtimeStore.invalidateCache()
          }
        } catch (err) {
          console.warn('[Accounts] Failed to invalidate realtime cache:', err)
        }
      }
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : 'Failed to fetch account types'
      console.error('Error fetching account types:', err)
      throw new Error(errorMessage)
    }
  }

  const fetchCurrencies = async () => {
    try {
      // Use centralized metadata cache instead of local sessionStorage
      const { useMetadataStore } = await import('@/stores/metadata')
      const metadataStore = useMetadataStore()
      currencies.value = await metadataStore.getCurrencies()
      schedulePersistSnapshot()
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : 'Failed to fetch currencies'
      console.error('Error fetching currencies:', err)
      throw new Error(errorMessage)
    }
  }

  const createAccount = async (accountInput: CreateAccountInput) => {
    const { guardWrite } = useDemoMode()
    if (guardWrite()) return

    try {
      // Invalidate metadata cache since we're adding an account
      const { useMetadataStore } = await import('@/stores/metadata')
      useMetadataStore().invalidateFirstAccountDate()

      // Check if user is authenticated
      const { useAuthStore } = await import('@/stores/auth')
      const a = useAuthStore()
      if (a.loading) { try { /* wait for initial */ await (a as any).$patch ? Promise.resolve() : Promise.resolve() } catch {} }
      const user = a.user
      const userError = null
      if (userError || !user) {
        throw new Error('User not authenticated')
      }

      // Ensure user profile exists in public.users table
      try {
        await supabaseRequest(
          client => client
            .from('users')
            .select('id')
            .eq('id', user.id)
            .single(),
          { context: 'accounts.createAccount.ensureUser', retries: 1 }
        )
      } catch (userProfileError: any) {
        if (userProfileError?.code === 'PGRST116') {
          // User profile doesn't exist, create it
          await supabaseRequest(
            client => client
              .from('users')
              .insert({
                id: user.id,
                email: user.email || '',
                primary_currency: 'USD',
                timezone: 'UTC',
                settings: {}
              }),
            { context: 'accounts.createAccount.createUser', retries: 1 }
          )
        } else {
          throw userProfileError
        }
      }

      // Prepare account data
      const accountData: Record<string, unknown> = {
        user_id: user.id, // This was missing! Required for RLS policy
        account_type_id: accountInput.account_type_id,
        currency_code: accountInput.currency_code,
        asset_symbol: accountInput.asset_symbol || null,
        is_active: true
      }

      // Always encrypt - plaintext columns have been dropped
      if (user.id) {
        try {
          const key = await encryption.getUserKey(user.id)
          accountData.name_encrypted = await encryption.encrypt(accountInput.name, key)
          accountData.name_hash = await encryption.computeNameHash(accountInput.name, user.id)
          
          // Encrypt balances (start at 0)
          accountData.current_balance_encrypted = await encryption.encrypt('0', key)
          accountData.current_balance_fiat_encrypted = await encryption.encrypt('0', key)
        } catch (encErr) {
          console.error('[Encryption] Failed to encrypt account data:', encErr)
          throw new Error('Encryption is required but failed')
        }
      }

      const data = await supabaseRequest<Account>(
        client => client
          .from('accounts')
          .insert([accountData])
          .select(`
            *,
            account_type:account_types!inner(*)
          `)
          .single(),
        { context: 'accounts.createAccount.insert', retries: 1 }
      )

      // Optimistically add to local state (decrypt first)
      if (data) {
        const decrypted = await decryptAccounts([data])
        accounts.value.push(decrypted[0])
        schedulePersistSnapshot()
      }

      // If initial_balance provided, create a starting balance transaction appropriate to the account category
      try {
        const created = data as any
        const initial = Number(accountInput.initial_balance || 0)
        if (created && initial !== 0) {
          // Determine category reliably: prefer joined account_type, then fall back by id mapping
          const resolveCategory = (id: string, joined?: { category?: string } | null): AccountCategory | null => {
            if (joined?.category) return joined.category as AccountCategory
            // Try lookup from loaded accountTypes in store
            const t = accountTypes.value.find(t => t.id === id)
            if (t?.category) return t.category as AccountCategory
            // Fallback map for common ids
            const onBudgetIds = new Set(['on_budget', 'cash', 'checking', 'credit_card'])
            const offBudgetIds = new Set(['off_budget', 'savings'])
            if (onBudgetIds.has(id)) return 'on_budget'
            if (offBudgetIds.has(id)) return 'off_budget_main_currency'
            const investmentIds: Array<{ id: string; cat: AccountCategory }> = [
              { id: 'stocks', cat: 'stocks' },
              { id: 'crypto', cat: 'crypto' },
              { id: 'commodities', cat: 'commodities' },
              { id: 'real_estate', cat: 'real_estate' },
              { id: 'forex', cat: 'forex' },
              { id: 'other', cat: 'other' }
            ]
            const found = investmentIds.find(x => x.id === id)
            return found ? found.cat : null
          }

          const category = resolveCategory(created.account_type_id, created.account_type || null)
          if (category === 'on_budget') {
            const isPositive = initial > 0
            const txPayload = {
              transaction_type: isPositive ? 'inflow' : 'outflow',
              from_account_id: created.id,
              to_account_id: null,
              amount: isPositive ? 0 : Math.abs(initial),
              currency_code: created.currency_code,
              fiat_amount: isPositive ? Math.abs(initial) : 0,
              date: new Date(created.created_at || new Date()).toISOString().slice(0,10),
              payee: 'Starting Balance',
              is_starred: false,
              is_cleared: true
            }
            try {
              const { useTransactionsStore } = await import('@/stores/transactions')
              const tStore = useTransactionsStore()
              await tStore.addTransaction(txPayload as any)
            } catch (txErr) {
              console.warn('Starting balance insert via store failed (on-budget), falling back:', txErr)
              await refreshAccountBalance(created.id, initial, initial)
            }
          } else if (category === 'off_budget_main_currency') {
            // Off-budget accounts are also in the user's primary currency and should seed a starting balance transaction
            const isPositive = initial > 0
            const txPayload = {
              transaction_type: isPositive ? 'inflow' : 'outflow',
              from_account_id: created.id,
              to_account_id: null,
              amount: isPositive ? 0 : Math.abs(initial),
              currency_code: created.currency_code,
              fiat_amount: isPositive ? Math.abs(initial) : 0,
              date: new Date(created.created_at || new Date()).toISOString().slice(0,10),
              payee: 'Starting Balance',
              is_starred: false,
              is_cleared: true
            }
            try {
              const { useTransactionsStore } = await import('@/stores/transactions')
              const tStore = useTransactionsStore()
              await tStore.addTransaction(txPayload as any)
            } catch (txErr) {
              console.warn('Starting balance insert via store failed (off-budget), falling back:', txErr)
              await refreshAccountBalance(created.id, initial, initial)
            }
          } else if (category && ['stocks','crypto','commodities','forex'].includes(category)) {
            // Investment and forex accounts: create an inflow of native units with fiat valuation
            const userCurrency = userPrimaryCurrency.value || 'USD'

            // Compute unit price in user's primary currency
            let unitPriceInPrimary = 0
            try {
              if (category === 'stocks' && created.asset_symbol) {
                // Try hub first, then fallback service
                const hub = await fetchPriceHub({ stockSymbols: [created.asset_symbol], mode: 'manual' })
                if (hub?.stocks?.[created.asset_symbol]?.price) {
                  const p = hub.stocks[created.asset_symbol]
                  try {
                    unitPriceInPrimary = await currencyService.convertCurrency(p.price, p.currency || 'USD', userCurrency)
                  } catch (convErr) {
                    console.warn('Stock conversion failed, using native price:', convErr)
                    unitPriceInPrimary = p.price
                  }
                } else {
                  const q = await StockService.getCurrentPrice(created.asset_symbol)
                  if (q?.price) {
                    try {
                      unitPriceInPrimary = await currencyService.convertCurrency(q.price, q.currency || 'USD', userCurrency)
                    } catch (convErr) {
                      console.warn('Stock conversion failed, using native price:', convErr)
                      unitPriceInPrimary = q.price
                    }
                  }
                }
              } else if (category === 'crypto' && created.asset_symbol) {
                const hub = await fetchPriceHub({ cryptoIds: [created.asset_symbol], mode: 'manual' })
                let priceUSD: number | null = hub?.crypto?.[created.asset_symbol]?.price || null
                if (priceUSD == null) {
                  const p = await CryptoService.getCryptoPrice(created.asset_symbol)
                  priceUSD = p?.current_price ?? null
                }
                if (priceUSD != null) {
                  try {
                    unitPriceInPrimary = await currencyService.convertCurrency(priceUSD, 'USD', userCurrency)
                  } catch (convErr) {
                    console.warn('Crypto conversion failed, using USD price:', convErr)
                    unitPriceInPrimary = priceUSD
                  }
                }
              } else if (category === 'commodities' && created.currency_code) {
                // Metals tracked in grams; fetch USD/oz, convert to primary, then per gram
                const hub = await fetchPriceHub({ metalSymbols: [created.currency_code], mode: 'manual' })
                let pricePerOzUSD: number | null = hub?.metals?.[created.currency_code]?.pricePerOz || null
                if (pricePerOzUSD == null) pricePerOzUSD = await CommodityService.getMetalPrice(created.currency_code)
                if (pricePerOzUSD != null) {
                  let perOzPrimary = pricePerOzUSD
                  try {
                    perOzPrimary = await currencyService.convertCurrency(pricePerOzUSD, 'USD', userCurrency)
                  } catch (convErr) {
                    console.warn('Commodity conversion failed, using USD price/oz:', convErr)
                  }
                  const GRAMS_PER_TROY_OUNCE = 31.1035
                  unitPriceInPrimary = perOzPrimary / GRAMS_PER_TROY_OUNCE
                }
              } else if (category === 'forex' && created.currency_code) {
                // 1 unit of foreign currency in primary currency
                try {
                  unitPriceInPrimary = await currencyService.convertCurrency(1, created.currency_code, userCurrency)
                } catch (convErr) {
                  console.warn('FX conversion failed, defaulting unit price to 1 (native):', convErr)
                  unitPriceInPrimary = 1
                }
              }
            } catch (e) {
              console.warn('Failed to compute unit price for starting balance:', e)
            }

            // Compute fiat valuation; if price unavailable, fall back to 0 to avoid misleading values
            const fiatValue = unitPriceInPrimary > 0 ? Number((initial * unitPriceInPrimary).toFixed(2)) : 0

            // Insert inflow transaction capturing native units and fiat value
            const txPayload: any = {
              transaction_type: 'inflow',
              from_account_id: created.id,
              to_account_id: null,
              amount: 0, // no fiat outflow side
              currency_code: userCurrency,
              fiat_amount: fiatValue,
              asset_quantity: Math.abs(initial),
              asset_price: unitPriceInPrimary || null,
              asset_symbol: created.asset_symbol || null,
              date: new Date(created.created_at || new Date()).toISOString().slice(0,10),
              payee: 'Starting Balance',
              is_starred: false,
              is_cleared: true
            }
            let createdTransaction: any = null
            try {
              const { useTransactionsStore } = await import('@/stores/transactions')
              const tStore = useTransactionsStore()
              createdTransaction = await tStore.addTransaction(txPayload as any)
            } catch (txErr) {
              console.warn('Starting balance insert via store failed (investment), falling back:', txErr)
              await refreshAccountBalance(created.id, initial, fiatValue)
            }

            // Reflect the new native and fiat balances locally
            await refreshAccountBalance(created.id, initial, fiatValue)

            // Only refetch price if initial fetch failed (unitPriceInPrimary was 0)
            // This avoids a redundant API call that was adding 2-3 seconds to account creation
            if (!unitPriceInPrimary || unitPriceInPrimary === 0) {
              try {
                const updated = getAccountById(created.id)
                if (updated) await refreshAccountFiatValue(updated)

                // Re-fetch account to get the updated fiat value and fix transaction
                const refreshedAccount = getAccountById(created.id)
                if (createdTransaction && refreshedAccount && initial > 0) {
                  const correctFiatAmount = refreshedAccount.current_balance_fiat || 0
                  const correctAssetPrice = correctFiatAmount / initial

                  if (correctFiatAmount > 0) {
                    const { useTransactionsStore } = await import('@/stores/transactions')
                    const tStore = useTransactionsStore()
                    await tStore.updateTransaction(createdTransaction.id, {
                      fiat_amount: correctFiatAmount,
                      asset_price: correctAssetPrice
                    })
                  }
                }
              } catch (e) {
                console.warn('Post-insert fiat refresh failed:', e)
              }
            }
          }
        }
      } catch (seedError) {
        console.warn('Failed to create starting balance inflow:', seedError)
      }

      return { data, error: null }
    } catch (err) {
      let errorMessage = 'Failed to create account'
      
      if (err instanceof Error) {
        if (err.message === 'User not authenticated') {
          errorMessage = 'Please log in to create an account'
        } else if (err.message === 'Failed to create user profile') {
          errorMessage = 'Unable to set up your profile. Please try logging out and back in.'
        } else if (err.message.includes('duplicate key')) {
          errorMessage = 'An account with this name already exists'
        } else {
          errorMessage = err.message
        }
      }
      
      return { data: null, error: errorMessage }
    } finally {
    }
  }

  const updateAccount = async (accountId: string, updates: Partial<Account>) => {
    const { guardWrite } = useDemoMode()
    if (guardWrite()) return

    try {
      error.value = null

      // Find the account to update for optimistic update
      const accountIndex = accounts.value.findIndex(a => a.id === accountId)
      const originalAccount = accountIndex >= 0 ? { ...accounts.value[accountIndex] } : null

      // Optimistic update (preserve object identity for smooth UI)
      if (accountIndex >= 0) {
        Object.assign(accounts.value[accountIndex], updates)
        schedulePersistSnapshot()
      }

      // Build minimal payload with only provided fields
      const payload: any = { updated_at: new Date().toISOString() }
      if (Object.prototype.hasOwnProperty.call(updates, 'name')) payload.name = updates.name
      if (Object.prototype.hasOwnProperty.call(updates, 'currency_code')) payload.currency_code = updates.currency_code
      if (Object.prototype.hasOwnProperty.call(updates, 'asset_symbol')) payload.asset_symbol = updates.asset_symbol
      if (Object.prototype.hasOwnProperty.call(updates, 'current_balance')) payload.current_balance = updates.current_balance
      if (Object.prototype.hasOwnProperty.call(updates, 'current_balance_fiat')) payload.current_balance_fiat = updates.current_balance_fiat
      if (Object.prototype.hasOwnProperty.call(updates, 'is_active')) payload.is_active = updates.is_active

      // Always encrypt name if being updated
      if (payload.name !== undefined) {
        try {
          const { useAuthStore } = await import('@/stores/auth')
          const userId = useAuthStore().user?.id
          if (userId) {
            const key = await encryption.getUserKey(userId)
            payload.name_encrypted = await encryption.encrypt(payload.name, key)
            payload.name_hash = await encryption.computeNameHash(payload.name, userId)
            delete payload.name  // Remove plaintext - column has been dropped
          }
        } catch (encErr) {
          console.error('[Encryption] Failed to encrypt account name on update:', encErr)
          throw new Error('Encryption is required but failed')
        }
      }

      // Encrypt balance fields if being updated
      if (payload.current_balance !== undefined || payload.current_balance_fiat !== undefined) {
        try {
          const { useAuthStore } = await import('@/stores/auth')
          const userId = useAuthStore().user?.id
          if (userId) {
            const key = await encryption.getUserKey(userId)
            if (payload.current_balance !== undefined) {
              payload.current_balance_encrypted = await encryption.encrypt(String(payload.current_balance), key)
              delete payload.current_balance
            }
            if (payload.current_balance_fiat !== undefined) {
              payload.current_balance_fiat_encrypted = await encryption.encrypt(String(payload.current_balance_fiat), key)
              delete payload.current_balance_fiat
            }
          }
        } catch (encErr) {
          console.error('[Encryption] Failed to encrypt account balance on update:', encErr)
          throw new Error('Encryption is required but failed')
        }
      }

      try {
        await supabaseRequest(
          client => client
            .from('accounts')
            .update(payload)
            .eq('id', accountId),
          { context: 'accounts.updateAccount', retries: 1 }
        )
      } catch (updateError) {
        // Rollback optimistic update in-place
        if (originalAccount && accountIndex >= 0) {
          Object.keys(accounts.value[accountIndex]).forEach((k) => {
            // @ts-ignore
            accounts.value[accountIndex][k] = (originalAccount as any)[k]
          })
        }
        throw updateError
      }

      // No need to patch with server response; we keep optimistic state for smooth UX
      // Server authoritative fields like updated_at already applied locally

      // Invalidate realtime cache if balance changed
      if (Object.prototype.hasOwnProperty.call(updates, 'current_balance') ||
          Object.prototype.hasOwnProperty.call(updates, 'current_balance_fiat')) {
        const { useRealtimeStore } = await import('@/stores/realtime')
        // Balance updates affect current values - invalidate all ranges
        useRealtimeStore().invalidateCache()
      }

      return { data: accounts.value[accountIndex], error: null }
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : 'Failed to update account'
      error.value = errorMessage
      console.error('Error updating account:', err)
      return { data: null, error: errorMessage }
    } finally {
      // No global loading toggle here to avoid UI flicker during small updates
    }
  }

  const deleteAccount = async (accountId: string) => {
    const { guardWrite } = useDemoMode()
    if (guardWrite()) return

    try {
      error.value = null

      // Invalidate metadata cache since we're deleting an account
      const { useMetadataStore } = await import('@/stores/metadata')
      useMetadataStore().invalidateFirstAccountDate()

      // Store original account for potential rollback
      const accountIndex = accounts.value.findIndex(a => a.id === accountId)
      const originalAccount = accountIndex >= 0 ? accounts.value[accountIndex] : null

      // Optimistic removal
      if (accountIndex >= 0) {
        accounts.value.splice(accountIndex, 1)
        schedulePersistSnapshot()
      }

      // Soft delete by setting is_active to false
      try {
        await supabaseRequest(
          client => client
            .from('accounts')
            .update({ 
              is_active: false,
              updated_at: new Date().toISOString()
            })
            .eq('id', accountId),
          { context: 'accounts.deleteAccount', retries: 1 }
        )
      } catch (deleteError) {
        // Rollback optimistic removal
        if (originalAccount && accountIndex >= 0) {
          accounts.value.splice(accountIndex, 0, originalAccount)
        }
        throw deleteError
      }

      return { error: null }
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : 'Failed to delete account'
      error.value = errorMessage
      console.error('Error deleting account:', err)
      return { error: errorMessage }
    } finally {
      // No global loading toggle here to avoid UI flicker during small updates
    }
  }

  const getAccountById = (accountId: string) => {
    return accounts.value.find(account => account.id === accountId)
  }

  const getAccountsByType = (accountTypeId: string) => {
    return accounts.value.filter(account => account.account_type_id === accountTypeId)
  }

  // Debounced, thresholded persistence queue for balance updates
  const pendingBalanceUpdates = new Map<string, { current_balance: number; current_balance_fiat: number }>()
  let persistTimer: number | null = null
  const MIN_DELTA_EUR = 0.01

  const flushBalanceUpdates = async () => {
    const payload: Array<{ id: string; current_balance: number; current_balance_fiat: number; updated_at: string }> = []
    pendingBalanceUpdates.forEach((vals, id) => {
      payload.push({ id, current_balance: vals.current_balance, current_balance_fiat: vals.current_balance_fiat, updated_at: new Date().toISOString() })
    })
    pendingBalanceUpdates.clear()
    if (payload.length === 0) return

    // Get current user ID for encryption (always required)
    const { useAuthStore } = await import('@/stores/auth')
    const userId = useAuthStore().user?.id || null

    // Use per-row UPDATEs to satisfy RLS (avoid INSERT path of UPSERT)
    const results = await Promise.all(payload.map(async (row) => {
      try {
        // Always encrypt - plaintext columns have been dropped
        const updatePayload: any = {
          current_balance: row.current_balance,  // Temporary for encryption
          current_balance_fiat: row.current_balance_fiat,  // Temporary for encryption
          updated_at: row.updated_at
        }

        if (userId) {
          try {
            const fieldsToEncrypt: EncryptableField[] = ['current_balance', 'current_balance_fiat']
            const encrypted = await encryption.encryptRecord(updatePayload, fieldsToEncrypt, userId)
            
            // Only include encrypted fields if they're not null (to avoid overwriting existing data with NULL)
            if (encrypted.current_balance_encrypted !== null) {
              updatePayload.current_balance_encrypted = encrypted.current_balance_encrypted
            }
            if (encrypted.current_balance_fiat_encrypted !== null) {
              updatePayload.current_balance_fiat_encrypted = encrypted.current_balance_fiat_encrypted
            }
            
            // Remove plaintext - columns have been dropped
            delete updatePayload.current_balance
            delete updatePayload.current_balance_fiat
          } catch (e) {
            console.error('[Encryption] Failed to encrypt account balance:', e)
            throw new Error('Encryption is required but failed')
          }
        }

        await supabaseRequest(
          client => client
            .from('accounts')
            .update(updatePayload)
            .eq('id', row.id),
          { context: 'accounts.flushBalanceUpdates', retries: 1 }
        )
        return { id: row.id, error: null as any }
      } catch (error) {
        return { id: row.id, error }
      }
    }))
    const failed = results.find(r => r.error)
    if (failed?.error) {
      console.warn('Balance update failed:', failed.error)
    }
    // Update local state from payload (best-effort)
    for (const row of payload) {
      const idx = accounts.value.findIndex(a => a.id === row.id)
      if (idx >= 0) {
        accounts.value[idx].current_balance = row.current_balance
        accounts.value[idx].current_balance_fiat = row.current_balance_fiat
        accounts.value[idx].updated_at = row.updated_at as any
      }
    }
    schedulePersistSnapshot()
  }

  const refreshAccountBalance = async (accountId: string, newBalance: number, newFiatBalance?: number) => {
    try {
      const idx = accounts.value.findIndex(a => a.id === accountId)
      if (idx < 0) return { data: null, error: 'not found' }
      
      // Skip if values are invalid (account not yet decrypted)
      if (newBalance === undefined || Number.isNaN(newBalance) || Number.isNaN(newFiatBalance)) {
        return { data: accounts.value[idx], error: null }
      }
      
      const prevFiat = Number(accounts.value[idx].current_balance_fiat || 0)
      const nextFiat = Number(newFiatBalance != null ? newFiatBalance : newBalance)
      // Only persist if absolute delta > €0.01
      if (Math.abs(nextFiat - prevFiat) <= MIN_DELTA_EUR) {
        // Update local only, skip network
        accounts.value[idx].current_balance = newBalance
        accounts.value[idx].current_balance_fiat = nextFiat
        accounts.value[idx].updated_at = new Date().toISOString() as any
        schedulePersistSnapshot()
        return { data: accounts.value[idx], error: null }
      }

      // Queue for batched upsert
      pendingBalanceUpdates.set(accountId, { current_balance: newBalance, current_balance_fiat: nextFiat })
      if (persistTimer !== null) window.clearTimeout(persistTimer)
      persistTimer = window.setTimeout(() => { void flushBalanceUpdates() }, 750)

      // Optimistic local update
      accounts.value[idx].current_balance = newBalance
      accounts.value[idx].current_balance_fiat = nextFiat
      accounts.value[idx].updated_at = new Date().toISOString() as any

      return { data: accounts.value[idx], error: null }
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : 'Failed to refresh account balance'
      console.error('Error refreshing account balance:', err)
      return { data: null, error: errorMessage }
    }
  }

  // Apply balance updates from cross-tab broadcast (no database write)
  const applyBalanceUpdates = (updates: Array<{ accountId: string; current_balance: number; current_balance_fiat: number }>) => {
    updates.forEach(({ accountId, current_balance, current_balance_fiat }) => {
      const idx = accounts.value.findIndex(a => a.id === accountId)
      if (idx >= 0) {
        accounts.value[idx].current_balance = current_balance
        accounts.value[idx].current_balance_fiat = current_balance_fiat
        accounts.value[idx].updated_at = new Date().toISOString() as any
      }
    })
    schedulePersistSnapshot()
  }

  // Build symbol sets for current accounts (used for cache queries)
  const buildSymbolSets = () => {
    const symbols = {
      stockSymbols: new Set<string>(),
      cryptoIds: new Set<string>(),
      metalSymbols: new Set<string>(),
      forexForeigns: new Set<string>()
    }
    accounts.value.forEach((account) => {
      const t = accountTypes.value.find(t => t.id === account.account_type_id)
      if (!t) return
      if (t.category === 'stocks' && account.asset_symbol) symbols.stockSymbols.add(account.asset_symbol)
      if (t.category === 'crypto' && account.asset_symbol) symbols.cryptoIds.add(account.asset_symbol)
      if (t.category === 'commodities' && account.currency_code) symbols.metalSymbols.add(account.currency_code)
      if (t.category === 'forex' && account.currency_code) symbols.forexForeigns.add(account.currency_code)
    })
    return symbols
  }

  // Refresh prices by reading from price_cache only
  // Returns true if any needed cache row was missing or stale (>5s old)
  const refreshPricesFromCache = async (): Promise<boolean> => {
    pricesRefreshing.value = true
    const now = Date.now()
    const primaryCurrency = userPrimaryCurrency.value || 'USD'
    const { stockSymbols, cryptoIds, metalSymbols, forexForeigns } = buildSymbolSets()
    const keys: string[] = []

    cryptoIds.forEach(id => keys.push(`crypto:${id}`))
    stockSymbols.forEach(sym => keys.push(`stock:${sym}`))
    metalSymbols.forEach(sym => keys.push(`metal:${sym}`))

    // Forex pairs we care about
    forexForeigns.forEach(code => {
      keys.push(`forex:${code}${primaryCurrency}`)
      keys.push(`forex:USD${code}`)
    })
    if (primaryCurrency !== 'USD') keys.push(`forex:USD${primaryCurrency}`)

    // Track which asset classes we're attempting to refresh
    const attemptedCrypto = cryptoIds.size > 0
    const attemptedStocks = stockSymbols.size > 0
    const attemptedCommodities = metalSymbols.size > 0
    const attemptedForex = forexForeigns.size > 0

    if (keys.length === 0) {
      pricesRefreshing.value = false
      return false
    }

    let rows: Array<{ key: string; value: any; updated_at: string }> | null = null
    try {
      rows = await supabaseRequest<Array<{ key: string; value: any; updated_at: string }> | null>(
        client => client
          .from('price_cache')
          .select('key, value, updated_at')
          .in('key', keys),
        { context: 'accounts.refreshPricesFromCache', retries: 1 }
      )
    } catch (cacheError) {
      console.warn('Failed to read price_cache:', cacheError)
      pricesRefreshing.value = false
      return true
    }

    const fiveSeconds = 5000
    const rowMap = new Map<string, { value: any; updated_at: string }>()
    ;(rows || []).forEach(r => rowMap.set(r.key, { value: r.value, updated_at: r.updated_at }))

    let anyMissingOrStale = false
    for (const k of keys) {
      const row = rowMap.get(k)
      if (!row) { anyMissingOrStale = true; continue }
      if (now - new Date(row.updated_at).getTime() > fiveSeconds) anyMissingOrStale = true
    }

    // Quick maps by class
    const cryptoPriceUSD = new Map<string, number>()
    const stockQuote = new Map<string, { price: number; currency: string }>()
    const metalPricePerOz = new Map<string, number>()
    const fxRate = new Map<string, number>()

    rowMap.forEach((row, key) => {
      if (key.startsWith('crypto:')) {
        const id = key.slice('crypto:'.length)
        const p = row.value?.price
        if (typeof p === 'number') cryptoPriceUSD.set(id, p)
      } else if (key.startsWith('stock:')) {
        const s = key.slice('stock:'.length)
        const p = row.value?.price
        const c = row.value?.currency || 'USD'
        if (typeof p === 'number') stockQuote.set(s, { price: p, currency: c })
      } else if (key.startsWith('metal:')) {
        const s = key.slice('metal:'.length)
        const p = row.value?.pricePerOz
        if (typeof p === 'number') metalPricePerOz.set(s, p)
      } else if (key.startsWith('forex:')) {
        const pair = key.slice('forex:'.length)
        const r = row.value?.price
        if (typeof r === 'number') fxRate.set(pair, r)
      }
    })

    const GRAMS_PER_TROY_OUNCE = 31.1035

    // Stocks
    const stockAccounts = accounts.value.filter(a => {
      const t = accountTypes.value.find(t => t.id === a.account_type_id)
      return t?.category === 'stocks' && !!a.asset_symbol
    })
    await Promise.all(stockAccounts.map(async (a) => {
      const q = stockQuote.get(a.asset_symbol!)
      if (!q) return
      const raw = a.current_balance * q.price
      let converted = raw
      try {
        converted = await currencyService.convertCurrency(raw, q.currency, primaryCurrency)
      } catch {}
      await refreshAccountBalance(a.id, a.current_balance, converted)
    }))

    // Crypto
    const cryptoAccounts = accounts.value.filter(a => {
      const t = accountTypes.value.find(t => t.id === a.account_type_id)
      return t?.category === 'crypto' && !!a.asset_symbol
    })
    await Promise.all(cryptoAccounts.map(async (a) => {
      const p = cryptoPriceUSD.get(a.asset_symbol!)
      if (typeof p !== 'number') return
      const usd = a.current_balance * p
      let converted = usd
      try {
        converted = await currencyService.convertCurrency(usd, 'USD', primaryCurrency)
      } catch {}
      await refreshAccountBalance(a.id, a.current_balance, converted)
    }))

    // Commodities
    const commodityAccounts = accounts.value.filter(a => {
      const t = accountTypes.value.find(t => t.id === a.account_type_id)
      return t?.category === 'commodities' && !!a.currency_code
    })
    await Promise.all(commodityAccounts.map(async (a) => {
      const priceOz = metalPricePerOz.get(a.currency_code!)
      if (typeof priceOz !== 'number') return
      const pricePerGram = priceOz / GRAMS_PER_TROY_OUNCE
      const usd = a.current_balance * pricePerGram
      let converted = usd
      try {
        converted = await currencyService.convertCurrency(usd, 'USD', primaryCurrency)
      } catch {}
      await refreshAccountBalance(a.id, a.current_balance, converted)
    }))

    // Forex
    const forexAccounts = accounts.value.filter(a => {
      const t = accountTypes.value.find(t => t.id === a.account_type_id)
      return t?.category === 'forex'
    })
    await Promise.all(forexAccounts.map(async (a) => {
      const foreign = a.currency_code
      if (!foreign) return
      const direct = fxRate.get(`${foreign}${primaryCurrency}`)
      let converted = a.current_balance
      if (typeof direct === 'number') {
        converted = a.current_balance * direct
      } else {
        const usdToPrimary = fxRate.get(`USD${primaryCurrency}`)
        const usdToForeign = fxRate.get(`USD${foreign}`)
        if (typeof usdToPrimary === 'number' && typeof usdToForeign === 'number' && usdToForeign !== 0) {
          converted = a.current_balance * (usdToPrimary / usdToForeign)
        } else {
          try {
            converted = await currencyService.convertCurrency(a.current_balance, foreign, primaryCurrency)
          } catch {}
        }
      }
      await refreshAccountBalance(a.id, a.current_balance, converted)
    }))

    // Update last refresh attempt time for asset classes we attempted to refresh
    // This tracks when we last checked for prices, even if no new prices came in
    if (attemptedCrypto) lastPriceRefreshAttempt.value.crypto = now
    if (attemptedStocks) lastPriceRefreshAttempt.value.stocks = now
    if (attemptedCommodities) lastPriceRefreshAttempt.value.commodities = now
    if (attemptedForex) lastPriceRefreshAttempt.value.forex = now

    pricesRefreshing.value = false
    return anyMissingOrStale
  }

  // Refresh investment prices (stocks only) and update market values
  const refreshInvestmentPrices = async (mode: 'auto' | 'manual' = 'auto') => {
    const now = Date.now()
    try {
      // Get stock accounts only (crypto handled separately with CoinGecko)
      const investmentAccounts = accounts.value.filter(account => {
        const accountType = accountTypes.value.find(t => t.id === account.account_type_id)
        const isStockType = accountType?.category === 'stocks'
        const hasAssetSymbol = !!account.asset_symbol
        
        return isStockType && hasAssetSymbol
      })

      if (investmentAccounts.length === 0) return []
      
      // Update last refresh attempt time
      lastPriceRefreshAttempt.value.stocks = now

      const symbols = Array.from(new Set(investmentAccounts.map(a => a.asset_symbol!)))
      const hub = await fetchPriceHub({ stockSymbols: symbols, mode })

      const results = await Promise.all(investmentAccounts.map(async (account) => {
        try {
          const accountType = accountTypes.value.find(t => t.id === account.account_type_id)
          const symbol = account.asset_symbol!
          const userCurrency = userPrimaryCurrency.value || 'USD'

          let price: number | null = null
          let sourceCurrency = 'USD'

          if (hub?.stocks?.[symbol]?.price) {
            price = hub.stocks[symbol].price
            sourceCurrency = hub.stocks[symbol].currency || 'USD'
          } else {
            const current = await StockService.getCurrentPrice(symbol)
            if (current) {
              price = current.price
              sourceCurrency = current.currency || 'USD'
            }
          }

          if (price == null) return null

          const quantity = account.current_balance
          const rawMarketValue = quantity * price

          let convertedMarketValue = rawMarketValue
          try {
            convertedMarketValue = await currencyService.convertCurrency(
              rawMarketValue,
              sourceCurrency,
              userCurrency
            )
          } catch (conversionError) {
            console.warn(`Currency conversion failed for ${account.name}, using raw value:`, conversionError)
          }

          await refreshAccountBalance(account.id, quantity, convertedMarketValue)

          return {
            accountId: account.id,
            symbol,
            category: accountType?.category,
            quantity,
            currentPrice: price,
            sourceCurrency,
            rawMarketValue,
            convertedMarketValue,
            targetCurrency: userCurrency
          }
        } catch (error) {
          console.error(`Error fetching/converting price for ${account.asset_symbol}:`, error)
          return null
        }
      }))

      return results.filter(result => result !== null)
    } catch (error) {
      console.error('Error refreshing investment prices:', error)
      return []
    }
  }

  // Refresh crypto prices using Price Hub (CoinGecko bulk), fallback to CryptoService
  const refreshCryptoPrices = async (mode: 'auto' | 'manual' = 'auto') => {
    const now = Date.now()
    try {
      // Get crypto accounts only
      const cryptoAccounts = accounts.value.filter(account => {
        const accountType = accountTypes.value.find(t => t.id === account.account_type_id)
        const isCryptoType = accountType?.category === 'crypto'
        const hasCoinGeckoId = !!account.asset_symbol // CoinGecko coin ID
        
        return isCryptoType && hasCoinGeckoId
      })

      if (cryptoAccounts.length === 0) return []
      
      // Update last refresh attempt time
      lastPriceRefreshAttempt.value.crypto = now

      // Get all unique CoinGecko IDs and query hub first
      const coinIds = Array.from(new Set(cryptoAccounts.map(account => account.asset_symbol!)))
      const hub = await fetchPriceHub({ cryptoIds: coinIds, mode })

      // Update each crypto account
      const updatePromises = cryptoAccounts.map(async (account) => {
        try {
          const coinId = account.asset_symbol!
          const userCurrency = userPrimaryCurrency.value || 'USD'

          let priceUSD: number | null = null
          let change24h = 0

          if (hub?.crypto?.[coinId]?.price) {
            priceUSD = hub.crypto[coinId].price
            change24h = hub.crypto[coinId].change24h || 0
          } else {
            const priceData = await CryptoService.getCryptoPrice(coinId)
            if (priceData) {
              priceUSD = priceData.current_price
              change24h = priceData.price_change_percentage_24h || 0
            }
          }
          
          if (priceUSD == null) return null

          // Calculate market value = quantity × current price in USD
          const quantity = account.current_balance
          const usdMarketValue = quantity * priceUSD

          // Convert from USD to user's primary currency
          let convertedMarketValue: number
          try {
            convertedMarketValue = await currencyService.convertCurrency(
              usdMarketValue,
              'USD',
              userCurrency
            )
          } catch (conversionError) {
            console.warn(`Currency conversion failed for crypto ${account.name}, using USD value:`, conversionError)
            convertedMarketValue = usdMarketValue
          }

          // Update the account's fiat balance with converted value
          await refreshAccountBalance(account.id, quantity, convertedMarketValue)

          return {
            accountId: account.id,
            coinId,
            symbol: account.currency_code, // Crypto symbol stored in currency_code
            quantity,
            currentPriceUSD: priceUSD,
            priceChange24h: change24h,
            usdMarketValue,
            convertedMarketValue,
            targetCurrency: userCurrency
          }
        } catch (error) {
          console.error(`Error fetching/converting crypto price for ${account.name}:`, error)
        }
        return null
      })

      const results = await Promise.all(updatePromises)
      const successfulUpdates = results.filter(result => result !== null)
      
      return successfulUpdates
    } catch (error) {
      console.error('Error refreshing crypto prices:', error)
      return []
    }
  }

  // Refresh forex account balances using Price Hub rates, fallback to CurrencyService
  const refreshForexBalances = async (mode: 'auto' | 'manual' = 'auto') => {
    const now = Date.now()
    try {
      // Always update last refresh attempt time (forex is needed for currency conversions)
      lastPriceRefreshAttempt.value.forex = now
      
      // Get all forex accounts
      const forexAccounts = accounts.value.filter(account => {
        const accountType = accountTypes.value.find(t => t.id === account.account_type_id)
        return accountType?.category === 'forex'
      })

      const primaryCurrency = userPrimaryCurrency.value || 'USD'
      
      // If no forex accounts, still fetch rates for currency conversions
      // (at minimum, fetch USD to primary currency if different)
      let pairs: string[] = []
      if (forexAccounts.length > 0) {
        pairs = Array.from(new Set(
          forexAccounts.map(a => `${a.currency_code}${primaryCurrency}`)
        ))
      }
      
      // Always fetch at least USD to primary currency for conversions
      if (primaryCurrency !== 'USD') {
        pairs.push(`USD${primaryCurrency}`)
      }

      const hub = await fetchPriceHub({ forexPairs: pairs, mode })
      
      // If no forex accounts, just return (rates are cached for conversions)
      if (forexAccounts.length === 0) return []

      // Convert balances for all forex accounts
      const conversionPromises = forexAccounts.map(async (account) => {
        try {
          const foreignCurrency = account.currency_code
          
          // The current_balance is in the foreign currency
          const foreignAmount = account.current_balance
          
          // Prefer hub rate
          const pair = `${foreignCurrency}${primaryCurrency}`
          let convertedAmount: number
          const rate = hub?.forex?.[pair]
          if (typeof rate === 'number') {
            convertedAmount = foreignAmount * rate
          } else {
            // Fallback to currency service
            convertedAmount = await currencyService.convertCurrency(
              foreignAmount,
              foreignCurrency,
              primaryCurrency
            )
          }
          
          // Update the account's fiat balance with converted value
          await refreshAccountBalance(account.id, foreignAmount, convertedAmount)
          
          return {
            accountId: account.id,
            foreignCurrency,
            primaryCurrency,
            foreignAmount,
            convertedAmount
          }
        } catch (error) {
          console.error(`Error converting forex balance for ${account.name}:`, error)
          return null
        }
      })

      const results = await Promise.all(conversionPromises)
      const successfulUpdates = results.filter(result => result !== null)
      
      return successfulUpdates
    } catch (error) {
      console.error('Error refreshing forex balances:', error)
      return []
    }
  }

  // Refresh commodity prices using Price Hub (Gold-API), fallback to CommodityService
  const refreshCommodityPrices = async (mode: 'auto' | 'manual' = 'auto') => {
    const now = Date.now()
    try {
      // Get commodity accounts only
      const commodityAccounts = accounts.value.filter(account => {
        const accountType = accountTypes.value.find(t => t.id === account.account_type_id)
        const isCommodityType = accountType?.category === 'commodities'
        const hasMetalId = !!account.asset_symbol // Metal ID (gold, silver, etc.)
        
        return isCommodityType && hasMetalId
      })

      if (commodityAccounts.length === 0) return []
      
      // Update last refresh attempt time
      lastPriceRefreshAttempt.value.commodities = now

      // Get all unique metal symbols for price fetching
      const metalSymbols = Array.from(new Set(commodityAccounts.map(account => account.currency_code!)))
      const hub = await fetchPriceHub({ metalSymbols, mode })

      // Update each commodity account
      const updatePromises = commodityAccounts.map(async (account) => {
        try {
          const metalSymbol = account.currency_code! // XAU, XAG, XPD, XCU
          const metalId = account.asset_symbol! // gold, silver, palladium, copper
          const userCurrency = userPrimaryCurrency.value || 'USD'
          let pricePerOz: number | null = null

          if (hub?.metals?.[metalSymbol]?.pricePerOz) {
            pricePerOz = hub.metals[metalSymbol].pricePerOz
          } else {
            pricePerOz = await CommodityService.getMetalPrice(metalSymbol)
          }
          
          if (pricePerOz != null) {
            // Convert grams to USD value
            const gramsOwned = account.current_balance
            const usdMarketValue = await CommodityService.convertMetalToUSD(metalSymbol, gramsOwned)
            if (usdMarketValue == null) return

            // Convert from USD to user's primary currency
            const targetCurrency = userCurrency
            
            let convertedMarketValue: number
            try {
              convertedMarketValue = await currencyService.convertCurrency(
                usdMarketValue,
                'USD',
                targetCurrency
              )
            } catch (conversionError) {
              console.warn(`Currency conversion failed for commodity ${account.name}, using USD value:`, conversionError)
              convertedMarketValue = usdMarketValue
              
              if (targetCurrency !== 'USD') {
                console.warn(`⚠️  ${account.name}: Displaying $${usdMarketValue} USD as ${targetCurrency} due to conversion failure`)
              }
            }
            
            // Update the account's fiat balance with converted value
            await refreshAccountBalance(account.id, gramsOwned, convertedMarketValue)
            
            return {
              accountId: account.id,
              metalId,
              metalSymbol,
              gramsOwned,
              currentPricePerOzUSD: pricePerOz,
              usdMarketValue,
              convertedMarketValue,
              targetCurrency
            }
          }
        } catch (error) {
          console.error(`Error fetching/converting commodity price for ${account.name}:`, error)
        }
        return null
      })

      const results = await Promise.all(updatePromises)
      const successfulUpdates = results.filter(result => result !== null)
      
      return successfulUpdates
    } catch (error) {
      console.error('Error refreshing commodity prices:', error)
      return []
    }
  }

  // Single combined price-hub call for global refresh (1 invoke instead of 4)
  const refreshAllPricesFromHub = async (mode: 'auto' | 'manual' = 'auto') => {
    const now = Date.now()
    const primaryCurrency = userPrimaryCurrency.value || 'USD'
    try {
      const { stockSymbols, cryptoIds, metalSymbols } = buildSymbolSets()
      const forexAccounts = accounts.value.filter(account => {
        const t = accountTypes.value.find(t => t.id === account.account_type_id)
        return t?.category === 'forex'
      })
      const pairSet = new Set<string>()
      if (forexAccounts.length > 0) {
        forexAccounts.forEach(a => pairSet.add(`${a.currency_code}${primaryCurrency}`))
      }
      if (primaryCurrency !== 'USD') {
        pairSet.add(`USD${primaryCurrency}`)
      }
      const pairs = Array.from(pairSet)
      const stockSymbolsArr = Array.from(stockSymbols)
      const cryptoIdsArr = Array.from(cryptoIds)
      const metalSymbolsArr = Array.from(metalSymbols)
      const hasAny = stockSymbolsArr.length > 0 || cryptoIdsArr.length > 0 || metalSymbolsArr.length > 0 || pairs.length > 0
      if (!hasAny) return

      const hub = await fetchPriceHub({
        stockSymbols: stockSymbolsArr,
        cryptoIds: cryptoIdsArr,
        metalSymbols: metalSymbolsArr,
        forexPairs: pairs,
        mode
      })

      const stockAccounts = accounts.value.filter(account => {
        const t = accountTypes.value.find(t => t.id === account.account_type_id)
        return t?.category === 'stocks' && !!account.asset_symbol
      })
      const cryptoAccounts = accounts.value.filter(account => {
        const t = accountTypes.value.find(t => t.id === account.account_type_id)
        return t?.category === 'crypto' && !!account.asset_symbol
      })
      const commodityAccounts = accounts.value.filter(account => {
        const t = accountTypes.value.find(t => t.id === account.account_type_id)
        return t?.category === 'commodities' && !!account.asset_symbol
      })

      if (stockSymbolsArr.length > 0) lastPriceRefreshAttempt.value.stocks = now
      if (cryptoIdsArr.length > 0) lastPriceRefreshAttempt.value.crypto = now
      if (pairs.length > 0) lastPriceRefreshAttempt.value.forex = now
      if (metalSymbolsArr.length > 0) lastPriceRefreshAttempt.value.commodities = now

      await Promise.all([
        ...stockAccounts.map(async (account) => {
          const symbol = account.asset_symbol!
          let price: number | null = hub?.stocks?.[symbol]?.price ?? null
          let sourceCurrency = hub?.stocks?.[symbol]?.currency || 'USD'
          if (price == null) {
            const current = await StockService.getCurrentPrice(symbol)
            if (current) {
              price = current.price
              sourceCurrency = current.currency || 'USD'
            }
          }
          if (price == null) return
          const raw = account.current_balance * price
          let converted = raw
          try {
            converted = await currencyService.convertCurrency(raw, sourceCurrency, primaryCurrency)
          } catch {}
          await refreshAccountBalance(account.id, account.current_balance, converted)
        }),
        ...cryptoAccounts.map(async (account) => {
          const coinId = account.asset_symbol!
          let priceUSD: number | null = hub?.crypto?.[coinId]?.price ?? null
          if (priceUSD == null) {
            const data = await CryptoService.getCryptoPrice(coinId)
            priceUSD = data?.current_price ?? null
          }
          if (priceUSD == null) return
          const usd = account.current_balance * priceUSD
          let converted = usd
          try {
            converted = await currencyService.convertCurrency(usd, 'USD', primaryCurrency)
          } catch {
            converted = usd
          }
          await refreshAccountBalance(account.id, account.current_balance, converted)
        }),
        ...forexAccounts.map(async (account) => {
          const pair = `${account.currency_code}${primaryCurrency}`
          let rate = hub?.forex?.[pair]
          if (typeof rate !== 'number') {
            try {
              const converted = await currencyService.convertCurrency(
                account.current_balance,
                account.currency_code!,
                primaryCurrency
              )
              rate = converted / account.current_balance
            } catch {
              return
            }
          }
          await refreshAccountBalance(account.id, account.current_balance, account.current_balance * rate)
        }),
        ...commodityAccounts.map(async (account) => {
          const metalSymbol = account.currency_code!
          let pricePerOz: number | null = hub?.metals?.[metalSymbol]?.pricePerOz ?? null
          if (pricePerOz == null) {
            pricePerOz = await CommodityService.getMetalPrice(metalSymbol)
          }
          if (pricePerOz == null) return
          const gramsOwned = account.current_balance
          const usdMarketValue = await CommodityService.convertMetalToUSD(metalSymbol, gramsOwned)
          if (usdMarketValue == null) return
          let converted = usdMarketValue
          try {
            converted = await currencyService.convertCurrency(usdMarketValue, 'USD', primaryCurrency)
          } catch {}
          await refreshAccountBalance(account.id, gramsOwned, converted)
        })
      ])
    } catch (error) {
      console.error('Error refreshing all prices from hub:', error)
    }
  }

  // Load user's primary currency
  const loadUserPrimaryCurrency = async () => {
    try {
      const userData = await supabaseRequest<{ user: { id: string } | null } | null>(
        client => client.auth.getUser(),
        { context: 'accounts.loadUserPrimaryCurrency.getUser', retries: 1, suppressAuthHandling: true }
      )
      const user = userData?.user
      if (!user) {
        userPrimaryCurrency.value = 'USD'
        return
      }

      const data = await supabaseRequest<{ primary_currency?: string } | null>(
        client => client
          .from('users')
          .select('primary_currency')
          .eq('id', user.id)
          .single(),
        { context: 'accounts.loadUserPrimaryCurrency', retries: 1 }
      )

      userPrimaryCurrency.value = data?.primary_currency || 'USD'
    } catch (err) {
      console.error('Error loading primary currency:', err)
      userPrimaryCurrency.value = 'USD'
    }
  }

  // Targeted refresh for a single account's fiat value
  const refreshAccountFiatValue = async (account: Account) => {
    try {
      const accountType = accountTypes.value.find(t => t.id === account.account_type_id)
      if (!accountType) return
      const targetCurrency = userPrimaryCurrency.value || 'USD'
      let newFiatValue = account.current_balance

      if (accountType.category === 'stocks' && account.asset_symbol) {
        // Stock: get price, convert if needed
        const currentPrice = await StockService.getCurrentPrice(account.asset_symbol)
        if (currentPrice) {
          const rawMarketValue = account.current_balance * currentPrice.price
          newFiatValue = await currencyService.convertCurrency(
            rawMarketValue,
            currentPrice.currency || 'USD',
            targetCurrency
          )
        }
      } else if (accountType.category === 'crypto' && account.asset_symbol) {
        // Crypto: get price from Price Hub first, fallback to CryptoService
        const coinId = account.asset_symbol
        let priceUSD: number | null = null
        
        // Try price-hub first
        try {
          const hub = await fetchPriceHub({ cryptoIds: [coinId], mode: 'auto' })
          if (hub?.crypto?.[coinId]?.price) {
            priceUSD = hub.crypto[coinId].price
          }
        } catch (error) {
          console.warn('Price-hub failed for crypto, falling back to direct API:', error)
        }
        
        // Fallback to direct API if hub failed
        if (priceUSD === null) {
          const priceData = await CryptoService.getCryptoPrice(coinId)
          if (priceData) {
            priceUSD = priceData.current_price
          }
        }
        
        if (priceUSD !== null) {
          const usdValue = account.current_balance * priceUSD
          newFiatValue = await currencyService.convertCurrency(
            usdValue,
            'USD',
            targetCurrency
          )
        }
      } else if (accountType.category === 'commodities' && account.asset_symbol) {
        // Commodities: get price from Price Hub first, fallback to CommodityService
        const metalSymbol = account.currency_code // XAU, XAG, XPD, XCU
        let pricePerOz: number | null = null
        
        // Try price-hub first
        try {
          const hub = await fetchPriceHub({ metalSymbols: [metalSymbol], mode: 'auto' })
          if (hub?.metals?.[metalSymbol]?.pricePerOz) {
            pricePerOz = hub.metals[metalSymbol].pricePerOz
          }
        } catch (error) {
          console.warn('Price-hub failed for commodities, falling back to direct API:', error)
        }
        
        // Fallback to direct API if hub failed
        if (pricePerOz === null) {
          pricePerOz = await CommodityService.getMetalPrice(metalSymbol)
        }
        
        if (pricePerOz !== null) {
          const gramsPerOz = 31.1035
          const pricePerGram = pricePerOz / gramsPerOz
          const usdValue = account.current_balance * pricePerGram
          newFiatValue = await currencyService.convertCurrency(
            usdValue,
            'USD',
            targetCurrency
          )
        }
      } else if (accountType.category === 'forex') {
        // Forex: convert from foreign currency to primary
        newFiatValue = await currencyService.convertCurrency(
          account.current_balance,
          account.currency_code,
          targetCurrency
        )
      } else {
        // On-budget, off-budget, real-estate, other: assume already in primary currency
        newFiatValue = account.current_balance
      }

      const previousFiatValue = account.current_balance_fiat || 0
      await refreshAccountBalance(account.id, account.current_balance, newFiatValue)

      // If this account's fiat value just changed from 0 to a valid value,
      // check if there's a starting balance transaction that needs updating
      if (previousFiatValue === 0 && newFiatValue > 0 && account.current_balance > 0) {
        try {
          const { useTransactionsStore } = await import('@/stores/transactions')
          const tStore = useTransactionsStore()

          // Find the starting balance transaction for this account
          const startingBalanceTx = tStore.transactions.find(tx =>
            tx.from_account_id === account.id &&
            tx.payee === 'Starting Balance' &&
            (tx.fiat_amount === 0 || tx.fiat_amount === null)
          )

          if (startingBalanceTx) {
            const correctAssetPrice = account.current_balance > 0 ? newFiatValue / account.current_balance : 0
            await tStore.updateTransaction(startingBalanceTx.id, {
              fiat_amount: newFiatValue,
              asset_price: correctAssetPrice
            })
          }
        } catch (err) {
          console.warn('Failed to auto-update starting balance transaction:', err)
        }
      }
    } catch (err) {
      console.warn('Failed to refresh fiat value for account', account.name, err)
    }
  }

  // Initialize data on store creation
  const initialize = async (opts?: { silent?: boolean; force?: boolean }) => {
    const silent = !!opts?.silent
    const force = !!opts?.force

    if (initInFlight) {
      try { await initInFlight } catch {}
      return
    }

    let freshSnapshotApplied = false
    if (!force) {
      try {
        const snapshot = await loadAccountsSnapshot()
        if (snapshot) {
          const age = Date.now() - (snapshot.timestamp || 0)
          const isFresh = snapshot.timestamp != null && age < SNAPSHOT_FRESH_TTL
          const hasSnapshotData = Array.isArray(snapshot.accounts) && snapshot.accounts.length > 0
          if (isFresh && hasSnapshotData) {
            // Ensure local state reflects the snapshot
            accounts.value = snapshot.accounts.slice()
            if (Array.isArray(snapshot.accountTypes) && snapshot.accountTypes.length > 0) {
              accountTypes.value = snapshot.accountTypes.slice()
            }
            if (Array.isArray(snapshot.currencies) && snapshot.currencies.length > 0) {
              currencies.value = snapshot.currencies.slice()
            }
            if (snapshot.userPrimaryCurrency) {
              userPrimaryCurrency.value = snapshot.userPrimaryCurrency
            }
            initialized.value = true
            freshSnapshotApplied = true
            // Skip price refresh from snapshot - accounts may not be decrypted yet
            // Price refresh will happen after fetchAccounts() completes with proper decryption
            if (!silent) {
              loading.value = false
              error.value = null
            }
            // Start realtime subscription for cross-device sync even when using cached data
            try {
              const { useAuthStore } = await import('@/stores/auth')
              const authStore = useAuthStore()
              if (authStore.user?.id) {
                void subscribeToAccountChanges(authStore.user.id)
              }
            } catch (subErr) {
              console.warn('[Accounts] Failed to start realtime subscription:', subErr)
            }
            return
          }
        }
      } catch (snapshotErr) {
        console.warn('[Accounts] Failed to evaluate snapshot freshness:', snapshotErr)
      }
    }

    if (initialized.value && freshSnapshotApplied && !force) {
      return
    }

    if (initialized.value && !force) return

    if (!silent) {
      loading.value = true
      error.value = null
    }
    initInFlight = (async () => {
      try {
        const metadataStore = useMetadataStore()
        await metadataStore.ensureHydrated()
        await Promise.all([
          fetchAccountTypes(),
          fetchCurrencies(),
          loadUserPrimaryCurrency()
        ])
        await fetchAccounts()
        const anyStale = await refreshPricesFromCache()
        if (anyStale) {
          try {
            pricesRefreshing.value = true
            await Promise.all([
              refreshInvestmentPrices('manual'),
              refreshCryptoPrices('manual'),
              refreshForexBalances('manual'),
              refreshCommodityPrices('manual')
            ])
          } finally {
            pricesRefreshing.value = false
          }
        }
        initialized.value = true
        // Auto-refresh moved to App.vue (global refresh at :15 seconds after each minute)
        // This prevents duplicate datapoints from multiple refresh mechanisms
        // The App.vue refresh is more comprehensive (invalidates caches, updates all modules)

        // Start realtime subscription for cross-device sync
        try {
          const { useAuthStore } = await import('@/stores/auth')
          const authStore = useAuthStore()
          if (authStore.user?.id) {
            void subscribeToAccountChanges(authStore.user.id)
          }
        } catch (subErr) {
          console.warn('[Accounts] Failed to start realtime subscription:', subErr)
        }
      } catch (err) {
        error.value = err instanceof Error ? err.message : 'Failed to initialize'
        console.error('Error during initialization:', err)
      } finally {
        if (!silent) loading.value = false
        initInFlight = null
      }
    })()
    await initInFlight
  }

  return {
    // State
    accounts,
    accountTypes,
    currencies,
    userPrimaryCurrency,
    loading,
    error,
    pricesRefreshing,
    initialized,
    
    // Computed
    accountsByCategory,
    totalNetWorth,
    onBudgetTotal,
    offBudgetTotal,
    
    // Actions
    fetchAccounts,
    fetchAccountTypes,
    fetchCurrencies,
    createAccount,
    updateAccount,
    deleteAccount,
    getAccountById,
    getAccountsByType,
    refreshAccountBalance,
    applyBalanceUpdates,
    refreshInvestmentPrices,
    refreshCryptoPrices,
    refreshForexBalances,
    refreshCommodityPrices,
    refreshAllPricesFromHub,
    loadUserPrimaryCurrency,
    refreshAccountFiatValue,
    initialize,
    hydrateSnapshot: hydrateFromSnapshot,
    lastPriceRefreshAttempt,

    // Reset all state and caches (called on logout)
    $reset: () => {
      // Unsubscribe from realtime changes
      void unsubscribeFromAccountChanges()

      // Clear module-level caches
      accountsSnapshotCache = null
      accountsSnapshotLoaded = false
      accountsSnapshotPromise = null
      initInFlight = null

      // Clear all reactive state
      accounts.value = []
      accountTypes.value = []
      currencies.value = []
      userPrimaryCurrency.value = 'USD'
      loading.value = false
      error.value = null
      pricesRefreshing.value = false
      initialized.value = false
      lastPriceRefreshAttempt.value = {
        crypto: null,
        stocks: null,
        commodities: null,
        forex: null
      }
    }
  }
}) 

export const hydrateAccountsSnapshot = async () => {
  const store = useAccountsStore()
  await store.hydrateSnapshot()
} 
