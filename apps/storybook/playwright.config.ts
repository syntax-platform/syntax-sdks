import { defineConfig } from '@playwright/test'

const baseURL = 'http://127.0.0.1:6007'
export default defineConfig({
  testDir: './tests',
  use: { baseURL, channel: 'chromium' },
  webServer: {
    command: 'vite preview --outDir storybook-static --host 127.0.0.1 --port 6007 --strictPort',
    url: baseURL,
  },
})
