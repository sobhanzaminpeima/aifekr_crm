import { defineConfig } from 'vitest/config';

const alias = { '@': `${import.meta.dirname}/src` };

export default defineConfig({
  test: {
    // Memory is short on the main development computer.
    maxWorkers: 1,
    projects: [
      {
        resolve: { alias },
        test: { name: 'unit', include: ['src/**/*.test.ts', 'tests/unit/**/*.test.{ts,tsx}'] },
      },
      {
        resolve: { alias },
        test: {
          name: 'integration',
          include: ['tests/integration/**/*.test.ts'],
          globalSetup: 'tests/support/prepare-database.ts',
          testTimeout: 20_000,
        },
      },
    ],
  },
});
