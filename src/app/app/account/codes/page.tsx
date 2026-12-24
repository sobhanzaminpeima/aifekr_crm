import { getMessages, getT } from '@/lib/i18n/server';
import { security } from '@/lib/security';
import { Head } from '../parts/head';
import { ProveFirst } from '../parts/prove-first';
import { self } from '../work';
import { MakeCodes } from './make-codes';

export default async function RecoveryCodesPage() {
  const person = await self();
  const [t, messages, { recoveryCodes }] = await Promise.all([
    getT(),
    getMessages(),
    security().account.overview(person),
  ]);
  const { codes } = messages.security;
  return (
    <div className="grid max-w-2xl gap-6">
      <Head t={t} title={t('security.codes.title')} text={t('security.codes.text')} />
      {recoveryCodes > 0 ? (
        <p>{t('security.codes.unused', { count: recoveryCodes })}</p>
      ) : (
        <div className="grid gap-1">
          <h2 className="text-lg">{t('security.codes.noneTitle')}</h2>
          <p className="text-sm text-secondary">{t('security.codes.noneText')}</p>
        </div>
      )}
      {person.provedNow ? (
        <MakeCodes
          has={recoveryCodes > 0}
          texts={{
            make: codes.make,
            remake: codes.remake,
            remakeTitle: codes.remakeTitle,
            remakeText: codes.remakeText,
            shownTitle: codes.shownTitle,
            shownText: codes.shownText,
            copy: codes.copy,
            copied: codes.copied,
            kept: codes.kept,
          }}
        />
      ) : (
        <ProveFirst t={t} page="/app/account/codes" />
      )}
    </div>
  );
}
