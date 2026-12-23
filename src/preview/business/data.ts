import type { TimelineEntry } from '@/components/customer/timeline';
import type { VariantCells } from '@/components/products/variants';
import { createTranslate, type UiKey } from '@/lib/i18n/translate';
import { money, type Money } from '@/lib/money';
import { toLatinDigits } from '@/lib/text/digits';
import { addDays, dayIn, instantOf, type Day } from '@/lib/time';
import { ui } from '@/messages/fa/ui';
import { business, clinic, groups, law, shop } from '@/messages/preview';
import { amounts, codes, NOW, ZONE } from '../data';
import { fill } from '../parts/text';
import type { State, Trade } from './names';

/** The prototypes speak only Persian. */
export const fa = createTranslate<UiKey>('fa', { ui });
export const TODAY = dayIn(NOW, ZONE);
export const toman = (amount: number): Money => money(BigInt(amount) * 10n, 'IRR');
const at = (days: number, time: string) => instantOf(addDays(TODAY, -days), time, ZONE);

/** The same texts with the codes in the places that are kept for them. Other {names} stay. */
function withCodes<Texts>(texts: Texts): Texts {
  const known = codes as Record<string, string>;
  const fillIn = (node: unknown): unknown => {
    if (typeof node === 'string')
      return node.replace(/\{(\w+)\}/g, (all, name) => known[name] ?? all);
    if (Array.isArray(node)) return node.map(fillIn);
    if (typeof node !== 'object' || node === null) return node;
    return Object.fromEntries(Object.entries(node).map(([key, value]) => [key, fillIn(value)]));
  };
  return fillIn(texts) as Texts;
}

/** What the files of the three industries have in common. */
type Log = {
  readonly kind: string;
  readonly days: string;
  readonly time: string;
  readonly text: string;
  readonly more?: string;
};
type Words = Record<keyof typeof business.shop.words, string>;

export type Person = {
  id: string;
  name: string;
  city: string;
  channel: string;
  phone?: string;
  tag?: string;
  unhappy?: boolean;
  next?: { text: string; when?: string; late?: boolean };
  details: readonly { label: string; value: string }[];
  log: readonly (Omit<TimelineEntry, 'onUndo'> & { byRecorder?: boolean })[];
};
export type TalkLine = { from: 'customer' | 'agent' | 'you'; text: string; at: Date };
export type Talk = {
  /** Also the id of the person. */
  id: string;
  topic: string;
  turn: 'you' | 'agent' | 'done';
  lines: readonly TalkLine[];
  draft?: string;
  /** Why the draft is right, or why there is none. */
  why?: string;
};
export type AgentId = 'responder' | 'finance' | 'retention' | 'followup' | 'recorder' | 'stock';
/** Who has written each of `shop.crowdSlips`. */
const CROWD_AGENTS: readonly AgentId[] = [
  'followup',
  'finance',
  'retention',
  'followup',
  'responder',
  'followup',
];
export type Agent = {
  id: AgentId;
  name: string;
  job: string;
  did: string;
  alone: string;
  asks: string;
  /** The work of the last seven days, and how much of it the owner has changed or refused. */
  week: readonly number[];
  edited: number;
  refused: number;
  /** Money and messages to many people always need the owner. */
  locked: boolean;
};
export type Slip = {
  id: string;
  agent: AgentId;
  time: string;
  person?: string;
  topic: string;
  ask: string;
  to: string;
  message?: string;
  why: string;
  source: string;
  yes: string;
  done: string;
  risky?: { people: string; cost: string; title: string; text: string; yes: string };
};
export type Task = { id: string; text: string; time: string };
export type Pack = {
  name: string;
  branch: string;
  hello: string;
  yesterday: string;
  words: Words;
  /** Without a text the page counts the sales itself. */
  pulse: { title: string; text?: string; percent?: number };
  persons: readonly Person[];
  talks: readonly Talk[];
  slips: readonly Slip[];
  tasks: readonly Task[];
  agents: readonly Agent[];
};

const PHONE = '+989121234567'; // the invented number of the whole project
export const OWNER = business.staff.people.owner.name;

