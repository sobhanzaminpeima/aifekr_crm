import { Plus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { branchesOf, type BranchRow } from '@/lib/business/branches';
import { getT } from '@/lib/i18n/server';
import type { Translate } from '@/lib/i18n/translate';
import { Blocked } from '../blocked';
import { look } from '../work';
import { saveBranchName, saveNewBranch } from './actions';
import { BranchForm } from './branch-form';
import { CloseBranch } from './close-branch';

/** Why this branch cannot be closed now, or null. */
function whyOpen(t: Translate, { members, invitations, names }: BranchRow, count: number) {
  if (count === 1) return t('business.branch.lastNote');
  if (members + invitations === 0) return null;
  return [
    members > 0 && t('business.branch.onlyMembers', { count: members }),
    invitations > 0 && t('business.branch.onlyInvitations', { count: invitations }),
    names.length > 0 &&
      t('business.branch.names', { names: new Intl.ListFormat(t.locale).format(names) }),
    t('business.branch.onlyNote'),
  ]
    .filter(Boolean)
    .join(' ');
}

export default async function BranchesPage() {
  const { why, found } = await look(branchesOf);
  if (why) return <Blocked why={why} />;
  const t = await getT();
  const { canEdit, branches } = found;
  return (
    <div className="grid max-w-2xl gap-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="grid gap-1">
          <h1 className="text-xl">{t('business.branch.title')}</h1>
          <p className="text-sm text-secondary">{t('business.branch.text')}</p>
        </div>
        {canEdit && (
          <BranchForm
            trigger={
              <Button variant="primary">
                <Plus aria-hidden />
                {t('business.branch.add')}
              </Button>
            }
            title={t('business.branch.add')}
            label={t('business.branch.name')}
            submit={t('business.branch.addSubmit')}
            done={t('business.branch.added')}
            action={saveNewBranch}
          />
        )}
      </header>
      <ul className="divide-y divide-border border-y border-border">
        {branches.map((branch) => {
          const { id, name } = branch;
          const reason = canEdit ? whyOpen(t, branch, branches.length) : null;
          return (
            <li key={id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-3">
              <div className="min-w-0 grow basis-48">
                <h2 className="text-md font-medium wrap-anywhere">{name}</h2>
                {reason && <p className="text-sm wrap-anywhere text-secondary">{reason}</p>}
              </div>
              {canEdit && (
                <div className="flex flex-wrap gap-1">
                  <BranchForm
                    // A saved name is the start of the next change.
                    key={name}
                    trigger={
                      <Button
                        variant="quiet"
                        aria-label={t('business.branch.renameTitle', { name })}
                      >
                        {t('business.branch.rename')}
                      </Button>
                    }
                    title={t('business.branch.renameTitle', { name })}
                    label={t('business.branch.name')}
                    submit={t('ui.save')}
                    done={t('business.branch.renamed')}
                    name={name}
                    action={saveBranchName.bind(null, id)}
                  />
                  {!reason && (
                    <CloseBranch
                      id={id}
                      texts={{
                        close: t('business.branch.close'),
                        closeOf: t('business.branch.closeOf', { name }),
                        title: t('business.branch.closeTitle', { name }),
                        text: t('business.branch.closeText'),
                        closed: t('business.branch.closed'),
                      }}
                    />
                  )}
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
