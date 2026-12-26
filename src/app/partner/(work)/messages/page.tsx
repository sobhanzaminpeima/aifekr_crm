import { AskFirst } from '@/app/app/account/parts/ask-first';
import { one, wayOf, type Query } from '@/app/admin/(work)/businesses/pages';
import { PageHead } from '@/app/admin/(work)/businesses/parts/shared';
import { ThreadList } from '@/components/talk/thread';
import { ButtonLink } from '@/components/ui/button';
import { Section } from '@/components/ui/card';
import { CursorNav } from '@/components/ui/cursor-nav';
import { EmptyState } from '@/components/ui/states';
import { MailingList } from '@/components/talk/mailings';
import { getT } from '@/lib/i18n/server';
import { listMailings, partnerThreads, type Box } from '@/lib/resellers/messages';
import { mayPartner } from '@/lib/resellers/roles';
import { read } from '../../run';
import { goOn, stopMany } from '../actions';
import { Ask, Missing, whenOf } from '../parts';

const HERE = '/partner/messages';

export default async function MessagesPage({ searchParams }: { searchParams: Query }) {
  const params = await searchParams;
  const box: Box = one(params.box) === 'platform' ? 'platform' : 'businesses';
  const way = wayOf(HERE, { box }, one(params.way));
  const found = await read(async (s) => ({
    ...(await partnerThreads(s, box, way.cursor)),
    mailings: box === 'businesses' ? await listMailings(s.tx) : [],
    maySend: mayPartner(s.me.role, 'mailing.send') && s.house.status === 'active',
    region: s.house.region,
  }));
  if (!found) return <Missing />;
  const { rows, next, mailings, maySend, region } = found;
  const t = await getT();
  const when = whenOf(region, t);
  const withTime = (at: Date) => when(at, true);
  const isOurs = box === 'platform';
  const write = (
    <ButtonLink href={isOurs ? `${HERE}/new` : `${HERE}/new?to=choose`} variant="primary">
      {t('partner.messages.write')}
    </ButtonLink>
  );
  return (
    <div className="grid gap-8">
      <PageHead
        title={t('partner.messages.title')}
        actions={
          <>
            {!isOurs && maySend && (
              <ButtonLink href={`${HERE}/many`}>{t('partner.messages.many')}</ButtonLink>
            )}
            {write}
          </>
        }
      />
      <nav aria-label={t('partner.messages.title')} className="flex flex-wrap gap-3">
        {(['businesses', 'platform'] as const).map((name) => (
          <ButtonLink
            key={name}
            href={`${HERE}?box=${name}`}
            variant={name === box ? 'secondary' : 'quiet'}
            aria-current={name === box ? 'page' : undefined}
          >
            {t(`partner.messages.${name}`)}
          </ButtonLink>
        ))}
      </nav>
      {rows.length === 0 ? (
        <EmptyState title={t('partner.messages.none')} text={t('partner.messages.noneText')} />
      ) : (
        <ThreadList
          rows={rows.map((row) => ({ ...row, with: row.business }))}
          href={(id) => `${HERE}/${id}`}
          when={withTime}
          t={t}
        />
      )}
      {(way.previous || next) && (
        <CursorNav t={t} previous={way.previous} next={next ? way.next(next) : undefined} />
      )}
      {mailings.length > 0 && (
        <Section title={t('partner.messages.past')}>
          <MailingList
            rows={mailings}
            when={withTime}
            t={t}
            actions={({ id, state, title }) =>
              state === 'sending' &&
              maySend && (
                <>
                  <Ask
                    variant="secondary"
                    label={t('partner.messages.goOn')}
                    fullLabel={`${t('partner.messages.goOn')}: ${title}`}
                    title={t('partner.messages.goOn')}
                    text={t('partner.messages.manyText')}
                    done={t('partner.messages.sent')}
                    submit={t('partner.messages.goOn')}
                    action={goOn.bind(null, id)}
                  />
                  <AskFirst
                    label={t('partner.messages.stop')}
                    fullLabel={`${t('partner.messages.stop')}: ${title}`}
                    title={t('partner.messages.stop')}
                    text={t('partner.messages.stoppedDone')}
                    done={t('partner.messages.stoppedDone')}
                    action={stopMany.bind(null, id)}
                  />
                </>
              )
            }
          />
        </Section>
      )}
    </div>
  );
}
