import { defineConfig } from 'vitest/config';
export default defineConfig({
  resolve: { alias: { '@': import.meta.dirname + '/src' } },
  test: {
    include: ['tests/contacts-speed.ts'],
    globalSetup: 'tests/support/prepare-database.ts',
    maxWorkers: 1,
  },
});
