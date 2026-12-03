import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['tests/**/*.e2e.test.ts'],
    exclude: ['**/node_modules/**'],
    // Starts the fixture Angular and Vue apps (dev servers + production builds) for map_to_source.
    globalSetup: ['tests/setup/fixture-apps.ts'],
    testTimeout: 120_000,
    hookTimeout: 120_000,
  },
});
