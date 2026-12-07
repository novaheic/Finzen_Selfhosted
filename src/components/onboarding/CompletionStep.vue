<template>
  <div class="text-center space-y-6 py-8">
    <div class="mb-4 animate-bounce flex justify-center">
      <img :src="iconCompletion" alt="Completion" class="w-24 h-24 object-contain" />
    </div>
    <h1 class="text-3xl font-montserrat font-bold text-black dark:text-white">
      You're All Set!
    </h1>
    <p class="text-lg text-black/70 dark:text-white/70 max-w-md mx-auto leading-relaxed">
      Record transactions via the "Add Transaction" button in the navbar, or on the transaction page.
    </p>

    <p class="text-sm font-montserrat text-purple-600 dark:text-purple-400 max-w-md mx-auto">
      For more info check our <a href="https://docs.finzen.org" target="_blank" rel="noopener noreferrer" class="underline hover:no-underline font-semibold">docs</a>.
    </p>

    <div class="pt-4 space-y-2">
      <p class="text-xs text-black/50 dark:text-white/50">
        You can always add or modify your accounts in the Dashboard and categories in Budget.
      </p>
      <p class="text-xs text-black/50 dark:text-white/50">
        Contact your instance operator for help.
      </p>
    </div>
  </div>
</template>

<script setup lang="ts">
import { useOnboarding } from '@/composables/useOnboarding'
// Import icon as asset - Vite will inline it automatically (under 6KB)
import iconCompletion from '@/assets/icons/icon-completion.png'

useOnboarding()
</script>

<style scoped>
@keyframes bounce {
  0%, 100% {
    transform: translateY(0);
  }
  50% {
    transform: translateY(-8px);
  }
}

.animate-bounce {
  animation: bounce 1s infinite;
}
</style>
