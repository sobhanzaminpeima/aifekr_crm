'use client';

import { useState } from 'react';
import { Switch } from '@/components/ui/choice';
import type { FormResult } from '@/components/ui/form';
import { useAct } from '@/components/ui/use-act';

type FlipProps = {
  name: string;
  label: string;
  isOn: boolean;
  disabled?: boolean;
  hint?: string;
  action: (isOn: boolean) => Promise<FormResult>;
};

/** Works at once. While it is being saved it shows the new state, afterwards what is saved. */
export function Flip({ name, label, isOn, disabled, hint, action }: FlipProps) {
  const { act, busy, problem } = useAct();
  const [wanted, setWanted] = useState(isOn);
  return (
    <>
      <Switch
        name={name}
        label={label}
        hint={hint}
        disabled={disabled}
        checked={busy ? wanted : isOn}
        aria-busy={busy || undefined}
        onChange={({ target }) => {
          if (busy) return;
          setWanted(target.checked);
          act(async () => (await action(target.checked)).message);
        }}
      />
      <p role="alert" className="text-sm text-danger empty:hidden">
        {problem}
      </p>
    </>
  );
}
