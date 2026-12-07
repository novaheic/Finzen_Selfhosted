<template>
  <div
    class="fixed inset-0 flex items-center justify-center bg-[#E9E9E9]/80 dark:bg-[#121212]/80 backdrop-blur-sm z-[100] p-4"
    @mousedown.self="handleBackdropMouseDown"
    @mouseup.self="handleBackdropMouseUp"
  >
    <div
      class="bg-[#ECECEC] dark:bg-[#1B1B1B] rounded-[15px] shadow-[2px_4px_25px_0px_rgba(0,0,0,0.12)] dark:shadow-[2px_4px_30px_0px_rgba(0,0,0,0.09)] w-full max-w-md max-h-[90vh] flex flex-col border-0"
    >
      <!-- Fixed Header -->
      <div class="flex justify-between items-center px-8 pt-8 pb-4 border-0">
        <h2 class="text-xl font-montserrat font-semibold text-black dark:text-white border-0">
          Report a Bug
        </h2>
        <button
          @click="handleClose"
          class="text-black/60 dark:text-white/60 hover:text-black dark:hover:text-white text-2xl font-bold leading-none border-0 transition-colors"
        >
          &times;
        </button>
      </div>

      <!-- Loading state while checking Sentry availability -->
      <div v-if="checkingSentry" class="flex-1 flex items-center justify-center px-8 pb-8">
        <div class="text-center">
          <div class="animate-spin w-8 h-8 border-2 border-orange-500 border-t-transparent rounded-full mx-auto mb-3"></div>
          <p class="text-sm font-montserrat text-black/60 dark:text-white/60">Loading...</p>
        </div>
      </div>

      <!-- Blocked state - show email fallback -->
      <div v-else-if="sentryBlocked" class="flex-1 flex flex-col px-8 pb-8">
        <div class="flex-1 flex flex-col items-center justify-center text-center space-y-4">
          <!-- Warning icon -->
          <div class="w-16 h-16 rounded-full bg-orange-100 dark:bg-orange-900/20 flex items-center justify-center">
            <svg class="w-8 h-8 text-orange-600 dark:text-orange-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
            </svg>
          </div>

          <div class="space-y-2">
            <h3 class="text-base font-montserrat font-semibold text-black dark:text-white">
              Bug reporting unavailable
            </h3>
            <p class="text-sm font-montserrat text-black/60 dark:text-white/60 max-w-xs">
              Contact your instance operator to report the issue.
            </p>
          </div>

        </div>

        <button
          type="button"
          @click="handleClose"
          class="mt-6 w-full px-4 py-2.5 text-sm font-montserrat font-semibold rounded-lg bg-[#F9F9F9] dark:bg-[#111111] text-black/70 dark:text-white/70 hover:bg-[#E9E9E9] dark:hover:bg-[#1A1A1A] transition-colors border-0"
        >
          Close
        </button>
      </div>

      <!-- Normal form when Sentry is available -->
      <form v-else @submit.prevent="submitBugReport" class="flex flex-col flex-1 min-h-0 border-0">
        <!-- Scrollable Form Content -->
        <div class="relative flex-1 min-h-0 flex flex-col">
          <div
            class="flex-1 min-h-0 overflow-y-auto px-8 space-y-4 border-0 pb-2"
          >
            <!-- Description -->
            <div class="border-0">
              <label
                class="block text-sm font-montserrat font-medium text-black/80 dark:text-white/80 mb-2 border-0"
              >
                What happened? *
              </label>
              <textarea
                v-model="form.description"
                rows="4"
                placeholder="Describe the bug or issue you encountered..."
                class="input w-full text-sm placeholder:text-black/50 dark:placeholder:text-white/50 font-montserrat font-medium border-0 bg-[#F9F9F9] dark:bg-[#111111] resize-none"
                :class="validationErrors.description ? 'error-border' : ''"
                required
              ></textarea>
              <p
                v-if="validationErrors.description"
                class="text-red-600 dark:text-red-400 text-xs font-montserrat font-medium mt-1.5 border-0"
              >
                {{ validationErrors.description }}
              </p>
            </div>

            <!-- Screenshot Upload -->
            <div class="border-0">
              <label
                class="block text-sm font-montserrat font-medium text-black/80 dark:text-white/80 mb-2 border-0"
              >
                Add Screenshot (Optional)
              </label>
              <div class="space-y-3">
                <!-- File Input -->
                <div class="relative">
                  <input
                    type="file"
                    ref="fileInputRef"
                    accept="image/*"
                    @change="handleFileSelect"
                    class="hidden"
                  />
                  <button
                    type="button"
                    @click="fileInputRef?.click()"
                    class="w-full px-4 py-3 text-sm font-montserrat font-medium rounded-lg border-2 border-dashed border-black/20 dark:border-white/20 bg-[#F9F9F9] dark:bg-[#111111] hover:border-orange-500 dark:hover:border-orange-500 transition-colors text-black/70 dark:text-white/70"
                  >
                    {{ screenshot ? 'Change Screenshot' : 'Upload' }}
                  </button>
                </div>

                <!-- Screenshot Preview -->
                <div v-if="screenshot" class="relative border-0">
                  <img
                    :src="screenshotPreview || ''"
                    alt="Screenshot preview"
                    class="w-full rounded-lg border border-black/10 dark:border-white/10 max-h-48 object-contain bg-[#F9F9F9] dark:bg-[#111111]"
                  />
                  <button
                    type="button"
                    @click="removeScreenshot"
                    class="absolute top-2 right-2 p-1.5 bg-red-500 hover:bg-red-600 text-white rounded-full transition-colors"
                    title="Remove screenshot"
                  >
                    <svg
                      class="w-4 h-4"
                      fill="none"
                      stroke="currentColor"
                      viewBox="0 0 24 24"
                    >
                      <path
                        stroke-linecap="round"
                        stroke-linejoin="round"
                        stroke-width="2"
                        d="M6 18L18 6M6 6l12 12"
                      />
                    </svg>
                  </button>
                </div>
              </div>
            </div>

            <!-- Current Page Info (Auto-filled) -->
            <div class="border-0">
              <p class="text-xs font-montserrat text-black/50 dark:text-white/50 border-0">
                Current page: <span class="font-medium">{{ currentRoute }}</span>
              </p>
            </div>

            <!-- Success/Error Messages -->
            <div v-if="successMessage" class="p-3 bg-green-100 dark:bg-green-900/20 rounded-lg border border-green-300 dark:border-green-700">
              <p class="text-sm text-green-800 dark:text-green-300 font-montserrat">
                {{ successMessage }}
              </p>
            </div>
            <div v-if="errorMessage" class="p-3 bg-red-100 dark:bg-red-900/20 rounded-lg border border-red-300 dark:border-red-700">
              <p class="text-sm text-red-800 dark:text-red-300 font-montserrat">
                {{ errorMessage }}
              </p>
            </div>
          </div>
        </div>

        <!-- Fixed Footer -->
        <div class="px-8 pt-4 pb-8 border-t border-black/10 dark:border-white/10 border-0">
          <!-- Alternative contact info -->
          <p class="text-xs font-montserrat text-black/50 dark:text-white/50 text-center mb-3 border-0">
            Having trouble? Contact your instance operator.
          </p>

          <div class="flex gap-3">
            <button
              type="button"
              @click="handleClose"
              class="flex-1 px-4 py-2.5 text-sm font-montserrat font-semibold rounded-lg bg-[#F9F9F9] dark:bg-[#111111] text-black/70 dark:text-white/70 hover:bg-[#E9E9E9] dark:hover:bg-[#1A1A1A] transition-colors border-0"
            >
              Cancel
            </button>
            <button
              type="submit"
              :disabled="submitting || !form.description.trim()"
              class="flex-1 px-4 py-2.5 text-sm font-montserrat font-semibold rounded-lg bg-orange-600 hover:bg-orange-700 text-white disabled:opacity-50 disabled:cursor-not-allowed transition-colors border-0"
            >
              {{ submitting ? 'Sending...' : 'Send Report' }}
            </button>
          </div>
        </div>
      </form>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, onMounted } from 'vue'
