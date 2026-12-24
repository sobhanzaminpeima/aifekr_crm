'use client';

import { DateField } from '@/components/ui/date/date-field';
import { DateRangeField } from '@/components/ui/date/date-range-field';
import type { DateSettings } from '@/components/ui/date/settings';
import { Form, SubmitButton } from '@/components/ui/form';
import { useToast } from '@/components/ui/toast';
import { addDays, type Day } from '@/lib/time';
import { checkSampleDates } from './actions';
import type { Texts } from './sample-form';

type SampleDatesProps = {
  texts: Texts['dates'];
  today: Day;
  zone: string;
  holidays: DateSettings['holidays'];
};

export function SampleDates({ texts, today, zone, holidays }: SampleDatesProps) {
  const toast = useToast();
  return (
    <Form
      draft="showcase-dates"
      className="max-w-lg"
      action={async (data) => {
        const { done, ...result } = await checkSampleDates(data);
        if (done) toast({ text: done });
        return result;
      }}
    >
      <DateField
        name="due"
        label={texts.due}
        hint={texts.dueHint}
        {...{ zone, holidays }}
        required
      />
      <DateField
        name="visit"
        label={texts.visit}
        hint={texts.visitHint}
        {...{ zone, holidays }}
        min={today}
        max={addDays(today, 30)}
        disabledDays={[addDays(today, 1)]}
      />
      <DateField name="foreign" label={texts.gregorian} zone={zone} calendar="gregorian" />
      <DateField name="created" label={texts.disabled} zone={zone} defaultValue={today} disabled />
      <DateRangeField name="period" label={texts.period} {...{ zone, holidays }} required />
      <div>
        <SubmitButton>{texts.send}</SubmitButton>
      </div>
    </Form>
  );
}
