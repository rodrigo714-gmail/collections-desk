import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'

export default defineConfig({
  // Relative asset paths, so the build works at a domain root or under /collections-desk/.
  base: './',
  plugins: [react()],
  test: { include: ['tests/unit/**/*.test.ts'] },
})
