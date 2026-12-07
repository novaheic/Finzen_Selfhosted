<template>
  <!-- Scrollable backdrop with modal that maintains appearance on all screen sizes -->
  <div
    class="fixed inset-0 bg-[#E9E9E9]/80 dark:bg-[#121212]/80 backdrop-blur-sm z-[60]
           flex items-start sm:items-center justify-center p-4 sm:p-6
           overflow-y-auto">
    <!-- Main Modal Container -->
    <div
      class="bg-[#ECECEC] dark:bg-[#1B1B1B] rounded-[15px]
           w-full max-w-2xl shadow-[2px_4px_25px_0px_rgba(0,0,0,0.12)] dark:shadow-[2px_4px_30px_0px_rgba(0,0,0,0.09)]
           lg:max-h-[90vh] lg:flex lg:flex-col
           my-4 sm:my-0">

      <!-- Progress Section -->
      <div class="px-6 lg:px-12 pt-8 lg:pt-6 pb-4">
        <!-- Segmented Progress Bar -->
        <div class="space-y-1.5">
          <!-- Labels -->
          <div class="flex justify-between gap-2">
            <div
              v-for="(segment, index) in segments"
              :key="`label-${index}`"
              class="flex-1 flex flex-col items-center">
              <span
                class="text-[10px] font-montserrat font-light text-black/50 dark:text-white/50 whitespace-nowrap">
                {{ segment.title }}
              </span>
            </div>
          </div>

          <!-- Progress Segments with Checkmarks in Gaps -->
          <div class="flex items-center relative gap-0.5">
            <template v-for="(segment, index) in segments" :key="`segment-${index}`">
              <div class="flex-1 flex flex-col">
                <!-- Segment Background -->
                <div class="w-full bg-[#F9F9F9] dark:bg-[#111111] rounded-full h-2 overflow-hidden">
                  <div
                    :style="{ width: `${segment.fillPercentage}%` }"
                    class="bg-black dark:bg-white h-full rounded-full transition-all duration-300">
                  </div>
                </div>
              </div>
              <!-- Checkmark in gap after segment (if not last segment) -->
              <div
                v-if="index < segments.length - 1"
                class="flex items-center justify-center relative"
                style="width: 0.5rem; min-width: 0.5rem;">
                <div
                  v-if="segment.fillPercentage === 100 && currentStep > segment.endStep"
                  class="absolute w-5 h-5 rounded-full bg-black dark:bg-white flex items-center justify-center z-10"
                  style="left: 50%; top: 50%; transform: translate(-50%, -50%);">
                  <svg
                    class="w-3 h-3 text-white dark:text-black"
                    fill="none"
                    stroke="currentColor"
                    viewBox="0 0 24 24">
                    <path
                      stroke-linecap="round"
                      stroke-linejoin="round"
                      stroke-width="3"
                      d="M5 13l4 4L19 7" />
                  </svg>
                </div>
              </div>
            </template>
            <!-- Checkmark at the end (right side) when on completion step -->
            <div
              v-if="segments[segments.length - 1]?.fillPercentage === 100 && currentStep === 9"
              class="flex items-center justify-center relative ml-0.5"
              style="width: 0.5rem; min-width: 0.5rem;">
              <div
                class="absolute w-5 h-5 rounded-full bg-black dark:bg-white flex items-center justify-center z-10"
                style="left: -0.5rem; top: 50%; transform: translateY(-50%);">
                <svg
                  class="w-3 h-3 text-white dark:text-black"
                  fill="none"
                  stroke="currentColor"
                  viewBox="0 0 24 24">
                  <path
                    stroke-linecap="round"
                    stroke-linejoin="round"
                    stroke-width="3"
                    d="M5 13l4 4L19 7" />
                </svg>
              </div>
            </div>
          </div>
        </div>
      </div>

      <!-- Step Content - Scrollable on desktop only, natural height on mobile -->
      <div class="px-6 lg:px-8 py-6 lg:overflow-y-auto lg:flex-1 lg:min-h-0">
        <Transition
          mode="out-in"
          enter-active-class="transition-opacity duration-300"
          leave-active-class="transition-opacity duration-300"
          enter-from-class="opacity-0"
          leave-to-class="opacity-0">
          <component :is="currentStepComponent" :key="currentStep" />
        </Transition>
      </div>

      <!-- Navigation Footer -->
      <div
        class="px-6 lg:px-8 pb-10 lg:pb-8 pt-4 space-y-3 border-t border-black/5
               dark:border-white/5">
        <div class="flex gap-3">
          <!-- Back Button -->
          <button
            v-if="currentStep > 0"
            @click="previousStep"
            class="px-6 py-2.5 text-sm font-montserrat font-semibold
                   text-black/70 dark:text-white/70 bg-[#F9F9F9]
                   dark:bg-[#111111] rounded-lg hover:opacity-90
                   transition-opacity border-0">
            Back
          </button>

          <!-- Next/Continue Button -->
          <button
            v-if="currentStep < totalSteps - 1"
            @click="nextStep"
            :disabled="!canProceed"
            :class="[
              'flex-1 px-6 py-2.5 text-sm font-montserrat font-semibold bg-black text-white dark:bg-white dark:text-black rounded-lg transition-opacity border-0',
              canProceed ? 'hover:opacity-90 cursor-pointer' : 'opacity-40 cursor-not-allowed'
            ]">
            {{ currentStep === totalSteps - 2 ? 'Finish Setup' : 'Continue' }}
          </button>

          <!-- Get Started Button (Final Step) -->
          <button
            v-else
            @click="completeOnboarding"
            :disabled="completing"
            class="get-started-btn flex-1 px-6 py-2.5 text-sm font-montserrat font-semibold
                   rounded-lg border-0 relative overflow-hidden
                   disabled:opacity-50">
            <span class="relative z-10 flex items-center justify-center gap-2">
              <span>{{ completing ? 'Setting up...' : "Let's Go!" }}</span>
              <svg
                v-if="!completing"
                class="arrow-icon w-4 h-4"
                fill="none"
                stroke="currentColor"
                stroke-width="2"
                stroke-linecap="round"
                stroke-linejoin="round"
                viewBox="0 0 24 24">
                <path d="M5 12h14M12 5l7 7-7 7" />
              </svg>
            </span>
          </button>
        </div>

        <!-- Error Message -->
        <div v-if="error" class="p-3 bg-red-50 dark:bg-red-900/20 rounded-lg">
          <p class="text-sm text-red-600 dark:text-red-400 font-montserrat">
            {{ error }}
          </p>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, ref, markRaw } from 'vue'
