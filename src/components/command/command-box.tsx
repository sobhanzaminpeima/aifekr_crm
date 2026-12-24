'use client';

import { Autocomplete } from '@base-ui/react/autocomplete';
import { Dialog } from '@base-ui/react/dialog';
import { Search } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEffect, useState, type ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { cx } from '@/components/ui/cx';
import { backdropClass } from '@/components/ui/overlay';
import { itemClass } from '@/components/ui/popup';
import { useAct, type Answer } from '@/components/ui/use-act';
import { MixedText } from '@/components/ui/values';
import { useT } from '@/lib/i18n/client';
import { cleanLine } from '@/lib/text/normalize';

export type CommandItem = {
  id: string;
  label: string;
  /** A second line: the phone of a customer, the state of an order. */
  detail?: string;
  icon?: ReactNode;
  href: string;
};
export type CommandGroup = { label: string; items: readonly CommandItem[] };

type CommandBoxProps = {
  /** Shown before anything is typed: the places of the menu, and what was open last. */
  start: readonly CommandGroup[];
  /** Customers, orders and pages for these words, only what this person may see. */
  onSearch: (text: string, signal: AbortSignal) => Promise<readonly CommandGroup[]>;
  /** Gives the words to the Team lead as an order. It stays open and shows a problem. */
  onAsk?: (text: string) => Answer;
  className?: string;
  /** Says what it is also on a phone, where it is only an icon in the bar of a frame. */
  labelled?: boolean;
};

type Found = { text: string; groups: readonly CommandGroup[] } | { text: string; failed: true };
type Entry = { value: string; label: string; item?: CommandItem };

const WAIT_MS = 200;
const ASK = 'ask';

/**
 * «چه کاری انجام بدهم؟»: finds a customer, an order or a page, or gives the words to the Team lead.
 * It opens with its button, or with Ctrl+K (Cmd+K) from everywhere. Put it once in a frame.
 */
