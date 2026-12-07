<template>
  <aside class="w-full md:w-80 md:pl-6 md:h-full md:min-h-0">
    <div class="card p-3 md:h-full flex flex-col md:min-h-0 max-[765px]:mb-3">
      <div
        v-if="!hideHeader"
        class="flex items-center justify-between mb-4 pb-3 border-b border-gray-200 dark:border-zinc-700"
      >
        <div>
          <p class="text-sm text-gray-600 dark:text-gray-400">{{ computedHeaderLabel }}</p>
          <p class="text-3xl max-[450px]:text-2xl font-bold text-gray-900 dark:text-gray-100">{{ formatCurrency(computedHeaderValue) }}</p>
        </div>
      </div>

      <div v-if="showSwitch" class="grid grid-cols-2 mb-3">
        <button
          class="relative text-xs font-semibold pt-1 pb-2 w-full text-center transition-colors"
          :class="view === 'months'
            ? 'text-gray-700 dark:text-gray-200 after:content-[\'\'] after:absolute after:left-0 after:right-0 after:bottom-0 after:h-[2px] after:bg-current'
            : 'text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-200'"
          @click="$emit('update:view', 'months')"
          type="button"
        >
          Months
        </button>
        <button
          class="relative text-xs font-semibold pt-1 pb-2 w-full text-center transition-colors"
          :class="view === 'categories'
            ? 'text-gray-700 dark:text-gray-200 after:content-[\'\'] after:absolute after:left-0 after:right-0 after:bottom-0 after:h-[2px] after:bg-current'
            : 'text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-200'"
          @click="$emit('update:view', 'categories')"
          type="button"
        >
          Categories
        </button>
      </div>

      <div v-if="view === 'categories'" class="md:overflow-y-auto md:thin-scroll md:flex-1 md:min-h-0" @mouseleave="$emit('leave-category')">
        <ul class="space-y-2">
          <li
            v-for="(row, idx) in categories"
            :key="row.label"
            class="flex items-center justify-between min-w-0 px-2 rounded-md"
            :class="[
              idx % 2 === 1 ? 'bg-[#e8e8e8] dark:bg-[#171717] py-1.5' : 'py-1',
              enableToggle ? 'cursor-pointer select-none' : ''
            ]"
            @mouseenter="$emit('hover-category', row.label)"
            role="button"
            tabindex="0"
            @focus="$emit('hover-category', row.label)"
            @blur="$emit('leave-category')"
            @click="handleToggle(row.label)"
          >
            <div class="flex items-center gap-2 flex-1 min-w-0">
              <span
                class="inline-block w-3 h-3 rounded-sm flex-shrink-0"
                :class="isDisabled(row.label) ? 'grayscale opacity-40' : ''"
                :style="{ backgroundColor: row.color }"
              ></span>
              <span
                class="text-sm truncate"
                :class="isDisabled(row.label) ? 'text-gray-400 dark:text-gray-500' : 'text-gray-700 dark:text-gray-300'"
              >
                {{ row.label }}
              </span>
            </div>
            <div class="flex items-center gap-2">
              <span class="text-sm font-medium" :class="isDisabled(row.label) ? 'text-gray-400 dark:text-gray-500' : 'text-gray-800 dark:text-gray-200'">{{ formatCurrency(row.amount) }}</span>
              <span class="text-xs" :class="['text-gray-500 dark:text-gray-400', isDisabled(row.label) ? 'opacity-50' : '']" v-if="totalWithOther > 0">({{ ((Number(row.amount || 0) / totalWithOther) * 100).toFixed(1) }}%)</span>
            </div>
          </li>

          <!-- Collapsible "Other" section - hover on outer li to avoid flashing when moving between header and children -->
          <li
            v-if="hasOtherItems"
            class="mt-1 px-2 py-1.5 rounded-md"
            :class="otherHasBg ? 'bg-[#e8e8e8] dark:bg-[#171717]' : ''"
            @mouseenter="$emit('hover-category', 'Other')"
            @mouseleave="$emit('leave-category')"
          >
            <div
              class="flex items-center justify-between cursor-pointer select-none"
              @click="$emit('toggle-other')"
              role="button"
              tabindex="0"
              @focus="$emit('hover-category', 'Other')"
              @blur="$emit('leave-category')"
            >
              <div class="flex items-center gap-2">
                <span
                  class="inline-block w-3 h-3 rounded-sm flex-shrink-0"
                  :style="{ backgroundColor: otherColor }"
                ></span>
                <span class="text-sm text-gray-700 dark:text-gray-300 flex items-center gap-1">
                  Other
                  <svg
                    class="w-3 h-3 transition-transform duration-150"
                    :class="otherCollapsed ? '' : 'rotate-180'"
                    fill="none"
                    stroke="currentColor"
                    viewBox="0 0 24 24"
                  >
                    <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 9l-7 7-7-7"/>
                  </svg>
                </span>
              </div>
              <div class="flex items-center gap-2">
                <span class="text-sm font-medium text-gray-800 dark:text-gray-200">{{ formatCurrency(otherTotal) }}</span>
                <span class="text-xs text-gray-500 dark:text-gray-400" v-if="otherCollapsed && totalWithOther > 0">({{ ((otherTotal / totalWithOther) * 100).toFixed(1) }}%)</span>
              </div>
            </div>
            <!-- Expanded child items -->
            <ul
              v-if="!otherCollapsed"
              class="mt-2 space-y-1.5"
              @mouseleave="$emit('leave-category')"
            >
              <li
                v-for="(item, _idx) in otherItems"
                :key="item.label"
                class="flex items-center justify-between min-w-0 px-2 rounded-md"
                :class="otherHasBg ? 'bg-[#e8e8e8] dark:bg-[#171717] py-1.5' : 'py-1'"
              >
                <div class="flex items-center gap-2 flex-1 min-w-0">
                  <span
                    class="inline-block w-2 h-2 rounded-full flex-shrink-0"
                    :style="{ backgroundColor: otherColor }"
                  ></span>
                  <span class="text-xs text-gray-600 dark:text-gray-400 truncate">{{ item.label }}</span>
                </div>
                <div class="flex items-center gap-2">
                  <span class="text-xs font-medium text-gray-700 dark:text-gray-300">{{ formatCurrency(item.amount) }}</span>
                  <span class="text-[10px] text-gray-500 dark:text-gray-400" v-if="totalWithOther > 0">({{ ((Number(item.amount || 0) / totalWithOther) * 100).toFixed(1) }}%)</span>
                </div>
              </li>
            </ul>
          </li>
        </ul>
        <!-- Spacer to clear hover when moving below the last item while still inside the sidebar -->
        <div class="h-3" aria-hidden="true" @mouseenter="$emit('leave-category')"></div>
        <!-- Total for categories/tags -->
        <div v-if="!headerShowsTotal" class="flex items-center justify-between mt-3 pt-2 border-t border-gray-200 dark:border-zinc-700 text-sm">
          <span class="text-gray-600 dark:text-gray-400">Total</span>
          <span class="font-semibold text-gray-800 dark:text-gray-200">
            {{ formatCurrency(totalWithOther) }}
          </span>
        </div>
      </div>

      <div v-else class="md:overflow-y-auto md:thin-scroll space-y-2 md:flex-1 md:min-h-0" @mouseleave="$emit('leave-month')">
        <div
          v-for="(m, idx) in months"
          :key="m.label"
          class="flex items-center justify-between px-2 rounded-md"
          :class="[
            idx % 2 === 1 ? 'bg-[#e8e8e8] dark:bg-[#171717] py-1.5' : 'py-1',
            enableToggle ? 'cursor-pointer select-none' : ''
          ]"
          @mouseover="$emit('hover-month', m.label)"
          role="button"
          tabindex="0"
          @focus="$emit('hover-month', m.label)"
          @blur="$emit('leave-month')"
          @click="handleToggleMonth(m.label)"
        >
          <span class="text-sm" :class="isMonthDisabled(m.label) ? 'text-gray-400 dark:text-gray-500' : 'text-gray-700 dark:text-gray-300'">{{ m.label }}</span>
          <span class="text-sm font-medium" :class="isMonthDisabled(m.label) ? 'text-gray-400 dark:text-gray-500' : 'text-gray-800 dark:text-gray-200'">{{ formatCurrency(m.amount) }}</span>
        </div>
        <!-- Spacer to clear hover when moving below the last item while still inside the sidebar -->
        <div class="h-3" aria-hidden="true" @mouseenter="$emit('leave-month')"></div>
      </div>
    </div>
  </aside>