import { useOnboarding } from '@/composables/useOnboarding'
import WelcomeStep from './onboarding/WelcomeStep.vue'
import OverviewStep from './onboarding/OverviewStep.vue'
import FinzenIntroStep from './onboarding/FinzenIntroStep.vue'
import ThemeStep from './onboarding/ThemeStep.vue'
import CurrencyStep from './onboarding/CurrencyStep.vue'
import AccountIntroStep from './onboarding/AccountIntroStep.vue'
import AccountStep from './onboarding/AccountStep.vue'
import BudgetIntroStep from './onboarding/BudgetIntroStep.vue'
import BudgetStep from './onboarding/BudgetStep.vue'
import CompletionStep from './onboarding/CompletionStep.vue'

const emit = defineEmits<{
  completed: []
}>()

const {
  currentStep,
  canProceed,
  nextStep,
  previousStep,
  markComplete
} = useOnboarding()

const completing = ref(false)
const error = ref<string | null>(null)

// Total steps including completion (but completion is excluded from progress)
const totalSteps = 10

// Step component mapping (using markRaw to prevent unnecessary reactivity)
const stepComponents = [
  markRaw(WelcomeStep),        // 0
  markRaw(OverviewStep),          // 1
  markRaw(FinzenIntroStep),    // 2 - Welcome milestone completes here
  markRaw(ThemeStep),          // 3
  markRaw(CurrencyStep),       // 4 - General milestone completes here
  markRaw(AccountIntroStep),   // 5
  markRaw(AccountStep),        // 6 - Accounts milestone completes here
  markRaw(BudgetIntroStep),    // 7
  markRaw(BudgetStep),         // 8 - Budget milestone completes here
  markRaw(CompletionStep)      // 9 - Excluded from progress
]

