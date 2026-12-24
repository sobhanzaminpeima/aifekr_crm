import { getMessages } from '@/lib/i18n/server';
import { people } from '@/lib/platform/people';
import { Head } from '../parts/head';
import { MakeCodes } from '../parts/make-codes';
import { own } from '../parts/own';
import { ProveFirst } from '../parts/prove-first';
import { makeOwnCodes } from './actions';

export default async function AdminCodesPage() {
  const { staff, t, back, refused } = await own();
  if (refused) return refused;
  const [messages, { recoveryCodes }] = await Promise.all([
    getMessages(),
    people().me.overview(staff),
  ]);
  const { codes } = messages.security;
  return (
    <div className="grid max-w-2xl gap-6">
      <Head back={back} title={t('security.codes.title')} text={t('security.codes.text')} />
      <p>
        {recoveryCodes > 0
          ? t('security.codes.unused', { count: recoveryCodes })
          : t('security.codes.noneTitle')}
      </p>
      {staff.provedNow ? (
        <MakeCodes
          make={makeOwnCodes}
          ask={{ label: codes.remake, title: codes.remakeTitle, text: codes.remakeText }}
          sheet={{
            shownTitle: codes.shownTitle,
            shownText: codes.shownText,
            copy: codes.copy,
            copied: codes.copied,
            kept: codes.kept,
            print: messages.platformPeople.setup.print,
          }}
        />
      ) : (
        <ProveFirst t={t} page="/admin/me/codes" />
      )}
    </div>
  );
}
