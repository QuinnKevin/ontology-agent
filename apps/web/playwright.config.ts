import { defineConfig } from '@playwright/test';

const API = 'http://127.0.0.1:3001';
const WEB = 'http://127.0.0.1:5173';

const e2eEnv = {
  DATABASE_PATH: 'data/e2e.sqlite',
  BETTER_AUTH_SECRET: 'e2e-secret-0123456789abcdef0123456789abcdef',
  BETTER_AUTH_URL: API,
  BETTER_AUTH_TRUSTED_ORIGINS: WEB,
};

export default defineConfig({
  testDir: './tests',
  timeout: 30_000,
  fullyParallel: false,
  workers: 1,
  reporter: 'list',
  use: { baseURL: WEB, headless: true, channel: 'chrome', trace: 'retain-on-failure' },
  webServer: [
    {
      command: 'pnpm --dir ../server seed:dev && pnpm --dir ../server start',
      url: API + '/health',
      reuseExistingServer: false,
      timeout: 120_000,
      env: e2eEnv,
    },
    {
      command: 'pnpm dev',
      url: WEB,
      reuseExistingServer: false,
      timeout: 60_000,
    },
  ],
});
