'use client';

import { useState } from 'react';
import { Switch } from '@/components/ui/choice';
import { useAct } from '@/components/ui/use-act';
import { saveModule } from './actions';

type ModuleSwitchProps = { module: string; label: string; hint?: string; isOn: boolean };

/** Works at once. While it is being saved it shows the new state, afterwards what is saved. */
export function ModuleSwitch({ module, label, hint, isOn }: ModuleSwitchProps) {
  const { act, busy, problem } = useAct();
  const [wanted, setWanted] = useState(isOn);

  function choose(next: boolean) {
    if (busy) return;
    setWanted(next);
    act(() => saveModule({ module, isOn: next }));
  }

  return (
    <>
      <Switch
        name={module}
        label={label}
        hint={hint}
        checked={busy ? wanted : isOn}
        aria-busy={busy || undefined}
        onChange={(event) => choose(event.target.checked)}
      />
      <p role="alert" className="text-sm text-danger empty:hidden">
        {problem}
      </p>
    </>
  );
}
