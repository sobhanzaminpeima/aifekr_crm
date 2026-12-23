'use client';

import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { TextField } from '@/components/ui/text-field';
import { brandCss, brandFrom } from '@/lib/brand';
import { compare } from '@/messages/preview';
import { samples, type SampleName } from './samples';

const text = compare.brand;

type Chosen = { colour: string; choose: (colour: string) => void };
const BrandContext = createContext<Chosen | null>(null);

/** Puts the tones of the reseller over the tokens. A refused colour changes nothing. */
export function BrandProvider({ children }: { children: ReactNode }) {
  const [colour, choose] = useState<string>(samples.own);
  useEffect(() => {
    const brand = brandFrom(colour);
    if (colour === samples.own || !brand.ok) return;
    // A style sheet made by a script needs no nonce, and it is gone with the next colour.
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(brandCss(brand));
    document.adoptedStyleSheets.push(sheet);
    return () => {
      document.adoptedStyleSheets = document.adoptedStyleSheets.filter((one) => one !== sheet);
    };
  }, [colour]);
  return <BrandContext value={{ colour, choose }}>{children}</BrandContext>;
}

function answerTo(colour: string): string {
  const brand = brandFrom(colour);
  if (!brand.ok) return text.problems[brand.problem];
  return brand.light.accent === colour.trim().toLowerCase() ? text.good : text.fixed;
}

/** For the owner to try: one colour in, readable tones or a clear "no" out. */
export function BrandTry() {
  const { colour, choose } = useContext(BrandContext)!;
  const ok = brandFrom(colour).ok;
  return (
    <section className="grid max-w-2xl gap-4 border-t border-border pt-8">
      <div>
        <h2 className="text-lg">{text.title}</h2>
        <p className="text-sm text-secondary">{text.text}</p>
      </div>
      <div role="group" aria-label={text.samples} className="flex flex-wrap gap-2">
        {(Object.keys(samples) as SampleName[]).map((name) => (
          <Button
            key={name}
            aria-pressed={samples[name] === colour}
            onClick={() => choose(samples[name])}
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
        onChange={(event) => choose(event.target.value)}
        className="max-w-40"
        error={ok ? undefined : answerTo(colour)}
      />
      <p role="status" className="text-sm">
        {ok && answerTo(colour)}
      </p>
    </section>
  );
}
