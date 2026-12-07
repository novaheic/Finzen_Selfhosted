<template>
  <div class="text-center space-y-6 pt-8 pb-4">
    <div class="flex justify-center mb-4">
      <img 
        :src="iconFinzenMethod" 
        alt="Finzen Method" 
        class="w-36 h-36 object-contain"
      />
    </div>
    <div class="space-y-2">
      <h1 class="text-3xl font-montserrat font-bold text-black dark:text-white">
        The Finzen Method
      </h1>
      <p class="text-base font-montserrat font-normal text-black dark:text-white">
        • Mindful Money Management •
      </p>
    </div>
    <div class="max-w-md mx-auto space-y-4 mt-12">
      <p class="text-sm text-black/60 dark:text-white/60 leading-relaxed italic mb-2">
        Like tending a zen garden or nurturing a bonsai, your finances flourish through regular attention and mindful practice.
      <br><br></p>
      <p class="text-base text-black/70 dark:text-white/70 leading-relaxed">
        Spend <span class="font-bold">2 minutes a day</span> manually logging your transactions.
      </p>
      <p class="text-base text-black/70 dark:text-white/70 leading-relaxed">
        Finzen is designed to give you an <span class="font-bold">intuitive</span> understanding of your financial situation through <span class="font-bold">data visualization</span>.<br><br> 
      </p>
    </div>
    
    <!-- Hint -->
    <div class="bg-purple-50 dark:bg-purple-900/20 rounded-lg px-6 py-4 max-w-md mx-auto mt-10 text-left">
      <div class="flex items-center gap-5">
        <div class="flex-shrink-0 w-4 h-4 rounded-full bg-purple-600 dark:bg-purple-400 flex items-center justify-center">
          <span class="text-white dark:text-purple-900 text-[10px] font-bold">i</span>
        </div>
        <p class="text-xs text-purple-900 dark:text-purple-200 font-montserrat leading-relaxed">
          <span class="font-semibold">Manual logging is the best way to build meaningful data and truly feel in control of your finances.</span>
        </p>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
// Import icon as asset - Vite will inline it automatically (under 6KB)
import iconFinzenMethod from '@/assets/icons/icon-finzen-method.png'
</script>