import { useRoute } from 'vue-router'
import * as Sentry from '@sentry/vue'
import { useConfirm } from '@/composables/useConfirm'

const emit = defineEmits<{
  close: []
}>()

const route = useRoute()
const fileInputRef = ref<HTMLInputElement | null>(null)
const { confirm } = useConfirm()

const form = ref({
  description: '',
})

const screenshot = ref<File | null>(null)
const screenshotPreview = ref<string | null>(null)
const submitting = ref(false)
const successMessage = ref<string | null>(null)
const errorMessage = ref<string | null>(null)
const validationErrors = ref<{
  description?: string
}>({})

// Sentry blocking detection
const sentryBlocked = ref(false)
const checkingSentry = ref(true)

const checkSentryAvailability = async () => {
  try {
    const sentryDsn = import.meta.env.VITE_SENTRY_DSN
    if (!sentryDsn) {
      sentryBlocked.value = true
      return
    }

    // Extract the ingest host from DSN (format: https://<key>@<host>/<project>)
    const dsnMatch = sentryDsn.match(/https:\/\/[^@]+@([^/]+)/)
    if (!dsnMatch) {
      sentryBlocked.value = true
      return
    }

    const sentryHost = dsnMatch[1]
    const controller = new AbortController()
    const timeoutId = setTimeout(() => controller.abort(), 3000)

    await fetch(`https://${sentryHost}/`, {
      method: 'HEAD',
      mode: 'no-cors',
      signal: controller.signal,
    })

    clearTimeout(timeoutId)
    sentryBlocked.value = false
  } catch {
    sentryBlocked.value = true
  } finally {
    checkingSentry.value = false
  }
}

