<template>
  <div class="fixed inset-0 flex items-center justify-center bg-[#E9E9E9] dark:bg-[#121212] z-50">
    <div class="bg-[#ECECEC] dark:bg-[#1B1B1B] rounded-[15px] p-8 w-full max-w-sm shadow-[2px_4px_25px_0px_rgba(0,0,0,0.12)] dark:shadow-[2px_4px_30px_0px_rgba(0,0,0,0.09)] border-0">
      <!-- Logo -->
      <div class="flex justify-center mb-6 border-0">
        <img :src="logoLight" alt="Finzen Logo" class="h-16 dark:hidden border-0" />
        <img :src="logoDark" alt="Finzen Logo" class="h-16 hidden dark:block border-0" />
      </div>
      <!-- Title -->
      <h2 class="text-xl font-montserrat font-semibold mb-4 text-center text-black dark:text-white border-0">{{ mode === 'login' ? 'Login' : 'Register' }}</h2>
      <div v-if="queryMessage" class="text-sm mb-4 p-3 rounded border-0" :class="queryMessageType === 'error' ? 'text-red-600 bg-red-50' : 'text-green-600 bg-green-50'">
        {{ queryMessage }}
      </div>
      <form @submit.prevent="handleSubmit" class="border-0">
        <!-- Email field with icon -->
        <div class="relative mb-2 border-0">
          <div class="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none border-0">
            <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" class="w-4 h-4 text-black/50 dark:text-white/50 border-0">
              <path stroke-linecap="round" stroke-linejoin="round" d="M21.75 6.75v10.5a2.25 2.25 0 01-2.25 2.25h-15a2.25 2.25 0 01-2.25-2.25V6.75m19.5 0A2.25 2.25 0 0019.5 4.5h-15a2.25 2.25 0 00-2.25 2.25m19.5 0v.243a2.25 2.25 0 01-1.07 1.916l-7.5 4.615a2.25 2.25 0 01-2.36 0L3.32 8.91a2.25 2.25 0 01-1.07-1.916V6.75" />
            </svg>
          </div>
          <input
            v-model="email"
            type="email"
            placeholder="Email"
            class="input pl-9 h-10 text-sm placeholder:text-black/50 dark:placeholder:text-white/50 font-montserrat font-medium border-0 bg-[#F9F9F9] dark:bg-[#111111]"
            autocomplete="email"
            required
          />
        </div>
        <!-- Password field with icon -->
        <div class="relative mb-4 border-0">
          <div class="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none border-0">
            <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" class="w-4 h-4 text-black/50 dark:text-white/50 border-0">
              <path stroke-linecap="round" stroke-linejoin="round" d="M16.5 10.5V6.75a4.5 4.5 0 10-9 0v3.75m-.75 11.25h10.5a2.25 2.25 0 002.25-2.25v-6.75a2.25 2.25 0 00-2.25-2.25H6.75a2.25 2.25 0 00-2.25 2.25v6.75a2.25 2.25 0 002.25 2.25z" />
            </svg>
          </div>
          <input
            v-model="password"
            type="password"
            placeholder="Password"
            class="input pl-9 h-10 text-sm placeholder:text-black/50 dark:placeholder:text-white/50 font-montserrat font-medium border-0 bg-[#F9F9F9] dark:bg-[#111111]"
            :autocomplete="mode === 'login' ? 'current-password' : 'new-password'"
            required
          />
        </div>
        <!-- Terms and conditions checkbox (register mode only) -->
        <div v-if="mode === 'register'" class="mb-4 border-0">
          <label class="flex items-center cursor-pointer border-0">
            <input
              ref="termsCheckbox"
              v-model="acceptTerms"
              type="checkbox"
              required
              class="w-4 h-4 rounded border border-gray-300 dark:border-gray-600 bg-[#F9F9F9] dark:bg-[#111111] text-primary-600 focus:ring-primary-500 focus:ring-2 cursor-pointer accent-primary-600"
              @invalid="setTermsValidationMessage"
              @change="clearTermsValidationMessage"
            />
            <span class="ml-2 text-sm font-montserrat font-normal text-black dark:text-white border-0 leading-tight">
              I accept the 
              <button 
                type="button"
                @click.stop="openLegalDocument('terms')"
                class="text-indigo-600 dark:text-indigo-400 hover:underline font-semibold"
              >
                Terms
              </button>
              and 
              <button 
                type="button"
                @click.stop="openLegalDocument('privacy')"
                class="text-indigo-600 dark:text-indigo-400 hover:underline font-semibold"
              >
                Privacy Policy
              </button>
              *
            </span>
          </label>
        </div>
        <!-- Marketing email opt-in checkbox (register mode only) -->
        <div v-if="mode === 'register'" class="mb-4 border-0">
          <label class="flex items-center cursor-pointer border-0">
            <input
              v-model="marketingOptIn"
              type="checkbox"
              class="w-4 h-4 rounded border border-gray-300 dark:border-gray-600 bg-[#F9F9F9] dark:bg-[#111111] text-primary-600 focus:ring-primary-500 focus:ring-2 cursor-pointer accent-primary-600"
            />
            <span class="ml-2 text-xs font-montserrat font-normal text-black dark:text-white border-0 leading-tight">
              Send me occasional updates and offers
            </span>
          </label>
        </div>
        <button
          class="btn w-full font-montserrat font-semibold bg-black text-white dark:bg-white dark:text-black hover:opacity-90 transition-opacity border-0"
          type="submit"
          :disabled="loading"
        >
          {{ mode === 'login' ? 'Login' : 'Register' }}
        </button>
        <div v-if="error" class="text-red-500 mt-2 text-sm border-0 text-center" v-html="error"></div>
        <div v-if="mode === 'register' && successMessage" class="text-green-600 mt-2 text-sm border-0 text-center">{{ successMessage }}</div>
        <div
          v-if="mode === 'register' && showSwitchToLogin"
          class="mt-3 text-center border-0"
        >
          <button
            type="button"
            class="text-primary-600 underline text-sm border-0"
            @click="toggleMode"
          >
            Switch to Login
          </button>
        </div>
        <div
          v-if="mode === 'login' && showForgotPassword"
          class="mt-3 text-center border-0"
        >
          <button
            type="button"
            class="text-primary-600 underline text-sm border-0"
            @click="sendResetEmail"
            :disabled="resetting || !email || resetRateLimited"
          >
            {{ resetting ? 'Sending reset email…' : resetRateLimited ? `Resend (${RateLimiter.formatCooldown(resetCooldownRemaining)})` : 'Forgot password?' }}
          </button>
          <div v-if="resetMessage" class="text-green-600 text-xs mt-2 border-0">{{ resetMessage }}</div>
          <div v-if="resetError" class="text-red-500 text-xs mt-2 border-0">{{ resetError }}</div>
        </div>
      </form>
      <div class="mt-4 text-center border-0">
        <span v-if="mode === 'login'" class="text-sm font-montserrat font-normal text-[#2D2D2D] dark:text-[#E0E0E0] border-0">
          Need an account? 
          <button class="text-primary-600 underline font-montserrat font-normal border-0 text-sm" @click="toggleMode">
            Register
          </button>
        </span>
        <span v-else class="text-sm font-montserrat font-normal text-[#2D2D2D] dark:text-[#E0E0E0] border-0">
          Already have an account? 
          <button class="text-primary-600 underline font-montserrat font-normal border-0 text-sm" @click="toggleMode">
            Login
          </button>
        </span>
      </div>
      <!-- OR Divider -->
      <div class="mt-6 flex items-center justify-center border-0">
        <div class="flex-1 h-px bg-[#D1D1D1] dark:bg-[#373737] border-0"></div>
        <span class="px-4 text-xs font-montserrat font-normal text-[#2D2D2D] dark:text-[#E0E0E0] border-0">OR</span>
        <div class="flex-1 h-px bg-[#D1D1D1] dark:bg-[#373737] border-0"></div>
      </div>
      <!-- Google Sign In Button -->
      <div class="mt-6 flex justify-center border-0">
        <button
          type="button"
          class="w-[70px] h-[40px] bg-[#ECECEC] dark:bg-[#1B1B1B] rounded-lg flex items-center justify-center border-0 cursor-pointer outline-none focus:outline-none"
          :style="{ boxShadow: googleButtonShadow }"
          @click="handleGoogleSignIn"
        >
          <!-- Google G Logo SVG -->
          <svg width="24" height="24" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg" class="border-0 bg-transparent" style="background: transparent;">
            <path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" fill="#4285F4"/>
            <path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#34A853"/>
            <path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" fill="#FBBC05"/>
            <path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" fill="#EA4335"/>
          </svg>
        </button>
      </div>
      <!-- View Demo link -->
      <div class="mt-4 text-center border-0">
        <router-link
          to="/demo"
          class="text-xs font-montserrat font-normal text-black/30 dark:text-white/30 hover:text-black/60 dark:hover:text-white/60 transition-colors duration-200 border-0"
        >
          View Demo
        </router-link>
      </div>
    </div>

    <!-- Legal Document Modal -->
    <LegalDocumentModal
      v-if="showLegalModal"
      :document-type="currentLegalDoc"
      @close="showLegalModal = false"
    />
  </div>
