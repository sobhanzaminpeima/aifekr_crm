import { redirect } from 'next/navigation';
import { Step } from '@/components/shell/step';
import { insidePath } from '@/lib/accounts/redirect';
import { signedIn } from '@/lib/accounts/server';
import { getT } from '@/lib/i18n/server';
import { Ways } from './code/ways';
import { PhoneForm } from './phone-form';

type Props = { searchParams: Promise<{ next?: string | string[] }> };

export default async function SignInPage({ searchParams }: Props) {
  const next = insidePath((await searchParams).next);
  if (await signedIn()) redirect(next);
  const t = await getT();
  return (
    <Step title={t('signin.title')} text={t('signin.text')} moved={false}>
      <PhoneForm next={next} label={t('signin.phone')} send={t('signin.send')} />
      <Ways next={next} here="phone" />
    </Step>
  );
}
