import { defineConfig } from 'vitest/config';

// Tests run far from the warehouses, so code that leans on the machine's time zone fails.
process.env.TZ = 'Asia/Tokyo';

// DB integration tests against a real Postgres. Run from backend/ via `pnpm test:db`.
export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    globals: true,
    root: './',
    include: ['src/db/test/**/*.spec.ts'],
    globalSetup: ['src/db/test/global-setup.ts'],
    // All specs share one throwaway database, so files must not run concurrently.
    fileParallelism: false,
  },
});
