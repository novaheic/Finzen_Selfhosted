<template>
  <div class="relative" ref="containerRef">
    <!-- Trigger: Input with calendar icon (only shown if not in triggerMode) -->
    <div v-if="!triggerMode" class="relative flex items-center">
      <input
        type="text"
        readonly
        :value="displayValue"
        :placeholder="placeholder"
        :class="inputClass"
        @click="toggleDropdown"
      />
      <button
        type="button"
        @click.stop="toggleDropdown"
        :class="[
          'absolute p-0.5 text-gray-400 hover:text-gray-600 dark:hover:text-gray-300',
          iconPosition === 'right' ? 'right-2' : 'right-1'
        ]"
      >
        <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
        </svg>
      </button>
    </div>

    <!-- Calendar Dropdown -->
    <Teleport to="body">
      <div
        v-if="isOpen"
        ref="dropdownRef"
        :style="dropdownStyle"
        class="fixed bg-[#F9F9F9] dark:bg-[#111111] border border-black/10 dark:border-white/10 rounded-lg shadow-lg p-3 w-64 date-picker-dropdown"
        style="z-index: 9999;"
      >
        <!-- Header: Month/Year navigation -->
        <div class="flex items-center justify-between mb-3">
          <button
            type="button"
            @click="prevMonth"
            class="p-1 rounded hover:bg-[#E0E0E0] dark:hover:bg-[#1A1A1A] text-gray-600 dark:text-gray-400 transition-colors"
          >
            <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15 19l-7-7 7-7" />
            </svg>
          </button>
          
          <div class="flex items-center gap-2">
            <!-- Month selector -->
            <select
              v-model="viewMonth"
              class="text-sm font-montserrat font-semibold bg-transparent text-gray-800 dark:text-gray-200 border-none focus:ring-0 cursor-pointer px-1"
            >
              <option v-for="(name, index) in monthNames" :key="index" :value="index">{{ name }}</option>
            </select>
            
            <!-- Year selector -->
            <select
              v-model="viewYear"
              class="text-sm font-montserrat font-semibold bg-transparent text-gray-800 dark:text-gray-200 border-none focus:ring-0 cursor-pointer px-1"
            >
              <option v-for="year in yearOptions" :key="year" :value="year">{{ year }}</option>
            </select>
          </div>
          
          <button
            type="button"
            @click="nextMonth"
            class="p-1 rounded hover:bg-[#E0E0E0] dark:hover:bg-[#1A1A1A] text-gray-600 dark:text-gray-400 transition-colors"
          >
            <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 5l7 7-7 7" />
            </svg>
          </button>
        </div>

        <!-- Weekday headers -->
        <div class="grid grid-cols-7 gap-1 mb-1">
          <div
            v-for="day in weekdayNames"
            :key="day"
            class="text-center text-xs font-montserrat font-medium text-gray-500 dark:text-gray-400 py-1"
          >
            {{ day }}
          </div>
        </div>

        <!-- Calendar grid -->
        <div class="grid grid-cols-7 gap-1">
          <button
            v-for="(day, index) in calendarDays"
            :key="index"
            type="button"
            @click="day.date && selectDate(day.date)"
            :disabled="!day.date || day.isDisabled"
            :class="[
              'w-8 h-8 text-xs font-montserrat rounded transition-colors',
              day.date ? 'cursor-pointer' : 'cursor-default',
              day.isToday && !day.isSelected ? 'ring-1 ring-blue-500 dark:ring-blue-400' : '',
              day.isSelected
                ? 'bg-blue-600 dark:bg-blue-500 text-white font-semibold'
                : day.isCurrentMonth
                  ? 'text-gray-800 dark:text-gray-200 hover:bg-[#E0E0E0] dark:hover:bg-[#1A1A1A]'
                  : 'text-gray-400 dark:text-gray-600 hover:bg-[#E8E8E8] dark:hover:bg-[#1A1A1A]',
              day.isDisabled ? 'opacity-50 cursor-not-allowed' : ''
            ]"
          >
            {{ day.dayNumber }}
          </button>
        </div>

        <!-- Footer: Today button and Clear -->
        <div class="flex justify-between items-center mt-3 pt-2 border-t border-black/10 dark:border-white/10">
          <button
            type="button"
            @click="goToToday"
            class="text-xs font-montserrat text-blue-600 dark:text-blue-400 hover:text-blue-800 dark:hover:text-blue-300 transition-colors"
          >
            Today
          </button>
          <button
            v-if="clearable && modelValue"
            type="button"
            @click="clearDate"
            class="text-xs font-montserrat text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-300 transition-colors"
          >
            Clear
          </button>
        </div>
      </div>
    </Teleport>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, watch, onMounted, onUnmounted, nextTick } from 'vue'

