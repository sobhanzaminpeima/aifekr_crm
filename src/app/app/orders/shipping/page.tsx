import { notFound } from 'next/navigation';
import { Form, SubmitButton } from '@/components/ui/form';
import { Section } from '@/components/ui/card';
import { MoneyField } from '@/components/ui/money-field';
import { MoneyText } from '@/components/ui/values';
import { SelectField, TextField, TextArea } from '@/components/ui/text-field';
import { isForPilot } from '@/lib/developer';
import { getT } from '@/lib/i18n/server';
import { shippingSettings } from '@/lib/shop/shipping';
import { formatNumber } from '@/lib/text/digits';
import { Head } from '../../products/parts';
import { Blocked } from '../../settings/blocked';
import { look } from '../../settings/work';
import { changeZone } from './actions';

export default async function Shipping({
  searchParams,
}: {
  searchParams: Promise<{ done?: string }>;
}) {
  if (!isForPilot()) notFound();
  const { why, found } = await look(async (scope) => ({
    business: scope.businessId,
    ...(await shippingSettings(scope)),
  }));
  if (why) return <Blocked why={why} />;
  const t = await getT();
  const { business, branches, currency, zones } = found;
  const money = (amount: bigint) => <MoneyText value={{ amount, currency }} t={t} />;
  const revision = (zone: (typeof zones)[number]) => (
    <>
      <input type="hidden" name="id" value={zone.id} />
      <input type="hidden" name="version" value={zone.version} />
    </>
  );
  const form = (zone?: (typeof zones)[number]) => (
    <Form action={changeZone.bind(null, business, 'save')} key={zone?.version ?? zones.length}>
      {zone ? (
        <>
          {revision(zone)}
          <input type="hidden" name="branchId" value={zone.branchId} />
        </>
      ) : (
        <SelectField
          name="branchId"
          label={t('shop.freight.branch')}
          required
          options={branches.map((b) => ({ value: b.id, label: b.name }))}
        />
      )}
      <TextField
        name="name"
        required
        maxLength={80}
        label={t('shop.freight.name')}
        defaultValue={zone?.name}
      />
      <TextArea
        name="places"
        label={t('shop.freight.places')}
        hint={t('shop.freight.placeHint')}
        required
        rows={2}
        defaultValue={zone?.places.join('، ')}
      />
      <div className="grid gap-4 sm:grid-cols-2">
        <MoneyField
          name="fee"
          currency={currency}
          label={t('shop.setting.shippingFee')}
          required
          defaultValue={zone && { amount: zone.fee, currency }}
        />
        <MoneyField
          name="freeFrom"
          currency={currency}
          label={t('shop.freight.threshold')}
          hint={t('shop.freight.thresholdHint')}
          defaultValue={zone?.freeFrom != null ? { amount: zone.freeFrom, currency } : undefined}
        />
      </div>
      <TextField
        name="days"
        label={t('shop.freight.days')}
        kind="number"
        maxLength={3}
        required
        defaultValue={zone ? formatNumber(zone.days, t.locale) : ''}
      />
      <div>
        <SubmitButton>{t(zone ? 'ui.save' : 'shop.freight.add')}</SubmitButton>
      </div>
    </Form>
  );
  const summary = 'flex min-h-control cursor-pointer items-center font-medium text-accent';
  return (
    <div className="grid min-w-0 max-w-2xl gap-7">
      <Head
        title={t('shop.freight.zones')}
        back={{ href: '/app/orders', label: t('shop.orders.title') }}
        done={(await searchParams).done === 'saved' ? t('shop.saved') : null}
      />
      {zones.length === 0 && <p className="text-secondary">{t('shop.freight.empty')}</p>}
      {zones.map((zone) => (
        <Section
          key={zone.id + zone.version}
          title={zone.name + ' · ' + branches.find((b) => b.id === zone.branchId)?.name}
        >
          <p className="wrap-anywhere">{zone.places.join('، ')}</p>
          <p>
            {money(zone.fee)} · {t('shop.freight.eta', { days: zone.days })}
          </p>
          {zone.freeFrom !== null && (
            <p className="text-sm text-secondary">
              {t('shop.freight.threshold')} · {money(zone.freeFrom)}
            </p>
          )}
          <details>
            <summary className={summary}>{t('shop.freight.edit')}</summary>
            {form(zone)}
          </details>
          <details>
            <summary className={summary}>{t('shop.freight.archive')}</summary>
            <Form action={changeZone.bind(null, business, 'archive')}>
              {revision(zone)}
              <p>{t('shop.freight.archiveHint')}</p>
              <div>
                <SubmitButton variant="danger">{t('shop.freight.confirmArchive')}</SubmitButton>
              </div>
            </Form>
          </details>
        </Section>
      ))}
      <Section title={t('shop.freight.add')}>{form()}</Section>
    </div>
  );
}
