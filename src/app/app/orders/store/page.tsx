import { notFound } from 'next/navigation';
import { Form, SubmitButton } from '@/components/ui/form';
import { Section } from '@/components/ui/card';
import { SelectField, TextField, TextArea } from '@/components/ui/text-field';
import { isForPilot } from '@/lib/developer';
import { getT } from '@/lib/i18n/server';
import { proofLine } from '@/lib/resellers/brand';
import { storeSettings, storeBase } from '@/lib/shop/store';
import { Head } from '../../products/parts';
import { Blocked } from '../../settings/blocked';
import { look } from '../../settings/work';
import { updateStore } from './actions';
export default async function Store({
  searchParams,
}: {
  searchParams: Promise<{ done?: string }>;
}) {
  if (!isForPilot()) notFound();
  const { why, found } = await look(storeSettings);
  if (why) return <Blocked why={why} />;
  const { business, store, branches, pages } = found;
  const t = await getT();
  const texts = store?.texts as { branchId?: string; intro?: string } | undefined;
  const proof =
    store?.domain && store.domainToken ? proofLine(store.domain, store.domainToken) : null;
  const base = storeBase();
  const toggle = [
    { value: 'no', label: t('shop.web.off') },
    { value: 'yes', label: t('shop.web.on') },
  ];
  const pageForm = (p?: (typeof pages)[number]) => (
    <Form action={updateStore.bind(null, business, 'page')} key={p?.id ?? pages.length}>
      <input type="hidden" name="version" value={p?.version ?? 0} />
      {p ? (
        <>
          <strong>{p.slug}</strong>
          <input type="hidden" name="slug" value={p.slug} />
        </>
      ) : (
        <TextField label={t('shop.web.slug')} name="slug" required />
      )}
      <TextField label={t('shop.web.title')} name="title" defaultValue={p?.title} required />
      <TextArea label={t('shop.web.body')} name="body" defaultValue={p?.body} required />
      <TextArea label={t('shop.web.desc')} name="description" defaultValue={p?.description ?? ''} />
      <SelectField
        label={t('shop.web.publish')}
        name="published"
        options={toggle}
        defaultValue={p?.published ? 'yes' : 'no'}
      />
      <SubmitButton>{t('ui.save')}</SubmitButton>
    </Form>
  );
  return (
    <div className="grid max-w-2xl min-w-0 gap-6">
      <Head
        title={t('shop.orders.channels.store')}
        back={{ href: '/app/orders', label: t('shop.orders.title') }}
        done={(await searchParams).done === 'saved' ? t('shop.saved') : null}
      />
      <Form action={updateStore.bind(null, business, 'save')} key={store?.version ?? 0}>
        <input type="hidden" name="version" value={store?.version ?? 0} />
        <TextField name="name" label={t('shop.web.name')} defaultValue={store?.name} required />
        <TextField name="slug" label={t('shop.web.slug')} defaultValue={store?.slug} required />
        <SelectField
          name="branchId"
          label={t('shop.freight.branch')}
          options={branches.map((b) => ({ value: b.id, label: b.name }))}
          defaultValue={texts?.branchId}
        />
        <SelectField
          name="theme"
          label={t('shop.web.theme')}
          options={(['simple', 'garden', 'ink'] as const).map((value) => ({
            value,
            label: t(`shop.web.${value}`),
          }))}
          defaultValue={store?.theme}
        />
        <TextArea name="intro" label={t('shop.web.intro')} defaultValue={texts?.intro} />
        <TextField
          name="keywords"
          label={t('shop.web.keywords')}
          defaultValue={store?.keywords.join('، ')}
        />
        <TextField name="domain" label={t('shop.web.domain')} defaultValue={store?.domain ?? ''} />
        <SelectField
          name="enabled"
          label={t('shop.web.publish')}
          options={toggle}
          defaultValue={store?.enabled ? 'yes' : 'no'}
        />
        <SubmitButton>{t('ui.save')}</SubmitButton>
      </Form>
      {store && base && (
        <p dir="ltr">
          {store.slug}.{base.host}
        </p>
      )}
      {proof &&
        (store?.domainProvedAt ? (
          <p>{t('shop.web.proved')}</p>
        ) : (
          <Form action={updateStore.bind(null, business, 'prove')}>
            <p>{t('shop.web.proof')}</p>
            <code dir="ltr" className="wrap-anywhere">
              {[proof.name, proof.type, proof.value].join(' ')}
            </code>
            <SubmitButton>{t('shop.web.prove')}</SubmitButton>
          </Form>
        ))}
      {store && (
        <Section title={t('shop.web.pages')}>
          {pages.map(pageForm)}
          {pageForm()}
        </Section>
      )}
    </div>
  );
}
