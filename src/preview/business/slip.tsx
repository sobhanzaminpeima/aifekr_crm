'use client';

import { ApprovalSlip, type ApprovalSlipProps } from '@/components/approval/approval-slip';
import { NumberText } from '@/components/ui/values';
import { useT } from '@/lib/i18n/client';
import { toLatinDigits } from '@/lib/text/digits';
import { business } from '@/messages/preview';
import { Clock, fill, Rich } from '../parts/text';
import { fa, PURCHASE, type Slip } from './data';
import { useBusiness, type Decision } from './store';

const text = business.approvals;
type SlipWithAnswer = Slip & { decision?: Decision };

const piecesIn = (typed: string | undefined): number | undefined => {
  if (typed === undefined) return PURCHASE.count;
  const count = Number(toLatinDigits(typed.trim()) || NaN);
  return Number.isInteger(count) && count > 0 && count < 1000 ? count : undefined;
};

/** One suggestion of the team on the approval slip of the product. */
export function BusinessSlip({
  slip,
  ...rest
}: { slip: SlipWithAnswer } & Pick<ApprovalSlipProps, 'large' | 'level'>) {
  const t = useT();
  const { infoOf, decide, takeBack } = useBusiness();
  const { decision, message, risky } = slip;
  const pieces = (count: number) => (
    <Rich text={text.pieces} values={{ count: <NumberText value={count} t={t} /> }} t={t} />
  );
  // Only the purchase of the stock agent changes a number.
  const count = piecesIn(decision?.edited) ?? PURCHASE.count;
  const withCount = (one: string) => (message ? one : fill(one, fa, { count }));
  const soon = decision?.yes && !decision.settled && message;
  return (
    <ApprovalSlip
      {...rest}
      agent={infoOf(slip.agent)}
      when={<Clock time={slip.time} />}
      topic={slip.topic}
      // A percentage must stay on one line while the Persian font loads.
      ask={withCount(slip.ask).replace(/([۰-۹]) (?=درصد)/gu, '$1\u00a0')}
      to={slip.to}
      facts={
        risky && [
          { label: text.people, value: risky.people },
          { label: text.cost, value: risky.cost },
        ]
      }
      content={
        message
          ? { kind: 'message', text: decision?.edited ?? message }
          : {
              kind: 'change',
              before: { label: text.before, value: pieces(PURCHASE.now) },
              after: (typed) => ({
                label: text.after,
                value: pieces(PURCHASE.now + (piecesIn(typed) ?? PURCHASE.count)),
              }),
            }
      }
      edit={
        message
          ? { kind: 'text', label: text.editText, value: message }
          : {
              kind: 'number',
              label: text.editCount,
              value: String(PURCHASE.count),
              check: (typed) => (piecesIn(typed) ? undefined : text.countProblem),
            }
      }
      why={slip.why}
      source={slip.source}
      yes={slip.yes}
      again={risky && { title: risky.title, text: risky.text, yes: risky.yes }}
      decision={
        decision && {
          yes: decision.yes,
          changed: decision.edited !== undefined,
          text: !decision.yes ? text.rejected : soon ? text.soon : withCount(slip.done),
        }
      }
      onApprove={async (edited) => decide(slip, true, edited)}
      onReject={async () => decide(slip, false)}
      onUndo={
        decision && !(decision.settled && decision.yes) ? async () => takeBack(slip) : undefined
      }
    />
  );
}
