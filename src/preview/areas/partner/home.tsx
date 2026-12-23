'use client';

import { Plus } from 'lucide-react';
import { useState, type ReactElement } from 'react';
import { FilterBar, type Chosen } from '@/components/lists/filter-bar';
import { Badge, type BadgeTone } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { RadioGroup } from '@/components/ui/choice';
import { Form, SubmitButton } from '@/components/ui/form';
import { Meter } from '@/components/ui/meter';
import { Drawer } from '@/components/ui/overlay';
import { EmptyState } from '@/components/ui/states';
import { Table } from '@/components/ui/table';
import { TextField } from '@/components/ui/text-field';
import { useToast } from '@/components/ui/toast';
import { MoneyText } from '@/components/ui/values';
import { useT } from '@/lib/i18n/client';
import { formatMoney } from '@/lib/money';
import { parsePhone } from '@/lib/phone';
import { cleanLine, searchText } from '@/lib/text/normalize';
import { formatNumber } from '@/lib/text/digits';
import { formatDay } from '@/lib/time';
import { areas, partner } from '@/messages/preview';
import { fa } from '../../business/data';
import { PageBody } from '../../page-body';
import { fill } from '../../parts/text';
import { usePlace } from '../use-place';
import {
  CREDIT,
  fullPrice,
  PLANS,
  priceOf,
  USERS,
  type Client,
  type Plan,
  type Standing,
} from './data';
import { usePartner } from './store';

const text = partner.home;
const tones: Record<Standing, BadgeTone> = { active: 'success', near: 'warning', trial: 'neutral' };
const STANDINGS = Object.keys(text.states) as Standing[];
const priceText = (plan: Plan) => formatMoney(priceOf(plan), fa);

export function PartnerHome() {
  const { load } = usePlace();
  const { clients, owing } = usePartner();
  const add = (
    <AddClient
      trigger={
        <Button variant="primary">
          <Plus aria-hidden />
          {text.add}
        </Button>
      }
    />
  );
  return (
    <PageBody
      state={load}
      title={text.title}
      text={fill(text.text, fa, { count: clients.length })}
      actions={!owing && add}
      forbidden={areas.forbiddenPartner}
      empty={clients.length === 0 && { title: text.emptyTitle, text: text.emptyText, action: add }}
    >
      {owing && <Owing />}
      <Clients />
      <Account />
    </PageBody>
  );
}

function Owing() {
  const [told, setTold] = useState(false);
  return (
    <section className="grid max-w-3xl justify-items-start gap-3 rounded-md bg-warning-soft p-4">
      <div>
        <h2 className="text-md">{text.owing}</h2>
        <p className="text-sm">{text.owingText}</p>
      </div>
      <Button variant="primary" onClick={() => setTold(true)}>
        {text.pay}
      </Button>
      <p role="status" className="text-sm empty:hidden">
        {told && text.paid}
      </p>
    </section>
  );
}

function Clients() {
  const { clients } = usePartner();
  const [search, setSearch] = useState('');
  const [chosen, setChosen] = useState<Chosen>({});
  const near = clients.filter(({ standing }) => standing === 'near').length;
  const filters = [
    {
      id: 'standing',
      label: text.columns.state,
      options: STANDINGS.map((value) => ({ value, label: text.states[value] })),
    },
    {
      id: 'plan',
      label: text.columns.plan,
      options: PLANS.map((value) => ({ value, label: text.plans[value] })),
    },
  ];
  const rows = clients.filter(
    (one) =>
      searchText(one.name).includes(searchText(search)) &&
      (!chosen.standing || chosen.standing.includes(one.standing)) &&
      (!chosen.plan || chosen.plan.includes(one.plan)),
  );
  return (
    <section className="grid min-w-0 gap-4">
      <h2 className="sr-only">{text.title}</h2>
      {near > 0 && !chosen.standing && (
        <p className="flex flex-wrap items-center gap-x-3 text-md">
          {fill(text.near, fa, { count: near })}
          <Button onClick={() => setChosen({ standing: ['near'] })}>{text.showNear}</Button>
        </p>
      )}
      <FilterBar
        searchHint={text.hint}
        search={search}
        onSearch={setSearch}
        filters={filters}
        chosen={chosen}
        onChange={setChosen}
        result={fill(text.result, fa, { count: rows.length })}
      />
      {rows.length === 0 ? (
        <EmptyState title={text.none} text={text.noneText} />
      ) : (
        <Table
          caption={text.title}
          rows={rows}
          rowKey={({ id }) => id}
          columns={[
            {
              key: 'name',
              header: text.columns.name,
              cell: (client) => <ClientDetails client={client} />,
            },
            {
              key: 'state',
              header: text.columns.state,
              cell: ({ standing }) => <Badge tone={tones[standing]}>{text.states[standing]}</Badge>,
            },
            {
              key: 'renews',
              header: text.columns.renews,
              cell: ({ renews }) => formatDay(renews, 'fa'),
            },
            { key: 'plan', header: text.columns.plan, cell: ({ plan }) => text.plans[plan] },
            {
              key: 'use',
              header: text.columns.use,
              cell: ({ active, plan }) => fill(text.users, fa, { active, all: USERS[plan] }),
            },
          ]}
        />
      )}
      <p className="max-w-prose text-sm text-secondary">{text.privacy}</p>
    </section>
  );
}

