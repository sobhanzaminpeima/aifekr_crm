'use server';

import type { PublicKeyCredentialCreationOptionsJSON } from '@simplewebauthn/server';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import type { FormResult } from '@/components/ui/form';
import { waitText } from '@/app/signin/code/arrive';
import { passwordProblem } from '@/app/admin/signin/password-problem';
import { readForm } from '@/lib/http/read-form';
import { getT } from '@/lib/i18n/server';
import { people } from '@/lib/platform/people';
import type { SetupResult } from '@/lib/platform/people/setup';
import { STEP_SECONDS } from '@/lib/platform/people/steps';
import { requireOpenDoor } from '@/lib/platform/server';
import { addressOf, browserOf, cookieOf, keepSession, keepStep } from '../flow';

const passwordForm = z.strictObject({
  login: z.string().max(200),
  password: z.string().max(1000),
  again: z.string().max(1000),
});
const codeForm = z.strictObject({ code: z.string().max(100) });
type Done = FormResult & { codes?: string[] };

const over = async (): Promise<FormResult> => ({
  message: (await getT())('platformPeople.setup.overText'),
});

/**
 * The value stands behind the # of the link, so no server and no log has ever seen it. From here on
 * it is in a cookie.
 */
export async function beginSetup(token: string): Promise<string | void> {
  await requireOpenDoor();
  const { visitWait, view } = people().setup;
  const seconds = await visitWait(await addressOf());
  if (seconds > 0) return waitText(seconds);
  if (typeof token !== 'string' || !(await view(token, ''))) return (await over()).message;
  await keepStep('admin-setup', token, STEP_SECONDS.setup);
  redirect('/admin/signin/setup');
}

export async function saveSetupPassword(data: FormData): Promise<FormResult> {
  await requireOpenDoor();
  const t = await getT();
  // The name is in the form only for the password manager.
  const { password, again } = readForm(passwordForm, data);
  if (password !== again) return { errors: { again: t('security.password.different') } };
  const result = await people().setup.setPassword(await cookieOf('admin-setup'), password);
  if (result.kind === 'saved') redirect('/admin/signin/setup');
  return result.kind === 'over' ? over() : passwordProblem(t, result);
}

/** The answer is the only place where the codes can be read. */
async function finished(result: SetupResult): Promise<Done> {
  const t = await getT();
  switch (result.kind) {
    case 'over':
      return over();
    case 'busy':
      return { message: t('security.busy') };
    case 'not_a_code':
      return { errors: { code: t('security.authenticator.notACode') } };
    case 'wrong':
      return { errors: { code: t('security.authenticator.wrong') } };
  }
  await keepSession(result, 'admin-setup');
  return { codes: result.codes };
}

export async function finishWithApp(data: FormData): Promise<Done> {
  await requireOpenDoor();
  return finished(
    await people().setup.withAuthenticator({
      token: await cookieOf('admin-setup'),
      code: readForm(codeForm, data).code,
      browser: await browserOf(),
    }),
  );
}

export async function askSetupPasskey(): Promise<
  FormResult & { options?: PublicKeyCredentialCreationOptionsJSON }
> {
  await requireOpenDoor();
  const asked = await people().setup.askPasskey(await cookieOf('admin-setup'));
  if (!asked) return over();
  await keepStep('admin-passkey', asked.step, STEP_SECONDS.passkey_add);
  return { options: asked.options };
}

export async function finishWithPasskey(answer: unknown): Promise<Done> {
  await requireOpenDoor();
  const t = await getT();
  const result = await people().setup.withPasskey({
    token: await cookieOf('admin-setup'),
    step: await cookieOf('admin-passkey'),
    answer,
    name: t('platformPeople.setup.passkeyName'),
    browser: await browserOf(),
  });
  if (result.kind === 'wrong') return { message: t('security.passkeys.failed') };
  return finished(result);
}
