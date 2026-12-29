import { notFound } from 'next/navigation';
import { z } from 'zod';
import { ActButton } from '@/app/app/account/parts/act-button';
import { AskFirst } from '@/app/app/account/parts/ask-first';
import { BackLink } from '@/components/ui/back-link';
import { ButtonLink, FrameLink, TextLink } from '@/components/ui/button';
import { Section } from '@/components/ui/card';
import { Form, SubmitButton } from '@/components/ui/form';
import { TextField } from '@/components/ui/text-field';
import { DateText } from '@/components/ui/values';
import { requireProof } from '@/lib/accounts/proof';
import { requireMember } from '@/lib/accounts/server';
import { databaseNow, withTenant } from '@/lib/db';
import { isForPilot } from '@/lib/developer';
import { AppError } from '@/lib/errors';
import type { Transactions } from '@/lib/files/customer';
import { privateStore } from '@/lib/files/storage';
import { getT } from '@/lib/i18n/server';
import { COPY_DAYS } from '@/lib/pilot/archive';
import { openErasure } from '@/lib/pilot/erasure';
import { previewCopy } from '@/lib/pilot/recovery';
import { currentPlan } from '@/lib/plans/current';
import { zoneFor } from '../../deals/work';
import { Blocked } from '../../settings/blocked';
import { look } from '../../settings/work';
import { Backup } from '../backup';
import { askErasure, askExport, makeNow, restore, stopErasure } from './actions';

const HERE = '/app/pilot/data';
const contactsOf = (counts: unknown) =>
  z.object({ contact: z.number() }).safeParse(counts).data?.contact ?? 0;

/** What a restore of one copy would do. Nothing has changed until somebody says yes. */
async function planOfCopy(id: string) {
  const { businessId, person } = await requireMember();
  const run: Transactions = (fn) =>
    withTenant({ businessId, actor: { type: 'user', id: person.userId } }, fn);
  const store = privateStore();
  try {
    return { plan: await previewCopy(run, store, requireProof(person), id), problem: null };
  } catch (error) {
    if (!(error instanceof AppError)) throw error;
    return { plan: null, problem: error.code === 'copy.damaged' ? 'damaged' : 'gone' } as const;
  } finally {
    store.close();
  }
}

