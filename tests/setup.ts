/**
 * Global test setup file
 * This runs before all tests to configure the testing environment
 */

import { vi } from 'vitest'
import { config } from '@vue/test-utils'
import { supabaseModule } from './utils/mockSupabaseClient'

// Wire up centralized Supabase mocks
vi.mock('@/supabase/client', () => supabaseModule)

vi.mock('@/supabase/request', () => {
  const supabaseRequest = vi.fn((operation: (client: any) => any) => {
    const result = operation(supabaseModule.supabase)
    return result instanceof Promise ? result : Promise.resolve(result)
  })
  return { supabaseRequest }
})

// Configure Vue Test Utils
config.global.stubs = {
  // Stub out router-link and other Vue Router components
  RouterLink: true,
  RouterView: true,
}

// Mock window.matchMedia (needed for some UI tests)
Object.defineProperty(window, 'matchMedia', {
  writable: true,
  value: vi.fn().mockImplementation((query) => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: vi.fn(),
    removeListener: vi.fn(),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    dispatchEvent: vi.fn(),
  })),
})

// Mock IndexedDB (for cache persistence tests)
const indexedDB = {
  open: vi.fn(() => ({
    onsuccess: null,
    onerror: null,
    result: {
      createObjectStore: vi.fn(),
      transaction: vi.fn(() => ({
        objectStore: vi.fn(() => ({
          get: vi.fn(() => ({ onsuccess: null, onerror: null })),
          put: vi.fn(() => ({ onsuccess: null, onerror: null })),
          delete: vi.fn(() => ({ onsuccess: null, onerror: null })),
        })),
      })),
    },
  })),
}

if (typeof window !== 'undefined') {
  ;(window as any).indexedDB = indexedDB
}
