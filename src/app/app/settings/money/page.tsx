import { notFound } from 'next/navigation';
import { Badge } from '@/components/ui/badge';
import { ButtonLink } from '@/components/ui/button';
import { Section } from '@/components/ui/card';
import { Form, SubmitButton } from '@/components/ui/form';
import { TextArea, TextField } from '@/components/ui/text-field';
import { withNext } from '@/lib/accounts/redirect';
import { isForPilot } from '@/lib/developer';
import { getT } from '@/lib/i18n/server';
import { paymentAccount } from '@/lib/invoices/account';
import { readMoneySetting } from '@/lib/invoices/setting';
import { zarinpalMode } from '@/lib/payment/zarinpal';
import { formatNumber } from '@/lib/text/digits';
import { isolateLtr } from '@/lib/text/direction';
import { one, PartyFields, type Query } from '../../invoices/parts';
import { Head } from '../../products/parts';
import { Blocked } from '../blocked';
import { look } from '../work';
import { changeMoney, connectAccount, disconnectAccount } from './actions';

const DONE = {
  saved: 'invoice.saved',
  connected: 'invoice.setting.connected',
  kept: 'invoice.setting.kept',
  removed: 'invoice.setting.removed',
} as const;
const TONES = { works: 'success', new: 'warning', refused: 'danger' } as const;
const statusOf = (text: string) =>
  Object.hasOwn(TONES, text) ? (text as keyof typeof TONES) : 'new';

export default async function MoneySettings({ searchParams }: { searchParams: Query }) {
  if (!isForPilot()) notFound();
  const { why, found } = await look(async (scope, { person }) => ({
    business: scope.businessId,
    setting: await readMoneySetting(scope),
    ...(await paymentAccount(scope)),
    isProved: person.provedNow,
  }));
  if (why) return <Blocked why={why} />;
  const t = await getT();
  const done = one((await searchParams).done);
  const { business, setting, account, isPossible, isProved } = found;
  const mode = zarinpalMode(process.env);
  const days = (name: 'quoteDays' | 'dueDays' | 'linkDays' | 'remindDays', hint?: string) => (
    <TextField
      name={name}
      kind="number"
      unit={t('invoice.setting.days')}
      label={t(`invoice.setting.${name}`)}
      hint={hint}
      defaultValue={formatNumber(setting[name], t.locale)}
      required
    />
  );
  return (
    <div className="grid max-w-xl gap-10">
      <div className="grid gap-4">
        <Head
          title={t('invoice.setting.title')}
          done={Object.hasOwn(DONE, done) ? t(DONE[done as keyof typeof DONE]) : null}
        />
        <p className="text-sm text-secondary">{t('invoice.setting.text')}</p>
      </div>
      <Form key={setting.version} action={changeMoney.bind(null, business)} className="gap-8">
        <input type="hidden" name="version" value={setting.version} />
        <Section title={t('invoice.setting.seller')}>
          <PartyFields
            party={{ ...setting, name: setting.sellerName }}
            t={t}
            nameLabel={t('invoice.setting.sellerName')}
            nameHint={t('invoice.setting.sellerHint')}
          />
          <TextArea
            name="footer"
            label={t('invoice.setting.footer')}
            hint={t('invoice.setting.footerHint')}
            defaultValue={setting.footer}
            rows={2}
            maxLength={500}
          />
        </Section>
        <div className="grid items-start gap-5 sm:grid-cols-2">
          {days('quoteDays')}
          {days('dueDays')}
          {days('linkDays', t('invoice.setting.linkHint'))}
          {days('remindDays')}
        </div>
        <div>
          <SubmitButton>{t('ui.save')}</SubmitButton>
        </div>
      </Form>
      <Section
        title={t('invoice.setting.gateway')}
        text={isPossible ? t('invoice.setting.gatewayText') : undefined}
      >
        {!isPossible ? (
          <p className="text-secondary">{t('invoice.setting.region')}</p>
        ) : (
          <>
            {mode !== 'live' && (
              <p className="rounded-md bg-warning-soft px-4 py-3 text-sm">
                {t(mode === 'sandbox' ? 'invoice.setting.sandbox' : 'invoice.setting.off')}
              </p>
            )}
            {account && (
              <p className="flex flex-wrap items-center gap-3">
                {t('invoice.setting.ends', { hint: isolateLtr(account.hint) })}
                <Badge tone={TONES[statusOf(account.status)]}>
                  {t(`invoice.setting.status.${statusOf(account.status)}`)}
                </Badge>
              </p>
            )}
            {isProved ? (
              <>
                <Form key={account?.id} action={connectAccount.bind(null, business)}>
                  <TextField
                    name="merchant"
                    kind="code"
                    label={t('invoice.setting.merchant')}
                    hint={t('invoice.setting.merchantHint')}
                    required
                    maxLength={60}
                    autoComplete="off"
                    spellCheck={false}
                  />
                  <div>
                    <SubmitButton>{t('invoice.setting.connect')}</SubmitButton>
                  </div>
                </Form>
                {account && (
                  <Form action={disconnectAccount.bind(null, business)} className="gap-1">
                    <div>
                      <SubmitButton variant="danger">{t('invoice.setting.remove')}</SubmitButton>
                    </div>
                  </Form>
                )}
              </>
            ) : (
              <div className="grid justify-items-start gap-3">
                <p>{t('invoice.setting.prove')}</p>
                <ButtonLink href={withNext('/app/account/prove', '/app/settings/money')}>
                  {t('invoice.setting.proveGo')}
                </ButtonLink>
              </div>
            )}
          </>
        )}
      </Section>
    </div>
  );
}
