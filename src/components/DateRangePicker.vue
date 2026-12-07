<template>
  <div class="relative" ref="containerRef">
    <!-- Trigger Button -->
    <button
      type="button"
      @click="toggleDropdown"
      class="sidebar-item basic3d-light dark:basic3d-dark dashboard-control text-xs py-1.5 px-3 flex items-center gap-2"
    >
      <svg class="w-3.5 h-3.5 text-gray-500 dark:text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
      </svg>
      <span>{{ displayLabel }}</span>
      <svg class="w-3 h-3 ml-1" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 9l-7 7-7-7" />
      </svg>
    </button>

    <!-- Dropdown -->
    <Teleport to="body">
      <div
        v-if="isOpen"
        ref="dropdownRef"
        :style="dropdownStyle"
        class="fixed bg-[#F9F9F9] dark:bg-[#111111] border border-black/10 dark:border-white/10 rounded-lg shadow-lg flex date-range-picker-dropdown max-[600px]:scale-90 max-[600px]:origin-top-left"
        style="z-index: 9999;"
      >
        <!-- Presets Sidebar -->
        <div class="w-32 max-[600px]:w-24 border-r border-black/10 dark:border-white/10 p-2 max-[600px]:p-1.5 flex flex-col gap-1 max-[600px]:gap-0.5">
          <button
            v-for="preset in presets"
            :key="preset.id"
            type="button"
            @click="applyPreset(preset)"
            :class="[
              'text-left px-3 py-2 max-[600px]:px-2 max-[600px]:py-1.5 text-xs max-[600px]:text-[10px] font-montserrat rounded transition-colors',
              activePreset === preset.id
                ? 'bg-blue-100 dark:bg-blue-900/40 text-blue-700 dark:text-blue-300'
                : 'hover:bg-[#E0E0E0] dark:hover:bg-[#1A1A1A] text-gray-700 dark:text-gray-300'
            ]"
          >
            {{ preset.label }}
          </button>
        </div>

        <!-- Calendars Section -->
        <div class="p-3 max-[600px]:p-2">
          <!-- Header: Month/Year navigation -->
          <div class="flex items-center justify-between mb-3 max-[600px]:mb-2">
            <button
              type="button"
              @click="prevMonth"
              class="p-1 max-[600px]:p-0.5 rounded hover:bg-[#E0E0E0] dark:hover:bg-[#1A1A1A] text-gray-600 dark:text-gray-400 transition-colors"
            >
              <svg class="w-4 h-4 max-[600px]:w-3 max-[600px]:h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15 19l-7-7 7-7" />
              </svg>
            </button>
            
            <div class="flex items-center gap-8 max-[600px]:gap-4">
              <span class="text-sm max-[600px]:text-xs font-montserrat font-semibold text-gray-800 dark:text-gray-200 w-28 max-[600px]:w-20 text-center">
                {{ monthNames[leftMonth] }} {{ leftYear }}
              </span>
              <span class="text-sm max-[600px]:text-xs font-montserrat font-semibold text-gray-800 dark:text-gray-200 w-28 max-[600px]:w-20 text-center">
                {{ monthNames[rightMonth] }} {{ rightYear }}
              </span>
            </div>
            
            <button
              type="button"
              @click="nextMonth"
              class="p-1 max-[600px]:p-0.5 rounded hover:bg-[#E0E0E0] dark:hover:bg-[#1A1A1A] text-gray-600 dark:text-gray-400 transition-colors"
            >
              <svg class="w-4 h-4 max-[600px]:w-3 max-[600px]:h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 5l7 7-7 7" />
              </svg>
            </button>
          </div>

          <!-- Two Calendars Side by Side -->
          <div class="flex gap-4 max-[600px]:gap-2">
            <!-- Left Calendar -->
            <div>
              <!-- Weekday headers -->
              <div class="grid grid-cols-7 gap-1 max-[600px]:gap-0.5 mb-1 max-[600px]:mb-0.5">
                <div
                  v-for="day in weekdayNames"
                  :key="'left-' + day"
                  class="text-center text-xs max-[600px]:text-[10px] font-montserrat font-medium text-gray-500 dark:text-gray-400 py-1 max-[600px]:py-0.5 w-8 max-[600px]:w-6"
                >
                  {{ day }}
                </div>
              </div>
              <!-- Calendar grid -->
              <div class="grid grid-cols-7 gap-1 max-[600px]:gap-0.5">
                <button
                  v-for="(day, index) in leftCalendarDays"
                  :key="'left-' + index"
                  type="button"
                  @click="day.date && handleDayClick(day.date)"
                  @mouseenter="day.date && handleDayHover(day.date)"
                  :disabled="!day.date"
                  :class="getDayClasses(day)"
                >
                  {{ day.dayNumber }}
                </button>
              </div>
            </div>

            <!-- Right Calendar -->
            <div>
              <!-- Weekday headers -->
              <div class="grid grid-cols-7 gap-1 max-[600px]:gap-0.5 mb-1 max-[600px]:mb-0.5">
                <div
                  v-for="day in weekdayNames"
                  :key="'right-' + day"
                  class="text-center text-xs max-[600px]:text-[10px] font-montserrat font-medium text-gray-500 dark:text-gray-400 py-1 max-[600px]:py-0.5 w-8 max-[600px]:w-6"
                >
                  {{ day }}
                </div>
              </div>
              <!-- Calendar grid -->
              <div class="grid grid-cols-7 gap-1 max-[600px]:gap-0.5">
                <button
                  v-for="(day, index) in rightCalendarDays"
                  :key="'right-' + index"
                  type="button"
                  @click="day.date && handleDayClick(day.date)"
                  @mouseenter="day.date && handleDayHover(day.date)"
                  :disabled="!day.date"
                  :class="getDayClasses(day)"
                >
                  {{ day.dayNumber }}
                </button>
              </div>
            </div>
          </div>

          <!-- Footer -->
          <div class="flex justify-between items-center mt-3 max-[600px]:mt-2 pt-2 max-[600px]:pt-1.5 border-t border-black/10 dark:border-white/10">
            <button
              type="button"
              @click="clearSelection"
              class="text-xs max-[600px]:text-[10px] font-montserrat text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-300 transition-colors"
            >
              Clear
            </button>
            <div class="flex gap-2 max-[600px]:gap-1.5">
              <button
                type="button"
                @click="cancel"
                class="px-3 max-[600px]:px-2 py-1 max-[600px]:py-0.5 text-xs max-[600px]:text-[10px] font-montserrat text-gray-600 dark:text-gray-400 hover:text-gray-800 dark:hover:text-gray-200 transition-colors"
              >
                Cancel
              </button>
              <button
                type="button"
                @click="apply"
                class="px-3 max-[600px]:px-2 py-1 max-[600px]:py-0.5 text-xs max-[600px]:text-[10px] font-montserrat bg-blue-600 hover:bg-blue-700 text-white rounded transition-colors"
              >
                Apply
              </button>
            </div>
          </div>
        </div>
      </div>
    </Teleport>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, onMounted, onUnmounted, nextTick, watch } from 'vue'

