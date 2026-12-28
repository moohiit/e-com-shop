import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['backend/tests/**/*.test.js'],
    setupFiles: ['backend/tests/setup.js'],
    // The in-memory MongoDB downloads a mongod binary the first time it runs
    hookTimeout: 120_000,
    testTimeout: 30_000,
    environment: 'node',
    // One file at a time: each file gets its own in-memory database
    fileParallelism: false,
  },
});
