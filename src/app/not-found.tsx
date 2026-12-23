import type { Metadata } from 'next';
import { SearchX } from 'lucide-react';
import { ButtonLink } from '@/components/ui/button';
import { getT } from '@/lib/i18n/server';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return { title: t('notFound.title') };
}

/** Every address without a page. It stands alone, because it also serves people without an account. */
export default async function NotFound() {
  const t = await getT();
  return (
    <main className="mx-auto grid min-h-dvh max-w-md content-center justify-items-center gap-3 p-4 text-center">
      <SearchX aria-hidden className="size-8 text-muted" />
      <h1 className="text-xl">{t('notFound.title')}</h1>
      <p className="text-secondary">{t('notFound.text')}</p>
      <ButtonLink href="/" variant="primary" className="mt-2">
        {t('ui.backToToday')}
      </ButtonLink>
    </main>
  );
}
