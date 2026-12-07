import { defineStore } from 'pinia'

export const useLoadingStore = defineStore('loading', {
  state: () => ({
    totalSteps: 100,
    rawProgress: 0,
    isInitialLoading: false,
    hasCompletedInitial: false,
    label: '',
    isProgressStuck: false
  }),
  getters: {
    progress(state) {
      if (state.hasCompletedInitial) {
        return 100
      }
      if (state.isInitialLoading) {
        return Math.max(0, Math.min(100, Math.round(state.rawProgress * 10) / 10))
      }
      return 0
    }
  },
  actions: {
    beginInitial(totalSteps: number, label: string) {
      this.totalSteps = totalSteps
      this.rawProgress = 0
      this.isInitialLoading = true
      this.hasCompletedInitial = false
      this.label = label
      this.isProgressStuck = false
    },
    setProgress(progress: number) {
      this.rawProgress = Math.max(0, Math.min(100, progress))
    },
    setProgressStuck(stuck: boolean) {
      this.isProgressStuck = stuck
    },
    finishInitial() {
      this.isInitialLoading = false
      this.hasCompletedInitial = true
      this.rawProgress = 100
      this.isProgressStuck = false
    },
    resetInitial() {
      this.totalSteps = 100
      this.rawProgress = 0
      this.isInitialLoading = false
      this.hasCompletedInitial = false
      this.label = ''
      this.isProgressStuck = false
    },

    /**
     * Reset all state (called on logout)
     */
    $reset() {
      this.resetInitial()
    }
  }
})


