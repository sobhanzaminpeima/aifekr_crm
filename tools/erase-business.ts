// Deletes everything of one business for good, after an owner has asked for it, 30 days have passed
// and our people have agreed. It works as the owner of the tables, which no server of the application
// knows. The person who runs it reads the plan first:
//   npx tsx tools/erase-business.ts <id of the request>              shows what would be deleted
//   npx tsx tools/erase-business.ts <id of the request> --for-good   deletes it
// After a restore of the whole platform a request from before it also needs --asked-again: the owner may
// have taken it back since. True when the owner was asked, or when the business was already deleted.
// Only in a quiet hour: other businesses cannot write while it works.
import { existsSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import pg from 'pg';
import { privateStore, type Store } from '../src/lib/files/storage';

/** What stays: the proof that it was asked for and done. It holds ids, times and numbers. */
const STAYS = ['ErasureRequest'];
const quote = (name: string) => `"${name.replaceAll('"', '""')}"`;

type Plan = { businessId: string; counts: Record<string, number>; files: number };

/** All tables with the column businessId, those that point to others first. */
async function tablesInOrder(client: pg.Client): Promise<string[]> {
  const { rows } = await client.query<{ name: string }>(`
    select c.relname as name from pg_class c join pg_attribute a on a.attrelid = c.oid
    where c.relnamespace = 'public'::regnamespace and c.relkind = 'r'
      and a.attname = 'businessId' and not a.attisdropped order by 1`);
  const waiting = new Set(rows.map(({ name }) => name).filter((name) => !STAYS.includes(name)));
  const { rows: links } = await client.query<{ child: string; parent: string }>(`
    select distinct k.conrelid::regclass::text as child, k.confrelid::regclass::text as parent
    from pg_constraint k where k.contype = 'f' and k.connamespace = 'public'::regnamespace`);
  const plain = (name: string) => name.replaceAll('"', '');
  const order: string[] = [];
  while (waiting.size > 0) {
    const free = [...waiting].filter(
      (name) =>
        !links.some(
          ({ child, parent }) =>
            plain(parent) === name && plain(child) !== name && waiting.has(plain(child)),
        ),
    );
    if (free.length === 0) throw new Error(`These tables point to each other: ${[...waiting]}.`);
    for (const name of free) {
      waiting.delete(name);
      order.push(name);
    }
  }
  return order;
}

/** Without `forGood` it only counts. Everything in the database happens in one transaction, or nothing. */
export async function eraseBusiness(
  client: pg.Client,
  store: Pick<Store, 'list' | 'discard'>,
  requestId: string,
  forGood: boolean,
  askedAgain = false,
): Promise<Plan> {
  const order = await tablesInOrder(client);
  await client.query('begin');
  try {
    await client.query(`set local lock_timeout = '10s'`);
    // The rows of the request can only be read inside their business, so it is found by its id first.
    await client.query('alter table "ErasureRequest" no force row level security');
    const { rows } = await client.query(
      `select "businessId"::text, "status", "readyAt" <= clock_timestamp() as "isReady",
         coalesce("counts" ? 'restored', false) as "isFromBefore"
       from "ErasureRequest" where "id" = $1 for update`,
      [requestId],
    );
    await client.query('alter table "ErasureRequest" force row level security');
    const [request] = rows;
    if (!request) throw new Error('There is no such request.');
    if (request.status !== 'approved') throw new Error(`The request is ${request.status}.`);
    if (!request.isReady) throw new Error('The waiting time is not over.');
    if (request.isFromBefore && !askedAgain)
      throw new Error('This request is from before a restore. Ask the owner, then --asked-again.');
    const { businessId } = request as { businessId: string };
    await client.query(`select set_config('app.tenant_id', $1, true)`, [businessId]);

    const counts: Record<string, number> = {};
    for (const name of order) {
      const { rows: found } = await client.query(
        `select count(*)::int as count from ${quote(name)} where "businessId" = $1`,
        [businessId],
      );
      if (found[0].count > 0) counts[name] = found[0].count;
    }
    const files = await store.list(`${businessId}/`);
    const plan: Plan = { businessId, counts, files: files.length };
    if (!forGood) {
      await client.query('rollback');
      return plan;
    }

    // First the files: when one cannot be deleted, the rows are still there and it can run again.
    for (const key of files) await store.discard(key);
    if ((await store.list(`${businessId}/`)).length > 0) throw new Error('Files are left.');

    await client.query(
      `update "Session" set "currentBusinessId" = null where "currentBusinessId" = $1`,
      [businessId],
    );
    for (const name of order) {
      // Logs and ledgers refuse every deletion. This is the one place that may, for one business.
      await client.query(`alter table ${quote(name)} disable trigger user`);
      await client.query(`delete from ${quote(name)} where "businessId" = $1`, [businessId]);
      await client.query(`alter table ${quote(name)} enable trigger user`);
    }
    await client.query('alter table "Business" disable trigger user');
    const { rowCount } = await client.query('delete from "Business" where "id" = $1', [businessId]);
    await client.query('alter table "Business" enable trigger user');
    if (rowCount !== 1) throw new Error('The business itself was not deleted.');
    for (const name of order) {
      const { rowCount: left } = await client.query(
        `select 1 from ${quote(name)} where "businessId" = $1 limit 1`,
        [businessId],
      );
      if (left) throw new Error(`Rows are left in ${name}.`);
    }
    await client.query(
      `update "ErasureRequest" set "status" = 'done', "erasedAt" = clock_timestamp(), "counts" = $2
       where "id" = $1`,
      [requestId, JSON.stringify({ ...counts, files: files.length })],
    );
    await client.query('commit');
    return plan;
  } catch (error) {
    await client.query('rollback');
    throw error;
  }
}

async function main() {
  if (existsSync('.env')) process.loadEnvFile('.env');
  const [requestId, ...flags] = process.argv.slice(2);
  const connectionString = process.env.CRM_DATABASE_OWNER_URL;
  const isKnown = flags.every((flag) => ['--for-good', '--asked-again'].includes(flag));
  if (!requestId || !isKnown || !connectionString) {
    throw new Error('Usage: erase-business.ts <request id> [--for-good] [--asked-again]');
  }
  const client = new pg.Client({ connectionString });
  const store = privateStore();
  await client.connect();
  try {
    const [forGood, askedAgain] = [flags.includes('--for-good'), flags.includes('--asked-again')];
    const plan = await eraseBusiness(client, store, requestId, forGood, askedAgain);
    console.log(forGood ? 'Deleted for good:' : 'This would be deleted:', plan);
  } finally {
    store.close();
    await client.end();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : 'Unknown error.');
    process.exitCode = 1;
  });
}
