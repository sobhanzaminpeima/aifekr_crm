import { notFound } from 'next/navigation';
import { TextLink } from '@/components/ui/button';
import { isForPilot } from '@/lib/developer';
import { getT } from '@/lib/i18n/server';
import { TOPICS } from './topics';

export default async function HelpPage() {
  if (!isForPilot()) notFound();
  const t = await getT();
  return (
    <section className="grid gap-6">
      <header className="grid gap-2">
        <h1 className="text-2xl">{t('help.title')}</h1>
        <p className="text-secondary">{t('help.text')}</p>
      </header>
      <ol className="divide-y divide-border border-y border-border">
        {TOPICS.map((topic) => (
          <li key={topic} className="grid gap-1 py-4">
            <h2>
              <TextLink
                href={`/help/${topic}`}
                className="inline-flex min-h-control items-center text-md font-medium"
              >
                {t(`help.${topic}.title`)}
              </TextLink>
            </h2>
            <p className="text-sm text-secondary">{t(`help.${topic}.text`)}</p>
          </li>
        ))}
      </ol>
    </section>
  );
}
