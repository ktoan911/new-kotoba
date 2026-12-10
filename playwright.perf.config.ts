import { defineConfig, devices } from '@playwright/test'

const PORT = 4174

/**
 * Performance checks against the built app (`dist`), kept out of CI because wall-clock timings on shared
 * runners are noisy. Run: `bin/e2e --config playwright.perf.config.ts` (README, "Đo hiệu năng").
 */
export default defineConfig({
  testDir: 'perf',
  workers: 1,
  retries: 0,
  timeout: 300_000,
  reporter: 'list',
  use: { baseURL: `http://localhost:${PORT}` },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: {
    command: `npx vite preview --port ${PORT} --strictPort`,
    port: PORT,
    reuseExistingServer: false,
  },
})
