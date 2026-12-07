import { createApp } from 'vue'
import { createPinia } from 'pinia'
import App from './App.vue'
import router from './router'
import './assets/main.css'
import { initSentry, captureException } from './utils/sentry'
import { initConfirmDialog } from './composables/useConfirm'

const app = createApp(App)

app.use(createPinia())
app.use(router)

// Initialize Sentry AFTER router is set up (needed for routing instrumentation)
initSentry(app, router)

// Global error handler for unhandled errors
app.config.errorHandler = (err, instance, info) => {
  console.error('Global error:', err, info)
  // Send to Sentry with Vue component context
  if (err instanceof Error) {
    captureException(err, {
      vue: {
        componentName: instance?.$options?.name || instance?.$options?.__name || 'Unknown',
        propsData: instance?.$props,
        info,
      },
    })
  } else {
    captureException(new Error(String(err)), {
      vue: {
        componentName: instance?.$options?.name || instance?.$options?.__name || 'Unknown',
        propsData: instance?.$props,
        info,
      },
    })
  }
}

app.mount('#app')

// Initialize global confirm dialog AFTER app is mounted
initConfirmDialog()

// Import restore utilities for balance recovery
// - window.restoreAccountBalances(userId) - restore single user
// - window.restoreAllUsersBalances() - restore all users (admin)
import './utils/restoreAccountBalances'
import './utils/restoreAllUsersBalances' 