import { defineConfig, globalIgnores } from 'eslint/config';
import nextVitals from 'eslint-config-next/core-web-vitals';
import nextTypescript from 'eslint-config-next/typescript';

// The driver, Prisma, and every file inside src/lib/db except its index.
const RAW_DATABASE = '^(@prisma/|pg$|pg-)|(^|/)db/.|(^|/)generated/';

export default defineConfig([
  ...nextVitals,
  ...nextTypescript,
  globalIgnores([
    '.next/**',
    'dist/**',
    'coverage/**',
    'test-results/**',
    'playwright-report/**',
    'next-env.d.ts',
    'src/lib/db/generated/**',
  ]),
  {
    // src/lib/log hides personal data, console does not. Only the check before the log exists may
    // use it.
    files: ['src/**'],
    ignores: ['src/lib/env/startup.ts'],
    rules: { 'no-console': 'error' },
  },
  {
    // Business data is reached only through withTenant() of "@/lib/db".
    files: ['**/*.{ts,tsx,js,jsx,mjs,cjs,mts,cts}'],
    ignores: ['src/lib/db/**', 'tests/**', 'tools/**', '*.config.*'],
    rules: {
      'no-restricted-imports': [
        'error',
        { patterns: [{ regex: RAW_DATABASE, message: 'Use withTenant() of "@/lib/db".' }] },
      ],
      'no-restricted-syntax': [
        'error',
        {
          selector: `:matches(ImportExpression, CallExpression[callee.name='require']) Literal[value=/${RAW_DATABASE.replaceAll('/', '\\/')}/]`,
          message: 'Use withTenant() of "@/lib/db".',
        },
        {
          selector:
            ':matches(Literal[value=/set_config|app\\.(tenant|user)_id/i], TemplateElement[value.raw=/set_config|app\\.(tenant|user)_id/i])',
          message: 'Only src/lib/db sets the database context.',
        },
      ],
    },
  },
]);
