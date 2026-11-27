import { defineConfig } from '@playwright/test';

// The end to end tests of the Mac app. They start Electron on the build in `dist/symple/browser`,
// so `npm run e2e:mac` builds the app first, and no dev server is started.
// Each test starts its own copy of the Mac app with a data folder of the tests. One worker runs
// them in turn, because the copies would fight over the keyboard focus of the Mac.
// The tests never reach Firebase. `e2e/electron/mac-app.ts` says how.
export default defineConfig({
  testDir: './e2e/electron',
  testMatch: '**/*.spec.ts',
  fullyParallel: false,
  workers: 1,
  forbidOnly: !!process.env['CI'],
  retries: process.env['CI'] ? 1 : 0,
  reporter: 'list',
});
