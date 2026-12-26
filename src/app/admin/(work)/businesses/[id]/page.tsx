import { read } from '@/app/admin/run';
import { BackLink } from '@/components/ui/back-link';
import { ButtonLink, TextLink } from '@/components/ui/button';
import { Section } from '@/components/ui/card';
import { Ltr, NumberText } from '@/components/ui/values';
import { isIndustry } from '@/lib/business/industries';
import { getT } from '@/lib/i18n/server';
import { formatPhone } from '@/lib/phone';
import { mayPlatform } from '@/lib/platform/actions';
import { readBusiness } from '@/lib/platform/business/look';
import { moveState } from '@/lib/platform/resellers';
import { requirePlatform } from '@/lib/platform/server';
import { one, type Query } from '../pages';
import { Facts, HistoryList, Missing, StatusBadge, When } from '../parts/shared';
import { FlagsPart, ModulesPart } from './flags-part';
import { MovePart } from './move-part';
import { NotesPart } from './notes-part';
import { LimitsPart, PlanPart } from './plan-part';
import { StatusPart } from './status-part';

type Props = { params: Promise<{ id: string }>; searchParams: Query };

/** One customer: account and usage. What the business itself wrote is not here, and cannot be. */
export default async function BusinessPage({ params, searchParams }: Props) {
  const staff = await requirePlatform('business.view');
  const { id } = await params;
  const older = one((await searchParams).history);
  const { found } = await read(staff, async (scope) => ({
    ...(await readBusiness(scope, id, older)),
    move: await moveState(scope, id),
  }));
  if (!found) return <Missing />;
  const t = await getT();
  const { row, owners, rights, history, flags } = found;
  const here = `/admin/businesses/${row.id}`;
  const part = { t, staff, here, found };
  return (
    <div className="grid max-w-3xl gap-10">
      <header className="grid gap-4">
        <BackLink href="/admin/businesses">{t('platformBusiness.list.title')}</BackLink>
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="min-w-0 text-xl wrap-anywhere">{row.name}</h1>
          <StatusBadge status={row.status} t={t} />
        </div>
        <Facts
          rows={[
            [t('platformBusiness.one.id'), <Ltr key="id">{row.id}</Ltr>],
            [t('business.fields.region'), t(`business.regions.${row.region}`)],
            [
              t('business.fields.industry'),
              row.industry && isIndustry(row.industry)
                ? t(`business.industries.${row.industry}`)
                : t('platformBusiness.unknown'),
            ],
            [t('platformBusiness.one.created'), <When key="c" at={row.createdAt} t={t} day />],
            [
              t('platformBusiness.list.seen'),
              row.lastSeenAt ? (
                <When key="s" at={row.lastSeenAt} t={t} />
              ) : (
                t('platformBusiness.never')
              ),
            ],
            [t('platformBusiness.list.members'), <NumberText key="m" value={row.members} t={t} />],
            [t('platformBusiness.one.branches'), <NumberText key="b" value={row.branches} t={t} />],
          ]}
        />
      </header>
      <Section title={t('platformBusiness.one.owners')}>
        {owners.length === 0 ? (
          <p className="text-sm text-secondary">{t('platformBusiness.one.noOwners')}</p>
        ) : (
          <ul className="divide-y divide-border border-y border-border">
            {owners.map(({ userId, name, phone, status }) => (
              <li
                key={userId}
                className="flex flex-wrap items-center justify-between gap-x-4 py-2 text-sm"
              >
                <span className="wrap-anywhere">
                  {name ?? t('platformBusiness.one.noName')}
                  {status !== 'active' && ` (${t('platformBusiness.accounts.isClosed')})`}
                </span>
                {phone && (
                  <TextLink
                    href={`tel:${phone}`}
                    className="inline-flex min-h-control items-center"
                  >
                    <Ltr>{formatPhone(phone, t.locale)}</Ltr>
                  </TextLink>
                )}
              </li>
            ))}
          </ul>
        )}
      </Section>
      <PlanPart {...part} />
      <LimitsPart {...part} />
      <ModulesPart {...part} />
      {rights.seeFlags && flags.length > 0 && <FlagsPart {...part} />}
      {rights.note && <NotesPart {...part} />}
      {mayPlatform(staff.role, 'agent.view') && (
        <p>
          <TextLink href={`/admin/agents?business=${row.id}`}>{t('platformAgents.link')}</TextLink>
        </p>
      )}
      <MovePart t={t} staff={staff} here={here} id={row.id} name={row.name} move={found.move} />
      {(rights.suspend || rights.close) && <StatusPart {...part} />}
      <Section title={t('platformBusiness.did.title')}>
        <HistoryList lines={history.lines} t={t} />
        {history.next && (
          <div>
            <ButtonLink href={`${here}?history=${history.next}`}>
              {t('platformBusiness.did.older')}
            </ButtonLink>
          </div>
        )}
      </Section>
    </div>
  );
}
