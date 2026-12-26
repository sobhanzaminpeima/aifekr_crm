import { Badge } from '@/components/ui/badge';
import { getT } from '@/lib/i18n/server';
import { readReadiness } from '@/lib/health';

export const dynamic = 'force-dynamic';

export default async function Status() {
  const t = await getT();
  const { ok } = await readReadiness();
  return (
    <section className="grid gap-5">
      <h1 className="text-2xl">{t('agents.statusPage')}</h1>
      <p role="status">
        <Badge tone={ok ? 'success' : 'danger'}>{t(ok ? 'agents.up' : 'agents.down')}</Badge>
      </p>
    </section>
  );
}