</template>

<script setup lang="ts">
import { ref, computed, onMounted, onUnmounted, onBeforeMount, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useAuthStore } from '@/stores/auth'
import { supabaseRequest } from '@/supabase/request'
import { loginRateLimiter, passwordResetRateLimiter, RateLimiter } from '@/utils/rateLimiter'
import LegalDocumentModal from '@/components/LegalDocumentModal.vue'
import { trackEvent } from '@/utils/analytics'
// Import logos as assets - Vite will inline them automatically (under 6KB)
import logoLight from '@/assets/icons/logo-light.webp'
import logoDark from '@/assets/icons/logo-dark.webp'

// Props
const props = withDefaults(defineProps<{
  initialMode?: 'login' | 'register'
}>(), {
  initialMode: 'login'
})

const route = useRoute()
const router = useRouter()
const auth = useAuthStore()
const mode = ref<'login' | 'register'>(props.initialMode)
const email = ref('')
const password = ref('')
const acceptTerms = ref(false)
const marketingOptIn = ref(false)
const termsCheckbox = ref<HTMLInputElement | null>(null)
const error = ref<string | null>(null)
const loading = ref(false)
const resetting = ref(false)
const resetMessage = ref<string | null>(null)
const resetError = ref<string | null>(null)
const successMessage = ref<string | null>(null)
const queryMessage = ref<string | null>(null)
const queryMessageType = ref<string | null>(null)