interface Props {
  from: string // YYYY-MM-DD format
  to: string   // YYYY-MM-DD format
}

const props = defineProps<Props>()

const emit = defineEmits<{
  (e: 'update', payload: { from: string; to: string }): void
}>()

const containerRef = ref<HTMLElement | null>(null)
const dropdownRef = ref<HTMLElement | null>(null)
const isOpen = ref(false)
const dropdownStyle = ref<Record<string, string>>({})

// Selection state
const selectionStart = ref<Date | null>(null)
const selectionEnd = ref<Date | null>(null)
const hoverDate = ref<Date | null>(null)
const activePreset = ref<string | null>(null)

// Calendar view state
const today = new Date()
const leftMonth = ref(today.getMonth() === 0 ? 11 : today.getMonth() - 1)
const leftYear = ref(today.getMonth() === 0 ? today.getFullYear() - 1 : today.getFullYear())
const rightMonth = ref(today.getMonth())
const rightYear = ref(today.getFullYear())

const monthNames = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December'
]

const weekdayNames = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa']

// Presets
const presets = [
  { id: 'this-month', label: 'This Month' },
  { id: 'last-month', label: 'Last Month' },
  { id: 'last-3-months', label: 'Last 3 Months' },
  { id: 'this-year', label: 'This Year' },
  { id: 'all-time', label: 'All Time' },
]

