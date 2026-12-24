import { redirect } from 'next/navigation';
import { waitingFor } from '@/app/signin/code/ask';
import { CodeForm } from '@/app/signin/code/code-form';
import { CODE_LENGTH } from '@/lib/accounts/codes';
import { withNext } from '@/lib/accounts/redirect';
import { getMessages, getT } from '@/lib/i18n/server';
import { maskPhone } from '@/lib/phone';
import { self } from '../../work';
import { askProofCodeAgain, enterProofCode } from '../actions';
import { afterProof } from '../next';

type Props = { searchParams: Promise<{ next?: string | string[] }> };

export default async function ProofCodePage({ searchParams }: Props) {
  const next = afterProof((await searchParams).next);
  const { userId } = await self();
  const back = withNext('/app/account/prove', next);
  const waiting = await waitingFor({ purpose: 'prove_again', userId });
  if (!waiting) redirect(back);
  const { locale } = await getT();
  const { signin, security } = await getMessages();
  const { confirm, otherWay } = security.prove;
  return (
    <div className="max-w-md">
      <CodeForm
        enter={enterProofCode.bind(null, next)}
        again={askProofCodeAgain.bind(null, next)}
        back={back}
        phone={maskPhone(waiting.phone, locale)}
        length={CODE_LENGTH}
        blocked={waiting.blocked}
        againIn={waiting.againIn}
        texts={{ ...signin.codePage, enter: confirm, otherPhone: otherWay }}
      />
    </div>
  );
}
