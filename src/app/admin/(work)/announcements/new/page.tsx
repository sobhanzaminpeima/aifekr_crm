import { read } from '@/app/admin/run';
import { BackLink } from '@/components/ui/back-link';
import { getT } from '@/lib/i18n/server';
import { plansToChoose } from '@/lib/platform/product/announcements';
import { requirePlatform } from '@/lib/platform/server';
import { PageHead } from '../../businesses/parts/shared';
import { WorkForm } from '../../businesses/parts/work-dialog';
import { create } from '../actions';
import { AnnouncementFields } from '../fields';

export default async function NewAnnouncementPage() {
  const staff = await requirePlatform('announcement.edit');
  const { found: plans } = await read(staff, plansToChoose);
  if (!plans) return null;
  const t = await getT();
  return (
    <div className="grid max-w-lg gap-6">
      <BackLink href="/admin/announcements">{t('platformBusiness.announce.title')}</BackLink>
      <PageHead
        title={t('platformBusiness.announce.add')}
        text={t('platformBusiness.announce.addText')}
      />
      <WorkForm
        action={create}
        lists={['regions', 'planIds']}
        submit={t('platformBusiness.announce.saveDraft')}
        done={t('platformBusiness.announce.saved')}
      >
        <AnnouncementFields t={t} plans={plans} />
      </WorkForm>
    </div>
  );
}
