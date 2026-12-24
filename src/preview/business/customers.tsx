'use client';

import { UserRoundPlus } from 'lucide-react';
import { useState } from 'react';
import { FilterBar, type Chosen } from '@/components/lists/filter-bar';
import { Badge } from '@/components/ui/badge';
import { Button, TextLink } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/states';
import { Table } from '@/components/ui/table';
import { MixedText } from '@/components/ui/values';
import { searchText } from '@/lib/text/normalize';
import { business } from '@/messages/preview';
import { fill } from '../parts/text';
import { fa } from './data';
import { AddPerson } from './forms';
import { Page } from './gate';
import { useBusiness } from './store';

const text = business.people;
const { columns } = text;

export function Customers() {
  const { persons, words, to } = useBusiness();
  const [search, setSearch] = useState('');
  const [chosen, setChosen] = useState<Chosen>({});
  const filters = (['city', 'channel'] as const).map((id) => ({
    id,
    label: columns[id],
    options: [...new Set(persons.map((one) => one[id]))].map((value) => ({ value, label: value })),
  }));
  const rows = persons.filter(
    (one) =>
      searchText(`${one.name} ${one.city}`).includes(searchText(search)) &&
      filters.every(({ id }) => !chosen[id] || chosen[id].includes(one[id])),
  );
  const names = { one: words.one };
  const button = (
    <AddPerson
      trigger={
        <Button variant="primary">
          <UserRoundPlus aria-hidden />
          {words.add}
        </Button>
      }
    />
  );
  return (
    <Page
      title={words.many}
      actions={button}
      empty={
        persons.length === 0 && {
          title: fill(text.emptyTitle, fa, names),
          text: fill(text.emptyText, fa, names),
          action: button,
        }
      }
    >
      <FilterBar
        searchHint={text.hint}
        search={search}
        onSearch={setSearch}
        filters={filters}
        chosen={chosen}
        onChange={setChosen}
        result={fill(text.result, fa, { ...names, count: rows.length })}
      />
      {rows.length === 0 ? (
        <EmptyState title={text.none} text={text.noneText} />
      ) : (
        <Table
          caption={words.many}
          rows={rows}
          rowKey={({ id }) => id}
          columns={[
            {
              key: 'name',
              header: columns.name,
              cell: ({ id, name, unhappy }) => (
                <span className="flex flex-wrap items-center gap-x-2">
                  <TextLink
                    href={to('customers', id)}
                    className="-my-2 inline-flex min-h-control items-center py-2 @xl:my-0 @xl:min-h-8 @xl:py-0"
                  >
                    {name}
                  </TextLink>
                  {unhappy && <Badge tone="warning">{business.talks.mood}</Badge>}
                </span>
              ),
            },
            {
              key: 'next',
              header: columns.next,
              cell: ({ next }) =>
                next ? (
                  <>
                    <MixedText>{next.text}</MixedText>{' '}
                    {next.late && <Badge tone="warning">{fa('ui.customer.late')}</Badge>}
                  </>
                ) : (
                  <span className="text-secondary">{fa('ui.customer.noNext')}</span>
                ),
            },
            { key: 'city', header: columns.city, cell: ({ city }) => city },
            {
              key: 'channel',
              header: columns.channel,
              cell: ({ channel }) => channel,
              wideOnly: true,
            },
          ]}
        />
      )}
    </Page>
  );
}
