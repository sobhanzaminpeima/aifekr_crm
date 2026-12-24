import { escapeIdentifier, type Client } from 'pg';
import { attempt, setTenant } from './database';
import {
  EXTRA_POLICIES,
  FIXTURES,
  ONLY_FOR_PERSON,
  ONLY_WITHOUT_BUSINESS,
  OTHER_INDEXES,
  SUPPORT,
  SUPPORT_POLICY,
  WITHOUT_BUSINESS_ID,
  type Fixture,
} from './isolation-registry';

export type TenantTable = { name: string; column: string };

const OUR_SCHEMAS = `n.nspname not in ('pg_catalog', 'information_schema') and n.nspname !~ '^pg_'`;
const tenantCondition = (column: string) =>
  `(${/^[a-z]+$/.test(column) ? column : `"${column}"`} = ` +
  `(NULLIF(current_setting('app.tenant_id'::text, true), ''::text))::uuid)`;

/** Every table of the catalog that belongs to a business. */
export async function tenantTables(client: Client): Promise<TenantTable[]> {
  const { rows } = await client.query<{ name: string; has: boolean }>(`
    select c.relname as name, exists (
      select from pg_attribute a
      where a.attrelid = c.oid and a.attname = 'businessId' and not a.attisdropped) as has
    from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where c.relkind in ('r', 'p') and ${OUR_SCHEMAS} order by 1`);
  return rows.flatMap(({ name, has }) => {
    const column = has ? 'businessId' : WITHOUT_BUSINESS_ID[name]?.tenantColumn;
    return column ? [{ name, column }] : [];
  });
}

/** Reads the catalog and returns one line for each weakness. An empty list is good. */
export async function catalogProblems(client: Client): Promise<string[]> {
  const problems: string[] = [];
  const tenants = await tenantTables(client);

  const relations = await client.query(`
    select c.oid, n.nspname as schema, c.relname as name, c.relkind as kind,
           c.relrowsecurity as enabled, c.relforcerowsecurity as forced
    from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where c.relkind in ('r', 'p', 'v', 'm', 'f') and ${OUR_SCHEMAS} order by 2, 3`);
  for (const { oid, schema, name, kind, enabled, forced } of relations.rows) {
    // A view can show rows with the rights of its owner.
    if (!['r', 'p'].includes(kind)) problems.push(`${name}: views need a rule in this test first`);
    if (schema !== 'public') problems.push(`${schema}.${name}: is not in the schema public`);
    const tenant = tenants.find((table) => table.name === name);
    if (!tenant) {
      if (!WITHOUT_BUSINESS_ID[name]) {
        problems.push(`${name}: has no businessId and is not on the list`);
      }
      for (const { tables, policy, condition } of [ONLY_WITHOUT_BUSINESS, ONLY_FOR_PERSON]) {
        if (!tables.includes(name)) continue;
        if (!enabled) problems.push(`${name}: row-level security is off`);
        if (!forced) problems.push(`${name}: row-level security is not forced`);
        problems.push(...(await policyProblems(client, oid, name, policy, condition)));
      }
      continue;
    }
    if (!enabled) problems.push(`${name}: row-level security is off`);
    if (!forced) problems.push(`${name}: row-level security is not forced`);
    if (!FIXTURES[name]) problems.push(`${name}: has no fixture`);

    const column = await client.query(
      `select attnotnull as required, format_type(atttypid, null) as type
       from pg_attribute where attrelid = $1 and attname = $2`,
      [oid, tenant.column],
    );
    if (!column.rows[0].required) problems.push(`${name}: ${tenant.column} may be null`);
    if (column.rows[0].type !== 'uuid') problems.push(`${name}: ${tenant.column} is not a uuid`);

    problems.push(
      ...(await policyProblems(
        client,
        oid,
        name,
        'tenant_isolation',
        tenantCondition(tenant.column),
      )),
    );
    problems.push(...(await indexProblems(client, oid, tenant)));
    if (!SUPPORT[name]) problems.push(`${name}: say in SUPPORT whether support may see it`);
  }

  // A foreign key between two tenant tables must contain businessId on both sides, in one place.
  const keys = await client.query(`
    select k.conname as name, k.conrelid::regclass::text as child
    from pg_constraint k
    join pg_attribute c on c.attrelid = k.conrelid and c.attname = 'businessId'
    join pg_attribute p on p.attrelid = k.confrelid and p.attname = 'businessId'
    where k.contype = 'f' and not exists (
      select from unnest(k.conkey, k.confkey) as pair(child, parent)
      where pair.child = c.attnum and pair.parent = p.attnum)`);
  for (const { name, child } of keys.rows) {
    problems.push(`${child.replaceAll('"', '')}: foreign key ${name} does not contain businessId`);
  }
  return problems;
}

