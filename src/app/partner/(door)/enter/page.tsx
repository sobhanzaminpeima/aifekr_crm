import { redirect } from 'next/navigation';
import { Step } from '@/components/shell/step';
import { ButtonLink } from '@/components/ui/button';
import { Form, SubmitButton } from '@/components/ui/form';
import { requireSignedIn } from '@/lib/accounts/server';
import { getT } from '@/lib/i18n/server';
import { partnershipOf } from '@/lib/resellers/server';
import { security } from '@/lib/security';
import { enter } from '../actions';

type Props = { searchParams: Promise<{ weak?: string | string[] }> };

export default async function EnterPage({ searchParams }: Props) {
  const person = await requireSignedIn();
  const partnership = await partnershipOf(person.userId);
  if (!partnership) redirect('/partner/apply');
  const t = await getT();
  const { status, name } = partnership;
  if (status === 'applied')
    return (
      <Step
        moved
        title={t('partner.enter.waitingTitle')}
        text={t('partner.enter.waitingText', { name })}
      />
    );
  if (status === 'refused')
    return (
      <Step
        moved
        title={t('partner.enter.overTitle')}
        text={t('partner.enter.overText', { name })}
      />
    );
  const { passkey, authenticator } = await security().prove.ways(person);
  if ((!passkey && !authenticator) || (await searchParams).weak === '1')
    return (
      <Step moved title={t('partner.enter.needsTitle')} text={t('partner.enter.needsText')}>
        <div className="flex flex-wrap gap-3">
          <ButtonLink variant="primary" href="/app/account">
            {t('partner.enter.needsGo')}
          </ButtonLink>
          {passkey || authenticator ? <Go label={t('partner.enter.go')} /> : null}
        </div>
      </Step>
    );
  return (
    <Step moved title={t('partner.enter.title')} text={t('partner.enter.text')}>
      <Go label={t('partner.enter.go')} />
    </Step>
  );
}

const Go = ({ label }: { label: string }) => (
  <Form action={enter}>
    <div>
      <SubmitButton>{label}</SubmitButton>
    </div>
  </Form>
);
