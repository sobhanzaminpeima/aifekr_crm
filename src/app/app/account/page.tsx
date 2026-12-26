import { partnershipOf } from '@/lib/resellers/server';
import { siteBrand } from '@/lib/resellers/site';
import { ChevronLeft } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { SubmitButton } from '@/components/ui/form';
import { TextField } from '@/components/ui/text-field';
import NextLink from 'next/link';
import type { ReactNode } from 'react';
import { Ltr } from '@/components/ui/values';
import { getT } from '@/lib/i18n/server';
import { formatPhone } from '@/lib/phone';
import { security } from '@/lib/security';
import { saveName } from './actions';
import { ToastForm } from './parts/toast-form';
import { PhoneWait } from './phone/wait';
import { self } from './work';

export default async function AccountPage() {
  const person = await self();
  const { account, phoneChanges } = security();
  const [t, all, waiting, partnership] = await Promise.all([
    getT(),
    account.overview(person),
    phoneChanges.waiting(person.userId),
    // On the domain of a reseller the panel is not there.
    process.env.CRM_PARTNER_DATABASE_URL && !(await siteBrand())
      ? partnershipOf(person.userId)
      : null,
  ]);
  const count = (n: number) =>
    n > 0 ? t('security.account.count', { count: n }) : t('security.account.none');
  const onOff = (is: boolean) => (
    <Badge tone={is ? 'success' : 'neutral'}>
      {t(is ? 'security.account.on' : 'security.account.off')}
    </Badge>
  );
  const rows: [href: string, title: string, state: ReactNode][] = [
    [
      '/app/account/phone',
      t('security.phone.title'),
      all.phone ? <Ltr key="phone">{formatPhone(all.phone, t.locale)}</Ltr> : count(0),
    ],
    ['/app/account/password', t('security.password.title'), onOff(all.password)],
    ['/app/account/passkeys', t('security.passkeys.title'), count(all.passkeys)],
    ['/app/account/authenticator', t('security.authenticator.title'), onOff(all.authenticator)],
    ['/app/account/codes', t('security.codes.title'), count(all.recoveryCodes)],
    ['/app/account/sessions', t('security.sessions.title'), count(all.sessions)],
    [
      '/app/account/alerts',
      t('security.news.title'),
      all.unread > 0 && (
        <Badge tone="info">{t('security.account.unread', { count: all.unread })}</Badge>
      ),
    ],
    ...(partnership
      ? [['/partner/enter', t('partner.enter.link'), partnership.name] as [string, string, string]]
      : []),
  ];
  return (
    <div className="grid max-w-2xl gap-8">
      <header className="grid gap-1">
        <h1 className="text-xl">{t('security.account.title')}</h1>
        <p className="text-sm text-secondary">{t('security.account.text')}</p>
      </header>
      {waiting && <PhoneWait t={t} change={waiting} />}
      <ToastForm action={saveName} done={t('security.account.saved')}>
        <TextField
          name="name"
          label={t('security.account.name')}
          hint={t('security.account.nameHint')}
          defaultValue={all.name ?? ''}
          autoComplete="name"
          required
        />
        <div>
          <SubmitButton variant="secondary">{t('ui.save')}</SubmitButton>
        </div>
      </ToastForm>
      {all.passkeys === 0 && !all.authenticator && (
        <p className="rounded-md bg-warning-soft p-4 text-sm text-warning">
          {t('security.account.smsNote')}
        </p>
      )}
      <ul className="divide-y divide-border border-y border-border">
        {rows.map(([href, title, state]) => (
          <li key={href}>
            <NextLink
              href={href}
              className="flex min-h-control flex-wrap items-center gap-x-3 gap-y-1 py-3"
            >
              <span className="grow font-medium">{title}</span>
              <span className="text-sm text-secondary">{state}</span>
              <ChevronLeft aria-hidden className="size-5 text-muted ltr:-scale-x-100" />
            </NextLink>
          </li>
        ))}
      </ul>
    </div>
  );
}
