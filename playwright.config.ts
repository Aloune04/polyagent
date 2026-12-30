import path from 'node:path';
import { defineConfig, devices } from '@playwright/test';

// The e2e run uses its own ports and workspace folder so it never touches a running `pnpm dev`.
const SERVER_PORT = 4100;
const CLIENT_PORT = 5174;
/** Fake GitHub API started by the settings test. */
const GITHUB_PORT = 4180;
/** E2E_COMPILE=1: the page built once and served by the server, as `pnpm demarrer` does. */
const COMPILED = Boolean(process.env.E2E_COMPILE);
const PAGE_PORT = COMPILED ? SERVER_PORT : CLIENT_PORT;
/** `chrome`: the Google Chrome of the machine (GitHub's runner has one), instead of Playwright's Chromium. */
const CHANNEL = process.env.PLAYWRIGHT_CHANNEL || undefined;

export default defineConfig({
  testDir: 'e2e',
  timeout: 60_000,
  expect: { timeout: 15_000 },
  // All tests share one server and its terminals, so run them one at a time.
  workers: 1,
  fullyParallel: false,
  // On GitHub, a report and the traces of failed tests are kept for download.
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    // The interface follows the browser's language until one is chosen (ADR-0084).
    locale: 'fr-FR',
    baseURL: `http://127.0.0.1:${PAGE_PORT}`,
    trace: process.env.CI ? 'retain-on-failure' : 'off',
  },
  projects: [
    {
      name: 'desktop',
      use: {
        ...devices['Desktop Chrome'],
        channel: CHANNEL,
        viewport: { width: 1440, height: 900 },
      },
    },
    {
      name: 'mobile',
      use: { ...devices['Pixel 7'], channel: CHANNEL },
      testMatch: /(terminals|bloc-de-discours)\.spec/,
    },
  ],
  webServer: {
    command: COMPILED
      ? 'pnpm --filter @multi-ide/client exec vite build && pnpm --filter @multi-ide/server start'
      : 'pnpm dev',
    url: `http://127.0.0.1:${PAGE_PORT}/api/health`,
    reuseExistingServer: false,
    // On GitHub, the server's output shows in the log when it does not start.
    stdout: process.env.CI ? 'pipe' : 'ignore',
    timeout: 180_000,
    env: {
      PORT: String(SERVER_PORT),
      // Open to the network as `pnpm demarrer --reseau` (e2e/phone.spec.ts): the tests still
      // reach it on 127.0.0.1, as the PC.
      HOST: '0.0.0.0',
      SERVER_PORT: String(SERVER_PORT),
      CLIENT_PORT: String(CLIENT_PORT),
      CLIENT_HOST: '127.0.0.1',
      // The tests never write to the keychain of the PC they run on (ADR-0055).
      POLYAGENT_TROUSSEAU: 'non',
      ...(COMPILED ? { MULTI_IDE_CLIENT_DIR: path.resolve('packages/client/dist') } : {}),
      // Demo project, settings and other projects of the e2e run, apart from the real ones.
      // The demo project opens at start, as the tests expect, not the welcome screen (ADR-0060).
      POLYAGENT_ACCUEIL: 'non',
      MULTI_IDE_DATA: path.resolve('.workspaces/e2e'),
      MULTI_IDE_FOLDER: path.resolve('.workspaces/e2e-projets'),
      MULTI_IDE_GITHUB_API: `http://127.0.0.1:${GITHUB_PORT}`,
      // The same fake server answers for OpenLegi (e2e/settings.spec.ts).
      MULTI_IDE_OPENLEGI_URL: `http://127.0.0.1:${GITHUB_PORT}`,
      FAKE_AGENT_PAUSE_MS: '400',
      FAKE_AGENT_FIX_DELAY_MS: '60000',
      // Errors reach the agent before its fallback fix, even after a slow build, but late enough to see the failure.
      FEEDBACK_DELAY_MS: '6000',
      LIVE_FIRST_PORT: '5500',
    },
  },
});
