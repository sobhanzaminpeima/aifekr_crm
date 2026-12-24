'use client';

import type { ReactNode } from 'react';
import { words } from '@/messages/preview';
import { OfflineLine } from '../parts/gate';
import { BottomPlaces, Business, BusinessLine, Places } from '../parts/places';
import { TeamMenu } from './team';

/** C, lively: the team has its own place in the menu, on every screen. */
export const FrameC = ({ children }: { children: ReactNode }) => (
  <div className="flex h-full flex-col bg-surface-0">
    <BusinessLine />
    <OfflineLine />
    <div className="flex min-h-0 grow">
      <nav
        aria-label={words.menu}
        className="hidden w-64 shrink-0 content-start gap-6 overflow-y-auto border-e border-border bg-surface-1 p-4 @4xl:grid"
      >
        <Business className="px-3 text-md" />
        <div>
          <Places look="row" className="grid gap-1" />
        </div>
        <section className="grid gap-2">
          <h2 className="px-3 text-sm text-secondary">{words.team.title}</h2>
          <TeamMenu />
        </section>
      </nav>
      {children}
    </div>
    <BottomPlaces />
  </div>
);
