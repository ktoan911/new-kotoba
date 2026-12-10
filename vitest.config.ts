import { fileURLToPath } from 'node:url'
import { configDefaults, defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  resolve: {
    // vite-plugin-pwa is not loaded in tests; its virtual module resolves to a no-op stub.
    alias: { 'virtual:pwa-register': fileURLToPath(new URL('src/test/pwa-register-stub.ts', import.meta.url)) },
  },
  test: {
    environment: 'jsdom',
    setupFiles: ['src/test/setup.ts'],
    // e2e/*.spec.ts and perf/*.spec.ts are Playwright tests (bin/e2e).
    exclude: [...configDefaults.exclude, 'e2e/**', 'perf/**'],
  },
})
