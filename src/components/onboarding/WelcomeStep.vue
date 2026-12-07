<template>
  <div class="text-center space-y-6 py-8">
    <div class="flex justify-center mb-4">
      <img :src="logoLight" alt="Finzen Logo" class="h-16 dark:hidden" />
      <img :src="logoDark" alt="Finzen Logo" class="h-16 hidden dark:block" />
    </div>
    <h1 class="text-3xl font-montserrat font-bold text-black dark:text-white">
      Welcome to Finzen
    </h1>
    <p class="text-lg text-black/70 dark:text-white/70 max-w-md mx-auto leading-relaxed">
      Let's get you set up in just a few steps:
    </p>

    <div class="grid grid-cols-3 gap-4 pt-4 max-w-md mx-auto">
      <div class="space-y-2">
        <div class="flex justify-center">
          <img :src="iconThemeCurrency" alt="Theme & Currency" class="h-16 w-16 object-contain" />
        </div>
        <p class="text-xs font-montserrat font-medium text-black/70 dark:text-white/70">
          Theme & Currency
        </p>
      </div>
      <div class="space-y-2">
        <div class="flex justify-center">
          <img :src="iconAccounts" alt="Add Accounts" class="h-16 w-16 object-contain" />
        </div>
        <p class="text-xs font-montserrat font-medium text-black/70 dark:text-white/70">
          Add Accounts
        </p>
      </div>
      <div class="space-y-2">
        <div class="flex justify-center">
          <img :src="iconBudget" alt="Budget Setup" class="h-16 w-16 object-contain" />
        </div>
        <p class="text-xs font-montserrat font-medium text-black/70 dark:text-white/70">
          Budget Setup
        </p>
      </div>
    </div>

    <!-- Time Commitment Info -->
    <div class="bg-blue-50 dark:bg-blue-900/20 rounded-lg p-4 max-w-md mx-auto">
      <p class="text-sm text-blue-900 dark:text-blue-200 font-montserrat leading-relaxed">
        ⏱️ <span class="font-semibold">We recommend taking your time with this.</span> Complete all steps without skipping to get the most out of Finzen.
      </p>
    </div>
  </div>
</template>

<script setup lang="ts">
// Import icons as assets - Vite will inline them automatically (under 6KB)
import iconThemeCurrency from '@/assets/icons/icon-theme-currency.png'
import iconAccounts from '@/assets/icons/icon-accounts.png'
import iconBudget from '@/assets/icons/icon-budget.png'
// Import logos as assets - Vite will inline them automatically (under 6KB)
import logoLight from '@/assets/icons/logo-light.webp'
import logoDark from '@/assets/icons/logo-dark.webp'
</script>
