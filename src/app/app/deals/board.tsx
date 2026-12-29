'use client';
import { type ReactNode, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { cx } from '@/components/ui/cx';

type Card = { id: string; body: ReactNode };
type Lane = { id: string; label: string; lost: boolean; cards: Card[] };

export function Board({
  lanes,
  edit,
  empty,
  initial,
  label,
}: {
  lanes: Lane[];
  edit: boolean;
  empty: string;
  initial: string;
  label: string;
}) {
  const [selected, select] = useState(initial);
  const dragging = useRef<HTMLElement | null>(null);
  function drop(stage: Lane) {
    const card = dragging.current;
    dragging.current = null;
    if (!card) return;
    const form = card.querySelector('form');
    const target = form?.querySelector<HTMLInputElement>(
      'input[name="stageId"][value="' + stage.id + '"]',
    );
    if (!form || !target || card.dataset.stage === stage.id) return;
    target.click();
    const details = form.closest('details');
    if (details) details.open = true;
    if (stage.lost) {
      form.querySelector<HTMLInputElement>('[name="reason"]')?.focus();
      return;
    }
    form.requestSubmit();
  }
  return (
    <>
      <div className="flex flex-wrap gap-2 md:hidden">
        {lanes.map((stage) => (
          <Button
            key={stage.id}
            aria-pressed={selected === stage.id}
            variant={selected === stage.id ? 'primary' : 'secondary'}
            onClick={() => select(stage.id)}
          >
            {stage.label}
          </Button>
        ))}
      </div>
      <div
        tabIndex={0}
        role="region"
        aria-label={label}
        className="flex min-w-0 gap-3 overflow-x-auto pb-4"
      >
        {lanes.map((stage) => (
          <section
            key={stage.id}
            onDragOver={(e) => {
              if (dragging.current) e.preventDefault();
            }}
            onDrop={(e) => {
              e.preventDefault();
              drop(stage);
            }}
            className={cx(
              'w-full shrink-0 rounded-xl bg-surface-2 p-3 md:block md:w-auto md:min-w-48 md:flex-1',
              stage.id !== selected && 'hidden',
            )}
          >
            <h2 className="mb-3 text-base wrap-anywhere">{stage.label}</h2>
            <div className="grid gap-3">
              {stage.cards.length ? (
                stage.cards.map((card) => (
                  <article
                    data-stage={stage.id}
                    key={card.id}
                    id={'deal-' + card.id}
                    className="grid min-w-0 gap-3 rounded-lg border border-border bg-surface-1 p-3 wrap-anywhere"
                    draggable={edit}
                    onDragStart={(e) => {
                      dragging.current = e.currentTarget;
                      e.dataTransfer.effectAllowed = 'move';
                      e.dataTransfer.setData('text/plain', '');
                    }}
                    onDragEnd={() => {
                      dragging.current = null;
                    }}
                  >
                    {card.body}
                  </article>
                ))
              ) : (
                <p className="py-4 text-center text-sm text-secondary">{empty}</p>
              )}
            </div>
          </section>
        ))}
      </div>
    </>
  );
}
