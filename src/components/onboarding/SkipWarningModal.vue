<template>
  <div
    class="fixed inset-0 flex items-center justify-center bg-black/50 backdrop-blur-sm z-[70] p-4"
    @click.self="$emit('close')">
    <div
      class="bg-[#ECECEC] dark:bg-[#1B1B1B] rounded-[15px] w-full max-w-sm p-8 space-y-4">
      <div class="text-center">
        <div class="flex justify-center mb-3">
          <svg
            v-if="type === 'currency_change'"
            class="w-12 h-12"
            viewBox="0 0 24 24"
            fill="none"
            xmlns="http://www.w3.org/2000/svg">
            <circle cx="12" cy="12" r="10" fill="#F59E0B" fill-opacity="0.2"/>
            <path
              d="M12 8V12M12 16H12.01"
              stroke="#F59E0B"
              stroke-width="2"
              stroke-linecap="round"/>
            <circle cx="12" cy="12" r="10" stroke="#F59E0B" stroke-width="1.5"/>
          </svg>
          <svg
            v-else
            class="w-12 h-12"
            viewBox="0 0 24 24"
            fill="none"
            xmlns="http://www.w3.org/2000/svg">
            <circle cx="12" cy="12" r="10" fill="#3B82F6" fill-opacity="0.2"/>
            <path
              d="M12 8V12M12 16H12.01"
              stroke="#3B82F6"
              stroke-width="2"
              stroke-linecap="round"/>
            <circle cx="12" cy="12" r="10" stroke="#3B82F6" stroke-width="1.5"/>
          </svg>
        </div>
        <h3 class="text-xl font-montserrat font-bold mb-2 text-black dark:text-white">
          {{ type === 'accounts' ? 'Skip Accounts?' : type === 'categories' ? 'Skip Categories?' : 'Change Primary Currency?' }}
        </h3>
        <p class="text-sm text-black/70 dark:text-white/70">
          <template v-if="type === 'accounts'">
            You can add accounts later in Dashboard → Add Account
          </template>
          <template v-else-if="type === 'categories'">
            You can add budget categories later in Budget → Add Category
          </template>
          <template v-else-if="type === 'currency_change'">
            Selecting a different primary currency will remove all accounts you already added. This action cannot be undone.
          </template>
        </p>
      </div>

      <div class="flex gap-3">
        <button
          @click="$emit('close')"
          class="flex-1 px-4 py-2.5 bg-[#F9F9F9] dark:bg-[#111111]
                 text-black/70 dark:text-white/70 font-semibold font-montserrat
                 rounded-lg hover:opacity-90 transition-opacity border-0">
          {{ type === 'currency_change' ? 'Cancel' : 'Do now' }}
        </button>
        <button
          @click="$emit('confirm')"
          class="flex-1 px-4 py-2.5 bg-black dark:bg-white
                 text-white dark:text-black font-semibold font-montserrat
                 rounded-lg hover:opacity-90 transition-opacity border-0">
          {{ type === 'currency_change' ? 'Continue' : 'Skip' }}
        </button>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
defineProps<{
  type: 'accounts' | 'categories' | 'currency_change'
}>()

defineEmits<{
  close: []
  confirm: []
}>()
</script>