const logOf = (id: string, log: readonly Log[]): Person['log'] =>
  log.map(({ kind, days, time, text, more }, index) => ({
    id: `${id}-${index}`,
    kind: kind as TimelineEntry['kind'],
    at: at(Number(toLatinDigits(days)), toLatinDigits(time)),
    title: text,
    text: more,
    byRecorder: kind === 'change',
  }));

type AgentText = Pick<Agent, 'name' | 'job' | 'did' | 'alone' | 'asks'>;
const numbers: Record<AgentId, Pick<Agent, 'week' | 'edited' | 'refused' | 'locked'>> = {
  responder: { week: [6, 4, 9, 7, 8, 12, 14], edited: 4, refused: 0, locked: false },
  finance: { week: [2, 0, 5, 7, 6, 9, 11], edited: 0, refused: 1, locked: true },
  retention: { week: [1, 0, 1, 2, 1, 0, 1], edited: 1, refused: 1, locked: true },
  followup: { week: [1, 1, 2, 0, 1, 1, 3], edited: 1, refused: 0, locked: false },
  recorder: { week: [8, 5, 11, 9, 10, 9, 9], edited: 2, refused: 0, locked: false },
  stock: { week: [0, 1, 1, 0, 1, 1, 1], edited: 1, refused: 0, locked: true },
};
const agentOf = (id: AgentId, text: AgentText): Agent => ({ id, ...text, ...numbers[id] });

// ---- Clinic and lawyer: their files have everything ---------------------------------------------

type OtherText = {
  readonly fields: Record<string, string>;
  readonly persons: Record<
    string,
    {
      readonly name: string;
      readonly city: string;
      readonly channel: string;
      readonly tag?: string;
      readonly next: string;
      readonly when?: string;
      readonly values: Record<string, string>;
      readonly log: readonly Log[];
    }
  >;
  readonly talks: Record<
    string,
    {
      readonly topic: string;
      readonly lines: readonly string[];
      readonly draft?: string;
      readonly why?: string;
    }
  >;
  readonly slips: Record<
    string,
    Pick<Slip, 'topic' | 'ask' | 'to' | 'why' | 'source' | 'yes' | 'done'> & {
      readonly message: string;
      readonly people?: string;
      readonly cost?: string;
      readonly confirmTitle?: string;
      readonly confirmText?: string;
      readonly confirmYes?: string;
    }
  >;
  readonly tasks: Record<string, { readonly text: string; readonly time: string }>;
  readonly agents: Partial<Record<AgentId, AgentText>>;
};

/** The payment of this patient is overdue. */
const LATE_IN_CLINIC = 'kaveh';

/** The order of the day in both: two wait for the owner, one is with the agent, one is done. */
const TURNS = ['you', 'you', 'agent', 'done'] as const;
const TIMES = [
  [0, '09:42'],
  [0, '09:05'],
  [0, '10:02'],
  [1, '18:30'],
] as const;

function otherPack(
  text: OtherText & Pick<Pack, 'name' | 'branch' | 'hello' | 'yesterday' | 'words'>,
  pulse: Pack['pulse'],
  slips: Record<string, Pick<Slip, 'agent' | 'time' | 'person'>>,
): Pack {
  const { name, branch, hello, yesterday, words } = text;
  return {
    name,
    branch,
    hello,
    yesterday,
    words,
    pulse,
    persons: Object.entries(text.persons).map(([id, one]) => ({
      id,
      name: one.name,
      city: one.city,
      channel: one.channel,
      phone: PHONE,
      tag: one.tag,
      next: { text: one.next, when: one.when, late: id === LATE_IN_CLINIC },
      details: Object.entries(text.fields).map(([key, label]) => ({
        label,
        value: one.values[key]!,
      })),
      log: logOf(id, one.log),
    })),
    talks: Object.entries(text.talks).map(([id, { topic, lines, draft, why }], index) => {
      const [days, time] = TIMES[index]!;
      return {
        id,
        topic,
        turn: TURNS[index]!,
        lines: lines.map((line, n) => ({
          from: n % 2 === 0 ? 'customer' : 'agent',
          text: line,
          at: new Date(at(days, time).getTime() + n * 60_000),
        })),
        draft,
        why,
      };
    }),
    slips: Object.entries(text.slips).map(([id, one]) => ({
      ...one,
      ...slips[id]!,
      id,
      risky: one.people
        ? {
            people: one.people,
            cost: one.cost!,
            title: one.confirmTitle!,
            text: one.confirmText!,
            yes: one.confirmYes!,
          }
        : undefined,
    })),
    tasks: Object.entries(text.tasks).map(([id, one]) => ({ id, ...one })),
    agents: (Object.entries(text.agents) as [AgentId, AgentText][]).map(([id, one]) =>
      agentOf(id, one),
    ),
  };
}

