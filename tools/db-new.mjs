// Writes a new migration from the changes in prisma/schema.prisma. Does not apply it.
// Usage: npm run db:new -- add_contacts
// Unlike `prisma migrate dev` it works without a terminal and never offers to erase the database.
import { spawnSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const name = process.argv[2] ?? '';
if (!/^[a-z][a-z0-9_]*$/.test(name)) {
  console.error('Give a name in small letters: npm run db:new -- add_contacts');
  process.exit(1);
}

const from = ['--from-migrations', 'prisma/migrations', '--to-schema', 'prisma/schema.prisma'];
const args = ['node_modules/prisma/build/index.js', 'migrate', 'diff', ...from, '--script'];
const diff = spawnSync(process.execPath, args, { encoding: 'utf8' });
if (diff.status !== 0) {
  console.error(diff.stderr);
  process.exit(1);
}

const time = new Date().toISOString().replace(/\D/g, '').slice(0, 14);
const folder = join('prisma', 'migrations', `${time}_${name}`);
mkdirSync(folder, { recursive: true });
writeFileSync(join(folder, 'migration.sql'), diff.stdout);
console.log(`${folder}: add grants, row-level security and a test fixture for each new table.`);
