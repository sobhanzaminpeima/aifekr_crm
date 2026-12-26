import { siteBrand } from '@/lib/resellers/site';
import { redirect } from 'next/navigation';
import { Step } from '@/components/shell/step';
import { insidePath, withNext } from '@/lib/accounts/redirect';
import { signedIn } from '@/lib/accounts/server';
import { getMessages, getT } from '@/lib/i18n/server';
import { security } from '@/lib/security';
import { Ways } from '../code/ways';
import { askPasskey, enterPasskey } from './actions';
import { UsePasskey } from './use-passkey';

type Props = { searchParams: Promise<{ next?: string | string[] }> };

export default async function PasskeyPage({ searchParams }: Props) {
  const next = insidePath((await searchParams).next);
  if (await signedIn()) redirect(next);
  if (!security().passkeysPossible || (await siteBrand())) redirect(withNext('/signin', next));
  const t = await getT();
  const { start, cancelled, unsupported } = (await getMessages()).security.passkeyStep;
  return (
    <Step title={t('security.passkeyStep.title')} text={t('security.passkeyStep.text')} moved>
      <UsePasskey
        ask={askPasskey}
        enter={enterPasskey.bind(null, next)}
        texts={{ start, cancelled, unsupported }}
      />
      <Ways next={next} here="passkey" />
    </Step>
  );
}