const clinicPack = otherPack(
  withCodes(clinic),
  { ...clinic.pulse, percent: 78 },
  {
    debt: { agent: 'finance', time: '09:50', person: 'kaveh' },
    remind: { agent: 'followup', time: '09:15' },
    return: { agent: 'retention', time: '09:30' },
  },
);
const lawPack = otherPack(
  withCodes(law),
  { ...law.pulse, percent: 60 },
  {
    debt: { agent: 'finance', time: '09:50', person: 'naser' },
    papers: { agent: 'followup', time: '09:15' },
    move: { agent: 'retention', time: '09:30' },
  },
);

// ---- The shop: the same people and words as in the three directions ------------------------------

const more = withCodes(business.shop);
type TalkId = keyof typeof shop.talks;
const bought: Record<TalkId, number> = {
  maryam: 12_400_000,
  nova: 9_360_000,
  elham: 5_740_000,
  sara: 0,
  tabatabaei: 68_900_000,
  fatemeh: 8_150_000,
};
const tags: Partial<Record<TalkId, string>> = {
  maryam: more.tags.good,
  nova: more.tags.bulk,
  sara: more.tags.fresh,
  tabatabaei: more.tags.bulk,
};
const tomanText = (value: number) => fill('{amount}', fa, { amount: moneyText(toman(value)) });
export const moneyText = (value: Money): string => {
  const amount = new Intl.NumberFormat('fa').format(value.amount / 10n);
  return fa('ui.money.toman', { amount });
};

const shopPeople: readonly Person[] = (Object.keys(shop.talks) as TalkId[]).map((id) => {
  const talk = shop.talks[id];
  return {
    id,
    name: talk.name,
    city: talk.city,
    channel: talk.channel,
    phone: PHONE,
    tag: tags[id],
    unhappy: 'mood' in talk,
    next: { text: talk.next, when: more.until[id], late: id === 'tabatabaei' },
    details: [
      { label: more.fields.size, value: talk.size },
      { label: more.fields.last, value: fill(talk.order, fa) },
      { label: more.fields.bought, value: tomanText(bought[id]) },
      { label: more.fields.pays, value: more.values[id].pays },
      { label: more.fields.likes, value: more.values[id].likes },
    ],
    log: logOf(id, more.log[id]),
  };
});
/** Only in the pipeline until now. */
const companies: readonly Person[] = Object.entries(more.others).map(([id, one]) => ({
  id,
  name: one.name,
  city: one.city,
  channel: business.people.byHand,
  phone: PHONE,
  tag: more.tags.bulk,
  details: [{ label: more.fields.likes, value: one.likes }],
  log: [],
}));