// Display label for the trigger button
const displayLabel = computed(() => {
  if (!props.from && !props.to) return 'Dates'
  
  // Check if it matches a preset
  if (activePreset.value) {
    const preset = presets.find(p => p.id === activePreset.value)
    if (preset) return preset.label
  }
  
  if (props.from && props.to) {
    if (props.from === props.to) {
      return formatDisplayDate(props.from)
    }
    return `${formatDisplayDate(props.from)} - ${formatDisplayDate(props.to)}`
  }
  
  if (props.from) return `From ${formatDisplayDate(props.from)}`
  if (props.to) return `To ${formatDisplayDate(props.to)}`
  
  return 'Dates'
})

const formatDisplayDate = (dateStr: string) => {
  const date = new Date(dateStr + 'T00:00:00')
  return date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })
}

// Detect if current selection matches a preset
function detectPreset() {
  const now = new Date()
  const thisMonthStart = new Date(now.getFullYear(), now.getMonth(), 1)
  const thisMonthEnd = new Date(now.getFullYear(), now.getMonth() + 1, 0)
  const lastMonthStart = new Date(now.getFullYear(), now.getMonth() - 1, 1)
  const lastMonthEnd = new Date(now.getFullYear(), now.getMonth(), 0)
  const last3MonthsStart = new Date(now.getFullYear(), now.getMonth() - 2, 1)
  const thisYearStart = new Date(now.getFullYear(), 0, 1)
  const thisYearEnd = new Date(now.getFullYear(), 11, 31)

  if (!props.from && !props.to) {
    activePreset.value = 'all-time'
    return
  }

  if (props.from && props.to) {
    const from = new Date(props.from + 'T00:00:00')
    const to = new Date(props.to + 'T00:00:00')

    if (isSameDay(from, thisMonthStart) && isSameDay(to, thisMonthEnd)) {
      activePreset.value = 'this-month'
      return
    }
    if (isSameDay(from, lastMonthStart) && isSameDay(to, lastMonthEnd)) {
      activePreset.value = 'last-month'
      return
    }
    if (isSameDay(from, last3MonthsStart) && isSameDay(to, thisMonthEnd)) {
      activePreset.value = 'last-3-months'
      return
    }
    if (isSameDay(from, thisYearStart) && isSameDay(to, thisYearEnd)) {
      activePreset.value = 'this-year'
      return
    }
  }

  activePreset.value = null
}

// Initialize selection from props
watch([() => props.from, () => props.to], ([from, to]) => {
  if (from) {
    selectionStart.value = new Date(from + 'T00:00:00')
  } else {
    selectionStart.value = null
  }
  if (to) {
    selectionEnd.value = new Date(to + 'T00:00:00')
  } else {
    selectionEnd.value = null
  }
  detectPreset()
}, { immediate: true })

// Calendar day generation
interface CalendarDay {
  date: Date | null
  dayNumber: string
  isCurrentMonth: boolean
  isToday: boolean
}

const generateCalendarDays = (month: number, year: number): CalendarDay[] => {
  const days: CalendarDay[] = []
  const firstDay = new Date(year, month, 1)
  const lastDay = new Date(year, month + 1, 0)
  const startDayOfWeek = firstDay.getDay()
  
  // Empty cells for days before the 1st
  for (let i = 0; i < startDayOfWeek; i++) {
    days.push({
      date: null,
      dayNumber: '',
      isCurrentMonth: false,
      isToday: false
    })
  }
  
  // Current month's days only
  for (let d = 1; d <= lastDay.getDate(); d++) {
    const date = new Date(year, month, d)
    days.push({
      date,
      dayNumber: String(d),
      isCurrentMonth: true,
      isToday: isSameDay(date, today)
    })
  }
  
  return days
}

const leftCalendarDays = computed(() => generateCalendarDays(leftMonth.value, leftYear.value))
const rightCalendarDays = computed(() => generateCalendarDays(rightMonth.value, rightYear.value))

const isSameDay = (d1: Date, d2: Date) => {
  return d1.getFullYear() === d2.getFullYear() &&
         d1.getMonth() === d2.getMonth() &&
         d1.getDate() === d2.getDate()
}

const isDateInRange = (date: Date) => {
  if (!selectionStart.value) return false
  
  const endDate = selectionEnd.value || hoverDate.value
  if (!endDate) return false
  
  const start = selectionStart.value < endDate ? selectionStart.value : endDate
  const end = selectionStart.value < endDate ? endDate : selectionStart.value
  
  return date > start && date < end
}

