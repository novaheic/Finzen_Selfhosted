<template>
  <Teleport to="body">
    <Transition
      enter-active-class="transition-all duration-200 ease-out"
      enter-from-class="opacity-0"
      enter-to-class="opacity-100"
      leave-active-class="transition-all duration-150 ease-in"
      leave-from-class="opacity-100"
      leave-to-class="opacity-0"
    >
      <div
        v-if="isVisible"
        class="fixed inset-0 flex items-center justify-center bg-black/50 backdrop-blur-sm z-[9998] p-4"
        @mousedown.self="handleBackdropClick"
      >
        <Transition
          enter-active-class="transition-all duration-200 ease-out"
          enter-from-class="opacity-0 scale-95"
          enter-to-class="opacity-100 scale-100"
          leave-active-class="transition-all duration-150 ease-in"
          leave-from-class="opacity-100 scale-100"
          leave-to-class="opacity-0 scale-95"
        >
          <div
            v-if="isVisible"
            class="bg-[#ECECEC] dark:bg-[#1B1B1B] rounded-[15px] shadow-xl w-full max-w-md"
            @click.stop
          >
            <div v-if="title" class="px-6 pt-6 pb-2">
              <h3 class="text-lg font-montserrat font-semibold text-black dark:text-white">
                {{ title }}
              </h3>
            </div>

            <div class="px-6" :class="title ? 'py-2' : 'pt-6 pb-4'">
              <p class="text-sm font-montserrat text-black/80 dark:text-white/80 whitespace-pre-line">
                {{ message }}
              </p>
            </div>

            <div class="flex gap-3 px-6 pb-6 pt-4">
              <button
                @click="handleCancel"
                class="flex-1 px-4 py-2.5 text-sm font-montserrat font-semibold rounded-lg bg-[#F9F9F9] dark:bg-[#111111] text-black/70 dark:text-white/70 hover:bg-[#E9E9E9] dark:hover:bg-[#1A1A1A] transition-colors"
              >
                {{ cancelText }}
              </button>
              <button
                @click="handleConfirm"
                :class="[
                  'flex-1 px-4 py-2.5 text-sm font-montserrat font-semibold rounded-lg transition-colors',
                  variant === 'danger'
                    ? 'bg-red-600 hover:bg-red-700 text-white'
                    : 'bg-blue-600 hover:bg-blue-700 text-white'
                ]"
              >
                {{ confirmText }}
              </button>
            </div>
          </div>
        </Transition>
      </div>
    </Transition>
  </Teleport>
</template>

<script setup lang="ts">
import { ref } from 'vue'

export interface ConfirmOptions {
  title?: string
  message: string
  confirmText?: string
  cancelText?: string
  variant?: 'default' | 'danger'
}

const isVisible = ref(false)
const title = ref<string | undefined>()
const message = ref('')
const confirmText = ref('OK')
const cancelText = ref('Cancel')
const variant = ref<'default' | 'danger'>('default')

let resolvePromise: ((value: boolean) => void) | null = null

const show = (options: ConfirmOptions): Promise<boolean> => {
  title.value = options.title
  message.value = options.message
  confirmText.value = options.confirmText || 'OK'
  cancelText.value = options.cancelText || 'Cancel'
  variant.value = options.variant || 'default'
  isVisible.value = true

  return new Promise((resolve) => {
    resolvePromise = resolve
  })
}

const handleConfirm = () => {
  isVisible.value = false
  resolvePromise?.(true)
  resolvePromise = null
}

const handleCancel = () => {
  isVisible.value = false
  resolvePromise?.(false)
  resolvePromise = null
}

const handleBackdropClick = () => {
  handleCancel()
}

defineExpose({ show })
</script>
