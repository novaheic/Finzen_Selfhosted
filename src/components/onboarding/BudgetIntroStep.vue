<template>
  <div class="text-center space-y-6 pt-8 pb-4">
    <div class="flex justify-center mb-4">
      <img :src="iconBudget" alt="Budget Setup" class="h-30 w-30 object-contain" />
    </div>
    <h1 class="text-3xl font-montserrat font-bold text-black dark:text-white">
      Set Up Budget Categories
    </h1>
    <div class="max-w-md mx-auto space-y-4 text-left">
      <p class="text-base text-black/70 dark:text-white/70 leading-relaxed">
        Categories act like envelopes for your money. You assign funds to them, and spending reduces what’s left. Up next, you’ll create master categories and their subcategories.
      </p>
      <div class="space-y-2 pt-2">
        <p class="text-sm font-montserrat font-semibold text-black dark:text-white">
          Master Categories
        </p>
        <p class="text-sm text-black/60 dark:text-white/60">
          Broad groups like "Monthly Bills", "Needs", or "Wants" to help organize your budget's structure.
        </p>
      </div>
      <div class="space-y-2">
        <p class="text-sm font-montserrat font-semibold text-black dark:text-white">
          Subcategories
        </p>
        <p class="text-sm text-black/60 dark:text-white/60">
          Items within each master category that expenses are assigned to, like "Rent" under "Monthly Bills" or "Groceries" under "Needs".
        </p>
      </div>
      <p class="text-base text-black/70 dark:text-white/70 leading-relaxed pt-2">
        We can help you get started with suggested categories, or you can create your own custom structure from scratch.
      </p>
    </div>
    
    <!-- Tip -->
    <div class="bg-amber-50 dark:bg-amber-900/20 rounded-lg px-6 py-4 max-w-md mx-auto mt-10 text-left">
      <div class="flex items-center gap-5">
        <div class="flex-shrink-0 w-4 h-4 rounded-full bg-amber-600 dark:bg-amber-400 flex items-center justify-center">
          <span class="text-white dark:text-amber-900 text-[10px] font-bold">i</span>
        </div>
        <p class="text-xs text-amber-900 dark:text-amber-200 font-montserrat leading-relaxed">
          <span class="font-semibold">Take a moment to think about what you spend money on and what you're saving for to build your budget structure.</span>
        </p>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
// Import icon as asset - Vite will inline it automatically (under 6KB)
import iconBudget from '@/assets/icons/icon-budget.png'
</script>

