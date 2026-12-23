'use client';

import { ArrowLeftRight, CircleUserRound, LogOut } from 'lucide-react';
import { signOut } from '@/app/signin/actions';
import { IconButton } from '@/components/ui/icon-button';
import { Menu } from '@/components/ui/menu';
import { useToast } from '@/components/ui/toast';
import { useT } from '@/lib/i18n/client';
import { unstable_rethrow } from 'next/navigation';
import { useTransition } from 'react';

type PersonMenuProps = { label: string; change: string; leave: string };

export function PersonMenu({ label, change, leave }: PersonMenuProps) {
  const t = useT();
  const toast = useToast();
  const [busy, start] = useTransition();
  const leaveNow = () =>
    start(async () => {
      try {
        await signOut();
      } catch (error) {
        unstable_rethrow(error); // the redirect to the sign-in
        toast({ text: t('ui.form.failed') });
      }
    });
  return (
    <Menu
      trigger={<IconButton label={label} icon={<CircleUserRound aria-hidden />} busy={busy} />}
      items={[
        { label: change, icon: <ArrowLeftRight aria-hidden />, href: '/signin/business' },
        {
          label: leave,
          icon: <LogOut aria-hidden className="ltr:-scale-x-100" />,
          onSelect: leaveNow,
        },
      ]}
    />
  );
}
