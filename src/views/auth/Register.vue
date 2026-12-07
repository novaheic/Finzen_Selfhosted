<template>
  <div class="flex flex-col items-center justify-center min-h-screen">
    <!-- Show loading spinner if authenticated (during redirect) -->
    <div v-if="isAuthenticated" class="flex flex-col items-center">
      <svg class="animate-spin h-8 w-8 text-gray-600" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
        <circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4"></circle>
        <path class="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
      </svg>
      <p class="mt-3 text-sm text-gray-600">Loading dashboard...</p>
    </div>
    
    <!-- Show register form if not authenticated -->
    <AuthModal v-else initial-mode="register" />
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useAuthStore } from '@/stores/auth'
import AuthModal from '@/components/AuthModal.vue'

const auth = useAuthStore()
const isAuthenticated = computed(() => !!auth.user && !auth.loading)
</script> 