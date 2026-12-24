'use client';

import { useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { RadioGroup } from '@/components/ui/choice';
import { Form, SubmitButton, type FormResult } from '@/components/ui/form';
import { Drawer } from '@/components/ui/overlay';
import { Table } from '@/components/ui/table';
import { useToast } from '@/components/ui/toast';
import { formatMoney } from '@/lib/money';
import { admin } from '@/messages/preview';
import { fa } from '../../business/data';
import { fill } from '../../parts/text';
import { TASKS, type Task } from './data';
import { refusalOf, resultOf, type Region } from './policy';
import { useAdmin } from './store';

const text = admin.models;
const { route: words } = text;
const NONE = 'none';

export function RouteTable({ region }: { region: Region }) {
  const { routes, providers, models, finishRoute, undoRoute } = useAdmin();
  const toast = useToast();
  const nameOf = (id?: string) => models.find((one) => one.id === id)?.name ?? words.none;
  const rows = TASKS.map((task) => {
    const route = routes[region][task];
    return { task, ...route, now: resultOf(route, region, providers, models).way };
  });
  return (
    <Table
      caption={fill(words.caption, fa, { region: text.regions[region] })}
      rows={rows}
      rowKey={({ task }) => task}
      columns={[
        {
          key: 'task',
          header: words.columns.task,
          cell: ({ task, before }) => (
            <span className="grid justify-items-start gap-1">
              {text.tasks[task]}
              {before && <Badge tone="info">{words.part}</Badge>}
            </span>
          ),
        },
        { key: 'main', header: words.columns.main, cell: ({ main }) => nameOf(main) },
        { key: 'spare', header: words.columns.spare, cell: ({ spare }) => nameOf(spare) },
        {
          key: 'limits',
          header: words.columns.limits,
          cell: ({ seconds, cost }) =>
            fill(words.limit, fa, { seconds, cost: formatMoney(cost, fa) }),
        },
        {
          key: 'now',
          header: words.columns.now,
          cell: ({ now }) => (
            <Badge tone={now === 'main' ? 'success' : now === 'spare' ? 'warning' : 'danger'}>
              {words[now]}
            </Badge>
          ),
        },
        {
          key: 'change',
          header: words.columns.change,
          cell: ({ task, before }) =>
            before ? (
              <span className="flex flex-wrap gap-2">
                <Button
                  onClick={() => {
                    finishRoute(region, task);
                    toast({ text: fill(words.all, fa, { task: text.tasks[task] }) });
                  }}
                >
                  {words.everyone}
                </Button>
                <Button
                  variant="quiet"
                  onClick={() => {
                    undoRoute(region, task);
                    toast({ text: fill(words.undone, fa, { task: text.tasks[task] }) });
                  }}
                >
                  {words.back}
                </Button>
              </span>
            ) : (
              <ChangeRoute region={region} task={task} />
            ),
        },
      ]}
    />
  );
}

/** Shows every model, also the refused ones with the reason, so that nobody searches for them. */
function ChangeRoute({ region, task }: { region: Region; task: Task }) {
  const { routes, providers, models, changeRoute } = useAdmin();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const route = routes[region][task];
  const title = fill(words.changeOf, fa, {
    task: text.tasks[task],
    region: text.regions[region],
  });
  const options = models.map(({ id, name }) => {
    const refusal = refusalOf(id, region, providers, models);
    return {
      value: id,
      label: name,
      detail: refusal && words.refusals[refusal],
      disabled: refusal !== undefined,
    };
  });
  return (
    <Drawer
      title={title}
      description={words.saveText}
      open={open}
      onOpenChange={setOpen}
      trigger={<Button aria-label={`${words.change}: ${text.tasks[task]}`}>{words.change}</Button>}
    >
      <Form
        action={async (data): Promise<FormResult | void> => {
          const main = String(data.get('main') ?? '');
          const chosen = String(data.get('spare') ?? NONE);
          const spare = chosen === NONE ? undefined : chosen;
          // The form only helps. The same rule decides again when the work is done.
          const refusal = refusalOf(main, region, providers, models);
          if (refusal) return { errors: { main: words.refusals[refusal] } };
          const refusedSpare = spare && refusalOf(spare, region, providers, models);
          if (refusedSpare) return { errors: { spare: words.refusals[refusedSpare] } };
          if (main === spare) return { errors: { spare: words.same } };
          changeRoute(region, task, { main, spare });
          setOpen(false);
          toast({ text: fill(words.saved, fa, { task: text.tasks[task] }) });
        }}
      >
        <RadioGroup
          name="main"
          label={words.columns.main}
          required
          defaultValue={route.main}
          options={options}
        />
        <RadioGroup
          name="spare"
          label={words.columns.spare}
          required
          defaultValue={route.spare ?? NONE}
          options={[{ value: NONE, label: words.noSpare, detail: words.noSpareText }, ...options]}
        />
        <div>
          <SubmitButton>{words.save}</SubmitButton>
        </div>
      </Form>
    </Drawer>
  );
}
