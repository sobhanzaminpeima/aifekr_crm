'use client';

import { shop, words } from '@/messages/preview';
import { agents } from '../data';
import { Ask } from '../parts/ask';
import { Did, Report, Sales, SideTitle, Tasks, Today } from '../parts/home';
import { Clock } from '../parts/text';
import { useShop } from '../use-shop';
import { useWork } from '../work';
import { Chat, Said, theirs } from './chat';
import { Column, ColumnTitle, TalkRow } from './list';
import { ShortSlipB, SlipB } from './slip';

const text = words.home;

/** The day as a conversation with the team. */
export function HomeB() {
  const { talks, slips } = useShop();
  const { decisions } = useWork();
  const first = slips.find(({ id }) => !decisions[id]);
  const lead = (
    <>
      <strong className="font-medium text-primary">{shop.agents.lead.name}</strong> ·{' '}
      <Clock time="10:20" />
    </>
  );
  return (
    <div className="flex h-full">
      <Column hidden>
        <ColumnTitle level={2}>{words.talks.list}</ColumnTitle>
        <ul>
          {talks.map((talk) => (
            <TalkRow key={talk.id} talk={talk} current={false} />
          ))}
        </ul>
      </Column>
      <div className="flex min-w-0 grow flex-col">
        <header className="flex h-14 shrink-0 items-center justify-between gap-3 border-b border-border px-4 @4xl:px-8">
          <h1 className="text-md">{words.team.title}</h1>
          <p className="text-sm text-secondary">
            <Today />
          </p>
        </header>
        <Chat label={words.team.toTeam}>
          <Said from="lead" name={lead}>
            <div className={theirs}>
              <p className="font-medium">{text.hello}</p>
              <Report />
            </div>
          </Said>
          {slips.map((slip) =>
            slip === first ? (
              <SlipB key={slip.id} slip={slip} />
            ) : (
              <ShortSlipB key={slip.id} slip={slip} />
            ),
          )}
          <div className="grid gap-4 @4xl:hidden">
            <Said from="lead" name={text.tasks} wide>
              <div className={`${theirs} w-full`}>
                <Tasks />
              </div>
            </Said>
            <Said from="lead" name={text.sales} wide>
              <div className={`${theirs} w-full`}>
                <Sales />
              </div>
            </Said>
          </div>
          <Said from="lead" name={text.team}>
            <ul className={`${theirs} grid gap-1`}>
              {agents.map((agent) => (
                <li key={agent.id}>
                  <strong className="font-medium">{shop.agents[agent.id].name}</strong>{' '}
                  <Did agent={agent} />
                </li>
              ))}
            </ul>
          </Said>
        </Chat>
        <div className="shrink-0 border-t border-border p-2 @4xl:px-8 @4xl:py-3">
          <Ask above className="max-w-2xl" />
        </div>
      </div>
      <div className="hidden w-72 shrink-0 content-start gap-8 overflow-y-auto border-s border-border p-5 @4xl:grid">
        <section className="grid gap-2">
          <SideTitle>{text.tasks}</SideTitle>
          <Tasks className="divide-y divide-border" />
        </section>
        <section className="grid gap-2">
          <SideTitle>{text.sales}</SideTitle>
          <Sales />
        </section>
      </div>
    </div>
  );
}
