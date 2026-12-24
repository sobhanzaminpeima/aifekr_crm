import { generateKeyPairSync, randomBytes } from 'node:crypto';
import {
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
} from '@simplewebauthn/server';
import { z } from 'zod';
import type { AccountsScope, PersonClient } from '@/lib/db';
import { raiseAlert } from '@/lib/alerts';
import { writePlatformAudit } from '@/lib/audit';

// What the browser sends. Everything in it is checked by the package; this only bounds the size and
// lets nothing else through.
const base64url = (max: number) =>
  z
    .string()
    .min(1)
    .max(max)
    .regex(/^[\w-]+$/);
const outer = {
  id: base64url(1500),
  rawId: base64url(1500),
  type: z.literal('public-key'),
};
const assertionSchema = z.object({
  ...outer,
  response: z.object({
    clientDataJSON: base64url(4000),
    authenticatorData: base64url(4000),
    signature: base64url(8000),
    userHandle: base64url(200).optional(),
  }),
});
const TRANSPORTS = ['ble', 'cable', 'hybrid', 'internal', 'nfc', 'smart-card', 'usb'] as const;
const registrationSchema = z.object({
  ...outer,
  response: z.object({
    clientDataJSON: base64url(4000),
    attestationObject: base64url(40_000),
    transports: z.array(z.string().max(20)).max(10).optional(),
  }),
});

/** 32 random bytes in base64url. The browser signs it, so an old answer is worth nothing. */
export const newChallenge = (): string => randomBytes(32).toString('base64url');
const bytesOf = (text: string) => new Uint8Array(Buffer.from(text, 'base64url'));

