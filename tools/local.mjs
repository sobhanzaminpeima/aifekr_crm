// Runs the production build on a developer's computer: node tools/local.mjs <file> [arguments]
// Production refuses the example master key of .env.example. This file is the one exception, so a
// server must never use it: there run `node tools/next.mjs start` and `node dist/worker.js`.
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

process.env.CRM_ALLOW_EXAMPLE_KEY = 'yes';
process.env.NODE_ENV = 'production';
const [file] = process.argv.splice(2, 1);
await import(pathToFileURL(resolve(file)).href);
