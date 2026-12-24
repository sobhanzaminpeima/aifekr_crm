import { redirect } from 'next/navigation';
import { CODE_LENGTH } from '@/lib/accounts/codes';
import { getMessages, getT } from '@/lib/i18n/server';
import { formatPhone } from '@/lib/phone';
import { security } from '@/lib/security';
import { cookieOf } from '../../code/arrive';
import { waitingFor } from '../../code/ask';
import { CodeForm } from '../../code/code-form';
import { askNewNumberAgain, enterNewNumber } from '../actions';

export default async function NewNumberCodePage() {
  const userId = await security().recovery.personOf(await cookieOf('recover'));
  if (!userId) redirect('/signin/recover');
  const waiting = await waitingFor({ purpose: 'new_phone', userId });
  if (!waiting) redirect('/signin/recover/number');
  const { locale } = await getT();
  const messages = await getMessages();
  return (
    <CodeForm
      enter={enterNewNumber}
      again={askNewNumberAgain}
      back="/signin/recover/number"
      phone={formatPhone(waiting.phone, locale)}
      length={CODE_LENGTH}
      blocked={waiting.blocked}
      againIn={waiting.againIn}
      texts={{ ...messages.signin.codePage, enter: messages.security.newPhone.confirm }}
    />
  );
}
