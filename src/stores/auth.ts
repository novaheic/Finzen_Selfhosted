import { defineStore } from 'pinia'
import { ref, computed, watch } from 'vue'
import { supabase } from '@/supabase/client'
import { supabaseRequest } from '@/supabase/request'
import { supabaseEvents } from '@/supabase/events'
import type { User } from '@supabase/supabase-js'
import { usePriceDataStore } from '@/stores/priceData'
import { appCacheClearAll } from '@/utils/appCache'
import { setSentryUser } from '@/utils/sentry'

const DEMO_USER_ID = import.meta.env.VITE_DEMO_USER_ID || ''
const DEMO_EMAIL = import.meta.env.VITE_DEMO_EMAIL || ''
const DEMO_PASSWORD = import.meta.env.VITE_DEMO_PASSWORD || ''

export const useAuthStore = defineStore('auth', () => {
  const user = ref<User | null>(null)
  const loading = ref(true)
  const isDemoMode = ref(false)
  let fetchInFlight: Promise<void> | null = null
  let sessionHydrated = false
  let activityHeartbeatInterval: ReturnType<typeof setInterval> | null = null
  let lastActivityTime: number = 0 // Initialize to 0 so first activity always triggers immediate update
  let hasRecentActivity: boolean = false
  let visibilityChangeHandler: (() => void) | null = null
  let authReadyPromise: Promise<void> | null = null

  /**
   * Wait for auth to finish loading. Returns immediately if already loaded.
   * Uses a shared promise so multiple callers don't create duplicate watchers.
   */
  const waitForAuth = (maxMs = 2000): Promise<void> => {
    if (!loading.value) return Promise.resolve()

    if (!authReadyPromise) {
      authReadyPromise = new Promise(resolve => {
        const timeout = setTimeout(() => {
          unwatch()
          authReadyPromise = null
          resolve()
        }, maxMs)

        const unwatch = watch(loading, (isLoading) => {
          if (!isLoading) {
            clearTimeout(timeout)
            unwatch()
            authReadyPromise = null
            resolve()
          }
        }, { immediate: true })
      })
    }

    return authReadyPromise
  }

  const passwordResetRequired = computed(() => {
    return user.value?.user_metadata?.password_reset_required === true
  })

  const hasSupabaseSession = () => {
    try {
      for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i)
        if (key && key.startsWith('sb-')) {
          return true
        }
      }
    } catch (err) {
      console.warn('[Auth] Failed to inspect localStorage for Supabase keys:', err)
    }
    return false
  }

  const hydrateSessionFromCache = async () => {
    if (sessionHydrated) return
    sessionHydrated = true

    // Fast-path: if there are no Supabase auth keys at all, skip the loader flash
    if (!hasSupabaseSession()) {
      loading.value = false
      return
    }

    try {
      const sessionRes = await supabaseRequest<{ session: any }>(
        client => client.auth.getSession(),
        { context: 'auth.getSession', retries: 1, suppressAuthHandling: true, returnResponse: true }
      )
      const { data, error } = sessionRes || {}
      if (!error && data) {
        const cachedUser = data.session?.user ?? null
        if (cachedUser) {
          user.value = cachedUser
          // Restore demo mode if this is the demo user
          if (DEMO_USER_ID && cachedUser.id === DEMO_USER_ID) {
            isDemoMode.value = true
          }
          // Set Sentry user context
          setSentryUser({
            id: cachedUser.id,
            email: cachedUser.email,
          })
          loading.value = false
        }
      }
    } catch (err) {
      console.warn('[Auth] Failed to hydrate session from cache:', err)
    }
    if (!user.value) {
      loading.value = false
    }
  }

  const updateLastActive = async () => {
    if (!user.value?.id) return
    const userId = user.value.id
    try {
      // Update last_active_at in the database
      await supabaseRequest(
        client => client.from('users').update({ last_active_at: new Date().toISOString() }).eq('id', userId),
        { context: 'auth.updateLastActive', retries: 1 }
      )

      // Upsert hourly activity stats (aggregates unique users per hour)
      await supabaseRequest(
        client => client.rpc('upsert_hourly_activity', { user_uuid: userId }),
        { context: 'auth.upsertHourlyActivity', retries: 1 }
      )
    } catch (err) {
      // Silently fail - this is not critical
    }
  }

  const recordActivity = () => {
    // CRITICAL: Only record activity if tab is visible
    // This prevents phantom activity when laptop is closed/sleeping
    if (document.hidden) {
      return
    }

    const timeSinceLastActivity = Date.now() - lastActivityTime
    lastActivityTime = Date.now()
    hasRecentActivity = true

    // If it's been more than 2 minutes since last activity, update DB immediately
    // This ensures "Currently Active" metric is accurate in real-time
    if (timeSinceLastActivity > 2 * 60 * 1000) {
      void updateLastActive()
    }
  }

  const handleUserInteraction = () => {
    // CRITICAL: Only handle interactions if tab is visible
    // This prevents phantom activity when laptop is closed/sleeping
    if (document.hidden) {
      return
    }

    // Debounce: only record activity if it's been more than 10 seconds since last record
    const timeSinceLastActivity = Date.now() - lastActivityTime
    if (timeSinceLastActivity > 10000) {
      recordActivity()
    }
  }

  const startActivityHeartbeat = () => {
    // Clear any existing interval and listeners
    stopActivityHeartbeat()

    // Set up event listeners for user interactions (only genuine interactions)
    const events = ['mousedown', 'keydown', 'touchstart']
    events.forEach(event => {
      window.addEventListener(event, handleUserInteraction, { passive: true })
    })

    // Handle Page Visibility API - clear activity flag when tab is hidden
    visibilityChangeHandler = () => {
      if (document.hidden) {
        // Tab is hidden - clear recent activity flag
        hasRecentActivity = false
      }
      // Don't auto-record when tab becomes visible - wait for actual user interaction
    }
    document.addEventListener('visibilitychange', visibilityChangeHandler)

    // Check every 5 minutes: only update DB if there's been recent activity
    activityHeartbeatInterval = setInterval(() => {
      if (!user.value?.id) return

      // CRITICAL: Don't update if tab is hidden (laptop closed/sleeping)
      if (document.hidden) {
        hasRecentActivity = false // Clear flag if tab is hidden
        return
      }

      // Only update if there's been activity in the last 5 minutes
      // (if user interacted, tab must be visible)
      if (hasRecentActivity) {
        void updateLastActive()
        hasRecentActivity = false // Reset flag after update
      }
    }, 5 * 60 * 1000) // 5 minutes

    // Don't call recordActivity() here - only track actual user interactions
  }

  const stopActivityHeartbeat = () => {
    if (activityHeartbeatInterval) {
      clearInterval(activityHeartbeatInterval)
      activityHeartbeatInterval = null
    }

    // Remove event listeners (must match the events we added)
    const events = ['mousedown', 'keydown', 'touchstart']
    events.forEach(event => {
      window.removeEventListener(event, handleUserInteraction)
    })

    // Remove visibility change listener
    if (visibilityChangeHandler) {
      document.removeEventListener('visibilitychange', visibilityChangeHandler)
      visibilityChangeHandler = null
    }

    // Reset activity flags
    hasRecentActivity = false
  }

  const ensureUserProfile = async (authUser: User) => {
    try {
      const userId = authUser.id
      let existingProfile: any = null
      
      // Check if profile exists and get its current data
      try {
        const result = await supabaseRequest(
          client => client
            .from('users')
            .select('id, marketing_opt_in, marketing_opt_in_at')
            .eq('id', userId)
            .single(),
          { context: 'auth.ensureProfile.check', retries: 1 }
        )
        existingProfile = result
      } catch (e: any) {
        // PGRST116 means no rows found - user doesn't exist yet
        if (e?.code !== 'PGRST116') {
          throw e
        }
      }

      const now = new Date().toISOString()
      const marketingOptIn = authUser.user_metadata?.marketing_opt_in || false

      if (!existingProfile) {
        // Create user profile (now authenticated, so RLS allows it)
        await supabaseRequest(
          client => client
            .from('users')
            .insert({
              id: userId,
              email: authUser.email,
              primary_currency: 'USD',
              timezone: 'UTC',
              settings: {},
              marketing_opt_in: marketingOptIn,
              marketing_opt_in_at: marketingOptIn ? now : null
            }),
          { context: 'auth.ensureProfile.create', retries: 1 }
        )
      } else if (marketingOptIn && !existingProfile.marketing_opt_in) {
        // Profile exists but marketing opt-in is missing - update it
        await supabaseRequest(
          client => client
            .from('users')
            .update({
              marketing_opt_in: true,
              marketing_opt_in_at: now,
              updated_at: now
            })
            .eq('id', userId),
          { context: 'auth.ensureProfile.updateMarketing', retries: 1 }
        )
      }

      // Sync to Resend if opted in (fire-and-forget)
      if (marketingOptIn) {
        supabaseRequest(
          client => client.functions.invoke('sync-user-to-resend', {
            body: {
              email: authUser.email,
              marketing_opt_in: true
            }
          }),
          { context: 'auth.ensureProfile.syncResend', suppressAuthHandling: true, retries: 0 }
        ).catch(err => {
          console.warn('[Auth] Failed to sync user to Resend:', err)
        })
      }
    } catch (err) {
      // Log but don't fail - profile creation issues shouldn't block authentication
      console.warn('[Auth] Failed to ensure user profile:', err)
    }
  }

  const fetchUser = async () => {
    if (fetchInFlight) { await fetchInFlight; return }
    fetchInFlight = (async () => {
      try {
        const userRes = await supabaseRequest<{ user: User | null }>(
          client => client.auth.getUser(),
          { context: 'auth.getUser', retries: 1, suppressAuthHandling: true, returnResponse: true }
        )
        const { data, error } = userRes || {}
        if (error || !data?.user) {
          await handleInvalidSession({ signOut: true })
          return
        }
        // Ensure user profile exists in public.users BEFORE setting user.value
        // This prevents race condition where App.vue watch fires needsOnboarding()
        // before the profile row exists, causing onboarding to not show for new users
        await ensureUserProfile(data.user)

        user.value = data.user

        // Set Sentry user context
        setSentryUser({
          id: data.user.id,
          email: data.user.email,
        })

        // Detect demo user
        if (DEMO_USER_ID && data.user.id === DEMO_USER_ID) {
          isDemoMode.value = true
        }

        // CRITICAL: Only track activity and start heartbeat if tab is visible
        // This prevents automatic token refreshes from recording phantom activity
        // when laptop is closed or tab is in background
        // Skip activity tracking for demo users entirely
        if (!document.hidden && !isDemoMode.value) {
          // Track user activity
          void updateLastActive()
          // Start heartbeat for periodic activity tracking
          startActivityHeartbeat()
        }
      } catch (err: any) {
        // Only log if it's not a "session missing" error (which is normal during logout)
        const isSessionMissing = err?.name?.includes('AuthSessionMissingError') ||
                                  err?.message?.includes('Auth session missing')
        if (!isSessionMissing) {
          console.warn('[Auth] Failed to fetch user:', err)
        }
        await handleInvalidSession({ signOut: true })
      } finally {
        loading.value = false
      }
    })()
    try { await fetchInFlight } finally { fetchInFlight = null }
  }

  const signIn = async (email: string, password: string) => {
    const { error } = await supabaseRequest<{ user: User | null; session: any }>(
      client => client.auth.signInWithPassword({ email, password }),
      { context: 'auth.signIn', suppressAuthHandling: true, returnResponse: true }
    )
    if (!error) await fetchUser()
    return error
  }

  const signUp = async (email: string, password: string, marketingOptIn?: boolean) => {
    const { error } = await supabaseRequest<{ user: User | null; session: any }>(
      client => client.auth.signUp({ 
        email, 
        password,
        options: {
          data: {
            marketing_opt_in: marketingOptIn || false
          }
        }
      }),
      { context: 'auth.signUp', suppressAuthHandling: true, returnResponse: true }
    )
    
    // Note: With email confirmation enabled, user is NOT authenticated after signUp()
    // User profile creation happens in ensureUserProfile() on first authenticated access
    // Marketing opt-in preference is stored in auth.users metadata
    
    return error
  }

  const signInAsDemo = async () => {
    if (!DEMO_EMAIL || !DEMO_PASSWORD) {
      console.error('[Auth] Demo credentials not configured')
      return new Error('Demo not available')
    }
    isDemoMode.value = true
    const error = await signIn(DEMO_EMAIL, DEMO_PASSWORD)
    if (error) {
      isDemoMode.value = false
    }
    return error
  }

  const signInWithGoogle = async () => {
    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo: `${window.location.origin}`,
        queryParams: {
          access_type: 'offline',
          prompt: 'consent',
        },
      },
    })
    return error
  }

  const clearLocalSession = async () => {
    // Stop activity tracking
    stopActivityHeartbeat()

    // CRITICAL: Clear Supabase localStorage first to prevent stale sessions
    try {
      // Clear all Supabase auth-related localStorage entries
      const keysToRemove: string[] = []
      for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i)
        if (key && key.startsWith('sb-')) {
          keysToRemove.push(key)
        }
      }
      keysToRemove.forEach(key => localStorage.removeItem(key))
    } catch (err) {
      console.warn('[Auth] Failed to clear Supabase localStorage:', err)
    }

    try {
      const priceDataStore = usePriceDataStore()
      await priceDataStore.clearAllCaches()
    } catch (err) {
      console.warn('[Auth] Failed to clear price cache:', err)
    }
    try {
      await appCacheClearAll()
      // Explicitly clear accounts snapshot to prevent stale data on next login
      const { appCacheDelete } = await import('@/utils/appCache')
      await appCacheDelete('accounts:v1')
    } catch (err) {
      console.warn('[Auth] Failed to clear app cache:', err)
    }

    // CRITICAL: Clear localStorage caches to prevent stale data
    try {
      // Clear realtime cache
      localStorage.removeItem('finzen.realtime.cache.v1')

      // Clear dashboard cashflow cache and statistics overview month transaction cache (user-specific)
      const keysToRemove: string[] = []
      for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i)
        if (key && (key.startsWith('dashboard_cashflow_') || key.startsWith('overview_month_txs_'))) {
          keysToRemove.push(key)
        }
      }
      keysToRemove.forEach(key => localStorage.removeItem(key))

      // Set logout flag to prevent snapshot optimization on next login
      sessionStorage.setItem('finzen.just-logged-out', '1')
    } catch (err) {
      console.warn('[Auth] Failed to clear localStorage caches:', err)
    }

    // Reset all stores to clear in-memory caches
    try {
      const { useAccountsStore } = await import('@/stores/accounts')
      const accountsStore = useAccountsStore()
      if (accountsStore.$reset) accountsStore.$reset()
    } catch (err) {
      console.warn('[Auth] Failed to reset accounts store:', err)
    }
    try {
      const { useMetadataStore } = await import('@/stores/metadata')
      const metadataStore = useMetadataStore()
      if (metadataStore.$reset) metadataStore.$reset()
    } catch (err) {
      console.warn('[Auth] Failed to reset metadata store:', err)
    }
    try {
      const { useTransactionsStore } = await import('@/stores/transactions')
      const transactionsStore = useTransactionsStore()
      if (transactionsStore.$reset) transactionsStore.$reset()
    } catch (err) {
      console.warn('[Auth] Failed to reset transactions store:', err)
    }
    try {
      const { useBudgetStore } = await import('@/stores/budget')
      const budgetStore = useBudgetStore()
      if (budgetStore.$reset) budgetStore.$reset()
    } catch (err) {
      console.warn('[Auth] Failed to reset budget store:', err)
    }
    try {
      const { useRealtimeStore } = await import('@/stores/realtime')
      const realtimeStore = useRealtimeStore()
      if (realtimeStore.$reset) realtimeStore.$reset()
    } catch (err) {
      console.warn('[Auth] Failed to reset realtime store:', err)
    }
    try {
      const { usePrefetchStore } = await import('@/stores/prefetch')
      const prefetchStore = usePrefetchStore()
      if (prefetchStore.$reset) prefetchStore.$reset()
    } catch (err) {
      console.warn('[Auth] Failed to reset prefetch store:', err)
    }
    try {
      const { useLoadingStore } = await import('@/stores/loading')
      const loadingStore = useLoadingStore()
      if (loadingStore.$reset) loadingStore.$reset()
    } catch (err) {
      console.warn('[Auth] Failed to reset loading store:', err)
    }

    // Reset all composables to clear module-level caches
    try {
      const { resetNetWorthRealtime } = await import('@/composables/useNetWorthRealtime')
      resetNetWorthRealtime()
    } catch (err) {
      console.warn('[Auth] Failed to reset net worth realtime:', err)
    }
    try {
      const { resetSpending } = await import('@/composables/useSpending')
      resetSpending()
    } catch (err) {
      console.warn('[Auth] Failed to reset spending:', err)
    }
    try {
      const { resetCashflow } = await import('@/composables/useCashflow')
      resetCashflow()
    } catch (err) {
      console.warn('[Auth] Failed to reset cashflow:', err)
    }
    try {
      const { resetNetWorth } = await import('@/composables/useNetWorth')
      resetNetWorth()
    } catch (err) {
      console.warn('[Auth] Failed to reset net worth:', err)
    }
    try {
      const { resetBudgetCategories } = await import('@/composables/useBudgetCategories')
      resetBudgetCategories()
    } catch (err) {
      console.warn('[Auth] Failed to reset budget categories:', err)
    }
    try {
      const { resetPortfolio } = await import('@/composables/usePortfolioMetrics')
      resetPortfolio()
    } catch (err) {
      console.warn('[Auth] Failed to reset portfolio:', err)
    }
    try {
      const { resetAchievements } = await import('@/composables/useAchievements')
      resetAchievements()
    } catch (err) {
      console.warn('[Auth] Failed to reset achievements:', err)
    }

    user.value = null
    isDemoMode.value = false

    // Clear Sentry user context
    setSentryUser(null)

    // Flag next auth flow to force the initial loader immediately
    try {
      sessionStorage.setItem('finzen.forceInitialLoader', '1')
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('finzen:force-initial-loader', { detail: true }))
      }
    } catch (err) {
      console.warn('[Auth] Failed to set force initial loader flag:', err)
    }
  }

  const handleInvalidSession = async (opts?: { signOut?: boolean }) => {
    const shouldSignOut = opts?.signOut !== false
    if (shouldSignOut) {
      try {
        await supabase.auth.signOut({ scope: 'local' })
      } catch (err) {
        console.warn('[Auth] Local sign-out failed:', err)
      }
    }
    await clearLocalSession()
    loading.value = false
  }

  const signOut = async (options?: { remote?: boolean }) => {
    // CRITICAL: Clear local session FIRST to prevent race conditions
    // This ensures all data is cleared before Supabase signOut completes
    await clearLocalSession()

    try {
      if (options?.remote === false) {
        await supabase.auth.signOut({ scope: 'local' })
      } else {
        await supabase.auth.signOut()
      }
    } catch (err) {
      console.warn('[Auth] Sign out failed:', err)
    } finally {
      loading.value = false

      // Soft redirect to login (avoid full reload to prevent double-flash).
      // We already cleared all local caches above.
      try {
        const routerMod = await import('@/router')
        const router = routerMod.default || routerMod
        // router.replace prevents adding an extra entry to history
        await router.replace('/login')
      } catch (err) {
        console.warn('[Auth] Failed to route to login after sign out:', err)
      }
    }
  }

  supabase.auth.onAuthStateChange(async (event) => {
    if (event === 'SIGNED_OUT') {
      // Immediately clear all data on sign out
      await clearLocalSession()
      void handleInvalidSession({ signOut: false })
      return
    }
    void fetchUser()
  })

  // Listen for auth errors from supabaseRequest wrapper
  supabaseEvents.on('auth-error', async ({ error, context }) => {
    console.warn(`[Auth] Handling auth error from ${context}:`, error)
    await handleInvalidSession({ signOut: true })
  })

  void (async () => {
    await hydrateSessionFromCache()
    void fetchUser()
  })()

  return { user, loading, passwordResetRequired, isDemoMode, signIn, signUp, signInAsDemo, signInWithGoogle, signOut, fetchUser, handleInvalidSession, waitForAuth }
})