const isStartDate = (date: Date) => {
  if (!selectionStart.value) return false
  return isSameDay(date, selectionStart.value)
}

const isEndDate = (date: Date) => {
  const endDate = selectionEnd.value || hoverDate.value
  if (!endDate || !selectionStart.value) return false
  return isSameDay(date, endDate) && !isSameDay(selectionStart.value, endDate)
}

const getDayClasses = (day: CalendarDay) => {
  const classes = ['w-8 h-8 max-[600px]:w-6 max-[600px]:h-6 text-xs max-[600px]:text-[10px] font-montserrat rounded transition-colors']
  
  if (!day.date) {
    // Empty cell - no interaction
    return classes.join(' ')
  }
  
  classes.push('cursor-pointer')
  
  // Today indicator
  if (day.isToday && !isStartDate(day.date) && !isEndDate(day.date)) {
    classes.push('ring-1 ring-blue-500 dark:ring-blue-400')
  }
  
  // Start or end date
  if (isStartDate(day.date) || isEndDate(day.date)) {
    classes.push('bg-blue-600 dark:bg-blue-500 text-white font-semibold')
  }
  // In range
  else if (isDateInRange(day.date)) {
    classes.push('bg-blue-100 dark:bg-blue-900/30 text-blue-800 dark:text-blue-200')
  }
  // Normal day
  else {
    classes.push('text-gray-800 dark:text-gray-200 hover:bg-[#E0E0E0] dark:hover:bg-[#1A1A1A]')
  }
  
  return classes.join(' ')
}

// Navigation
const prevMonth = () => {
  if (leftMonth.value === 0) {
    leftMonth.value = 11
    leftYear.value--
  } else {
    leftMonth.value--
  }
  
  if (rightMonth.value === 0) {
    rightMonth.value = 11
    rightYear.value--
  } else {
    rightMonth.value--
  }
}

const nextMonth = () => {
  if (leftMonth.value === 11) {
    leftMonth.value = 0
    leftYear.value++
  } else {
    leftMonth.value++
  }
  
  if (rightMonth.value === 11) {
    rightMonth.value = 0
    rightYear.value++
  } else {
    rightMonth.value++
  }
}

// Selection handlers
const handleDayClick = (date: Date) => {
  if (!selectionStart.value || selectionEnd.value) {
    // Start new selection
    selectionStart.value = date
    selectionEnd.value = null
    hoverDate.value = null
    activePreset.value = null
  } else {
    // Complete selection
    if (date < selectionStart.value) {
      selectionEnd.value = selectionStart.value
      selectionStart.value = date
    } else {
      selectionEnd.value = date
    }
    hoverDate.value = null
    activePreset.value = null
  }
}

const handleDayHover = (date: Date) => {
  if (selectionStart.value && !selectionEnd.value) {
    hoverDate.value = date
  }
}

// Presets
const applyPreset = (preset: { id: string; label: string }) => {
  const now = new Date()
  let from: Date | null = null
  let to: Date | null = null

  switch (preset.id) {
    case 'this-month':
      from = new Date(now.getFullYear(), now.getMonth(), 1)
      to = new Date(now.getFullYear(), now.getMonth() + 1, 0)
      break
    case 'last-month':
      from = new Date(now.getFullYear(), now.getMonth() - 1, 1)
      to = new Date(now.getFullYear(), now.getMonth(), 0)
      break
    case 'last-3-months':
      from = new Date(now.getFullYear(), now.getMonth() - 2, 1)
      to = new Date(now.getFullYear(), now.getMonth() + 1, 0)
      break
    case 'this-year':
      from = new Date(now.getFullYear(), 0, 1)
      to = new Date(now.getFullYear(), 11, 31)
      break
    case 'all-time':
      from = null
      to = null
      break
  }

  selectionStart.value = from
  selectionEnd.value = to
  activePreset.value = preset.id

  // Apply immediately and close
  emit('update', {
    from: from ? formatDateYYYYMMDD(from) : '',
    to: to ? formatDateYYYYMMDD(to) : ''
  })
  isOpen.value = false
}

const formatDateYYYYMMDD = (date: Date) => {
  const yyyy = date.getFullYear()
  const mm = String(date.getMonth() + 1).padStart(2, '0')
  const dd = String(date.getDate()).padStart(2, '0')
  return `${yyyy}-${mm}-${dd}`
}

