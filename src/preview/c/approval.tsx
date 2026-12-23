'use client';

import { ButtonLink } from '@/components/ui/button';
import { cx } from '@/components/ui/cx';
import { shop, words } from '@/messages/preview';
import { agents, type AgentId } from '../data';
import { Seal } from '@/components/agents/seal';
import { useChosenSlip } from '../use-chosen';
import { useShop } from '../use-shop';
import { isOneOf } from '../view';
import { useView } from '../view-context';
import { SlipC } from './slip';
import { Need, TeamStrip, useTeam } from './team';

const text = words.team;
const agentIds = agents.map(({ id }) => id);

/** A colleague and the suggestion: who asks is as clear as what is asked. */
export function ApprovalC() {
  const { slip: wanted, to } = useView();
  const { slips } = useShop();
  const { chosen } = useChosenSlip();
  const team = useTeam();
  const agent: AgentId | undefined = isOneOf(agentIds, wanted) ? wanted : chosen?.agent;
  if (!agent || !chosen) return null;
  const { needs } = team.find(({ id }) => id === agent)!;
  // The chosen one first, then the others of the same colleague.
  const mine = slips
    .filter((slip) => slip.agent === agent)
    .sort((one, other) => Number(other === chosen) - Number(one === chosen));
  return (
    <div className="mx-auto grid max-w-5xl gap-5 px-4 pt-5 pb-10 @4xl:gap-8 @4xl:px-8 @4xl:pt-8">
      <h1 className="text-xl">{words.screens.approval}</h1>
      <div className="grid gap-5 @4xl:grid-cols-[16rem_minmax(0,1fr)] @4xl:gap-8">
        {/* On a phone the slip already says who asks. */}
        <Profile agent={agent} needs={needs} hidden={mine.length > 0} />
        <div className="grid content-start gap-4">
          {mine.map((slip) => (
            <SlipC key={slip.id} slip={slip} />
          ))}
          {agent === 'responder' && needs > 0 && (
            <ButtonLink href={to('messages')} variant="primary" className="w-fit">
              {text.open}
            </ButtonLink>
          )}
        </div>
      </div>
      <TeamStrip current={agent} className="@4xl:hidden" />
    </div>
  );
}

type ProfileProps = { agent: AgentId; needs: number; hidden: boolean };

function Profile({ agent, needs, hidden }: ProfileProps) {
  const about = shop.agents[agent];
  const rules = [
    [text.alone, about.alone],
    [text.asks, about.asks],
    [text.record, about.record],
  ] as const;
  return (
    <section className={cx('content-start gap-4 @4xl:grid', hidden ? 'hidden' : 'grid')}>
      <div className="flex items-center gap-3">
        <Seal agent={agent} size="lg" />
        <div>
          <h2 className="text-lg">{about.name}</h2>
          <p className="text-sm">
            <Need needs={needs} />
          </p>
        </div>
      </div>
      <dl className="hidden gap-3 text-sm @4xl:grid">
        {rules.map(([label, value]) => (
          <div key={label}>
            <dt className="text-secondary">{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
