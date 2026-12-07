<template>
  <div class="fixed inset-0 flex items-center justify-center bg-[#E9E9E9] dark:bg-[#121212] z-50 border-0">
    <div class="bg-[#ECECEC] dark:bg-[#1B1B1B] rounded-[15px] p-8 w-full max-w-sm shadow-[2px_4px_25px_0px_rgba(0,0,0,0.12)] dark:shadow-[2px_4px_30px_0px_rgba(0,0,0,0.09)] border-0">
      <!-- Logo -->
      <div class="flex justify-center mb-6 border-0">
        <img :src="logoLight" alt="Finzen Logo" class="h-16 dark:hidden border-0" />
        <img :src="logoDark" alt="Finzen Logo" class="h-16 hidden dark:block border-0" />
      </div>
      
      <!-- Title -->
      <h2 class="text-xl font-montserrat font-semibold mb-4 text-center text-black dark:text-white border-0">Reset Password</h2>
      
      <!-- Validating state -->
      <div v-if="!canUpdate" class="text-center border-0">
        <p class="text-sm font-montserrat font-normal text-[#2D2D2D] dark:text-[#E0E0E0]">Validating reset link…</p>
      </div>
      
      <!-- Reset password form -->
      <form v-else @submit.prevent="updatePassword" class="border-0">
        <!-- New password field with icon -->
        <div class="relative mb-2 border-0">
          <div class="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none border-0">
            <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" class="w-4 h-4 text-black/50 dark:text-white/50 border-0">
              <path stroke-linecap="round" stroke-linejoin="round" d="M16.5 10.5V6.75a4.5 4.5 0 10-9 0v3.75m-.75 11.25h10.5a2.25 2.25 0 002.25-2.25v-6.75a2.25 2.25 0 00-2.25-2.25H6.75a2.25 2.25 0 00-2.25 2.25v6.75a2.25 2.25 0 002.25 2.25z" />
            </svg>
          </div>
          <input
            v-model="password"
            type="password"
            placeholder="New password"
            class="input pl-9 h-10 text-sm placeholder:text-black/50 dark:placeholder:text-white/50 font-montserrat font-medium border-0 bg-[#F9F9F9] dark:bg-[#111111] text-black dark:text-white"
            autocomplete="new-password"
            required
            minlength="8"
          />
        </div>
        
        <!-- Confirm password field with icon -->
        <div class="relative mb-4 border-0">
          <div class="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none border-0">
            <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" class="w-4 h-4 text-black/50 dark:text-white/50 border-0">
              <path stroke-linecap="round" stroke-linejoin="round" d="M16.5 10.5V6.75a4.5 4.5 0 10-9 0v3.75m-.75 11.25h10.5a2.25 2.25 0 002.25-2.25v-6.75a2.25 2.25 0 00-2.25-2.25H6.75a2.25 2.25 0 00-2.25 2.25v6.75a2.25 2.25 0 002.25 2.25z" />
            </svg>
          </div>
          <input
            v-model="confirm"
            type="password"
            placeholder="Confirm new password"
            class="input pl-9 h-10 text-sm placeholder:text-black/50 dark:placeholder:text-white/50 font-montserrat font-medium border-0 bg-[#F9F9F9] dark:bg-[#111111] text-black dark:text-white"
            autocomplete="new-password"
            required
            minlength="8"
          />
        </div>
        
        <button 
          class="btn w-full font-montserrat font-semibold bg-black text-white dark:bg-white dark:text-black hover:opacity-90 transition-opacity border-0 h-10" 
          type="submit" 
          :disabled="saving"
        >
          {{ saving ? 'Updating…' : 'Update password' }}
        </button>
        
        <div v-if="message" class="text-green-600 text-sm mt-2 text-center font-montserrat border-0">{{ message }}</div>
        <div v-if="error" class="text-red-500 text-sm mt-2 text-center font-montserrat border-0">{{ error }}</div>
      </form>
      
      <div class="mt-4 text-center border-0">
        <button
          type="button"
          class="text-primary-600 underline text-sm font-montserrat font-normal border-0"
          @click="cancelReset"
          :disabled="saving"
        >
          Cancel and return to login
        </button>
      </div>
    </div>
  </div>

