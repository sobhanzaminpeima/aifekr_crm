import { getMessages, getT } from '@/lib/i18n/server';

/** A legal text. Until a lawyer has approved it, it says at its top that it is a draft. */
export async function LegalText({ of }: { of: 'privacy' | 'terms' }) {
  const [t, messages] = await Promise.all([getT(), getMessages()]);
  return (
    <article className="grid gap-6">
      <h1 className="text-2xl">{t(`help.legal.${of}.title`)}</h1>
      <div className="grid gap-1 rounded-md bg-warning-soft px-4 py-3 text-warning">
        <p className="font-medium">{t('help.legal.draft')}</p>
        <p className="text-sm">{t('help.legal.toFill')}</p>
      </div>
      {Object.values(messages.help.legal[of].parts).map(({ title, text }) => (
        <section key={title} className="grid gap-1">
          <h2 className="text-lg">{title}</h2>
          <p className="leading-loose">{text}</p>
        </section>
      ))}
    </article>
  );
}
