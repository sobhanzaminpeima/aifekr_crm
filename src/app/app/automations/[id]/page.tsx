import { notFound } from 'next/navigation';
import { AskFirst } from '@/app/app/account/parts/ask-first';
import { ActButton } from '@/app/app/account/parts/act-button';
import { Badge, type BadgeTone } from '@/components/ui/badge';
import { ButtonLink } from '@/components/ui/button';
import { Section } from '@/components/ui/card';
import { DateText } from '@/components/ui/values';
import { automationById } from '@/lib/automation';
import { logOf } from '@/lib/automation/schema';
import { isForPilot } from '@/lib/developer';
import { AppError } from '@/lib/errors';
import { getT } from '@/lib/i18n/server';
import { formatNumber } from '@/lib/text/digits';
import { summary } from '../../invoices/parts';
import { Head } from '../../products/parts';
import { Blocked } from '../../settings/blocked';
import { look } from '../../settings/work';
import { remove, restore, tryIt, turn } from '../actions';
import { kindOf, Place } from '../flow';
import { StateBadge } from '../state-badge';
import { eventOf, plainName, reasonText, stepText } from '../words';
import { aroundOf, LIST } from '../work';

const TONES: Record<string, BadgeTone> = { done: 'success', failed: 'danger', stopped: 'warning' };

export default async function Automation({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ done?: string; run?: string }>;
}) {
  if (!isForPilot()) notFound();
  const { id } = await params;
  const { done, run: shown } = await searchParams;
  const { why, found } = await look(async (s, member) => ({
    business: s.businessId,
    one: await automationById(s, id).catch((error: unknown) => {
      if (error instanceof AppError && error.code === 'not_found') notFound();
      throw error;
    }),
    ...(await aroundOf(s, member)),
  }));
  if (why) return <Blocked why={why} />;
  const t = await getT();
  const { business, one, place } = found;
  const { name, status, version, steps } = one;
  const known = { id, version };
  const number = (value: number) => formatNumber(value, t.locale);
  const time = (value: Date) => (
    <DateText value={value} zone={place.zone} calendar={place.calendar} withTime t={t} />
  );
  const isOn = status === 'on';
  return (
    <div className="grid max-w-4xl min-w-0 gap-8">
      <Head
        back={{ href: LIST, label: t('automation.back') }}
        title={name}
        done={done === 'saved' ? t('invoice.saved') : null}
      >
        <ButtonLink href={`${LIST}/${id}/edit`}>{t('automation.edit')}</ButtonLink>
        <ActButton
          variant={isOn ? 'secondary' : 'primary'}
          label={t(isOn ? 'automation.off' : 'automation.on')}
          action={turn.bind(null, business, known, !isOn)}
        />
      </Head>
      <div className="grid gap-2">
        <div>
          <StateBadge status={status} t={t} />
        </div>
        {status === 'stopped' && one.stopReason && (
          <p className="max-w-prose rounded-md bg-warning-soft px-4 py-3 text-sm text-warning">
            {t(`automation.stopReasons.${one.stopReason as 'loop'}`)}
          </p>
        )}
        {one.runner && (
          <p className="text-sm text-secondary">{t('automation.runner', { name: one.runner })}</p>
        )}
      </div>
      <section aria-label={t('automation.builder.title')}>
        <ol>
          <Place kind="start" label={t('automation.builder.start')}>
            <p>
              {t('automation.when')} {eventOf(t, one.trigger)}
            </p>
          </Place>
          {steps.map((step, index) => (
            <Place
              key={index}
              kind={kindOf(step.do)}
              label={t('automation.builder.step', { number: number(index + 1) })}
              stops={step.do === 'if' ? t('automation.builder.stops') : undefined}
            >
              <p className="wrap-anywhere">{stepText(t, step, found)}</p>
            </Place>
          ))}
          <Place kind="end" label={t('automation.builder.end')} last />
        </ol>
      </section>
      <div className="grid gap-2 border-t border-border pt-6">
        <ActButton label={t('automation.test')} action={tryIt.bind(null, business, id)} />
        <p className="text-sm text-secondary">{t('automation.testHint')}</p>
      </div>
      <div id="runs" className="scroll-mt-6">
        <Section title={t('automation.runs.title')}>
          {one.runs.length === 0 ? (
            <p className="text-secondary">{t('automation.runs.none')}</p>
          ) : (
            <ul className="divide-y divide-border border-y border-border">
              {one.runs.map((run) => {
                const log = logOf(run.log);
                const isNow = run.round === one.round;
                return (
                  <li key={run.id}>
                    <details open={run.id === shown}>
                      <summary className="flex min-h-control cursor-pointer flex-wrap items-center gap-x-3 gap-y-1 py-3 text-sm">
                        <Badge tone={TONES[run.state]}>
                          {t(`automation.runs.states.${run.state as 'done'}`)}
                        </Badge>
                        {run.isTest && <span>{t('automation.runs.test')}</span>}
                        <span className="text-secondary">{time(run.createdAt)}</span>
                        <span className="text-secondary">
                          {t('automation.runs.round', { round: number(run.round) })}
                        </span>
                      </summary>
                      <div className="grid gap-2 pb-4 text-sm">
                        {log.length > 0 && (
                          <ol className="grid gap-1">
                            {log.map((line, index) => {
                              const step = isNow ? steps[line.step] : undefined;
                              return (
                                <li key={index} className="wrap-anywhere">
                                  {number(line.step + 1)}.{' '}
                                  {step ? stepText(t, step, found) : plainName(t, line.do)} —{' '}
                                  <strong>{t(`automation.runs.what.${line.what}`)}</strong>
                                </li>
                              );
                            })}
                          </ol>
                        )}
                        {run.reason && (
                          <p className="text-secondary">{reasonText(t, run.reason)}</p>
                        )}
                      </div>
                    </details>
                  </li>
                );
              })}
            </ul>
          )}
        </Section>
      </div>
      <details>
        <summary className={summary}>{t('automation.versions.title')}</summary>
        <ul className="divide-y divide-border border-y border-border">
          {one.versions.map(({ round, createdAt, trigger }) => (
            <li key={round} className="flex flex-wrap items-center justify-between gap-3 py-3">
              <p className="grid gap-0.5 text-sm">
                <span>
                  {t('automation.runs.round', { round: number(round) })} · {eventOf(t, trigger)}
                </span>
                <span className="text-secondary">{time(createdAt)}</span>
              </p>
              {round === one.round ? (
                <span className="text-sm text-secondary">{t('automation.versions.now')}</span>
              ) : (
                <ActButton
                  variant="quiet"
                  label={t('automation.versions.restore')}
                  fullLabel={t('automation.versions.restoreOf', { round: number(round) })}
                  action={restore.bind(null, business, known, round)}
                />
              )}
            </li>
          ))}
        </ul>
      </details>
      <div className="border-t border-border pt-4">
        <AskFirst
          label={t('automation.remove')}
          title={t('automation.removeTitle', { name })}
          text={t('automation.removeText')}
          done={t('automation.removed')}
          action={remove.bind(null, business, known)}
        />
      </div>
    </div>
  );
}
