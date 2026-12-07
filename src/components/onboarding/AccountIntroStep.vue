<template>
  <div class="text-center space-y-6 pt-8 pb-2">
    <div class="flex justify-center mb-4">
      <img :src="iconAccounts" alt="Accounts" class="h-35 w-35 object-contain" />
    </div>
    <h1 class="text-3xl font-montserrat font-bold text-black dark:text-white">
      Add Your Accounts
    </h1>
    <div class="max-w-md mx-auto space-y-4 text-left">
      <p class="text-base text-black/70 dark:text-white/70 leading-relaxed">
        Accounts are your assets and debts. Add bank accounts, debts, and investments to track and use them in Finzen.
      </p>
      <div class="space-y-2 pt-2">
        <p class="text-sm font-montserrat font-semibold text-black dark:text-white">
          On-Budget Accounts
        </p>
        <p class="text-sm text-black/60 dark:text-white/60">
          Your day-to-day accounts you spend from or get paid into: checking, cards, payment apps, etc. (Affect your budget).
        </p>
      </div>
      <div class="space-y-2">
        <p class="text-sm font-montserrat font-semibold text-black dark:text-white">
          Off-Budget Accounts
        </p>
        <p class="text-sm text-black/60 dark:text-white/60">
          Money or debts you want to track without affecting your budget, such as savings or loans.
        </p>
      </div>
      <div class="space-y-2">
        <p class="text-sm font-montserrat font-semibold text-black dark:text-white">
          Investment Accounts
        </p>
        <p class="text-sm text-black/60 dark:text-white/60">
          Stocks, ETFs, crypto, commodities, and foreign currency holdings.
        </p>
      </div>
    </div>
    
    <!-- Tip -->
    <div class="bg-amber-50 dark:bg-amber-900/20 rounded-lg px-6 py-4 max-w-md mx-auto mt-10 text-left">
      <div class="flex items-center gap-5">
        <div class="flex-shrink-0 w-4 h-4 rounded-full bg-amber-600 dark:bg-amber-400 flex items-center justify-center">
          <span class="text-white dark:text-amber-900 text-[10px] font-bold">i</span>
        </div>
        <p class="text-xs text-amber-900 dark:text-amber-200 font-montserrat leading-relaxed">
          <span class="font-semibold">We recommend adding all your accounts in one go to start with an accurate net worth baseline.</span>
        </p>
      </div>
    </div>
    
    <p class="text-xs text-black/60 dark:text-white/60 max-w-md mx-auto mt-4 text-center">
      Accounts are added manually and not synced from your bank.
    </p>
  </div>
</template>

<script setup lang="ts">
// Import icon as asset - Vite will inline it automatically (under 6KB)
import iconAccounts from '@/assets/icons/icon-accounts.png'
</script>

