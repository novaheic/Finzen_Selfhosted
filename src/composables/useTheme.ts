import { storeToRefs } from 'pinia'
import { useThemeStore } from '@/stores/theme'

export const useTheme = () => {
  const store = useThemeStore()

  const { theme, initialized } = storeToRefs(store)
  const { setTheme, initialize, detectSystemPreference } = store

  return {
    theme,
    initialized,
    setTheme,
    initialize,
    detectSystemPreference
  }
}
