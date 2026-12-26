'use client';

import { LogOut } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { dropAllDrafts } from '@/components/ui/draft';
import { useAct } from '@/components/ui/use-act';
import { signOut } from './actions';

export function SignOutButton({ label }: { label: string }) {
  const { act, busy, problem } = useAct();
  return (
    <>
      <Button
        variant="quiet"
        busy={busy}
        onClick={() => {
          dropAllDrafts();
          act(signOut);
        }}
      >
        <LogOut aria-hidden className="ltr:-scale-x-100" />
        {label}
      </Button>
      <p role="alert" className="text-sm text-danger empty:hidden">
        {problem}
      </p>
    </>
  );
}
