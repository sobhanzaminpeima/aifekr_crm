import { Button } from '@/components/ui/button';
import { Section } from '@/components/ui/card';
import { TextArea } from '@/components/ui/text-field';
import { dropNote, saveNote } from '../actions';
import { When } from '../parts/shared';
import { WorkDialog } from '../parts/work-dialog';
import type { PartProps } from './part';

/** What we write down about a customer. The owner of the business does not see it. */
export function NotesPart({ t, found }: PartProps) {
  const { row, notes } = found;
  return (
    <Section
      title={t('platformBusiness.notes.title')}
      text={t('platformBusiness.notes.text')}
      actions={
        <WorkDialog
          trigger={<Button>{t('platformBusiness.notes.add')}</Button>}
          title={t('platformBusiness.notes.addTitle')}
          text={t('platformBusiness.notes.addText')}
          submit={t('ui.save')}
          done={t('platformBusiness.notes.added')}
          action={saveNote.bind(null, row.id)}
        >
          <TextArea
            name="text"
            label={t('platformBusiness.notes.label')}
            maxLength={4000}
            rows={5}
            required
          />
        </WorkDialog>
      }
    >
      {notes.length === 0 ? (
        <p className="text-sm text-secondary">{t('platformBusiness.notes.none')}</p>
      ) : (
        <ul className="divide-y divide-border border-y border-border">
          {notes.map(({ id, text, createdAt, by }) => (
            <li key={id} className="grid gap-1 py-3 text-sm">
              <p className="wrap-anywhere whitespace-pre-line">{text}</p>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="text-secondary">
                  {by} · <When at={createdAt} t={t} />
                </p>
                <WorkDialog
                  trigger={
                    <Button
                      variant="quiet"
                      aria-label={t('platformBusiness.notes.removeOf', { name: by })}
                    >
                      {t('platformBusiness.notes.remove')}
                    </Button>
                  }
                  title={t('platformBusiness.notes.removeTitle')}
                  text={t('platformBusiness.notes.removeText')}
                  submit={t('platformBusiness.notes.remove')}
                  isDanger
                  done={t('platformBusiness.notes.removed')}
                  action={dropNote.bind(null, row.id, id)}
                />
              </div>
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}
