import { Section } from '@/components/ui/card';
import { TextField } from '@/components/ui/text-field';
import { askClosing, close, reopen, suspend } from '../actions';
import { ProvedDialog, ReasonField } from '../parts/shared';
import type { PartProps } from './part';

/** Suspending, opening again and closing. */
export function StatusPart({ t, staff, here, found }: PartProps) {
  const { row, rights, closing } = found;
  const { id, name, status } = row;
  const canOpen = status === 'suspended' ? rights.suspend : status === 'closed' && rights.close;
  const texts = {
    active: t('platformBusiness.status.activeText'),
    suspended: t('platformBusiness.status.suspendedText'),
    closed: t('platformBusiness.status.closedText'),
  };
  return (
    <Section title={t('platformBusiness.status.title')} text={texts[status]}>
      <div className="flex flex-wrap gap-3">
        {canOpen && (
          <ProvedDialog
            staff={staff}
            here={here}
            label={t('platformBusiness.status.open')}
            title={t('platformBusiness.status.openTitle', { name })}
            text={t('platformBusiness.status.openText')}
            submit={t('platformBusiness.status.open')}
            done={t('platformBusiness.status.opened')}
            action={reopen.bind(null, id)}
          >
            <ReasonField t={t} />
          </ProvedDialog>
        )}
        {status === 'active' && rights.suspend && (
          <ProvedDialog
            staff={staff}
            here={here}
            label={t('platformBusiness.status.suspend')}
            title={t('platformBusiness.status.suspendTitle', { name })}
            text={t('platformBusiness.status.suspendText')}
            submit={t('platformBusiness.status.suspend')}
            isDanger
            done={t('platformBusiness.status.suspendDone')}
            action={suspend.bind(null, id)}
          >
            <ReasonField t={t} />
          </ProvedDialog>
        )}
        {closing === 'needed' && (
          <ProvedDialog
            staff={staff}
            here={here}
            variant="quiet"
            label={t('platformBusiness.status.ask')}
            title={t('platformBusiness.status.askTitle', { name })}
            text={t('platformBusiness.status.askText')}
            submit={t('platformBusiness.status.askSubmit')}
            done={t('platformBusiness.status.asked')}
            action={askClosing.bind(null, id)}
          >
            <ReasonField t={t} hint={t('platformBusiness.status.askHint')} />
          </ProvedDialog>
        )}
        {(closing === 'free' || closing === 'approved') && (
          <ProvedDialog
            staff={staff}
            here={here}
            variant="quiet"
            label={t('platformBusiness.status.close')}
            title={t('platformBusiness.status.closeTitle', { name })}
            text={t('platformBusiness.status.closeText')}
            submit={t('platformBusiness.status.close')}
            isDanger
            done={t('platformBusiness.status.closeDone')}
            action={close.bind(null, id)}
          >
            <ReasonField t={t} />
            <TextField
              name="typed"
              label={t('ui.typedConfirm.label', { expected: name })}
              autoComplete="off"
              required
            />
          </ProvedDialog>
        )}
      </div>
      {closing === 'waiting' && (
        <p className="text-sm text-secondary">{t('platformBusiness.status.waits')}</p>
      )}
    </Section>
  );
}
