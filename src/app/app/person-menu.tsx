'use client';

import { ArrowLeftRight, CircleUserRound, LogOut } from 'lucide-react';
import { signOut } from '@/app/signin/actions';
import { dropAllDrafts } from '@/components/ui/draft';
import { IconButton } from '@/components/ui/icon-button';
import { Menu } from '@/components/ui/menu';
import { useToast } from '@/components/ui/toast';
import { useT } from '@/lib/i18n/client';
import { unstable_rethrow } from 'next/navigation';
import { useTransition, type ReactNode } from 'react';

type PersonMenuProps = {
  label: string;
  /** A dot at the button. The label says it in words. */
  hasNews: boolean;
  /** The places of the own account. */
  account: { href: string; label: string; icon: ReactNode }[];
  change: string;
  leave: string;
};

export function PersonMenu({ label, hasNews, account, change, leave }: PersonMenuProps) {
  const t = useT();
  const toast = useToast();
  const [busy, start] = useTransition();
  const leaveNow = () =>
    start(async () => {
      dropAllDrafts();
      try {
        await signOut();
      } catch (error) {
        unstable_rethrow(error); // the redirect to the sign-in
        toast({ text: t('ui.form.failed') });
      }
    });
  return (
    <Menu
      trigger={
        <IconButton
          label={label}
          busy={busy}
          icon={
            <span className="relative inline-flex">
              <CircleUserRound aria-hidden />
              {hasNews && (
                <span
                  aria-hidden
                  className="absolute -end-0.5 -top-0.5 size-2.5 rounded-full bg-danger ring-2 ring-surface-1"
                />
              )}
            </span>
          }
        />
      }
      items={[
        ...account,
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
