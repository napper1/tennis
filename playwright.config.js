import { defineConfig, devices } from '@playwright/test';

// Installed Chrome by default; PW_CHANNEL= (empty) uses Playwright's bundled Chromium.
const channel = process.env.PW_CHANNEL ?? 'chrome';

// Landscape phone with touch.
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
    // Set PW_SOFTWARE_GL=1 on machines without a usable GPU.
    launchOptions: { args: process.env.PW_SOFTWARE_GL ? ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] : [] },
  },
  projects: [{ name: 'mobile-chromium', use: { browserName: 'chromium', channel: channel || undefined } }],
  webServer: {
    command: 'npx vite --port 5199 --strictPort --bypass-lock',
    url: 'http://localhost:5199',
    reuseExistingServer: true,
    timeout: 30_000,
  },
});
