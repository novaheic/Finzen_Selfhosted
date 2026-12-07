import { defineStore } from 'pinia'
import { ref, watch } from 'vue'
import { appCacheGet, appCacheSet } from '@/utils/appCache'
import { supabase } from '@/supabase/client'

type Theme = 'light' | 'dark'

interface ThemeSnapshot {
  theme: Theme
  timestamp: number
}

const THEME_CACHE_KEY = 'theme:v1' as const

export const useThemeStore = defineStore('theme', () => {
  // State
  const theme = ref<Theme>('light')
  const initialized = ref(false)
  // Track if theme preference was manually set (saved to Supabase)
  const themeManuallySet = ref(false)

  // Detect system preference
  const detectSystemPreference = (): Theme => {
    if (typeof window === 'undefined') return 'light'
    const darkModeQuery = window.matchMedia('(prefers-color-scheme: dark)')
    return darkModeQuery.matches ? 'dark' : 'light'
  }

  // Apply theme to DOM
  const applyThemeToDom = () => {
    if (typeof window === 'undefined' || typeof document === 'undefined') return

    const root = document.documentElement
    if (theme.value === 'dark') {
      root.classList.add('dark')
    } else {
      root.classList.remove('dark')
    }
  }

  // Persist theme to IndexedDB (for instant local updates)
  const persistThemeToCache = async () => {
    try {
      const snapshot: ThemeSnapshot = {
        theme: theme.value,
        timestamp: Date.now()
      }
      await appCacheSet(THEME_CACHE_KEY, snapshot)
      
      // Also store in localStorage for instant synchronous access on next page load
      // This allows the inline script in index.html to apply theme before Vue loads
      try {
        const themeKey = 'finzen.theme.v1'
        localStorage.setItem(themeKey, JSON.stringify(snapshot))
      } catch (e) {
        // localStorage might be full or unavailable, ignore (IndexedDB is primary)
      }
    } catch (error) {
      console.warn('[Theme] Failed to persist theme to cache:', error)
    }
  }

  // Load theme from IndexedDB
  const loadThemeFromCache = async (): Promise<Theme | null> => {
    try {
      const snapshot = await appCacheGet<ThemeSnapshot>(THEME_CACHE_KEY)
      return snapshot?.theme ?? null
    } catch (error) {
      console.warn('[Theme] Failed to load theme from cache:', error)
      return null
    }
  }

  // Load theme from Supabase (best-effort, silent on failure)
  const loadThemeFromSupabase = async (userId: string): Promise<Theme | null> => {
    try {
      const { data, error } = await supabase
        .from('users')
        .select('settings')
        .eq('id', userId)
        .single()

      if (error) return null

      const themePreference = (data?.settings as any)?.theme as Theme | undefined
      if (themePreference === 'light' || themePreference === 'dark') {
        return themePreference
      }
      return null
    } catch (error) {
      // Silent failure - best-effort loading
      return null
    }
  }

  // Save theme to Supabase (best-effort, silent on failure)
  const saveThemeToSupabase = async (userId: string, newTheme: Theme) => {
    try {
      // Get current settings
      const { data } = await supabase
        .from('users')
        .select('settings')
        .eq('id', userId)
        .single()

      const current = (data?.settings as Record<string, unknown>) || {}
      const next = { ...current, theme: newTheme }

      await supabase
        .from('users')
        .update({ 
          settings: next, 
          updated_at: new Date().toISOString() 
        })
        .eq('id', userId)
    } catch (error) {
      // Silent failure - best-effort saving
      console.warn('[Theme] Failed to save theme to Supabase:', error)
    }
  }

  // Set theme (manually changed by user)
  const setTheme = async (newTheme: Theme) => {
    theme.value = newTheme
    themeManuallySet.value = true
    applyThemeToDom()
    
    // Save to IndexedDB for instant local updates
    await persistThemeToCache()

    // Save to Supabase for cross-device persistence (best-effort)
    try {
      // Get user ID from auth store (lazy import to avoid circular dependency)
      const { useAuthStore } = await import('@/stores/auth')
      const authStore = useAuthStore()
      const user = authStore.user
      if (user?.id) {
        await saveThemeToSupabase(user.id, newTheme)
      }
    } catch (error) {
      // Silent failure
      console.warn('[Theme] Failed to save theme to Supabase:', error)
    }
  }

  // Initialize theme (called on app startup)
  const initialize = async () => {
    if (initialized.value) return

    try {
      let resolvedTheme: Theme | null = null

      // Try to get user ID (lazy import to avoid circular dependency)
      // Don't wait for auth - initialize quickly to prevent flash
      let userId: string | null = null
      try {
        const { useAuthStore } = await import('@/stores/auth')
        const authStore = useAuthStore()
        userId = authStore.user?.id || null
      } catch (error) {
        // Silent - auth might not be ready yet
      }

      // Priority 1: Load from Supabase if authenticated (this means it was manually set)
      if (userId) {
        const supabaseTheme = await loadThemeFromSupabase(userId)
        if (supabaseTheme) {
          resolvedTheme = supabaseTheme
          themeManuallySet.value = true
        }
      }

      // Priority 2: Load from IndexedDB cache (fallback for offline/unauthenticated)
      if (!resolvedTheme) {
        const cachedTheme = await loadThemeFromCache()
        if (cachedTheme) {
          resolvedTheme = cachedTheme
          // Don't set themeManuallySet to true here - it might be from a previous session
        }
      }

      // Priority 3: Use system default (don't save this - it's not a manual preference)
      if (!resolvedTheme) {
        resolvedTheme = detectSystemPreference()
        themeManuallySet.value = false
      }

      theme.value = resolvedTheme
      
      // Apply theme to DOM immediately to prevent flash
      applyThemeToDom()

      // Cache the resolved theme for instant loading next time
      await persistThemeToCache()

      initialized.value = true
    } catch (error) {
      console.error('[Theme] Failed to initialize theme:', error)
      // Fallback to light mode
      theme.value = 'light'
      applyThemeToDom()
      initialized.value = true
    }
  }

  // Reload theme from Supabase when user logs in
  const reloadFromSupabase = async () => {
    if (!initialized.value) return
    
    try {
      const { useAuthStore } = await import('@/stores/auth')
      const authStore = useAuthStore()
      const userId = authStore.user?.id
      
      if (!userId) return

      const supabaseTheme = await loadThemeFromSupabase(userId)
      if (supabaseTheme) {
        theme.value = supabaseTheme
        themeManuallySet.value = true
        applyThemeToDom()
        await persistThemeToCache()
      }
    } catch (error) {
      // Silent failure
      console.warn('[Theme] Failed to reload from Supabase:', error)
    }
  }

  // Watch for theme changes and apply to DOM
  watch(theme, () => {
    if (initialized.value) {
      applyThemeToDom()
    }
  })

  return {
    theme,
    initialized,
    setTheme,
    initialize,
    reloadFromSupabase,
    detectSystemPreference
  }
})
