import { EmptyState } from '@/components/ui/states';
import { TextLink } from '@/components/ui/button';
import { getT } from '@/lib/i18n/server';
import { requireStaff } from '@/lib/platform/server';
import { adminMenuOf } from './menu';

/** The start of /admin: the sections that this person may open. */
export default async function AdminHomePage() {
  const staff = await requireStaff();
  const t = await getT();
  const groups = adminMenuOf(t, staff.role).filter(({ label }) => label);
  return (
    <div className="grid gap-8">
      <h1 className="text-xl">{t('platform.home.title')}</h1>
      {groups.length === 0 && (
        <EmptyState title={t('platform.home.noneTitle')} text={t('platform.home.noneText')} />
      )}
      {groups.map(({ label, items }) => (
        <section key={label} className="grid gap-3">
          <h2 className="text-lg">{label}</h2>
          <ul className="grid gap-2">
            {items.map((item) => (
              <li key={item.href}>
                <TextLink href={item.href}>{item.label}</TextLink>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
