'use client';

import { usePathname, useSearchParams } from 'next/navigation';
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import type { Message } from '@/components/talk/conversation';
import type { VariantCells, VariantChange } from '@/components/products/variants';
import type { LoadState } from '@/components/ui/with-state';
import type { TimelineEntry } from '@/components/customer/timeline';
import { add, money, type Money } from '@/lib/money';
import type { ColourId, Product } from './data';
import { business } from '@/messages/preview';
import { NOW } from '../data';
import { fill } from '../parts/text';
import { UNDO_MS } from '../undo';
import { isOneOf } from '../view';
import {
  busyDeals,
  busyOrders,
  fa,
  FIRST_CODE,
  packOf,
  products,
  startDeals,
  startOrders,
  startStock,
  type Agent,
  type AgentId,
  type Order,
  type OrderLine,
  type OrderStep,
  type Person,
  type ProductId,
  type Slip,
  type StageId,
  type Talk,
} from './data';
import {
  hrefOf,
  SCREENS,
  statesOf,
  TRADES,
  type Address,
  type Screen,
  type State,
  type Trade,
} from './names';

export type Decision = { yes: boolean; edited?: string; settled: boolean };
type Reply = { id: string; text: string; at: Date; state: 'sending' | 'sent' };
export type Level = 'watch' | 'ask' | 'alone';
export type ChannelId = keyof typeof business.channels.items;
export type RoleId = keyof typeof business.staff.roles;
export type Colleague = {
  id: string;
  name: string;
  role: RoleId;
  seen: string;
  closed?: boolean;
};

const { people } = business.staff;
const startStaff: readonly Colleague[] = [
  { id: 'owner', role: 'owner', ...people.owner },
  { id: 'support', role: 'support', ...people.support },
  { id: 'seller', role: 'seller', ...people.seller },
  { id: 'stock', role: 'keeper', ...people.stock },
  { id: 'money', role: 'accountant', ...people.money },
];

export type NewProduct = Pick<Product, 'name' | 'columns'> & {
  price: Money;
  rows: readonly ColourId[];
};

type Store = {
  /** By trade and slip, the newest last. */
  decisions: Record<string, Decision | undefined>;
  replies: Record<string, readonly Reply[] | undefined>;
  mine: Record<string, boolean | undefined>;
  tasks: Record<string, boolean | undefined>;
  added: readonly (Person & { trade: Trade })[];
  notes: Record<string, Person['log'] | undefined>;
  /** The next step that a new appointment has set. */
  next: Record<string, Person['next']>;
  /** What the recorder had filled in and a person has taken back. */
  undone: readonly string[];
  /** Only the new ones. */
  orders: readonly Order[];
  steps: Record<string, OrderStep | undefined>;
  stock: Record<ProductId, VariantCells>;
  products: readonly Product[];
  /** Only what the visitor has changed. */
  channels: Partial<Record<ChannelId, boolean>>;
  stage: Record<string, StageId | undefined>;
  levels: Partial<Record<AgentId, Level>>;
  paused: Partial<Record<AgentId, boolean>>;
  staff: readonly Colleague[];
};
const start: Store = {
  decisions: {},
  replies: {},
  mine: {},
  tasks: {},
  added: [],
  notes: {},
  next: {},
  undone: [],
  orders: [],
  steps: {},
  stock: startStock,
  products,
  channels: {},
  stage: {},
  levels: {},
  paused: {},
  staff: startStaff,
};

/** Every action happens a second after the one before, so the newest is always the last. */
const SECOND = 1000;

function useStore() {
  const [store, setStore] = useState(start);
  const timers = useRef(new Map<string, ReturnType<typeof setTimeout>>());
  const count = useRef(0);
  useEffect(() => {
    const running = timers.current;
    return () => running.forEach((timer) => clearTimeout(timer));
  }, []);
  const change = (next: (now: Store) => Partial<Store>) =>
    setStore((now) => ({ ...now, ...next(now) }));
  const stop = (key: string) => clearTimeout(timers.current.get(key));
  const later = (key: string, then: () => void) => {
    stop(key);
    timers.current.set(key, setTimeout(then, UNDO_MS));
  };
  const moment = () => new Date(NOW.getTime() + ++count.current * SECOND);
  const without = <Value,>(all: Record<string, Value>, key: string) =>
    Object.fromEntries(Object.entries(all).filter(([one]) => one !== key));

  return {
    store,
    change,
    moment,
    decide(key: string, decision: Omit<Decision, 'settled'>, undo: 'seconds' | 'always' | 'never') {
      const put = (settled: boolean) =>
        change(({ decisions }) => ({
          decisions: { ...without(decisions, key), [key]: { ...decision, settled } },
        }));
      put(undo === 'never');
      if (undo === 'seconds') later(`slip ${key}`, () => put(true));
    },
    takeBack(key: string) {
      stop(`slip ${key}`);
      change(({ decisions }) => ({ decisions: without(decisions, key) }));
    },
    reply(key: string, text: string) {
      const id = `reply-${++count.current}`;
      const at = moment();
      const put = (state: Reply['state']) =>
        change(({ replies }) => {
          const others = (replies[key] ?? []).filter((one) => one.id !== id);
          return { replies: { ...replies, [key]: [...others, { id, text, at, state }] } };
        });
      put('sending');
      later(id, () => put('sent'));
    },
    /** Gives the text back, so that it can be written again. */
    takeReplyBack(key: string, id: string): string | undefined {
      stop(id);
      const found = store.replies[key]?.find((one) => one.id === id);
      change(({ replies }) => ({
        replies: { ...replies, [key]: replies[key]?.filter((one) => one.id !== id) },
      }));
      return found?.text;
    },
  };
}

