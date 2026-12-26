import { siteBrand } from '@/lib/resellers/site';
import { TextLink } from '@/components/ui/button';
import { withNext } from '@/lib/accounts/redirect';
import { getT } from '@/lib/i18n/server';
import { security } from '@/lib/security';

const WAYS = [
  ['phone', '/signin'],
  ['password', '/signin/password'],
  ['passkey', '/signin/passkey'],
  ['recover', '/signin/recover'],
] as const;
type Way = (typeof WAYS)[number][0];

/** Links to the other ways of signing in. The same for everybody, before anybody is known. */
export async function Ways({ next, here }: { next: string; here: Way }) {
  const t = await getT();
  const hasPasskeys = security().passkeysPossible && !(await siteBrand());
  const others = WAYS.filter(([way]) => way !== here && (way !== 'passkey' || hasPasskeys));
  return (
    <nav aria-label={t('security.ways.label')} className="border-t border-border pt-4">
      <ul className="grid gap-1 text-sm">
        {others.map(([way, path]) => (
          <li key={way}>
            <TextLink
              href={withNext(path, next)}
              className="inline-flex min-h-control items-center"
            >
              {t(`security.ways.${way}`)}
            </TextLink>
          </li>
        ))}
      </ul>
    </nav>
  );
}
