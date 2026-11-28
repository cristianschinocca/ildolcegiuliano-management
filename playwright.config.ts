import { defineConfig } from '@playwright/test'

export default defineConfig({
  testDir: './tests',
  testMatch: '**/*.browser.spec.ts',
  use: { baseURL: process.env.APP_ORIGIN ?? 'http://localhost:5173', trace: 'off', screenshot: 'off', video: 'off' },
})
