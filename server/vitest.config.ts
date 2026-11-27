import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
    globalSetup: ['tests/helpers/global-setup.ts'],
    setupFiles: ['tests/helpers/setup.ts'],
    testTimeout: 30_000,
    hookTimeout: 120_000,
    // One shared in-memory MongoDB; each file gets its own database, so files are isolated.
    pool: 'forks',
    env: {
      NODE_ENV: 'test',
      JWT_ACCESS_SECRET: 'test-access-secret-test-access-secret-0001',
      JWT_REFRESH_SECRET: 'test-refresh-secret-test-refresh-secret-002',
      CLIENT_URL: 'http://localhost:5173',
      MATCH_EXPIRY_HOURS: '72',
      MATCH_COOLDOWN_DAYS: '30',
      MATCH_MIN_SCORE: '45',
    },
  },
});
