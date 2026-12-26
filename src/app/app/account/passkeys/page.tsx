import { siteBrand } from '@/lib/resellers/site';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/states';
import { DateText } from '@/components/ui/values';
import { getMessages, getT } from '@/lib/i18n/server';
import { security } from '@/lib/security';
import { AskFirst } from '../parts/ask-first';
import { Head } from '../parts/head';
import { NameDialog } from '../parts/name-dialog';
import { ProveFirst } from '../parts/prove-first';
import { self, zoneOf } from '../work';
import { removePasskey, renamePasskey } from './actions';
import { AddPasskey } from './add-passkey';

export default async function PasskeysPage() {
  const person = await self();
  const { account, ...tools } = security();
  const passkeysPossible = tools.passkeysPossible && !(await siteBrand());
  const [t, messages, passkeys, { authenticator }] = await Promise.all([
    getT(),
    getMessages(),
    account.listPasskeys(person),
    account.overview(person),
  ]);
  const isFirst = passkeys.length === 0 && !authenticator;
  const { passkeys: texts, passkeyStep, codes, account: common } = messages.security;
  const zone = zoneOf(t.locale);
  return (
    <div className="grid max-w-2xl gap-6">
      <Head t={t} title={t('security.passkeys.title')} text={t('security.passkeys.text')} />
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
                  action={renamePasskey.bind(null, id)}
                />
                <AskFirst
                  label={t('security.passkeys.remove')}
                  fullLabel={t('security.passkeys.removeOf', { name })}
                  title={t('security.passkeys.removeTitle', { name })}
                  text={t('security.passkeys.removeText')}
                  done={t('security.passkeys.removed')}
                  action={removePasskey.bind(null, id)}
                />
              </div>
            </li>
          ))}
        </ul>
      )}
      {passkeysPossible &&
        (person.provedNow ? (
          <AddPasskey
            texts={{
              add: texts.add,
              addText: isFirst ? `${texts.addText} ${common.firstFactor}` : texts.addText,
              name: texts.name,
              make: texts.make,
              added: texts.added,
              exists: texts.exists,
              cancelled: passkeyStep.cancelled,
              unsupported: passkeyStep.unsupported,
              nameProblem: common.nameProblem,
            }}
            codeTexts={codes}
          />
        ) : (
          <ProveFirst t={t} page="/app/account/passkeys" />
        ))}
    </div>
  );
}
