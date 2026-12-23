import { defineConfig } from '@playwright/test'

// E2E_BASE_URL points the same checks at the deployed site.
const deployed = process.env.E2E_BASE_URL

export default defineConfig({
  testDir: 'tests/e2e',
  fullyParallel: true,
  use: { baseURL: deployed ?? 'http://localhost:4173/' },
  webServer: deployed
    ? undefined
    : { command: 'npm run build && npm run preview -- --port 4173 --strictPort', url: 'http://localhost:4173/', reuseExistingServer: true },
})
