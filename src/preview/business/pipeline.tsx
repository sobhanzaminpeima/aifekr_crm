'use client';

import { Stages } from '@/components/stages/stages';
import { add, money } from '@/lib/money';
import { business } from '@/messages/preview';
import { fill } from '../parts/text';
import { fa, moneyText, stages, type StageId } from './data';
import { Page } from './gate';
import { useBusiness } from './store';

const text = business.pipeline;

/** Every request of a customer on its way to the money. */
export function Pipeline() {
  const { deals, moveDeal, nameOf, to } = useBusiness();
  const open = deals.filter(({ stage }) => stage !== 'paid');
  const worth = open.reduce((sum, { amount }) => add(sum, amount), money(0n, 'IRR'));
  const late = open.filter((deal) => deal.late).length;
  return (
    <Page
      title={business.screens.pipeline}
      text={fill(text.sum, fa, {
        count: open.length,
        amount: moneyText(worth),
        late: late > 0 ? fill(text.late, fa, { count: late }) : text.noLate,
      })}
      empty={
        deals.length === 0 && {
          title: fa('ui.stages.noneTitle'),
          text: fa('ui.stages.noneText'),
        }
      }
    >
      <Stages
        stages={stages}
        cards={deals.map((deal) => ({
          ...deal,
          customer: nameOf(deal.person),
          late: deal.late && deal.stage !== 'paid',
          href: to('customers', deal.person),
        }))}
        onMove={async (id, stage) => moveDeal(id, stage as StageId)}
      />
    </Page>
  );
}
