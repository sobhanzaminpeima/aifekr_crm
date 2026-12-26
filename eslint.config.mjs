import { defineConfig, globalIgnores } from 'eslint/config';
import nextVitals from 'eslint-config-next/core-web-vitals';
import nextTypescript from 'eslint-config-next/typescript';

// The driver, Prisma, and every file inside src/lib/db except its index.
const RAW_DATABASE = '^(@prisma/|pg$|pg-)|(^|/)db/.|(^|/)generated/';

const DATABASE_SYNTAX = [
  {
    selector: `:matches(ImportExpression, CallExpression[callee.name='require']) Literal[value=/${RAW_DATABASE.replaceAll('/', '\\/')}/]`,
    message: 'Use withTenant() of "@/lib/db".',
  },
  {
    selector:
      ':matches(Literal[value=/set_config|app\\.(tenant|user|staff)_id/i], TemplateElement[value.raw=/set_config|app\\.(tenant|user|staff)_id/i])',
    message: 'Only src/lib/db sets the database context.',
  },
];

// An amount of money never becomes a float, also not for a moment.
const MONEY_SYNTAX = [
  {
    selector:
      ":matches(CallExpression[callee.name='parseFloat'], CallExpression[callee.property.name=/^(parseFloat|toFixed)$/])",
    message: 'No floats. Amounts go through "@/lib/money".',
  },
  {
    selector:
      ":matches(CallExpression[callee.name=/^(Number|parseInt)$/], UnaryExpression[operator='+']) > MemberExpression[property.name='amount']",
    message: 'An amount stays a bigint. Use "@/lib/money".',
  },
];

// Texts for people live in src/messages.
const TEXT = 'Put the text in src/messages and use t().';
const READ_ATTRIBUTES =
  'aria-(label|description|roledescription|valuetext)|title|alt|placeholder|label|hint|text|description|caption|unit|error|confirmLabel';
const TEXT_SYNTAX = [
  // Persian letters anywhere, except in comments. Separators such as U+066C are not letters.
  {
    selector: `:matches(Literal[value=/[\\u0621-\\u064a\\u066e-\\u06d3]/], TemplateElement[value.raw=/[\\u0621-\\u064a\\u066e-\\u06d3]/])`,
    message: TEXT,
  },
  { selector: 'JSXText[value=/\\p{L}/u]', message: TEXT },
  // A text as the content, or in an attribute that people read or hear; also in a condition. The key
  // inside t('...') is not a direct child, so it is allowed.
  ...[
    ':matches(JSXElement, JSXFragment) > JSXExpressionContainer',
    `JSXAttribute[name.name=/^(${READ_ATTRIBUTES})$/]`,
    `JSXAttribute[name.name=/^(${READ_ATTRIBUTES})$/] > JSXExpressionContainer`,
  ].flatMap((place) =>
    ['', ' > ConditionalExpression', ' > LogicalExpression'].map((step) => ({
      selector: `${place}${step} > :matches(Literal[value=/\\p{L}/u], TemplateLiteral:has(> TemplateElement[value.raw=/\\p{L}/u]))`,
      message: TEXT,
    })),
  ),
];

export default defineConfig([
  ...nextVitals,
  ...nextTypescript,
  globalIgnores([
    '.next/**',
    '.next-preview/**',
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
    ignores: ['src/lib/db/**', 'tests/**', 'tools/**', 'ops/**', '*.config.*'],
    rules: {
      'no-restricted-imports': [
        'error',
        { patterns: [{ regex: RAW_DATABASE, message: 'Use withTenant() of "@/lib/db".' }] },
      ],
      'no-restricted-syntax': ['error', ...DATABASE_SYNTAX, ...MONEY_SYNTAX],
    },
  },
  {
    files: ['src/**/*.{ts,tsx}'],
    ignores: ['src/lib/db/**', 'src/messages/**', 'src/lib/text/normalize.ts', '**/*.test.*'],
    rules: {
      'no-restricted-syntax': ['error', ...DATABASE_SYNTAX, ...MONEY_SYNTAX, ...TEXT_SYNTAX],
    },
  },
]);
