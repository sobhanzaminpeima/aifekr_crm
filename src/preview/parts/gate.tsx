'use client';

import { PowerOff, WifiOff } from 'lucide-react';
import { useRouter } from 'next/navigation';
import type { ReactNode } from 'react';
import { Button, ButtonLink } from '@/components/ui/button';
import { LoadingState } from '@/components/ui/skeleton';
import { EmptyState, ErrorState, NoPermissionState } from '@/components/ui/states';
import { useT } from '@/lib/i18n/client';
import { words } from '@/messages/preview';
import { hrefOf } from '../view';
import { useView } from '../view-context';
import { Clock } from './text';

const LAST_SEEN = '10:12';

/** What a screen shows instead of its content, by DESIGN section 7. The menu around it stays. */
export function Gate({ children }: { children: ReactNode }) {
  const t = useT();
  const router = useRouter();
  const view = useView();
  const { state, screen, to } = view;
  const home = <ButtonLink href={to('home')}>{words.slip.toHome}</ButtonLink>;

  let instead: ReactNode;
  if (state === 'loading') instead = <LoadingState t={t} />;
  if (state === 'error') {
    const retry = () => router.replace(hrefOf({ ...view, state: 'normal' }));
    instead = (
      <ErrorState
        level={1}
        title={words.problems.title}
        text={words.problems.text}
        action={
          <Button variant="primary" onClick={retry}>
            {t('ui.retry')}
          </Button>
        }
      />
    );
  }
  if (state === 'forbidden') instead = <NoPermissionState t={t} level={1} />;
  if (state === 'off') {
    instead = (
      <div className="mx-auto grid max-w-md justify-items-center gap-3 py-10 text-center">
        <PowerOff aria-hidden className="size-8 text-muted" />
        <h1 className="text-lg">
          {words.problems.offTitle.replace('{name}', words.screens[screen])}
        </h1>
        <p className="text-sm text-secondary">{words.problems.offText}</p>
      </div>
    );
  }
  if (state === 'empty') {
    const empty = {
      home: { title: words.home.emptyTitle, text: words.home.emptyText },
      messages: {
        title: words.talks.emptyTitle,
        text: words.talks.emptyText,
        action: home,
      },
      approval: { title: words.slip.emptyTitle, text: words.slip.emptyText, action: home },
    }[screen];
    instead = <EmptyState level={1} {...empty} />;
  }
  return instead ? <div className="p-6">{instead}</div> : children;
}

/** Work goes on with the last known data; only sending has to wait. */
export function OfflineLine() {
  const { state } = useView();
  if (state !== 'offline') return null;
  const [before, after] = words.problems.offline.split('{time}');
  return (
    <p
      role="status"
      className="flex shrink-0 items-center gap-2 bg-warning-soft px-4 py-2 text-sm text-warning"
    >
      <WifiOff aria-hidden className="size-4 shrink-0" />
      <span>
        {before}
        <Clock time={LAST_SEEN} />
        {after}
      </span>
    </p>
  );
}
