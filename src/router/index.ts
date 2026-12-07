import { createRouter, createWebHistory } from 'vue-router'
import { useAuthStore } from '@/stores/auth'
import { sanitizeRedirect } from '@/utils/navigation'
import { supabaseRequest } from '@/supabase/request'
// Import views (to be created)
// import Dashboard from '@/views/Dashboard.vue'
// import Budget from '@/views/Budget.vue'
// import Transactions from '@/views/Transactions.vue'
// import Statistics from '@/views/Statistics.vue'
// import Settings from '@/views/Settings.vue'
// import Login from '@/views/auth/Login.vue'
// import Register from '@/views/auth/Register.vue'

// Helper function to handle dynamic imports with retry logic
// This helps recover from intermittent "Failed to fetch dynamically imported module" errors
const lazyLoad = (importFn: () => Promise<any>, retries = 3, delay = 100): Promise<any> => {
  return importFn().catch((error) => {
    if (retries > 0 && error.message?.includes('Failed to fetch dynamically imported module')) {
      console.warn(`[Router] Module load failed, retrying... (${retries} attempts left)`)
      return new Promise((resolve) => {
        setTimeout(() => {
          resolve(lazyLoad(importFn, retries - 1, delay * 2))
        }, delay)
      })
    }
    console.error('[Router] Failed to load module after retries:', error)
    throw error
  })
}

const router = createRouter({
  history: createWebHistory(import.meta.env.BASE_URL),
  routes: [
    {
      path: '/',
      name: 'dashboard',
      component: () => lazyLoad(() => import('@/views/Dashboard.vue')),
      meta: { requiresAuth: true }
    },
    {
      path: '/auth/reset',
      name: 'password-reset',
      component: () => lazyLoad(() => import('@/views/auth/PasswordReset.vue')),
      meta: { requiresAuth: false }
    },
    {
      path: '/budget',
      name: 'budget',
      component: () => lazyLoad(() => import('@/views/Budget.vue')),
      meta: { requiresAuth: true }
    },
    {
      path: '/transactions',
      name: 'transactions',
      component: () => lazyLoad(() => import('@/views/Transactions.vue')),
      meta: { requiresAuth: true }
    },
    {
      path: '/transactions/account/:accountId',
      name: 'transactions-account',
      component: () => lazyLoad(() => import('@/views/Transactions.vue')),
      meta: { requiresAuth: true }
    },
    {
      path: '/statistics',
      name: 'statistics',
      component: () => lazyLoad(() => import('@/views/Statistics.vue')),
      meta: { requiresAuth: true }
    },
    {
      path: '/settings',
      name: 'settings',
      component: () => lazyLoad(() => import('@/views/Settings.vue')),
      meta: { requiresAuth: true }
    },
    {
      path: '/admin',
      name: 'admin',
      component: () => lazyLoad(() => import('@/views/Admin.vue')),
      meta: { requiresAuth: true, requiresAdmin: true }
    },
    {
      path: '/login',
      name: 'login',
      component: () => lazyLoad(() => import('@/views/auth/Login.vue')),
      meta: { requiresAuth: false }
    },
    {
      path: '/register',
      name: 'register',
      component: () => lazyLoad(() => import('@/views/auth/Register.vue')),
      meta: { requiresAuth: false }
    },
    {
      path: '/privacy',
      name: 'privacy',
      component: () => lazyLoad(() => import('@/views/Privacy.vue')),
      meta: { requiresAuth: false }
    },
    {
      path: '/terms',
      name: 'terms',
      component: () => lazyLoad(() => import('@/views/Terms.vue')),
      meta: { requiresAuth: false }
    },
    {
      path: '/mobile-transaction',
      name: 'mobile-transaction',
      component: () => lazyLoad(() => import('@/views/MobileTransaction.vue')),
      meta: { requiresAuth: true, layout: 'mobile' }
    },
    {
      path: '/demo',
      name: 'demo',
      component: () => lazyLoad(() => import('@/views/DemoRedirect.vue')),
      meta: { requiresAuth: false }
    },
    // Catch all 404s
    {
      path: '/:pathMatch(.*)*',
      name: 'not-found',
      component: () => lazyLoad(() => import('@/views/NotFound.vue'))
    }
  ]
})

// Navigation guard for authentication
router.beforeEach(async (to, from, next) => {
  // Detect expired OTP/magic link errors and redirect to login with a friendly message
  if (/error_code=otp_expired/.test(to.hash)) {
    return next({ name: 'login', query: { message: 'This link has expired. Please sign up or log in again.', messageType: 'error' } })
  }

  // Ensure auth store has resolved current user
  const auth = useAuthStore()
  await auth.waitForAuth()

  const isAuthed = !!auth.user

  // Check if password reset is required
  if (isAuthed && auth.passwordResetRequired) {
    // User must complete password reset before accessing any other page
    if (to.path !== '/auth/reset') {
      return next('/auth/reset')
    }
  }

  // If password reset is NOT required but user is on reset page, redirect to dashboard
  // This handles the case where user completed reset in another tab
  // BUT: Don't redirect if this is a fresh recovery session (has type=recovery in hash)
  if (isAuthed && !auth.passwordResetRequired && to.path === '/auth/reset') {
    const isRecoverySession = to.hash.includes('type=recovery')
    if (!isRecoverySession) {
      return next('/')
    }
  }

  if (to.meta.requiresAuth && !isAuthed) {
    // Always navigate to login with redirect param, preserving any existing query params
    return next({ name: 'login', query: { ...to.query, redirect: to.fullPath } })
  }

  // Check if route requires admin access
  if (to.meta.requiresAdmin && isAuthed) {
    try {
      const result = await supabaseRequest<{ role?: string }>(
        client => client.from('users').select('role').eq('id', auth.user?.id).single(),
        { context: 'router.checkAdmin', retries: 1, returnResponse: true }
      )
      const userRole = result?.data?.role
      if (userRole !== 'admin') {
        // User is not an admin, redirect to dashboard
        return next('/')
      }
    } catch (err) {
      console.warn('[Router] Failed to check admin role:', err)
      return next('/')
    }
  }

  if (!to.meta.requiresAuth && isAuthed && (to.name === 'login' || to.name === 'register')) {
    // Only redirect away from login/register if password reset is NOT required
    if (!auth.passwordResetRequired) {
      const rawRedirect = (to.query && (to.query as any).redirect) ? String((to.query as any).redirect) : null
      const intended = sanitizeRedirect(rawRedirect)
      const redirect = intended || ((from && from.name && from.name !== 'login') ? from.fullPath : '/')
      return next(redirect)
    }
  }

  next()
})

// Handle navigation errors (e.g., failed module loads)
router.onError((error) => {
  console.error('[Router] Navigation error:', error)
  // If it's a module loading error, try to reload the page after a short delay
  if (error.message?.includes('Failed to fetch dynamically imported module')) {
    console.warn('[Router] Module load error detected, page may need a refresh')
    // Don't auto-reload, but log the error for debugging
    // The retry logic in lazyLoad should handle most cases
  }
})

export default router 
