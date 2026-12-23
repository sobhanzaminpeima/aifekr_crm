import type { ReactNode } from 'react';
import { words } from '@/messages/preview';
import { OfflineLine } from '../parts/gate';
import { BottomPlaces, Business, BusinessLine, Places } from '../parts/places';

/** B, conversation first: a messenger. Columns up to the edges, a narrow rail, lists that are dense. */
export const FrameB = ({ children }: { children: ReactNode }) => (
  <div className="flex h-full flex-col bg-surface-1">
    <BusinessLine />
    <OfflineLine />
    <div className="flex min-h-0 grow">
      <nav
        aria-label={words.menu}
        className="hidden w-28 shrink-0 content-start gap-6 border-e border-border p-2 pt-4 @4xl:grid"
      >
        <Business className="text-center text-sm" />
        <div>
          <Places look="stack" className="grid gap-1" />
        </div>
      </nav>
      {children}
    </div>
    <BottomPlaces />
  </div>
);
