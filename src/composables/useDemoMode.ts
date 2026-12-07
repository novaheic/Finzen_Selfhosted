import { computed } from 'vue'
import { useAuthStore } from '@/stores/auth'
import { useToastStore } from '@/stores/toast'

export function useDemoMode() {
  const auth = useAuthStore()
  const toast = useToastStore()

  const isDemoMode = computed(() => auth.isDemoMode)

  /**
   * Guards a write operation. Returns true if blocked (demo mode active).
   * Shows a toast notification when blocked.
   */
  function guardWrite(): boolean {
    if (isDemoMode.value) {
      toast.show({
        message: 'This is a demo account. Sign up to manage your own finances!',
        type: 'info',
      })
      return true
    }
    return false
  }

  return { isDemoMode, guardWrite }
}
