<template>
  <div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
    <!-- Total Signups -->
    <MetricCard
      title="Total Signups"
      :value="metrics?.total_signups || 0"
      :loading="loading"
      icon="👥"
      color="blue"
    />

    <!-- Onboarding Completed -->
    <MetricCard
      title="Onboarding Completed"
      :value="metrics?.onboarding_completed || 0"
      :loading="loading"
      icon="✓"
      color="green"
      :subtitle="`${metrics?.onboarding_completion_rate || 0}% completion rate`"
    />

    <!-- Activated Users -->
    <MetricCard
      title="Activated Users"
      :value="metrics?.activated_users || 0"
      :loading="loading"
      icon="⚡"
      color="purple"
      :subtitle="`${metrics?.activation_rate || 0}% activation rate`"
    />

    <!-- DAU -->
    <MetricCard
      title="Daily Active Users"
      :value="metrics?.dau || 0"
      :loading="loading"
      icon="📊"
      color="indigo"
      subtitle="Last 24 hours"
    />

    <!-- WAU -->
    <MetricCard
      title="Weekly Active Users"
      :value="metrics?.wau || 0"
      :loading="loading"
      icon="📈"
      color="cyan"
      subtitle="Last 7 days"
    />

    <!-- MAU -->
    <MetricCard
      title="Monthly Active Users"
      :value="metrics?.mau || 0"
      :loading="loading"
      icon="📉"
      color="teal"
      :subtitle="`${metrics?.stickiness_ratio || 0}% stickiness (DAU/MAU)`"
    />
  </div>
</template>

<script setup lang="ts">
import { toRef } from 'vue'
import MetricCard from './MetricCard.vue'
import { useAdminMetrics, type TimeRange } from '@/composables/useAdminMetrics'

interface Props {
  timeRange: TimeRange
  loading?: boolean
}

const props = defineProps<Props>()

const { overviewMetrics: metrics } = useAdminMetrics(toRef(props, 'timeRange'))
</script>
