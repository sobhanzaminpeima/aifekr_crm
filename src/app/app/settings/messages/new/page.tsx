import { randomUUID } from 'node:crypto';
import { TalkForm } from '@/components/talk/talk-form';
import { talkTexts } from '@/components/talk/thread';
import { BackLink } from '@/components/ui/back-link';
import { TextField } from '@/components/ui/text-field';
import { getT } from '@/lib/i18n/server';
import { providerOf } from '@/lib/resellers/provider';
import { startReading } from '@/lib/staff/work';
import { Blocked } from '../../blocked';
import { MESSAGES } from '../../provider/work';
import { look } from '../../work';
import { write } from '../actions';

export default async function NewSupportMessagePage() {
  const { why, found } = await look(async (s) => {
    await startReading(s, 'subscription.view');
    return { business: s.businessId, provider: await providerOf(s) };
  });
  if (why) return <Blocked why={why} />;
  const t = await getT();
  const { business, provider } = found;
  return (
    <div className="grid max-w-prose gap-6">
      <BackLink href={MESSAGES}>{t('provider.messages.title')}</BackLink>
      <header className="grid gap-1">
        <h1 className="text-xl">{t('provider.messages.write')}</h1>
        <p className="text-secondary">
          {provider ? t('provider.by', { name: provider.name }) : t('provider.direct')}
        </p>
      </header>
      <TalkForm action={write.bind(null, business)} texts={talkTexts(t)}>
        <input type="hidden" name="id" value={randomUUID()} />
        <TextField name="subject" label={t('talk.subject')} maxLength={100} required />
      </TalkForm>
    </div>
  );
}
