import { siteOrigin } from '@/lib/resellers/site';
import { advice } from '@/lib/team/assist';
import { hours } from '@/lib/channels/hours';
import { listStaff } from '@/lib/staff/people';
import { Button } from '@/components/ui/button';
import { TextArea } from '@/components/ui/text-field';
import { Composer } from './composer';
import { randomUUID } from 'node:crypto';
import { notFound } from 'next/navigation';
import { z } from 'zod';
import { TextLink } from '@/components/ui/button';
import { Form, SubmitButton } from '@/components/ui/form';
import { SelectField, TextField } from '@/components/ui/text-field';
import { Checkbox } from '@/components/ui/choice';
import { AppError } from '@/lib/errors';
import { getT } from '@/lib/i18n/server';
import { allows } from '@/lib/access';
import { isForDevelopers, isForPilot } from '@/lib/developer';
import { connections, conversations, inboxStamp } from '@/lib/channels/receipts';
import { readThread } from '@/lib/channels/delivery';
import { look } from '../settings/work';
import { Blocked } from '../settings/blocked';
import { submitInbox } from './actions';
import { Poll } from './poll';
export default async function Inbox({
  searchParams,
}: {
  searchParams: Promise<{
    id?: string;
    channel?: string;
    q?: string;
    status?: string;
    hours?: string;
  }>;
}) {
  if (!isForPilot()) notFound();
  const origin = await siteOrigin();
  const t = await getT(),
    q = await searchParams;
  const openId = z.uuid().safeParse(q.id).data ?? null;
  const { why, found } = await look(async (s, { access }) => {
    const stamp = await inboxStamp(s, openId);
    const rows = await conversations(s, typeof q.q === 'string' ? q.q.slice(0, 90).trim() : '');
    // An older conversation than those of the list opens by its link too.
    const selected = openId ? { id: openId } : null;
    const manage = allows(access, 'channel.connect');
    const thread = selected
      ? await readThread(s, selected.id).catch((error) => {
          if (error instanceof AppError && error.code === 'not_found') return null;
          throw error;
        })
      : null;
    return {
      // Before the rest, so that what comes in between is news and is not missed.
      stamp,
      tip:
        thread &&
        allows(access, 'agent.view') &&
        allows(access, 'agent.edit') &&
        allows(access, 'conversation.reply')
          ? await advice(s, thread)
          : null,
      correct: allows(access, 'knowledge.edit'),
      staff:
        selected && allows(access, 'staff.view')
          ? (await listStaff(s)).members.filter((m) => m.isActive && m.name)
          : [],
      rows,
      thread,
      business: s.businessId,
      edit: allows(access, 'conversation.reply'),
      channels: manage ? await connections(s) : [],
      branches: manage
        ? await s.tx.branch.findMany({
            where: { deletedAt: null },
            select: { id: true, name: true, inboxHours: true, inboxVersion: true },
          })
        : [],
    };
  });
  if (why) return <Blocked why={why} />;
  const fieldLabels = {
    name: t('agents.extractName'),
    phone: t('agents.extractPhone'),
    budget: t('agents.extractBudget'),
    need: t('agents.extractNeed'),
    next: t('agents.extractNext'),
  };
  const { tip, business, rows, thread, branches, channels, edit } = found;
  const title = (name: string) =>
    name.length === 43 ? t('crm.visitor') + ' ' + name.slice(-5) : name;
  return (
    <div className="grid min-w-0 max-w-4xl gap-5 wrap-anywhere">
      <Poll id={openId} stamp={found.stamp} />
      <h1 className="text-xl">{t('crm.inbox')}</h1>
      {!!branches.length && (
        <details open={!!q.status}>
          <summary className="min-h-control cursor-pointer">{t('crm.channels')}</summary>
          <div className="grid max-w-lg gap-4">
            {channels.map((c) => (
              <div key={c.id} className="rounded-lg border border-border p-3">
                <strong>
                  {c.label} ·{' '}
                  {t(
                    c.medium === 'web'
                      ? 'crm.webChat'
                      : c.medium === 'telegram'
                        ? 'crm.telegram'
                        : c.medium === 'sms'
                          ? 'crm.smsChannel'
                          : 'crm.emailChannel',
                  )}
                </strong>
                <p>
                  {!c.enabled
                    ? t('crm.offline')
                    : c.medium === 'web'
                      ? t('crm.localReady')
                      : t('crm.sandbox')}
                </p>
                <p>
                  {t('crm.waitingEvents')} · {new Intl.NumberFormat(t.locale).format(c.pending)}
                </p>
                <p>
                  {t('crm.failedEvents')} · {new Intl.NumberFormat(t.locale).format(c.failed)}
                </p>
              </div>
            ))}
            {isForDevelopers() && (
              <>
                <p>{t('crm.sandbox')}</p>
                <Form action={submitInbox.bind(null, business, 'channel')}>
                  <SelectField
                    name="medium"
                    label={t('crm.medium')}
                    options={[
                      { value: 'telegram', label: t('crm.telegram') },
                      { value: 'sms', label: t('crm.smsChannel') },
                      { value: 'email', label: t('crm.emailChannel') },
                    ]}
                  />
                  <TextField label={t('crm.chatLabel')} name="label" required maxLength={90} />
                  <SelectField
                    label={t('crm.branch')}
                    name="branchId"
                    required
                    options={branches.map((b) => ({ value: b.id, label: b.name }))}
                  />
                  <TextField
                    name="token"
                    label={t('crm.botKey')}
                    kind="password"
                    autoComplete="new-password"
                  />
                  <SubmitButton>{t('crm.setup')}</SubmitButton>
                </Form>
              </>
            )}
          </div>
        </details>
      )}
      {!!branches.length && (
        <details open={!!q.channel || !channels.length}>
          <summary className="min-h-control cursor-pointer">{t('crm.newChat')}</summary>
          <div className="grid max-w-lg gap-4">
            <Form action={submitInbox.bind(null, business, 'web')}>
              <TextField label={t('crm.chatLabel')} name="label" required maxLength={90} />
              <TextField label={t('crm.siteOrigin')} name="origin" required />
              <SelectField
                label={t('crm.branch')}
                name="branchId"
                required
                options={branches.map((b) => ({ value: b.id, label: b.name }))}
              />
              <SubmitButton>{t('crm.newChat')}</SubmitButton>
            </Form>
            {channels
              .filter((c) => c.medium === 'web')
              .map((c) => (
                <div key={c.id}>
                  <h2>
                    {c.label} · {t('crm.snippet')}
                  </h2>
                  <code
                    dir="ltr"
                    className="block select-all rounded-lg border border-border p-3 text-sm"
                  >
                    {'<script defer src="' +
                      origin +
                      '/api/widget/script" data-business-id="' +
                      business +
                      '" data-id="' +
                      c.id +
                      '"></script>'}
                  </code>
                </div>
              ))}
          </div>
        </details>
      )}
      {!!branches.length && (
        <details open={!!q.hours}>
          <summary className="min-h-control cursor-pointer">{t('crm.hours')}</summary>
          {branches.map((b) => {
            const settings = b.inboxHours
              ? hours.parse(b.inboxHours)
              : {
                  days: [0, 1, 2, 3, 4, 5],
                  opens: '09:00',
                  closes: '17:00',
                  away: '',
                  replies: [],
                };
            return (
              <div key={b.id + b.inboxVersion} className="max-w-lg py-3">
                <h2>{b.name}</h2>
                <Form action={submitInbox.bind(null, business, 'hours')}>
                  <input type="hidden" name="branchId" value={b.id} />
                  <input type="hidden" name="version" value={b.inboxVersion} />
                  <fieldset className="flex flex-wrap gap-3">
                    <legend>{t('crm.week')}</legend>
                    {Array.from({ length: 7 }, (_, i) => (
                      <Checkbox
                        key={i}
                        name="day"
                        value={String(i)}
                        defaultChecked={settings.days.includes(i)}
                        label={new Intl.DateTimeFormat(t.locale, {
                          weekday: 'long',
                          timeZone: 'UTC',
                        }).format(new Date(Date.UTC(2026, 11, 26 + i)))}
                      />
                    ))}
                  </fieldset>
                  <TextField
                    label={t('crm.opens')}
                    name="opens"
                    kind="code"
                    defaultValue={settings.opens}
                    required
                  />
                  <TextField
                    label={t('crm.closes')}
                    name="closes"
                    kind="code"
                    defaultValue={settings.closes}
                    required
                  />
                  <TextArea
                    label={t('crm.away')}
                    name="away"
                    defaultValue={settings.away}
                    maxLength={1024}
                    required
                  />
                  <TextArea
                    label={t('crm.canned')}
                    name="replies"
                    defaultValue={settings.replies.join('\n')}
                  />
                  <SubmitButton>{t('ui.save')}</SubmitButton>
                </Form>
              </div>
            );
          })}
        </details>
      )}
      <form action="/app/inbox" className="flex flex-wrap items-end gap-2">
        <TextField
          label={t('crm.findChat')}
          name="q"
          maxLength={90}
          defaultValue={typeof q.q === 'string' ? q.q : ''}
        />
        <Button type="submit">{t('crm.find')}</Button>
      </form>
      <div className="grid min-w-0 gap-5 md:grid-cols-[14rem_minmax(0,1fr)]">
        <nav aria-label={t('crm.inbox')} className="grid content-start gap-3">
          {!rows.length && <p>{t('crm.emptyInbox')}</p>}
          {rows.map((row) => (
            <TextLink key={row.id} href={'/app/inbox?id=' + row.id}>
              {title(row.name)}
            </TextLink>
          ))}
        </nav>
        {thread && (
          <section className="grid min-w-0 gap-4">
            <h2 className="text-lg">{title(thread.name)}</h2>
            {!!thread.people.length && (
              <aside className="grid gap-2">
                <strong>
                  {thread.contactId ? t('crm.linkedPerson') : t('crm.suggestedPerson')}
                </strong>
                {thread.people.map((person) => (
                  <TextLink key={person.id} href={'/app/customers/' + person.id}>
                    {person.name}
                  </TextLink>
                ))}
              </aside>
            )}
            {edit && (
              <details>
                <summary className="min-h-control cursor-pointer">{t('crm.threadState')}</summary>
                <Form
                  key={thread.id + thread.version}
                  action={submitInbox.bind(null, business, 'change')}
                >
                  <input name="id" type="hidden" value={thread.id} />
                  <input name="version" type="hidden" value={thread.version} />
                  <SelectField
                    name="state"
                    label={t('crm.threadState')}
                    defaultValue={thread.state}
                    options={[
                      { value: 'open', label: t('crm.activeChat') },
                      { value: 'pending', label: t('crm.waitingChat') },
                      { value: 'closed', label: t('crm.closedChat') },
                    ]}
                  />
                  <SelectField
                    name="ownerId"
                    label={t('crm.responsible')}
                    defaultValue={thread.ownerId}
                    options={[
                      {
                        value: thread.ownerId,
                        label:
                          found.staff.find((m) => m.userId === thread.ownerId)?.name ||
                          t('crm.currentStaff'),
                      },
                      ...found.staff
                        .filter((m) => m.userId !== thread.ownerId)
                        .map((m) => ({ value: m.userId, label: m.name! })),
                    ]}
                  />
                  <Checkbox
                    name="humanOnly"
                    label={t('crm.human')}
                    defaultChecked={thread.humanOnly}
                  />
                  <SubmitButton>{t('ui.save')}</SubmitButton>
                </Form>
              </details>
            )}
            {thread.messages.map((m) => (
              <div key={m.id} className="rounded-lg border border-border p-3">
                <strong>
                  {m.direction === 'note'
                    ? t('crm.notePrivate')
                    : m.direction === 'in'
                      ? t('crm.visitor')
                      : t('crm.staffReply')}
                </strong>
                <p dir="auto" className="whitespace-pre-wrap">
                  {typeof m.content === 'object' &&
                    m.content &&
                    !Array.isArray(m.content) &&
                    m.content.type !== 'text' &&
                    m.content.type !== 'buttons' && (
                      <span className="block">
                        {m.content.type === 'voice'
                          ? t('crm.chatVoice')
                          : m.content.type === 'photo'
                            ? t('crm.chatPhoto')
                            : t('crm.chatDocument')}{' '}
                        · {t('crm.locked')}
                      </span>
                    )}
                  {z.object({ body: z.string().optional() }).parse(m.content).body}
                </p>
                {m.direction === 'out' && (
                  <small>
                    {m.status === 'sent'
                      ? t('crm.sent')
                      : m.status === 'queued'
                        ? t('crm.waitingSend')
                        : m.status === 'sending'
                          ? t('crm.sending')
                          : m.status === 'unknown'
                            ? t('crm.uncertain')
                            : t('crm.failedSend')}
                  </small>
                )}
                {edit && ['failed', 'unknown'].includes(m.status) && !thread.optedOut && (
                  <Form action={submitInbox.bind(null, business, 'resend')}>
                    <input type="hidden" name="id" value={thread.id} />
                    <input type="hidden" name="message" value={m.id} />
                    <SubmitButton>{t('crm.retrySend')}</SubmitButton>
                  </Form>
                )}
              </div>
            ))}
            {thread.humanOnly && <p>{t('agents.humanSummary')}</p>}
            {tip && (
              <section className="grid gap-3 rounded-md border border-border p-3">
                <h3>{t('agents.responder')}</h3>
                {tip.voice && (
                  <p>
                    {t('agents.voice')} · {tip.voice}
                  </p>
                )}
                {tip.question && <p>{tip.question}</p>}
                {tip.source && (
                  <>
                    <p dir="auto" className="whitespace-pre-wrap">
                      {tip.source.body}
                    </p>
                    <p>
                      {t('agents.source')} · {tip.source.source}
                    </p>
                    {tip.confirmation && (
                      <Form action={submitInbox.bind(null, business, 'orderStatus')}>
                        <input type="hidden" name="id" value={thread.id} />
                        <input type="hidden" name="message" value={tip.id} />
                        <input type="hidden" name="confirmation" value={tip.confirmation} />
                        <SubmitButton>{t('agents.sendStatus')}</SubmitButton>
                      </Form>
                    )}
                  </>
                )}
                {tip.inquiry && !tip.source && <p>{t('agents.orderHelp')}</p>}
                {tip.canAsk && (
                  <Form action={submitInbox.bind(null, business, 'analyse')}>
                    <input type="hidden" name="id" value={thread.id} />
                    <input type="hidden" name="message" value={tip.id} />
                    <SubmitButton>{t('agents.suggestReply')}</SubmitButton>
                  </Form>
                )}
                {tip.fields.length > 0 && (
                  <>
                    <h3>
                      {t('agents.recorder')} · {t('agents.source')} {tip.id.slice(-6)}
                    </h3>
                    {tip.fields.map((f, i) => (
                      <p key={i}>
                        {fieldLabels[f.key]} · {f.value} · {t('agents.confidence')} {f.confidence}%
                      </p>
                    ))}
                    {thread.contactId && (
                      <Form action={submitInbox.bind(null, business, 'record')}>
                        <input type="hidden" name="id" value={thread.id} />
                        <input type="hidden" name="message" value={tip.id} />
                        <TextField
                          label={t('agents.next')}
                          name="body"
                          defaultValue={tip.fields.find((f) => f.key === 'next')?.value ?? ''}
                          maxLength={200}
                          required
                        />
                        <SubmitButton>{t('agents.draft')}</SubmitButton>
                      </Form>
                    )}
                    <TextLink href="/app/agents">{t('agents.openQueue')}</TextLink>
                  </>
                )}
                {found.correct && !tip.inquiry && (
                  <details>
                    <summary className="min-h-control cursor-pointer">{t('agents.wrong')}</summary>
                    <Form action={submitInbox.bind(null, business, 'correct')}>
                      <input type="hidden" name="id" value={thread.id} />
                      <input type="hidden" name="message" value={tip.id} />
                      <TextArea
                        name="body"
                        required
                        maxLength={4096}
                        label={t('agents.response')}
                      />
                      <SubmitButton>{t('agents.pendingReview')}</SubmitButton>
                    </Form>
                    <TextLink href="/app/agents?tab=knowledge">{t('agents.knowledge')}</TextLink>
                  </details>
                )}
              </section>
            )}
            {thread.optedOut && <p>{t('crm.noReply')}</p>}
            {edit && (
              <Form
                key={
                  thread.id + ':' + thread.messages.filter((m) => m.direction !== 'in').at(-1)?.id
                }
                action={submitInbox.bind(null, business, 'reply')}
              >
                <input type="hidden" name="id" value={thread.id} />
                <input type="hidden" name="nonce" value={randomUUID()} />
                <Composer
                  label={t('crm.message')}
                  pick={t('crm.pickReply')}
                  replies={[
                    ...(tip?.source && !tip.inquiry
                      ? [tip.source.body]
                      : tip?.question
                        ? [tip.question]
                        : []),
                    ...thread.replies,
                  ]}
                />
                {thread.optedOut ? (
                  <input type="hidden" name="note" value="on" />
                ) : (
                  <Checkbox name="note" label={t('crm.notePrivate')} />
                )}
                <SubmitButton>
                  {thread.optedOut ? t('crm.notePrivate') : t('crm.send')}
                </SubmitButton>
              </Form>
            )}
          </section>
        )}
      </div>
    </div>
  );
}
