import { read } from '@/app/admin/run';
import { Boxes } from '@/app/app/staff/place-fields';
import { Badge } from '@/components/ui/badge';
import { DateField } from '@/components/ui/date/date-field';
import { EmptyState } from '@/components/ui/states';
import { TextField } from '@/components/ui/text-field';
import { Ltr } from '@/components/ui/values';
import { getT } from '@/lib/i18n/server';
import { listCoupons } from '@/lib/platform/product/coupons';
import { requirePlatform } from '@/lib/platform/server';
import { formatNumber } from '@/lib/text/digits';
import { dayIn } from '@/lib/time';
import { ADMIN_ZONE, PageHead, planName, ProvedDialog, When } from '../businesses/parts/shared';
import { addCoupon, retire } from './actions';

const HERE = '/admin/coupons';
const TONES = { open: 'success', over: 'neutral', retired: 'warning' } as const;

export default async function CouponsPage() {
  const staff = await requirePlatform('money.view');
  const { found } = await read(staff, listCoupons);
  if (!found) return null;
  const t = await getT();
  const { canEdit, rows, plans } = found;
  const add = canEdit && (
    <ProvedDialog
      staff={staff}
      here={HERE}
      variant="primary"
      label={t('platformMoney.coupons.add')}
      title={t('platformMoney.coupons.add')}
      text={t('platformMoney.coupons.addText')}
      submit={t('platformMoney.coupons.addSubmit')}
      done={t('platformMoney.coupons.added')}
      lists={['planIds']}
      action={addCoupon}
    >
      <TextField
        name="code"
        kind="code"
        label={t('platformMoney.coupons.code')}
        hint={t('platformMoney.coupons.codeHint')}
        maxLength={30}
        autoComplete="off"
        required
      />
      <TextField
        name="percent"
        kind="number"
        label={t('platformMoney.coupons.percent')}
        hint={t('platformMoney.coupons.percentHint')}
        autoComplete="off"
        required
      />
      <TextField
        name="maxUses"
        kind="number"
        label={t('platformMoney.coupons.uses')}
        hint={t('platformMoney.coupons.usesHint')}
        autoComplete="off"
        required
      />
      <DateField
        name="endDay"
        label={t('platformMoney.coupons.end')}
        zone={ADMIN_ZONE}
        min={dayIn(new Date(), ADMIN_ZONE)}
        required
      />
      <Boxes
        name="planIds"
        label={t('platformMoney.coupons.plans')}
        chosen={[]}
        options={plans.map((plan) => ({ value: plan.id, label: planName(t, plan) }))}
      />
    </ProvedDialog>
  );
  return (
    <div className="grid max-w-3xl gap-6">
      <PageHead
        title={t('platformMoney.coupons.title')}
        text={t('platformMoney.coupons.text')}
        actions={rows.length > 0 && add}
      />
      {rows.length === 0 ? (
        <EmptyState
          title={t('platformMoney.coupons.none')}
          text={t('platformMoney.coupons.noneText')}
          action={add}
        />
      ) : (
        <ul className="divide-y divide-border border-y border-border">
          {rows.map((row) => {
            const state = row.state as keyof typeof TONES;
            const title = t('platformMoney.coupons.retireOf', { code: row.code });
            return (
              <li
                key={row.id}
                className="flex flex-wrap items-center justify-between gap-3 py-4 text-sm"
              >
                <div className="grid min-w-0 gap-1">
                  <h2 className="flex flex-wrap items-center gap-2 text-md font-medium">
                    <Ltr>{row.code}</Ltr>
                    <Badge tone={TONES[state]}>{t(`platformMoney.coupons.states.${state}`)}</Badge>
                  </h2>
                  <p>
                    {t('billing.choose.cut', { count: row.percent })} ·{' '}
                    {t('platformMoney.coupons.used', {
                      used: formatNumber(row.used, t.locale),
                      most: formatNumber(row.maxUses, t.locale),
                    })}
                  </p>
                  <p className="text-secondary">
                    {row.plans.length === 0
                      ? t('platformMoney.coupons.all')
                      : new Intl.ListFormat(t.locale, { type: 'conjunction' }).format(
                          row.plans.map((plan) => planName(t, plan)),
                        )}{' '}
                    · {t('platformMoney.coupons.until')} <When at={row.endsAt} t={t} day />
                  </p>
                </div>
                {canEdit && state === 'open' && (
                  <ProvedDialog
                    staff={staff}
                    here={HERE}
                    label={t('platformMoney.coupons.retire')}
                    fullLabel={title}
                    title={title}
                    text={t('platformMoney.coupons.retireText')}
                    submit={t('platformMoney.coupons.retire')}
                    done={t('platformMoney.coupons.retireDone')}
                    action={retire.bind(null, row.id)}
                  />
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
