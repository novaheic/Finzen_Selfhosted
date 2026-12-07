import { defineStore } from 'pinia'
import { ref } from 'vue'

export type ToastType = 'error' | 'warning' | 'success' | 'info'

export interface Toast {
  message: string
  type: ToastType
  action?: {
    label: string
    handler: () => void
  }
}

export const useToastStore = defineStore('toast', () => {
  const current = ref<Toast | null>(null)
  let hideTimeout: ReturnType<typeof setTimeout> | null = null

  const show = (toast: Toast, durationMs = 5000) => {
    // Clear any existing timeout
    if (hideTimeout) {
      clearTimeout(hideTimeout)
      hideTimeout = null
    }

    current.value = toast

    // Auto-hide after duration (0 = stay until dismissed)
    if (durationMs > 0) {
      hideTimeout = setTimeout(() => {
        current.value = null
      }, durationMs)
    }
  }

  const hide = () => {
    if (hideTimeout) {
      clearTimeout(hideTimeout)
      hideTimeout = null
    }
    current.value = null
  }

  // Convenience methods
  const error = (message: string, action?: Toast['action']) => {
    show({ message, type: 'error', action }, action ? 0 : 5000)
  }

  const warning = (message: string, action?: Toast['action']) => {
    show({ message, type: 'warning', action }, action ? 0 : 5000)
  }

  const success = (message: string) => {
    show({ message, type: 'success' }, 3000)
  }

  const networkError = (retryHandler?: () => void) => {
    show({
      message: 'Connection issue. Please check your network.',
      type: 'error',
      action: retryHandler ? { label: 'Retry', handler: retryHandler } : undefined
    }, retryHandler ? 0 : 8000)
  }

  return { current, show, hide, error, warning, success, networkError }
})
