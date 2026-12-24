import { read } from '@/app/admin/run';
import { TextLink } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/states';
import { TextField } from '@/components/ui/text-field';
import { Ltr } from '@/components/ui/values';
import { getT } from '@/lib/i18n/server';
import { listFlags } from '@/lib/platform/product/flags';
import { requirePlatform } from '@/lib/platform/server';
import { localDigits } from '@/lib/text/digits';
import { PageHead, ProvedDialog, When } from '../businesses/parts/shared';
import { addFlag, saveShare } from './actions';

const HERE = '/admin/flags';

/** What is given to some of the businesses first. The choice for one is on the page of that business. */
export default async function FlagsPage() {
  const staff = await requirePlatform('flag.view');
  const { found } = await read(staff, listFlags);
  if (!found) return null;
  const t = await getT();
  const { canEdit, rows } = found;
  const share = (percent?: number) => (
    <TextField
      name="percent"
      kind="number"
      label={t('platformBusiness.flags.percent')}
      hint={t('platformBusiness.flags.percentHint')}
      defaultValue={percent === undefined ? undefined : localDigits(percent, t.locale)}
      autoComplete="off"
      required
    />
  );
  const add = canEdit && (
    <ProvedDialog
      staff={staff}
      here={HERE}
      variant="primary"
      label={t('platformBusiness.flags.add')}
      title={t('platformBusiness.flags.add')}
      text={t('platformBusiness.flags.addText')}
      submit={t('platformBusiness.flags.addSubmit')}
      done={t('platformBusiness.flags.added')}
      action={addFlag}
    >
      <TextField
        name="name"
        kind="code"
        label={t('platformBusiness.flags.name')}
        hint={t('platformBusiness.flags.nameHint')}
        autoComplete="off"
        required
      />
      {share(0)}
    </ProvedDialog>
  );
  return (
    <div className="grid max-w-3xl gap-6">
      <PageHead
        title={t('platformBusiness.flags.title')}
        text={t('platformBusiness.flags.text')}
        actions={rows.length > 0 && add}
      />
      {rows.length === 0 ? (
        <EmptyState
          title={t('platformBusiness.flags.none')}
          text={t('platformBusiness.flags.noneText')}
          action={add}
        />
      ) : (
        <ul className="divide-y divide-border border-y border-border">
          {rows.map(({ name, percent, on, off, chosen, updatedAt }) => (
            <li key={name} className="grid gap-2 py-4 text-sm">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0">
                  <h2 className="text-md font-medium">
                    <Ltr>{name}</Ltr>
                  </h2>
                  <p>{t('platformBusiness.flags.byShare', { count: percent })}</p>
                  <p className="text-secondary">
                    {t('platformBusiness.flags.counts', { on, off })} ·{' '}
                    <When at={updatedAt} t={t} day />
                  </p>
                </div>
                {canEdit && (
                  <ProvedDialog
                    staff={staff}
                    here={HERE}
                    label={t('platformBusiness.flags.share')}
                    fullLabel={t('platformBusiness.flags.shareOf', { name })}
                    title={t('platformBusiness.flags.shareOf', { name })}
                    text={t('platformBusiness.flags.shareText')}
                    submit={t('ui.save')}
                    done={t('platformBusiness.flags.saved')}
                    action={saveShare.bind(null, name)}
                  >
                    {share(percent)}
                  </ProvedDialog>
                )}
              </div>
              {chosen.length > 0 && (
                <ul className="flex flex-wrap gap-x-4 gap-y-1">
                  {chosen.map((row) => (
                    <li key={row.businessId}>
                      <TextLink href={`/admin/businesses/${row.businessId}`}>{row.name}</TextLink> (
                      {t(row.isOn ? 'platformBusiness.flags.isOn' : 'platformBusiness.flags.isOff')}
                      )
                    </li>
                  ))}
                </ul>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
