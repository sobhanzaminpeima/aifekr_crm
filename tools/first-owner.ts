// Makes the first owner of the platform, who can then sign in at /admin.
//   npm run first-owner
// Only in a terminal, with a person in front of it: the password is typed and never shown, and the key
// of the authenticator app and the recovery codes appear once on this screen. Nothing of it goes into a
// file or a log. It refuses when anybody exists; everybody after the first is added in /admin.
import { existsSync } from 'node:fs';
import { createInterface } from 'node:readline';
import { Writable } from 'node:stream';
import { newAuthenticatorSecret, pwnedPasswords } from '@/lib/credentials';
import { createPersonSecrets } from '@/lib/crypto/person-secrets';
import { openPlatform } from '@/lib/db';
import { parseEnv } from '@/lib/env';
import { masterKeysOf } from '@/lib/env/master-keys';
import { AppError } from '@/lib/errors';
import { createFirstOwner, hasPlatformStaff } from '@/lib/platform/first-owner';

const WORDS: Record<string, string> = {
  'first_owner.exists': 'Somebody exists already. Add people in /admin.',
  'first_owner.login': 'The login needs 3 to 40 small Latin letters, digits, dots or hyphens.',
  'first_owner.name': 'The name is empty or too long.',
  'first_owner.phone': 'This is no phone number.',
  'first_owner.code': 'The code of the app is not correct. Is the clock of this computer right?',
  'first_owner.password_too_short': 'The password is too short.',
  'first_owner.password_too_long': 'The password is too long.',
  'first_owner.password_leaked':
    'This password is in a list of leaked passwords. Choose another one.',
};

/** Asks one line. `hidden`: what is typed does not appear. */
function ask(question: string, hidden = false): Promise<string> {
  return new Promise((resolve, reject) => {
    const output = new Writable({
      write(chunk, _encoding, done) {
        if (!hidden) process.stdout.write(chunk);
        done();
      },
    });
    const lines = createInterface({ input: process.stdin, output, terminal: true });
    if (hidden) process.stdout.write(question);
    let answered = false;
    lines.question(hidden ? '' : question, (answer) => {
      answered = true;
      lines.close();
      if (hidden) process.stdout.write('\n');
      resolve(answer);
    });
    lines.on('close', () => {
      if (!answered) reject(new Error('Stopped. Nobody was added.'));
    });
  });
}

async function main() {
  if (!process.stdin.isTTY || !process.stdout.isTTY) {
    throw new Error('Run this in a terminal. It shows secrets that must not go into a file.');
  }
  if (existsSync('.env')) process.loadEnvFile('.env');
  const env = parseEnv(process.env);
  if (!env.CRM_ADMIN_DATABASE_URL) throw new Error('CRM_ADMIN_DATABASE_URL is missing.');
  const platform = openPlatform(env.CRM_ADMIN_DATABASE_URL);
  try {
    if (await hasPlatformStaff(platform)) throw new AppError('first_owner.exists');
    const login = await ask('Login, for example ali: ');
    const name = await ask('Name: ');
    const phone = await ask('Mobile number for alerts, or empty: ');
    const password = await ask('Password (not shown): ', true);
    if ((await ask('The same password again: ', true)) !== password) {
      throw new Error('The two passwords are not the same. Nobody was added.');
    }
    const secret = newAuthenticatorSecret();
    console.log('\nAdd this key to an authenticator app (time based, 6 digits):');
    console.log(`  ${secret.match(/.{4}/g)!.join(' ')}\n`);
    const code = await ask('The code that the app shows now: ');
    const { codes } = await createFirstOwner(
      {
        platform,
        secrets: createPersonSecrets(masterKeysOf(env)),
        leaked: pwnedPasswords(),
      },
      { login, name, phone, password, secret, code },
    );
    console.log('\nDone. Write these recovery codes on paper. They are never shown again:');
    for (const one of codes) console.log(`  ${one}`);
    console.log('\nThen clear this screen, and sign in at /admin/signin.');
  } finally {
    await platform.close();
  }
}

main().catch((error: unknown) => {
  const reason = error instanceof AppError ? (WORDS[error.code] ?? error.code) : null;
  console.error(reason ?? (error instanceof Error ? error.message : 'Unknown error.'));
  process.exitCode = 1;
});
