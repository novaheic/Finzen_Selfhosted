<template>
  <div ref="target" class="relative inline-block text-left">
    <!-- Trigger Button -->
    <button
      ref="buttonRef"
      type="button"
      @click="isOpen = !isOpen"
      class="flex items-center justify-between sidebar-item basic3d-light dark:basic3d-dark dashboard-control text-xs max-[433px]:text-[10px] py-1 pl-4 pr-2 font-montserrat min-w-[80px] !rounded-t-[12px]"
      :class="isOpen ? '!rounded-b-none relative z-20' : '!rounded-b-[12px]'"
      :style="isOpen ? 'box-shadow: none !important;' : ''"
    >
      <span class="mr-1">{{ displayLabel }}</span>
      <svg 
        class="w-3 h-3 transition-transform duration-200 opacity-60" 
        :class="{ 'rotate-180': isOpen }"
        fill="none" 
        stroke="currentColor" 
        viewBox="0 0 24 24"
      >
        <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 9l-7 7-7-7" />
      </svg>
    </button>

    <!-- Dropdown Menu -->
    <transition
      enter-active-class="transition ease-out duration-100"
      enter-from-class="transform opacity-0 scale-95"
      enter-to-class="transform opacity-100 scale-100"
      leave-active-class="transition ease-in duration-75"
      leave-from-class="transform opacity-100 scale-100"
      leave-to-class="transform opacity-0 scale-95"
    >
      <div
        v-if="isOpen"
        class="absolute right-0 top-0 z-10 w-full dashboard-control-dropdown"
        :style="{ paddingTop: dropdownPadding }"
        :class="[
          'basic3d-light dark:basic3d-dark dashboard-control', 
          '!rounded-[12px]'
        ]"
      >
        <div class="pt-1">
          <button
            v-for="option in options"
            :key="option.value"
            @click="selectOption(option.value)"
            class="block w-full px-4 py-2 text-xs max-[433px]:text-[10px] text-left font-montserrat transition-colors hover:bg-black/10 dark:hover:bg-white/10 last:rounded-b-[12px]"
            :class="[
              option.value === modelValue ? 'font-bold opacity-100' : 'opacity-80 hover:opacity-90'
            ]"
          >
            {{ option.label }}
          </button>
        </div>
      </div>
    </transition>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, watch, nextTick } from 'vue'
import { onClickOutside } from '@vueuse/core'

interface Option {
  label: string
  value: any
}

const props = defineProps<{
  modelValue: any
  options: Option[]
}>()

const emit = defineEmits<{
  (e: 'update:modelValue', value: any): void
}>()

const isOpen = ref(false)
const target = ref(null)
const buttonRef = ref<HTMLElement | null>(null)
const dropdownPadding = ref('0px')

const updateDropdownPadding = () => {
  if (buttonRef.value) {
    dropdownPadding.value = `${buttonRef.value.offsetHeight}px`
  }
}

watch(isOpen, async (val) => {
  if (val) {
    await nextTick()
    updateDropdownPadding()
  }
})

onClickOutside(target, () => {
  isOpen.value = false
})

const displayLabel = computed(() => {
  const opt = props.options.find(o => o.value === props.modelValue)
  return opt ? opt.label : props.modelValue
})

const selectOption = (value: any) => {
  emit('update:modelValue', value)
  isOpen.value = false
}
</script>

<style scoped>
/* No scoped styles needed as we rely on global utility/component classes */
</style>