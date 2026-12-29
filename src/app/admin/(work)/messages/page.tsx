import { read } from '@/app/admin/run';
import { AskFirst } from '@/app/app/account/parts/ask-first';
import { MailingList } from '@/components/talk/mailings';
import { ThreadList } from '@/components/talk/thread';
import { ButtonLink } from '@/components/ui/button';
import { Section } from '@/components/ui/card';
import { CursorNav } from '@/components/ui/cursor-nav';
import { EmptyState } from '@/components/ui/states';
import { getT } from '@/lib/i18n/server';
import { ourMailings, platformThreads, type TalkBox } from '@/lib/platform/messages';
import { requirePlatform } from '@/lib/platform/server';
import { one, wayOf, type Query } from '../businesses/pages';
import { Missing, PageHead, When } from '../businesses/parts/shared';
import { stopMany } from './actions';

const HERE = '/admin/messages';

export default async function OurMessagesPage({ searchParams }: { searchParams: Query }) {
  const staff = await requirePlatform('message.view');
  const params = await searchParams;
  const box: TalkBox = one(params.box) === 'resellers' ? 'resellers' : 'businesses';
  const way = wayOf(HERE, { box }, one(params.way));
  const { found } = await read(staff, async (scope) => ({
    ...(await platformThreads(scope, box, way.cursor)),
    mailings: await ourMailings(scope),
  }));
  if (!found) return <Missing />;
  const { rows, next, canWrite, canSendMany, mailings } = found;
  const t = await getT();
  const when = (at: Date) => <When at={at} t={t} />;
  return (
    <div className="grid gap-8">
      <PageHead
        title={t('platformResellers.messages.title')}
        text={t('platformResellers.messages.text')}
        actions={
          <>
            {canSendMany && (
              <ButtonLink href={`${HERE}/many`}>{t('platformResellers.messages.many')}</ButtonLink>
            )}
            {canWrite && (
              <ButtonLink href={`${HERE}/new?box=${box}`} variant="primary">
                {t('platformResellers.messages.write')}
              </ButtonLink>
            )}
          </>
        }
      />
      <nav aria-label={t('platformResellers.messages.title')} className="flex flex-wrap gap-3">
        {(['businesses', 'resellers'] as const).map((name) => (
          <ButtonLink
            key={name}
            href={`${HERE}?box=${name}`}
            variant={name === box ? 'secondary' : 'quiet'}
            aria-current={name === box ? 'page' : undefined}
          >
            {t(`platformResellers.messages.${name}`)}
          </ButtonLink>
        ))}
      </nav>
      {rows.length === 0 ? (
        <EmptyState
          title={t('platformResellers.messages.none')}
          text={t('platformResellers.messages.noneText')}
        />
      ) : (
        <ThreadList rows={rows} href={(id) => `${HERE}/${id}`} when={when} t={t} />
      )}
      {(way.previous || next) && (
        <CursorNav t={t} previous={way.previous} next={next ? way.next(next) : undefined} />
      )}
      {mailings.length > 0 && (
        <Section title={t('platformResellers.messages.past')}>
          <MailingList
            rows={mailings}
            when={when}
            t={t}
            actions={({ id, state, title }) =>
              canSendMany &&
              (state === 'planned' || state === 'sending') && (
                <AskFirst
                  label={t('platformResellers.messages.stop')}
                  fullLabel={`${t('platformResellers.messages.stop')}: ${title}`}
                  title={t('platformResellers.messages.stopTitle', { title })}
                  text={t('platformResellers.messages.stopText')}
                  done={t('platformResellers.messages.stopDone')}
                  action={stopMany.bind(null, id)}
                />
              )
            }
          />
        </Section>
      )}
    </div>
  );
}
