import { defineConfig } from 'vitest/config';

// Pure-logic tests only (no DOM): i18n parity, status colour map, client URL building.
export default defineConfig({
  test: { environment: 'node', include: ['src/**/*.test.ts'] },
});
