import { zoneOf } from '@/app/app/account/work';
import { AskFirst } from '@/app/app/account/parts/ask-first';
import { NameDialog } from '@/app/app/account/parts/name-dialog';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/states';
import { DateText } from '@/components/ui/values';
import { getMessages } from '@/lib/i18n/server';
import { people } from '@/lib/platform/people';
import { Head } from '../parts/head';
import { own } from '../parts/own';
import { ProveFirst } from '../parts/prove-first';
import { removeOwnPasskey, renameOwnPasskey } from './actions';
import { AddPasskey } from './add-passkey';

export default async function AdminPasskeysPage() {
  const { staff, t, back, refused } = await own();
  if (refused) return refused;
  const { me, passkeysPossible } = people();
  const [messages, passkeys, { authenticator }] = await Promise.all([
    getMessages(),
    me.listPasskeys(staff),
    me.overview(staff),
  ]);
  const { passkeys: texts, passkeyStep, account } = messages.security;
  const zone = zoneOf(t.locale);
  const mayRemove = authenticator || passkeys.length > 1;
  return (
    <div className="grid max-w-2xl gap-6">
      <Head
        back={back}
        title={t('security.passkeys.title')}
        text={t('platformPeople.me.passkeysText')}
      />
      {passkeys.length === 0 ? (
        <EmptyState
          title={t('security.passkeys.noneTitle')}
          text={t(passkeysPossible ? 'security.passkeys.noneText' : 'security.passkeys.impossible')}
        />
      ) : (
        <ul className="divide-y divide-border border-y border-border">
          {passkeys.map(({ id, name, createdAt, lastUsedAt }) => (
            <li key={id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-3">
              <div className="min-w-0 grow basis-48">
                <h2 className="text-md font-medium wrap-anywhere">{name}</h2>
                <p className="text-sm text-secondary">
                  {t('security.passkeys.created')} <DateText value={createdAt} zone={zone} t={t} />
                </p>
                {lastUsedAt && (
                  <p className="text-sm text-secondary">
                    {t('security.passkeys.used')}{' '}
                    <DateText value={lastUsedAt} zone={zone} t={t} withTime />
                  </p>
                )}
              </div>
              <div className="flex flex-wrap gap-1">
                <NameDialog
                  key={name}
                  trigger={
                    <Button variant="quiet" aria-label={t('security.passkeys.renameOf', { name })}>
                      {t('security.passkeys.rename')}
                    </Button>
                  }
                  title={t('security.passkeys.renameOf', { name })}
                  label={t('security.passkeys.name')}
                  submit={t('ui.save')}
                  done={t('security.account.saved')}
                  name={name}
                  action={renameOwnPasskey.bind(null, id)}
                />
                {mayRemove && (
                  <AskFirst
                    label={t('security.passkeys.remove')}
                    fullLabel={t('security.passkeys.removeOf', { name })}
                    title={t('security.passkeys.removeTitle', { name })}
                    text={t('security.passkeys.removeText')}
                    done={t('security.passkeys.removed')}
                    action={removeOwnPasskey.bind(null, id)}
                  />
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
      {!mayRemove && passkeys.length > 0 && (
        <p className="text-sm text-secondary">{t('platformPeople.me.lastFactor')}</p>
      )}
      {passkeysPossible &&
        (staff.provedNow ? (
          <AddPasskey
            texts={{
              add: texts.add,
              addText: texts.addText,
              name: texts.name,
              make: texts.make,
              added: texts.added,
              exists: texts.exists,
              cancelled: passkeyStep.cancelled,
              unsupported: passkeyStep.unsupported,
              nameProblem: account.nameProblem,
            }}
          />
        ) : (
          <ProveFirst t={t} page="/admin/me/passkeys" />
        ))}
    </div>
  );
}
