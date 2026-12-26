import { briefing, topics } from '@/lib/team/lead';
import { setupView } from '@/lib/team/setup';
import { BotLink } from './link';
import { notFound } from 'next/navigation';
import { isForPilot } from '@/lib/developer';
import { newToken } from '@/lib/accounts/token';
import { getT } from '@/lib/i18n/server';
import { allows, authorize } from '@/lib/access';
import { dayIn, formatDay, formatTime } from '@/lib/time';
import type { Translate } from '@/lib/i18n/translate';
import { formatMoney, money, parseMoney, type MoneyResult } from '@/lib/money';
import { formatNumber } from '@/lib/text/digits';
import { contacts } from '@/lib/crm/contacts';
import { agents, requests, tools } from '@/lib/agents/actions';
import { usage } from '@/lib/agents/ledger';
import { orderPreview } from '@/lib/agents/shop-tools';
import type { TenantScope } from '@/lib/db';
import { TextLink } from '@/components/ui/button';
import { Form, SubmitButton } from '@/components/ui/form';
import { TextField, TextArea, SelectField } from '@/components/ui/text-field';
import { Checkbox } from '@/components/ui/choice';
import { look } from '../settings/work';
import { Blocked } from '../settings/blocked';
import { zoneFor } from '../deals/work';
import { submitAgent } from './actions';

/** An order is shown with the names of its goods and what it costs. */
async function withOrders(s: TenantScope, rows: Awaited<ReturnType<typeof requests>>) {
  const all = [];
  for (const row of rows)
    all.push({
      ...row,
      order: row.payload.tool === 'order' ? await orderPreview(s, row.payload) : null,
    });
  return all;
}

const amountText = (read: MoneyResult, t: Translate) =>
  read.ok ? formatMoney(read.money, t) : t('agents.unknownState');
