import { zoneOf } from '@/app/app/account/work';
import { DateText } from '@/components/ui/values';
import type { Translate } from '@/lib/i18n/translate';
import { isolateLtr } from '@/lib/text/direction';

type Of = { login: string; codesLeft: number; lastSignIn: Date | null };

/** Whether there is one, how many codes are left, and when it was last used. */
export function EmergencyFacts({ t, of }: { t: Translate; of: Of | null }) {
  if (!of) return <p className="text-sm">{t('platformPeople.emergency.none')}</p>;
  return (
    <ul className="grid gap-1 text-sm">
      <li>{t('platformPeople.emergency.login', { login: isolateLtr(of.login) })}</li>
      <li>{t('platformPeople.emergency.unused', { count: of.codesLeft })}</li>
      <li>
        {of.lastSignIn ? (
          <>
            {t('platformPeople.emergency.lastUsed')}{' '}
            <DateText value={of.lastSignIn} zone={zoneOf(t.locale)} t={t} withTime />
          </>
        ) : (
          t('platformPeople.emergency.never')
        )}
      </li>
    </ul>
  );
}
