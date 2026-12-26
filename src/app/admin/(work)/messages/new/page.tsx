import { read } from '@/app/admin/run';
import { TalkForm } from '@/components/talk/talk-form';
import { talkTexts } from '@/components/talk/thread';
import { BackLink } from '@/components/ui/back-link';
import { SelectField, TextField } from '@/components/ui/text-field';
import { platformDatabase } from '@/lib/db';
import { getT } from '@/lib/i18n/server';
import { receivers } from '@/lib/platform/messages';
import { requirePlatform } from '@/lib/platform/server';
import { one, type Query } from '../../businesses/pages';
import { Missing, PageHead } from '../../businesses/parts/shared';
import { start } from '../actions';

export default async function NewMessagePage({ searchParams }: { searchParams: Query }) {
  const staff = await requirePlatform('message.send');
  const params = await searchParams;
  const box = one(params.box) === 'resellers' ? 'resellers' : 'businesses';
  const { found } = await read(staff, (scope) => receivers(scope, box));
  if (!found) return <Missing />;
  const t = await getT();
  const to = found.find(({ id }) => id === one(params.to))?.id ?? '';
  const id = await platformDatabase().newId();
  return (
    <div className="grid max-w-prose gap-6">
      <BackLink href={`/admin/messages?box=${box}`}>
        {t('platformResellers.messages.title')}
      </BackLink>
      <PageHead title={t('platformResellers.messages.write')} />
      <TalkForm action={start.bind(null, box)} texts={talkTexts(t)}>
        <input type="hidden" name="id" value={id} />
        <SelectField
          name="toId"
          label={t('platformResellers.messages.target')}
          placeholder={t(`platformResellers.messages.${box}`)}
          defaultValue={to}
          options={found.map(({ id: value, name }) => ({ value, label: name }))}
          required
        />
        <TextField name="subject" label={t('talk.subject')} maxLength={100} required />
      </TalkForm>
    </div>
  );
}
