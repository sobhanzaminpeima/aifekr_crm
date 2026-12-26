// Gives an invented reseller with a contract, a brand, businesses, sales and messages, so that
// /partner can be tried. Runs after db:seed, once. Never for production.
import { existsSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { Client } from 'pg';
import { hashToken, newToken } from '@/lib/accounts/token';
import { closeDatabase, openPartnerDatabase, type PartnerScope } from '@/lib/db';
import { parseEnv } from '@/lib/env';
import { reportPayment } from '@/lib/resellers/account';
import { saveBrand } from '@/lib/resellers/brand';
import { startTalk } from '@/lib/resellers/messages';
import {
  createClient,
  readClient,
  saveStaff,
  sellCredits,
  sellPlan,
  startClientTrial,
} from '@/lib/resellers/sales';
import { partnerProofOf } from '@/lib/resellers/roles';

const NAME = 'فناوران آفتاب';
/** Signs in with this number. The code is in the terminal. */
const BOSS = { name: 'بهار امینی', phone: '+989121234560' };
const PEOPLE = [
  { name: 'سینا فلاح', phone: '09121234561', role: 'sales' },
  { name: 'لاله نوری', phone: '09121234562', role: 'finance' },
] as const;
const CLIENTS = [
  { name: 'گل‌فروشی یاس', owner: 'مهسا یزدانی', phone: '09121234571', buy: 'plan' },
  { name: 'قهوه‌ی نیمروز', owner: 'کیان مرادی', phone: '09121234572', buy: 'plan' },
  { name: 'آموزشگاه پویش', owner: 'ترانه صالحی', phone: '09121234573', buy: 'trial' },
  { name: 'لوازم خانگی مهر', owner: 'فرهاد کریمی', phone: '09121234574', buy: 'nothing' },
] as const;
const TABLES = ['Reseller', 'ResellerMember', 'ResellerTerms', 'PartnerSession'];

/** The contract and one session, written as the owner of the tables. null: they are there already. */
async function begin(client: Client): Promise<{ userId: string; hash: string } | null> {
  await client.query('begin');
  for (const name of TABLES)
    await client.query(`alter table "${name}" no force row level security`);
  const { rowCount } = await client.query('select from "Reseller" where name = $1', [NAME]);
  let made = null;
  if (!rowCount) {
    const user = await client.query(
      `insert into "User" (name, phone) values ($1, $2)
       on conflict (phone) do update set name = excluded.name returning id::text`,
      [BOSS.name, BOSS.phone],
    );
    const userId = user.rows[0].id as string;
    const reseller = await client.query(
      `insert into "Reseller" (name, region, status, "contactName", "contactPhone")
       values ($1, 'iran', 'active', $2, $3) returning id::text`,
      [NAME, BOSS.name, BOSS.phone],
    );
    const id = reseller.rows[0].id as string;
    const member = await client.query(
      `insert into "ResellerMember" ("resellerId", "userId", role, name)
       values ($1, $2, 'owner', $3) returning id::text`,
      [id, userId, BOSS.name],
    );
    await client.query(
      `insert into "ResellerTerms" ("resellerId", percent, "maxPercent", "lowPercent", steps,
         "minBusinesses", "minFrom", "creditLimit", currency, "dueDays", "blockDays", "graceDays",
         "trialDays", "agreedAt", "agreedById")
       values ($1, 30, 40, 20, '[{"from":15,"percent":35},{"from":40,"percent":40}]', 5,
         now() + interval '90 days', 500000000, 'IRR', 10, 10, 30, 14, now(), $2)`,
      [id, userId],
    );
    const hash = hashToken(newToken());
    await client.query(
      `with s as (insert into "Session" ("userId", "expiresAt")
         values ($1, now() + interval '5 minutes') returning id)
       insert into "PartnerSession" ("memberId", "sessionId", "tokenHash", "expiresAt")
       select $2, id, $3, now() + interval '5 minutes' from s`,
      [userId, member.rows[0].id, hash],
    );
    made = { userId, hash };
  }
  for (const name of TABLES) await client.query(`alter table "${name}" force row level security`);
  await client.query('commit');
  return made;
}

async function main() {
  if (existsSync('.env')) process.loadEnvFile('.env');
  const env = parseEnv(process.env);
  const address = env.CRM_PARTNER_DATABASE_URL;
  if (!address || !process.env.CRM_DATABASE_OWNER_URL)
    throw new Error('CRM_PARTNER_DATABASE_URL and CRM_DATABASE_OWNER_URL are needed.');
  for (const one of [address, process.env.CRM_DATABASE_OWNER_URL])
    if (!['127.0.0.1', 'localhost', '[::1]'].includes(new URL(one).hostname))
      throw new Error('The seed is only for a database on this computer.');
  const client = new Client({ connectionString: process.env.CRM_DATABASE_OWNER_URL });
  await client.connect();
  const db = openPartnerDatabase(address);
  try {
    const me = await begin(client);
    if (!me) {
      console.log('The reseller is there already. Nothing was changed.');
      return;
    }
    const work = async <T>(fn: (s: PartnerScope) => Promise<T>) => db.withPartner(me.hash, fn);
    const proof = partnerProofOf({ userId: me.userId, provedNow: true });
    await work((s) =>
      saveBrand(s, {
        name: NAME,
        colour: '#0f6b5c',
        senderLine: '',
        supportPhone: '02188001122',
        supportEmail: '',
        chatLine: '',
        careOff: [],
      }),
    );
    for (const { name, phone, role } of PEOPLE)
      await work((s) => saveStaff(s, { memberId: null, name, phone, role, active: true }, proof));
    const ids: string[] = [];
    for (const { name, owner, phone, buy } of CLIENTS) {
      const id = randomUUID();
      ids.push(id);
      const input = { id, name, owner, phone, industry: 'shop', branch: 'شعبه‌ی مرکزی' };
      await work((s) => createClient(s, input));
      const list = (await work((s) => readClient(s, id)))!.list;
      const offer = list.offers.find(({ period }) => period === 'month');
      const ends = { businessId: id, key: randomUUID() };
      if (offer && buy === 'plan') {
        await work((s) => sellPlan(s, { ...ends, priceId: offer.id }));
        const item = list.items[0];
        if (item && ids.length === 1)
          await work((s) => sellCredits(s, { ...ends, key: randomUUID(), itemId: item.id }));
      }
      if (offer && buy === 'trial') await work((s) => startClientTrial(s, id, offer.planId));
    }
    await work((s) => reportPayment(s, { amount: 50_000_000n, reference: '7712345' }));
    const talk = (businessId: string | null, subject: string, text: string) =>
      work((s) => startTalk(s, { id: randomUUID(), businessId, subject, text, file: null }));
    await talk(
      ids[0]!,
      'خوش آمدید',
      'برای شروع، فهرست محصول‌ها را وارد کنید. اگر کمک خواستید همین‌جا بنویسید.',
    );
    await talk(null, 'شماره‌ی حساب', 'لطفا شماره‌ی حساب برای واریز ماه بعد را بفرستید.');
    console.log(`The reseller is ready. Its owner signs in with ${BOSS.phone}.`);
  } finally {
    await db.close();
    await client.end();
  }
}

main()
  .catch((error: unknown) => {
    console.error(`db:seed:partner failed. ${error instanceof Error ? error.message : 'Unknown.'}`);
    process.exitCode = 1;
  })
  .finally(closeDatabase);
