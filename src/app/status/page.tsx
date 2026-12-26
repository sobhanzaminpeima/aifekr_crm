import { Badge } from '@/components/ui/badge';
import { ButtonLink } from '@/components/ui/button';
import { DateText } from '@/components/ui/values';
import { database } from '@/lib/db';
import { readReadiness } from '@/lib/health';
import { getT } from '@/lib/i18n/server';
import { maintenanceNow } from '@/lib/maintenance';

export const dynamic = 'force-dynamic';

export default async function Status() {
  const t = await getT();
  const { ok } = await readReadiness();
  const { isOn, until } = ok ? await maintenanceNow(database()) : { isOn: false, until: null };
  return (
    <section className="grid gap-5">
      <h1 className="text-2xl">{t('agents.statusPage')}</h1>
      <p role="status">
        <Badge tone={isOn ? 'warning' : ok ? 'success' : 'danger'}>
          {t(isOn ? 'agents.maintenance' : ok ? 'agents.up' : 'agents.down')}
        </Badge>
      </p>
      {isOn && until && (
        <p>
          {t('agents.maintenanceUntil')}{' '}
          <DateText value={until} zone="Asia/Tehran" withTime t={t} />
        </p>
      )}
      {isOn && (
        <div>
          <ButtonLink href="/app" prefetch={false}>
            {t('agents.tryAgain')}
          </ButtonLink>
        </div>
      )}
    </section>
  );
}
