'use client';

import { useState } from 'react';
import { WaitingDot, WaitingText } from '@/components/agents/waiting';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { useToast } from '@/components/ui/toast';
import { Ltr } from '@/components/ui/values';
import { brandFrom, type BrandTones } from '@/lib/brand';
import { areas, partner } from '@/messages/preview';
import { useBrandColour } from '../../brand';
import { ColourTry } from '../../colour-try';
import { fa } from '../../business/data';
import { PageBody } from '../../page-body';
import type { SampleName } from '../../samples';
import { usePlace } from '../use-place';
import { usePartner } from './store';

const text = partner.brand;
const NAMES: readonly SampleName[] = ['green', 'purple', 'own', 'blue', 'red', 'yellow', 'grey'];

/** One colour, tried on the page itself. A refused one changes nothing and says why. */
export function BrandPage() {
  const { load } = usePlace();
  return (
    <PageBody state={load} title={text.title} text={text.text} forbidden={areas.forbiddenPartner}>
      <Try />
    </PageBody>
  );
}

function Try() {
  const { colour: mine, setColour: setMine } = usePartner();
  const toast = useToast();
  const [colour, setColour] = useState(mine);
  const brand = brandFrom(colour);
  const isNew = colour.trim().toLowerCase() !== mine;
  useBrandColour(brand.ok && isNew ? colour : '');
  return (
    <div className="grid gap-x-16 gap-y-10 lg:grid-cols-2">
      <section className="grid content-start gap-4">
        <ColourTry
          colour={colour}
          onChange={setColour}
          good={text.good}
          fixed={text.fixed}
          names={NAMES}
        />
        {isNew && (
          <div className="grid gap-3 border-t border-border pt-4">
            <p className="text-sm">{brand.ok ? text.trying : text.refused}</p>
            <div className="flex flex-wrap gap-2">
              {brand.ok && (
                <Button
                  variant="primary"
                  onClick={() => {
                    const next = colour.trim().toLowerCase();
                    setMine(next);
                    setColour(next);
                    toast({
                      text: text.saved,
                      action: {
                        label: fa('ui.undo'),
                        onSelect: () => {
                          setMine(mine);
                          setColour(mine);
                        },
                      },
                    });
                  }}
                >
                  {text.save}
                </Button>
              )}
              <Button onClick={() => setColour(mine)}>{text.reset}</Button>
            </div>
          </div>
        )}
      </section>
      <div className="grid content-start gap-8">
        {brand.ok && (
          <section className="grid gap-3">
            <h2 className="text-md">{text.result}</h2>
            <Tones label={text.light} tones={brand.light} />
            <Tones label={text.dark} tones={brand.dark} />
          </section>
        )}
        <section className="grid gap-3">
          <h2 className="text-md">{text.fixedTitle}</h2>
          <p className="text-sm text-secondary">{text.fixedText}</p>
          <ul className="flex flex-wrap items-center gap-x-6 gap-y-2 text-sm">
            <li className="flex items-center gap-2">
              <WaitingDot />
              <WaitingText>{text.waiting}</WaitingText>
            </li>
            <li>
              <Badge tone="success">{text.success}</Badge>
            </li>
            <li>
              <Badge tone="danger">{text.danger}</Badge>
            </li>
          </ul>
        </section>
      </div>
    </div>
  );
}

/** The computed colours are data here, so they are drawn as shapes and not as styles. */
function Tones({ label, tones }: { label: string; tones: BrandTones }) {
  const shown = [
    [text.tones.action, tones['action-bg']],
    [text.tones.hover, tones['action-hover']],
    [text.tones.soft, tones['accent-soft']],
  ] as const;
  return (
    <div className="grid gap-1 text-sm">
      <h3 className="font-normal text-secondary">{label}</h3>
      <ul className="grid grid-cols-3 gap-2">
        {shown.map(([name, value]) => (
          <li key={name} className="grid min-w-0 gap-1">
            <svg aria-hidden className="h-12 w-full rounded-md border border-border">
              <rect width="100%" height="100%" fill={value} />
            </svg>
            <span>{name}</span>
            <Ltr>{value}</Ltr>
          </li>
        ))}
      </ul>
    </div>
  );
}
