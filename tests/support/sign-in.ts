import { createCodes, type Asked } from '@/lib/accounts/codes';
import { LIMITS, type Limits } from '@/lib/accounts/limits';
import { createSessions } from '@/lib/accounts/session';
import { createKeyedHash } from '@/lib/crypto/keyed-hash';
import type { Database } from '@/lib/db';
import { EXAMPLE_MASTER_KEY } from '@/lib/env/master-keys';
import { createLogger } from '@/lib/log';
import type { SmsMessage } from '@/lib/sms';

const AREAS = [
  ...['202', '212', '213', '305', '312', '415', '503', '617', '206', '303'],
  ...['404', '512', '602', '702', '713', '718', '816', '904', '916', '972'],
];
/** So many numbers has each test file. */
const RANGE = 100;
let last = 0;
let end = RANGE;
/** Another number for each test, from the range 555-01xx that is reserved for films. */
export function newPhone(): string {
  if (last === end) throw new Error('This test file has used all its numbers.');
  const phone = `+1${AREAS[Math.floor(last / RANGE)]}55501${String(last % RANGE).padStart(2, '0')}`;
  last += 1;
  return phone;
}

let address = 0;
/**
 * All test files share one database, in any order. So each has a hundred of its own: 100, 200 and so
 * on, never one that another file has. sign-in.test.ts has the first.
 */
export function startAt(count: number) {
  if (count % RANGE !== 0 || !AREAS[count / RANGE]) throw new Error('Not the start of a range.');
  last = count;
  end = count + RANGE;
  address = count * 10;
}

export const newAddress = () => `198.51.${100 + Math.floor(++address / 250)}.${address % 250}`;

/** The services on the test database. Messages are kept instead of sent. */
export function signInTools(db: Database, limits: Partial<Limits> = {}) {
  const sent: SmsMessage[] = [];
  const lines: string[] = [];
  const state = { smsWorks: true };
  const hash = createKeyedHash([{ id: 'test', key: EXAMPLE_MASTER_KEY }]);
  const codes = createCodes({
    db,
    hash,
    log: createLogger('debug', { write: (line: string) => void lines.push(line) }),
    limits: { ...LIMITS, gap: { max: 1000, seconds: 60 }, ...limits },
    sms: {
      async send(message) {
        if (!state.smsWorks) throw new Error(`No answer for ${message.to}`);
        sent.push(message);
      },
    },
  });
  const sessions = createSessions(db);

  /** Asks for a code and returns what the browser and the phone get. */
  async function ask(phone: string, more: Partial<Asked> = {}) {
    const result = await codes.ask({ phone, address: newAddress(), locale: 'fa', ...more });
    if (result.kind !== 'sent') throw new Error(`Not sent: ${JSON.stringify(result)}`);
    return { challenge: result.challenge, code: sent.at(-1)!.code };
  }
  async function signIn(phone = newPhone(), oldToken?: string) {
    const result = await codes.check({ ...(await ask(phone)), oldToken });
    if (result.kind !== 'signed_in') throw new Error(`Not signed in: ${result.kind}`);
    return { phone, ...result };
  }
  return { codes, sessions, sent, lines, state, ask, signIn, hash };
}

/** A code that is not the right one. */
export const wrongCode = (code: string, step = 1) =>
  String((Number(code) + step) % 1_000_000).padStart(6, '0');
