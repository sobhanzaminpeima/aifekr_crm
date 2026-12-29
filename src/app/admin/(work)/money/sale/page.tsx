import { read } from '@/app/admin/run';
import { Sum } from '@/app/app/settings/plan/parts';
import { BackLink } from '@/components/ui/back-link';
import { Badge } from '@/components/ui/badge';
import { Section } from '@/components/ui/card';
import { SelectField, TextField } from '@/components/ui/text-field';
import { getT } from '@/lib/i18n/server';
import { CURRENCIES, type CurrencyCode } from '@/lib/money';
import { mayPlatform } from '@/lib/platform/actions';
import { readRules } from '@/lib/platform/money';
import { requirePlatform } from '@/lib/platform/server';
import { formatNumber } from '@/lib/text/digits';
import { PageHead, planName, ProofFirst, ProvedDialog } from '../../businesses/parts/shared';
import { WorkForm } from '../../businesses/parts/work-dialog';
import { PriceFields } from '../../plans/price-fields';
import { add, retire, rules as save } from '../actions';

const HERE = '/admin/money/sale';
const DAYS = ['graceDays', 'trialDays', 'refundDays', 'noticeDays'] as const;

export default async function SalePage() {
  const staff = await requirePlatform('money.view');
  const { found } = await read(staff, readRules);
  if (!found) return null;
  const t = await getT();
  const { rules, items } = found;
  const mayEdit = mayPlatform(staff.role, 'money.rules');
  const number = (value: number) => formatNumber(value, t.locale);
  const labels = Object.fromEntries(
    Object.keys(CURRENCIES).map((code) => [
      code,
      code === 'IRR' ? t('platformBusiness.plans.toman') : code,
    ]),
  ) as Record<CurrencyCode, string>;
  return (
    <div className="grid max-w-2xl min-w-0 gap-10">
      <div className="grid gap-2">
        <BackLink href="/admin/money">{t('platformMoney.sale.back')}</BackLink>
        <PageHead title={t('platformMoney.sale.title')} />
      </div>
      <Section title={t('platformMoney.sale.items')} text={t('platformMoney.sale.itemsText')}>
        <ul className="divide-y divide-border border-y border-border">
          {items.map((item) => {
            const name = planName(t, item);
            return (
              <li key={item.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                <span className="grid min-w-0 gap-0.5">
                  <span className="font-medium wrap-anywhere">{name}</span>
                  <span className="text-sm text-secondary">
                    {item.kind === 'credit'
                      ? t('platformMoney.sale.units', { count: item.units })
                      : t('platformMoney.sale.setup')}{' '}
                    · <Sum amount={item.amount} currency={item.currency} t={t} />
                  </span>
                </span>
                {item.retiredAt ? (
                  <Badge>{t('platformMoney.sale.retired')}</Badge>
                ) : (
                  mayEdit && (
                    <ProvedDialog
                      staff={staff}
                      here={HERE}
                      variant="quiet"
                      label={t('platformMoney.sale.retire')}
                      fullLabel={`${t('platformMoney.sale.retire')}: ${name}`}
                      title={t('platformMoney.sale.retireTitle', { name })}
                      text={t('platformMoney.sale.retireText')}
                      submit={t('platformMoney.sale.retire')}
                      done={t('platformMoney.sale.retireDone')}
                      action={retire.bind(null, item.id)}
                    />
                  )
                )}
              </li>
            );
          })}
        </ul>
        {mayEdit && (
          <div>
            <ProvedDialog
              staff={staff}
              here={HERE}
              label={t('platformMoney.sale.add')}
              title={t('platformMoney.sale.add')}
              submit={t('platformMoney.sale.add')}
              done={t('platformMoney.sale.added')}
              action={add}
            >
              <SelectField
                name="kind"
                label={t('platformMoney.sale.kind')}
                options={[
                  { value: 'credit', label: t('platformMoney.sale.credit') },
                  { value: 'setup', label: t('platformMoney.sale.setup') },
                ]}
              />
              <TextField name="nameFa" label={t('platformMoney.sale.nameFa')} required />
              <TextField name="nameEn" label={t('platformMoney.sale.nameEn')} required />
              <TextField
                name="units"
                kind="number"
                label={t('platformMoney.sale.count')}
                required
              />
              <PriceFields
                labels={labels}
                texts={{
                  currency: t('platformMoney.sale.currency'),
                  amount: t('platformMoney.sale.amount'),
                  amountHint: t('platformMoney.sale.amountHint'),
                }}
              />
            </ProvedDialog>
          </div>
        )}
      </Section>
      <Section title={t('platformMoney.sale.rules')} text={t('platformMoney.sale.rulesText')}>
        {mayEdit ? (
          <ProofFirst staff={staff} here={HERE}>
            <WorkForm action={save} submit={t('ui.save')} done={t('platformMoney.sale.saved')}>
              {DAYS.map((name) => (
                <TextField
                  key={name}
                  name={name}
                  kind="number"
                  label={t(`platformMoney.sale.${name}`)}
                  defaultValue={number(rules[name])}
                  required
                />
              ))}
            </WorkForm>
          </ProofFirst>
        ) : (
          <dl className="grid gap-2">
            {DAYS.map((name) => (
              <div key={name} className="flex justify-between gap-3">
                <dt>{t(`platformMoney.sale.${name}`)}</dt>
                <dd>{number(rules[name])}</dd>
              </div>
            ))}
          </dl>
        )}
      </Section>
    </div>
  );
}
