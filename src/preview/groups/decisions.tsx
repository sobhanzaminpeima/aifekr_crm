'use client';

import { useState } from 'react';
import {
  ApprovalSlip,
  SlipSkeleton,
  type ApprovalSlipProps,
} from '@/components/approval/approval-slip';
import { EmptyState } from '@/components/ui/states';
import { MoneyText, NumberText } from '@/components/ui/values';
import { WithState } from '@/components/ui/with-state';
import { useT } from '@/lib/i18n/client';
import { groups, shop, words } from '@/messages/preview';
import { amounts, numbers, purchase } from '../data';
import { agentInfo } from '../parts/slip';
import { Clock, fill, Rich } from '../parts/text';
import { piecesOf } from '../use-shop';
import { toLatinDigits } from '@/lib/text/digits';
import type { GroupProps } from './group-page';

type Sample = Omit<ApprovalSlipProps, 'onApprove' | 'onReject' | 'onUndo' | 'decision'>;
type LiveProps = Sample & { done: (edited?: string) => string; fails?: boolean };
const text = groups.decisions;

/** Keeps the decision of the visitor, as the server would. */
function Live({ done, fails, ...slip }: LiveProps) {
  const [decision, setDecision] = useState<ApprovalSlipProps['decision']>();
  return (
    <ApprovalSlip
      {...slip}
      decision={decision}
      onApprove={async (edited) => {
        if (fails) return groups.refused;
        setDecision({ yes: true, text: done(edited), changed: edited !== undefined });
      }}
      onReject={async () => setDecision({ yes: false, text: text.undone })}
      onUndo={slip.again && decision?.yes ? undefined : async () => setDecision(undefined)}
    />
  );
}

export function DecisionsGroup({ state, load }: GroupProps) {
  const t = useT();
  const { silent, stock, coupon, debt } = shop.slips;
  const message = (slip: typeof silent | typeof coupon | typeof debt) => ({
    topic: slip.topic,
    ask: slip.ask,
    to: slip.to,
    why: slip.why,
    source: <Rich text={slip.source} t={t} />,
    yes: slip.yes,
    content: {
      kind: 'message' as const,
      text: fill(slip.message, t),
      shown: <Rich text={slip.message} t={t} />,
    },
    edit: { kind: 'text' as const, label: words.slip.editText, value: fill(slip.message, t) },
    done: () => fill(slip.done, t),
  });
  const pieces = (count: number) => fill(words.slip.pieces, t, { count });
  if (state === 'empty') {
    return <EmptyState title={words.slip.emptyTitle} text={words.slip.emptyText} />;
  }
  return (
    <WithState t={t} state={load} loading={<SlipSkeleton />}>
      <div className="grid gap-x-16 gap-y-12 lg:grid-cols-2">
        <Live
          {...message(silent)}
          agent={agentInfo('followup')}
          when={<Clock time="09:15" />}
          to={state === 'long' ? shop.long.name : silent.to}
          {...(state === 'long' && {
            content: { kind: 'message', text: shop.long.message },
            edit: { kind: 'text', label: words.slip.editText, value: shop.long.message },
          })}
        />
        <Live
          agent={agentInfo('stock')}
          when={<Clock time="08:20" />}
          topic={stock.topic}
          ask={fill(stock.ask, t, { count: purchase.count })}
          to={stock.to}
          content={{
            kind: 'change',
            before: { label: words.slip.before, value: pieces(purchase.now) },
            after: (edited) => ({
              label: words.slip.after,
              value: pieces(purchase.now + piecesOf(edited)),
            }),
          }}
          edit={{
            kind: 'number',
            label: words.slip.editCount,
            value: String(purchase.count),
            check: (value) =>
              /^[1-9]\d{0,2}$/.test(toLatinDigits(value).trim())
                ? undefined
                : words.slip.countProblem,
          }}
          why={stock.why}
          source={stock.source}
          yes={stock.yes}
          done={(edited) => fill(stock.done, t, { count: piecesOf(edited) })}
        />
        <Live
          {...message(coupon)}
          agent={agentInfo('retention')}
          when={<Clock time="09:30" />}
          facts={[
            {
              label: words.slip.people,
              value: <NumberText value={state === 'long' ? 1_284_930 : numbers.people} t={t} />,
            },
            {
              label: words.slip.cost,
              value: <MoneyText value={state === 'long' ? amounts.sales : amounts.cost} t={t} />,
            },
          ]}
          again={{
            title: coupon.confirmTitle,
            text: <Rich text={coupon.confirmText} t={t} />,
            yes: coupon.confirmYes,
          }}
        />
        <div className="grid content-start gap-12">
          <section className="grid gap-4">
            <h2 className="text-sm font-medium text-secondary">{text.failing}</h2>
            <Live
              {...message(debt)}
              agent={agentInfo('finance')}
              when={<Clock time="09:50" />}
              fails
              level={3}
            />
          </section>
          <section className="grid gap-4">
            <h2 className="text-sm font-medium text-secondary">{text.reading}</h2>
            <Live
              {...message(silent)}
              agent={agentInfo('followup')}
              when={<Clock time="09:15" />}
              canDecide={false}
              level={3}
            />
          </section>
        </div>
      </div>
    </WithState>
  );
}
