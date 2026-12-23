import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'

export default defineConfig({
  // Relative asset paths, so the build works at a domain root or under /collections-desk/.
  base: './',
  plugins: [react()],
  // vmThreads: on Windows, a terminal opened at i:\ instead of I:\ makes the default pool find no tests.
  test: { include: ['tests/unit/**/*.test.ts'], pool: 'vmThreads' },
})