// Rate limiting state
const loginRateLimited = ref(false)
const loginCooldownRemaining = ref(0)
const resetRateLimited = ref(false)
const resetCooldownRemaining = ref(0)
let loginCooldownInterval: ReturnType<typeof setInterval> | null = null
let resetCooldownInterval: ReturnType<typeof setInterval> | null = null

// Legal document modal state
const showLegalModal = ref(false)
const currentLegalDoc = ref<'privacy' | 'terms' | 'cookies' | 'impressum'>('privacy')

const openLegalDocument = (type: 'privacy' | 'terms' | 'cookies' | 'impressum') => {
  currentLegalDoc.value = type
  showLegalModal.value = true
}

// Check for message in query params before mount
onBeforeMount(() => {
  if (route.query.message) {
    queryMessage.value = route.query.message as string
    queryMessageType.value = (route.query.messageType as string) || null
  }
})

onMounted(() => {
  // Clear the query param from URL if message was set
  if (queryMessage.value && route.query.message) {
    router.replace({ path: route.path, query: {} })
  }

  // Check if currently rate limited on mount
  checkLoginRateLimit()
  checkResetRateLimit()
  
  // Set up dark mode observer
  darkModeObserver.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ['class']
  })

  // Preload heavy dependencies while user is filling out credentials
  // These will be cached by browser, so when dashboard loads they're instant
  // If user authenticates before preload completes, that's fine - browser handles it
  void Promise.all([
    import('chart.js'),
    import('vue-chartjs'),
    import('date-fns')
  ]).catch(() => {
    // Silently fail - not critical, just a performance optimization
    // Dependencies will load normally when needed
  })
})

// Watch for route changes to catch messages that arrive after mount
watch(() => route.query.message, (newMessage) => {
  if (newMessage && !queryMessage.value) {
    queryMessage.value = newMessage as string
    queryMessageType.value = (route.query.messageType as string) || null
  }
})

