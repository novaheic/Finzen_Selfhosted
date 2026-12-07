<template>
  <div :id="`achievement-${achievementId}`" class="card p-4 relative flex flex-col achievement-card" :class="{ 'achievement-highlighted': isHighlighted }">
    <!-- Star button in top-right -->
    <button
      @click="$emit('toggle-star')"
      class="absolute top-3 right-3 text-gray-400 dark:text-gray-500 hover:text-yellow-500 dark:hover:text-yellow-400 transition-colors z-0"
      :class="{ 'text-yellow-500 dark:text-yellow-400': isStarred }"
      type="button"
      aria-label="Star achievement"
    >
      <svg class="w-4 h-4" :fill="isStarred ? 'currentColor' : 'none'" stroke="currentColor" stroke-width="1.75" viewBox="0 0 24 24">
        <path d="M12 2l2.91 5.88L21 9.27l-4.5 4.38 1.09 6.35L12 17.5l-5.59 2.5L7.5 13.65 3 9.27l6.09-1.39L12 2z" stroke-linejoin="round" stroke-linecap="round" />
      </svg>
    </button>

    <!-- Main content: Icon on left, text on right -->
    <div class="flex items-start gap-4 mb-4">
      <!-- Icon with circular progress -->
      <div class="flex-shrink-0">
        <div class="relative w-20 h-20">
          <!-- Progress circle SVG -->
          <svg class="w-20 h-20 transform -rotate-90" viewBox="0 0 100 100">
            <!-- Background circle -->
            <circle
              cx="50"
              cy="50"
              r="42"
              fill="none"
              class="stroke-gray-400 dark:stroke-gray-600"
              stroke-width="6"
            />
            <!-- Prerequisite progress circle (grey, behind main progress) - shows for condition-locked achievements -->
            <circle
              v-if="prerequisiteProgress && progress.locked && progress.prerequisiteName"
              cx="50"
              cy="50"
              r="42"
              fill="none"
              class="stroke-gray-300 dark:stroke-gray-600 transition-all duration-500"
              stroke-width="10"
              :stroke-dasharray="circumference"
              :stroke-dashoffset="prerequisiteStrokeDashoffset"
              stroke-linecap="round"
            />
            <!-- Main progress circle -->
            <circle
              cx="50"
              cy="50"
              r="42"
              fill="none"
              :stroke="progress.locked ? undefined : '#2BCBBA'"
              :class="progress.locked ? 'stroke-gray-400 dark:stroke-gray-500' : ''"
              stroke-width="10"
              :stroke-dasharray="circumference"
              :stroke-dashoffset="strokeDashoffset"
              stroke-linecap="round"
              class="transition-all duration-500"
            />
          </svg>
          
          <!-- Icon centered -->
          <div class="absolute inset-0 flex items-center justify-center">
            <!-- Show different lock icons based on lock type -->
            <div v-if="progress.locked" class="text-2xl" :class="isNotAvailableYet ? 'text-gray-300 dark:text-gray-700' : 'text-gray-400 dark:text-gray-500'">
              {{ isNotAvailableYet ? '🔐' : '🔒' }}
            </div>
            <!-- Show achievement icon otherwise -->
            <span v-else class="text-3xl" :class="{ 'grayscale opacity-50': !isUnlocked }">{{ icon }}</span>
          </div>
        </div>
      </div>

      <!-- Title, description, and unlocked text -->
      <div class="flex-1 min-w-0">
        <h3 class="text-base font-semibold mb-1 font-montserrat" :class="progress.locked ? 'text-gray-500 dark:text-gray-400' : 'text-gray-900 dark:text-gray-100'">{{ displayName }}</h3>
        <p class="text-xs font-montserrat mb-2" :class="progress.locked ? 'text-gray-400 dark:text-gray-500' : 'text-gray-600 dark:text-gray-400'">{{ displayDescription }}</p>
        
        <!-- Unlocked badge (if unlocked) -->
        <div v-if="isUnlocked" class="mt-1">
          <span class="inline-flex items-center gap-1 px-2 py-1 rounded-full bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-400 text-xs font-medium font-montserrat">
            <svg class="w-3 h-3 text-green-600 dark:text-green-400" fill="currentColor" viewBox="0 0 20 20">
              <path fill-rule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.707-9.293a1 1 0 00-1.414-1.414L9 10.586 7.707 9.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z" clip-rule="evenodd"/>
            </svg>
            <span>Got it!</span>
            <span v-if="unlockedAt" class="font-normal">· {{ formattedUnlockedDate }}</span>
          </span>
        </div>
        
        <!-- Progress text (if not unlocked) -->
        <p v-else class="text-xs font-medium font-montserrat mt-1" :class="progress.locked ? 'text-gray-500 dark:text-gray-400' : 'text-indigo-600 dark:text-indigo-400'">
          <span v-if="progress.locked && progress.prerequisiteName" class="inline">
            Unlock "
            <button
              @click="scrollToPrerequisite"
              @mouseleave="clearHighlight"
              @focus="(e) => (e.target as HTMLElement)?.blur()"
              class="underline hover:text-indigo-600 dark:hover:text-indigo-400 transition-colors cursor-pointer outline-none ring-0 focus:outline-none focus:ring-0"
              type="button"
            >
              {{ progress.prerequisiteName }}
            </button>
            " first
          </span>
          <span v-else>{{ progressText }}</span>
        </p>
      </div>
    </div>

    <!-- Footer: Progress bar and percentage text -->
    <div class="flex items-center gap-3 mt-auto achievement-footer">
      <!-- Progress bar (shorter width for more spacing, full width when stacked) -->
      <div class="h-3 bg-gray-200 dark:bg-gray-700 rounded-full overflow-hidden achievement-progress-bar">
        <div 
          class="h-full rounded-full transition-all duration-300 bg-gray-400 dark:bg-gray-500"
          :style="{ width: `${progressBarPercentage}%` }"
        ></div>
      </div>
      
      <!-- Percentage text (wraps on multiple lines, remaining space when horizontal, full width when stacked) -->
      <div class="text-[9px] text-gray-500 dark:text-gray-400 font-montserrat achievement-percentage-text">
        <span class="break-words leading-tight block">
          <span class="font-semibold">{{ percentageUnlocked }}%</span> of users have this achievement
        </span>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, ref, onUnmounted } from 'vue'