interface Props {
  modelValue: string // YYYY-MM-DD format
  placeholder?: string
  inputClass?: string
  iconPosition?: 'right' | 'inside'
  clearable?: boolean
  minDate?: string
  maxDate?: string
  triggerMode?: boolean // When true, dropdown is shown immediately and component emits 'close' when done
}

const props = withDefaults(defineProps<Props>(), {
  placeholder: 'Select date',
  inputClass: 'border rounded px-2 py-1 text-sm w-full cursor-pointer dark:bg-zinc-700 dark:border-zinc-600 dark:text-gray-200',
  iconPosition: 'right',
  clearable: true,
  triggerMode: false
})

const emit = defineEmits<{
  (e: 'update:modelValue', value: string): void
  (e: 'close'): void
}>()

const containerRef = ref<HTMLElement | null>(null)
const dropdownRef = ref<HTMLElement | null>(null)
const isOpen = ref(props.triggerMode) // Start open if in trigger mode
const dropdownStyle = ref<Record<string, string>>({})

// Calendar state
const today = new Date()
const viewMonth = ref(today.getMonth())
const viewYear = ref(today.getFullYear())

const monthNames = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December'
]

const weekdayNames = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa']

// Generate year options (current year ± 10 years)
const yearOptions = computed(() => {
  const currentYear = new Date().getFullYear()
  const years: number[] = []
  for (let y = currentYear - 10; y <= currentYear + 10; y++) {
    years.push(y)
  }
  return years
})