export default async function DataPage({
  searchParams,
}: {
  searchParams: Promise<{ copy?: string | string[] }>;
}) {
  if (!isForPilot()) notFound();
  const t = await getT();
  const { found, why } = await look(async (s, { access, person }) => {
    if (access.role !== 'owner') throw new AppError('access.denied');
    const now = await databaseNow(s.tx);
    const rows = await s.tx.businessCopy.findMany({
      where: { removedAt: null, expiresAt: { gt: now } },
      orderBy: { createdAt: 'desc' },
      take: 60,
    });
    return {
      id: s.businessId,
      name: (
        await s.tx.business.findUniqueOrThrow({
          where: { id: s.businessId },
          select: { name: true },
        })
      ).name,
      zone: await zoneFor(s),
      isProved: person.provedNow,
      hasDaily: Boolean(COPY_DAYS[(await currentPlan(s)).code]),
      copies: rows.filter(({ kind }) => kind !== 'export'),
      exports: rows.filter(({ kind }) => kind === 'export'),
      erasure: await openErasure(s),
    };
  });
  if (why) return <Blocked why={why} />;
  const { id, name, zone, isProved, hasDaily, copies, exports, erasure } = found;
  const chosen = z.uuid().safeParse((await searchParams).copy).data;
  const looked = isProved && chosen ? await planOfCopy(chosen) : null;
  const plan = looked?.plan;
  const day = (at: Date) => <DateText value={at} zone={zone} t={t} withTime />;
  return (
    <div className="grid max-w-2xl min-w-0 gap-10 wrap-anywhere">
      <header className="grid gap-2">
        <BackLink href="/app/pilot">{t('pilot.back')}</BackLink>
        <h1 className="text-xl">{t('pilot.title')}</h1>
        <p className="text-sm text-secondary">{t('pilot.text')}</p>
      </header>
      {!isProved && (
        <div className="grid justify-items-start gap-3 border-y border-border py-4">
          <p>{t('pilot.prove')}</p>
          <ButtonLink href={`/app/account/prove?next=${HERE}`} variant="primary">
            {t('pilot.proveNow')}
          </ButtonLink>
        </div>
      )}
      <Section
        title={t('pilot.copies.title')}
        text={t(hasDaily ? 'pilot.copies.text' : 'pilot.copies.noPlan')}
      >
        {looked && (
          <div className="grid gap-3 border-y border-border py-4" role="status">
            <h3 className="font-medium">{t('pilot.copies.looking')}</h3>
            {looked.problem && <p>{t(`pilot.problems.${looked.problem}`)}</p>}
            {plan && plan.restore.length + plan.add.length === 0 && (
              <p>{t('pilot.copies.nothing')}</p>
            )}
            {plan && plan.restore.length > 0 && (
              <p>{t('pilot.copies.restore', { count: plan.restore.length })}</p>
            )}
            {plan && plan.add.length > 0 && (
              <p>{t('pilot.copies.add', { count: plan.add.length })}</p>
            )}
            {plan && plan.changed > 0 && (
              <p>{t('pilot.copies.changed', { count: plan.changed })}</p>
            )}
            {plan && plan.skipped > 0 && (
              <p>{t('pilot.copies.skipped', { count: plan.skipped })}</p>
            )}
            {plan && plan.restore.length + plan.add.length > 0 && (
              <div>
                <AskFirst
                  variant="primary"
                  label={t('pilot.copies.go')}
                  title={t('pilot.copies.ask')}
                  text={t('pilot.copies.askText')}
                  done={t('pilot.copies.done')}
                  action={restore.bind(null, id, chosen!, plan.digest)}
                />
              </div>
            )}
          </div>
        )}
        {copies.length === 0 ? (
          <p className="text-sm text-secondary">{t('pilot.copies.none')}</p>
        ) : (
          <ul className="divide-y divide-border border-y border-border">
            {copies.map((copy) => (
              <li key={copy.id} className="grid gap-1 py-3 text-sm">
                <p className="font-medium">
                  {t(copy.kind === 'daily' ? 'pilot.copies.daily' : 'pilot.copies.before_restore')}{' '}
                  · {day(copy.createdAt)}
                </p>
                <p className="text-secondary">
                  {t('pilot.copies.customers', { count: contactsOf(copy.counts) })} ·{' '}
                  {t('pilot.copies.until')} <DateText value={copy.expiresAt} zone={zone} t={t} />
                </p>
                {isProved && (
                  <TextLink
                    href={`${HERE}?copy=${copy.id}`}
                    prefetch={false}
                    className="inline-flex min-h-control items-center"
                  >
                    {t('pilot.copies.look')}
                  </TextLink>
                )}
              </li>
            ))}
          </ul>
        )}
        {isProved && <ActButton action={makeNow.bind(null, id)} label={t('pilot.copies.make')} />}
      </Section>
      <Section title={t('pilot.export.title')} text={t('pilot.export.text')}>
        {exports.map((copy) => (
          <div key={copy.id} className="grid gap-1 border-y border-border py-3 text-sm">
            <p>
              {t('pilot.export.ready')} {day(copy.expiresAt)}
            </p>
            <p className="text-secondary">{t('pilot.export.warning')}</p>
            {isProved && (
              <div>
                <FrameLink href={`${HERE}/export?id=${copy.id}&business=${id}`}>
                  {t('pilot.export.get')}
                </FrameLink>
              </div>
            )}
          </div>
        ))}
        {isProved && (
          <div>
            <AskFirst
              variant="secondary"
              label={t('pilot.export.ask')}
              title={t('pilot.export.question')}
              text={t('pilot.export.warning')}
              done={t('pilot.export.asked')}
              action={askExport.bind(null, id)}
            />
          </div>
        )}
      </Section>
      {isProved && (
        <Section title={t('pilot.file.title')} text={t('agents.backupHint')}>
          <Backup
            id={id}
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
              tooLarge: t('pilot.problems.too_large'),
              limit: t('pilot.problems.limit'),
            }}
          />
        </Section>
      )}
      <Section title={t('pilot.erase.title')} text={t('pilot.erase.text')}>
        {erasure ? (
          <div className="grid gap-3 text-sm">
            <p>
              {t(erasure.status === 'approved' ? 'pilot.erase.approved' : 'pilot.erase.waits')}{' '}
              {day(erasure.readyAt)}
            </p>
            <div>
              <AskFirst
                variant="secondary"
                label={t('pilot.erase.cancel')}
                title={t('pilot.erase.cancelTitle')}
                text={t('pilot.erase.cancelText')}
                done={t('pilot.erase.cancelled')}
                action={stopErasure.bind(null, id)}
              />
            </div>
          </div>
        ) : (
          isProved && (
            <details>
              <summary className="min-h-control cursor-pointer">{t('pilot.erase.ask')}</summary>
              <div className="grid gap-4 pt-3">
                <p className="font-medium">{t('pilot.erase.askTitle', { name })}</p>
                <p className="text-sm text-secondary">{t('pilot.erase.first')}</p>
                <Form action={askErasure.bind(null, id)}>
                  <TextField
                    name="typed"
                    label={t('ui.typedConfirm.label', { expected: name })}
                    autoComplete="off"
                    required
                  />
                  <div>
                    <SubmitButton variant="danger">{t('pilot.erase.ask')}</SubmitButton>
                  </div>
                </Form>
              </div>
            </details>
          )
        )}
      </Section>
    </div>
  );
}