// Segment definitions
const segments = computed(() => {
  // Calculate fill percentage for each segment
  const getSegmentFill = (segmentEndStep: number, segmentStartStep: number) => {
    if (currentStep.value === 0) {
      return 0
    }
    if (currentStep.value >= 9) {
      return 100
    }
    if (currentStep.value < segmentStartStep) {
      return 0
    }
    if (currentStep.value >= segmentEndStep) {
      return 100
    }
    // Calculate partial fill within segment
    // Each segment spans 2 steps
    const stepsInSegment = segmentEndStep - segmentStartStep + 1
    const stepsCompleted = currentStep.value - segmentStartStep + 1
    return (stepsCompleted / stepsInSegment) * 100
  }

  return [
    {
      title: 'Welcome',
      startStep: 1,  // OverviewStep
      endStep: 2,    // FinzenIntroStep
      fillPercentage: getSegmentFill(2, 1)
    },
    {
      title: 'General',
      startStep: 3,  // ThemeStep
      endStep: 4,    // CurrencyStep
      fillPercentage: getSegmentFill(4, 3)
    },
    {
      title: 'Accounts',
      startStep: 5,  // AccountIntroStep
      endStep: 6,    // AccountStep
      fillPercentage: getSegmentFill(6, 5)
    },
    {
      title: 'Budget',
      startStep: 7,  // BudgetIntroStep
      endStep: 8,    // BudgetStep
      fillPercentage: getSegmentFill(8, 7)
    }
  ]
})

// Current step component
const currentStepComponent = computed(() => stepComponents[currentStep.value])

// Complete onboarding
const completeOnboarding = async () => {
  completing.value = true
  error.value = null

  try {
    await markComplete()
    emit('completed')
  } catch (err) {
    error.value = 'Failed to complete setup. Please try again.'
    console.error('Error completing onboarding:', err)
    completing.value = false
  }
}
</script>

<style scoped>
.get-started-btn {
  position: relative;
  color: white;
  background-image: linear-gradient(to right, white 0%, white 50%, black 50%, black 100%);
  background-size: 200% 100%;
  background-position: right center;
  background-color: black;
  box-shadow: none;
  transition: background-position 0.4s cubic-bezier(0.4, 0, 0.2, 1),
              color 0.4s cubic-bezier(0.4, 0, 0.2, 1),
              box-shadow 0.4s cubic-bezier(0.4, 0, 0.2, 1);
}

.dark .get-started-btn {
  color: black;
  background-image: linear-gradient(to right, black 0%, black 50%, white 50%, white 100%);
  background-color: white;
}

.get-started-btn:hover:not(:disabled) {
  background-position: left center;
  color: black;
  box-shadow: 0 4px 12px rgba(0, 0, 0, 0.15);
}

.dark .get-started-btn:hover:not(:disabled) {
  color: white;
  box-shadow: 0 4px 12px rgba(255, 255, 255, 0.15);
}

.arrow-icon {
  opacity: 0;
  transform: translateX(-4px);
  transition: opacity 0.3s cubic-bezier(0.4, 0, 0.2, 1),
              transform 0.3s cubic-bezier(0.4, 0, 0.2, 1);
}

.get-started-btn:hover:not(:disabled) .arrow-icon {
  opacity: 1;
  transform: translateX(0);
}
</style>