/** Only the account of the business. Its customers stay closed, and this says so. */
function ClientDetails({ client }: { client: Client }) {
  const { renew, owing } = usePartner();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [problem, setProblem] = useState<string>();
  const { name, plan, standing, renews, active, messages, fresh } = client;
  const { details } = text;
  const facts = [
    [
      text.columns.state,
      <Badge key="s" tone={tones[standing]}>
        {text.states[standing]}
      </Badge>,
    ],
    [text.columns.plan, text.plans[plan]],
    [
      details.price,
      fill(details.full, fa, { price: priceText(plan), full: formatMoney(fullPrice[plan], fa) }),
    ],
    [text.columns.renews, formatDay(renews, 'fa')],
    [text.columns.use, fill(text.users, fa, { active, all: USERS[plan] })],
    [details.messages, formatNumber(messages, 'fa')],
    [details.seen, fresh ? details.fresh : details.seenValue],
    [details.people, details.closed],
  ] as const;
  return (
    <Drawer
      title={name}
      open={open}
      onOpenChange={(next) => {
        setProblem(undefined);
        setOpen(next);
      }}
      trigger={
        <button
          type="button"
          className="min-h-control text-start font-medium text-accent underline underline-offset-4 @xl:min-h-8"
        >
          {name}
        </button>
      }
      footer={
        !owing && (
          <div className="grid w-full gap-2">
            <p role="alert" className="text-sm text-danger empty:hidden">
              {problem}
            </p>
            <Button
              variant="primary"
              className="w-full"
              onClick={() => {
                const refused = renew(client);
                setProblem(refused);
                if (refused) return;
                setOpen(false);
                toast({ text: fill(text.renewed, fa, { name }) });
              }}
            >
              {fill(text.renewNow, fa, { price: priceText(plan) })}
            </Button>
            <p className="text-sm text-secondary">{text.renewText}</p>
          </div>
        )
      }
    >
      <dl className="grid gap-3 text-sm">
        {facts.map(([label, value]) => (
          <div key={label}>
            <dt className="text-secondary">{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
    </Drawer>
  );
}

function Account() {
  const t = useT();
  const { entries, debt, owing } = usePartner();
  const { account } = text;
  if (entries.length === 0) return null;
  return (
    <section className="grid max-w-4xl gap-4 border-t border-border pt-8">
      <h2 className="text-lg">{account.title}</h2>
      <div className="grid max-w-xl gap-2">
        <p className="flex flex-wrap items-baseline gap-x-2">
          <strong className="text-md">
            {fill(account.debt, fa, { debt: formatMoney(debt, fa) })}
          </strong>
          <span className="text-sm text-secondary">
            {fill(account.of, fa, { limit: formatMoney(CREDIT, fa) })}
          </span>
        </p>
        <Meter percent={Number((debt.amount * 100n) / CREDIT.amount)} />
        <p className={owing ? 'text-sm font-medium text-warning' : 'text-sm text-secondary'}>
          {owing ? account.late : account.due}
        </p>
      </div>
      <Table
        caption={account.caption}
        rows={entries.toReversed()}
        rowKey={({ id }) => id}
        columns={[
          { key: 'what', header: account.columns.what, cell: ({ what }) => what },
          { key: 'day', header: account.columns.day, cell: ({ day }) => day },
          {
            key: 'amount',
            header: account.columns.amount,
            numeric: true,
            cell: ({ amount }) => <MoneyText value={amount} t={t} />,
          },
          {
            key: 'balance',
            header: account.columns.balance,
            numeric: true,
            cell: ({ balance }) => <MoneyText value={balance} t={t} />,
          },
        ]}
      />
      <p className="text-sm text-secondary">{account.note}</p>
    </section>
  );
}

function AddClient({ trigger }: { trigger: ReactElement }) {
  const { addClient } = usePartner();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const { form } = text;
  return (
    <Drawer title={text.add} open={open} onOpenChange={setOpen} trigger={trigger}>
      <Form
        action={async (data) => {
          const name = cleanLine(String(data.get('name') ?? ''));
          const phone = parsePhone(String(data.get('phone') ?? ''));
          const plan = data.get('plan') as Plan | null;
          if (!name || !phone.ok || !plan) {
            return {
              errors: {
                ...(name ? {} : { name: form.nameProblem }),
                ...(phone.ok ? {} : { phone: form.phoneProblem }),
                ...(plan ? {} : { plan: form.planProblem }),
              },
            };
          }
          addClient(name, plan);
          setOpen(false);
          toast({ text: fill(form.saved, fa, { name }) });
        }}
      >
        <TextField name="name" label={form.name} required autoFocus autoComplete="off" />
        <TextField
          name="phone"
          kind="phone"
          label={form.phone}
          hint={form.phoneHint}
          required
          autoComplete="off"
        />
        <RadioGroup
          name="plan"
          label={form.plan}
          required
          options={PLANS.map((value) => ({
            value,
            label: text.plans[value],
            detail: fill(form.price, fa, {
              price: priceText(value),
              full: formatMoney(fullPrice[value], fa),
            }),
          }))}
        />
        <div>
          <SubmitButton>{form.save}</SubmitButton>
        </div>
      </Form>
    </Drawer>
  );
}