onUnmounted(() => {
  // Cleanup intervals
  if (loginCooldownInterval) {
    clearInterval(loginCooldownInterval)
  }
  if (resetCooldownInterval) {
    clearInterval(resetCooldownInterval)
  }
  
  // Cleanup dark mode observer
  darkModeObserver.disconnect()
})

const handleSubmit = async () => {
  loading.value = true
  error.value = null
  successMessage.value = null

  // Check rate limit for login attempts
  if (mode.value === 'login') {
    if (!loginRateLimiter.canAttempt(email.value)) {
      const remaining = loginRateLimiter.getRemainingCooldown(email.value)
      error.value = `Too many failed login attempts.<br>Please try again in ${RateLimiter.formatCooldown(remaining)}.`
      loading.value = false
      startLoginCooldownTimer()
      return
    }
  }

  // Enforce terms acceptance when registering (native validation is bypassed by preventDefault)
  if (mode.value === 'register' && !acceptTerms.value) {
    error.value = 'Please accept the terms and conditions.'
    loading.value = false
    if (termsCheckbox.value) {
      termsCheckbox.value.setCustomValidity('Required')
      termsCheckbox.value.reportValidity?.()
      termsCheckbox.value.focus()
    }
    return
  }

  let err
  if (mode.value === 'login') {
    err = await auth.signIn(email.value, password.value)

    // Record failed login attempt for rate limiting
    if (err) {
      loginRateLimiter.recordAttempt(email.value)

      // Check if this attempt triggered rate limiting
      if (!loginRateLimiter.canAttempt(email.value)) {
        const remaining = loginRateLimiter.getRemainingCooldown(email.value)
        error.value = `Too many failed login attempts.<br>Please try again in ${RateLimiter.formatCooldown(remaining)}.`
        loginRateLimited.value = true
        loginCooldownRemaining.value = remaining
        startLoginCooldownTimer()
        loading.value = false
        return
      }
    } else {
      // Clear rate limit on successful login
      loginRateLimiter.clear(email.value)
      loginRateLimited.value = false
      loginCooldownRemaining.value = 0

      // Track successful login
      trackEvent('user-login')
    }
  } else {
    err = await auth.signUp(email.value, password.value, marketingOptIn.value)
    
    // Note: Duplicate signup detection is handled automatically by database trigger
    // See migration: 20251130000000_handle_duplicate_signup_email.sql
    // The trigger sends a "you already have an account" email if the email is already registered
  }

  if (err) {
    // Detect duplicate email signup
    if (mode.value === 'register' && /user already registered/i.test(err.message)) {
      error.value = 'This email is already registered. Please log in instead.'
    } else if (mode.value === 'login' && (/invalid\s+login/i.test(err.message) || /invalid\s+credentials/i.test(err.message))) {
      error.value = 'Incorrect Email or Password'
    } else {
      error.value = err.message
    }
  }
  if (!err && mode.value === 'register') {
    successMessage.value = 'Check your inbox to confirm your email.'

    // Track successful registration
    trackEvent('user-register')
  }
  loading.value = false
}

const toggleMode = () => {
  mode.value = mode.value === 'login' ? 'register' : 'login'
  error.value = null
  resetMessage.value = null
  resetError.value = null
  successMessage.value = null
  acceptTerms.value = false
  marketingOptIn.value = false

  // Check rate limits when switching modes
  if (mode.value === 'login') {
    checkLoginRateLimit()
  }
}

const handleGoogleSignIn = async () => {
  loading.value = true
  error.value = null

  try {
    const err = await auth.signInWithGoogle()

    if (err) {
      error.value = err.message || 'Failed to sign in with Google'
    }
    // Note: If successful, the user will be redirected to Google for authentication
    // and then redirected back. The auth state change will be handled automatically.
  } catch (err) {
    error.value = err instanceof Error ? err.message : 'Failed to sign in with Google'
  } finally {
    loading.value = false
  }
}

const showForgotPassword = computed(() => {
  if (!error.value) return false
  return /invalid\s+login/i.test(error.value) || error.value === 'Incorrect Email or Password'
})

const isDarkMode = ref(document.documentElement.classList.contains('dark'))

// Watch for dark mode changes
const darkModeObserver = new MutationObserver(() => {
  isDarkMode.value = document.documentElement.classList.contains('dark')
})

