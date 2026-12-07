import { ref, computed, watch, isRef, type Ref } from 'vue'
import { supabaseRequest } from '@/supabase/request'
import { subDays } from 'date-fns'

export type TimeRange = '24h' | '7d' | '30d' | '90d' | '1y' | 'all'

interface OverviewMetrics {
  total_signups: number
  onboarding_completed: number
  onboarding_completion_rate: number
  activated_users: number
  activation_rate: number
  dau: number
  wau: number
  mau: number
  stickiness_ratio: number
}

interface GrowthDataPoint {
  date: string
  signups: number
  onboarding_completed: number
  activated: number
}

interface ActivityDataPoint {
  date: string
  active_users: number
}

interface HourlyActivityDataPoint {
  hour_start: string
  active_users: number
}

interface DailyActivityDataPoint {
  date: string
  active_users: number
}

interface FunnelStage {
  stage: string
  user_count: number
  conversion_rate: number
}

interface RetentionMetrics {
  total_users: number
  active_last_7_days: number
  active_last_30_days: number
  inactive_7_to_30_days: number
  inactive_30_plus_days: number
  retention_7_day: number
  retention_30_day: number
}

interface RetentionChartDataPoint {
  date: string
  active_7d_count: number
  at_risk_count: number
  churned_count: number
  total_users: number
}