// Format display value
const displayValue = computed(() => {
  if (!props.modelValue) return ''
  const date = new Date(props.modelValue + 'T00:00:00')
  if (isNaN(date.getTime())) return ''
  return date.toLocaleDateString('en-GB', { day: '2-digit', month: '2-digit', year: 'numeric' }).replace(/\//g, '.')
})

// Parse selected date
const selectedDate = computed(() => {
  if (!props.modelValue) return null
  const date = new Date(props.modelValue + 'T00:00:00')
  return isNaN(date.getTime()) ? null : date
})

// Generate calendar days for current view
interface CalendarDay {
  date: Date | null
  dayNumber: string
  isCurrentMonth: boolean
  isToday: boolean
  isSelected: boolean
  isDisabled: boolean
}

const calendarDays = computed<CalendarDay[]>(() => {
  const days: CalendarDay[] = []
  const firstDay = new Date(viewYear.value, viewMonth.value, 1)
  const lastDay = new Date(viewYear.value, viewMonth.value + 1, 0)
  const startDayOfWeek = firstDay.getDay()
  
  // Previous month's trailing days
  const prevMonthLastDay = new Date(viewYear.value, viewMonth.value, 0)
  for (let i = startDayOfWeek - 1; i >= 0; i--) {
    const date = new Date(viewYear.value, viewMonth.value - 1, prevMonthLastDay.getDate() - i)
    days.push({
      date,
      dayNumber: String(date.getDate()),
      isCurrentMonth: false,
      isToday: isSameDay(date, today),
      isSelected: selectedDate.value ? isSameDay(date, selectedDate.value) : false,
      isDisabled: isDateDisabled(date)
    })
  }
  
  // Current month's days
  for (let d = 1; d <= lastDay.getDate(); d++) {
    const date = new Date(viewYear.value, viewMonth.value, d)
    days.push({
      date,
      dayNumber: String(d),
      isCurrentMonth: true,
      isToday: isSameDay(date, today),
      isSelected: selectedDate.value ? isSameDay(date, selectedDate.value) : false,
      isDisabled: isDateDisabled(date)
    })
  }
  
  // Next month's leading days to fill 6 rows
  const remainingDays = 42 - days.length
  for (let d = 1; d <= remainingDays; d++) {
    const date = new Date(viewYear.value, viewMonth.value + 1, d)
    days.push({
      date,
      dayNumber: String(d),
      isCurrentMonth: false,
      isToday: isSameDay(date, today),
      isSelected: selectedDate.value ? isSameDay(date, selectedDate.value) : false,
      isDisabled: isDateDisabled(date)
    })
  }
  
  return days
})

const isSameDay = (d1: Date, d2: Date) => {
  return d1.getFullYear() === d2.getFullYear() &&
         d1.getMonth() === d2.getMonth() &&
         d1.getDate() === d2.getDate()
}

const isDateDisabled = (date: Date) => {
  if (props.minDate) {
    const min = new Date(props.minDate + 'T00:00:00')
    if (date < min) return true
  }
  if (props.maxDate) {
    const max = new Date(props.maxDate + 'T00:00:00')
    if (date > max) return true
  }
  return false
}

// Navigation
const prevMonth = () => {
  if (viewMonth.value === 0) {
    viewMonth.value = 11
    viewYear.value--
  } else {
    viewMonth.value--
  }
}

const nextMonth = () => {
  if (viewMonth.value === 11) {
    viewMonth.value = 0
    viewYear.value++
  } else {
    viewMonth.value++
  }
}

const goToToday = () => {
  const t = new Date()
  viewMonth.value = t.getMonth()
  viewYear.value = t.getFullYear()
  selectDate(t)
}

// Selection
const selectDate = (date: Date) => {
  const yyyy = date.getFullYear()
  const mm = String(date.getMonth() + 1).padStart(2, '0')
  const dd = String(date.getDate()).padStart(2, '0')
  emit('update:modelValue', `${yyyy}-${mm}-${dd}`)
  closeDropdown()
}

const clearDate = () => {
  emit('update:modelValue', '')
  closeDropdown()
}

const closeDropdown = () => {
  isOpen.value = false
  if (props.triggerMode) {
    emit('close')
  }
}

// Dropdown positioning
const calculateDropdownPosition = () => {
  if (!containerRef.value) return
  
  const rect = containerRef.value.getBoundingClientRect()
  const dropdownHeight = 320 // approximate height
  const dropdownWidth = 256 // w-64
  
  // Check if dropdown fits below
  const spaceBelow = window.innerHeight - rect.bottom
  const spaceAbove = rect.top
  
  let top: number
  if (spaceBelow >= dropdownHeight || spaceBelow >= spaceAbove) {
    top = rect.bottom + 4
  } else {
    top = rect.top - dropdownHeight - 4
  }
  
  // Check horizontal positioning
  let left = rect.left
  if (left + dropdownWidth > window.innerWidth) {
    left = window.innerWidth - dropdownWidth - 8
  }
  
  dropdownStyle.value = {
    top: `${top}px`,
    left: `${left}px`
  }
}

const toggleDropdown = () => {
  isOpen.value = !isOpen.value
  if (isOpen.value) {
    // Set view to selected date or today
    if (selectedDate.value) {
      viewMonth.value = selectedDate.value.getMonth()
      viewYear.value = selectedDate.value.getFullYear()
    } else {
      viewMonth.value = today.getMonth()
      viewYear.value = today.getFullYear()
    }
    nextTick(() => {
      calculateDropdownPosition()
    })
  }
}

// Click outside handler
const handleClickOutside = (event: MouseEvent) => {
  if (!isOpen.value) return
  const target = event.target as HTMLElement
  if (containerRef.value?.contains(target)) return
  if (dropdownRef.value?.contains(target)) return
  closeDropdown()
}

// Keyboard handler
const handleKeydown = (event: KeyboardEvent) => {
  if (!isOpen.value) return
  if (event.key === 'Escape') {
    closeDropdown()
  }
}

// Update view when modelValue changes externally
watch(() => props.modelValue, (newValue) => {
  if (newValue) {
    const date = new Date(newValue + 'T00:00:00')
    if (!isNaN(date.getTime())) {
      viewMonth.value = date.getMonth()
      viewYear.value = date.getFullYear()
    }
  }
})

onMounted(() => {
  document.addEventListener('click', handleClickOutside)
  document.addEventListener('keydown', handleKeydown)
  window.addEventListener('scroll', calculateDropdownPosition, true)
  window.addEventListener('resize', calculateDropdownPosition)
  
  // If in trigger mode, position dropdown immediately and set view to selected date
  if (props.triggerMode) {
    if (selectedDate.value) {
      viewMonth.value = selectedDate.value.getMonth()
      viewYear.value = selectedDate.value.getFullYear()
    }
    nextTick(() => {
      calculateDropdownPosition()
    })
  }
})

onUnmounted(() => {
  document.removeEventListener('click', handleClickOutside)
  document.removeEventListener('keydown', handleKeydown)
  window.removeEventListener('scroll', calculateDropdownPosition, true)
  window.removeEventListener('resize', calculateDropdownPosition)
})
</script>

<style scoped>
/* Custom select styling for month/year dropdowns */
select {
  -webkit-appearance: none;
  -moz-appearance: none;
  appearance: none;
  background-image: url("data:image/svg+xml,%3csvg xmlns='http://www.w3.org/2000/svg' fill='none' viewBox='0 0 20 20'%3e%3cpath stroke='%236b7280' stroke-linecap='round' stroke-linejoin='round' stroke-width='1.5' d='M6 8l4 4 4-4'/%3e%3c/svg%3e");
  background-position: right 0 center;
  background-repeat: no-repeat;
  background-size: 1.25em 1.25em;
  padding-right: 1.5rem;
}

select option {
  background-color: #F9F9F9;
  color: #1f2937;
}

.dark select option {
  background-color: #111111;
  color: #e5e7eb;
}
</style>