// Actions
const clearSelection = () => {
  selectionStart.value = null
  selectionEnd.value = null
  hoverDate.value = null
  activePreset.value = 'all-time'
}

const cancel = () => {
  // Reset to props values
  if (props.from) {
    selectionStart.value = new Date(props.from + 'T00:00:00')
  } else {
    selectionStart.value = null
  }
  if (props.to) {
    selectionEnd.value = new Date(props.to + 'T00:00:00')
  } else {
    selectionEnd.value = null
  }
  detectPreset()
  isOpen.value = false
}

const apply = () => {
  emit('update', {
    from: selectionStart.value ? formatDateYYYYMMDD(selectionStart.value) : '',
    to: selectionEnd.value ? formatDateYYYYMMDD(selectionEnd.value) : (selectionStart.value ? formatDateYYYYMMDD(selectionStart.value) : '')
  })
  isOpen.value = false
}

// Dropdown positioning
const calculateDropdownPosition = () => {
  if (!containerRef.value) return
  
  const rect = containerRef.value.getBoundingClientRect()
  const isMobile = window.innerWidth <= 600
  const dropdownHeight = isMobile ? 342 : 380 // 380 * 0.9 = 342
  const dropdownWidth = isMobile ? 522 : 580 // 580 * 0.9 = 522
  
  const spaceBelow = window.innerHeight - rect.bottom
  const spaceAbove = rect.top
  
  let top: number
  if (spaceBelow >= dropdownHeight || spaceBelow >= spaceAbove) {
    top = rect.bottom + 4
  } else {
    top = rect.top - dropdownHeight - 4
  }
  
  // Start by aligning to button's left edge
  let left = rect.left
  
  // If dropdown would overflow to the left, try to use space on the right
  if (left < 8) {
    // Calculate available space on both sides
    const spaceOnRight = window.innerWidth - rect.right
    const spaceOnLeft = rect.left
    
    // If there's more space on the right, shift to use it
    if (spaceOnRight > spaceOnLeft) {
      // Align to button's right edge, or use available right space
      left = Math.max(8, rect.right - dropdownWidth + 8)
    } else {
      // Otherwise, just align to left edge with padding
      left = 8
    }
  }
  
  // Ensure dropdown doesn't overflow to the right
  if (left + dropdownWidth > window.innerWidth) {
    left = Math.max(8, window.innerWidth - dropdownWidth - 8)
  }
  
  // Final check: ensure it doesn't overflow to the left
  if (left < 8) {
    left = 8
  }
  
  dropdownStyle.value = {
    top: `${top}px`,
    left: `${left}px`
  }
}

const toggleDropdown = () => {
  isOpen.value = !isOpen.value
  if (isOpen.value) {
    // Set view to include selected dates or today
    if (selectionStart.value) {
      rightMonth.value = selectionStart.value.getMonth()
      rightYear.value = selectionStart.value.getFullYear()
      if (rightMonth.value === 0) {
        leftMonth.value = 11
        leftYear.value = rightYear.value - 1
      } else {
        leftMonth.value = rightMonth.value - 1
        leftYear.value = rightYear.value
      }
    } else {
      rightMonth.value = today.getMonth()
      rightYear.value = today.getFullYear()
      if (rightMonth.value === 0) {
        leftMonth.value = 11
        leftYear.value = rightYear.value - 1
      } else {
        leftMonth.value = rightMonth.value - 1
        leftYear.value = rightYear.value
      }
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
  cancel()
}

// Keyboard handler
const handleKeydown = (event: KeyboardEvent) => {
  if (!isOpen.value) return
  if (event.key === 'Escape') {
    cancel()
  }
}

onMounted(() => {
  document.addEventListener('click', handleClickOutside)
  document.addEventListener('keydown', handleKeydown)
  window.addEventListener('scroll', calculateDropdownPosition, true)
  window.addEventListener('resize', calculateDropdownPosition)
})

onUnmounted(() => {
  document.removeEventListener('click', handleClickOutside)
  document.removeEventListener('keydown', handleKeydown)
  window.removeEventListener('scroll', calculateDropdownPosition, true)
  window.removeEventListener('resize', calculateDropdownPosition)
})
</script>

