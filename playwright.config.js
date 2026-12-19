import { defineConfig, devices } from '@playwright/test';

// Landscape phone with touch. Software GL keeps WebGL available in headless runs.
export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 60_000,
  fullyParallel: false,
  workers: 1,
  reporter: 'list',
  use: {
    baseURL: 'http://localhost:5199',
    ...devices['Pixel 7 landscape'],
    viewport: { width: 844, height: 390 },
    launchOptions: { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] },
  },
  projects: [{ name: 'mobile-chromium', use: { browserName: 'chromium', channel: process.env.PW_CHANNEL ?? 'chrome' } }],
  webServer: {
    command: 'npx vite --port 5199 --strictPort',
    url: 'http://localhost:5199',
    reuseExistingServer: true,
    timeout: 30_000,
  },
});
