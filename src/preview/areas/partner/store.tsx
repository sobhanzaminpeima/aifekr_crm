'use client';

import { createContext, useContext, useState, type ReactNode } from 'react';
import { compare, money } from '@/lib/money';
import { addDays } from '@/lib/time';
import { partner } from '@/messages/preview';
import { TODAY } from '../../business/data';
import { usePlace } from '../use-place';
import {
  CREDIT,
  manyClients,
  PARTNER_COLOUR,
  priceOf,
  renewalOf,
  startClients,
  startEntries,
  withBalance,
  type Client,
  type Plan,
} from './data';

const MONTH = 30;
const TRIAL = 14;

function usePartnerState() {
  const { state } = usePlace();
  const [colour, setColour] = useState<string>(PARTNER_COLOUR);
  const [added, setAdded] = useState<readonly Client[]>([]);
  const [renewed, setRenewed] = useState<Readonly<Record<string, number>>>({});
  const [charges, setCharges] = useState<typeof startEntries>([]);

  const base = state === 'busy' ? manyClients : state === 'empty' ? [] : startClients;
  const clients: Client[] = [...added, ...base].map((one) => {
    const months = renewed[one.id];
    return months
      ? { ...one, standing: 'active', renews: addDays(one.renews, months * MONTH) }
      : one;
  });
  const entries = withBalance([...(state === 'empty' ? [] : startEntries), ...charges]);
  const debt = entries.at(-1)?.balance ?? money(0n, 'IRR');

  return {
    colour,
    setColour,
    clients,
    entries,
    debt,
    owing: state === 'owing',
    addClient(name: string, plan: Plan) {
      setAdded((all) => [
        {
          id: `new-${all.length}`,
          name,
          plan,
          standing: 'trial',
          renews: addDays(TODAY, TRIAL),
          active: 0,
          messages: 0,
          fresh: true,
        },
        ...all,
      ]);
    },
    /** One more month at the price of the reseller. Refuses what the credit does not cover. */
    renew(client: Client): string | undefined {
      const price = priceOf(client.plan);
      if (compare(money(debt.amount + price.amount, 'IRR'), CREDIT) > 0) {
        return partner.home.noCredit;
      }
      setRenewed((all) => ({ ...all, [client.id]: (all[client.id] ?? 0) + 1 }));
      setCharges((all) => [
        ...all,
        {
          id: `charge-${all.length}`,
          day: partner.home.account.today,
          what: renewalOf(client),
          amount: price,
        },
      ]);
    },
  };
}

const PartnerContext = createContext<ReturnType<typeof usePartnerState> | null>(null);

export const PartnerProvider = ({ children }: { children: ReactNode }) => (
  <PartnerContext value={usePartnerState()}>{children}</PartnerContext>
);

export function usePartner() {
  const value = useContext(PartnerContext);
  if (!value) throw new Error('usePartner() needs PartnerProvider');
  return value;
}
