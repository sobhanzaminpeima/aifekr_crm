import { read } from '@/app/admin/run';
import { AskFirst } from '@/app/app/account/parts/ask-first';
import { Thread } from '@/components/talk/thread';
import { BackLink } from '@/components/ui/back-link';
import { getT } from '@/lib/i18n/server';
import { platformThread } from '@/lib/platform/messages';
import { requirePlatform } from '@/lib/platform/server';
import { Missing, PageHead, When } from '../../businesses/parts/shared';
import { close, reply } from '../actions';

export default async function OurTalkPage({ params }: { params: Promise<{ id: string }> }) {
  const staff = await requirePlatform('message.view');
  const { id } = await params;
  const { found } = await read(staff, (scope) => platformThread(scope, id));
  if (!found) return <Missing />;
  const t = await getT();
  const { thread, box, other, canWrite } = found;
  return (
    <div className="grid gap-6">
      <BackLink href={`/admin/messages?box=${box}`}>{t('talk.back')}</BackLink>
      <PageHead
        title={thread.subject}
        text={other ?? undefined}
        actions={
          canWrite &&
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
        mine="us"
        when={(at) => <When at={at} t={t} />}
        t={t}
        answer={canWrite ? reply.bind(null, id) : undefined}
      />
    </div>
  );
}
