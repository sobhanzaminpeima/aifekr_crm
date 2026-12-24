import { Eye } from 'lucide-react';
import { AskFirst } from '@/app/app/account/parts/ask-first';
import { formatDay, formatTime } from '@/lib/time';
import { dayIn } from '@/lib/time/zone';
import { withTenant } from '@/lib/db';
import { openNow } from '@/lib/support/access';
import { contextOf } from '../staff/server';
import { end } from '../support-access/actions';
import { Until } from '../support-access/until';
import { businessZone } from '../support-access/work';
import type { Banner } from '.';

/** While support may look into this business. Each open access has its own line and its own end. */
const supportLines: Banner = async (member, t) => {
  const { rows, canEnd } = await withTenant(contextOf(member), openNow);
  if (rows.length === 0) return null;
  const zone = await businessZone(member);
  return (
    <section aria-label={t('support.banner.label')}>
      {rows.map(({ id, staffName, scope, endsAt }) => {
        const time = `${formatDay(dayIn(endsAt!, zone), t.locale)} ${formatTime(endsAt!, t.locale, zone)}`;
        return (
          <Until key={id} end={endsAt!.toISOString()}>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-border bg-warning-soft px-4 py-1 text-sm lg:px-12">
              <Eye aria-hidden className="size-5 shrink-0 text-warning" />
              <p className="min-w-0 grow basis-48 py-1 wrap-anywhere">
                {staffName
                  ? t(`support.banner.taken.${scope}`, { person: staffName, time })
                  : t(`support.banner.free.${scope}`, { time })}
              </p>
              {canEnd && (
                <AskFirst
                  label={t('support.banner.end')}
                  fullLabel={staffName ? t('support.form.endOf', { person: staffName }) : undefined}
                  title={t('support.form.endTitle')}
                  text={t('support.form.endText')}
                  done={t('support.form.ended')}
                  action={end.bind(null, id)}
                />
              )}
            </div>
          </Until>
        );
      })}
    </section>
  );
};
export const SUPPORT_BANNERS: readonly Banner[] = [supportLines];
