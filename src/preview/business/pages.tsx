'use client';

import { AgentPage, Agents } from './agents';
import { Approvals } from './approvals';
import { Channels } from './channels';
import { Customer } from './customer';
import { Customers } from './customers';
import type { AgentId } from './data';
import { Home } from './home';
import { Messages } from './messages';
import { NewOrder } from './order-new';
import { OrderPage, Orders } from './orders';
import { Pipeline } from './pipeline';
import { Products } from './products';
import { Report } from './report';
import { Staff } from './staff';
import { useBusiness } from './store';

/** The page of the address. Another industry or state starts it anew. */
export function BusinessPage() {
  const { screen, id, trade, state } = useBusiness();
  const key = `${trade} ${state} ${screen}`;
  switch (screen) {
    case 'home':
      return <Home key={key} />;
    case 'messages':
      return <Messages key={key} />;
    case 'approvals':
      return <Approvals key={key} />;
    case 'customers':
      return id ? <Customer key={`${key} ${id}`} id={id} /> : <Customers key={key} />;
    case 'pipeline':
      return <Pipeline key={key} />;
    case 'orders':
      if (id === 'new') return <NewOrder key={key} />;
      return id ? <OrderPage key={`${key} ${id}`} code={id} /> : <Orders key={key} />;
    case 'products':
      return <Products key={key} />;
    case 'agents':
      return id ? <AgentPage key={`${key} ${id}`} id={id as AgentId} /> : <Agents key={key} />;
    case 'staff':
      return <Staff key={key} />;
    case 'report':
      return <Report key={key} />;
    case 'channels':
      return <Channels key={key} />;
  }
}