const said = (from: TalkLine['from'], text: string, days: number, time: string): TalkLine => ({
  from,
  text: fill(text, fa),
  at: at(days, time),
});
const say = shop.talks;
const shopTalks: readonly Talk[] = [
  {
    id: 'maryam',
    topic: say.maryam.topic,
    turn: 'you',
    lines: [
      said('customer', say.maryam.messages.one, 0, '09:31'),
      said('customer', say.maryam.messages.two, 0, '09:33'),
    ],
    draft: say.maryam.draft,
    why: fill(say.maryam.why, fa),
  },
  {
    id: 'nova',
    topic: say.nova.topic,
    turn: 'you',
    lines: [said('customer', say.nova.messages.one, 0, '09:12')],
  },
  {
    id: 'elham',
    topic: say.elham.topic,
    turn: 'you',
    lines: [said('customer', say.elham.messages.one, 0, '08:47')],
    draft: fill(say.elham.draft, fa),
    why: say.elham.why,
  },
  {
    id: 'sara',
    topic: say.sara.topic,
    turn: 'agent',
    lines: [
      said('customer', say.sara.messages.one, 0, '09:58'),
      said('agent', say.sara.messages.two, 0, '09:58'),
      said('customer', say.sara.messages.three, 0, '10:04'),
      said('agent', say.sara.messages.four, 0, '10:05'),
    ],
  },
  {
    id: 'tabatabaei',
    topic: say.tabatabaei.topic,
    turn: 'done',
    lines: [
      said('you', say.tabatabaei.messages.one, 14, '11:20'),
      said('customer', say.tabatabaei.messages.two, 14, '11:46'),
    ],
  },
  {
    id: 'fatemeh',
    topic: say.fatemeh.topic,
    turn: 'done',
    lines: [
      said('customer', say.fatemeh.messages.one, 1, '18:12'),
      said('agent', say.fatemeh.messages.two, 1, '18:13'),
    ],
  },
];

export const PURCHASE = { now: 5, count: 40 } as const;
const { coupon, stock } = shop.slips;
const plain = (text: string) => fill(text, fa, { count: PURCHASE.count });
const shopSlips: readonly Slip[] = [
  {
    ...shop.slips.debt,
    id: 'debt',
    agent: 'finance',
    time: '09:50',
    person: 'tabatabaei',
    message: plain(shop.slips.debt.message),
    source: plain(shop.slips.debt.source),
  },
  {
    ...coupon,
    id: 'coupon',
    agent: 'retention',
    time: '09:30',
    message: plain(coupon.message),
    risky: {
      people: '۲۱۴',
      cost: moneyText(amounts.cost),
      title: coupon.confirmTitle,
      text: plain(coupon.confirmText),
      yes: coupon.confirmYes,
    },
  },
  { ...shop.slips.silent, id: 'silent', agent: 'followup', time: '09:15' },
  { ...stock, id: 'stock', agent: 'stock', time: '08:20' },
];

const did: Record<AgentId, number> = {
  responder: 14,
  finance: 11,
  retention: 214,
  followup: 3,
  recorder: 9,
  stock: 48,
};
const shopPack: Pack = {
  name: shop.name,
  branch: shop.branch,
  hello: more.hello,
  yesterday: fill(more.yesterday, fa),
  words: more.words,
  pulse: { title: more.pulse },
  persons: [...shopPeople, ...companies],
  talks: shopTalks,
  slips: shopSlips,
  tasks: Object.entries(shop.tasks).map(([id, one]) => ({ id, ...one })),
  agents: (['responder', 'finance', 'retention', 'followup', 'recorder', 'stock'] as const).map(
    (id) => {
      const { name, job, alone, asks, did: text } = shop.agents[id];
      return agentOf(id, {
        name,
        job,
        alone,
        asks,
        did: fill(text, fa, { count: did[id], left: 3 }),
      });
    },
  ),
};

const packs: Record<Trade, Pack> = { shop: shopPack, clinic: clinicPack, law: lawPack };

/** One more customer of the busy shop, with a question of their own. */
function inCrowd(id: string, name: string, index: number): { person: Person; talk: Talk } {
  const one = more.crowd[index]!;
  const reply = 'reply' in one ? one.reply : undefined;
  // Later in the list means longer ago, so the times go back from half past eight.
  const [days, time] = index < 6 ? [0, `08:${35 - index * 5}`] : [1, `${23 - index}:20`];
  return {
    person: {
      id,
      name,
      city: one.city,
      channel: one.channel,
      phone: PHONE,
      next: { text: one.next },
      details: [{ label: more.fields.size, value: one.size }],
      log: [
        { id: `${id}-0`, kind: 'message', at: at(days, time), title: one.topic, text: one.message },
      ],
    },
    talk: {
      id,
      topic: one.topic,
      turn: reply ? 'done' : 'you',
      lines: [
        said('customer', one.message, days, time),
        ...(reply ? [said('agent', reply, days, time)] : []),
      ],
    },
  };
}