const StoreContext = createContext<ReturnType<typeof useStore> | null>(null);

/** What the visitor does stays while going from page to page, and is gone with the prototype. */
export const BusinessProvider = ({ children }: { children: ReactNode }) => (
  <StoreContext value={useStore()}>{children}</StoreContext>
);

const { person: personText, products: productText } = business;
const pieceTextIn = (all: readonly Product[], { product, row, column, count }: OrderLine): string =>
  fill(productText.piece, fa, {
    product: all.find(({ id }) => id === product)!.name,
    colour: productText.colours[row],
    size: Number.isNaN(Number(column)) ? column : Number(column),
  }) + (count > 1 ? `، ${fill(business.approvals.pieces, fa, { count })}` : '');

/** The invented business of the address, together with everything that has been done in it. */
export function useBusiness() {
  const tools = useContext(StoreContext);
  if (!tools) throw new Error('useBusiness() needs BusinessProvider');
  const { store, change, moment } = tools;
  const path = usePathname().split('/');
  const query = useSearchParams();

  const wantedScreen = path[3];
  const screen: Screen = isOneOf(SCREENS, wantedScreen) ? wantedScreen : 'home';
  const id = path[4] && decodeURIComponent(path[4]);
  const wantedState = query.get('state');
  const state: State = isOneOf(statesOf(screen), wantedState) ? wantedState : 'normal';
  const wantedTrade = query.get('trade');
  const trade: Trade = isOneOf(TRADES, wantedTrade) ? wantedTrade : 'shop';
  const pack = packOf(trade, state);
  const { words } = pack;
  const key = (one: string) => `${trade} ${one}`;
  const pieceText = (line: OrderLine) => pieceTextIn(store.products, line);

  // ---- Slips
  const slips = pack.slips.map((slip) => ({ ...slip, decision: store.decisions[key(slip.id)] }));
  const waitingSlips = slips.filter(({ decision }) => !decision);
  const decidedKeys = Object.keys(store.decisions);
  const decidedSlips = slips
    .filter(({ decision }) => decision)
    .sort((one, other) => decidedKeys.indexOf(key(other.id)) - decidedKeys.indexOf(key(one.id)));

  // ---- Agents
  const agents = pack.agents.map((agent) => ({
    ...agent,
    paused: store.paused[agent.id] ?? false,
    level: store.levels[agent.id] ?? ('ask' as Level),
  }));
  const agentOf = (one: AgentId): Agent => pack.agents.find((agent) => agent.id === one)!;
  const infoOf = (one: AgentId) => ({ name: agentOf(one).name, seal: one });

  // ---- Conversations
  const sentSlips = (person: string) =>
    slips.filter((slip) => slip.person === person && slip.message && slip.decision?.yes);
  const messagesOf = (talk: Talk): Message[] => [
    ...talk.lines.map((line, index) => ({
      id: `${talk.id}-${index}`,
      from: line.from === 'agent' ? { agent: infoOf('responder') } : line.from,
      text: line.text,
      at: line.at,
    })),
    ...sentSlips(talk.id).map((slip) => ({
      id: `slip-${slip.id}`,
      from: { agent: infoOf(slip.agent) },
      text: slip.decision!.edited ?? slip.message!,
      at: NOW,
      state: slip.decision!.settled ? ('sent' as const) : undefined,
    })),
    ...(store.replies[key(talk.id)] ?? []).map((reply) => ({ ...reply, from: 'you' as const })),
  ];
  const isMine = (talk: Talk) => store.mine[key(talk.id)] ?? false;
  const turnOf = (talk: Talk): Talk['turn'] => {
    if (store.replies[key(talk.id)]?.length) return 'done';
    if (talk.turn === 'agent' && (isMine(talk) || store.paused.responder)) return 'you';
    return talk.turn;
  };
  const waitingTalks = pack.talks.filter((talk) => turnOf(talk) === 'you');

  // ---- People
  const added = store.added.filter((one) => one.trade === trade);
  const persons: Person[] = [...added, ...pack.persons].map((one) => ({
    ...one,
    next: store.next[key(one.id)] ?? one.next,
  }));
  const personOf = (one: string): Person | undefined => persons.find((person) => person.id === one);
  /** Also in the first empty day an order keeps the name of its customer. */
  const nameOf = (one: string): string => personOf(one)?.name ?? '';

  // ---- Orders and the pipeline, only of the shop
  const isShop = trade === 'shop';
  const isBusy = state === 'busy';
  const orders = [...store.orders, ...startOrders, ...(isBusy ? busyOrders : [])]
    // On the first day there are no customers, so only the orders of new ones are there.
    .filter(({ person }) => isShop && personOf(person))
    .map((order) => ({ ...order, step: store.steps[order.code] ?? order.step }));
  const newSum = orders
    .filter(({ code }) => store.orders.some((order) => order.code === code))
    .reduce<Money>((sum, { total }) => add(sum, total), money(0n, 'IRR'));
  const deals =
    isShop && state !== 'empty'
      ? [...startDeals, ...(isBusy ? busyDeals : [])].map((deal) => ({
          ...deal,
          stage: store.stage[deal.id] ?? deal.stage,
        }))
      : [];

  function timelineOf(person: Person): TimelineEntry[] {
    const own: TimelineEntry[] = person.log
      .filter((entry) => !store.undone.includes(entry.id))
      .map(({ byRecorder, ...entry }) => ({
        ...entry,
        by: byRecorder ? infoOf('recorder') : entry.kind === 'message' ? person.name : undefined,
        onUndo: byRecorder
          ? async () => change(({ undone }) => ({ undone: [...undone, entry.id] }))
          : undefined,
      }));
    const known = person.log.map(({ title }) => String(title)).join(' ');
    const bought: TimelineEntry[] = orders
      .filter((order) => order.person === person.id)
      .filter(({ code }) => !known.includes(code))
      .map((order) => ({
        id: order.code,
        kind: 'order',
        at: order.at,
        title: fill(personText.ordered, fa, { code: order.code }),
        text: order.lines.map(pieceText).join('، '),
        link: { href: to('orders', order.code), label: personText.openOrder },
      }));
    const replied: TimelineEntry[] = (store.replies[key(person.id)] ?? []).map((reply) => ({
      id: reply.id,
      kind: 'message',
      at: reply.at,
      title: personText.replied,
      text: reply.text,
      link: { href: to('messages', person.id), label: personText.openTalk },
    }));
    const byTeam: TimelineEntry[] = sentSlips(person.id).map((slip) => ({
      id: `slip-${slip.id}`,
      kind: 'message',
      at: NOW,
      title: slip.done,
      by: infoOf(slip.agent),
      link: { href: to('approvals', slip.id), label: business.screens.approvals },
    }));
    return [...own, ...bought, ...replied, ...byTeam, ...(store.notes[key(person.id)] ?? [])].sort(
      (one, other) => other.at.getTime() - one.at.getTime(),
    );
  }

  /** The address of another page. What is wrong with one page does not follow to the next. */
  function to(next: Screen, one?: string, more?: Pick<Address, 'person'>): string {
    const keeps = state === 'busy' || state === 'empty';
    return hrefOf({ screen: next, id: one, trade, state: keeps ? state : 'normal', ...more });
  }

  const load = (retry: () => void): LoadState => {
    if (state === 'loading' || state === 'forbidden') return state;
    return state === 'error' ? { problem: business.problem, onRetry: retry } : 'ready';
  };
  const addNote = (person: string, entry: Omit<Person['log'][number], 'id' | 'at'>) => {
    const now = moment();
    change(({ notes }) => ({
      notes: {
        ...notes,
        [key(person)]: [
          ...(notes[key(person)] ?? []),
          { ...entry, id: `note-${now.getTime()}`, at: now },
        ],
      },
    }));
  };

  return {
    ...pack,
    screen,
    id,
    state,
    trade,
    query,
    to,
    load,
    here: { screen, id, person: query.get('person') ?? undefined, trade, state },
    slips,
    waitingSlips,
    decidedSlips,
    agents,
    agentOf,
    infoOf,
    messagesOf,
    isMine,
    turnOf,
    waitingTalks,
    persons,
    personOf,
    nameOf,
    timelineOf,
    orders,
    newSum,
    deals,
    stock: store.stock,
    products: store.products,
    pieceText,
    /** On the first day nothing is connected yet. */
    isConnected: (channel: ChannelId) => store.channels[channel] ?? state !== 'empty',
    staff: store.staff,
    isDone: (task: string) => store.tasks[key(task)] ?? false,
    /** For how many people of the team something waits. */
    needsOf: (agent: AgentId) =>
      waitingSlips.filter((slip) => slip.agent === agent).length +
      (agent === 'responder' ? waitingTalks.length : 0),

    decide(slip: Slip, yes: boolean, edited?: string) {
      const undo = !yes || !slip.message ? 'always' : slip.risky ? 'never' : 'seconds';
      tools.decide(key(slip.id), { yes, edited }, undo);
    },
    takeBack: (slip: Slip) => tools.takeBack(key(slip.id)),
    reply: (talk: string, text: string) => tools.reply(key(talk), text),
    takeReplyBack: (talk: string, reply: string) => tools.takeReplyBack(key(talk), reply),
    answerMyself: (talk: string, mine: boolean) =>
      change((now) => ({ mine: { ...now.mine, [key(talk)]: mine } })),
    finish: (task: string, done: boolean) =>
      change((now) => ({ tasks: { ...now.tasks, [key(task)]: done } })),
    addPerson(name: string, phone?: string): string {
      const now = moment();
      const newId = `new-${now.getTime()}`;
      const person = {
        id: newId,
        trade,
        name,
        phone,
        city: business.people.noCity,
        channel: business.people.byHand,
        next: { text: business.people.welcome },
        details: [],
        log: [
          {
            id: newId,
            kind: 'note' as const,
            at: now,
            title: fill(business.people.created, fa, { name }),
          },
        ],
      };
      change(({ added: before }) => ({ added: [person, ...before] }));
      return newId;
    },
    addNote,
    meet(person: string, text: string) {
      addNote(person, { kind: 'task', title: text });
      change(({ next }) => ({ next: { ...next, [key(person)]: { text } } }));
    },
    addOrder(person: string, lines: readonly OrderLine[], total: Money): string {
      const code = `SH-${FIRST_CODE + store.orders.length}`;
      const now = moment();
      change(({ orders: before, stock }) => ({
        orders: [{ code, person, lines, total, step: 'new', at: now }, ...before],
        stock: lines.reduce((all, { product, row, column, count }) => {
          const cells = all[product]!;
          const cell = cells[row]![column]!;
          const left = { ...cell, stock: cell.stock - count };
          return { ...all, [product]: { ...cells, [row]: { ...cells[row], [column]: left } } };
        }, stock),
      }));
      return code;
    },
    setStep: (code: string, step: OrderStep) =>
      change((now) => ({ steps: { ...now.steps, [code]: step } })),
    changeStock: (product: ProductId, changes: readonly VariantChange[]) =>
      change(({ stock }) => ({
        stock: {
          ...stock,
          [product]: changes.reduce<VariantCells>((cells, { row, column, field, value }) => {
            const cell = cells[row]?.[column];
            if (!cell) return cells;
            return { ...cells, [row]: { ...cells[row], [column]: { ...cell, [field]: value } } };
          }, stock[product]!),
        },
      })),
    addProduct({ name, price, rows, columns }: NewProduct): ProductId {
      const newId: ProductId = `new-${store.products.length}`;
      const cells = Object.fromEntries(
        rows.map((row) => [
          row,
          Object.fromEntries(columns.map((column) => [column, { stock: 0, price }])),
        ]),
      );
      change(({ products: before, stock }) => ({
        products: [{ id: newId, name, rows, columns }, ...before],
        stock: { ...stock, [newId]: cells },
      }));
      return newId;
    },
    connect: (channel: ChannelId, on: boolean) =>
      change((now) => ({ channels: { ...now.channels, [channel]: on } })),
    moveDeal: (deal: string, stage: StageId) =>
      change((now) => ({ stage: { ...now.stage, [deal]: stage } })),
    allow: (agent: AgentId, level: Level) =>
      change(({ levels }) => ({ levels: { ...levels, [agent]: level } })),
    pause: (agent: AgentId, paused: boolean) =>
      change((now) => ({ paused: { ...now.paused, [agent]: paused } })),
    invite: (name: string, role: RoleId) =>
      change(({ staff }) => ({
        staff: [
          ...staff,
          { id: `invited-${staff.length}`, name, role, seen: business.staff.invited },
        ],
      })),
    changeColleague: (one: string, next: Partial<Colleague>) =>
      change(({ staff }) => ({
        staff: staff.map((person) => (person.id === one ? { ...person, ...next } : person)),
      })),
    words,
  };
}
export type Business = ReturnType<typeof useBusiness>;
