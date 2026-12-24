import { one } from '@/app/app/support-access/work';
import { GivenFields } from '@/app/app/support-access/fields';
import { PageHead } from '@/app/app/staff/parts';
import { read } from '@/app/admin/run';
import { Button, TextLink } from '@/components/ui/button';
import { Form, SubmitButton } from '@/components/ui/form';
import { EmptyState } from '@/components/ui/states';
import { TextArea, TextField } from '@/components/ui/text-field';
import { getT } from '@/lib/i18n/server';
import type { Translate } from '@/lib/i18n/translate';
import { requirePlatform } from '@/lib/platform/server';
import { businessesToHelp, businessToHelp } from '@/lib/platform/support';
import { HOURS } from '@/lib/support/access';
import { ask } from '../actions';

const HERE = '/admin/support/new';
type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

/** First the business, then the reason, the time and the permission. */
export default async function AskSupportPage({ searchParams }: Props) {
  const staff = await requirePlatform('support.request');
  const [t, query] = await Promise.all([getT(), searchParams]);
  const [id, typed] = [one(query, 'business'), one(query, 'search') ?? ''];
  const chosen = id ? (await read(staff, (scope) => businessToHelp(scope, id))).found : null;
  return (
    <div className="grid max-w-2xl gap-6">
      <PageHead
        title={t('platformSupport.ask.title')}
        text={t('platformSupport.ask.text')}
        back={{ href: '/admin/support', label: t('platformSupport.ask.back') }}
      />
      {chosen ? (
        <>
          <p className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <strong className="wrap-anywhere">
              {t('platformSupport.ask.chosen', { name: chosen.name })}
            </strong>
            <TextLink href={HERE}>{t('platformSupport.ask.change')}</TextLink>
          </p>
          <AskForm t={t} businessId={chosen.id} />
        </>
      ) : (
        <>
          <form method="get" action={HERE} role="search" className="grid items-end gap-3 sm:flex">
            <div className="grow">
              <TextField
                name="search"
                label={t('platformSupport.ask.search')}
                defaultValue={typed}
                maxLength={100}
                required
              />
            </div>
            <Button type="submit">{t('platformSupport.ask.find')}</Button>
          </form>
          {typed && (
            <Found t={t} rows={(await read(staff, (s) => businessesToHelp(s, typed))).found} />
          )}
        </>
      )}
    </div>
  );
}

type FoundProps = { t: Translate; rows: { id: string; name: string }[] | null };
function Found({ t, rows }: FoundProps) {
  if (!rows?.length) {
    return (
      <EmptyState
        title={t('platformSupport.ask.noneTitle')}
        text={t('platformSupport.ask.noneText')}
      />
    );
  }
  return (
    <section className="grid gap-2">
      <h2 className="text-md font-bold">{t('platformSupport.ask.results')}</h2>
      <ul className="grid gap-1">
        {rows.map(({ id, name }) => (
          <li key={id}>
            <TextLink
              href={`${HERE}?business=${id}`}
              aria-label={t('platformSupport.ask.choose', { name })}
            >
              <bdi className="wrap-anywhere">{name}</bdi>
            </TextLink>
          </li>
        ))}
      </ul>
    </section>
  );
}

const AskForm = ({ t, businessId }: { t: Translate; businessId: string }) => (
  <Form action={ask.bind(null, businessId)}>
    <TextArea
      name="reason"
      label={t('platformSupport.ask.reason')}
      hint={t('platformSupport.ask.reasonHint')}
      maxLength={500}
      rows={3}
      required
    />
    <GivenFields
      hours="4"
      options={{
        hours: HOURS.map((hours) => ({
          value: String(hours),
          label: t('support.hours', { count: hours }),
        })),
        scopes: (['read', 'write'] as const).map((scope) => ({
          value: scope,
          label: t(`support.scopes.${scope}`),
          detail: t(`platformSupport.ask.${scope}Text`),
        })),
      }}
      texts={{ hours: t('platformSupport.ask.hours'), scope: t('platformSupport.ask.scope') }}
    />
    <div>
      <SubmitButton>{t('platformSupport.ask.send')}</SubmitButton>
    </div>
  </Form>
);
