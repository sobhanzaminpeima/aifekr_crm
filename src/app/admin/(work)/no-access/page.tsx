import { ButtonLink } from '@/components/ui/button';
import { NoPermissionState } from '@/components/ui/states';
import { getT } from '@/lib/i18n/server';
import { requireStaff } from '@/lib/platform/server';

export default async function NoAccessPage() {
  await requireStaff();
  const t = await getT();
  return (
    <NoPermissionState
      t={t}
      level={1}
      text={t('platform.noAccess')}
      action={<ButtonLink href="/admin">{t('platform.nav.home')}</ButtonLink>}
    />
  );
}