interface Props {
  achievementId: string
  name: string
  description: string
  icon: string
  isUnlocked: boolean
  isStarred: boolean
  progress: {
    current?: number
    total?: number
    percentage: number
    [key: string]: any
  }
  percentageUnlocked: number
  unlockedAt: string | null
  prerequisiteAchievementId?: string
  prerequisiteProgress?: {
    percentage: number
    [key: string]: any
  }
}

const props = defineProps<Props>()

const emit = defineEmits<{
  'toggle-star': []
  'scroll-to-achievement': [achievementId: string]
}>()

// Circle calculations for SVG progress indicator
const radius = 42
const circumference = 2 * Math.PI * radius

// Clean description to remove days requirement text
const cleanedDescription = computed(() => {
  // Remove patterns like "(90+ days)", "(180+ days)", "(365+ days)" etc.
  return props.description.replace(/\s*\(\d+\+\s*days?\)/gi, '')
})

// Check if achievement is "not available yet" (prerequisite not unlocked)
const isNotAvailableYet = computed(() => {
  return props.progress.locked && !!props.progress.prerequisiteName
})

// Display name - show "Locked" for locked achievements, actual name otherwise
const displayName = computed(() => {
  return props.progress.locked ? 'Locked' : props.name
})

// Display description - show generic placeholder for all locked achievements, cleaned description otherwise
const displayDescription = computed(() => {
  if (props.progress.locked) {
    return 'Requirement will become visible once unlocked'
  }
  return cleanedDescription.value
})

// Calculate progress bar percentage - always show percentage of users
const progressBarPercentage = computed(() => {
  return props.percentageUnlocked
})

const strokeDashoffset = computed(() => {
  // For locked achievements, show countdown progress in the circle
  if (props.progress.locked && typeof props.progress.current === 'number' && typeof props.progress.total === 'number') {
    const countdownProgress = Math.min((props.progress.current / props.progress.total) * 100, 100)
    const progressPercentage = Math.max(countdownProgress, 0)
    return circumference - (progressPercentage / 100) * circumference
  }
  // If unlocked, always show 100% progress regardless of current condition
  const progressPercentage = props.isUnlocked ? 100 : Math.min(Math.max(props.progress.percentage, 0), 100)
  return circumference - (progressPercentage / 100) * circumference
})

// Prerequisite progress ring (grey)
const prerequisiteStrokeDashoffset = computed(() => {
  if (!props.prerequisiteProgress) return circumference
  const progressPercentage = Math.min(Math.max(props.prerequisiteProgress.percentage, 0), 100)
  return circumference - (progressPercentage / 100) * circumference
})

// Highlight state for when prerequisite is clicked
const isHighlighted = ref(false)
let highlightTimeout: number | null = null

const scrollToPrerequisite = () => {
  if (!props.prerequisiteAchievementId) return
  
  // Emit event to parent to handle scrolling
  emit('scroll-to-achievement', props.prerequisiteAchievementId)
  
  // Set highlight on this card (will be cleared when mouse moves)
  isHighlighted.value = true
}

