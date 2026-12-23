import { ButtonLink } from '@/components/ui/button';
import { EmptyState, NoPermissionState } from '@/components/ui/states';
import { allows } from '@/lib/access';
import { requireMember } from '@/lib/accounts/server';
import { getT } from '@/lib/i18n/server';
import type { Why } from './work';

/** The whole page when the service gave nothing: no permission, or the module is off. */
export async function Blocked({ why }: { why: Why }) {
  const t = await getT();
  if (why === 'denied') return <NoPermissionState t={t} level={1} />;
  const { access } = await requireMember();
  return (
    <EmptyState
      level={1}
      title={t('business.module.offTitle')}
      text={t('business.module.offText')}
      action={
        allows(access, 'module.switch') && (
          <ButtonLink href="/app/settings/modules">{t('business.module.offAction')}</ButtonLink>
        )
      }
    />
  );
}