/** The table has the policy `standard` with exactly this condition, and besides only listed ones. */
async function policyProblems(
  client: Client,
  oid: number,
  name: string,
  standard: string,
  expected: string,
) {
  const { rows } = await client.query(
    `select polname as policy, polpermissive as permissive, polroles = '{0}' as everyone,
            array_to_string(array(select r::regrole::text from unnest(polroles) r), ',') as role,
            case polcmd when '*' then 'ALL' when 'r' then 'SELECT' else polcmd::text end as command,
            pg_get_expr(polqual, polrelid) as using,
            pg_get_expr(polwithcheck, polrelid) as check
     from pg_policy where polrelid = $1 order by 1`,
    [oid],
  );
  const problems: string[] = [];
  const isGood = (row: (typeof rows)[number]) =>
    row.permissive &&
    row.everyone &&
    row.command === 'ALL' &&
    row.using === expected &&
    row.check === expected;
  const main = rows.find((row) => row.policy === standard);
  if (!main) problems.push(`${name}: has no policy ${standard}`);
  else if (!isGood(main)) problems.push(`${name}: policy ${standard} is not the standard one`);

  for (const row of rows) {
    if (row === main) continue;
    const listed = EXTRA_POLICIES.some(
      (extra) =>
        extra.table === name &&
        extra.policy === row.policy &&
        extra.role === row.role &&
        row.permissive &&
        row.check === null &&
        extra.command === row.command &&
        extra.using === row.using,
    );
    const isSupport =
      SUPPORT[name] === 'open' &&
      Object.entries(SUPPORT_POLICY).every(([key, value]) => row[key] === value);
    if (!listed && !isSupport) problems.push(`${name}: policy ${row.policy} is not on the list`);
  }
  // Without the restrictive policy, a right of crm_platform would open every business.
  if (SUPPORT[name] === 'open' && !rows.some((row) => row.policy === SUPPORT_POLICY.policy)) {
    problems.push(`${name}: is open for support, but has no line allow_support()`);
  }
  return problems;
}

async function indexProblems(client: Client, oid: number, { name, column }: TenantTable) {
  const { rows } = await client.query(
    `select i.indexrelid::regclass::text as index, i.indisprimary as primary, a.attname as first
     from pg_index i
     left join pg_attribute a on a.attrelid = i.indrelid and a.attnum = i.indkey[0]
     where i.indrelid = $1`,
    [oid],
  );
  const problems: string[] = [];
  if (!rows.some((row) => row.first === column)) {
    problems.push(`${name}: no index starts with ${column}`);
  }
  for (const row of rows) {
    const index = row.index.replaceAll('"', '');
    if (row.first !== column && !row.primary && !OTHER_INDEXES.includes(index)) {
      problems.push(`${name}: index ${index} does not start with ${column}`);
    }
  }
  return problems;
}

const REFUSED = '42501'; // insufficient_privilege: a missing grant or a broken policy

/**
 * Tries to cross from business A to B in one table, with the role of `client`, and returns one line
 * for each attempt that worked. Needs saved rows of A and B and an open transaction.
 */
export async function crossingProblems(
  client: Client,
  table: TenantTable,
  a: { businessId: string; userId: string },
  b: { businessId: string; userId: string },
  fixture: Fixture | undefined = FIXTURES[table.name],
): Promise<string[]> {
  if (!fixture) return [`${table.name}: has no fixture`];
  const problems: string[] = [];
  const name = escapeIdentifier(table.name);
  const column = escapeIdentifier(table.column);

  /** Good: refused, or no row was touched. */
  const mustFail = async (what: string, sql: string, values: string[] = []) => {
    const result = await attempt(client, sql, values);
    const good = 'code' in result ? result.code === REFUSED : result.rows === 0;
    if (!good) problems.push(`${table.name}: ${what} (${JSON.stringify(result)})`);
  };
  /** Good: refused. A fixture that fails for another reason proves nothing. */
  const mustRefuseInsert = async (what: string, owner: typeof b) => {
    await client.query('savepoint fixture');
    const code = await fixture(client, owner.businessId, owner.userId).then(
      () => 'saved',
      (error: { code?: string }) => error.code,
    );
    await client.query('rollback to savepoint fixture');
    if (code !== REFUSED) problems.push(`${table.name}: ${what} (${code})`);
  };

  await setTenant(client, '');
  await mustFail('SELECT without a context', `select from ${name}`);
  await mustFail('UPDATE without a context', `update ${name} set ${column} = ${column}`);
  await mustFail('DELETE without a context', `delete from ${name}`);
  await mustRefuseInsert('INSERT without a context', b);

  await setTenant(client, a.businessId);
  const own = await attempt(client, `select from ${name} where ${column} = $1`, [a.businessId]);
  // Without this the checks below could pass because nothing is visible at all.
  if (!('rows' in own) || own.rows === 0) problems.push(`${table.name}: A cannot read its own row`);

  const other = `where ${column} = $1`;
  await mustFail('A reads B', `select from ${name} ${other}`, [b.businessId]);
  await mustFail('A sees others', `select from ${name} where ${column} <> $1`, [a.businessId]);
  await mustFail('A changes B', `update ${name} set ${column} = ${column} ${other}`, [
    b.businessId,
  ]);
  await mustFail('A deletes B', `delete from ${name} ${other}`, [b.businessId]);
  await mustFail('A moves a row to B', `update ${name} set ${column} = $1`, [b.businessId]);
  await mustRefuseInsert('A inserts for B', b);
  return problems;
}
