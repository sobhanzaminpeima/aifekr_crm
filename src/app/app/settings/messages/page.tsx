import { one, wayOf, type Query } from '@/app/admin/(work)/businesses/pages';
import { ThreadList } from '@/components/talk/thread';
import { ButtonLink, TextLink } from '@/components/ui/button';
import { CursorNav } from '@/components/ui/cursor-nav';
import { EmptyState } from '@/components/ui/states';
import { placeOfBusiness } from '@/lib/billing/rules';
import { getT } from '@/lib/i18n/server';
import { readInbox } from '@/lib/resellers/inbox';
import { dayIn, formatDay, formatTime } from '@/lib/time';
import { Blocked } from '../blocked';
import { MESSAGES } from '../provider/work';
import { look } from '../work';

export default async function SupportMessagesPage({ searchParams }: { searchParams: Query }) {
  const way = wayOf(MESSAGES, {}, one((await searchParams).way));
  const { why, found } = await look(async (s) => ({
    ...(await readInbox(s, way.cursor)),
    place: await placeOfBusiness(s),
  }));
  if (why) return <Blocked why={why} />;
  const t = await getT();
  const { rows, next, place } = found;
  const { zone, calendar } = place;
  const when = (at: Date) =>
    `${formatDay(dayIn(at, zone), t.locale, undefined, calendar)} ${formatTime(at, t.locale, zone)}`;
  const write = (
    <ButtonLink href={`${MESSAGES}/new`} variant="primary">
      {t('provider.messages.write')}
    </ButtonLink>
  );
  return (
    <div className="grid gap-8">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div className="grid max-w-prose gap-1">
          <h1 className="text-xl">{t('provider.messages.title')}</h1>
          <p className="text-secondary">{t('provider.messages.text')}</p>
          <p>
            <TextLink href={`${MESSAGES}/choices`}>{t('care.choices.link')}</TextLink>
          </p>
        </div>
        {rows.length > 0 && write}
      </header>
      {rows.length === 0 ? (
        <EmptyState
          title={t('provider.messages.none')}
          text={t('provider.messages.noneText')}
          action={write}
        />
      ) : (
        <ThreadList rows={rows} href={(id) => `${MESSAGES}/${id}`} when={when} t={t} />
      )}
      {(way.previous || next) && (
        <CursorNav t={t} previous={way.previous} next={next ? way.next(next) : undefined} />
      )}
    </div>
  );
}
