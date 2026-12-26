import { notFound } from 'next/navigation';
import { ActButton } from '@/app/app/account/parts/act-button';
import { AskFirst } from '@/app/app/account/parts/ask-first';
import { ProveFirst } from '@/app/app/account/parts/prove-first';
import { eventOf } from '@/app/app/automations/words';
import { eventsFor } from '@/app/app/automations/work';
import { summary } from '@/app/app/invoices/parts';
import { Badge, type BadgeTone } from '@/components/ui/badge';
import { TextLink } from '@/components/ui/button';
import { Section } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/choice';
import { SubmitButton } from '@/components/ui/form';
import { SelectField, TextField } from '@/components/ui/text-field';
import { DateText, Ltr } from '@/components/ui/values';
import { keys } from '@/lib/api/keys';
import { SCOPE_NAMES } from '@/lib/api/scopes';
import { endpoints } from '@/lib/api/webhooks';
import { placeOfBusiness } from '@/lib/billing/rules';
import { databaseNow } from '@/lib/db';
import { isForPilot } from '@/lib/developer';
import { getT } from '@/lib/i18n/server';
import type { MessageKey } from '@/lib/i18n/translate';
import { formatNumber, localDigits } from '@/lib/text/digits';
import { Blocked } from '../blocked';
import { look } from '../work';
import { addHook, addKey, changeHook, dropKey, sendAgain, sendAllAgain } from './actions';
import { SecretForm } from './secret-form';

const TONES: Record<string, BadgeTone> = { waiting: 'info', sent: 'success', failed: 'danger' };
const list = 'divide-y divide-border border-y border-border';

