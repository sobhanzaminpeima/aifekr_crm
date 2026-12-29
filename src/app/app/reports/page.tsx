import { notFound } from 'next/navigation';
import { AskFirst } from '@/app/app/account/parts/ask-first';
import { Badge } from '@/components/ui/badge';
import { TextLink } from '@/components/ui/button';
import { Section } from '@/components/ui/card';
import { Form, SubmitButton } from '@/components/ui/form';
import { TextField } from '@/components/ui/text-field';
import { accessOf, allows } from '@/lib/access';
import { isForPilot } from '@/lib/developer';
import { AppError } from '@/lib/errors';
import { getT } from '@/lib/i18n/server';
import { READY, savedReports, type ReadyName, type Spec } from '@/lib/reports';
import { Head } from '../products/parts';
import { Blocked } from '../settings/blocked';
import { look } from '../settings/work';
import { ask, drop } from './actions';
import { Builder, choicesFor } from './builder';
import { REPORTS, titleOf, viewOf } from './work';

const NAMES = Object.keys(READY) as ReadyName[];

export default async function Reports({
  searchParams,
}: {
  searchParams: Promise<{ done?: string }>;
}) {
  if (!isForPilot()) notFound();
  const { done } = await searchParams;
  const { why, found } = await look(async (s) => {
    const choices = await choicesFor(s);
    if (choices.names.length === 0) throw new AppError('access.denied');
    return {
      business: s.businessId,
      choices,
      saved: await savedReports(s),
      seesTargets: allows(await accessOf(s), 'deal.view'),
    };
  });
  if (why) return <Blocked why={why} />;
  const t = await getT();
  const { business, choices, saved, seesTargets } = found;
  const has = ({ dataset }: Pick<Spec, 'dataset'>) => choices.names.includes(dataset);
  const ready = NAMES.filter((name) => has(READY[name]));
  const mine = saved.filter(({ spec }) => has(spec));
  return (
    <div className="grid max-w-3xl min-w-0 gap-8">
      <div className="grid gap-2">
        <Head title={t('reports.title')} done={done === 'saved' ? t('reports.save.done') : null}>
          {seesTargets && (
            <TextLink
              href={`${REPORTS}/targets`}
              className="inline-flex min-h-control items-center"
            >
              {t('reports.targets.title')}
            </TextLink>
          )}
        </Head>
        <p className="max-w-prose text-secondary">{t('reports.text')}</p>
      </div>
      <Form action={ask.bind(null, business)}>
        <TextField
          name="question"
          label={t('reports.ask')}
          hint={t('reports.askHint')}
          maxLength={300}
          required
        />
        <div>
          <SubmitButton>{t('reports.askDo')}</SubmitButton>
        </div>
      </Form>
      {mine.length > 0 && (
        <Section title={t('reports.savedTitle')}>
          <ul className="divide-y divide-border border-y border-border">
            {mine.map((one) => (
              <li key={one.id} className="flex flex-wrap items-center justify-between gap-3 py-2">
                <span className="grid min-w-0 gap-0.5">
                  <span className="flex flex-wrap items-center gap-2">
                    <TextLink
                      href={viewOf(one.spec)}
                      className="inline-flex min-h-control items-center wrap-anywhere"
                    >
                      {one.name}
                    </TextLink>
                    {one.shared && <Badge>{t('reports.save.shownTo')}</Badge>}
                  </span>
                  <span className="text-sm text-secondary">{titleOf(t, one.spec)}</span>
                </span>
                {one.mine && (
                  <AskFirst
                    label={t('reports.save.drop')}
                    fullLabel={`${t('reports.save.drop')}: ${one.name}`}
                    title={t('reports.save.dropTitle', { name: one.name })}
                    text={t('reports.save.dropText')}
                    done={t('reports.save.dropped')}
                    action={drop.bind(null, business, one.id)}
                  />
                )}
              </li>
            ))}
          </ul>
        </Section>
      )}
      <Section title={t('reports.readyTitle')}>
        <ul className="grid gap-x-8 border-t border-border sm:grid-cols-2">
          {ready.map((name) => (
            <li key={name} className="border-b border-border">
              <TextLink href={viewOf(READY[name])} className="flex min-h-control items-center py-2">
                {t(`reports.ready.${name}`)}
              </TextLink>
            </li>
          ))}
        </ul>
      </Section>
      <Section title={t('reports.form.title')}>
        <Builder t={t} choices={choices} spec={READY[ready[0]!]} />
      </Section>
    </div>
  );
}
