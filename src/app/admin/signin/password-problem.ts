import type { FormResult } from '@/components/ui/form';
import { MAX_LENGTH, MIN_LENGTH } from '@/lib/credentials';
import type { Translate } from '@/lib/i18n/translate';

/** Why a new password was not accepted. The field has the name "password". */
export function passwordProblem(
  t: Translate,
  { kind }: { kind: 'too_short' | 'too_long' | 'leaked' | 'busy' },
): FormResult {
  switch (kind) {
    case 'too_short':
      return { errors: { password: t('security.password.tooShort', { min: MIN_LENGTH }) } };
    case 'too_long':
      return { errors: { password: t('security.password.tooLong', { max: MAX_LENGTH }) } };
    case 'leaked':
      return { errors: { password: t('security.password.leaked') } };
    case 'busy':
      return { message: t('security.busy') };
  }
}
