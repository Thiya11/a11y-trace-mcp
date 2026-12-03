import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['tests/**/*.test.ts'],
    // **/node_modules/** also skips the fixture apps' own dependencies under tests/fixtures/apps/.
    exclude: ['tests/**/*.e2e.test.ts', '**/node_modules/**'],
  },
});
