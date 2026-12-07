import { supabase } from './client'
import { supabaseEvents } from './events'
import type { AuthError, PostgrestError } from '@supabase/supabase-js'
import * as Sentry from '@sentry/vue'

type SupabaseResponse<T> = PromiseLike<{
  data: T | null
  error: PostgrestError | AuthError | null
  status?: number
  statusText?: string
}>

export interface SupabaseRequestOptions {
  context?: string
  retries?: number
  retryDelayMs?: number
  suppressAuthHandling?: boolean
  returnResponse?: boolean
  timeoutMs?: number // Request timeout in ms (default: 30000)
}

// Type for full Supabase response
export type SupabaseFullResponse<T> = {
  data: T | null
  error: PostgrestError | AuthError | null
  status?: number
  statusText?: string
  count?: number | null // For queries with count option
}

const RETRYABLE_STATUS = new Set([408, 425, 429, 500, 502, 503, 504])

const delay = (ms: number) => new Promise(resolve => setTimeout(resolve, ms))

const DEFAULT_TIMEOUT_MS = 30000 // 30 seconds

class TimeoutError extends Error {
  constructor(ms: number) {
    super(`Request timeout after ${ms}ms`)
    this.name = 'TimeoutError'
  }
}

const withTimeout = <T>(promise: PromiseLike<T>, ms: number): Promise<T> => {
  return Promise.race([
    promise,
    new Promise<never>((_, reject) =>
      setTimeout(() => reject(new TimeoutError(ms)), ms)
    )
  ]) as Promise<T>
}

const AUTH_ERROR_CODES = new Set(['pgrst301', 'pgrst302', 'invalid-jwt'])

const isAuthError = (error: any) => {
  const status = Number(error?.status)
  const code = String(error?.code || '').toLowerCase()
  const message = String(error?.message || '').toLowerCase()
  if (status === 401) return true
  if (status === 400 && (message.includes('invalid login') || message.includes('invalid credentials'))) return true
  if (AUTH_ERROR_CODES.has(code)) return true
  if (message.includes('jwt') && (message.includes('expired') || message.includes('invalid'))) return true
  if (message.includes('session') && message.includes('expired')) return true
  return false
}

const isSessionMissingError = (error: any) => {
  const message = String(error?.message || '').toLowerCase()
  const name = String(error?.name || '').toLowerCase()
  return name.includes('authsessionmissingerror') || message.includes('auth session missing')
}

const isRetryable = (error: any) => {
  if (error instanceof TimeoutError) return true
  const status = Number(error?.status)
  if (RETRYABLE_STATUS.has(status)) return true
  const code = String(error?.code || '').toLowerCase()
  if (code === 'etimedout' || code === 'econnreset') return true
  const message = String(error?.message || '').toLowerCase()
  return message.includes('failed to fetch') || message.includes('network') || message.includes('timeout')
}

const wrapError = (context: string, error: any) => {
  if (error instanceof Error) {
    error.message = `[Supabase] ${context}: ${error.message}`
    return error
  }
  const err = new Error(`[Supabase] ${context}: ${String(error)}`)
  return Object.assign(err, error ?? {})
}

const handleAuthFailure = (error: any, context: string) => {
  // Emit event for auth store to handle (prevents circular dependency)
  supabaseEvents.emit('auth-error', { error, context })
}

/**
 * Centralized Supabase request helper with logging, retry and auth handling.
 * Pass a callback that executes the desired Supabase operation.
 */

// Overload 1: When returnResponse is true, return full response
export async function supabaseRequest<T>(
  operation: (client: typeof supabase) => SupabaseResponse<T>,
  options: SupabaseRequestOptions & { returnResponse: true }
): Promise<SupabaseFullResponse<T>>

// Overload 2: When returnResponse is false/undefined, return just data
export async function supabaseRequest<T>(
  operation: (client: typeof supabase) => SupabaseResponse<T>,
  options?: SupabaseRequestOptions
): Promise<T | null>