export function CommandBox({ start, onSearch, onAsk, className, labelled }: CommandBoxProps) {
  const t = useT();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  const [found, setFound] = useState<Found>();
  const { act, busy, problem, setProblem } = useAct();
  const words = cleanLine(text);

  useEffect(() => {
    // `code` is the key itself, so it also works while the keyboard writes Persian.
    const onKey = (event: KeyboardEvent) => {
      if (event.code !== 'KeyK' || !(event.ctrlKey || event.metaKey)) return;
      if (event.altKey || event.shiftKey) return;
      event.preventDefault();
      setOpen(true);
    };
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  }, []);

  useEffect(() => {
    if (!open || !words) return;
    const stop = new AbortController();
    const timer = setTimeout(() => {
      onSearch(words, stop.signal).then(
        (groups) => !stop.signal.aborted && setFound({ text: words, groups }),
        () => !stop.signal.aborted && setFound({ text: words, failed: true }),
      );
    }, WAIT_MS);
    return () => {
      clearTimeout(timer);
      stop.abort();
    };
  }, [open, words, onSearch]);

  // While new results are on the way, the old ones stay, so that nothing flickers.
  const waiting = words !== '' && found?.text !== words;
  const failed = !waiting && found && 'failed' in found;
  const groups = words ? (found && 'groups' in found ? found.groups : []) : start;
  const entries: { label: string; items: Entry[] }[] = groups
    .filter(({ items }) => items.length > 0)
    .map(({ label, items }) => ({
      label,
      items: items.map((item) => ({ value: item.id, label: item.label, item })),
    }));
  if (onAsk && words) {
    entries.push({
      label: '',
      items: [{ value: ASK, label: t('ui.command.ask', { text: words }) }],
    });
  }
  const none = words !== '' && !waiting && !failed && groups.every(({ items }) => !items.length);

  function change(next: boolean) {
    setOpen(next);
    if (next) return;
    setText('');
    setFound(undefined);
    setProblem(undefined);
  }
  function choose({ item }: Entry) {
    if (item) {
      change(false);
      router.push(item.href);
    } else if (onAsk)
      act(
        () => onAsk(words),
        () => change(false),
      );
  }
  return (
    <Dialog.Root open={open} onOpenChange={change}>
      <Dialog.Trigger
        render={
          <Button
            aria-keyshortcuts="Control+K Meta+K"
            className={cx('justify-start font-normal', className)}
          >
            <Search aria-hidden />
            <span
              className={cx('grow text-start', labelled ? '@max-xs:sr-only' : 'max-lg:sr-only')}
            >
              {t('ui.command.label')}
            </span>
            <kbd
              aria-hidden
              dir="ltr"
              className="hidden text-xs text-secondary lg:pointer-fine:block"
            >
              {t('ui.command.keys')}
            </kbd>
          </Button>
        }
      />
      <Dialog.Portal>
        <Dialog.Backdrop className={backdropClass} />
        <Dialog.Popup
          aria-label={t('ui.command.label')}
          className="fixed inset-x-0 top-0 z-40 mx-auto flex max-h-dvh w-full max-w-xl flex-col bg-surface-1 shadow-float transition-opacity data-starting-style:opacity-0 data-ending-style:opacity-0 sm:top-[12dvh] sm:max-h-[70dvh] sm:rounded-lg"
        >
          <Autocomplete.Root
            inline
            open
            mode="none"
            autoHighlight="always"
            items={entries}
            itemToStringValue={(entry: Entry) => entry.label}
            value={text}
            onValueChange={(value, { reason }) => {
              // Choosing an item must not write its name into the field.
              if (reason === 'item-press') return;
              setProblem(undefined);
              setText(value);
            }}
          >
            <div className="flex items-center gap-2 border-b-2 border-border ps-4 pe-2 focus-within:border-accent">
              <Search aria-hidden className="size-5 shrink-0 text-secondary" />
              <Autocomplete.Input
                aria-label={t('ui.command.label')}
                placeholder={t('ui.command.label')}
                enterKeyHint="go"
                // The line below the whole row shows the focus.
                className="min-h-14 min-w-0 grow bg-transparent px-1 text-md outline-none placeholder:text-secondary"
              />
              <Dialog.Close render={<Button variant="quiet">{t('ui.close')}</Button>} />
            </div>
            <div
              role="status"
              className="px-4 text-sm text-secondary not-empty:py-3 has-[.sr-only]:p-0"
            >
              {!words && t('ui.command.hint')}
              {waiting && entries.every(({ items }) => items[0]?.value === ASK) && (
                <span className="late">{t('ui.command.searching')}</span>
              )}
              {failed && t('ui.command.failed')}
              {none && t('ui.command.none')}
            </div>
            <p role="alert" className="px-4 pb-2 text-sm text-danger empty:hidden">
              {problem}
            </p>
            <Autocomplete.List
              aria-label={t('ui.command.results')}
              aria-busy={waiting || busy || undefined}
              className="min-h-0 overflow-y-auto overscroll-contain p-2 pt-0 empty:hidden"
            >
              {(group: (typeof entries)[number]) => (
                <Autocomplete.Group key={group.label} items={group.items}>
                  {group.label && (
                    <Autocomplete.GroupLabel className="px-3 pt-2 pb-1 text-xs font-medium text-secondary">
                      {group.label}
                    </Autocomplete.GroupLabel>
                  )}
                  <Autocomplete.Collection>
                    {(entry: Entry) => (
                      <Autocomplete.Item
                        key={entry.value}
                        value={entry}
                        onClick={() => choose(entry)}
                        className={cx(itemClass, '[&_svg]:size-5 [&_svg]:shrink-0')}
                      >
                        {entry.item?.icon}
                        <span className="min-w-0 grow">
                          <span className="block">
                            <MixedText>{entry.label}</MixedText>
                          </span>
                          {entry.item?.detail && (
                            <span className="block text-xs text-secondary">
                              <bdi>{entry.item.detail}</bdi>
                            </span>
                          )}
                        </span>
                      </Autocomplete.Item>
                    )}
                  </Autocomplete.Collection>
                </Autocomplete.Group>
              )}
            </Autocomplete.List>
          </Autocomplete.Root>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
