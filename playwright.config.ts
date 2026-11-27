import { defineConfig, devices } from '@playwright/test';

/**
 * End-to-end tests run against a dedicated API (port 5050, NODE_ENV=test,
 * throwaway in-memory MongoDB, E2E_MODE helpers enabled) and a dedicated Vite
 * dev server (port 5183), so they never touch development data.
 */
const API = 'http://localhost:5050';
const WEB = 'http://localhost:5183';

export default defineConfig({
  testDir: './e2e',
  timeout: 60_000,
  expect: { timeout: 10_000 },
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : [['list']],
  use: { baseURL: WEB, trace: 'retain-on-failure', screenshot: 'only-on-failure' },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: [
    {
      command: 'npx tsx src/server.ts',
      cwd: './server',
      url: `${API}/api/health`,
      timeout: 180_000,
      reuseExistingServer: false,
      env: {
        NODE_ENV: 'test',
        E2E_MODE: 'true',
        PORT: '5050',
        CLIENT_URL: WEB,
        MONGODB_URI: '',
        LOG_LEVEL: 'warn',
        JWT_ACCESS_SECRET: 'e2e-access-secret-e2e-access-secret-000001',
        JWT_REFRESH_SECRET: 'e2e-refresh-secret-e2e-refresh-secret-0002',
        SMTP_HOST: '',
        COOKIE_SECURE: 'false',
        COOKIE_SAMESITE: 'lax',
        COOKIE_DOMAIN: '',
      },
    },
    {
      command: 'npx vite --port 5183',
      cwd: './client',
      url: WEB,
      timeout: 120_000,
      reuseExistingServer: false,
      env: { VITE_DEV_API_TARGET: API, VITE_API_URL: '' },
    },
  ],
});
