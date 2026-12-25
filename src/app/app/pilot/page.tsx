import { notFound } from 'next/navigation';
import { isForDevelopers } from '@/lib/developer';
import { getT } from '@/lib/i18n/server';
import { week } from '@/lib/pilot/week';
import { TextLink } from '@/components/ui/button';
import { Form, SubmitButton } from '@/components/ui/form';
import { TextArea } from '@/components/ui/text-field';
import { formatNumber } from '@/lib/text/digits';
import { look } from '../settings/work';
import { Blocked } from '../settings/blocked';
import { saveFeedback } from './actions';
import { Backup } from './backup';
export default async function Pilot() {
  if (!isForDevelopers()) notFound();
  const t = await getT();
  const { found, why } = await look(async (s, m) => ({
    id: s.businessId,
    proof: m.person.provedNow,
    week: await week(s),
    note: await s.tx.agentPolicy.findFirst({
      where: { name: 'pilot.feedback' },
      select: { settings: true },
    }),
  }));
  if (why) return <Blocked why={why} />;
  const { result, activated } = found.week;
  const keys = [
    'answered',
    'seconds',
    'approved',
    'resolutions',
    'deals',
    'channels',
    'corrections',
  ] as const;
  return (
    <div className="grid max-w-xl min-w-0 gap-5 wrap-anywhere">
      <h1 className="text-xl">{t('agents.pilot')}</h1>
      <p>{t(activated ? 'agents.first' : 'agents.welcome')}</p>
      <TextLink href="/app/agents?tab=setup">{t('agents.setup')}</TextLink>
      {(
        [
          ['join', '/app/staff/invite'],
          ['demoBot', '/app/inbox'],
          ['approveHelp', '/app/agents'],
        ] as const
      ).map(([k, url]) => (
        <section key={k}>
          <h2>
            <TextLink href={url}>
              {t(
                k === 'join'
                  ? 'staff.list.title'
                  : k === 'demoBot'
                    ? 'agents.linkBot'
                    : 'agents.title',
              )}
            </TextLink>
          </h2>
          <p>{t(`agents.${k}`)}</p>
        </section>
      ))}
      <section>
        <h2 className="text-lg">{t('agents.weekly')}</h2>
        {!result.answered && !result.deals && <p>{t('agents.weak')}</p>}
        <dl>
          {keys.map((k) => (
            <div className="flex justify-between gap-3 border-b border-border py-2" key={k}>
              <dt>{t(`agents.${k}`)}</dt>
              <dd>{result[k] === null ? '—' : formatNumber(result[k], t.locale)}</dd>
            </div>
          ))}
        </dl>
        <TextLink href="/app/agents?tab=lead">{t('agents.daily')}</TextLink>
      </section>
      <section className="grid gap-3">
        <h2>{t('agents.backup')}</h2>
        <p>{t('agents.backupHint')}</p>
        {found.proof ? (
          <Backup
            id={found.id}
            labels={{
              createBackup: t('agents.createBackup'),
              inspectBackup: t('agents.inspectBackup'),
              downloadBackup: t('agents.downloadBackup'),
              toRestore: t('agents.toRestore'),
              skipped: t('agents.skipped'),
              unchanged: t('agents.unchanged'),
              restoreNow: t('agents.restoreNow'),
              restored: t('agents.restored'),
              fail: t('agents.fail'),
            }}
          />
        ) : (
          <TextLink href="/app/account/prove?next=/app/pilot">{t('agents.proveNow')}</TextLink>
        )}
      </section>
      <Form action={saveFeedback.bind(null, found.id)}>
        <TextArea
          name="body"
          label={t('agents.feedback')}
          hint={t('agents.localNote')}
          required
          maxLength={1500}
          defaultValue={String((found.note?.settings as { note?: string })?.note ?? '')}
        />
        <SubmitButton>{t('ui.save')}</SubmitButton>
      </Form>
      <TextLink href="/status">{t('agents.statusPage')}</TextLink>
      {(['privacy', 'terms'] as const).map((k) => (
        <details key={k}>
          <summary className="min-h-control cursor-pointer">{t(`agents.${k}`)}</summary>
          <p>{t(`agents.${k}Body`)}</p>
        </details>
      ))}
    </div>
  );
}