</template>

<script setup lang="ts">
import { onMounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { supabaseRequest } from '@/supabase/request'
import { useAuthStore } from '@/stores/auth'
// Import logos as assets - Vite will inline them automatically (under 6KB)
import logoLight from '@/assets/icons/logo-light.webp'
import logoDark from '@/assets/icons/logo-dark.webp'

const router = useRouter()
const auth = useAuthStore()

const password = ref('')
const confirm = ref('')
const error = ref<string | null>(null)
const message = ref<string | null>(null)
const saving = ref(false)
const canUpdate = ref(false)

onMounted(async () => {
  // For email/password reset, Supabase will redirect here with a short-lived session
  // In v2, you may need to exchange the code; but for reset flow with redirectTo,
  // the SDK auto-handles and you can call updateUser directly if a session exists.
  const { data } = await supabaseRequest<{ session: any }>(
    client => client.auth.getSession(),
    { context: 'passwordReset.getSession', suppressAuthHandling: true, returnResponse: true }
  )
  canUpdate.value = !!data?.session

  if (data?.session) {
    // Check if this is a recovery session by examining the URL hash
    const isRecoverySession = window.location.hash.includes('type=recovery')

    if (isRecoverySession) {
      // Set a flag in user metadata to track that password reset is required
      // This prevents access to the app until reset is complete
      await supabaseRequest<any>(
        client => client.auth.updateUser({
          data: { password_reset_required: true }
        }),
        { context: 'passwordReset.setResetFlag', suppressAuthHandling: true, returnResponse: true }
      )
    }
  }
})

// Watch for password reset completion in any tab
// When reset completes, redirect ALL tabs on the reset page to dashboard
// This handles both tabs with recovery hash AND tabs forced to reset page by router guard
// CRITICAL: Use flush: 'sync' to fire BEFORE component re-renders and unmounts
watch(() => auth.passwordResetRequired, (required) => {
  // If password reset is no longer required and we're on the reset page, redirect to dashboard
  if (!required && router.currentRoute.value.path === '/auth/reset') {
    // Clear hash if present (for tabs with recovery session)
    if (window.location.hash) {
      window.history.replaceState(null, '', window.location.pathname + window.location.search)
    }
    router.push({ name: 'dashboard' })
  }
}, { flush: 'sync' })

const updatePassword = async () => {
  error.value = null
  message.value = null
  if (password.value !== confirm.value) {
    error.value = 'Passwords do not match'
    return
  }
  saving.value = true
  try {
    // Update password AND clear the reset flag in one call
    const { error: err } = await supabaseRequest<any>(
      client => client.auth.updateUser({
        password: password.value,
        data: { password_reset_required: false }
      }),
      { context: 'passwordReset.updatePassword', suppressAuthHandling: true, returnResponse: true, retries: 1 }
    )

    if (err) {
      error.value = err.message
    } else {
      message.value = 'Password updated successfully! Redirecting to dashboard...'

      // Wait a moment for auth state to update, then redirect to dashboard
      // User stays logged in with their new password
      setTimeout(() => {
        // Clear the recovery token from URL hash just before navigation
        // This keeps the form mounted and visible during the success message display
        window.history.replaceState(null, '', window.location.pathname + window.location.search)
        router.push({ name: 'dashboard' })
      }, 1500)
    }
  } catch (e) {
    error.value = e instanceof Error ? e.message : 'Failed to update password'
  } finally {
    saving.value = false
  }
}

const cancelReset = async () => {
  try {
    // Clear the reset flag and sign out
    await supabaseRequest<any>(
      client => client.auth.updateUser({
        data: { password_reset_required: false }
      }),
      { context: 'passwordReset.cancelReset', suppressAuthHandling: true, returnResponse: true }
    )
    await auth.signOut()

    // Redirect to login
    router.push({ name: 'login' })
  } catch (e) {
    error.value = e instanceof Error ? e.message : 'Failed to cancel'
  }
}
</script>

<style scoped>
.input { 
  @apply w-full rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500;
}
.btn { 
  @apply rounded-lg px-3 py-2 font-medium;
}
</style>