const clearHighlight = () => {
  // Clear highlight after a short delay to allow scroll animation
  if (highlightTimeout) clearTimeout(highlightTimeout)
  highlightTimeout = window.setTimeout(() => {
    isHighlighted.value = false
  }, 100)
}

onUnmounted(() => {
  if (highlightTimeout) clearTimeout(highlightTimeout)
})

// Format unlocked date
const formattedUnlockedDate = computed(() => {
  if (!props.unlockedAt) return ''
  
  const date = new Date(props.unlockedAt)
  const now = new Date()
  const diffTime = Math.abs(now.getTime() - date.getTime())
  const diffDays = Math.floor(diffTime / (1000 * 60 * 60 * 24))
  
  // If less than 7 days ago, show relative time
  if (diffDays === 0) return 'today'
  if (diffDays === 1) return 'yesterday'
  if (diffDays < 7) return `${diffDays} days ago`
  
  // Otherwise show formatted date as DD.MM.YYYY
  const day = String(date.getDate()).padStart(2, '0')
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const year = date.getFullYear()
  return `${day}.${month}.${year}`
})

// Progress text based on achievement criteria
const progressText = computed(() => {
  const { current, total, percentage, locked, lockReason, prerequisiteName } = props.progress

  // Check if locked
  if (locked) {
    // PRIORITY 1: If it's prerequisite-locked, show prerequisite message FIRST
    // Check both prerequisiteName and if lockReason contains "Unlock"
    if (prerequisiteName || (lockReason && lockReason.includes('Unlock'))) {
      const name = prerequisiteName || (lockReason?.match(/"([^"]+)"/)?.[1] || 'previous achievement')
      return `Unlock "${name}" first`
    }
    
    // PRIORITY 2: Otherwise it's time-locked, show countdown
    // Format: "Invest for 90 days first (currently 23 days)" -> "Unlocks in 67 days"
    // Only show countdown if current and total are meaningful numbers (not 0 and 1 from prerequisite locks)
    if (typeof current === 'number' && typeof total === 'number' && total > 1 && current >= 0) {
      const remaining = total - current
      if (remaining > 0) {
        return `Unlocks in ${remaining} day${remaining !== 1 ? 's' : ''}`
      }
    }
    
    // Fallback to lockReason if provided
    if (lockReason) {
      return lockReason
    }
  }

  // Format based on type of progress
  if (percentage >= 100) {
    return 'Complete!'
  }

  // For numerical progress with clear current/total
  if (typeof current === 'number' && typeof total === 'number' && total > 1) {
    // Show the ratio and percentage
    const pct = Math.floor(percentage)
    return `Progress: ${pct}%`
  }

  // For percentage-based progress
  return `${Math.floor(percentage)}% complete`
})
</script>

<style scoped>
/* Achievement card hover effects matching transaction/budget table rows */
.achievement-card {
  transition: background-color 0.15s ease-in-out;
}

/* Default: horizontal layout (bar and text side by side) */
.achievement-footer {
  flex-direction: row;
}

.achievement-progress-bar {
  flex: 0 0 75%;
}

.achievement-percentage-text {
  flex: 1;
  min-width: 0;
}

/* From 1460px down to 1280px: vertical layout (text under bar) */
@media (max-width: 1460px) and (min-width: 1280px) {
  .achievement-footer {
    flex-direction: column;
    align-items: stretch;
  }

  .achievement-progress-bar {
    flex: none;
    width: 100%;
  }

  .achievement-percentage-text {
    flex: none;
    width: 100%;
  }
}

/* From 1047px down to 1024px: vertical layout (text under bar) */
@media (max-width: 1047px) and (min-width: 1024px) {
  .achievement-footer {
    flex-direction: column;
    align-items: stretch;
  }

  .achievement-progress-bar {
    flex: none;
    width: 100%;
  }

  .achievement-percentage-text {
    flex: none;
    width: 100%;
  }
}

/* Below 364px: vertical layout (text under bar) */
@media (max-width: 364px) {
  .achievement-footer {
    flex-direction: column;
    align-items: stretch;
  }

  .achievement-progress-bar {
    flex: none;
    width: 100%;
  }

  .achievement-percentage-text {
    flex: none;
    width: 100%;
  }
}
</style>

<!-- Unscoped styles for light/dark mode hover effects -->
<style>
html:not(.dark) .achievement-card:hover {
  background-color: #dde1e7 !important;
}

html.dark .achievement-card:hover {
  background-color: #1f2937 !important;
}

/* Highlighted achievement (when prerequisite is clicked) */
html:not(.dark) .achievement-card.achievement-highlighted {
  background-color: #dde1e7 !important;
}

html.dark .achievement-card.achievement-highlighted {
  background-color: #1f2937 !important;
}
</style>

