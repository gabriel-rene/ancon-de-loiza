import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 120_000,
  // Two at a time. The tests draw on a software GPU, so each one fills several CPU cores. With the default (half the
  // cores: 6 here) the first batch starved itself: 5 tests hit their time limits, and all 5 pass alone.
  workers: 2,
  use: {
    baseURL: 'http://localhost:4173/ancon-de-loiza/',
    viewport: { width: 1440, height: 900 },
    launchOptions: { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] },
  },
  webServer: { command: 'npm run build && npm run preview', port: 4173, reuseExistingServer: true, timeout: 180_000 },
});
