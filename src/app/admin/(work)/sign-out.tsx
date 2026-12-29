'use client';

import { LogOut } from 'lucide-react';
import { unstable_rethrow } from 'next/navigation';
import { useTransition } from 'react';
import { dropAllDrafts } from '@/components/ui/draft';
import { IconButton } from '@/components/ui/icon-button';
import { useToast } from '@/components/ui/toast';
import { useT } from '@/lib/i18n/client';
import { signOutOfAdmin } from './actions';

export function SignOutOfAdmin({ label }: { label: string }) {
  const t = useT();
  const toast = useToast();
  const [busy, start] = useTransition();
  const leave = () =>
    start(async () => {
      dropAllDrafts();
      try {
        await signOutOfAdmin();
      } catch (error) {
        unstable_rethrow(error); // the redirect
        toast({ text: t('ui.form.failed') });
      }
    });
  return (
    <IconButton
      label={label}
      busy={busy}
      onClick={leave}
      icon={<LogOut aria-hidden className="ltr:-scale-x-100" />}
    />
  );
}
