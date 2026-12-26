import { notFound } from 'next/navigation';
import { AskFirst } from '@/app/app/account/parts/ask-first';
import { Thread } from '@/components/talk/thread';
import { BackLink } from '@/components/ui/back-link';
import { placeOfBusiness } from '@/lib/billing/rules';
import { AppError } from '@/lib/errors';
import { getT } from '@/lib/i18n/server';
import { readTalk } from '@/lib/resellers/inbox';
import { dayIn, formatDay, formatTime } from '@/lib/time';
import { Blocked } from '../../blocked';
import { MESSAGES } from '../../provider/work';
import { look } from '../../work';
import { answer, close } from '../actions';

export default async function SupportTalkPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { why, found } = await look(async (s) => {
    try {
      const talk = await readTalk(s, id);
      return { ...talk, business: s.businessId, place: await placeOfBusiness(s) };
    } catch (error) {
      if (error instanceof AppError && error.code === 'not_found') return null;
      throw error;
    }
  });
  if (why) return <Blocked why={why} />;
  if (!found) notFound();
  const t = await getT();
  const { thread, canAnswer, business, place } = found;
  const { zone, calendar } = place;
  return (
    <div className="grid gap-6">
      <BackLink href={MESSAGES}>{t('talk.back')}</BackLink>
      <header className="flex flex-wrap items-start justify-between gap-4">
        <h1 className="text-xl wrap-anywhere">{thread.subject}</h1>
        {thread.status === 'open' && canAnswer && (
          <AskFirst
            label={t('talk.close')}
            title={t('talk.close')}
            text={thread.subject}
            done={t('talk.closeDone')}
            action={close.bind(null, business, id)}
          />
        )}
      </header>
      <Thread
        found={found}
        mine="them"
        when={(at) =>
          `${formatDay(dayIn(at, zone), t.locale, undefined, calendar)} ${formatTime(at, t.locale, zone)}`
        }
        t={t}
        answer={canAnswer ? answer.bind(null, business, id) : undefined}
      />
    </div>
  );
}
