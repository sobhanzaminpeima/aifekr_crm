'use client';

import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { brandCss, brandFrom } from '@/lib/brand';
import { compare } from '@/messages/preview';
import { ColourTry } from './colour-try';
import { samples, type SampleName } from './samples';

const text = compare.brand;

type Chosen = { colour: string; choose: (colour: string) => void };
const BrandContext = createContext<Chosen | null>(null);

/** Puts the tones of one colour over the tokens, as long as it is shown. A refused one: nothing. */
export function useBrandColour(colour: string) {
  useEffect(() => {
    const brand = brandFrom(colour);
    if (!brand.ok) return;
    // A style sheet made by a script needs no nonce, and it is gone with the next colour.
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(brandCss(brand));
    document.adoptedStyleSheets.push(sheet);
    return () => {
      document.adoptedStyleSheets = document.adoptedStyleSheets.filter((one) => one !== sheet);
    };
  }, [colour]);
}

export function BrandProvider({ children }: { children: ReactNode }) {
  const [colour, choose] = useState<string>(samples.own);
  // Our own colour is in the tokens already.
  useBrandColour(colour === samples.own ? '' : colour);
  return <BrandContext value={{ colour, choose }}>{children}</BrandContext>;
}

/** The colours that the first page offers. The reseller panel has more, also refused ones. */
const NAMES: readonly SampleName[] = ['own', 'green', 'purple', 'yellow', 'blue'];

/** For the owner to try. */
export function BrandTry() {
  const { colour, choose } = useContext(BrandContext)!;
  return (
    <section className="grid max-w-2xl gap-4 border-t border-border pt-8">
      <div>
        <h2 className="text-lg">{text.title}</h2>
        <p className="text-sm text-secondary">{text.text}</p>
      </div>
      <ColourTry
        colour={colour}
        onChange={choose}
        good={text.good}
        fixed={text.fixed}
        names={NAMES}
      />
    </section>
  );
}
