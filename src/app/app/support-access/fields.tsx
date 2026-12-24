import { RadioGroup } from '@/components/ui/choice';
import { SelectField } from '@/components/ui/text-field';

export type GivenOptions = {
  hours: { value: string; label: string }[];
  scopes: { value: string; label: string; detail: string }[];
};
type GivenFieldsProps = {
  options: GivenOptions;
  texts: { hours: string; hoursHint?: string; scope: string };
  /** What is chosen at the start. */
  hours: string;
};

/** How long and how much. The smaller permission is always chosen at the start. */
export function GivenFields({ options, texts, hours }: GivenFieldsProps) {
  return (
    <>
      <SelectField
        name="hours"
        label={texts.hours}
        hint={texts.hoursHint}
        options={options.hours}
        defaultValue={hours}
        required
      />
      <RadioGroup
        name="scope"
        label={texts.scope}
        options={options.scopes}
        defaultValue="read"
        required
      />
    </>
  );
}