export function useAdminMetrics(timeRange: TimeRange | Ref<TimeRange>) {
  const range = isRef(timeRange) ? timeRange : ref(timeRange)

  const overviewMetrics = ref<OverviewMetrics | null>(null)
  const currentlyActive = ref<number>(0)
  const growthData = ref<GrowthDataPoint[]>([])
  const dauData = ref<ActivityDataPoint[]>([])
  const wauData = ref<ActivityDataPoint[]>([])
  const mauData = ref<ActivityDataPoint[]>([])
  const hourlyData = ref<HourlyActivityDataPoint[]>([])
  const dailyActivityData = ref<DailyActivityDataPoint[]>([])
  const activityYears = ref<number[]>([])
  const funnelData = ref<FunnelStage[]>([])
  const retentionMetrics = ref<RetentionMetrics | null>(null)
  const retentionChartData = ref<RetentionChartDataPoint[]>([])
  const loading = ref(false)
  const error = ref<string | null>(null)

  const dateRange = computed(() => {
    const now = new Date()
    let startDate: Date

    switch (range.value) {
      case '24h':
        startDate = subDays(now, 1)
        break
      case '7d':
        startDate = subDays(now, 7)
        break
      case '30d':
        startDate = subDays(now, 30)
        break
      case '90d':
        startDate = subDays(now, 90)
        break
      case '1y':
        startDate = subDays(now, 365)
        break
      case 'all':
        startDate = new Date('2000-01-01')
        break
      default:
        startDate = subDays(now, 30)
    }

    return {
      start: startDate.toISOString(),
      end: now.toISOString()
    }
  })

  const fetchOverviewMetrics = async () => {
    try {
      const { start, end } = dateRange.value
      const result = await supabaseRequest<OverviewMetrics[]>(
        client => client.rpc('get_overview_metrics', {
          start_date: start,
          end_date: end
        }),
        { context: 'admin.getOverviewMetrics', retries: 1, returnResponse: true }
      )

      if (result?.data && Array.isArray(result.data) && result.data.length > 0) {
        overviewMetrics.value = result.data[0]
      }
    } catch (err) {
      console.error('[Admin] Failed to fetch overview metrics:', err)
      error.value = 'Failed to load overview metrics'
    }
  }

  const fetchGrowthData = async () => {
    try {
      const { start, end } = dateRange.value
      const result = await supabaseRequest<GrowthDataPoint[]>(
        client => client.rpc('get_growth_stats', {
          start_date: start,
          end_date: end
        }),
        { context: 'admin.getGrowthStats', retries: 1, returnResponse: true }
      )

      if (result?.data && Array.isArray(result.data)) {
        growthData.value = result.data
      }
    } catch (err) {
      console.error('[Admin] Failed to fetch growth data:', err)
      error.value = 'Failed to load growth data'
    }
  }

  const fetchActivityData = async () => {
    try {
      const { start, end } = dateRange.value

      // Fetch DAU
      const dauResult = await supabaseRequest<ActivityDataPoint[]>(
        client => client.rpc('get_dau_count', {
          start_date: start,
          end_date: end
        }),
        { context: 'admin.getDAU', retries: 1, returnResponse: true }
      )
      if (dauResult?.data && Array.isArray(dauResult.data)) {
        dauData.value = dauResult.data
      }

      // Fetch WAU
      const wauResult = await supabaseRequest<any[]>(
        client => client.rpc('get_wau_count', {
          start_date: start,
          end_date: end
        }),
        { context: 'admin.getWAU', retries: 1, returnResponse: true }
      )
      if (wauResult?.data && Array.isArray(wauResult.data)) {
        wauData.value = wauResult.data.map((d: any) => ({
          date: d.week_start || d.date,
          active_users: d.active_users
        }))
      }

      // Fetch MAU
      const mauResult = await supabaseRequest<any[]>(
        client => client.rpc('get_mau_count', {
          start_date: start,
          end_date: end
        }),
        { context: 'admin.getMAU', retries: 1, returnResponse: true }
      )
      if (mauResult?.data && Array.isArray(mauResult.data)) {
        mauData.value = mauResult.data.map((d: any) => ({
          date: d.month_start || d.date,
          active_users: d.active_users
        }))
      }
    } catch (err) {
      console.error('[Admin] Failed to fetch activity data:', err)
      error.value = 'Failed to load activity data'
    }
  }

  const fetchFunnelData = async () => {
    try {
      const { start, end } = dateRange.value
      const result = await supabaseRequest<FunnelStage[]>(
        client => client.rpc('get_funnel_stats', {
          start_date: start,
          end_date: end
        }),
        { context: 'admin.getFunnelStats', retries: 1, returnResponse: true }
      )

      if (result?.data && Array.isArray(result.data)) {
        funnelData.value = result.data
      }
    } catch (err) {
      console.error('[Admin] Failed to fetch funnel data:', err)
      error.value = 'Failed to load funnel data'
    }
  }

  const fetchRetentionMetrics = async () => {
    try {
      const { start, end } = dateRange.value
      const result = await supabaseRequest<RetentionMetrics[]>(
        client => client.rpc('get_retention_metrics', {
          start_date: start,
          end_date: end
        }),
        { context: 'admin.getRetentionMetrics', retries: 1, returnResponse: true }
      )

      if (result?.data && Array.isArray(result.data) && result.data.length > 0) {
        retentionMetrics.value = result.data[0]
      }
    } catch (err) {
      console.error('[Admin] Failed to fetch retention metrics:', err)
      error.value = 'Failed to load retention metrics'
    }
  }

  const fetchCurrentlyActive = async () => {
    try {
      // Use RPC function to bypass RLS and get all currently active users
      const result = await supabaseRequest<number>(
        client => client.rpc('get_currently_active_count'),
        { context: 'admin.getCurrentlyActive', retries: 1, returnResponse: true }
      )

      if (result?.data !== null && result?.data !== undefined) {
        currentlyActive.value = result.data
      }
    } catch (err) {
      console.error('[Admin] Failed to fetch currently active users:', err)
      error.value = 'Failed to load currently active users'
    }
  }

  const fetchHourlyActivity = async () => {
    try {
      // For hourly data, always use last 7 days regardless of selected time range
      const now = new Date()
      const sevenDaysAgo = subDays(now, 7)

      const result = await supabaseRequest<HourlyActivityDataPoint[]>(
        client => client.rpc('get_hourly_active_users', {
          start_date: sevenDaysAgo.toISOString(),
          end_date: now.toISOString()
        }),
        { context: 'admin.getHourlyActivity', retries: 1, returnResponse: true }
      )

      if (result?.data && Array.isArray(result.data)) {
        hourlyData.value = result.data
      }
    } catch (err) {
      console.error('[Admin] Failed to fetch hourly activity:', err)
      error.value = 'Failed to load hourly activity'
    }
  }

  const fetchDailyActivity = async (year: number) => {
    try {
      const result = await supabaseRequest<DailyActivityDataPoint[]>(
        client => client.rpc('get_daily_active_users', { target_year: year }),
        { context: 'admin.getDailyActivity', retries: 1, returnResponse: true }
      )

      if (result?.data && Array.isArray(result.data)) {
        dailyActivityData.value = result.data
      }
    } catch (err) {
      console.error('[Admin] Failed to fetch daily activity:', err)
      error.value = 'Failed to load daily activity'
    }
  }

  const fetchActivityYears = async () => {
    try {
      const result = await supabaseRequest<{ year: number }[]>(
        client => client.rpc('get_activity_years'),
        { context: 'admin.getActivityYears', retries: 1, returnResponse: true }
      )

      if (result?.data && Array.isArray(result.data)) {
        activityYears.value = result.data.map(item => item.year)
      }
    } catch (err) {
      console.error('[Admin] Failed to fetch activity years:', err)
      error.value = 'Failed to load activity years'
    }
  }

  const fetchRetentionChart = async (days: number = 30) => {
    try {
      const endDate = new Date().toISOString().split('T')[0]
      const startDate = new Date(Date.now() - days * 24 * 60 * 60 * 1000)
        .toISOString()
        .split('T')[0]

      const result = await supabaseRequest<RetentionChartDataPoint[]>(
        client => client.rpc('get_retention_chart_data', {
          start_date: startDate,
          end_date: endDate
        }),
        { context: 'admin.getRetentionChart', retries: 1, returnResponse: true }
      )

      if (result?.data && Array.isArray(result.data)) {
        retentionChartData.value = result.data
      }
    } catch (err) {
      console.error('[Admin] Failed to fetch retention chart:', err)
      error.value = 'Failed to load retention chart'
    }
  }

  const fetchAllMetrics = async () => {
    loading.value = true
    error.value = null

    try {
      await Promise.all([
        fetchOverviewMetrics(),
        fetchGrowthData(),
        fetchActivityData(),
        fetchFunnelData(),
        fetchRetentionMetrics(),
        fetchCurrentlyActive(),
        fetchHourlyActivity()
      ])
    } finally {
      loading.value = false
    }
  }

  // Watch for time range changes and refetch data
  watch(() => range.value, () => {
    void fetchAllMetrics()
  }, { immediate: true })

  return {
    overviewMetrics,
    currentlyActive,
    growthData,
    dauData,
    wauData,
    mauData,
    hourlyData,
    dailyActivityData,
    activityYears,
    funnelData,
    retentionMetrics,
    retentionChartData,
    loading,
    error,
    refetch: fetchAllMetrics,
    fetchHourlyActivity,
    fetchDailyActivity,
    fetchActivityYears,
    fetchRetentionChart
  }
}
