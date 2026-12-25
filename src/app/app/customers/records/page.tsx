import { notFound } from 'next/navigation';
import { Button, TextLink } from '@/components/ui/button';
import { Form, SubmitButton } from '@/components/ui/form';
import { SelectField, TextField } from '@/components/ui/text-field';
import { isForDevelopers } from '@/lib/developer';
import { getT } from '@/lib/i18n/server';
import { messagesOf } from '@/messages';
import { allows } from '@/lib/access';
import { kinds, fieldTypes, myViews, findEntries } from '@/lib/crm/custom';
import { look } from '../../settings/work';
import { Blocked } from '../../settings/blocked';
import { Definition } from './definition';
import { submitRecord } from './actions';

export default async function Records({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  if (!isForDevelopers()) notFound();
  const t = await getT();
  const q = await searchParams;
  const { why, found } = await look(async (s, { access }) => {
    const types = await kinds(s),
      views = await myViews(s);
    const view = views.find((v) => v.id === q.view);
    if (q.view && !view) notFound();
    const current = types.find((k) => k.id === (view?.kindId ?? q.kind)) ?? types[0];
    const options =
      current?.fields
        .filter((f) => !['file', 'relation'].includes(f.type))
        .map((f) => ({ label: f.label, value: f.key })) ?? [];
    const field = view?.field ?? (typeof q.field === 'string' ? q.field : '');
    const term = view?.term ?? (typeof q.term === 'string' ? q.term.slice(0, 80).trim() : '');
    const filter =
      current && term && options.some((f) => f.value === field)
        ? { kindId: current.id, field, term }
        : null;
    const rows = filter ? await findEntries(s, filter) : null;
    return {
      types,
      views,
      current,
      options,
      filter,
      rows,
      business: s.businessId,
      manage: allows(access, 'field.edit'),
    };
  });
  if (why) return <Blocked why={why} />;
  const { types, views, current, options, filter, rows, business, manage } = found;
  return (
    <div className="grid max-w-xl gap-6 wrap-anywhere">
      <TextLink href="/app/customers">{t('crm.back')}</TextLink>
      <h1 className="text-xl">{t('crm.records')}</h1>
      {manage && (
        <details open={!types.length}>
          <summary className="min-h-control cursor-pointer">{t('crm.define')}</summary>
          <Definition
            business={business}
            labels={messagesOf[t.locale].crm}
            options={fieldTypes.map((value) => ({ value, label: t(`crm.${value}`) }))}
          />
        </details>
      )}
      {!current ? (
        <p>{t('crm.noKinds')}</p>
      ) : (
        <>
          <nav className="flex flex-wrap gap-4" aria-label={t('crm.records')}>
            {types.map((k) => (
              <TextLink key={k.id} href={'/app/customers/records?kind=' + k.id}>
                {k.name}
              </TextLink>
            ))}
          </nav>
          <h2 className="text-lg">{current.name}</h2>
          <TextLink href="/app/customers">{t('crm.chooseFirst')}</TextLink>
          {!!options.length && (
            <form
              className="grid gap-3"
              action="/app/customers/records"
              key={current.id + JSON.stringify(filter)}
            >
              <input type="hidden" name="kind" value={current.id} />
              <SelectField
                name="field"
                label={t('crm.filterField')}
                options={options}
                defaultValue={filter?.field}
                required
              />
              <TextField
                name="term"
                label={t('crm.term')}
                maxLength={80}
                defaultValue={filter?.term}
                required
              />
              <Button type="submit">{t('crm.find')}</Button>
            </form>
          )}
          {filter && rows && (
            <>
              {rows.length ? (
                rows.map((r) => (
                  <TextLink key={r.id} href={'/app/customers/' + r.id}>
                    {r.name}
                  </TextLink>
                ))
              ) : (
                <p>{t('crm.noMatch')}</p>
              )}
              <Form action={submitRecord.bind(null, business, 'view')}>
                {Object.entries(filter).map(([name, value]) => (
                  <input type="hidden" key={name} name={name} value={value} />
                ))}
                <TextField name="name" label={t('crm.viewName')} maxLength={80} required />
                <SubmitButton>{t('crm.saveView')}</SubmitButton>
              </Form>
            </>
          )}
          {!!views.length && (
            <section className="grid gap-3">
              <h2>{t('crm.views')}</h2>
              {views.map((v) => (
                <TextLink key={v.id} href={'/app/customers/records?view=' + v.id}>
                  {v.name}
                </TextLink>
              ))}
            </section>
          )}
        </>
      )}
    </div>
  );
}
