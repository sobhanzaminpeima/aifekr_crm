import { getT } from '@/lib/i18n/server';
import { readReadiness } from '@/lib/health';
export const dynamic = 'force-dynamic';
export default async function Status() {
  const t = await getT();
  const { ok } = await readReadiness();
  return (
    <main className="mx-auto grid max-w-xl gap-5 p-6">
      <h1 className="text-xl">{t('agents.statusPage')}</h1>
      <p role="status">{t(ok ? 'agents.up' : 'agents.down')}</p>
    </main>
  );
}
