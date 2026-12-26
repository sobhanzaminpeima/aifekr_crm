import { notFound } from 'next/navigation';
import { automationById } from '@/lib/automation';
import { isForPilot } from '@/lib/developer';
import { AppError } from '@/lib/errors';
import { getT } from '@/lib/i18n/server';
import { messagesOf } from '@/messages';
import { Head } from '../../../products/parts';
import { Blocked } from '../../../settings/blocked';
import { look } from '../../../settings/work';
import { edit } from '../../actions';
import { Builder } from '../../builder';
import { aroundOf, eventsFor, LIST } from '../../work';

export default async function EditAutomation({ params }: { params: Promise<{ id: string }> }) {
  if (!isForPilot()) notFound();
  const { id } = await params;
  const { why, found } = await look(async (s, member) => ({
    business: s.businessId,
    member,
    one: await automationById(s, id).catch((error: unknown) => {
      if (error instanceof AppError && error.code === 'not_found') notFound();
      throw error;
    }),
    ...(await aroundOf(s, member)),
  }));
  if (why) return <Blocked why={why} />;
  const t = await getT();
  const { business, member, one, stages, currency } = found;
  return (
    <div className="grid min-w-0 gap-6">
      <Head back={{ href: `${LIST}/${id}`, label: one.name }} title={t('automation.edit')} />
      <Builder
        key={one.version}
        action={edit.bind(null, business, { id, version: one.version })}
        isNew={false}
        texts={messagesOf[t.locale].automation}
        unit={currency === 'IRR' ? t('ui.money.toman', { amount: '' }).trim() : currency}
        events={eventsFor(t, member)}
        stages={stages}
        currency={currency}
        initial={{ name: one.name, trigger: one.trigger, steps: one.steps }}
      />
    </div>
  );
}
