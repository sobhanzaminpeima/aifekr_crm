import { TextLink } from '@/components/ui/button';
import { Section } from '@/components/ui/card';
import { SelectField } from '@/components/ui/text-field';
import type { MoveState } from '@/lib/platform/resellers';
import { move as ask, takeBack } from '../../resellers/actions';
import { ProvedDialog, ReasonField } from '../parts/shared';
import type { PartProps } from './part';

type MovePartProps = Omit<PartProps, 'found'> & { id: string; name: string; move: MoveState };

/** Who serves this business. It goes to another side only after a yes of its owner. */
export function MovePart({ t, staff, here, id, name, move }: MovePartProps) {
  const { resellerId, name: provider, asked, to, canMove } = move;
  if (!resellerId && to.length === 0 && !asked) return null;
  return (
    <Section
      title={t('platformResellers.move.title')}
      text={
        provider
          ? t('platformResellers.move.now', { name: provider })
          : t('platformResellers.move.direct')
      }
    >
      {resellerId && (
        <p>
          <TextLink href={`/admin/resellers/${resellerId}`}>{provider}</TextLink>
        </p>
      )}
      {asked && (
        <p>
          {t('platformResellers.move.waits', { to: asked.to ?? t('platformResellers.moves.us') })}
        </p>
      )}
      {canMove && (
        <div>
          {asked ? (
            <ProvedDialog
              staff={staff}
              here={here}
              variant="quiet"
              label={t('platformResellers.move.withdraw')}
              title={t('platformResellers.move.withdraw')}
              text={t('platformResellers.move.withdrawText')}
              submit={t('platformResellers.move.withdraw')}
              done={t('platformResellers.move.withdrawn')}
              action={takeBack.bind(null, id)}
            />
          ) : (
            <ProvedDialog
              staff={staff}
              here={here}
              label={t('platformResellers.move.ask')}
              title={t('platformResellers.move.askTitle', { name })}
              text={t('platformResellers.move.askText')}
              submit={t('platformResellers.move.ask')}
              done={t('platformResellers.move.asked')}
              action={ask.bind(null, id)}
            >
              <SelectField
                name="toId"
                label={t('platformResellers.move.to')}
                defaultValue=""
                placeholder={t('platformResellers.name')}
                options={[
                  ...(resellerId ? [{ value: 'us', label: t('platformResellers.moves.us') }] : []),
                  ...to.map((one) => ({ value: one.id, label: one.name })),
                ]}
                required
              />
              <ReasonField t={t} />
            </ProvedDialog>
          )}
        </div>
      )}
    </Section>
  );
}
