import { notFound } from 'next/navigation';
import { isForPilot } from '@/lib/developer';
import { getT } from '@/lib/i18n/server';
import { week } from '@/lib/pilot/week';
import { TextLink } from '@/components/ui/button';
import { Form, SubmitButton } from '@/components/ui/form';
import { TextArea } from '@/components/ui/text-field';
import { formatNumber } from '@/lib/text/digits';
import { look } from '../settings/work';
import { Blocked } from '../settings/blocked';
import { ActButton } from '@/app/app/account/parts/act-button';
import { WEEKLY_SWITCH } from '@/lib/pilot/journeys';
import { saveFeedback, switchWeekly } from './actions';
export default async function Pilot() {
  if (!isForPilot()) notFound();
  const t = await getT();
  const { found, why } = await look(async (s) => ({
    id: s.businessId,
    isWeekly: !(await s.tx.agentPolicy.findFirst({ where: { name: WEEKLY_SWITCH } }))?.stopped,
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
    'unanswered',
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
      <TextLink href="/help">{t('pilot.help')}</TextLink>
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
              <dt>{t(k === 'unanswered' ? 'pilot.unanswered' : `agents.${k}`)}</dt>
              <dd>{result[k] === null ? '—' : formatNumber(result[k], t.locale)}</dd>
            </div>
          ))}
        </dl>
        <p className="pt-3 text-sm text-secondary">{t('pilot.automation')}</p>
        <div className="grid gap-2 py-3">
          <p>{t(found.isWeekly ? 'pilot.weeklyOn' : 'pilot.weeklyOff')}</p>
          <ActButton
            variant="secondary"
            action={switchWeekly.bind(null, found.id, !found.isWeekly)}
            label={t(found.isWeekly ? 'pilot.turnOff' : 'pilot.turnOn')}
          />
        </div>
        <TextLink href="/app/agents?tab=lead">{t('agents.daily')}</TextLink>
      </section>
      <TextLink href="/app/pilot/data">{t('pilot.dataLink')}</TextLink>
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
      <TextLink href="/privacy">{t('agents.privacy')}</TextLink>
      <TextLink href="/terms">{t('agents.terms')}</TextLink>
    </div>
  );
}
