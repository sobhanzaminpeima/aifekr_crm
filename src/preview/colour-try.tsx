'use client';

import { Button } from '@/components/ui/button';
import { TextField } from '@/components/ui/text-field';
import { brandFrom } from '@/lib/brand';
import { compare } from '@/messages/preview';
import { samples, type SampleName } from './samples';

const text = compare.brand;

type ColourTryProps = {
  colour: string;
  onChange: (colour: string) => void;
  /** What an accepted colour does here, as it is or a little darker. */
  good: string;
  fixed: string;
  names?: readonly SampleName[];
};

/** For a reseller: one colour in, readable tones or a clear "no" out. */
export function ColourTry(props: ColourTryProps) {
  const { colour, onChange, good, fixed, names = Object.keys(samples) as SampleName[] } = props;
  const brand = brandFrom(colour);
  return (
    <>
      <div role="group" aria-label={text.samples} className="flex flex-wrap gap-2">
        {names.map((name) => (
          <Button
            key={name}
            aria-pressed={samples[name] === colour}
            onClick={() => onChange(samples[name])}
            className="aria-pressed:border-accent aria-pressed:bg-accent-soft"
          >
            <svg aria-hidden viewBox="0 0 10 10">
              <circle cx="5" cy="5" r="5" fill={samples[name]} />
            </svg>
            {text.names[name]}
          </Button>
        ))}
      </div>
      <TextField
        kind="code"
        name="brand"
        required
        label={text.label}
        value={colour}
        maxLength={7}
        onChange={(event) => onChange(event.target.value)}
        className="max-w-40"
        error={brand.ok ? undefined : text.problems[brand.problem]}
      />
      <p role="status" className="text-sm">
        {brand.ok && (brand.light.accent === colour.trim().toLowerCase() ? good : fixed)}
      </p>
    </>
  );
}