// Implementation signature (handles both overloads)
export async function supabaseRequest<T>(
  operation: (client: typeof supabase) => SupabaseResponse<T>,
  options: SupabaseRequestOptions = {}
): Promise<T | null | SupabaseFullResponse<T>> {
  const {
    context = 'request',
    retries = 0,
    retryDelayMs = 200,
    suppressAuthHandling = false,
    returnResponse = false,
    timeoutMs = DEFAULT_TIMEOUT_MS
  } = options

  let lastError: any = null

  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      // Add breadcrumb for API call
      Sentry.addBreadcrumb({
        category: 'supabase',
        message: `API call: ${context}`,
        level: 'info',
        data: {
          attempt: attempt + 1,
          maxRetries: retries,
        },
      })

      const result = await withTimeout(operation(supabase), timeoutMs)
      const { data, error, status } = result || {}

      if (error) {
        // Don't log "Auth session missing" errors - these are expected during logout
        const isSessionMissing = isSessionMissingError(error)

        if (isAuthError(error) && !suppressAuthHandling && !isSessionMissing) {
          handleAuthFailure(error, context)
        }

        if (isRetryable(error) && attempt < retries) {
          console.warn(`[Supabase] ${context} attempt ${attempt + 1} failed (status ${status ?? 'n/a'}), retrying...`)
          await delay(retryDelayMs * (attempt + 1))
          continue
        }

        // Only log errors that aren't session missing (which is normal during logout)
        // Also don't log auth errors when suppressAuthHandling is true (expected errors like wrong password)
        if (!isSessionMissing && !(suppressAuthHandling && isAuthError(error))) {
          console.error(`[Supabase] ${context} failed`, error)
          
          // Add error breadcrumb for Sentry
          Sentry.addBreadcrumb({
            category: 'supabase.error',
            message: `API error: ${context}`,
            level: 'error',
            data: {
              status,
              code: error?.code,
              message: error?.message,
            },
          })
        }

        // When returnResponse is true, return the error without wrapping (preserve original message)
        if (returnResponse) {
          return { data: null, error, status } as SupabaseFullResponse<T>
        }
        throw wrapError(context, error)
      }

      // Type-safe return based on returnResponse flag
      // TypeScript knows the exact type via function overloads
      if (returnResponse) {
        return result as SupabaseFullResponse<T>
      }
      return data as T
    } catch (err: any) {
      lastError = err

      // Don't log "Auth session missing" errors - these are expected during logout
      const isSessionMissing = isSessionMissingError(err)

      if (isAuthError(err) && !suppressAuthHandling && !isSessionMissing) {
        handleAuthFailure(err, context)
      }

      if (isRetryable(err) && attempt < retries) {
        console.warn(`[Supabase] ${context} attempt ${attempt + 1} threw, retrying...`, err)
        await delay(retryDelayMs * (attempt + 1))
        continue
      }

      // Only log errors that aren't session missing (which is normal during logout)
      // Also don't log auth errors when suppressAuthHandling is true (expected errors like wrong password)
      if (!isSessionMissing && !(suppressAuthHandling && isAuthError(err))) {
        console.error(`[Supabase] ${context} failed`, err)

        // Capture timeout errors to Sentry for visibility into network issues
        if (err instanceof TimeoutError) {
          Sentry.captureException(err, {
            level: 'warning',
            tags: { context, type: 'timeout' },
            extra: { timeoutMs, attempt: attempt + 1, maxRetries: retries }
          })
        }

        // Emit network error event for UI toast (timeout or network failure)
        const isNetworkError = err instanceof TimeoutError || isRetryable(err)
        if (isNetworkError) {
          supabaseEvents.emit('network-error', {
            error: err,
            context,
            isTimeout: err instanceof TimeoutError
          })
        }

        // Add error breadcrumb for Sentry
        Sentry.addBreadcrumb({
          category: 'supabase.error',
          message: `API error: ${context}`,
          level: 'error',
          data: {
            message: err?.message,
            name: err?.name,
          },
        })
      }

      // When returnResponse is true, return the error without wrapping (preserve original message)
      if (returnResponse) {
        return { data: null, error: err } as SupabaseFullResponse<T>
      }
      throw wrapError(context, err)
    }
  }

  // Only log if not suppressing auth handling or if it's not an auth error
  if (!(suppressAuthHandling && isAuthError(lastError))) {
    console.error(`[Supabase] ${context} failed`, lastError)
  }

  // When returnResponse is true, return the error without wrapping (preserve original message)
  if (returnResponse) {
    return { data: null, error: lastError } as SupabaseFullResponse<T>
  }
  throw wrapError(context, lastError)
}
