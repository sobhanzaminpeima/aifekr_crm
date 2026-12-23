'use client';

import { useRouter } from 'next/navigation';
import { Form, SubmitButton } from '@/components/ui/form';
import { TextField } from '@/components/ui/text-field';
import { useToast } from '@/components/ui/toast';
import type { Messages } from '@/messages';
import type { Shape } from '@/messages/shape';
import { sendInvitation } from '../actions';
import { PlaceFields, withLists, type PlaceOptions, type PlaceTexts } from '../place-fields';

type InviteFormProps = {
  draft: string;
  texts: Shape<Messages['staff']>['invite'];
  place: PlaceTexts;
  options: PlaceOptions;
};

export function InviteForm({ draft, texts, place, options }: InviteFormProps) {
  const router = useRouter();
  const toast = useToast();
  return (
    <Form
      className="max-w-lg"
      draft={draft}
      action={(data) => sendInvitation(withLists(data, 'branches'))}
      onDone={() => {
        toast({ text: texts.done });
        router.push('/app/staff');
      }}
    >
      <TextField name="name" label={texts.name} autoComplete="off" maxLength={100} required />
      <TextField name="phone" kind="phone" label={texts.phone} autoComplete="off" required />
      <PlaceFields texts={place} options={options} />
      <div>
        <SubmitButton>{texts.send}</SubmitButton>
      </div>
    </Form>
  );
}