/** A key that nobody has, for the same work when a passkey is unknown. COSE form of P-256. */
function makeNobodysKey(): Uint8Array<ArrayBuffer> {
  const { publicKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
  const { x, y } = publicKey.export({ format: 'jwk' });
  const start = Buffer.from('a5010203262001215820', 'hex');
  const between = Buffer.from('225820', 'hex');
  return new Uint8Array(
    Buffer.concat([start, Buffer.from(x!, 'base64url'), between, Buffer.from(y!, 'base64url')]),
  );
}

export function createPasskeys({ appUrl, name }: { appUrl: string; name: string }) {
  const { origin, hostname: rpID } = new URL(appUrl);
  // A passkey belongs to a name. Browsers refuse a bare address such as 127.0.0.1.
  const isPossible = !/^[\d.]+$|^\[/.test(rpID);
  let nobodysKey: Uint8Array<ArrayBuffer> | undefined;

  /** Which passkey the browser says it used. It proves nothing yet. */
  const credentialIdOf = (answer: unknown): string | null =>
    assertionSchema.safeParse(answer).data?.id ?? null;

  /**
   * Checks the answer against a stored passkey, or does the same work for none. null: wrong. The
   * caller still compares the counter with the stored one, in the statement that saves it.
   */
  async function check(input: {
    row: { publicKey: Uint8Array; webauthnUserId: string } | null;
    answer: unknown;
    challenge: string;
    mustName: boolean;
  }): Promise<{ counter: bigint; backedUp: boolean } | null> {
    const { row, answer, challenge, mustName } = input;
    const parsed = assertionSchema.safeParse(answer);
    if (!parsed.success) return null;
    const { data } = parsed;
    let info;
    try {
      info = await verifyAuthenticationResponse({
        response: { ...data, clientExtensionResults: {} },
        expectedChallenge: challenge,
        expectedOrigin: origin,
        expectedRPID: rpID,
        requireUserVerification: true,
        credential: {
          id: data.id,
          publicKey: row ? new Uint8Array(row.publicKey) : (nobodysKey ??= makeNobodysKey()),
          // The caller compares the counter.
          counter: 0,
        },
      });
    } catch {
      return null;
    }
    if (!row || !info.verified) return null;
    const { userHandle } = data.response;
    if (userHandle ? userHandle !== row.webauthnUserId : mustName) return null;
    const { newCounter, credentialBackedUp } = info.authenticationInfo;
    return { counter: BigInt(newCounter), backedUp: credentialBackedUp };
  }

  return {
    isPossible,

    /** `allow`: the passkeys of a person who is already known. Without it the browser offers its own. */
    requestOptions: (challenge: string, allow?: { id: string; transports: string[] }[]) =>
      generateAuthenticationOptions({
        rpID,
        challenge: bytesOf(challenge),
        allowCredentials: allow,
        // The device asks for its PIN, finger or face. So a passkey alone is two proofs.
        userVerification: 'required',
      }),

    creationOptions: (input: {
      challenge: string;
      webauthnUserId: string;
      label: string;
      existing: { id: string; transports: string[] }[];
    }) =>
      generateRegistrationOptions({
        rpID,
        rpName: name,
        userName: input.label,
        userDisplayName: input.label,
        userID: bytesOf(input.webauthnUserId),
        challenge: bytesOf(input.challenge),
        excludeCredentials: input.existing,
        attestationType: 'none',
        authenticatorSelection: { residentKey: 'required', userVerification: 'required' },
      }),

    /** null: something in the answer is wrong. */
    async verifyNew(answer: unknown, challenge: string) {
      const parsed = registrationSchema.safeParse(answer);
      if (!parsed.success) return null;
      const { transports = [] } = parsed.data.response;
      const known = TRANSPORTS.filter((one) => transports.includes(one));
      try {
        const { verified, registrationInfo } = await verifyRegistrationResponse({
          response: { ...parsed.data, clientExtensionResults: {} } as Parameters<
            typeof verifyRegistrationResponse
          >[0]['response'],
          expectedChallenge: challenge,
          expectedOrigin: origin,
          expectedRPID: rpID,
          requireUserVerification: true,
        });
        return verified ? { ...registrationInfo, transports: known } : null;
      } catch {
        // The package throws for every wrong answer. The text could hold the challenge.
        return null;
      }
    },

    credentialIdOf,

    check,

    /**
     * Checks the answer and the counter. `mustName`: nobody was known before, so the passkey has to say
     * whose it is (WebAuthn, section 7.2). The counter: section 6.1.1 calls one that does not grow a
     * sign of a copied key and leaves the consequence to us. We refuse it and tell the person.
     */
    async use(
      scope: AccountsScope,
      own: PersonClient,
      input: { userId: string; answer: unknown; challenge: string; mustName: boolean },
    ): Promise<boolean> {
      const { userId, answer, challenge, mustName } = input;
      const id = credentialIdOf(answer);
      if (!id) return false;
      const row = await own.passkey.findFirst({ where: { userId, credentialId: id } });
      const right = await check({ row, answer, challenge, mustName });
      if (!row || !right) return false;
      const { counter, backedUp } = right;
      const { count } = await own.passkey.updateMany({
        where: { id: row.id, userId, counter: counter === 0n ? 0n : { lt: counter } },
        data: { counter, backedUp, lastUsedAt: new Date() },
      });
      if (count === 1) return true;
      await writePlatformAudit(
        { tx: scope.tx, actor: { type: 'user', id: userId } },
        {
          action: 'passkey.counter_refused',
          targetType: 'Passkey',
          targetId: row.id,
          before: { counter: row.counter },
          after: { counter },
        },
      );
      await raiseAlert(scope, userId, 'passkey_suspicious', { name: row.name });
      return false;
    },
  };
}
export type Passkeys = ReturnType<typeof createPasskeys>;

/** For the list that the browser gets of a person who is known. */
export const allowedPasskeys = async (own: PersonClient, userId: string) =>
  (
    await own.passkey.findMany({
      where: { userId },
      select: { credentialId: true, transports: true },
      orderBy: { id: 'asc' },
    })
  ).map(({ credentialId, transports }) => ({ id: credentialId, transports }));
