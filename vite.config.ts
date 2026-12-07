import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import { resolve } from 'path'

// https://vitejs.dev/config/
export default defineConfig(({ mode }) => {
  return {
    plugins: [vue()],
    resolve: {
      alias: {
        '@': resolve(__dirname, 'src'),
      },
    },
    define: {
      // Enable Vue devtools in development
      __VUE_PROD_DEVTOOLS__: process.env.NODE_ENV !== 'production',
    },
    build: {
      target: 'esnext',
      // Only generate source maps in development for security
      // In production, source maps expose your entire source code to anyone
      // In development, they're useful for debugging
      sourcemap: mode === 'development',
      // Inline small assets (e.g., small SVGs and onboarding icons) to reduce duplicate fetches
      // Set to 6KB to inline all onboarding icons (largest is ~6KB)
      assetsInlineLimit: 6144,
      // Optimize chunk splitting for better caching
      rollupOptions: {
        output: {
          // Add content-hash to static asset filenames for long-term caching
          assetFileNames: 'assets/[name]-[hash][extname]',
          manualChunks: {
            'vendor-vue': ['vue', 'vue-router', 'pinia'],
            'vendor-supabase': ['@supabase/supabase-js'],
            'vendor-utils': ['date-fns', '@vueuse/core', 'zod'],
          },
        },
      },
    },
    server: {
      port: 3000,
      host: true, // Allow external connections
    },
    preview: {
      port: 3000,
    },
  }
})
 
