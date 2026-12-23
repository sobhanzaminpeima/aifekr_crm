import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { accounts } from '@/lib/accounts';
import { CODE_LENGTH } from '@/lib/accounts/codes';
import { insidePath, withNext } from '@/lib/accounts/redirect';
import { sentCookie } from '@/lib/http/cookies';
import { getMessages, getT } from '@/lib/i18n/server';
import { formatPhone } from '@/lib/phone';
import { CodeForm } from './code-form';

type Props = { searchParams: Promise<{ next?: string | string[] }> };

export default async function CodePage({ searchParams }: Props) {
  const next = insidePath((await searchParams).next);
  const waiting = await accounts().waiting(sentCookie((await headers()).get('cookie'), 'signin'));
  if (!waiting) redirect(withNext('/signin', next));
  const t = await getT();
  const { signin } = await getMessages();
  return (
    <CodeForm
      next={next}
      back={withNext('/signin', next)}
      phone={formatPhone(waiting.phone, t.locale)}
      length={CODE_LENGTH}
      blocked={waiting.blocked}
      againIn={waiting.againIn}
      texts={signin.codePage}
    />
  );
}
