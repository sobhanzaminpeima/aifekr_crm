import { read } from '@/app/admin/run';
import { Badge, type BadgeTone } from '@/components/ui/badge';
import { EmptyState } from '@/components/ui/states';
import { getT } from '@/lib/i18n/server';
import type { Translate } from '@/lib/i18n/translate';
import { readErasures, type ErasureRow } from '@/lib/platform/operations/erasures';
import { requirePlatform } from '@/lib/platform/server';
import type { StaffSession } from '@/lib/platform/session';
import { PageHead, ProvedDialog, ReasonField, When } from '../businesses/parts/shared';
import { acceptErasure, askForErasure } from './actions';

const HERE = '/admin/erasures';
const STATES = ['waiting', 'approved', 'cancelled', 'done'] as const;
type State = (typeof STATES)[number];
const isState = (status: string): status is State => (STATES as readonly string[]).includes(status);
const TONES: Record<State, BadgeTone> = {
  waiting: 'warning',
  approved: 'info',
  cancelled: 'neutral',
  done: 'neutral',
};

function Request({ row, t, staff }: { row: ErasureRow; t: Translate; staff: StaffSession }) {
  const name = row.name ?? t('platformOperations.erasures.gone');
  return (
    <li className="grid gap-3 py-4 text-sm">
      <p className="flex flex-wrap items-center gap-3">
        <span className="text-md font-medium wrap-anywhere">{name}</span>
        <Badge tone={isState(row.status) ? TONES[row.status] : 'neutral'}>
          {isState(row.status) ? t(`platformOperations.erasures.states.${row.status}`) : row.status}
        </Badge>
      </p>
      <p className="flex flex-wrap gap-x-6 gap-y-1 text-secondary">
        <span>
          {t('platformOperations.erasures.asked')} <When at={row.createdAt} t={t} />
        </span>
        <span>
          {t('platformOperations.erasures.ready')} <When at={row.readyAt} t={t} />
        </span>
        {row.erasedAt && (
          <span>
            {t('platformOperations.erasures.erased')} <When at={row.erasedAt} t={t} />
          </span>
        )}
      </p>
      {row.status === 'waiting' && row.step === 'waiting' && (
        <p>{t('platformOperations.erasures.waits')}</p>
      )}
      {row.status === 'waiting' && row.step === 'needed' && (
        <div>
          <ProvedDialog
            staff={staff}
            here={HERE}
            label={t('platformOperations.erasures.ask')}
            title={t('platformOperations.erasures.askTitle', { name })}
            text={t('platformOperations.erasures.askText')}
            submit={t('platformOperations.erasures.ask')}
            done={t('platformOperations.erasures.askSent')}
            action={askForErasure.bind(null, row.id)}
          >
            <ReasonField t={t} hint={t('platformBusiness.status.askHint')} />
          </ProvedDialog>
        </div>
      )}
      {row.status === 'waiting' && row.step === 'free' && (
        <div>
          <ProvedDialog
            staff={staff}
            here={HERE}
            label={t('platformOperations.erasures.approve')}
            title={t('platformOperations.erasures.approveTitle', { name })}
            text={t('platformOperations.erasures.approveText')}
            submit={t('platformOperations.erasures.approve')}
            isDanger
            done={t('platformOperations.erasures.approved')}
            action={acceptErasure.bind(null, row.id)}
          />
        </div>
      )}
    </li>
  );
}

/** The wishes of owners to delete everything. The deletion itself happens somewhere else. */
export default async function ErasuresPage() {
  const staff = await requirePlatform('erasure.view');
  const { found } = await read(staff, readErasures);
  if (!found) return null;
  const t = await getT();
  return (
    <div className="grid max-w-3xl gap-8">
      <PageHead
        title={t('platformOperations.erasures.title')}
        text={t('platformOperations.erasures.text')}
      />
      {found.length === 0 ? (
        <EmptyState
          title={t('platformOperations.erasures.none')}
          text={t('platformOperations.erasures.noneText')}
        />
      ) : (
        <ul className="divide-y divide-border border-y border-border">
          {found.map((row) => (
            <Request key={row.id} row={row} t={t} staff={staff} />
          ))}
        </ul>
      )}
    </div>
  );
}
