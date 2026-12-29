import { TextField, SelectField } from '@/components/ui/text-field';
import { Form, SubmitButton } from '@/components/ui/form';
import { DateField } from '@/components/ui/date/date-field';
import { getT } from '@/lib/i18n/server';
import { isDay, formatDay } from '@/lib/time';
import { localDigits } from '@/lib/text/digits';
import type { recordSheet } from '@/lib/crm/custom';
import { submitRecord } from './actions';

type Sheet = Awaited<ReturnType<typeof recordSheet>>;
type Item = { name: string; id: string };
export async function RecordSheet({
  sheet,
  contactId,
  business,
  edit,
  people,
  files,
  zone,
}: {
  sheet: Sheet;
  contactId: string;
  business: string;
  edit: boolean;
  people: Item[];
  files: Item[];
  zone: string;
}) {
  const t = await getT();
  const related = new Map([...people, ...sheet.people].map((p) => [p.id, p.name]));
  const attachments = new Map(files.map((p) => [p.id, p.name]));
  return sheet.types.map((k) => {
    const entries = sheet.entries.filter((e) => e.kindId === k.id);
    return (
      <section key={k.id} className="grid min-w-0 gap-3 wrap-anywhere">
        <h2 className="text-lg">{k.name}</h2>
        {[...entries, ...(edit && (!k.single || !entries.length) ? [null] : [])].map((entry) => (
          <div key={entry?.id ?? 'new'} className="grid gap-2 border-t border-border py-2">
            {entry && (
              <dl>
                {k.fields.map((f) => {
                  const v = entry.fields[f.key];
                  if (!v) return null;
                  const shown =
                    f.type === 'relation'
                      ? related.get(v)
                      : f.type === 'file'
                        ? attachments.get(v)
                        : f.type === 'date' && isDay(v)
                          ? formatDay(v, t.locale)
                          : ['money', 'number'].includes(f.type)
                            ? localDigits(v, t.locale)
                            : v;
                  return (
                    <div key={f.key} className="grid grid-cols-2 gap-3 py-1">
                      <dt className="text-secondary">{f.label}</dt>
                      <dd>{shown}</dd>
                    </div>
                  );
                })}
              </dl>
            )}
            {edit && (
              <details>
                <summary className="min-h-control cursor-pointer">
                  {t(entry ? 'crm.editEntry' : 'crm.addEntry')}
                </summary>
                <Form action={submitRecord.bind(null, business, 'record')}>
                  <input type="hidden" name="contactId" value={contactId} />
                  <input type="hidden" name="kindId" value={k.id} />
                  {entry && (
                    <>
                      <input type="hidden" name="id" value={entry.id} />
                      <input type="hidden" name="version" value={entry.version} />
                    </>
                  )}
                  {k.fields.map((f) => {
                    const v = entry?.fields[f.key] ?? '';
                    const props = { name: f.key, label: f.label };
                    if (f.type === 'date')
                      return (
                        <DateField
                          key={f.key}
                          {...props}
                          zone={zone}
                          defaultValue={isDay(v) ? v : undefined}
                        />
                      );
                    const options =
                      f.type === 'choice'
                        ? f.choices.map((value) => ({ label: value, value }))
                        : f.type === 'relation' || f.type === 'file'
                          ? Array.from(
                              f.type === 'file' ? attachments : related,
                              ([value, label]) => ({ value, label }),
                            )
                          : null;
                    if (options)
                      return (
                        <SelectField
                          key={f.key}
                          {...props}
                          options={options}
                          defaultValue={v}
                          placeholder={t('crm.ignore')}
                        />
                      );
                    return (
                      <TextField
                        key={f.key}
                        {...props}
                        defaultValue={f.type === 'text' ? v : localDigits(v, t.locale)}
                        hint={f.type === 'money' ? t('crm.money') : undefined}
                      />
                    );
                  })}
                  <SubmitButton>{t('ui.save')}</SubmitButton>
                </Form>
              </details>
            )}
          </div>
        ))}
      </section>
    );
  });
}
