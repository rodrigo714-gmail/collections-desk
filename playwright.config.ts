import { defineConfig, devices } from '@playwright/test'

// E2E_BASE_URL points the same checks at the deployed site.
const deployed = process.env.E2E_BASE_URL

export default defineConfig({
  testDir: 'tests/e2e',
  fullyParallel: true,
  // A retry in CI is reported as flaky, not hidden, and leaves a trace to look at.
  retries: process.env.CI ? 1 : 0,
  use: { baseURL: deployed ?? 'http://localhost:4173/', trace: 'on-first-retry' },
  // `npm run e2e` uses only the first. `npm run e2e:all` and CI use all of them.
  projects: [
    { name: 'chromium' },
    { name: 'firefox', use: { browserName: 'firefox' } },
    { name: 'webkit', use: { browserName: 'webkit' } },
    { name: 'android', use: devices['Pixel 7'] },
    { name: 'iphone', use: devices['iPhone 14'] },
  ],
  webServer: deployed
    ? undefined
    : { command: 'npm run build && npm run preview -- --port 4173 --strictPort', url: 'http://localhost:4173/', reuseExistingServer: true },
})
