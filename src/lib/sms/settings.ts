import { z } from 'zod';
import { randomUUID } from 'node:crypto';
import { personSecrets } from '@/lib/crypto';
import { writePlatformAudit } from '@/lib/audit';
import { authorizePlatform } from '@/lib/platform/authorize';
import type { PlatformProof } from '@/lib/platform/proof';
import type { PlatformScope, Database } from '@/lib/db';
import { AppError } from '@/lib/errors';
import { toLatinDigits } from '@/lib/text/digits';
import { createSmsRouter, type SmsRoute, type Report } from './router';
import type { SmsSender } from '.';

const digits = z
  .string()
  .trim()
  .transform(toLatinDigits)
  .pipe(z.string().regex(/^(0|[1-9]\d{0,14})$/));
const small = digits.transform(Number).pipe(z.int().min(1).max(1000000));
const provider = z.enum(['smsir', 'onesms', 'kavenegar']);
const fields = z.strictObject({
  provider,
  line: z
    .string()
    .trim()
    .transform(toLatinDigits)
    .pipe(z.string().regex(/^\+?\d{3,20}$/)),
  template: z
    .string()
    .trim()
    .regex(/^[a-zA-Z0-9_-]{1,80}$/),
  priority: small,
  price: digits,
  credit: digits,
  limit: small,
  type: z.enum(['login', 'campaign', 'service']),
  mode: z.enum(['disabled', 'approved', 'outage']),
  key: z.union([z.literal(''), z.string().min(12).max(512)]),
  revision: z.union([z.literal(''), z.uuid()]),
});
export const providers = provider.options;
const stored = z.strictObject({
  provider,
  line: z.string(),
  template: z.string(),
  priority: z.int(),
  price: digits,
  credit: digits,
  limit: z.int(),
  type: z.enum(['login', 'campaign', 'service']),
  mode: z.enum(['disabled', 'approved', 'outage']),
  revision: z.uuid(),
  box: z.string().nullable(),
});
type Config = z.output<typeof stored>;
function visible({ box, ...other }: Config) {
  return { ...other, hasKey: !!box };
}
export async function readSms(s: PlatformScope) {
  await authorizePlatform(s, 'setting.view');
  const rows = await s.tx.platformSetting.findMany({ where: { name: { startsWith: 'sms.' } } });
  return rows.map((row) => visible(stored.parse(row.value)));
}
export async function configureSms(s: PlatformScope, input: unknown, proof?: PlatformProof) {
  const me = await authorizePlatform(s, 'setting.edit', proof);
  const parsed = fields.safeParse(input);
  if (!parsed.success) throw new AppError('sms.invalid');
  const { key, revision, ...data } = parsed.data;
  const name = 'sms.' + data.provider;
  await s.tx.$queryRaw`select name from "PlatformSetting" where name=${name} for update`;
  const old = await s.tx.platformSetting.findUnique({ where: { name } });
  const before = old ? stored.parse(old.value) : null;
  if ((before?.revision ?? '') !== revision) throw new AppError('sms.stale');
  const box = key
    ? await personSecrets().encrypt(s, { purpose: 'sms.provider', rowId: name }, key)
    : (before?.box ?? null);
  const value = { ...data, box, revision: randomUUID() };
  if (before)
    await s.tx.platformSetting.update({
      where: { name },
      data: { value, updatedById: me.staffId },
    });
  else if (
    !(
      await s.tx.platformSetting.createMany({
        data: [{ name, value, updatedById: me.staffId }],
        skipDuplicates: true,
      })
    ).count
  )
    throw new AppError('sms.stale');
  await writePlatformAudit(s, {
    action: 'setting.save',
    targetType: 'PlatformSetting',
    targetId: name,
    before: before ? visible(before) : undefined,
    after: visible(value),
  });
}
export function localSms(
  db: Pick<Database, 'withAccounts'>,
  local: SmsSender,
  report: (event: Report) => void,
): SmsSender {
  let cache: { key: string; sender: SmsSender } | undefined;
  return {
    async send(message) {
      const records = await db.withAccounts(
        ({ tx }) =>
          tx.$queryRaw<
            { value: unknown }[]
          >`select value from "PlatformSetting" where name like 'sms.%' order by name`,
      );
      const configs = records
        .map((row) => stored.parse(row.value))
        .filter((v) => v.type === 'login' && v.mode !== 'disabled');
      if (!configs.length) return local.send(message);
      const key = configs.map((v) => v.revision).join(',');
      if (cache?.key !== key) {
        const routes: SmsRoute[] = configs.map((v) => ({
          id: v.provider,
          line: v.line,
          template: v.template,
          types: [v.type],
          approved: true,
          priority: v.priority,
          price: BigInt(v.price),
          credit: BigInt(v.credit),
          limit: v.limit,
        }));
        const { sender } = createSmsRouter(
          routes,
          async (route, traffic) => {
            if (
              traffic.type !== 'login' ||
              configs.find((c) => c.provider === route.id)?.mode === 'outage'
            )
              return 'rejected';
            await local.send(traffic.message);
            return 'accepted';
          },
          async () => 'rejected',
          report,
        );
        cache = { key, sender };
      }
      return cache.sender.send(message);
    },
  };
}
