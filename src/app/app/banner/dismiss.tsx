'use client';

import { Button } from '@/components/ui/button';
import { useAct } from '@/components/ui/use-act';
import { readAnnouncement } from './announcement-actions';

/** Takes the line away for this person. */
export function Dismiss({
  id,
  label,
  fullLabel,
}: {
  id: string;
  label: string;
  fullLabel: string;
}) {
  const { act, busy, problem } = useAct();
  return (
    <div>
      <Button
        variant="quiet"
        busy={busy}
        aria-label={fullLabel}
        onClick={() => act(() => readAnnouncement(id))}
      >
        {label}
      </Button>
      <p role="alert" className="text-sm text-danger empty:hidden">
        {problem}
      </p>
    </div>
  );
}