const tabs = ['title', 'knowledge', 'control', 'runs', 'lead', 'setup'] as const;
export default async function Agents({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string; topic?: string; saved?: string }>;
}) {
  if (!isForPilot()) notFound();
  const t = await getT(),
    query = await searchParams,
    topic = topics.safeParse(query.topic).data,
    tab = tabs.find((k) => k === query.tab) ?? 'title';
  const { why, found } = await look(async (s, { access }) => {
    await authorize(s, 'agent.view');
    const manage = allows(access, 'agent.edit'),
      kb = allows(access, 'knowledge.edit');
    const { tx, businessId } = s;
    return {
      report: tab === 'lead' && access.role === 'owner' ? await briefing(s) : null,
      setup: tab === 'setup' && access.role === 'owner' && manage ? await setupView(s) : null,
      owner: access.role === 'owner',
      sales: allows(access, 'deal.view'),
      manage,
      kb,
      businessId,
      zone: await zoneFor(s),
      balance: await usage(s),
      list: tab === 'title' ? await withOrders(s, await requests(s)) : [],
      people:
        tab === 'title' && manage && allows(access, 'task.edit') && allows(access, 'customer.view')
          ? await contacts(s)
          : [],
      articles:
        tab === 'knowledge' && kb
          ? await tx.knowledgeEntry.findMany({
              where: { deletedAt: null },
              orderBy: { id: 'desc' },
              take: 50,
            })
          : [],
      bots:
        tab === 'control' && manage && access.role === 'owner'
          ? await tx.channelConnection.findMany({
              where: { medium: 'telegram', enabled: true, deletedAt: null },
              select: { id: true, label: true },
            })
          : [],
      policies: tab === 'control' && manage ? await tx.agentPolicy.findMany() : [],
      runs:
        tab === 'runs'
          ? await tx.agentRun.findMany({
              where: access.role === 'owner' ? {} : { userId: s.actor.id },
              orderBy: { id: 'desc' },
              take: 50,
            })
          : [],
    };
  });
  if (why) return <Blocked why={why} />;
  const { manage, kb, businessId, zone, balance, list, people, articles, policies, runs } = found;
  const time = (d: Date) =>
    formatDay(dayIn(d, zone), t.locale) + ' · ' + formatTime(d, t.locale, zone);
  const act = (mode: Parameters<typeof submitAgent>[1]) => submitAgent.bind(null, businessId, mode);
  const states = [
    'done',
    'expired',
    'rejected',
    'undone',
    'superseded',
    'approved',
    'pending',
  ] as const;
  const rows = list.filter((r) => ['pending', 'approved'].includes(r.state));
  const batch = rows.filter((r) => r.state === 'pending' && tools[r.payload.tool].risk === 'low');
  const hidden = (r: (typeof list)[number]) => (
    <>
      <input type="hidden" name="id" value={r.id} />
      <input type="hidden" name="digest" value={r.digest} />
    </>
  );
  const key = (r: (typeof articles)[number]) => (
    <>
      <input type="hidden" name="id" value={r.id} />
      <input type="hidden" name="version" value={r.version} />
    </>
  );
  return (
    <div key={query.saved} className="grid min-w-0 max-w-2xl gap-6 wrap-anywhere">
      <header className="grid gap-2">
        <h1 className="text-xl">{t(('agents.' + tab) as `agents.${typeof tab}`)}</h1>
        <p className="text-secondary">
          {t('agents.spent')} · {formatNumber(balance.used, t.locale)} /{' '}
          {formatNumber(balance.cap, t.locale)}
        </p>
      </header>
      <nav aria-label={t('agents.summary')} className="flex flex-wrap gap-4">
        {tabs
          .filter((k) => (k !== 'setup' && k !== 'lead') || found.owner)
          .map((k) => (
            <TextLink key={k} href={'/app/agents?tab=' + k}>
              {t(`agents.${k}`)}
            </TextLink>
          ))}
        {found.sales && <TextLink href="/app/agents/leads">{t('helpers.leads.title')}</TextLink>}
        {found.owner && (
          <>
            <TextLink href="/app/agents/advice">{t('helpers.advice.title')}</TextLink>
            <TextLink href="/app/agents/settings">{t('helpers.settings.title')}</TextLink>
          </>
        )}
      </nav>
      {tab === 'lead' && found.report && (
        <section className="grid gap-4">
          <Form action={act('ask')}>
            <TextField
              name="question"
              label={t('agents.askLead')}
              hint={t('agents.promptLead')}
              required
              maxLength={250}
            />
            <SubmitButton>{t('agents.askLead')}</SubmitButton>
          </Form>
          {topic === 'unknown' && <p>{t('agents.unknown')}</p>}
          <h2>
            {t('agents.daily')} · {formatDay(found.report.day, t.locale)}
          </h2>
          {(!topic || topic === 'work') && (
            <TextLink href="/app/tasks">
              {t('agents.work')} · {formatNumber(found.report.due ?? 0, t.locale)}
            </TextLink>
          )}
          {(!topic || topic === 'sales') && (
            <TextLink href="/app/deals">
              {t('agents.salesCount')} · {formatNumber(found.report.open ?? 0, t.locale)}
            </TextLink>
          )}
          {(!topic || topic === 'queue') && (
            <TextLink href="/app/agents">
              {t('agents.queue')} · {formatNumber(found.report.queue, t.locale)}
            </TextLink>
          )}
          {(!topic || topic === 'waiting') && (
            <>
              <TextLink href="/app/inbox">
                {t('agents.waiting')} · {formatNumber(found.report.waiting.length, t.locale)}
              </TextLink>
              {found.report.waiting.map((r) => (
                <TextLink key={r.id} href={'/app/inbox?id=' + r.id}>
                  {r.name || r.id.slice(-6)}
                </TextLink>
              ))}
            </>
          )}
        </section>
      )}

      {found.setup && (
        <section className="grid gap-4">
          <h2 className="text-lg">
            {t(found.setup.saved ? 'agents.installed' : 'agents.preview')} ·{' '}
            {t(`business.industries.${found.setup.key}`)}
          </h2>
          <p>
            {found.setup.preview.label} · {found.setup.preview.name}
          </p>
          <ol className="list-decimal ps-6">
            {found.setup.preview.open.map((v) => (
              <li key={v}>{v}</li>
            ))}
          </ol>
          <p>
            {found.setup.preview.won} / {found.setup.preview.lost}
          </p>
          <p>
            {t('agents.fields')} · {found.setup.preview.fields.join(' / ')}
          </p>
          <p>{found.setup.preview.question}</p>
          {found.setup.saved ? (
            <>
              <TextLink href="/app/deals">
                {t('agents.pipeline')} · {found.setup.preview.open[1]} ·{' '}
                {formatNumber(found.setup.count, t.locale)}
              </TextLink>
              {found.setup.saved.sample && (
                <Form action={act('clearSample')}>
                  <p>{t('agents.sample')}</p>
                  <blockquote>{found.setup.preview.reply}</blockquote>
                  <SubmitButton>{t('agents.clearSample')}</SubmitButton>
                </Form>
              )}
              <h3>{t('agents.checklist')}</h3>
              <TextLink href="/app/customers/import">{t('agents.bring')}</TextLink>
              <TextLink href="/app/agents?tab=knowledge">{t('agents.entry')}</TextLink>
              <TextLink href="/app/agents?tab=control">{t('agents.control')}</TextLink>
            </>
          ) : (
            <>
              <p>{found.setup.preview.reply}</p>
              <TextLink href="/app/settings/business">{t('agents.changeIndustry')}</TextLink>
              <Form action={act('install')}>
                <input type="hidden" name="industry" value={found.setup.key} />
                <input type="hidden" name="version" value={found.setup.preview.version} />
                {(['channel', 'product', 'colleagues', 'voice', 'hour'] as const).map((key) => (
                  <TextField
                    key={key}
                    name={key}
                    label={t(`agents.${key}`)}
                    required
                    maxLength={key === 'hour' ? 2 : 200}
                    defaultValue={key === 'hour' ? '8' : ''}
                  />
                ))}
                <SubmitButton>{t('agents.install')}</SubmitButton>
              </Form>
            </>
          )}
        </section>
      )}

      {tab === 'title' && (
        <>
          {!!people.length && (
            <details>
              <summary className="min-h-control cursor-pointer">{t('agents.draft')}</summary>
              <Form action={act('draft')}>
                <input name="key" type="hidden" value={newToken()} />
                <SelectField
                  label={t('crm.customers')}
                  name="contact"
                  options={people.map((p) => ({ label: p.name, value: p.id }))}
                  required
                />
                <TextField name="title" label={t('agents.next')} required maxLength={200} />
                <TextField name="reason" label={t('agents.reason')} required maxLength={200} />
                <SubmitButton>{t('agents.draft')}</SubmitButton>
              </Form>
            </details>
          )}
          {!rows.length && <p>{t('agents.empty')}</p>}
          {rows.map((row) => {
            const p = row.payload,
              body = 'title' in p ? p.title : p.body;
            return (
              <article
                key={row.id}
                className="grid min-w-0 gap-3 rounded-xl border border-border bg-surface-1 p-4"
              >
                <h2 className="text-lg">
                  {t(`agents.${p.tool}`)} · {t(`agents.${agents.parse(row.agent)}`)}
                </h2>
                <p className="whitespace-pre-wrap">{body}</p>
                {p.tool === 'task' && <p>{time(new Date(p.dueAt))}</p>}
                {p.tool === 'deal' && (
                  <p>
                    {/* As somebody types it: toman in Iran. */}
                    {amountText(parseMoney(p.amount, p.currency), t)}
                  </p>
                )}
                {p.tool === 'quote' && <p>{formatMoney(money(BigInt(p.amount), p.currency), t)}</p>}
                {row.order && (
                  <div className="grid gap-1">
                    {row.order.lines.map((line) => (
                      <p key={line}>{line}</p>
                    ))}
                    <p>{row.order.total}</p>
                    {row.order.isOld && <p className="text-secondary">{t('agents.oldOrder')}</p>}
                  </div>
                )}
                {'contactId' in p ? (
                  <TextLink href={'/app/customers/' + p.contactId}>
                    {people.find((c) => c.id === p.contactId)?.name ?? p.contactId}
                  </TextLink>
                ) : (
                  <TextLink href={'/app/inbox?id=' + p.conversationId}>
                    {t('crm.inbox')} · {p.conversationId.slice(-6)}
                  </TextLink>
                )}
                <p>
                  {t('agents.reason')} · {row.reason}
                </p>
                <p>
                  {t('agents.source')} · {row.source}
                </p>
                <p className="text-sm text-secondary">
                  {t('agents.expires')} · {time(row.expiresAt)}
                </p>
                <div className="flex flex-wrap gap-3">
                  <Form action={act('accept')}>
                    {hidden(row)}
                    <SubmitButton>{t('agents.accept')}</SubmitButton>
                  </Form>
                  {row.state === 'pending' && (
                    <Form action={act('reject')}>
                      {hidden(row)}
                      <SubmitButton variant="quiet">{t('agents.reject')}</SubmitButton>
                    </Form>
                  )}
                </div>
                {row.state === 'pending' && (
                  <details>
                    <summary className="min-h-control cursor-pointer">{t('agents.edit')}</summary>
                    <Form action={act('edit')}>
                      {hidden(row)}
                      <TextArea label={t('agents.edit')} name="body" defaultValue={body} required />
                      <SubmitButton>{t('agents.saveEdit')}</SubmitButton>
                    </Form>
                  </details>
                )}
              </article>
            );
          })}
          {batch.length > 1 && (
            <Form action={act('batch')}>
              {batch.slice(0, 20).map((row) => (
                <Checkbox
                  key={row.id}
                  name="item"
                  value={row.id + ':' + row.digest}
                  label={
                    ('title' in row.payload ? row.payload.title : row.payload.body) +
                    ' · ' +
                    row.id.slice(-6)
                  }
                />
              ))}
              <SubmitButton>{t('agents.batch')}</SubmitButton>
            </Form>
          )}
          <section className="grid gap-3">
            <h2>{t('agents.history')}</h2>
            {list
              .filter((r) => !rows.includes(r))
              .map((row) => (
                <div key={row.id} className="grid gap-2 border-t border-border py-3">
                  <p>
                    {t(`agents.${states.find((st) => st === row.state) ?? 'unknownState'}`)} ·{' '}
                    {'title' in row.payload ? row.payload.title : row.payload.body}
                  </p>
                  {row.state === 'done' && row.payload.tool === 'task' && (
                    <Form action={act('undo')}>
                      {hidden(row)}
                      <SubmitButton>{t('agents.undo')}</SubmitButton>
                    </Form>
                  )}
                </div>
              ))}
          </section>
        </>
      )}
      {tab === 'knowledge' &&
        (kb ? (
          <>
            {(['qa', 'file', 'url'] as const).map((mode) => {
              const word =
                mode === 'qa'
                  ? t('agents.entry')
                  : mode === 'file'
                    ? t('agents.importFile')
                    : t('agents.importPage');
              return (
                <details key={mode}>
                  <summary className="min-h-control cursor-pointer">{word}</summary>
                  <Form action={act(mode)}>
                    <TextField name="title" label={t('agents.question')} required maxLength={200} />
                    {mode === 'qa' ? (
                      <TextArea
                        label={t('agents.response')}
                        name="body"
                        required
                        maxLength={20000}
                      />
                    ) : mode === 'file' ? (
                      <label>
                        {t('agents.upload')}
                        <input
                          className="block w-full"
                          name="file"
                          type="file"
                          accept=".txt,.md"
                          required
                        />
                      </label>
                    ) : (
                      <TextField label={t('agents.url')} name="url" kind="code" required />
                    )}
                    <SubmitButton>{word}</SubmitButton>
                  </Form>
                </details>
              );
            })}
            {articles.map((a) => (
              <section key={a.id} className="grid gap-3 border-t border-border py-4">
                <h2>{a.title}</h2>
                <p className="whitespace-pre-wrap">{a.body}</p>
                <small>{a.source}</small>
                {a.state === 'review' && (
                  <Form action={act('publish')}>
                    {key(a)}
                    <p>{t('agents.review')}</p>
                    <SubmitButton>{t('agents.publish')}</SubmitButton>
                  </Form>
                )}
                <details>
                  <summary className="cursor-pointer">{t('agents.remove')}</summary>
                  <Form action={act('remove')}>
                    {key(a)}
                    <Checkbox name="confirm" label={t('agents.confirm')} required />
                    <SubmitButton>{t('agents.remove')}</SubmitButton>
                  </Form>
                </details>
              </section>
            ))}
          </>
        ) : (
          <p>{t('ui.noPermission.title')}</p>
        ))}
      {found.bots.map((bot) => (
        <BotLink
          key={bot.id}
          id={bot.id}
          businessId={businessId}
          title={t('agents.linkBot') + ' · ' + bot.label}
          help={t('agents.linkHelp')}
          error={t('agents.linkError')}
        />
      ))}
      {tab === 'control' &&
        (manage ? (
          (['all', ...agents.options] as const).map((name) => {
            const current = policies.find((p) => p.name === name);
            return (
              <details key={name} open={name === 'all'}>
                <summary className="min-h-control cursor-pointer">
                  {t(`agents.${name}`)}
                  {current?.stopped ? ' · ' + t('agents.stop') : ''}
                </summary>
                <Form action={act('policy')}>
                  <input type="hidden" name="agent" value={name} />
                  <SelectField
                    name="level"
                    label={t('agents.level')}
                    options={(['suggest', 'approve', 'auto'] as const).map((value) => ({
                      value,
                      label: t(`agents.${value}`),
                    }))}
                    defaultValue={current?.level ?? 'approve'}
                  />
                  <TextField
                    name="cap"
                    label={t('agents.cap')}
                    defaultValue={String(current?.monthlyCap ?? 100)}
                    kind="number"
                    required
                  />
                  <Checkbox
                    name="stop"
                    label={t('agents.stop')}
                    defaultChecked={current?.stopped ?? false}
                  />
                  <SubmitButton>{t('ui.save')}</SubmitButton>
                </Form>
              </details>
            );
          })
        ) : (
          <p>{t('ui.noPermission.title')}</p>
        ))}
      {tab === 'runs' &&
        (!runs.length ? (
          <p>{t('agents.noRun')}</p>
        ) : (
          runs.map((r) => (
            <article key={r.id} className="grid gap-2 rounded-lg border border-border p-3">
              <h2>
                {t(`agents.${agents.parse(r.agent)}`)} ·{' '}
                {r.outcome === 'suggested' ? t('agents.suggested') : t('agents.handover')}
              </h2>
              <p>
                {r.model} · {time(r.createdAt)}
              </p>
              <p>
                {t('agents.cost')} · {formatNumber(r.cost, t.locale)} · {t('agents.duration')} ·{' '}
                {formatNumber(r.elapsed, t.locale)}
              </p>
            </article>
          ))
        ))}
    </div>
  );
}
