import { ChevronLeft } from 'lucide-react';
import NextLink from 'next/link';
import type { ReactNode } from 'react';
import { Badge } from '@/components/ui/badge';
import { getT } from '@/lib/i18n/server';
import { people } from '@/lib/platform/people';
import { requireStaff } from '@/lib/platform/server';
import { isolateLtr } from '@/lib/text/direction';

export default async function AdminMePage() {
  const staff = await requireStaff();
  const [t, all] = await Promise.all([getT(), people().me.overview(staff)]);
  const count = (n: number) =>
    n > 0 ? t('security.account.count', { count: n }) : t('security.account.none');
  const onOff = (is: boolean) => (
    <Badge tone={is ? 'success' : 'neutral'}>
      {t(is ? 'security.account.on' : 'security.account.off')}
    </Badge>
  );
  const ways: [href: string, title: string, state: ReactNode][] = staff.isEmergency
    ? []
    : [
        ['/admin/me/password', t('security.password.title'), onOff(all.password)],
        ['/admin/me/passkeys', t('security.passkeys.title'), count(all.passkeys)],
        ['/admin/me/authenticator', t('security.authenticator.title'), onOff(all.authenticator)],
        ['/admin/me/codes', t('security.codes.title'), count(all.recoveryCodes)],
      ];
  const rows: typeof ways = [
    ...ways,
    ['/admin/me/sessions', t('security.sessions.title'), count(all.sessions)],
    [
      '/admin/me/alerts',
      t('security.news.title'),
      all.unread > 0 && (
        <Badge tone="info">{t('security.account.unread', { count: all.unread })}</Badge>
      ),
    ],
  ];
  return (
    <div className="grid max-w-2xl gap-8">
      <header className="grid gap-1">
        <h1 className="text-xl">{t('platformPeople.me.title')}</h1>
        <p className="text-sm text-secondary">
          {t('platformPeople.me.text', { login: isolateLtr(all.login) })}
        </p>
        {staff.isEmergency && <p className="text-sm">{t('platformPeople.me.emergencyText')}</p>}
      </header>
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
