import { NoPermissionState } from '@/components/ui/states';
import { getT } from '@/lib/i18n/server';
import { requireStaff } from '@/lib/platform/server';

/** For the pages of the ways to sign in. The emergency account has none that it could change. */
export async function own() {
  const [staff, t] = await Promise.all([requireStaff(), getT()]);
  const back = { href: '/admin/me', label: t('platformPeople.me.back') };
  const refused = staff.isEmergency ? (
    <NoPermissionState level={1} t={t} text={t('platformPeople.me.emergencyText')} />
  ) : null;
  return { staff, t, back, refused };
}
