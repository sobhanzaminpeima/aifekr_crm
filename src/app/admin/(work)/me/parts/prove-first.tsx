import { ButtonLink } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import type { Translate } from '@/lib/i18n/translate';
import { adminProofPage } from '@/lib/platform/server';

/** Instead of a form that would be refused: first the proof, then the form. */
export const ProveFirst = ({ t, page }: { t: Translate; page: `/admin/${string}` }) => (
  <Card className="grid justify-items-start gap-4">
    <p className="text-sm">{t('security.account.proveFirst')}</p>
    <ButtonLink variant="primary" href={adminProofPage(page)}>
      {t('security.account.prove')}
    </ButtonLink>
  </Card>
);