const googleButtonShadow = computed(() => {
  if (isDarkMode.value) {
    // Dark mode: x 1, y 1, blur 3, spread 0, #000000, 100%
    return 'rgba(0,0,0,1) 1px 1px 3px 0px'
  } else {
    // Light mode: multiple shadows
    return 'rgba(255,255,255,0.24) -3px -3px 6px 0px, rgba(255,255,255,0.36) -1px -1px 2.5px 0px, rgba(0,0,0,0.16) 1px 1px 2px 0px, rgba(0,0,0,0.05) 4px 4px 7px 0px'
  }
})

const showSwitchToLogin = computed(() => {
  if (!error.value || mode.value !== 'register') return false
  return /already registered/i.test(error.value)
})

const sendResetEmail = async () => {
  resetMessage.value = null
  resetError.value = null

  // Check rate limit for password reset
  if (!passwordResetRateLimiter.canAttempt(email.value)) {
    const remaining = passwordResetRateLimiter.getRemainingCooldown(email.value)
    resetError.value = `Please wait ${RateLimiter.formatCooldown(remaining)} before requesting another reset.`
    startResetCooldownTimer()
    return
  }

  resetting.value = true
  try {
    const redirectTo = `${window.location.origin}/auth/reset`
    const { error: err } = await supabaseRequest<any>(
      client => client.auth.resetPasswordForEmail(email.value, { redirectTo }),
      { context: 'authModal.resetPassword', suppressAuthHandling: true, returnResponse: true, retries: 1 }
    )

    // Record attempt regardless of success (prevent email enumeration)
    passwordResetRateLimiter.recordAttempt(email.value)
    checkResetRateLimit()

    if (err) {
      resetError.value = err.message
    } else {
      resetMessage.value = 'Password reset email sent (if account exists). Check your inbox.'
    }
  } catch (e) {
    resetError.value = e instanceof Error ? e.message : 'Failed to send reset email'
  } finally {
    resetting.value = false
  }
}

// Rate limit helper functions
const checkLoginRateLimit = () => {
  if (!email.value) return

  const canAttempt = loginRateLimiter.canAttempt(email.value)
  loginRateLimited.value = !canAttempt

  if (!canAttempt) {
    loginCooldownRemaining.value = loginRateLimiter.getRemainingCooldown(email.value)
    startLoginCooldownTimer()
  }
}

const checkResetRateLimit = () => {
  if (!email.value) return

  const canAttempt = passwordResetRateLimiter.canAttempt(email.value)
  resetRateLimited.value = !canAttempt

  if (!canAttempt) {
    resetCooldownRemaining.value = passwordResetRateLimiter.getRemainingCooldown(email.value)
    startResetCooldownTimer()
  }
}

const startLoginCooldownTimer = () => {
  if (loginCooldownInterval) {
    clearInterval(loginCooldownInterval)
  }

  loginCooldownInterval = setInterval(() => {
    const remaining = loginRateLimiter.getRemainingCooldown(email.value)
    loginCooldownRemaining.value = remaining

    if (remaining <= 0) {
      loginRateLimited.value = false
      if (loginCooldownInterval) {
        clearInterval(loginCooldownInterval)
        loginCooldownInterval = null
      }
    }
  }, 100) // Update every 100ms for smooth countdown
}

const startResetCooldownTimer = () => {
  if (resetCooldownInterval) {
    clearInterval(resetCooldownInterval)
  }

  resetCooldownInterval = setInterval(() => {
    const remaining = passwordResetRateLimiter.getRemainingCooldown(email.value)
    resetCooldownRemaining.value = remaining

    if (remaining <= 0) {
      resetRateLimited.value = false
      if (resetCooldownInterval) {
        clearInterval(resetCooldownInterval)
        resetCooldownInterval = null
      }
    }
  }, 100) // Update every 100ms for smooth countdown
}

// Custom validation message for terms checkbox
const setTermsValidationMessage = (event: Event) => {
  const target = event.target as HTMLInputElement
  target.setCustomValidity('Required')
}

const clearTermsValidationMessage = (event: Event) => {
  const target = event.target as HTMLInputElement
  target.setCustomValidity('')
}
</script> 