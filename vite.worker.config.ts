import { defineConfig } from 'vite';

/**
 * Builds the worker and the tools of an operator into dist/, as plain JavaScript. So a server needs
 * no development packages. Packages stay outside and come from node_modules.
 */
export default defineConfig({
  publicDir: false,
  resolve: { alias: { '@': `${import.meta.dirname}/src` } },
  build: {
    ssr: true,
    target: 'node24',
    rollupOptions: {
      input: {
        worker: 'src/worker/index.ts',
        copies: 'src/copies/index.ts',
        'worker-health': 'tools/worker-health.ts',
        'dead-events': 'tools/dead-events.ts',
        'rotate-master-key': 'tools/rotate-master-key.ts',
        'first-owner': 'tools/first-owner.ts',
      },
      // A built file is for production, also when the server forgets to say so.
      output: { banner: "process.env.NODE_ENV ??= 'production';" },
    },
  },
});
