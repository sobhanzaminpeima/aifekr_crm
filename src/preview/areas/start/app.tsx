'use client';

import type { ReactNode } from 'react';
import { StartFrame } from '@/components/shell/start-frame';
import { WithState } from '@/components/ui/with-state';
import { useT } from '@/lib/i18n/client';
import type { Theme } from '@/lib/preferences';
import { start } from '@/messages/preview';
import { AreaTools } from '../tools';
import { usePlace } from '../use-place';

export function StartApp({ theme, children }: { theme: Theme; children: ReactNode }) {
  const t = useT();
  const { place, state, load } = usePlace();
  return (
    <StartFrame
      brand={start.brand}
      theme={theme}
      banner={<AreaTools />}
      languages={t.locale !== 'fa'}
    >
      {load === 'ready' ? (
        // Another state starts again, with its own first step.
        <div key={`${place}-${state}`} className="grid gap-8">
          {children}
          <p className="border-t border-border pt-4 text-sm text-secondary">{start.sample}</p>
        </div>
      ) : (
        <>
          <h1 className="pb-6 text-2xl">
            {place === 'signin' ? start.signin.title : start.setup.name.title}
          </h1>
          <WithState t={t} state={load}>
            {null}
          </WithState>
        </>
      )}
    </StartFrame>
  );
}