</template>

<script setup lang="ts">
import { computed } from 'vue'

const props = defineProps<{
  average: number
  categories: { label: string; amount: number; color: string }[]
  months: { label: string; amount: number }[]
  view: 'categories' | 'months'
  formatCurrency: (n: number) => string
  showSwitch?: boolean
  title?: string
  headerLabelOverride?: string
  headerValueOverride?: number
  hideHeader?: boolean
  disabledLabels?: string[]
  enableToggle?: boolean
  disabledMonths?: string[]
  // "Other" aggregation props
  otherItems?: { label: string; amount: number; color: string }[]
  otherCollapsed?: boolean
  otherColor?: string
}>()

const totalCategories = computed(() => (props.categories || []).reduce((sum, r) => sum + Number(r.amount || 0), 0))
const otherTotal = computed(() => (props.otherItems || []).reduce((sum, r) => sum + Number(r.amount || 0), 0))
const totalWithOther = computed(() => totalCategories.value + otherTotal.value)

// "Other" section visibility
const hasOtherItems = computed(() => (props.otherItems || []).length > 0)
const otherHasBg = computed(() => ((props.categories || []).length % 2) === 1)

// Header label/value with optional overrides
const headerShowsTotal = computed(() => props.view === 'categories')
const fallbackHeaderLabel = computed(() => headerShowsTotal.value ? 'Total Spent' : (props.title || 'Ø Monthly Spending'))
const fallbackHeaderValue = computed(() => headerShowsTotal.value ? totalWithOther.value : props.average)
const computedHeaderLabel = computed(() => props.headerLabelOverride ?? fallbackHeaderLabel.value)
const computedHeaderValue = computed(() => {
  if (typeof props.headerValueOverride === 'number') return props.headerValueOverride
  return fallbackHeaderValue.value
})
const hideHeader = computed(() => !!props.hideHeader)

const isDisabled = (label: string) => (props.disabledLabels || []).includes(label)
const enableToggle = computed(() => !!props.enableToggle)
const isMonthDisabled = (label: string) => (props.disabledMonths || []).includes(label)

const emit = defineEmits<{
  (e: 'update:view', v: 'categories' | 'months'): void
  (e: 'hover-category', v: string): void
  (e: 'leave-category'): void
  (e: 'hover-month', v: string): void
  (e: 'leave-month'): void
  (e: 'toggle-category', v: string): void
  (e: 'toggle-month', v: string): void
  (e: 'toggle-other'): void
}>()

function handleToggle(label: string) {
  if (!enableToggle.value) return
  // Emit label to parent to toggle disabled set
  emit('toggle-category', label)
}

function handleToggleMonth(label: string) {
  if (!enableToggle.value) return
  emit('toggle-month', label)
}
</script>

<style scoped>
.thin-scroll::-webkit-scrollbar { width: 6px; }
.thin-scroll::-webkit-scrollbar-thumb { background: rgba(0,0,0,0.15); border-radius: 4px; }
:root.dark .thin-scroll::-webkit-scrollbar-thumb { background: rgba(255,255,255,0.15); }
</style>
