import { notFound } from 'next/navigation';
import { Badge } from '@/components/ui/badge';
import { ButtonLink } from '@/components/ui/button';
import { Section } from '@/components/ui/card';
import { RadioGroup } from '@/components/ui/choice';
import { Form, SubmitButton } from '@/components/ui/form';
import { MoneyField } from '@/components/ui/money-field';
import { TextArea, TextField } from '@/components/ui/text-field';
import { allows, authorize } from '@/lib/access';
import { isForDevelopers, isForPilot } from '@/lib/developer';
import { getT } from '@/lib/i18n/server';
import { percentText, taxRates } from '@/lib/shop/catalog';
import { readSetting } from '@/lib/shop/setting';
import { formatNumber } from '@/lib/text/digits';
import { changeTax } from '../../products/actions';
import { Head } from '../../products/parts';
import { Blocked } from '../blocked';
import { look } from '../work';
import { changeShop, switchBot } from './actions';

export default async function ShopSettings({
  searchParams,
}: {
  searchParams: Promise<{ done?: string }>;
}) {
  if (!isForPilot()) notFound();
  const { why, found } = await look(async (scope, { access }) => {
    await authorize(scope, 'price.change');
    return {
      business: scope.businessId,
      setting: await readSetting(scope),
      taxes: await taxRates(scope),
      bots: allows(access, 'channel.connect')
        ? await scope.tx.channelConnection.findMany({
            where: { medium: 'telegram', deletedAt: null },
            orderBy: { id: 'asc' },
            select: { id: true, label: true, shopOn: true },
          })
        : null,
    };
  });
  if (why) return <Blocked why={why} />;
  const t = await getT();
  const { business, setting, taxes, bots } = found;
  const { currency } = setting;
  const number = (value: number) => formatNumber(value, t.locale);
  return (
    <div className="grid max-w-xl gap-10">
      <div className="grid gap-4">
        <Head
          title={t('shop.setting.title')}
          done={(await searchParams).done === 'saved' ? t('shop.saved') : null}
        />
        <p className="text-sm text-secondary">{t('shop.setting.text')}</p>
      </div>
      <Form key={setting.version} action={changeShop.bind(null, business)}>
        <input type="hidden" name="version" value={setting.version} />
        <MoneyField
          name="shippingFee"
          label={t('shop.setting.shippingFee')}
          hint={t('shop.setting.shippingFeeHint')}
          currency={currency}
          defaultValue={{ amount: setting.shippingFee, currency }}
          required
        />
        <MoneyField
          name="freeShippingFrom"
          label={t('shop.setting.freeShippingFrom')}
          hint={t('shop.setting.freeShippingFromHint')}
          currency={currency}
          defaultValue={
            setting.freeShippingFrom === null
              ? undefined
              : { amount: setting.freeShippingFrom, currency }
          }
        />
        <TextField
          name="holdMinutes"
          kind="number"
          unit={t('shop.setting.minutes')}
          label={t('shop.setting.holdMinutes')}
          hint={t('shop.setting.holdMinutesHint')}
          defaultValue={number(setting.holdMinutes)}
          required
        />
        <TextField
          name="handLimit"
          kind="amount"
          unit={t('shop.percent')}
          label={t('shop.setting.handLimit')}
          hint={t('shop.setting.handLimitHint')}
          defaultValue={number(setting.handLimit / 100)}
          required
        />
        <TextField
          name="lowStock"
          kind="number"
          unit={t('shop.setting.pieces')}
          label={t('shop.setting.lowStock')}
          hint={t('shop.setting.lowStockHint')}
          defaultValue={number(setting.lowStock)}
          required
        />
        <TextArea
          name="greeting"
          label={t('shop.setting.greeting')}
          hint={t('shop.setting.greetingHint')}
          defaultValue={setting.greeting}
          rows={3}
          maxLength={500}
        />
        <div>
          <SubmitButton>{t('ui.save')}</SubmitButton>
        </div>
      </Form>
      {bots && (
        <Section title={t('shop.setting.bots')} text={t('shop.setting.botsText')}>
          {bots.length > 0 ? (
            <ul className="divide-y divide-border border-y border-border">
              {bots.map(({ id, label, shopOn }) => (
                <li key={id} className="flex flex-wrap items-center gap-3 py-2">
                  <span className="min-w-0 grow wrap-anywhere">{label}</span>
                  <Badge tone={shopOn ? 'success' : 'neutral'}>
                    {t(shopOn ? 'shop.setting.botOn' : 'shop.setting.botOff')}
                  </Badge>
                  <Form action={switchBot.bind(null, business)} className="gap-0">
                    <input type="hidden" name="id" value={id} />
                    <input type="hidden" name="isOn" value={shopOn ? 'no' : 'yes'} />
                    <SubmitButton variant="secondary">
                      {t(shopOn ? 'shop.setting.close' : 'shop.setting.open')}
                      <span className="sr-only">{label}</span>
                    </SubmitButton>
                  </Form>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-secondary">{t('shop.setting.noBot')}</p>
          )}
          <div className="flex flex-wrap gap-3">
            {bots.length === 0 && (
              <ButtonLink href="/app/inbox">{t('shop.setting.toInbox')}</ButtonLink>
            )}
            {isForDevelopers() && bots.some(({ shopOn }) => shopOn) && (
              <ButtonLink href="/app/orders/try">{t('shop.setting.try')}</ButtonLink>
            )}
          </div>
        </Section>
      )}
      <div id="taxes" className="scroll-mt-20">
        <Section title={t('shop.setting.taxes')} text={t('shop.setting.taxesText')}>
          {taxes.length > 0 && (
            <ul className="divide-y divide-border border-y border-border">
              {taxes.map(({ id, name, rate, included }) => (
                <li key={id} className="flex flex-wrap items-center gap-3 py-2">
                  <span className="min-w-0 grow wrap-anywhere">
                    {name}
                    <span className="block text-sm text-secondary">
                      {percentText(rate, t.locale)}،{' '}
                      {t(included ? 'shop.setting.taxInside' : 'shop.setting.taxAdded')}
                    </span>
                  </span>
                  <Form action={changeTax.bind(null, business, 'remove')} className="gap-1">
                    <input type="hidden" name="id" value={id} />
                    <SubmitButton variant="quiet">
                      {t('shop.remove')}
                      <span className="sr-only">{name}</span>
                    </SubmitButton>
                  </Form>
                </li>
              ))}
            </ul>
          )}
          <Form key={taxes.length} action={changeTax.bind(null, business, 'add')}>
            <TextField
              name="name"
              label={t('shop.setting.taxName')}
              required
              maxLength={60}
              autoComplete="off"
            />
            <TextField
              name="rate"
              kind="amount"
              unit={t('shop.percent')}
              label={t('shop.setting.taxRate')}
              required
              autoComplete="off"
            />
            <RadioGroup
              name="included"
              required
              label={t('shop.setting.taxIncluded')}
              defaultValue="yes"
              options={[
                { value: 'yes', label: t('shop.setting.taxInside') },
                { value: 'no', label: t('shop.setting.taxAdded') },
              ]}
            />
            <div>
              <SubmitButton variant="secondary">{t('shop.setting.taxAdd')}</SubmitButton>
            </div>
          </Form>
        </Section>
      </div>
    </div>
  );
}
