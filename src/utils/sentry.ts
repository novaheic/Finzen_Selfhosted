import * as Sentry from '@sentry/vue'
import type { App } from 'vue'
import type { Router } from 'vue-router'

/**
 * Initialize Sentry for error tracking and performance monitoring
 */
export function initSentry(app: App, router: Router) {
  const dsn = import.meta.env.VITE_SENTRY_DSN
  const environment = import.meta.env.VITE_SENTRY_ENVIRONMENT || 'development'
  const tracesSampleRate = parseFloat(import.meta.env.VITE_SENTRY_TRACES_SAMPLE_RATE || '0.1')
  const errorsSampleRate = parseFloat(import.meta.env.VITE_SENTRY_ERRORS_SAMPLE_RATE || '1.0')

  // Only initialize if DSN is provided
  if (!dsn || dsn === 'your_sentry_dsn_here') {
    if (import.meta.env.DEV) {
      console.warn('[Sentry] DSN not provided or using placeholder, Sentry monitoring disabled')
    }
    return
  }

  Sentry.init({
    app,
    dsn,
    environment,
    integrations: [
      Sentry.browserTracingIntegration({
        router, // Pass router for automatic Vue Router instrumentation
      }),
    ],
    // Track performance for these operations
    tracePropagationTargets: [
      'localhost',
      /^https:\/\/.*\.supabase\.co/,
      /^https:\/\/.*\.ingest\.sentry\.io/,
    ],
    // Performance monitoring
    tracesSampleRate,
    // Error sampling
    sampleRate: errorsSampleRate,
    // Release tracking - use git commit hash if available, otherwise version
    release: import.meta.env.VITE_APP_VERSION || undefined,
    // Filter out expected/benign errors
    beforeSend(event, hint) {
      const error = hint.originalException || hint.syntheticException
      
      // Filter out "Auth session missing" errors (expected during logout)
      if (error && typeof error === 'object' && 'message' in error) {
        const errorMessage = String((error as { message?: unknown }).message || '').toLowerCase()
        const errorName = String((error as { name?: unknown }).name || '').toLowerCase()
        
        if (
          errorName.includes('authsessionmissingerror') ||
          errorMessage.includes('auth session missing')
        ) {
          return null // Don't send to Sentry
        }
        
        // Filter out invalid login credentials (user error, not app bug)
        if (
          errorMessage.includes('invalid login') ||
          errorMessage.includes('invalid credentials')
        ) {
          return null // Don't send to Sentry
        }

        // Filter out IndexedDB errors (non-critical, graceful degradation handles them)
        // The app works fine without IndexedDB - it just doesn't cache data
        if (
          errorMessage.includes('indexeddb') ||
          errorMessage.includes('internal error') && (
            errorMessage.includes('database') ||
            errorMessage.includes('idb') ||
            errorName.includes('indexeddb')
          ) ||
          errorName.includes('indexeddberror') ||
          errorMessage.includes('failed to open database')
        ) {
          // Still log to console for debugging, but don't spam Sentry
          console.info('[Sentry] Filtered IndexedDB error (non-critical, graceful degradation active):', errorMessage)
          return null
        }
      }
      
      return event
    },
    // Add breadcrumbs for better error context
    beforeBreadcrumb(breadcrumb) {
      // Filter out noisy breadcrumbs if needed
      // For now, we'll keep all breadcrumbs for maximum context
      return breadcrumb
    },
  })
}

/**
 * Set user context in Sentry
 */
export function setSentryUser(user: { id: string; email?: string } | null) {
  if (user) {
    Sentry.setUser({
      id: user.id,
      email: user.email,
    })
  } else {
    Sentry.setUser(null)
  }
}

/**
 * Capture a message to Sentry (for manual error reporting)
 */
export function captureMessage(message: string, level: Sentry.SeverityLevel = 'info') {
  Sentry.captureMessage(message, level)
}

/**
 * Capture an exception to Sentry
 */
export function captureException(error: Error, context?: Record<string, any>) {
  if (context) {
    Sentry.withScope((scope) => {
      Object.entries(context).forEach(([key, value]) => {
        scope.setContext(key, value)
      })
      Sentry.captureException(error)
    })
  } else {
    Sentry.captureException(error)
  }
}
