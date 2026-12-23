'use client';

import { useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Form, SubmitButton } from '@/components/ui/form';
import { Meter } from '@/components/ui/meter';
import { MoneyField } from '@/components/ui/money-field';
import { Drawer } from '@/components/ui/overlay';
import { useToast } from '@/components/ui/toast';
import { compare, formatMoney, parseMoney, type Money } from '@/lib/money';
import { admin } from '@/messages/preview';
import { fa } from '../../business/data';
import { fill } from '../../parts/text';
import type { LimitId } from './data';
import { useAdmin } from './store';

const { limit: words } = admin.models;
const WARN = 80;

export function Limits() {
  const { limits } = useAdmin();
  return (
    <div className="grid max-w-3xl gap-2">
      <p className="text-secondary">{words.text}</p>
      <ul className="divide-y divide-border">
        {(Object.keys(limits) as LimitId[]).map((id) => (
          <LimitRow key={id} id={id} />
        ))}
      </ul>
    </div>
  );
}

function LimitRow({ id }: { id: LimitId }) {
  const { spent, limit } = useAdmin().limits[id];
  const percent = Number((spent.amount * 100n) / limit.amount);
  const level = percent >= 100 ? 'full' : percent >= WARN ? 'near' : undefined;
  return (
    <li className="grid gap-3 py-5 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center sm:gap-x-8">
      <div className="grid gap-2">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <h2 className="text-md">{words.names[id]}</h2>
          {level && <Badge tone={level === 'full' ? 'danger' : 'warning'}>{words[level]}</Badge>}
        </div>
        <Meter
          percent={percent}
          tone={level === 'full' ? 'danger' : level === 'near' ? 'warning' : 'neutral'}
        />
        <p className="flex flex-wrap justify-between gap-x-4 text-sm text-secondary">
          <span>
            {fill(words.used, fa, { spent: formatMoney(spent, fa), limit: formatMoney(limit, fa) })}
          </span>
          <span>{fill(words.percent, fa, { percent })}</span>
        </p>
      </div>
      <ChangeLimit id={id} spent={spent} limit={limit} />
    </li>
  );
}

function ChangeLimit({ id, spent, limit }: { id: LimitId; spent: Money; limit: Money }) {
  const { changeLimit } = useAdmin();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState<Money | null>(limit);
  const name = words.names[id];
  const stops = typed !== null && typed.amount > 0n && compare(typed, spent) <= 0;
  return (
    <Drawer
      title={fill(words.changeOf, fa, { name })}
      description={fill(words.used, fa, {
        spent: formatMoney(spent, fa),
        limit: formatMoney(limit, fa),
      })}
      open={open}
      onOpenChange={(next) => {
        setTyped(limit);
        setOpen(next);
      }}
      trigger={
        <Button aria-label={`${words.change}: ${name}`} className="justify-self-start">
          {words.change}
        </Button>
      }
    >
      <Form
        action={async (data) => {
          const result = parseMoney(String(data.get('limit') ?? ''), 'IRR');
          if (!result.ok || result.money.amount === 0n) return { errors: { limit: words.problem } };
          changeLimit(id, result.money);
          setOpen(false);
          toast({
            text: fill(words.saved, fa, { name }),
            action: { label: fa('ui.undo'), onSelect: () => changeLimit(id, limit) },
          });
        }}
      >
        <MoneyField
          name="limit"
          label={words.field}
          required
          defaultValue={limit}
          onChange={setTyped}
        />
        <p role="status" className="text-sm font-medium text-warning empty:hidden">
          {stops && words.stops}
        </p>
        <div>
          <SubmitButton>{words.save}</SubmitButton>
        </div>
      </Form>
    </Drawer>
  );
}