onMounted(() => {
  checkSentryAvailability()
})

const currentRoute = computed(() => {
  return route.path || 'Unknown'
})

// Check if there's unsaved content
const hasUnsavedContent = computed(() => {
  return form.value.description.trim().length > 0 || screenshot.value !== null
})

const handleClose = async () => {
  // Check if there's unsaved content
  if (hasUnsavedContent.value) {
    const confirmed = await confirm('You have unsaved changes. Are you sure you want to leave? Your input will not be saved.', {
      title: 'Unsaved Changes',
      confirmText: 'Leave',
      cancelText: 'Stay',
      variant: 'default'
    })
    if (!confirmed) {
      return // Don't close if user cancels
    }
  }
  // Close the modal
  emit('close')
}

let backdropMouseDown = false

const handleBackdropMouseDown = () => {
  backdropMouseDown = true
}

const handleBackdropMouseUp = () => {
  if (backdropMouseDown) {
    handleClose()
  }
  backdropMouseDown = false
}

const handleFileSelect = (event: Event) => {
  const target = event.target as HTMLInputElement
  const file = target.files?.[0]
  
  if (file) {
    // Validate file type
    if (!file.type.startsWith('image/')) {
      errorMessage.value = 'Please select an image file'
      setTimeout(() => {
        errorMessage.value = null
      }, 5000)
      return
    }

    // Validate file size (max 2MB to protect against Sentry quota limits)
    const maxSize = 2 * 1024 * 1024 // 2MB
    if (file.size > maxSize) {
      errorMessage.value = `Screenshot must be smaller than 2MB (current: ${(file.size / 1024 / 1024).toFixed(2)}MB). Please compress or resize the image.`
      setTimeout(() => {
        errorMessage.value = null
      }, 5000)
      return
    }

    screenshot.value = file
    
    // Create preview
    const reader = new FileReader()
    reader.onload = (e) => {
      screenshotPreview.value = e.target?.result as string
    }
    reader.readAsDataURL(file)
  }
}

const removeScreenshot = () => {
  screenshot.value = null
  screenshotPreview.value = null
  if (fileInputRef.value) {
    fileInputRef.value.value = ''
  }
}

const validateForm = (): boolean => {
  validationErrors.value = {}
  
  if (!form.value.description.trim()) {
    validationErrors.value.description = 'Please describe the bug'
    return false
  }

  if (form.value.description.trim().length < 10) {
    validationErrors.value.description = 'Please provide more details (at least 10 characters)'
    return false
  }

  return true
}

const submitBugReport = async () => {
  // Clear previous messages
  successMessage.value = null
  errorMessage.value = null

  // Validate form
  if (!validateForm()) {
    return
  }

  submitting.value = true

  try {
    // Prepare context for Sentry
    const bugReportContext: Record<string, any> = {
      description: form.value.description,
      route: currentRoute.value,
      timestamp: new Date().toISOString(),
      userAgent: navigator.userAgent,
      url: window.location.href,
    }

    // Send bug report to Sentry with context and optional screenshot attachment
    Sentry.withScope((scope) => {
      scope.setContext('bugReport', bugReportContext)
      scope.setLevel('info')
      scope.setTag('reportType', 'user_bug_report')
      
      // If screenshot exists, attach it as a file attachment
      // This will make it visible in Sentry's UI under "Attachments" tab
      if (screenshot.value && screenshotPreview.value) {
        // Convert base64 to Uint8Array for attachment
        const base64Data = screenshotPreview.value.split(',')[1]
        const binaryString = atob(base64Data)
        const bytes = new Uint8Array(binaryString.length)
        for (let i = 0; i < binaryString.length; i++) {
          bytes[i] = binaryString.charCodeAt(i)
        }
        
        // Add as attachment - this will show up in Sentry's "Attachments" section
        scope.addAttachment({
          filename: screenshot.value.name || 'screenshot.png',
          data: bytes,
          contentType: screenshot.value.type || 'image/png',
        })
        
        bugReportContext.hasScreenshot = true
        bugReportContext.screenshotFilename = screenshot.value.name || 'screenshot.png'
      }
      
      // Send as a message to Sentry
      const message = `Bug Report: ${form.value.description.substring(0, 100)}${form.value.description.length > 100 ? '...' : ''}`
      Sentry.captureMessage(message, 'info')
    })

    // Show success message
    successMessage.value = 'Bug report sent successfully! Thank you for helping us improve Finzen.'

    // Reset form after a short delay
    setTimeout(() => {
      form.value.description = ''
      removeScreenshot()
      emit('close')
    }, 2000)
  } catch (error) {
    console.error('Failed to submit bug report:', error)
    errorMessage.value = 'Failed to send bug report. Please try again or contact support.'
  } finally {
    submitting.value = false
  }
}
</script>

<style scoped>
.error-border {
  border-color: rgb(239 68 68) !important;
  border-width: 1px !important;
}
</style>
