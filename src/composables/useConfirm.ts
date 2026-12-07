import { createApp } from 'vue'
import ConfirmDialog from '@/components/ConfirmDialog.vue'
import type { ConfirmOptions } from '@/components/ConfirmDialog.vue'

let confirmInstance: { show: (options: ConfirmOptions) => Promise<boolean> } | null = null
let mountedApp: ReturnType<typeof createApp> | null = null

/**
 * Initialize the global confirm dialog
 * Called once in main.ts
 */
export function initConfirmDialog() {
  if (confirmInstance) return

  const container = document.createElement('div')
  document.body.appendChild(container)

  mountedApp = createApp(ConfirmDialog)
  const instance = mountedApp.mount(container) as any
  confirmInstance = instance
}

/**
 * Show a confirmation dialog
 * Drop-in replacement for window.confirm()
 */
export function useConfirm() {
  const confirm = async (
    message: string,
    options?: Partial<Omit<ConfirmOptions, 'message'>>
  ): Promise<boolean> => {
    if (!confirmInstance) {
      console.warn('[useConfirm] Dialog not initialized, falling back to native confirm')
      return window.confirm(message)
    }

    return confirmInstance.show({
      message,
      ...options
    })
  }

  return { confirm }
}
