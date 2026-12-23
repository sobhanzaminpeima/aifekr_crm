'use client';

import { useState } from 'react';
import type { StageCard } from '@/components/stages/cards';
import { Stages } from '@/components/stages/stages';
import { money } from '@/lib/money';
import { groups, shop } from '@/messages/preview';
import { codes } from '../data';
import type { GroupProps } from './group-page';
import { groupHref } from './names';

const { names, cards: texts, refused } = groups.stages;
type StageId = keyof typeof names;
const stages = (Object.keys(names) as StageId[]).map((id) => ({ id, name: names[id] }));

const card = (
  id: keyof typeof texts,
  stage: StageId,
  toman: bigint,
  more: Partial<StageCard> = {},
): StageCard => ({
  id,
  stage,
  ...texts[id],
  title: texts[id].title.replace('{model}', codes.model),
  amount: money(toman * 10n, 'IRR'),
  href: groupHref('customer'),
  ...more,
});
const samples: readonly StageCard[] = [
  card('uniform', 'new', 86_000_000n),
  card('hoodie', 'new', 21_600_000n, { owner: groups.talk.colleague }),
  card('coat', 'price', 38_400_000n, { late: true }),
  card('scarf', 'price', 9_800_000n),
  card('gift', 'wait', 54_000_000n, { owner: groups.talk.colleague }),
  card('shirt', 'wait', 4_850_000n, { late: true }),
  card('jeans', 'paid', 2_460_000n),
];

export function StagesGroup({ state, load }: GroupProps) {
  const [cards, setCards] = useState(() =>
    state === 'long'
      ? samples.map((one) => ({
          ...one,
          customer: shop.long.name,
          amount: money(98_765_432_100_000n, 'IRR'),
        }))
      : samples,
  );
  return (
    <Stages
      stages={stages}
      cards={state === 'empty' ? [] : cards}
      state={load}
      onMove={async (id, stage) => {
        // This one always fails, to show the way back.
        if (id === 'gift') return refused;
        setCards((all) => all.map((one) => (one.id === id ? { ...one, stage } : one)));
      }}
    />
  );
}
