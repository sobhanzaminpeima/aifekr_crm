'use client';

import { RadioGroup } from '@/components/ui/choice';
import { useField } from '@/components/ui/field';
import type { Messages } from '@/messages';
import type { Shape } from '@/messages/shape';

export type PlaceTexts = Shape<Messages['staff']>['place'];
export type PlaceOptions = {
  roles: { value: string; label: string; detail: string }[];
  branches: { id: string; name: string }[];
  allBranches: boolean;
  allRecords: boolean;
};
export type PlaceNow = { role: string; branches: 'all' | readonly string[]; ownOnly: boolean };

type PlaceFieldsProps = { texts: PlaceTexts; options: PlaceOptions; now?: PlaceNow };

/** Role, branches and range of records. Only what this person may give is offered. */
export function PlaceFields({ texts, options, now }: PlaceFieldsProps) {
  const { roles, branches, allBranches, allRecords } = options;
  const chosen = now && now.branches !== 'all' ? now.branches : [];
  return (
    <>
      <RadioGroup
        name="role"
        label={texts.role}
        options={roles}
        defaultValue={now?.role}
        required
      />
      {allBranches ? (
        <RadioGroup
          name="branchScope"
          label={texts.branchScope}
          hint={texts.branchHint}
          options={[
            { value: 'all', label: texts.allBranches },
            { value: 'chosen', label: texts.chosenBranches },
          ]}
          defaultValue={now && now.branches !== 'all' ? 'chosen' : 'all'}
          required
        />
      ) : (
        <input type="hidden" name="branchScope" value="chosen" />
      )}
      <Boxes
        name="branches"
        label={texts.branches}
        options={branches.map(({ id, name }) => ({ value: id, label: name }))}
        chosen={allBranches || now ? chosen : branches.length === 1 ? [branches[0]!.id] : []}
      />
      {allRecords ? (
        <RadioGroup
          name="recordScope"
          label={texts.recordScope}
          hint={texts.recordHint}
          options={[
            { value: 'all', label: texts.allRecords },
            { value: 'own', label: texts.ownRecords },
          ]}
          defaultValue={now?.ownOnly ? 'own' : 'all'}
          required
        />
      ) : (
        <input type="hidden" name="recordScope" value="own" />
      )}
    </>
  );
}

type BoxesProps = {
  name: string;
  label: string;
  options: readonly { value: string; label: string }[];
  chosen: readonly string[];
  /** The page shows the problem in another place. */
  quiet?: boolean;
};

/** Several choices under one name. Send them with withLists(). */
export function Boxes({ name, label, options, chosen, quiet }: BoxesProps) {
  const { control, notes } = useField({ name });
  return (
    <fieldset className="grid min-w-0">
      <legend className="text-sm font-medium">{label}</legend>
      {options.map((option) => (
        <label key={option.value} className="flex min-h-control items-center gap-3 text-sm">
          <input
            type="checkbox"
            name={name}
            value={option.value}
            defaultChecked={chosen.includes(option.value)}
            aria-describedby={quiet ? undefined : control['aria-describedby']}
            aria-invalid={control['aria-invalid']}
            className="size-5 shrink-0 accent-action"
          />
          <span className="min-w-0 wrap-anywhere">{option.label}</span>
        </label>
      ))}
      {!quiet && notes}
    </fieldset>
  );
}

/** A server action takes every field only once, so the chosen boxes become one text. */
export function withLists(data: FormData, ...names: string[]): FormData {
  for (const name of names) data.set(name, data.getAll(name).join(','));
  return data;
}