/** A busy day: long names, and the same kinds of work for many more people. */
function busyOf(pack: Pack): Pack {
  const [first, ...others] = pack.persons;
  const isShop = pack === shopPack;
  const extra = shop.moreNames.map((name, index) => {
    const id = `more-${index}`;
    const base = { ...pack.persons[2 + (index % 2)]!, id, name };
    const talk = { ...pack.talks[2 + (index % 2)]!, id };
    return isShop ? inCrowd(id, name, index) : { person: base, talk };
  });
  return {
    ...pack,
    persons: [
      { ...first!, name: shop.long.name },
      ...others,
      ...extra.map(({ person }) => ({
        ...person,
        log: person.log.map((entry) => ({ ...entry, id: `${person.id} ${entry.id}` })),
      })),
    ],
    talks: [
      {
        ...pack.talks[0]!,
        lines: [...pack.talks[0]!.lines, said('customer', shop.long.message, 0, '09:44')],
      },
      ...pack.talks.slice(1),
      ...extra.map(({ talk }) => talk),
    ],
    slips: [
      ...pack.slips,
      ...(isShop
        ? more.crowdSlips.map((slip, n): Slip => ({
            ...slip,
            agent: CROWD_AGENTS[n]!,
            id: `more-${n}`,
            time: '08:05',
          }))
        : [1, 2, 3, 4, 5, 6].map((n) => {
            const same = pack.slips.filter(({ risky, person }) => !risky && !person);
            const base = same[n % same.length]!;
            return { ...base, id: `${base.id}-${n}` };
          })),
    ],
  };
}

export function packOf(trade: Trade, state: State): Pack {
  const pack = packs[trade];
  if (state === 'busy') return busyOf(pack);
  if (state !== 'empty') return pack;
  return { ...pack, persons: [], talks: [], slips: [], tasks: [] };
}

// ---- Products, orders and the pipeline of the shop -----------------------------------------------

const productNames = withCodes(business.products.names);
/** The products that are there from the start. */
export type KnownId = keyof typeof productNames;
/** `new-1`: a product that the visitor has added. */
export type ProductId = KnownId | `new-${number}`;
export type ColourId = keyof typeof business.products.colours;
export type Product = {
  id: ProductId;
  name: string;
  rows: readonly ColourId[];
  columns: readonly string[];
};
export const products: readonly (Product & { id: KnownId })[] = [
  {
    id: 'ava',
    name: productNames.ava,
    rows: ['cream', 'olive', 'navy'],
    columns: ['36', '38', '40', '42', '44'],
  },
  {
    id: 'satin',
    name: productNames.satin,
    rows: ['green', 'white', 'black'],
    columns: ['36', '38', '40', '42'],
  },
  {
    id: 'hoodie',
    name: productNames.hoodie,
    rows: ['black', 'grey'],
    columns: ['M', 'L', 'XL'],
  },
  {
    id: 'jeans',
    name: productNames.jeans,
    rows: ['navy', 'black'],
    columns: ['36', '38', '40', '42'],
  },
];
const cells = (product: KnownId, price: number, stocks: readonly (readonly number[])[]) => {
  const { rows, columns } = products.find(({ id }) => id === product)!;
  return Object.fromEntries(
    rows.map((row, r) => [
      row,
      Object.fromEntries(
        columns.map((column, c) => {
          const count = stocks[r]![c]!;
          return [column, count < 0 ? undefined : { stock: count, price: toman(price) }];
        }),
      ),
    ]),
  );
};
/** −1: this colour is not made in this size. */
export const startStock: Record<KnownId, VariantCells> = {
  ava: cells('ava', 1_890_000, [
    [4, 6, 3, 2, 0],
    [7, 9, 8, 5, 3],
    [2, 0, 6, 4, -1],
  ]),
  satin: cells('satin', 1_280_000, [
    [0, 2, 1, 0],
    [8, 11, 9, 4],
    [5, 7, 3, 6],
  ]),
  hoodie: cells('hoodie', 1_560_000, [
    [9, 14, 8],
    [6, 12, 10],
  ]),
  jeans: cells('jeans', 1_230_000, [
    [3, 5, 6, 2],
    [4, 0, 7, 3],
  ]),
};

