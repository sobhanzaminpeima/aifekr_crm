import { teamFeed } from '@/lib/crm/team';
import { allows } from '@/lib/access';
import { requireMember } from '@/lib/accounts/server';
import { getT } from '@/lib/i18n/server';
import { isForPilot } from '@/lib/developer';
import { overview } from '@/lib/crm/today';
import { formatDay, dayIn, formatTime } from '@/lib/time';
import { formatNumber } from '@/lib/text/digits';
import { TextLink } from '@/components/ui/button';
import { zoneFor } from './deals/work';
import { look } from './settings/work';
import { Blocked } from './settings/blocked';

export default async function BusinessHomePage() {
  const t = await getT();
  if (!isForPilot()) {
    await requireMember();
    return (
      <div className="grid max-w-prose gap-3">
        <h1 className="text-xl">{t('home.soon')}</h1>
        <p className="text-secondary">{t('home.soonText')}</p>
      </div>
    );
  }
  const { why, found } = await look(async (scope, { access }) => {
    const zone = await zoneFor(scope);
    return {
      pilot: access.role === 'owner',
      agents: allows(access, 'agent.view'),
      inbox: allows(access, 'conversation.view'),
      team: allows(access, 'customer.view') ? await teamFeed(scope) : null,
      ...(await overview(scope, zone)),
      zone,
    };
  });
  if (why) return <Blocked why={why} />;
  const { day, due, open, fresh, reminders, zone } = found;
  return (
    <div className="grid max-w-2xl gap-6">
      <header>
        <h1 className="text-xl">{t('ui.nav.today')}</h1>
        <p className="mt-2 text-secondary">{formatDay(day, t.locale, 'long')}</p>
      </header>
      <div className="grid gap-4 border-y border-border py-5">
        {due !== null && (
          <TextLink href={'/app/tasks?day=' + day}>
            {t('crm.todayTasks')} · {formatNumber(due, t.locale)}
          </TextLink>
        )}
        {open !== null && (
          <TextLink href="/app/deals">
            {t('crm.openDeals')} · {formatNumber(open, t.locale)}
          </TextLink>
        )}
        {found.pilot && <TextLink href="/app/pilot">{t('agents.pilot')}</TextLink>}
        {found.agents && <TextLink href="/app/agents">{t('agents.title')}</TextLink>}
        {found.inbox && <TextLink href="/app/inbox">{t('crm.inbox')}</TextLink>}
        {fresh !== null && (
          <TextLink href="/app/customers">
            {t('crm.todayContacts')} · {formatNumber(fresh, t.locale)}
          </TextLink>
        )}
        <TextLink href="/app/team">{t('care.team.title')}</TextLink>
      </div>
      {!!found.team?.mentions.length && (
        <section className="grid gap-3 wrap-anywhere">
          <h2>{t('crm.mentions')}</h2>
          {found.team.mentions.map((m) => (
            <TextLink key={m.id} href={'/app/customers/' + m.contact.id}>
              {m.contact.name} · {m.note?.slice(0, 120)}
            </TextLink>
          ))}
        </section>
      )}
      {!!found.team?.watching.length && (
        <section className="grid gap-3 wrap-anywhere">
          <h2>{t('crm.watching')}</h2>
          {found.team.watching.map(({ contact: c }) => (
            <TextLink key={c.id} href={'/app/customers/' + c.id}>
              {c.name} {c.activities[0]?.note?.slice(0, 120)}
            </TextLink>
          ))}
        </section>
      )}
      {!!reminders.length && (
        <section className="grid gap-3">
          <h2 className="text-lg">{t('crm.reminder')}</h2>
          {reminders.map((r) => (
            <TextLink key={r.id} href={'/app/tasks?day=' + dayIn(r.dueAt, zone) + '#task-' + r.id}>
              {r.title} · {formatDay(dayIn(r.dueAt, zone), t.locale)} ·{' '}
              {formatTime(r.dueAt, t.locale, zone)}
            </TextLink>
          ))}
        </section>
      )}
    </div>
  );
}
