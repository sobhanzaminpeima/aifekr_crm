import type { ReactNode } from 'react';
import { words } from '@/messages/preview';
import { OfflineLine } from '../parts/gate';
import { BottomPlaces, Business, BusinessLine, Places } from '../parts/places';

/** A, calm: one white page, much space, thin lines, a menu of words. */
export const FrameA = ({ children }: { children: ReactNode }) => (
  <div className="flex h-full flex-col bg-surface-1">
    <BusinessLine />
    <OfflineLine />
    <div className="flex min-h-0 grow">
      <nav
        aria-label={words.menu}
        className="hidden w-60 shrink-0 content-start gap-10 px-8 py-12 @4xl:grid"
      >
        <Business className="px-3 text-md" />
        <div>
          <Places look="text" className="grid gap-1" />
        </div>
      </nav>
      {children}
    </div>
    <BottomPlaces />
  </div>
);
