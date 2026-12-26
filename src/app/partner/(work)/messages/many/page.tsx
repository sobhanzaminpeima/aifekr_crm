import { one, type Query } from '@/app/admin/(work)/businesses/pages';
import { PageHead } from '@/app/admin/(work)/businesses/parts/shared';
import { WorkForm } from '@/app/admin/(work)/businesses/parts/work-dialog';
import { BackLink } from '@/components/ui/back-link';
import { Button, ButtonLink } from '@/components/ui/button';
import { SelectField, TextArea, TextField } from '@/components/ui/text-field';
import { requireSignedIn } from '@/lib/accounts/server';
import { getT } from '@/lib/i18n/server';
import { audienceOf } from '@/lib/resellers/messages';
import { mayPartner } from '@/lib/resellers/roles';
import { requirePanel } from '@/lib/resellers/server';
import { read, provePage } from '../../../run';
import { sendMany } from '../../actions';
import { Missing } from '../../parts';

const STATES = ['trial', 'active', 'past_due', 'ended'] as const;

export default async function ManyPage({ searchParams }: { searchParams: Query }) {
  const wanted = one((await searchParams).state);
  const state = STATES.find((name) => name === wanted) ?? '';
  const to = await read(async (s) =>
    mayPartner(s.me.role, 'mailing.send') ? audienceOf(s, state) : null,
  );
  if (!to) return <Missing />;
  const { provedNow } = await requireSignedIn();
  const t = await getT();
  const id = await requirePanel().newId();
  const here = `/partner/messages/many${state && `?state=${state}`}`;
  return (
    <div className="grid max-w-prose gap-6">
      <BackLink href="/partner/messages">{t('partner.messages.title')}</BackLink>
      <PageHead title={t('partner.messages.many')} text={t('partner.messages.manyText')} />
      <form className="flex flex-wrap items-end gap-3">
        <div className="min-w-0 grow">
          <SelectField
            name="state"
            label={t('partner.messages.whom')}
            defaultValue={state}
            placeholder={t('partner.messages.allOpen')}
            options={STATES.map((value) => ({ value, label: t(`partner.states.${value}`) }))}
            required
          />
        </div>
        <Button type="submit">{t('partner.messages.look')}</Button>
      </form>
      <div className="grid gap-1">
        <p className="font-medium">{t('partner.messages.total', { count: to.length })}</p>
        {to.length > 0 && (
          <p className="text-sm text-secondary wrap-anywhere">
            {t('partner.messages.sample', {
              names: new Intl.ListFormat(t.locale, { type: 'unit' }).format(
                to.slice(0, 5).map(({ name }) => name),
              ),
            })}
          </p>
        )}
      </div>
      {to.length > 0 &&
        (provedNow ? (
          <WorkForm
            action={sendMany}
            submit={t('partner.messages.send')}
            done={t('partner.messages.sent')}
          >
            <input type="hidden" name="id" value={id} />
            <input type="hidden" name="subscription" value={state} />
            <TextField name="title" label={t('talk.subject')} maxLength={100} required />
            <TextArea name="text" label={t('talk.text')} rows={6} maxLength={4000} required />
            <TextField
              name="typed"
              kind="number"
              label={t('partner.messages.typed')}
              autoComplete="off"
              required
            />
          </WorkForm>
        ) : (
          <div className="grid justify-items-start gap-3">
            <p className="text-sm text-secondary">{t('partner.proof.text')}</p>
            <ButtonLink href={provePage(here)}>{t('partner.proof.go')}</ButtonLink>
          </div>
        ))}
    </div>
  );
}
