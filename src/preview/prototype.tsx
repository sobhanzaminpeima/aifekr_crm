'use client';

import { useSearchParams } from 'next/navigation';
import { cx } from '@/components/ui/cx';
import { ApprovalA } from './a/approval';
import { FrameA } from './a/frame';
import { HomeA } from './a/home';
import { MessagesA } from './a/messages';
import { ApprovalB } from './b/approval';
import { FrameB } from './b/frame';
import { HomeB } from './b/home';
import { MessagesB } from './b/messages';
import { PreviewBar } from './bar';
import { ApprovalC } from './c/approval';
import { FrameC } from './c/frame';
import { HomeC } from './c/home';
import { MessagesC } from './c/messages';
import { Gate } from './parts/gate';
import { isOneOf, statesOf, type Direction, type Screen, type View } from './view';
import { useView, ViewProvider } from './view-context';

const frames = { a: FrameA, b: FrameB, c: FrameC };
const pages = {
  a: { home: HomeA, messages: MessagesA, approval: ApprovalA },
  b: { home: HomeB, messages: MessagesB, approval: ApprovalB },
  c: { home: HomeC, messages: MessagesC, approval: ApprovalC },
};

/** One screen of one direction. It adapts to its box, so the same works in a small picture of it. */
export function Mock({ picture }: { picture?: boolean }) {
  const { direction, screen } = useView();
  const Frame = frames[direction];
  const Page = pages[direction][screen];
  const Main = picture ? 'div' : 'main';
  return (
    <div className="@container h-full">
      <Frame>
        <Main
          id={picture ? undefined : 'content'}
          tabIndex={-1}
          className="relative min-w-0 grow scroll-pb-28 overflow-y-auto text-md outline-none @4xl:text-sm"
        >
          <Gate>
            <Page />
          </Gate>
        </Main>
      </Frame>
    </div>
  );
}

export function Prototype({ direction, screen }: { direction: Direction; screen: Screen }) {
  const query = useSearchParams();
  const state = query.get('state');
  const view: View = {
    direction,
    screen,
    state: isOneOf(statesOf(screen), state) ? state : 'normal',
    size: query.get('size') === 'phone' ? 'phone' : 'window',
    talk: query.get('talk') ?? undefined,
    slip: query.get('slip') ?? undefined,
  };
  return (
    <ViewProvider view={view}>
      <div className="flex h-dvh flex-col">
        <PreviewBar />
        <div
          className={cx(
            'min-h-0 grow',
            view.size === 'phone' &&
              'sm:mx-auto sm:my-4 sm:max-h-185 sm:w-90 sm:overflow-hidden sm:rounded-lg sm:border sm:border-field-border',
          )}
        >
          <Mock />
        </div>
      </div>
    </ViewProvider>
  );
}
