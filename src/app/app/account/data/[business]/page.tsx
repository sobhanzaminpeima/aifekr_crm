import { notFound } from 'next/navigation';
import { z } from 'zod';
import { ButtonLink } from '@/components/ui/button';
import { DateText } from '@/components/ui/values';
import { databaseNow, withTenant } from '@/lib/db';
import { isForPilot } from '@/lib/developer';
import { getT } from '@/lib/i18n/server';
import { EXPORT_TOPIC } from '@/lib/pilot/archive';
import { ownsClosed } from '@/lib/pilot/closed';
import { ActButton } from '../../parts/act-button';
import { Head } from '../../parts/head';
import { provePage, self, zoneOf } from '../../work';
import { askClosedExport } from './actions';

/** A suspended business is shut, but its owner can still take the data along. */
export default async function ClosedData({ params }: { params: Promise<{ business: string }> }) {
  const businessId = z.uuid().safeParse((await params).business).data;
  if (!isForPilot() || !businessId) notFound();
  const person = await self();
  const found = await withTenant(
    { businessId, actor: { type: 'user', id: person.userId } },
    async (s) => {
      const business = await ownsClosed(s);
      if (!business) return null;
      const now = await databaseNow(s.tx);
      return {
        name: business.name,
        isAsked:
          (await s.tx.outboxEvent.count({
            where: { topic: EXPORT_TOPIC, status: { in: ['pending', 'processing'] } },
          })) > 0,
        files: await s.tx.businessCopy.findMany({
          where: { kind: 'export', removedAt: null, expiresAt: { gt: now } },
          orderBy: { createdAt: 'desc' },
          take: 10,
          select: { id: true, createdAt: true },
        }),
      };
    },
  );
  if (!found) notFound();
  const t = await getT();
  const page = `/app/account/data/${businessId}`;
  return (
    <div className="grid max-w-prose gap-6">
      <Head
        t={t}
        title={t('billing.data.title', { name: found.name })}
        text={t('billing.data.text')}
      />
      {found.isAsked && <p role="status">{t('billing.data.asked')}</p>}
      {person.provedNow ? (
        <div>
          <ActButton
            variant="primary"
            action={askClosedExport.bind(null, businessId)}
            label={t('billing.data.ask')}
          />
        </div>
      ) : (
        <div className="grid justify-items-start gap-3">
          <p>{t('billing.data.prove')}</p>
          <ButtonLink href={provePage(page)} variant="primary">
            {t('billing.data.proveNow')}
          </ButtonLink>
        </div>
      )}
      {found.files.length === 0 ? (
        <p className="text-secondary">{t('billing.data.none')}</p>
      ) : (
        <ul className="divide-y divide-border border-y border-border">
          {found.files.map(({ id, createdAt }) => (
            <li key={id} className="flex flex-wrap items-center justify-between gap-3 py-3">
              <DateText value={createdAt} zone={zoneOf(t.locale)} t={t} withTime />
              {person.provedNow && (
                <a
                  href={`${page}/file?id=${id}`}
                  className="inline-flex min-h-control items-center font-medium text-accent underline underline-offset-4"
                >
                  {t('billing.data.get')}
                </a>
              )}
            </li>
          ))}
        </ul>
      )}
      <p className="text-sm text-secondary">{t('billing.data.stay')}</p>
    </div>
  );
}
