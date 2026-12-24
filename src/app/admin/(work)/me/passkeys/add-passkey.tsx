'use client';

import { registerPasskey, type RegisterTexts } from '@/app/admin/signin/parts/register-passkey';
import { ToastForm } from '@/app/app/account/parts/toast-form';
import { Card } from '@/components/ui/card';
import { SubmitButton, type FormResult } from '@/components/ui/form';
import { TextField } from '@/components/ui/text-field';
import { addOwnPasskey, askOwnPasskey } from './actions';

type Texts = RegisterTexts &
  Record<'add' | 'addText' | 'name' | 'make' | 'added' | 'nameProblem', string>;

export function AddPasskey({ texts }: { texts: Texts }) {
  async function add(data: FormData): Promise<FormResult> {
    const name = String(data.get('name') ?? '').trim();
    // Before the device asks, or a passkey would stay in it that we do not know.
    if (!name || [...name].length > 60) return { errors: { name: texts.nameProblem } };
    const made = await registerPasskey(askOwnPasskey, texts);
    return 'problem' in made ? { message: made.problem } : addOwnPasskey(name, made.answer);
  }
  return (
    <Card className="grid gap-4">
      <div className="grid gap-1">
        <h2 className="text-lg">{texts.add}</h2>
        <p className="text-sm text-secondary">{texts.addText}</p>
      </div>
      <ToastForm action={add} done={texts.added} clear>
        <TextField name="name" label={texts.name} autoComplete="off" required />
        <div>
          <SubmitButton>{texts.make}</SubmitButton>
        </div>
      </ToastForm>
    </Card>
  );
}