export type OrderLine = { product: ProductId; row: ColourId; column: string; count: number };
/** What the recorder has found in the messages, or the last thing that somebody bought. */
export const wants: Readonly<Record<string, OrderLine | undefined>> = {
  sara: { product: 'satin', row: 'green', column: '38', count: 1 },
  nova: { product: 'hoodie', row: 'black', column: 'L', count: 12 },
};
/** Where a new order starts when nothing is known: the best seller. */
export const BEST_SELLER: ProductId = 'ava';

export type OrderStep = keyof typeof business.orders.steps;
export type Order = {
  code: string;
  person: string;
  at: Date;
  step: OrderStep;
  lines: readonly OrderLine[];
  total: Money;
};
const order = (
  code: string,
  person: string,
  step: OrderStep,
  days: number,
  time: string,
  line: OrderLine,
  price: number,
): Order => ({
  code,
  person,
  step,
  at: at(days, time),
  lines: [line],
  total: toman(price * line.count),
});
export const startOrders: readonly Order[] = [
  order(
    'SH-1208',
    'nova',
    'new',
    1,
    '19:05',
    { product: 'hoodie', row: 'black', column: 'L', count: 6 },
    1_560_000,
  ),
  order(
    'SH-1207',
    'mehr',
    'paid',
    1,
    '12:05',
    { product: 'hoodie', row: 'black', column: 'M', count: 2 },
    1_560_000,
  ),
  order(
    'SH-1206',
    'elham',
    'sent',
    2,
    '20:15',
    { product: 'jeans', row: 'navy', column: '38', count: 2 },
    1_230_000,
  ),
  order(
    'SH-1204',
    'maryam',
    'sent',
    4,
    '13:20',
    { product: 'ava', row: 'cream', column: '40', count: 1 },
    1_890_000,
  ),
];
export const FIRST_CODE = 1209;

const { cards, names: stageNames } = groups.stages;
export type StageId = keyof typeof stageNames;
export const stages = (Object.keys(stageNames) as StageId[]).map((id) => ({
  id,
  name: stageNames[id],
}));
export type Deal = {
  id: string;
  person: string;
  stage: StageId;
  title: string;
  next: string;
  amount: Money;
  late?: boolean;
};
const deal = (
  id: keyof typeof cards,
  person: string,
  stage: StageId,
  price: number,
  late?: boolean,
): Deal => ({
  id,
  person,
  stage,
  late,
  title: fill(cards[id].title, fa),
  next: cards[id].next,
  amount: toman(price),
});
export const startDeals: readonly Deal[] = [
  deal('uniform', 'mehr', 'new', 86_000_000),
  deal('hoodie', 'nova', 'new', 18_720_000),
  deal('coat', 'niloofar', 'price', 22_680_000, true),
  deal('scarf', 'arghavan', 'price', 9_800_000),
  deal('gift', 'parto', 'wait', 54_000_000),
  deal('shirt', 'tabatabaei', 'wait', 4_850_000, true),
  deal('jeans', 'elham', 'paid', 2_460_000),
];

/** A busy week: many people with long names, in every stage. */
const crowd = [...shop.moreNames.keys()];
export const busyDeals: readonly Deal[] = crowd.map((index) => {
  const base = startDeals[index % startDeals.length]!;
  return {
    ...base,
    id: `more-${index}`,
    person: `more-${index}`,
    stage: stages[index % stages.length]!.id,
  };
});
export const busyOrders: readonly Order[] = crowd.map((index) => ({
  ...startOrders[index % startOrders.length]!,
  code: `SH-${1203 - index}`,
  person: `more-${index}`,
  at: at(5 + index, '12:10'),
}));

/** Sales of each day in thousand toman. Yesterday and today are the numbers of the home page. */
export const sales: readonly number[] = [
  9, 11, 8, 12, 10, 13, 7, 10, 12, 9, 14, 11, 13, 10, 16, 18, 17, 21, 19, 16, 20, 18, 22, 24, 19.4,
  12.6, 16.8, 21.3, 31.2, 18.5,
].map((millions) => Math.round(millions * 1000));
export const GOAL = 25_000;
export const dayOfSale = (index: number): Day => addDays(TODAY, index - sales.length + 1);
