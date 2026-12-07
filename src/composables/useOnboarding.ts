import { ref, computed } from 'vue'
import { supabaseRequest } from '@/supabase/request'

// Module-level shared state for all instances (singleton pattern)
const currentStep = ref(0)
const completedSteps = ref<Set<number>>(new Set())
const onboardingData = ref({
  theme: 'system' as 'light' | 'dark' | 'system',
  currency: '',
  accountsCreated: 0,
  masterCategoriesCreated: 0,
  skippedAccounts: false,
  skippedCategories: false
})

let inflightNeedsOnboardingPromise: Promise<boolean> | null = null
let inflightMarkCompletePromise: Promise<void> | null = null

export const useOnboarding = () => {
  // Check if user needs to complete onboarding
  const needsOnboarding = async (): Promise<boolean> => {
    if (inflightNeedsOnboardingPromise) {
      return inflightNeedsOnboardingPromise
    }

    const promise = (async () => {
      try {
        const { useAuthStore } = await import('@/stores/auth')
        const auth = useAuthStore()
        await auth.waitForAuth()

        if (!auth.user) {
          return false
        }

        const userId = auth.user.id
        const response = await supabaseRequest(
          client =>
            client
              .from('users')
              .select('setup_completed')
              .eq('id', userId)
              .single(),
          { context: 'onboarding.needsOnboarding', retries: 1 }
        )

        return response ? !(response as any).setup_completed : false
      } catch (error) {
        console.error('Error checking onboarding status:', error)
        return false
      }
    })()

    inflightNeedsOnboardingPromise = promise
    return promise
  }

  // Mark onboarding as complete in Supabase
  const markComplete = async (): Promise<void> => {
    if (inflightMarkCompletePromise) {
      return inflightMarkCompletePromise
    }

    const promise = (async () => {
      try {
        const { useAuthStore } = await import('@/stores/auth')
        const auth = useAuthStore()

        if (!auth.user) {
          throw new Error('User not authenticated')
        }

        const userId = auth.user.id
        await supabaseRequest(
          client =>
            client
              .from('users')
              .update({ setup_completed: true, updated_at: new Date().toISOString() })
              .eq('id', userId),
          { context: 'onboarding.markComplete', retries: 2 }
        )

        // Clear the onboarding check cache so future checks get fresh data from database
        inflightNeedsOnboardingPromise = null

        // Reset onboarding state after completion
        currentStep.value = 0
        completedSteps.value.clear()
        onboardingData.value = {
          theme: 'system',
          currency: '',
          accountsCreated: 0,
          masterCategoriesCreated: 0,
          skippedAccounts: false,
          skippedCategories: false
        }
      } catch (error) {
        console.error('Error marking onboarding complete:', error)
        throw error
      }
    })()

    inflightMarkCompletePromise = promise
    return promise
  }

  // Validation logic for each step
  const canProceed = computed(() => {
    switch (currentStep.value) {
      case 0: // Welcome - always valid
      case 1: // Video - always valid (can skip)
      case 2: // FinzenIntro - always valid
      case 3: // Theme - always valid (has default)
      case 5: // AccountIntro - always valid
      case 7: // BudgetIntro - always valid
      case 9: // Completion - always valid
        return true
      case 4: // Currency - must select a currency
        return onboardingData.value.currency && onboardingData.value.currency.trim().length > 0
      case 6: // Account - must have account or skip
        return onboardingData.value.accountsCreated > 0 || onboardingData.value.skippedAccounts
      case 8: // Budget - must have master category or skip
        return onboardingData.value.masterCategoriesCreated > 0 || onboardingData.value.skippedCategories
      default:
        return false
    }
  })

  // Navigation methods
  const nextStep = () => {
    if (canProceed.value && currentStep.value < 9) {
      completedSteps.value.add(currentStep.value)
      currentStep.value++
    }
  }

  const previousStep = () => {
    if (currentStep.value > 0) {
      currentStep.value--
    }
  }

  const goToStep = (step: number) => {
    if (step >= 0 && step <= 9) {
      currentStep.value = step
    }
  }

  const skipAccounts = () => {
    onboardingData.value.skippedAccounts = true
  }

  const skipCategories = () => {
    onboardingData.value.skippedCategories = true
  }

  const incrementAccountCount = () => {
    onboardingData.value.accountsCreated++
  }

  const decrementAccountCount = () => {
    if (onboardingData.value.accountsCreated > 0) {
      onboardingData.value.accountsCreated--
    }
  }

  const incrementMasterCategoryCount = () => {
    onboardingData.value.masterCategoriesCreated++
  }

  const decrementMasterCategoryCount = () => {
    if (onboardingData.value.masterCategoriesCreated > 0) {
      onboardingData.value.masterCategoriesCreated--
    }
  }

  const setTheme = (theme: string) => {
    onboardingData.value.theme = theme as 'light' | 'dark' | 'system'
  }

  const setCurrency = async (currency: string) => {
    onboardingData.value.currency = currency
    
    // Save currency to database immediately so AccountModal can use it
    try {
      const { useAuthStore } = await import('@/stores/auth')
      const auth = useAuthStore()

      if (!auth.user) {
        // User not authenticated yet, just update local state
        return
      }

      const userId = auth.user.id

      // Ensure user profile exists
      try {
        await supabaseRequest(
          client => client
            .from('users')
            .select('id')
            .eq('id', userId)
            .single(),
          { context: 'onboarding.setCurrency.ensureUser', retries: 1 }
        )
      } catch (userProfileError: any) {
        if (userProfileError?.code === 'PGRST116') {
          // User profile doesn't exist, create it
          // auth.user is guaranteed to exist here due to early return above
          await supabaseRequest(
            client => client
              .from('users')
              .insert({
                id: userId,
                email: auth.user!.email || '',
                primary_currency: currency,
                timezone: 'UTC',
                settings: {}
              }),
            { context: 'onboarding.setCurrency.createUser', retries: 1 }
          )
          return // Already saved via insert
        } else {
          throw userProfileError
        }
      }

      // Update existing user profile with new currency
      await supabaseRequest(
        client => client
          .from('users')
          .update({ 
            primary_currency: currency,
            updated_at: new Date().toISOString()
          })
          .eq('id', userId),
        { context: 'onboarding.setCurrency.update', retries: 1 }
      )
    } catch (error) {
      // Log error but don't block the UI - currency is still in local state
      console.error('Error saving currency to database:', error)
    }
  }

  const reset = () => {
    currentStep.value = 0
    completedSteps.value.clear()
    onboardingData.value = {
      theme: 'system',
      currency: '',
      accountsCreated: 0,
      masterCategoriesCreated: 0,
      skippedAccounts: false,
      skippedCategories: false
    }
    inflightNeedsOnboardingPromise = null
    inflightMarkCompletePromise = null
  }

  // Clear the onboarding check cache to force a fresh check
  const clearCache = () => {
    inflightNeedsOnboardingPromise = null
    inflightMarkCompletePromise = null
  }

  return {
    // State
    currentStep,
    completedSteps,
    onboardingData,

    // Computed
    canProceed,

    // Methods
    needsOnboarding,
    markComplete,
    nextStep,
    previousStep,
    goToStep,
    skipAccounts,
    skipCategories,
    incrementAccountCount,
    decrementAccountCount,
    incrementMasterCategoryCount,
    decrementMasterCategoryCount,
    setTheme,
    setCurrency,
    reset,
    clearCache
  }
}
