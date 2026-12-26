'use client';

import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { DateField } from '@/components/ui/date/date-field';
import { SelectField } from '@/components/ui/text-field';
import type { Calendar, Day } from '@/lib/time';

type Option = { value: string; label: string };
export type ReportFormProps = {
  action: string;
  texts: Record<
    'data' | 'measure' | 'by' | 'range' | 'from' | 'to' | 'branch' | 'member' | 'show',
    string
  >;
  datasets: readonly (Option & { measures: readonly Option[]; by: readonly Option[] })[];
  ranges: readonly Option[];
  branches: readonly Option[];
  members: readonly Option[];
  zone: string;
  calendar: Calendar;
  now: {
    data: string;
    measure: string;
    by: string;
    range: string;
    from: Day;
    to: Day;
    branch: string;
    member: string;
  };
};

/** The builder. It only makes an address, so a report can be kept as a link and the way back works. */
export function ReportForm(props: ReportFormProps) {
  const { action, texts, datasets, ranges, branches, members, zone, calendar, now } = props;
  const [data, setData] = useState(now.data);
  const [range, setRange] = useState(now.range);
  const about = datasets.find(({ value }) => value === data) ?? datasets[0]!;
  return (
    <form action={action} method="get" className="grid gap-4 sm:grid-cols-2">
      <SelectField
        name="data"
        label={texts.data}
        value={about.value}
        onChange={(event) => setData(event.target.value)}
        options={datasets}
        required
      />
      <SelectField
        key={`m-${about.value}`}
        name="measure"
        label={texts.measure}
        defaultValue={now.measure}
        options={about.measures}
        required
      />
      <SelectField
        key={`b-${about.value}`}
        name="by"
        label={texts.by}
        defaultValue={now.by}
        options={about.by}
        required
      />
      <SelectField
        name="range"
        label={texts.range}
        value={range}
        onChange={(event) => setRange(event.target.value)}
        options={ranges}
        required
      />
      {range === 'own' && (
        <>
          <DateField
            name="from"
            label={texts.from}
            defaultValue={now.from}
            zone={zone}
            calendar={calendar}
            required
          />
          <DateField
            name="to"
            label={texts.to}
            defaultValue={now.to}
            zone={zone}
            calendar={calendar}
            required
          />
        </>
      )}
      {branches.length > 2 && (
        <SelectField
          name="branch"
          label={texts.branch}
          defaultValue={now.branch}
          options={branches}
          required
        />
      )}
      {members.length > 2 && (
        <SelectField
          name="member"
          label={texts.member}
          defaultValue={now.member}
          options={members}
          required
        />
      )}
      <div className="sm:col-span-2">
        <Button type="submit">{texts.show}</Button>
      </div>
    </form>
  );
}
