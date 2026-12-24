'use server';

import type { ReactNode } from 'react';
import { z } from 'zod';
import { change } from '@/app/admin/run';
import { Badge } from '@/components/ui/badge';
import type { FormResult } from '@/components/ui/form';
import { Ltr, NumberText } from '@/components/ui/values';
import { readForm } from '@/lib/http/read-form';
import { getT } from '@/lib/i18n/server';
import { formatPhone, parsePhone } from '@/lib/phone';
import { findAccount, setAccount, type AccountPage } from '@/lib/platform/business/accounts';
import { PROBLEMS } from '../businesses/parts/problems';
import { Facts, HistoryList, When } from '../businesses/parts/shared';

const HERE = '/admin/accounts';
const text = z.string().max(1000);

export type Found = { card: ReactNode; phone: string; isOpen: boolean; canChange: boolean };

const phoneForm = z.strictObject({ phone: text });
export async function lookUp(data: FormData): Promise<FormResult & { found?: Found }> {
  const { phone } = readForm(phoneForm, data);
  let account: AccountPage | undefined;
  const answer = await change(
    HERE,
    async (scope) => {
      account = await findAccount(scope, phone);
    },
    PROBLEMS,
  );
  if (!account) return answer;
  const t = await getT();
  const { userId, name, status, createdAt, lastSeenAt, businesses, owns, canChange } = account;
  const read = parsePhone(phone);
  const card = (
    <div className="grid gap-6">
      <div className="flex flex-wrap items-center gap-3">
        <h2 className="min-w-0 text-lg wrap-anywhere">
          {name ?? t('platformBusiness.one.noName')}
        </h2>
        <Badge tone={status === 'active' ? 'success' : 'danger'}>
          {t(
            status === 'active'
              ? 'platformBusiness.accounts.isOpen'
              : 'platformBusiness.accounts.isClosed',
          )}
        </Badge>
      </div>
      <Facts
        rows={[
          [
            t('platformBusiness.accounts.phone'),
            <Ltr key="p">{read.ok ? formatPhone(read.e164, t.locale) : ''}</Ltr>,
          ],
          [t('platformBusiness.one.id'), <Ltr key="i">{userId}</Ltr>],
          [t('platformBusiness.one.created'), <When key="c" at={createdAt} t={t} day />],
          [
            t('platformBusiness.list.seen'),
            lastSeenAt ? <When key="s" at={lastSeenAt} t={t} /> : t('platformBusiness.never'),
          ],
          [
            t('platformBusiness.accounts.businesses'),
            <NumberText key="b" value={businesses} t={t} />,
          ],
          [t('platformBusiness.accounts.owns'), <NumberText key="o" value={owns} t={t} />],
        ]}
      />
      <section className="grid gap-3">
        <h3 className="text-md font-medium">{t('platformBusiness.did.title')}</h3>
        <HistoryList lines={account.history} t={t} />
      </section>
    </div>
  );
  return { found: { card, phone, isOpen: status === 'active', canChange } };
}

const statusForm = z.strictObject({ reason: text });
export async function setStatus(
  phone: string,
  isOpen: boolean,
  data: FormData,
): Promise<FormResult> {
  const { reason } = readForm(statusForm, data);
  return change(
    HERE,
    (scope, proof) =>
      setAccount(scope, { phone: String(phone), isOpen: isOpen === true, reason }, proof),
    PROBLEMS,
  );
}
