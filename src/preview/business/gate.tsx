'use client';

import { PowerOff } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { ButtonLink } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/states';
import { business } from '@/messages/preview';
import { PageBody, type PageBodyProps } from '../page-body';
import { fill } from '../parts/text';
import { hrefOf, isOn } from './names';
import { fa } from './data';
import { useBusiness } from './store';

/** A page with its title, or the state in which it is. The menu around it always stays. */
export function Page(props: PageBodyProps) {
  const { load, here, screen, trade, to } = useBusiness();
  const router = useRouter();
  if (!isOn(screen, trade)) {
    return (
      <div className="mx-auto grid max-w-md justify-items-center gap-3 py-10 text-center">
        <PowerOff aria-hidden className="size-8 text-muted" />
        <h1 className="text-lg">{fill(business.off.title, fa, { name: props.title })}</h1>
        <p className="text-sm text-secondary">{business.off.text}</p>
        <ButtonLink href={to('home')}>{business.toHome}</ButtonLink>
      </div>
    );
  }
  const state = load(() => router.replace(hrefOf({ ...here, state: 'normal' })));
  return <PageBody {...props} state={state} />;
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
