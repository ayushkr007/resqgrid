import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['test/**/*.test.ts'],
    env: {
      NODE_ENV: 'test',
      JWT_SECRET: 'test-secret-only-for-vitest-0123456789abcdef',
      DATABASE_URL: ':memory:',
      DEMO_MODE: 'true',
      LOG_LEVEL: 'silent',
    },
  },
});
