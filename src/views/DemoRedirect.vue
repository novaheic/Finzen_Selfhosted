<template>
  <div class="fixed inset-0 flex items-center justify-center bg-[#E9E9E9] dark:bg-[#121212] z-50">
    <div class="text-center">
      <div class="animate-spin w-8 h-8 border-2 border-primary-600 border-t-transparent rounded-full mx-auto mb-4"></div>
      <p class="text-sm font-montserrat text-black/60 dark:text-white/60">
        {{ error ? 'Demo unavailable' : 'Loading demo...' }}
      </p>
      <p v-if="error" class="text-sm text-red-500 mt-2">{{ error }}</p>
      <router-link v-if="error" to="/login" class="text-sm text-primary-600 hover:underline mt-4 inline-block">
        Back to login
      </router-link>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, onMounted } from 'vue'
import { useRouter } from 'vue-router'
import { useAuthStore } from '@/stores/auth'

const router = useRouter()
const auth = useAuthStore()
const error = ref('')

onMounted(async () => {
  // If already signed in as demo user, redirect immediately
  if (auth.isDemoMode && auth.user) {
    router.replace('/')
    return
  }

  // If signed in as a real user, sign out first
  if (auth.user && !auth.isDemoMode) {
    await auth.signOut({ remote: false })
  }

  // Sign in as demo
  const err = await auth.signInAsDemo()
  if (err) {
    error.value = 'Could not load demo. Please try again later.'
    return
  }

  router.replace('/')
})
</script>
