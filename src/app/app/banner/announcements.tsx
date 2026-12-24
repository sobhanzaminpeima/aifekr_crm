import { announcementsFor } from '@/lib/announcements';
import { supportContact } from '@/lib/announcements/contact';
import { withTenant } from '@/lib/db';
import { contextOf } from '../staff/server';
import type { Banner } from '.';
import { AnnouncementLine } from './announcement-line';
import { SupportContact } from './contact';
import { Dismiss } from './dismiss';

/** What the platform tells this person and they have not read yet. */
const announcements: Banner = async (member, t) => {
  const { rows, contact } = await withTenant(contextOf(member), async (scope) => {
    const found = await announcementsFor(scope);
    const isGrave = found.some(({ kind }) => kind !== 'news');
    return { rows: found, contact: isGrave ? await supportContact(scope) : null };
  });
  if (rows.length === 0) return null;
  return (
    <section aria-label={t('platformBusiness.banner.label')}>
      {rows.map(({ id, kind, titleFa, titleEn, textFa, textEn }) => {
        const title = t.locale === 'fa' ? titleFa : titleEn;
        return (
          <AnnouncementLine
            key={id}
            kind={kind}
            title={title}
            text={t.locale === 'fa' ? textFa : textEn}
            contact={contact && kind !== 'news' && <SupportContact t={t} contact={contact} />}
            action={
              <Dismiss
                id={id}
                label={t('platformBusiness.banner.read')}
                fullLabel={t('platformBusiness.banner.readOf', { title })}
              />
            }
          />
        );
      })}
    </section>
  );
};

/** What the platform tells the people of this business. */
export const ANNOUNCEMENT_BANNERS: readonly Banner[] = [announcements];
