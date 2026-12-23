'use client';

import { BookmarkPlus, Pencil, Settings2, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { cx } from '@/components/ui/cx';
import { IconButton } from '@/components/ui/icon-button';
import { Menu } from '@/components/ui/menu';
import { Dialog } from '@/components/ui/overlay';
import { TextField } from '@/components/ui/text-field';
import { useAct, type Answer } from '@/components/ui/use-act';
import { useT } from '@/lib/i18n/client';
import { cleanLine } from '@/lib/text/normalize';
import { localDigits } from '@/lib/text/digits';

export type SavedView = {
  id: string;
  name: string;
  count?: number;
  /** Everybody in the business sees it. */
  shared?: boolean;
  /** Ready views of the product, and views of others, cannot be changed. */
  own?: boolean;
};

type SavedViewsProps = {
  views: readonly SavedView[];
  /** The view that is open. */
  current?: string;
  /** The filters are different from those of the open view. */
  changed?: boolean;
  onOpen: (id: string) => void;
  /** Each action is missing when it is not allowed. */
  onSave?: (name: string) => Answer;
  onUpdate?: (id: string) => Answer;
  onRename?: (id: string, name: string) => Answer;
  onRemove?: (id: string) => Answer;
};

/** Filters under a name, one tap away. The open view can be changed, renamed and deleted. */
export function SavedViews(props: SavedViewsProps) {
  const { views, current, changed, onOpen, onSave, onUpdate, onRename, onRemove } = props;
  const t = useT();
  const [naming, setNaming] = useState<'new' | 'rename'>();
  const [removing, setRemoving] = useState(false);
  const { act, busy, problem } = useAct();
  const open = views.find(({ id }) => id === current);
  const manage = open?.own && [
    ...(onRename
      ? [
          {
            label: t('ui.views.rename'),
            icon: <Pencil aria-hidden />,
            onSelect: () => setNaming('rename'),
          },
        ]
      : []),
    ...(onRemove
      ? [
          {
            label: t('ui.views.remove'),
            icon: <Trash2 aria-hidden />,
            danger: true,
            onSelect: () => setRemoving(true),
          },
        ]
      : []),
  ];
  return (
    <div className="grid gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <ul aria-label={t('ui.views.label')} className="flex min-w-0 flex-wrap gap-2">
          {views.map((view) => (
            <li key={view.id} className="min-w-0">
              <button
                type="button"
                aria-pressed={view.id === current}
                onClick={() => onOpen(view.id)}
                className={cx(
                  'flex min-h-control max-w-full items-center gap-1.5 rounded-md px-3 text-sm',
                  view.id === current
                    ? 'bg-accent-soft font-medium text-accent'
                    : 'text-secondary hover:bg-surface-2 hover:text-primary',
                )}
              >
                <span className="truncate">{view.name}</span>
                {view.count !== undefined && <span>({localDigits(view.count, t.locale)})</span>}
                {view.shared && <span className="sr-only"> ({t('ui.views.shared')})</span>}
              </button>
            </li>
          ))}
        </ul>
        {open && manage && manage.length > 0 && (
          <Menu
            items={manage}
            trigger={
              <IconButton
                label={t('ui.views.manage', { name: open.name })}
                icon={<Settings2 aria-hidden />}
              />
            }
          />
        )}
      </div>
      {changed && (onSave || (open?.own && onUpdate)) && (
        <div className="flex flex-wrap gap-2">
          {open?.own && onUpdate && (
            <Button busy={busy} onClick={() => act(() => onUpdate(open.id))}>
              {t('ui.views.update', { name: open.name })}
            </Button>
          )}
          {onSave && (
            <Button onClick={() => setNaming('new')}>
              <BookmarkPlus aria-hidden />
              {t('ui.views.save')}
            </Button>
          )}
        </div>
      )}
      <p role="alert" className="text-sm text-danger empty:hidden">
        {problem}
      </p>
      {naming && (
        <NameDialog
          title={naming === 'new' ? t('ui.views.save') : t('ui.views.rename')}
          text={naming === 'new' ? t('ui.views.saveText') : undefined}
          name={naming === 'new' ? '' : (open?.name ?? '')}
          onClose={() => setNaming(undefined)}
          onName={(name) => (naming === 'new' ? onSave!(name) : onRename!(open!.id, name))}
        />
      )}
      {open && onRemove && (
        <ConfirmDialog
          open={removing}
          onOpenChange={setRemoving}
          title={t('ui.views.removeTitle', { name: open.name })}
          text={t('ui.views.removeText')}
          confirmLabel={t('ui.views.remove')}
          onConfirm={() => onRemove(open.id)}
        />
      )}
    </div>
  );
}

type NameDialogProps = {
  title: string;
  text?: string;
  name: string;
  onClose: () => void;
  onName: (name: string) => Answer;
};

function NameDialog({ title, text, name, onClose, onName }: NameDialogProps) {
  const t = useT();
  const [value, setValue] = useState(name);
  const { act, busy, problem, setProblem } = useAct();
  return (
    <Dialog open title={title} description={text} onOpenChange={(open) => !open && onClose()}>
      <form
        noValidate
        className="grid gap-4"
        onSubmit={(event) => {
          event.preventDefault();
          const clean = cleanLine(value);
          if (clean) act(() => onName(clean), onClose);
          else setProblem(t('ui.views.nameProblem'));
        }}
      >
        <TextField
          name="view"
          label={t('ui.views.name')}
          required
          maxLength={60}
          autoComplete="off"
          value={value}
          error={problem}
          onChange={(event) => {
            setProblem(undefined);
            setValue(event.target.value);
          }}
        />
        <Button type="submit" variant="primary" busy={busy} className="w-fit min-w-28">
          {t('ui.save')}
        </Button>
      </form>
    </Dialog>
  );
}
