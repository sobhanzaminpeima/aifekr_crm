'use client';

import { Button, type ButtonVariant } from '@/components/ui/button';
import type { FormResult } from '@/components/ui/form';
import { useAct } from '@/components/ui/use-act';

type ActButtonProps = {
  action: () => Promise<FormResult>;
  variant?: ButtonVariant;
  label: string;
  fullLabel?: string;
};

/** A button that does one thing at once, and says when it did not work. */
export function ActButton({ action, variant, label, fullLabel }: ActButtonProps) {
  const { act, busy, problem } = useAct();
  return (
    <div className="grid justify-items-start gap-2">
      <Button
        variant={variant}
        busy={busy}
        aria-label={fullLabel}
        onClick={() => act(async () => (await action()).message)}
      >
        {label}
      </Button>
      <p role="alert" className="text-sm text-danger empty:hidden">
        {problem}
      </p>
    </div>
  );
}
