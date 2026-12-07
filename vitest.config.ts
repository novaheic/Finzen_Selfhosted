import { defineConfig } from 'vitest/config'
import vue from '@vitejs/plugin-vue'
import { resolve } from 'path'

export default defineConfig({
  plugins: [vue()],
  test: {
    // Use jsdom for DOM testing (needed for Vue components)
    environment: 'jsdom',

    // Global test setup file (we'll create this next)
    setupFiles: ['./tests/setup.ts'],

    // Enable globals (describe, it, expect, etc.) without imports
    globals: true,

    // Coverage configuration
    coverage: {
      provider: 'v8',
      reporter: ['text', 'json', 'html'],
      exclude: [
        'node_modules/',
        'tests/',
        '*.config.*',
        'dist/',
        '.vite/',
        'src/types/',
      ],
      // Aim for these thresholds (start low, increase over time)
      thresholds: {
        lines: 10,
        functions: 10,
        branches: 10,
        statements: 10,
      },
    },

    // Timeout for tests (increase if needed)
    testTimeout: 10000,

    // Watch mode configuration
    watch: false, // Set to true if you want watch mode by default

    // Include/exclude patterns
    include: ['tests/**/*.{test,spec}.{js,mjs,cjs,ts,mts,cts,jsx,tsx}'],
    exclude: ['node_modules', 'dist', '.idea', '.git', '.cache'],
  },

  resolve: {
    alias: {
      '@': resolve(__dirname, 'src'),
    },
  },

  define: {
    // Ensure Vue dev tools work in tests
    __VUE_PROD_DEVTOOLS__: false,
  },
})
