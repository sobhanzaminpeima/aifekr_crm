import { AskFirst } from '@/app/app/account/parts/ask-first';
import { ButtonLink } from '@/components/ui/button';
import { Section } from '@/components/ui/card';
import { supportContact } from '@/lib/announcements/contact';
import { placeOfBusiness } from '@/lib/billing/rules';
import { getT } from '@/lib/i18n/server';
import { readMoves } from '@/lib/resellers/provider';
import { dayIn, formatDay } from '@/lib/time';
import { Blocked } from '../blocked';
import { look } from '../work';
import { decide, leave } from './actions';
import { ProviderContact } from './contact';
import { MESSAGES } from './work';

export default async function ProviderPage() {
  const { why, found } = await look(async (s) => ({
    business: s.businessId,
    ...(await readMoves(s)),
    contact: await supportContact(s),
    place: await placeOfBusiness(s),
  }));
  if (why) return <Blocked why={why} />;
  const t = await getT();
  const { business, provider, waiting, past, contact, place } = found;
  const day = (at: Date) => formatDay(dayIn(at, place.zone), t.locale, undefined, place.calendar);
  const us = t('provider.us');
  const reach = provider ?? {
    supportPhone: contact.phone,
    supportEmail: contact.email,
    chatLine: null,
  };
  return (
    <div className="grid max-w-prose gap-10">
      <header className="grid gap-3">
        <h1 className="text-xl">{t('provider.title')}</h1>
        <p>{provider ? t('provider.by', { name: provider.name }) : t('provider.direct')}</p>
      </header>
      {waiting && (
        <Section title={t('provider.move.title')}>
          <p>
            {waiting.toId
              ? t('provider.move.to', { name: waiting.to ?? '' })
              : t('provider.move.toUs')}
          </p>
          <p>{t('provider.move.keeps')}</p>
          <p className="text-sm text-secondary wrap-anywhere">
            {t('provider.move.reason', { reason: waiting.reason })}
          </p>
          <p className="text-sm text-secondary">
            {t('provider.move.until', { day: day(waiting.expiresAt) })}
          </p>
          <div className="flex flex-wrap gap-3">
            <AskFirst
              variant="primary"
              label={t('provider.move.yes')}
              title={t('provider.move.yesTitle')}
              text={t('provider.move.keeps')}
              done={t('provider.move.yesDone')}
              action={decide.bind(null, business, waiting.id, true)}
            />
            <AskFirst
              variant="secondary"
              label={t('provider.move.no')}
              title={t('provider.move.noTitle')}
              text={t('provider.move.noText')}
              done={t('provider.move.noDone')}
              action={decide.bind(null, business, waiting.id, false)}
            />
          </div>
        </Section>
      )}
      {provider?.canLeave && (
        <Section title={t('provider.leave.title')} text={t('provider.leave.text')}>
          <div>
            <AskFirst
              variant="primary"
              label={t('provider.leave.do')}
              title={t('provider.leave.ask')}
              text={t('provider.move.keeps')}
              done={t('provider.leave.done')}
              action={leave.bind(null, business)}
            />
          </div>
        </Section>
      )}
      <Section title={t('provider.contact')}>
        <ProviderContact t={t} provider={reach} />
        <div>
          <ButtonLink href={`${MESSAGES}/new`}>{t('provider.write')}</ButtonLink>
        </div>
      </Section>
      {past.length > 0 && (
        <Section title={t('provider.past')}>
          <ul className="divide-y divide-border border-y border-border text-sm">
            {past.map((row) => (
              <li key={row.id} className="flex flex-wrap justify-between gap-3 py-2">
                <span className="wrap-anywhere">
                  {t('provider.pastLine', { from: row.from ?? us, to: row.to ?? us })}
                </span>
                <span className="text-secondary">{day(row.decidedAt ?? row.createdAt)}</span>
              </li>
            ))}
          </ul>
        </Section>
      )}
    </div>
  );
}
