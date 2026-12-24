import { redirect } from 'next/navigation';
import { waitingFor } from '@/app/signin/code/ask';
import { CodeForm } from '@/app/signin/code/code-form';
import { CODE_LENGTH } from '@/lib/accounts/codes';
import { getMessages, getT } from '@/lib/i18n/server';
import { formatPhone } from '@/lib/phone';
import { self } from '../../work';
import { askNewPhoneAgain, enterNewPhone } from '../actions';

export default async function NewPhoneCodePage() {
  const { userId } = await self();
  const waiting = await waitingFor({ purpose: 'new_phone', userId });
  if (!waiting) redirect('/app/account/phone');
  const { locale } = await getT();
  const messages = await getMessages();
  return (
    <div className="max-w-md">
      <CodeForm
        enter={enterNewPhone}
        again={askNewPhoneAgain}
        back="/app/account/phone"
        phone={formatPhone(waiting.phone, locale)}
        length={CODE_LENGTH}
        blocked={waiting.blocked}
        againIn={waiting.againIn}
        texts={{ ...messages.signin.codePage, enter: messages.security.newPhone.confirm }}
      />
    </div>
  );
}
