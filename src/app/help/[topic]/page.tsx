import { notFound } from 'next/navigation';
import { BackLink } from '@/components/ui/back-link';
import { ButtonLink, TextLink } from '@/components/ui/button';
import { isForPilot } from '@/lib/developer';
import { getMessages, getT } from '@/lib/i18n/server';
import { formatNumber } from '@/lib/text/digits';
import { TOPICS } from '../topics';

export default async function TopicPage({ params }: { params: Promise<{ topic: string }> }) {
  if (!isForPilot()) notFound();
  const wanted = (await params).topic;
  const at = TOPICS.findIndex((topic) => topic === wanted);
  if (at < 0) notFound();
  const topic = TOPICS[at]!;
  const next = TOPICS[at + 1];
  const [t, messages] = await Promise.all([getT(), getMessages()]);
  return (
    <article className="grid gap-6">
      <header className="grid gap-2">
        <BackLink href="/help">{t('help.back')}</BackLink>
        <h1 className="text-2xl">{t(`help.${topic}.title`)}</h1>
        <p className="text-secondary">{t(`help.${topic}.text`)}</p>
      </header>
      <ol className="grid gap-6">
        {Object.values(messages.help[topic].steps).map(({ title, text }, i) => (
          <li key={title} className="grid grid-cols-[2rem_1fr] gap-x-3">
            <span aria-hidden className="text-lg font-bold text-secondary">
              {formatNumber(i + 1, t.locale)}
            </span>
            <div className="grid gap-1">
              <h2 className="text-md font-medium">{title}</h2>
              <p className="leading-loose">{text}</p>
            </div>
          </li>
        ))}
      </ol>
      <footer className="grid justify-items-start gap-4 border-t border-border pt-6">
        <ButtonLink href="/app" variant="primary">
          {t('help.open')}
        </ButtonLink>
        {next && (
          <p>
            {t('help.next')} <TextLink href={`/help/${next}`}>{t(`help.${next}.title`)}</TextLink>
          </p>
        )}
      </footer>
    </article>
  );
}
