import { AskFirst } from '@/app/app/account/parts/ask-first';
import { PageHead } from '@/app/admin/(work)/businesses/parts/shared';
import { Thread } from '@/components/talk/thread';
import { BackLink } from '@/components/ui/back-link';
import { getT } from '@/lib/i18n/server';
import { partnerThread } from '@/lib/resellers/messages';
import { read } from '../../../run';
import { answer, close } from '../../actions';
import { Missing, whenOf } from '../../parts';

export default async function TalkPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const found = await read(async (s) => ({
    ...(await partnerThread(s, id)),
    region: s.house.region,
  }));
  if (!found) return <Missing />;
  const { thread, mine, business, region } = found;
  const t = await getT();
  const when = whenOf(region, t);
  return (
    <div className="grid gap-6">
      <BackLink href={`/partner/messages?box=${thread.forBusinessId ? 'businesses' : 'platform'}`}>
        {t('talk.back')}
      </BackLink>
      <PageHead
        title={thread.subject}
        text={business?.name ?? t('partner.messages.us')}
        actions={
          thread.status === 'open' && (
            <AskFirst
              label={t('talk.close')}
              title={t('talk.close')}
              text={thread.subject}
              done={t('talk.closeDone')}
              action={close.bind(null, id)}
            />
          )
        }
      />
      <Thread
        found={found}
        mine={mine}
        when={(at) => when(at, true)}
        t={t}
        answer={answer.bind(null, id)}
      />
    </div>
  );
}
