import { ButtonLink } from '@/components/ui/button';
import { getT } from '@/lib/i18n/server';

export default async function TodayPage() {
  const t = await getT();
  return (
    <div className="grid max-w-prose gap-3">
      <h1 className="text-xl">{t('home.heading')}</h1>
      <p className="text-secondary">{t('home.text')}</p>
      <div>
        <ButtonLink href="/signin" variant="primary">
          {t('signin.title')}
        </ButtonLink>
      </div>
    </div>
  );
}
