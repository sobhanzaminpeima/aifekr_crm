import { one, type Query } from '@/app/admin/(work)/businesses/pages';
import { PageHead } from '@/app/admin/(work)/businesses/parts/shared';
import { TalkForm } from '@/components/talk/talk-form';
import { talkTexts } from '@/components/talk/thread';
import { BackLink } from '@/components/ui/back-link';
import { SelectField, TextField } from '@/components/ui/text-field';
import { getT } from '@/lib/i18n/server';
import { authorizePartner } from '@/lib/resellers/roles';
import { requirePanel } from '@/lib/resellers/server';
import { read } from '../../../run';
import { start } from '../../actions';
import { Missing } from '../../parts';

export default async function NewTalkPage({ searchParams }: { searchParams: Query }) {
  const to = one((await searchParams).to);
  const rows = await read(async (s) => {
    authorizePartner(s, 'message.use');
    return to ? s.businesses({ limit: 200 }) : [];
  });
  if (!rows) return <Missing />;
  const t = await getT();
  const id = await requirePanel().newId();
  return (
    <div className="grid max-w-prose gap-6">
      <BackLink href="/partner/messages">{t('partner.messages.title')}</BackLink>
      <PageHead title={t('partner.messages.write')} />
      <TalkForm action={start} texts={talkTexts(t)}>
        <input type="hidden" name="id" value={id} />
        {to ? (
          <SelectField
            name="to"
            label={t('partner.messages.to')}
            defaultValue={rows.some((row) => row.id === to) ? to : ''}
            placeholder={t('partner.home.name')}
            options={rows.map((row) => ({ value: row.id, label: row.name }))}
            required
          />
        ) : (
          <p className="text-sm">
            {t('partner.messages.to')}: <strong>{t('partner.messages.us')}</strong>
          </p>
        )}
        <TextField name="subject" label={t('talk.subject')} maxLength={100} required />
      </TalkForm>
    </div>
  );
}
