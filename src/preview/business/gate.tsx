'use client';

import { PowerOff } from 'lucide-react';
import { useRouter } from 'next/navigation';
import type { ReactNode } from 'react';
import { ButtonLink } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { EmptyState } from '@/components/ui/states';
import { WithState } from '@/components/ui/with-state';
import { useT } from '@/lib/i18n/client';
import { business } from '@/messages/preview';
import { fill } from '../parts/text';
import { hrefOf, isOn } from './names';
import { fa } from './data';
import { useBusiness } from './store';

type PageProps = {
  title: string;
  /** One line below the title. */
  text?: ReactNode;
  actions?: ReactNode;
  /** The page shows its own title, for example the name of a customer. */
  ownTitle?: boolean;
  /** Shapes in the size of the content. */
  loading?: ReactNode;
  empty?: { title: string; text: string; action?: ReactNode } | false;
  children: ReactNode;
};

const shapes = (
  <>
    <Skeleton className="h-6 w-1/3" />
    {[1, 2, 3, 4].map((row) => (
      <Skeleton key={row} className="h-14 w-full" />
    ))}
  </>
);

/** A page with its title, or the state in which it is. The menu around it always stays. */
export function Page(props: PageProps) {
  const { title, text, actions, ownTitle, loading = shapes, empty, children } = props;
  const t = useT();
  const { load, here, screen, trade, to } = useBusiness();
  const router = useRouter();
  const state = load(() => router.replace(hrefOf({ ...here, state: 'normal' })));

  if (!isOn(screen, trade)) {
    return (
      <div className="mx-auto grid max-w-md justify-items-center gap-3 py-10 text-center">
        <PowerOff aria-hidden className="size-8 text-muted" />
        <h1 className="text-lg">{fill(business.off.title, fa, { name: title })}</h1>
        <p className="text-sm text-secondary">{business.off.text}</p>
        <ButtonLink href={to('home')}>{business.toHome}</ButtonLink>
      </div>
    );
  }
  const ready = state === 'ready';
  return (
    <div className="grid min-w-0 gap-6">
      {!(ownTitle && ready && !empty) && (
        <header className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
          <div className="grid min-w-0 gap-1">
            <h1 className="text-xl lg:text-2xl">{title}</h1>
            {ready && !empty && text && <div className="max-w-prose text-secondary">{text}</div>}
          </div>
          {ready && !empty && actions && <div className="flex flex-wrap gap-2">{actions}</div>}
        </header>
      )}
      <WithState t={t} state={state} loading={loading} empty={empty}>
        {children}
      </WithState>
    </div>
  );
}

/** For an address with an id that does not exist here. */
export function Missing({ back, label }: { back: string; label: string }) {
  return (
    <EmptyState
      level={1}
      {...business.missing}
      action={<ButtonLink href={back}>{label}</ButtonLink>}
    />
  );
}