export default async function ApiPage() {
  if (!isForPilot()) notFound();
  const { why, found } = await look(async (s, member) => ({
    business: s.businessId,
    keys: await keys(s),
    hooks: await endpoints(s),
    now: await databaseNow(s.tx),
    place: await placeOfBusiness(s),
    member,
  }));
  if (why) return <Blocked why={why} />;
  const t = await getT();
  const { business, hooks, now, place, member } = found;
  const { rows, limit, may } = found.keys;
  const isIn = limit !== 0;
  const isProved = member.person.provedNow;
  const time = (value: Date) => (
    <DateText value={value} zone={place.zone} calendar={place.calendar} t={t} withTime />
  );
  const texts = {
    shownTitle: t('connect.secret.title'),
    shownText: t('connect.secret.text'),
    copy: t('connect.secret.copy'),
    copied: t('connect.secret.copied'),
    kept: t('connect.secret.kept'),
  };
  const scopeText = (scope: string) => t(`connect.scopes.${scope.replace('.', '_')}` as MessageKey);
  const prove = <ProveFirst t={t} page="/app/settings/api" />;

  return (
    <div className="grid max-w-3xl min-w-0 gap-10">
      <header className="grid gap-2">
        <h1 className="text-xl">{t('connect.title')}</h1>
        <p className="text-secondary">{t('connect.text')}</p>
        <p>
          {isIn
            ? limit === null
              ? t('connect.perDayFree')
              : t('connect.perDay', { count: formatNumber(limit, t.locale) })
            : t('connect.noPlan')}
        </p>
        <p>
          {isIn ? (
            <TextLink href="/help/api">{t('connect.docs')}</TextLink>
          ) : (
            <TextLink href="/app/settings/plan">{t('connect.seePlans')}</TextLink>
          )}
        </p>
      </header>

      <Section title={t('connect.keys.title')} text={t('connect.keys.text')}>
        {rows.length === 0 && <p>{t('connect.keys.none')}</p>}
        {rows.length > 0 && (
          <ul className={list}>
            {rows.map((row) => {
              const state = row.revokedAt
                ? 'revoked'
                : row.expiresAt && row.expiresAt <= now
                  ? 'expired'
                  : 'live';
              return (
                <li key={row.id} className="flex flex-wrap items-start justify-between gap-3 py-4">
                  <div className="grid min-w-0 gap-1">
                    <p className="flex flex-wrap items-center gap-x-3 gap-y-1">
                      <span className="font-medium wrap-anywhere">{row.name}</span>
                      <span className="font-mono text-sm text-secondary">
                        <Ltr>{t('connect.keys.ending', { hint: row.hint })}</Ltr>
                      </span>
                      <Badge tone={state === 'live' ? 'success' : 'neutral'}>
                        {t(`connect.keys.state.${state}`)}
                      </Badge>
                      {row.isTest && <Badge tone="info">{t('connect.keys.isTest')}</Badge>}
                    </p>
                    <p className="text-sm">{row.scopes.map(scopeText).join(' · ')}</p>
                    <p className="text-sm text-secondary">
                      {row.member.user.name &&
                        `${t('connect.keys.by', { name: row.member.user.name })} · `}
                      {row.lastUsedAt ? (
                        <>
                          {t('connect.keys.used')} {time(row.lastUsedAt)}
                        </>
                      ) : (
                        t('connect.keys.never')
                      )}
                      {row.expiresAt && (
                        <>
                          {' · '}
                          {t('connect.keys.until')} {time(row.expiresAt)}
                        </>
                      )}
                    </p>
                  </div>
                  {state === 'live' && (
                    <AskFirst
                      label={t('connect.keys.revoke')}
                      fullLabel={`${t('connect.keys.revoke')}: ${row.name}`}
                      title={t('connect.keys.revokeTitle', { name: row.name })}
                      text={t('connect.keys.revokeText')}
                      done={t('connect.keys.revoked')}
                      action={dropKey.bind(null, business, row.id)}
                    />
                  )}
                </li>
              );
            })}
          </ul>
        )}
        {isIn && !isProved && prove}
        {isIn && isProved && (
          <details>
            <summary className={summary}>{t('connect.keys.add')}</summary>
            <SecretForm action={addKey.bind(null, business)} texts={texts}>
              <TextField
                name="name"
                label={t('connect.keys.name')}
                hint={t('connect.keys.nameHint')}
                maxLength={100}
                required
              />
              <fieldset>
                <legend className="text-sm font-medium">{t('connect.keys.scopes')}</legend>
                <div className="grid gap-x-6 sm:grid-cols-2">
                  {SCOPE_NAMES.filter((scope) => may.includes(scope)).map((scope) => (
                    <Checkbox key={scope} name="scopes" value={scope} label={scopeText(scope)} />
                  ))}
                </div>
              </fieldset>
              <SelectField
                name="days"
                label={t('connect.keys.days')}
                options={[
                  { value: '30', label: t('connect.keys.d30') },
                  { value: '90', label: t('connect.keys.d90') },
                  { value: '365', label: t('connect.keys.d365') },
                  { value: '0', label: t('connect.keys.ever') },
                ]}
                defaultValue="365"
                required
              />
              <Checkbox
                name="isTest"
                label={t('connect.keys.test')}
                hint={t('connect.keys.testHint')}
              />
              <div>
                <SubmitButton>{t('connect.keys.add')}</SubmitButton>
              </div>
            </SecretForm>
          </details>
        )}
      </Section>

      <Section title={t('connect.hooks.title')} text={t('connect.hooks.text')}>
        {hooks.length === 0 && <p>{t('connect.hooks.none')}</p>}
        {hooks.length > 0 && (
          <ul className={list}>
            {hooks.map((hook) => {
              const { host } = new URL(hook.url);
              return (
                <li key={hook.id} className="grid gap-2 py-4">
                  <p className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    <span className="wrap-anywhere">
                      <Ltr>{hook.url}</Ltr>
                    </span>
                    <Badge tone={hook.enabled ? 'success' : 'neutral'}>
                      {t(hook.enabled ? 'connect.hooks.on' : 'connect.hooks.off')}
                    </Badge>
                  </p>
                  <p className="text-sm">
                    {hook.events.map((event) => eventOf(t, event)).join(' · ')}
                  </p>
                  {hook.offReason === 'failing' && (
                    <p className="text-sm text-danger">{t('connect.hooks.failing')}</p>
                  )}
                  {hook.enabled && hook.failingSince && (
                    <p className="text-sm text-warning">{t('connect.hooks.trouble')}</p>
                  )}
                  <div className="flex flex-wrap gap-2">
                    <ActButton
                      label={t(hook.enabled ? 'connect.hooks.turnOff' : 'connect.hooks.turnOn')}
                      fullLabel={`${t(hook.enabled ? 'connect.hooks.turnOff' : 'connect.hooks.turnOn')}: ${host}`}
                      action={changeHook.bind(null, business, {
                        id: hook.id,
                        version: hook.version,
                        to: hook.enabled ? 'off' : 'on',
                      })}
                    />
                    <AskFirst
                      label={t('connect.hooks.remove')}
                      fullLabel={`${t('connect.hooks.remove')}: ${host}`}
                      title={t('connect.hooks.removeTitle', { host })}
                      text={t('connect.hooks.removeText')}
                      done={t('connect.hooks.removed')}
                      action={changeHook.bind(null, business, {
                        id: hook.id,
                        version: hook.version,
                        to: 'delete',
                      })}
                    />
                  </div>
                  {hook._count.deliveries > 0 && (
                    <div className="flex flex-wrap items-center gap-3 text-sm">
                      <p>
                        {t('connect.hooks.missed', {
                          count: formatNumber(hook._count.deliveries, t.locale),
                        })}
                      </p>
                      {hook.enabled && (
                        <ActButton
                          label={t('connect.hooks.resendAll')}
                          fullLabel={`${t('connect.hooks.resendAll')}: ${host}`}
                          action={sendAllAgain.bind(null, business, hook.id)}
                        />
                      )}
                    </div>
                  )}
                  <details>
                    <summary className={summary}>{t('connect.hooks.log')}</summary>
                    {hook.deliveries.length === 0 && (
                      <p className="text-sm">{t('connect.hooks.empty')}</p>
                    )}
                    <ul className="divide-y divide-border text-sm">
                      {hook.deliveries.map((one) => (
                        <li
                          key={one.id}
                          className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-3"
                        >
                          <div className="grid gap-1">
                            <p className="flex flex-wrap items-center gap-x-3 gap-y-1">
                              <span>{eventOf(t, one.type)}</span>
                              <Badge tone={TONES[one.state]}>
                                {t(`connect.hooks.states.${one.state as 'sent'}`)}
                              </Badge>
                            </p>
                            <p className="text-secondary">
                              {time(one.createdAt)}
                              {one.attempts > 0 &&
                                ` · ${t('connect.hooks.tries', { count: formatNumber(one.attempts, t.locale) })}`}
                              {one.code !== null &&
                                ` · ${t('connect.hooks.code', { code: localDigits(one.code, t.locale) })}`}
                              {one.problem &&
                                ` · ${t(`connect.hooks.problems.${one.problem as 'off'}`)}`}
                              {one.state === 'waiting' && one.nextAt && (
                                <>
                                  {' · '}
                                  {t('connect.hooks.next')} {time(one.nextAt)}
                                </>
                              )}
                            </p>
                          </div>
                          {one.state === 'failed' && hook.enabled && (
                            <ActButton
                              label={t('connect.hooks.resend')}
                              fullLabel={t('connect.hooks.resendOf', {
                                event: eventOf(t, one.type),
                              })}
                              action={sendAgain.bind(null, business, one.id)}
                            />
                          )}
                        </li>
                      ))}
                    </ul>
                  </details>
                </li>
              );
            })}
          </ul>
        )}
        {isIn && !isProved && hooks.length > 0 && prove}
        {isIn && isProved && (
          <details>
            <summary className={summary}>{t('connect.hooks.add')}</summary>
            <SecretForm action={addHook.bind(null, business)} texts={texts}>
              <TextField
                name="url"
                kind="url"
                label={t('connect.hooks.url')}
                hint={t('connect.hooks.urlHint')}
                maxLength={500}
                required
              />
              <fieldset>
                <legend className="text-sm font-medium">{t('connect.hooks.events')}</legend>
                <div className="grid gap-x-6 sm:grid-cols-2">
                  {eventsFor(t, member).map(({ value, label }) => (
                    <Checkbox key={value} name="events" value={value} label={label} />
                  ))}
                </div>
              </fieldset>
              <div>
                <SubmitButton>{t('connect.hooks.add')}</SubmitButton>
              </div>
            </SecretForm>
          </details>
        )}
      </Section>
    </div>
  );
}
