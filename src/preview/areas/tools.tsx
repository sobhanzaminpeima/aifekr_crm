'use client';

import { usePathname, useRouter } from 'next/navigation';
import { areas } from '@/messages/preview';
import { ThemeButton } from '../theme';
import { ToolBar } from '../tool-bar';
import { hrefOf, PLACE_NAMES, PLACES, type Place } from './names';
import { usePlace } from './use-place';

const text = areas.tools;

/** Another page or another state. `theme`: the frame around has no switch of its own. */
export function AreaTools({ theme }: { theme?: boolean }) {
  const router = useRouter();
  const path = usePathname();
  const { place, state } = usePlace();
  return (
    <ToolBar
      {...text}
      choices={[
        {
          label: text.place,
          value: place,
          options: PLACE_NAMES.map((value) => ({ value, label: areas.places[value] })),
          onChange: (value) => router.push(hrefOf(value as Place)),
        },
        {
          label: text.state,
          value: state,
          options: PLACES[place].states.map((value) => ({ value, label: areas.states[value] })),
          onChange: (value) => router.replace(value === 'normal' ? path : `${path}?state=${value}`),
        },
      ]}
    >
      {theme && (
        <ThemeButton className="grid size-control shrink-0 place-items-center rounded-sm" />
      )}
    </ToolBar>
  );
}
