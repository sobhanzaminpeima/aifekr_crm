'use client';

import { Archive, Tag, UserRoundPlus } from 'lucide-react';
import { useState } from 'react';
import { BulkBar } from '@/components/lists/bulk-bar';
import { FilterBar, type Chosen } from '@/components/lists/filter-bar';
import { SavedViews, type SavedView } from '@/components/lists/saved-views';
import { EmptyState } from '@/components/ui/states';
import { Table } from '@/components/ui/table';
import { ToastProvider, useToast } from '@/components/ui/toast';
import { MoneyText } from '@/components/ui/values';
import { WithState } from '@/components/ui/with-state';
import { useT } from '@/lib/i18n/client';
import { searchText } from '@/lib/text/normalize';
import { groups, shop } from '@/messages/preview';
import { shopIn } from '../data';
import { fill } from '../parts/text';
import type { GroupProps } from './group-page';

const text = groups.lists;
const people = shopIn('normal').talks.map(({ id, kind, name, bought }) => ({
  id,
  name,
  city: shop.talks[kind].city as string,
  channel: shop.talks[kind].channel as string,
  bought: bought.total,
}));
const optionsOf = (field: 'city' | 'channel') =>
  [...new Set(people.map((one) => one[field]))].map((value) => ({ value, label: value }));
const filters = [
  { id: 'city', label: text.filters.city, options: optionsOf('city') },
  { id: 'channel', label: text.filters.channel, options: optionsOf('channel') },
] as const;

type View = SavedView & { chosen: Chosen };
const ready: readonly View[] = [
  { id: 'all', name: text.views.all, count: people.length, chosen: {} },
  { id: 'tehran', name: text.views.tehran, own: true, chosen: { city: [shop.talks.maryam.city] } },
  {
    id: 'telegram',
    name: text.views.telegram,
    shared: true,
    chosen: { channel: [shop.talks.maryam.channel] },
  },
];
/** The same whatever the order of choosing was. */
const same = (one: Chosen, other: Chosen) => {
  const sorted = (chosen: Chosen) =>
    JSON.stringify(
      Object.entries(chosen)
        .map(([id, values]) => [id, [...values].sort()])
        .sort(),
    );
  return sorted(one) === sorted(other);
};

export const ListsGroup = (props: GroupProps) => (
  <ToastProvider>
    <Lists {...props} />
  </ToastProvider>
);

function Lists({ state, load }: GroupProps) {
  const t = useT();
  const toast = useToast();
  const [views, setViews] = useState(ready);
  const [current, setCurrent] = useState('all');
  const [chosen, setChosen] = useState<Chosen>({});
  const [search, setSearch] = useState('');
  const [picked, setPicked] = useState<readonly string[]>([]);
  const all =
    state === 'long'
      ? people.map((one, index) => (index % 2 ? one : { ...one, name: shop.long.name }))
      : state === 'empty'
        ? []
        : people;
  const rows = all.filter(
    (one) =>
      searchText(`${one.name} ${one.city}`).includes(searchText(search)) &&
      filters.every(({ id }) => !chosen[id] || chosen[id].includes(one[id])),
  );
  const open = views.find(({ id }) => id === current)!;
  const change = (id: string, next: Partial<View>) =>
    setViews((now) => now.map((one) => (one.id === id ? { ...one, ...next } : one)));
  const action = (label: string, icon: React.ReactNode) => ({
    label,
    icon,
    async onSelect() {
      toast({ text: fill(text.done, t, { action: label, count: picked.length }) });
      setPicked([]);
    },
  });
  return (
    <WithState t={t} state={load}>
      <div className="grid min-w-0 gap-5">
        <SavedViews
          views={views}
          current={current}
          changed={!same(open.chosen, chosen)}
          onOpen={(id) => {
            setCurrent(id);
            setChosen(views.find((one) => one.id === id)!.chosen);
          }}
          onSave={async (name) => {
            const id = `own-${views.length}`;
            setViews((now) => [...now, { id, name, own: true, chosen }]);
            setCurrent(id);
          }}
          onUpdate={async (id) => change(id, { chosen })}
          onRename={async (id, name) => change(id, { name })}
          onRemove={async (id) => {
            setCurrent('all');
            setChosen({});
            setViews((now) => now.filter((one) => one.id !== id));
          }}
        />
        <FilterBar
          searchHint={text.searchHint}
          search={search}
          onSearch={setSearch}
          filters={filters}
          chosen={chosen}
          onChange={setChosen}
          result={fill(text.result, t, { count: rows.length })}
        />
        {rows.length === 0 ? (
          <EmptyState title={text.none} text={text.searchHint} />
        ) : (
          <Table
            caption={text.caption}
            rows={rows}
            rowKey={({ id }) => id}
            choice={{
              header: text.columns.choose,
              label: ({ name }) => fill(text.choose, t, { name }),
              isOn: ({ id }) => picked.includes(id),
              onToggle: ({ id }) =>
                setPicked((now) =>
                  now.includes(id) ? now.filter((one) => one !== id) : [...now, id],
                ),
            }}
            columns={[
              { key: 'name', header: text.columns.name, cell: ({ name }) => name },
              { key: 'city', header: text.columns.city, cell: ({ city }) => city },
              { key: 'channel', header: text.columns.channel, cell: ({ channel }) => channel },
              {
                key: 'bought',
                header: text.columns.bought,
                numeric: true,
                cell: ({ bought }) => <MoneyText value={bought} t={t} />,
              },
            ]}
          />
        )}
        <BulkBar
          count={picked.length}
          total={rows.length}
          onAll={() => setPicked(rows.map(({ id }) => id))}
          onClear={() => setPicked([])}
          actions={[
            action(text.actions.tag, <Tag aria-hidden />),
            action(text.actions.give, <UserRoundPlus aria-hidden />),
            action(text.actions.archive, <Archive aria-hidden />),
          ]}
        />
      </div>
    </WithState>
  );
}
