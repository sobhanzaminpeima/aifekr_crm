'use client';

import { CircleAlert, Plus, ShieldCheck } from 'lucide-react';
import { useSearchParams } from 'next/navigation';
import { useState } from 'react';
import { Segments } from '@/components/shell/segments';
import { Button } from '@/components/ui/button';
import { Tabs } from '@/components/ui/tabs';
import { SelectField } from '@/components/ui/text-field';
import { admin, areas } from '@/messages/preview';
import { fa } from '../../business/data';
import { PageBody } from '../../page-body';
import { fill } from '../../parts/text';
import { usePlace } from '../use-place';
import { TASKS } from './data';
import { Limits } from './limits';
import { ModelList } from './model-list';
import { regionOf, resultOf, type Region, type Whereabouts } from './policy';
import { AddProvider, Providers } from './providers';
import { RouteTable } from './routes';
import { useAdmin } from './store';

const text = admin.models;
const REGIONS = Object.keys(text.regions) as Region[];
const WHERE = Object.keys(text.check.places) as Whereabouts[];

/** Which model does which work, where, and for how much. Routes come first: they are the answer. */
export function Models() {
  const { state, load } = usePlace();
  const wanted = useSearchParams().get('tab');
  const tabs = [
    { value: 'routes', label: text.tabs.routes, content: <Routes /> },
    { value: 'providers', label: text.tabs.providers, content: <Providers /> },
    { value: 'models', label: text.tabs.models, content: <ModelList /> },
    { value: 'limits', label: text.tabs.limits, content: <Limits /> },
  ];
  return (
    <PageBody
      state={load}
      title={text.title}
      text={text.text}
      forbidden={areas.forbiddenAdmin}
      empty={
        state === 'empty' && {
          title: text.emptyTitle,
          text: text.emptyText,
          action: (
            <AddProvider
              trigger={
                <Button variant="primary">
                  <Plus aria-hidden />
                  {text.provider.add}
                </Button>
              }
            />
          ),
        }
      }
    >
      <OffNotice />
      <Tabs label={text.label} tabs={tabs} initial={wanted ?? undefined} />
    </PageBody>
  );
}

/** The regions in which no work at all has a permitted model. */
function OffNotice() {
  const { routes, providers, models } = useAdmin();
  const off = REGIONS.filter((region) =>
    TASKS.every((task) => resultOf(routes[region][task], region, providers, models).way === 'off'),
  );
  return (
    <div role="status" className="grid gap-3 empty:hidden">
      {off.map((region) => (
        <div key={region} className="flex max-w-3xl gap-3 rounded-md bg-danger-soft p-4 text-sm">
          <CircleAlert aria-hidden className="size-5 shrink-0 text-danger" />
          <div>
            <p className="font-bold">{fill(text.offTitle, fa, { region: text.regions[region] })}</p>
            <p>{text.offText}</p>
          </div>
        </div>
      ))}
    </div>
  );
}

function Routes() {
  const [region, setRegion] = useState<Region>('iran');
  return (
    <div className="grid grid-cols-1 gap-8">
      <p className="flex max-w-3xl gap-3 text-sm">
        <ShieldCheck aria-hidden className="size-5 shrink-0 text-success" />
        {text.rule}
      </p>
      <section className="grid grid-cols-1 gap-4">
        <Segments
          label={text.region}
          value={region}
          options={REGIONS.map((value) => ({ value, label: text.regions[value] }))}
          onChange={setRegion}
        />
        <RouteTable key={region} region={region} />
      </section>
      <Check />
    </div>
  );
}

/** Answers "where would this conversation go?" with the same rule as the routes. */
function Check() {
  const { routes, providers, models } = useAdmin();
  const [business, setBusiness] = useState<Whereabouts>('abroad');
  const [person, setPerson] = useState<Whereabouts>('iran');
  const region = regionOf(business, person);
  const result = resultOf(routes[region].answer, region, providers, models);
  const options = WHERE.map((value) => ({ value, label: text.check.places[value] }));
  const values = { region: text.regions[region] };
  return (
    <section className="grid max-w-3xl grid-cols-1 gap-4 border-t border-border pt-6">
      <h2 className="text-lg">{text.check.title}</h2>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <SelectField
          name="business"
          label={text.check.business}
          required
          value={business}
          options={options}
          onChange={(event) => setBusiness(event.target.value as Whereabouts)}
        />
        <SelectField
          name="person"
          label={text.check.person}
          required
          value={person}
          options={options}
          onChange={(event) => setPerson(event.target.value as Whereabouts)}
        />
      </div>
      <p role="status" className="font-medium">
        {result.way === 'off'
          ? fill(text.check.off, fa, values)
          : fill(text.check.goes, fa, {
              ...values,
              model: models.find(({ id }) => id === result.model)!.name,
            })}
      </p>
    </section>
  );
}
