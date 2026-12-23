import { requireMember } from '@/lib/accounts/server';
import { getT } from '@/lib/i18n/server';

export default async function BusinessHomePage() {
  await requireMember();
  const t = await getT();
  return (
    <div className="grid max-w-prose gap-3">
      <h1 className="text-xl">{t('home.heading')}</h1>
      <p className="text-secondary">{t('home.text')}</p>
    </div>
  );
}
