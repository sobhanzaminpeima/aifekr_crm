import { notFound } from 'next/navigation';
import { authorize } from '@/lib/access';
import { isForPilot } from '@/lib/developer';
import { getT } from '@/lib/i18n/server';
import { messagesOf } from '@/messages';
import { Head } from '../../products/parts';
import { Blocked } from '../../settings/blocked';
import { look } from '../../settings/work';
import { create } from '../actions';
import { Builder } from '../builder';
import { RECIPES, recipe } from '../recipes';
import { aroundOf, eventsFor, LIST } from '../work';

export default async function NewAutomation({
  searchParams,
}: {
  searchParams: Promise<{ from?: string }>;
}) {
  if (!isForPilot()) notFound();
  const { from } = await searchParams;
  const { why, found } = await look(async (s, member) => {
    await authorize(s, 'automation.edit');
    return { business: s.businessId, member, ...(await aroundOf(s, member)) };
  });
  if (why) return <Blocked why={why} />;
  const t = await getT();
  const { business, member, stages, currency } = found;
  const events = eventsFor(t, member);
  const name = RECIPES.find((one) => one === from) ?? 'blank';
  const content = recipe(t, name, currency);
  const isOn = events.some(({ value }) => value === content.trigger);
  return (
    <div className="grid min-w-0 gap-6">
      <Head back={{ href: LIST, label: t('automation.back') }} title={t('automation.add')} />
      <Builder
        key={name}
        action={create.bind(null, business)}
        isNew
        texts={messagesOf[t.locale].automation}
        unit={currency === 'IRR' ? t('ui.money.toman', { amount: '' }).trim() : currency}
        events={events}
        stages={stages}
        currency={currency}
        initial={{
          name: name === 'blank' ? '' : t(`automation.recipes.${name}.name`),
          ...(isOn ? content : recipe(t, 'blank', currency)),
        }}
      />
    </div>
  );
}
