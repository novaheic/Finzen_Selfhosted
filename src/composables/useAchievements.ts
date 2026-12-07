import { ref, computed } from 'vue'
import { supabase } from '@/supabase/client'
import { useAccounts } from '@/composables/useAccounts'
import { currencyService } from '@/services/currencyService'

export interface AchievementProgress {
  current?: number
  total?: number
  percentage: number
  locked?: boolean
  lockReason?: string
  [key: string]: any
}

export interface Achievement {
  id: string
  name: string
  description: string
  icon: string
  category: string
  criteria: Record<string, any>
  percentage_unlocked: number
}

export interface UserAchievement {
  id: string
  user_id: string
  achievement_id: string
  is_unlocked: boolean
  unlocked_at: string | null
  progress: AchievementProgress
  is_starred: boolean
  achievement?: Achievement
}

export type AchievementFilter = 'all' | 'achieved' | 'in_progress' | 'not_available'

// Module-level shared state for ALL instances
const sharedAchievements = ref<Achievement[]>([])
const sharedUserAchievements = ref<UserAchievement[]>([])
const sharedIsLoading = ref(false)

export const useAchievements = () => {
  // All instances share the same ref objects
  const achievements = sharedAchievements
  const userAchievements = sharedUserAchievements
  const isLoading = sharedIsLoading

  // Get user's primary currency for currency conversion
  const { userPrimaryCurrency } = useAccounts()

  // Fetch all achievements
  const fetchAchievements = async () => {
    const { data, error } = await supabase
      .from('achievements')
      .select('*')
      .order('created_at', { ascending: true })

    if (error) {
      console.error('Error fetching achievements:', error)
      return
    }

    achievements.value = data || []
  }

  // Fetch user's achievement progress
  const fetchUserAchievements = async () => {
    const { useAuthStore } = await import('@/stores/auth')
    const a = useAuthStore()
    const user = a.user
    if (!user) return

    const { data, error } = await supabase
      .from('user_achievements')
      .select(`
        *,
        achievement:achievements(*)
      `)
      .eq('user_id', user.id)

    if (error) {
      console.error('Error fetching user achievements:', error)
      return
    }

    userAchievements.value = data || []
  }

  // Initialize or get user achievement record
  const ensureUserAchievement = async (achievementId: string) => {
    const { useAuthStore: useAuthStore2 } = await import('@/stores/auth')
    const a2 = useAuthStore2()
    const user = a2.user
    if (!user) return null

    // Check if record exists
    let existing = userAchievements.value.find(ua => ua.achievement_id === achievementId)
    
    if (!existing) {
      // Create new record
      const { data, error } = await supabase
        .from('user_achievements')
        .insert({
          user_id: user.id,
          achievement_id: achievementId,
          is_unlocked: false,
          progress: {}
        })
        .select(`
          *,
          achievement:achievements(*)
        `)
        .single()

      if (!error && data) {
        userAchievements.value.push(data)
        existing = data
      }
    }

    return existing
  }

  // Toggle starred status
  const toggleStarred = async (achievementId: string) => {
    const { useAuthStore: useAuthStore4 } = await import('@/stores/auth')
    const a4 = useAuthStore4()
    const user = a4.user
    if (!user) return

    const existing = await ensureUserAchievement(achievementId)
    if (!existing) return

    const newStarred = !existing.is_starred

    const { data, error } = await supabase
      .from('user_achievements')
      .update({ is_starred: newStarred })
      .eq('id', existing.id)
      .select(`
        *,
        achievement:achievements(*)
      `)
      .single()

    if (!error && data) {
      const index = userAchievements.value.findIndex(ua => ua.id === existing.id)
      if (index !== -1) {
        userAchievements.value[index] = data
      }
    }
  }

  // Batch update achievement progress (Improvement #4: Batch Updates)
  const batchUpdateProgress = async (updates: Array<{
    achievementId: string
    progress: Record<string, any>
    isUnlocked: boolean
  }>) => {
    const { useAuthStore: useAuthStore5 } = await import('@/stores/auth')
    const a5 = useAuthStore5()
    const user = a5.user
    if (!user || updates.length === 0) return

    // Ensure all achievement records exist
    await Promise.all(updates.map(u => ensureUserAchievement(u.achievementId)))

    // Prepare batch upsert data
    const now = new Date().toISOString()
    const upsertData = updates.map(update => {
      const existing = userAchievements.value.find(ua => ua.achievement_id === update.achievementId)
      if (!existing) return null

      const updateData: any = {
        id: existing.id,
        user_id: user.id,
        achievement_id: update.achievementId,
        progress: update.progress,
        updated_at: now
      }

      // Only set unlock fields if newly unlocked
      if (update.isUnlocked && !existing.is_unlocked) {
        updateData.is_unlocked = true
        updateData.unlocked_at = now
      } else {
        updateData.is_unlocked = existing.is_unlocked
        updateData.unlocked_at = existing.unlocked_at
      }

      return updateData
    }).filter(Boolean)

    // Single batch upsert
    const { data, error } = await supabase
      .from('user_achievements')
      .upsert(upsertData, { onConflict: 'id' })
      .select(`
        *,
        achievement:achievements(*)
      `)

    if (!error && data) {
      // Update local state in one operation
      data.forEach(updated => {
        const index = userAchievements.value.findIndex(ua => ua.id === updated.id)
        if (index !== -1) {
          userAchievements.value[index] = updated
        }
      })
    }
  }

  // Helper function to identify achievement sequences and find prerequisites
  const findPrerequisiteAchievement = (achievement: Achievement, allAchievements: Achievement[], userAchievements: UserAchievement[]): Achievement | null => {
    const criteria = achievement.criteria
    const type = criteria.type
    
    // Get all achievements of the same type, sorted by threshold
    const sameTypeAchievements = allAchievements
      .filter(a => {
        const aCriteria = a.criteria
        if (aCriteria.type !== type) return false
        
        // For each type, extract the threshold value for sorting
        switch (type) {
          case 'monthly_portfolio_pnl':
          case 'monthly_portfolio_pnl_loss':
          case 'net_worth_growth_month':
          case 'net_worth_amount':
            return true // Compare by amount
          case 'net_worth_streak':
            return true // Compare by months
          case 'streak':
            return true // Compare by days
          case 'transaction_count':
            return true // Compare by count
          case 'investment_allocation':
            return true // Compare by percentage
          case 'portfolio_returns':
            return true // Compare by threshold_pct (but also consider min_days_invested)
          default:
            return false
        }
      })
      .sort((a, b) => {
        const aCriteria = a.criteria
        const bCriteria = b.criteria
        
        switch (type) {
          case 'monthly_portfolio_pnl':
            return (aCriteria.amount || 0) - (bCriteria.amount || 0)
          case 'monthly_portfolio_pnl_loss':
            // For losses, compare absolute values (more negative = higher threshold)
            return Math.abs(bCriteria.amount || 0) - Math.abs(aCriteria.amount || 0)
          case 'net_worth_growth_month':
          case 'net_worth_amount':
            return (aCriteria.amount || 0) - (bCriteria.amount || 0)
          case 'net_worth_streak':
            return (aCriteria.months || 0) - (bCriteria.months || 0)
          case 'streak':
            return (aCriteria.days || 0) - (bCriteria.days || 0)
          case 'transaction_count':
            return (aCriteria.count || 0) - (bCriteria.count || 0)
          case 'investment_allocation':
            return (aCriteria.percentage || 0) - (bCriteria.percentage || 0)
          case 'portfolio_returns':
            // First sort by min_days_invested, then by threshold_pct
            const aDays = aCriteria.min_days_invested || 0
            const bDays = bCriteria.min_days_invested || 0
            if (aDays !== bDays) return aDays - bDays
            return (aCriteria.threshold_pct || 0) - (bCriteria.threshold_pct || 0)
          default:
            return 0
        }
      })
    
    // Find the current achievement's position
    const currentIndex = sameTypeAchievements.findIndex(a => a.id === achievement.id)
    if (currentIndex <= 0) return null // First in sequence or not found
    
    // Find the previous achievement that should be unlocked first
    for (let i = currentIndex - 1; i >= 0; i--) {
      const prevAchievement = sameTypeAchievements[i]
      const userAchievement = userAchievements.find(ua => ua.achievement_id === prevAchievement.id)
      if (userAchievement?.is_unlocked) {
        // Previous achievement is unlocked, so this one can be attempted
        return null
      }
      // Previous achievement is not unlocked, return it as prerequisite
      return prevAchievement
    }
    
    return null
  }

  // Calculate progress for each achievement type
  const calculateProgress = async (achievement: Achievement, userStats: any, usdConversionRate: number = 1): Promise<AchievementProgress> => {
    const criteria = achievement.criteria
    const type = criteria.type

    // Check if achievement is already unlocked - never lock an unlocked achievement
    const userAchievement = userAchievements.value.find(ua => ua.achievement_id === achievement.id)
    const isAlreadyUnlocked = userAchievement?.is_unlocked || false

    // For portfolio_returns, check time lock FIRST (time locks take precedence over prerequisites)
    // But skip if already unlocked
    if (type === 'portfolio_returns' && !isAlreadyUnlocked) {
      const daysInvested = userStats.daysWithInvestments || 0
      const minDays = criteria.min_days_invested || 0
      
      // If time requirement isn't met, return time lock (skip prerequisite check)
      if (daysInvested < minDays) {
        return {
          current: daysInvested,
          total: minDays,
          percentage: 0,
          locked: true,
          lockReason: `Invest for ${minDays} days first (currently ${daysInvested} days)`
        }
      }
    }

    // Check for prerequisite achievements (only if not already unlocked and not time-locked)
    if (!isAlreadyUnlocked) {
      const prerequisite = findPrerequisiteAchievement(achievement, achievements.value, userAchievements.value)
      
      // If there's a prerequisite that isn't unlocked, lock this achievement
      if (prerequisite) {
        return {
          current: 0,
          total: 1,
          percentage: 0,
          locked: true,
          lockReason: `Unlock "${prerequisite.name}" first`,
          prerequisiteName: prerequisite.name
        }
      }
    }

    switch (type) {
      case 'setup': {
        const accountCount = userStats.accountCount || 0
        const categoryCount = userStats.categoryCount || 0
        const requiredAccounts = criteria.accounts || 0
        const requiredCategories = criteria.categories || 0
        
        // Both conditions must be met for 100%
        const accountsMet = accountCount >= requiredAccounts
        const categoriesMet = categoryCount >= requiredCategories
        const bothMet = accountsMet && categoriesMet
        
        // Calculate partial progress
        const accountProgress = Math.min(accountCount / requiredAccounts, 1)
        const categoryProgress = Math.min(categoryCount / requiredCategories, 1)
        const avgProgress = (accountProgress + categoryProgress) / 2
        
        return {
          current: accountCount + categoryCount,
          total: requiredAccounts + requiredCategories,
          percentage: bothMet ? 100 : avgProgress * 100
        }
      }

      case 'streak': {
        const currentStreak = userStats.transactionStreak || 0
        const required = criteria.days || 0
        return {
          current: currentStreak,
          total: required,
          percentage: Math.min((currentStreak / required) * 100, 100)
        }
      }

      case 'net_worth_streak': {
        const currentStreak = userStats.netWorthGrowthStreak || 0
        const required = criteria.months || 0
        return {
          current: currentStreak,
          total: required,
          percentage: Math.min((currentStreak / required) * 100, 100)
        }
      }

      case 'net_worth_amount': {
        const currentNetWorth = userStats.netWorth || 0
        const thresholdUSD = criteria.amount || 0
        const required = thresholdUSD * usdConversionRate
        return {
          current: currentNetWorth,
          total: required,
          percentage: Math.min((currentNetWorth / required) * 100, 100)
        }
      }

      case 'cashflow_ratio': {
        const ratio = userStats.inflowToExpenseRatio || 0
        const required = criteria.ratio || 1
        return {
          current: ratio,
          total: required,
          percentage: Math.min((ratio / required) * 100, 100)
        }
      }

      case 'investment_allocation': {
        const allocation = userStats.investmentAllocation || 0
        const required = criteria.percentage || 0.5
        return {
          current: allocation,
          total: required,
          percentage: Math.min((allocation / required) * 100, 100)
        }
      }

      case 'transaction_count': {
        const count = userStats.totalTransactions || 0
        const required = criteria.count || 100
        return {
          current: count,
          total: required,
          percentage: Math.min((count / required) * 100, 100)
        }
      }

      case 'asset_class_count': {
        const count = userStats.assetClassCount || 0
        const required = criteria.count || 3
        return {
          current: count,
          total: required,
          percentage: Math.min((count / required) * 100, 100)
        }
      }

      case 'portfolio_returns': {
        const returns = userStats.portfolioReturnsPct || 0
        const threshold = criteria.threshold_pct || 0

        // Time lock already checked above, so just check return percentage
        return {
          current: returns,
          total: threshold,
          percentage: returns >= threshold ? 100 : Math.max(0, (returns / threshold) * 100)
        }
      }

      case 'net_worth_growth_month': {
        const maxGrowth = userStats.maxMonthlyNetWorthGrowth || 0
        const thresholdUSD = criteria.amount || 1000
        const required = thresholdUSD * usdConversionRate
        return {
          current: maxGrowth,
          total: required,
          percentage: Math.min((maxGrowth / required) * 100, 100)
        }
      }

      case 'busy_day': {
        const maxDay = userStats.maxTransactionsPerDay || 0
        const required = criteria.count || 5
        return {
          current: maxDay,
          total: required,
          percentage: Math.min((maxDay / required) * 100, 100)
        }
      }

      case 'busy_month': {
        const maxMonth = userStats.maxTransactionsPerMonth || 0
        const required = criteria.count || 50
        return {
          current: maxMonth,
          total: required,
          percentage: Math.min((maxMonth / required) * 100, 100)
        }
      }

      case 'monthly_portfolio_pnl': {
        const maxPnl = userStats.maxMonthlyPortfolioPnl || 0
        const thresholdUSD = criteria.amount || 500
        const required = thresholdUSD * usdConversionRate
        return {
          current: maxPnl,
          total: required,
          percentage: maxPnl >= required ? 100 : Math.max(0, (maxPnl / required) * 100)
        }
      }

      case 'monthly_portfolio_pnl_loss': {
        // For losses, we check if minPnl (most negative) is <= the threshold (which is negative)
        const minPnl = userStats.minMonthlyPortfolioPnl || 0
        const thresholdUSD = criteria.amount || -500 // Negative value in USD
        // Convert threshold to user's currency (preserving negative sign)
        const threshold = Math.abs(thresholdUSD) * usdConversionRate * -1
        // minPnl is already negative, so we check progress toward the threshold
        // If minPnl is -300 and threshold is -500, progress is 300/500 = 60%
        // If minPnl is -600 and threshold is -500, we've exceeded it, so 100%
        const absMinPnl = Math.abs(minPnl)
        const absThreshold = Math.abs(threshold)
        return {
          current: absMinPnl, // Show absolute value for display
          total: absThreshold,
          percentage: minPnl <= threshold ? 100 : Math.max(0, (absMinPnl / absThreshold) * 100)
        }
      }

      default:
        return { current: 0, total: 1, percentage: 0 }
    }
  }

  // Check and update all achievements
  const checkAchievements = async (userStats: any) => {
    // Pre-calculate USD conversion rate ONCE (Improvement #3: Pre-Calculate Currency)
    const userCurrency = userPrimaryCurrency.value || 'USD'
    let usdConversionRate = 1
    if (userCurrency !== 'USD') {
      try {
        usdConversionRate = await currencyService.convertCurrency(1, 'USD', userCurrency)
      } catch (error) {
        console.warn('Currency conversion failed, using USD:', error)
      }
    }

    // Collect all updates (Improvement #4: Batch Updates)
    const updates: Array<{
      achievementId: string
      progress: Record<string, any>
      isUnlocked: boolean
    }> = []

    // Sort achievements by type and threshold to process prerequisites in correct order
    const sortedAchievements = [...achievements.value].sort((a, b) => {
      const aType = a.criteria?.type || ''
      const bType = b.criteria?.type || ''
      
      // Group by type first
      if (aType !== bType) return aType.localeCompare(bType)
      
      // Then sort by threshold within each type
      switch (aType) {
        case 'net_worth_amount':
        case 'net_worth_growth_month':
        case 'monthly_portfolio_pnl':
          return (a.criteria?.amount || 0) - (b.criteria?.amount || 0)
        case 'monthly_portfolio_pnl_loss':
          return Math.abs(b.criteria?.amount || 0) - Math.abs(a.criteria?.amount || 0)
        case 'net_worth_streak':
          return (a.criteria?.months || 0) - (b.criteria?.months || 0)
        case 'streak':
          return (a.criteria?.days || 0) - (b.criteria?.days || 0)
        case 'transaction_count':
        case 'busy_day':
        case 'busy_month':
          return (a.criteria?.count || 0) - (b.criteria?.count || 0)
        case 'investment_allocation':
          return (a.criteria?.percentage || 0) - (b.criteria?.percentage || 0)
        case 'portfolio_returns':
          const aDays = a.criteria?.min_days_invested || 0
          const bDays = b.criteria?.min_days_invested || 0
          if (aDays !== bDays) return aDays - bDays
          return (a.criteria?.threshold_pct || 0) - (b.criteria?.threshold_pct || 0)
        default:
          return 0
      }
    })

    for (const achievement of sortedAchievements) {
      const progress = await calculateProgress(achievement, userStats, usdConversionRate)
      const isUnlocked = progress.percentage >= 100

      // Get existing achievement record (Improvement #2: Skip Unchanged)
      const existing = getUserAchievement(achievement.id)
      
      // Skip update if progress is unchanged
      if (existing && 
          existing.progress?.percentage === progress.percentage &&
          existing.progress?.current === progress.current &&
          existing.progress?.total === progress.total &&
          existing.is_unlocked === isUnlocked) {
        continue
      }

      // Optimistically update in-memory state for prerequisite chains
      // This ensures subsequent achievements see the updated unlock status
      if (existing) {
        const index = userAchievements.value.findIndex(ua => ua.id === existing.id)
        if (index !== -1) {
          userAchievements.value[index] = {
            ...existing,
            progress: {
              current: progress.current,
              total: progress.total,
              percentage: progress.percentage,
              locked: progress.locked,
              lockReason: progress.lockReason,
              prerequisiteName: progress.prerequisiteName
            },
            is_unlocked: isUnlocked || existing.is_unlocked,
            unlocked_at: (isUnlocked && !existing.is_unlocked) ? new Date().toISOString() : existing.unlocked_at
          }
        }
      }

      updates.push({
        achievementId: achievement.id,
        progress: {
          current: progress.current,
          total: progress.total,
          percentage: progress.percentage,
          locked: progress.locked,
          lockReason: progress.lockReason,
          prerequisiteName: progress.prerequisiteName
        },
        isUnlocked
      })
    }

    // Batch update all changes in a single database call
    if (updates.length > 0) {
      await batchUpdateProgress(updates)
    }
  }

  // Initialize
  const initialize = async () => {
    isLoading.value = true
    await fetchAchievements()
    await fetchUserAchievements()
    isLoading.value = false
  }

  // Get user achievement for a specific achievement
  const getUserAchievement = (achievementId: string) => {
    return userAchievements.value.find(ua => ua.achievement_id === achievementId)
  }

  // Get combined achievement data
  const achievementsWithProgress = computed(() => {
    return achievements.value.map(achievement => {
      const userAchievement = getUserAchievement(achievement.id)
      return {
        ...achievement,
        is_unlocked: userAchievement?.is_unlocked || false,
        is_starred: userAchievement?.is_starred || false,
        progress: userAchievement?.progress || { current: 0, total: 1, percentage: 0 },
        unlocked_at: userAchievement?.unlocked_at || null
      }
    })
  })

  // Sorting helper: Unlocked (rarer first) > Achievable but locked (nearest to unlock first) > Locked at bottom (sorted by progress to unlock)
  const sortAchievements = <T extends { is_unlocked: boolean; percentage_unlocked: number; progress: { percentage: number; prerequisiteName?: string; current?: number; total?: number; locked?: boolean } }>(list: T[]): T[] => {
    const unlocked = list.filter(a => a.is_unlocked)
    
    // Helper to check if achievement is time-locked
    const isTimeLocked = (a: T): boolean => {
      return !!(a.progress?.locked && typeof a.progress.current === 'number' && typeof a.progress.total === 'number' && a.progress.total > 1 && !a.progress.prerequisiteName)
    }
    
    // Helper to get progress toward unlocking (for sorting locked achievements)
    const getUnlockProgress = (a: T): number => {
      // Condition-locked: use prerequisite progress
      if (a.progress?.prerequisiteName) {
        return (a.progress as any)?.prerequisiteProgressPercentage || 0
      }
      // Time-locked: use countdown progress
      if (isTimeLocked(a)) {
        return Math.min(((a.progress?.current || 0) / (a.progress?.total || 1)) * 100, 100)
      }
      return 0
    }
    
    // "Not available yet" = has prerequisite that isn't unlocked (prerequisiteName exists)
    const notAvailableYet = list.filter(a => !a.is_unlocked && a.progress?.prerequisiteName)
    // "Time-locked" = locked with countdown (current/total) but no prerequisite
    const timeLocked = list.filter(a => !a.is_unlocked && isTimeLocked(a))
    // "Achievable but locked" = locked but no prerequisite and not time-locked (has actual progress)
    const achievableButLocked = list.filter(a => !a.is_unlocked && !a.progress?.prerequisiteName && !isTimeLocked(a))

    // Unlocked: rarer first (lower percentage_unlocked)
    unlocked.sort((a, b) => (a.percentage_unlocked ?? 0) - (b.percentage_unlocked ?? 0))
    
    // Achievable but locked: sort by progress (highest first), then by rarity
    achievableButLocked.sort((a, b) => {
      const aProgress = a.progress?.percentage || 0
      const bProgress = b.progress?.percentage || 0
      if (Math.abs(aProgress - bProgress) > 0.1) {
        return bProgress - aProgress // Higher progress first
      }
      return (a.percentage_unlocked ?? 0) - (b.percentage_unlocked ?? 0) // Then rarer first
    })
    
    // Combine time-locked and not available yet, sort by progress toward unlocking (highest first)
    const lockedAtBottom = [...timeLocked, ...notAvailableYet]
    lockedAtBottom.sort((a, b) => {
      const aProgress = getUnlockProgress(a)
      const bProgress = getUnlockProgress(b)
      if (Math.abs(aProgress - bProgress) > 0.1) {
        return bProgress - aProgress // Higher progress first (closer to unlocking)
      }
      return (a.percentage_unlocked ?? 0) - (b.percentage_unlocked ?? 0) // Then rarer first
    })

    return [...unlocked, ...achievableButLocked, ...lockedAtBottom]
  }

  // Filtered + sorted achievements
  const getFilteredAchievements = (filter: AchievementFilter, starredOnly: boolean): typeof achievementsWithProgress.value => {
    const filtered = achievementsWithProgress.value.filter(a => {
      if (starredOnly && !a.is_starred) return false
      
      if (filter === 'achieved') return a.is_unlocked
      if (filter === 'in_progress') {
        // In progress = not unlocked, no prerequisite (achievable)
        return !a.is_unlocked && !a.progress?.prerequisiteName
      }
      if (filter === 'not_available') {
        // Not available = not unlocked, has prerequisite (condition-locked)
        return !a.is_unlocked && !!a.progress?.prerequisiteName
      }
      
      return true // 'all'
    })
    return sortAchievements(filtered)
  }

  const reset = () => {
    sharedAchievements.value = []
    sharedUserAchievements.value = []
    sharedIsLoading.value = false
  }

  return {
    achievements,
    userAchievements,
    achievementsWithProgress,
    isLoading,
    initialize,
    fetchAchievements,
    fetchUserAchievements,
    calculateProgress,
    checkAchievements,
    toggleStarred,
    getUserAchievement,
    getFilteredAchievements,
    reset
  }
}

// Export reset function for logout
export const resetAchievements = () => {
  sharedAchievements.value = []
  sharedUserAchievements.value = []
  sharedIsLoading.value = false
}

/**
 * CRITICAL: Clear module-level state before page unload
 * This prevents memory leaks when the page is reloaded.
 */
if (typeof window !== 'undefined') {
  const clearOnUnload = () => {
    resetAchievements()
  }
  window.addEventListener('beforeunload', clearOnUnload)
  window.addEventListener('pagehide', clearOnUnload)
}

