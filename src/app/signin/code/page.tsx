import { redirect } from 'next/navigation';
import { CODE_LENGTH } from '@/lib/accounts/codes';
import { insidePath, withNext } from '@/lib/accounts/redirect';
import { getMessages, getT } from '@/lib/i18n/server';
import { formatPhone } from '@/lib/phone';
import { askAgain, enterCode } from '../actions';
import { waitingFor } from './ask';
import { CodeForm } from './code-form';

type Props = { searchParams: Promise<{ next?: string | string[] }> };

export default async function CodePage({ searchParams }: Props) {
  const next = insidePath((await searchParams).next);
  const waiting = await waitingFor();
  if (!waiting) redirect(withNext('/signin', next));
  const t = await getT();
  const { signin } = await getMessages();
  return (
    <CodeForm
      enter={enterCode.bind(null, next)}
      again={askAgain.bind(null, next)}
      back={withNext('/signin', next)}
      phone={formatPhone(waiting.phone, t.locale)}
      length={CODE_LENGTH}
      blocked={waiting.blocked}
      againIn={waiting.againIn}
      texts={signin.codePage}
    />
  );
}
