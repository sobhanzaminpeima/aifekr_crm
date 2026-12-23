'use client';

import { createContext, useContext, type ReactNode } from 'react';
import { hrefOf, type Screen, type View } from './view';

const ViewContext = createContext<View | null>(null);

export const ViewProvider = ({ view, children }: { view: View; children: ReactNode }) => (
  <ViewContext value={view}>{children}</ViewContext>
);

export function useView() {
  const view = useContext(ViewContext);
  if (!view) throw new Error('useView() needs ViewProvider');
  return {
    ...view,
    /** The address of another place in the same direction, state and size. */
    to: (screen: Screen, chosen: { talk?: string; slip?: string } = {}) =>
      hrefOf({ ...view, talk: undefined, slip: undefined, ...chosen, screen }),
  };
}
