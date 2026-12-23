'use client';

import { createContext, useContext, useState, type ReactNode } from 'react';
import type { Money } from '@/lib/money';
import { usePlace } from '../use-place';
import {
  startLimits,
  startModels,
  startProviders,
  startRoutes,
  type AlertId,
  type LimitId,
  type ProviderRow,
  type Task,
} from './data';
import type { Provider, Region, Route, Stage } from './policy';

function useAdminState() {
  const { state } = usePlace();
  const [handled, setHandled] = useState<readonly AlertId[]>([]);
  const [providers, setProviders] = useState(startProviders);
  const [models, setModels] = useState(startModels);
  const [routes, setRoutes] = useState(startRoutes);
  const [limits, setLimits] = useState(startLimits);

  const changeProvider = (id: string, more: Partial<ProviderRow>) =>
    setProviders((all) => all.map((one) => (one.id === id ? { ...one, ...more } : one)));
  const setRoute = (region: Region, task: Task, route: Route & { before?: Route }) =>
    setRoutes((all) => {
      const { seconds, cost } = all[region][task];
      return { ...all, [region]: { ...all[region], [task]: { seconds, cost, ...route } } };
    });

  return {
    handled,
    handle: (id: AlertId) => setHandled((all) => [...all, id]),
    reopen: (id: AlertId) => setHandled((all) => all.filter((one) => one !== id)),
    providers:
      state === 'down'
        ? providers.map((one) =>
            one.id === 'own' ? { ...one, condition: 'broken' as const } : one,
          )
        : providers,
    addProvider: (one: ProviderRow) => setProviders((all) => [...all, one]),
    permit: ({ id, regions }: Provider, region: Region, source: string) =>
      changeProvider(id, { regions: { ...regions, [region]: source } }),
    changeProvider,
    models,
    moveModel: (id: string, stage: Stage) =>
      setModels((all) => all.map((one) => (one.id === id ? { ...one, stage } : one))),
    routes,
    /** A new route starts with a part of the work and remembers the old one. */
    changeRoute: (region: Region, task: Task, route: Route) => {
      const { main, spare } = routes[region][task];
      setRoute(region, task, { ...route, before: { main, spare } });
    },
    finishRoute: (region: Region, task: Task) => {
      const { main, spare } = routes[region][task];
      setRoute(region, task, { main, spare });
    },
    undoRoute: (region: Region, task: Task) => {
      const { before } = routes[region][task];
      if (before) setRoute(region, task, before);
    },
    limits,
    changeLimit: (id: LimitId, limit: Money) =>
      setLimits((all) => ({ ...all, [id]: { ...all[id], limit } })),
  };
}

const AdminContext = createContext<ReturnType<typeof useAdminState> | null>(null);

/** What the visitor has changed in the administration. Only in the memory of the browser. */
export const AdminProvider = ({ children }: { children: ReactNode }) => (
  <AdminContext value={useAdminState()}>{children}</AdminContext>
);

export function useAdmin() {
  const value = useContext(AdminContext);
  if (!value) throw new Error('useAdmin() needs AdminProvider');
  return value;
}
