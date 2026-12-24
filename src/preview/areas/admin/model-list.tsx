'use client';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Table } from '@/components/ui/table';
import { useToast } from '@/components/ui/toast';
import { MoneyText } from '@/components/ui/values';
import { useT } from '@/lib/i18n/client';
import { admin } from '@/messages/preview';
import { fa } from '../../business/data';
import { fill } from '../../parts/text';
import type { Stage } from './policy';
import { useAdmin } from './store';

const { model: words } = admin.models;
const NEXT = { draft: 'test', test: 'part', part: 'all' } as const satisfies Partial<
  Record<Stage, Stage>
>;

/** A new model goes step by step: draft, evaluation, a part of the work, everybody. */
export function ModelList() {
  const t = useT();
  const toast = useToast();
  const { models, providers, moveModel } = useAdmin();
  return (
    <div className="grid gap-4">
      <Table
        caption={words.caption}
        rows={models}
        rowKey={({ id }) => id}
        columns={[
          { key: 'name', header: words.columns.name, cell: ({ name }) => name },
          {
            key: 'provider',
            header: words.columns.provider,
            cell: ({ provider }) => providers.find(({ id }) => id === provider)?.name,
          },
          {
            key: 'input',
            header: words.columns.input,
            numeric: true,
            cell: ({ input }) => <MoneyText value={input} t={t} />,
          },
          {
            key: 'output',
            header: words.columns.output,
            numeric: true,
            cell: ({ output }) => <MoneyText value={output} t={t} />,
          },
          {
            key: 'stage',
            header: words.columns.stage,
            cell: ({ stage }) => (
              <Badge tone={stage === 'all' ? 'success' : 'info'}>{words.stages[stage]}</Badge>
            ),
          },
          {
            key: 'next',
            header: words.columns.next,
            cell: ({ id, name, stage }) =>
              stage === 'all' ? (
                <span className="text-secondary">{words.done}</span>
              ) : (
                <Button
                  onClick={() => {
                    const next = NEXT[stage];
                    moveModel(id, next);
                    toast({
                      text: fill(words.moved, fa, { name, stage: words.stages[next] }),
                      action: { label: fa('ui.undo'), onSelect: () => moveModel(id, stage) },
                    });
                  }}
                >
                  {words.next[stage]}
                </Button>
              ),
          },
        ]}
      />
      <p className="text-sm text-secondary">{words.note}</p>
    </div>
  );
}
