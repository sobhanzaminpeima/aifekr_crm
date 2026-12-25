import { randomUUID } from 'node:crypto';
import { notFound } from 'next/navigation';
import { z } from 'zod';
import { TextLink } from '@/components/ui/button';
import { Form, SubmitButton } from '@/components/ui/form';
import { SelectField, TextField } from '@/components/ui/text-field';
import { Checkbox } from '@/components/ui/choice';
import { getT } from '@/lib/i18n/server';
import { allows } from '@/lib/access';
import { isForDevelopers } from '@/lib/developer';
import { connections, conversations } from '@/lib/channels/receipts';
import { readThread } from '@/lib/channels/delivery';
import { look } from '../settings/work';
import { Blocked } from '../settings/blocked';
import { submitInbox } from './actions';
import { Poll } from './poll';
export default async function Inbox({
  searchParams,
}: {
  searchParams: Promise<{ id?: string; channel?: string }>;
}) {
  if (!isForDevelopers()) notFound();
  const t = await getT(),
    q = await searchParams;
  const { why, found } = await look(async (s, { access }) => {
    const rows = await conversations(s);
    const selected = rows.find((r) => r.id === q.id);
    const manage = allows(access, 'channel.connect');
    return {
      rows,
      thread: selected ? await readThread(s, selected.id) : null,
      business: s.businessId,
      edit: allows(access, 'conversation.reply'),
      channels: manage ? await connections(s) : [],
      branches: manage
        ? await s.tx.branch.findMany({
            where: { deletedAt: null },
            select: { id: true, name: true },
          })
        : [],
    };
  });
  if (why) return <Blocked why={why} />;
  const { business, rows, thread, branches, channels, edit } = found;
  const title = (name: string) =>
    name.length === 43 ? t('crm.visitor') + ' ' + name.slice(-5) : name;
  return (
    <div className="grid min-w-0 max-w-4xl gap-5 wrap-anywhere">
      <Poll />
      <h1 className="text-xl">{t('crm.inbox')}</h1>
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
                      process.env.CRM_APP_URL +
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
                {edit && m.status === 'failed' && !thread.optedOut && (
                  <Form action={submitInbox.bind(null, business, 'resend')}>
                    <input type="hidden" name="id" value={thread.id} />
                    <input type="hidden" name="message" value={m.id} />
                    <SubmitButton>{t('crm.retrySend')}</SubmitButton>
                  </Form>
                )}
              </div>
            ))}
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
                <TextField name="body" label={t('crm.message')} required maxLength={4096} />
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
