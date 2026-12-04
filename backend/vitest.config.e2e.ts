import { defineConfig } from 'vitest/config';

// Tests run far from the warehouses, so code that leans on the machine's time zone fails.
process.env.TZ = 'Asia/Tokyo';

// E2E specs run the real Nest app against the throwaway pacer_test database.
export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    globals: true,
    root: './',
    include: ['**/*.e2e-spec.ts'],
    globalSetup: ['src/db/test/global-setup.ts'],
    // Points DATABASE_URL at pacer_test before AppModule is imported, and empties the cache between tests.
    setupFiles: ['test/support/use-test-database.ts', 'test/support/clear-cache.ts'],
    // All specs share one database, so files must not run concurrently.
    fileParallelism: false,
  },
});
