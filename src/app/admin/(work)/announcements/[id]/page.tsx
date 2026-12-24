import { read } from '@/app/admin/run';
import { AnnouncementLine } from '@/app/app/banner/announcement-line';
import { BackLink } from '@/components/ui/back-link';
import { Section } from '@/components/ui/card';
import { NumberText } from '@/components/ui/values';
import { getT } from '@/lib/i18n/server';
import { readAnnouncement } from '@/lib/platform/product/announcements';
import { requirePlatform } from '@/lib/platform/server';
import { Facts, Missing, planName, ProvedDialog, When } from '../../businesses/parts/shared';
import { WorkForm } from '../../businesses/parts/work-dialog';
import { publish, save, withdraw } from '../actions';
import { AnnouncementFields } from '../fields';
import { AnnouncementBadge } from '../state-badge';

export default async function AnnouncementPage({ params }: { params: Promise<{ id: string }> }) {
  const staff = await requirePlatform('announcement.view');
  const { id } = await params;
  const { found } = await read(staff, (scope) => readAnnouncement(scope, id));
  if (!found) return <Missing />;
  const t = await getT();
  const { state, kind, regions, planIds, plans, startsAt, endsAt } = found;
  const here = `/admin/announcements/${found.id}`;
  const list = (names: string[]) =>
    names.length > 0
      ? new Intl.ListFormat(t.locale).format(names)
      : t('platformBusiness.announce.everybody');
  const isOut = state === 'planned' || state === 'shown';
  return (
    <div className="grid max-w-3xl gap-10">
      <header className="grid gap-4">
        <BackLink href="/admin/announcements">{t('platformBusiness.announce.title')}</BackLink>
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="min-w-0 text-xl wrap-anywhere">
            {t.locale === 'fa' ? found.titleFa : found.titleEn}
          </h1>
          <AnnouncementBadge state={state} t={t} />
        </div>
        <Facts
          rows={[
            [t('platformBusiness.announce.kind'), t(`platformBusiness.announce.kinds.${kind}`)],
            [
              t('platformBusiness.announce.regions'),
              list(regions.map((region) => t(`business.regions.${region}`))),
            ],
            [
              t('platformBusiness.announce.plans'),
              list(
                plans.filter((plan) => planIds.includes(plan.id)).map((plan) => planName(t, plan)),
              ),
            ],
            [
              t('platformBusiness.announce.people'),
              t(
                found.ownersOnly
                  ? 'platformBusiness.announce.ownersOnly'
                  : 'platformBusiness.announce.everybody',
              ),
            ],
            [
              t('platformBusiness.announce.audience'),
              <NumberText key="a" value={found.audience} t={t} />,
            ],
            [t('platformBusiness.announce.starts'), <When key="s" at={startsAt} t={t} />],
            [
              t('platformBusiness.announce.ends'),
              endsAt ? <When key="e" at={endsAt} t={t} /> : t('platformBusiness.announce.noEnd'),
            ],
            [
              t('platformBusiness.announce.reads'),
              <NumberText key="r" value={found.reads} t={t} />,
            ],
          ]}
        />
      </header>
      <Section
        title={t('platformBusiness.announce.preview')}
        text={t('platformBusiness.announce.previewText')}
      >
        <div className="grid gap-3">
          <div lang="fa" dir="rtl" className="rounded-md border border-border">
            <AnnouncementLine kind={kind} title={found.titleFa} text={found.textFa} />
          </div>
          <div lang="en" dir="ltr" className="rounded-md border border-border">
            <AnnouncementLine kind={kind} title={found.titleEn} text={found.textEn} />
          </div>
        </div>
      </Section>
      {found.canPublish && (state === 'draft' || isOut) && (
        <div>
          {state === 'draft' ? (
            <ProvedDialog
              key="publish"
              staff={staff}
              here={here}
              variant="primary"
              label={t('platformBusiness.announce.publish')}
              title={t('platformBusiness.announce.publishTitle')}
              text={t('platformBusiness.announce.publishText', { count: found.audience })}
              submit={t('platformBusiness.announce.publish')}
              done={t('platformBusiness.announce.published')}
              action={publish.bind(null, found.id)}
            />
          ) : (
            <ProvedDialog
              key="withdraw"
              staff={staff}
              here={here}
              label={t('platformBusiness.announce.withdraw')}
              title={t('platformBusiness.announce.withdrawTitle')}
              text={t('platformBusiness.announce.withdrawText')}
              submit={t('platformBusiness.announce.withdraw')}
              isDanger
              done={t('platformBusiness.announce.withdrawDone')}
              action={withdraw.bind(null, found.id)}
            />
          )}
        </div>
      )}
      {state === 'draft' && found.canEdit && (
        <Section title={t('platformBusiness.announce.edit')}>
          <div className="max-w-lg">
            <WorkForm
              action={save.bind(null, found.id)}
              lists={['regions', 'planIds']}
              submit={t('platformBusiness.announce.saveDraft')}
              done={t('platformBusiness.announce.saved')}
            >
              <AnnouncementFields t={t} plans={plans} now={found} />
            </WorkForm>
          </div>
        </Section>
      )}
    </div>
  );
}
