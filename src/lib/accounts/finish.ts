import { writePlatformAudit } from '@/lib/audit';
import { raiseAlert } from '@/lib/alerts';
import type { AccountsScope, Actor, PersonClient, ProofMeans } from '@/lib/db';
import { lockPerson } from '@/lib/security/factors';
import { createStep } from '@/lib/security/steps';
import { deviceName } from './device-name';
import { DEVICE_SECONDS, type createKnownDevice } from './known-device';
import { startSession } from './session';
import { hashToken } from './token';

/** What a browser brings to a sign-in, whatever it contains. */
export type Browser = {
  /** The session that it had until now. It ends. */
  oldToken?: string;
  /** The mark of known-device.ts. */
  device?: string;
  /** The User-Agent header. */
  agent?: string | null;
};

export type SignInResult =
  /** `device`: the new mark for the browser; undefined for a person without a number. */
  | { kind: 'signed_in'; token: string; userId: string; device: string | undefined }
  /** The first proof was right. `step` opens only the page for the second one. */
  | { kind: 'second_factor'; step: string };

type Devices = ReturnType<typeof createKnownDevice>;
type Input = {
  userId: string;
  /** The account was made in this moment, so there is nobody to warn. */
  isNew?: boolean;
  means: ProofMeans;
  browser: Browser;
};

/** An authenticator that is confirmed, or any passkey. Then one proof alone opens nothing. */
export async function hasSecondFactor(own: PersonClient, userId: string): Promise<boolean> {
  const [authenticators, passkeys] = [
    await own.authenticator.count({ where: { userId, confirmedAt: { not: null } } }),
    await own.passkey.count({ where: { userId } }),
  ];
  return authenticators + passkeys > 0;
}

/** After a right phone code or password: a session, or the step to the second proof. */
export async function afterFirstProof(
  scope: AccountsScope,
  devices: Devices,
  input: Input,
): Promise<SignInResult> {
  const own = await scope.actAs(input.userId);
  // A second factor that is just being added counts already: its change ends what is open by then.
  await lockPerson(scope.tx, input.userId);
  if (!(await hasSecondFactor(own, input.userId))) return finishSignIn(scope, devices, input);
  const step = await createStep(scope.tx, { purpose: 'second_factor', userId: input.userId });
  await writePlatformAudit(
    { tx: scope.tx, actor: { type: 'user', id: input.userId } },
    {
      action: 'sign_in.first_proof',
      targetType: 'User',
      targetId: input.userId,
      after: { provedWith: input.means },
    },
  );
  return { kind: 'second_factor', step };
}

/** All proofs are right: remembers the browser, warns about a new one, and opens the session. */
export async function finishSignIn(
  scope: AccountsScope,
  devices: Devices,
  { userId, isNew = false, means, browser }: Input,
): Promise<SignInResult> {
  const { tx } = scope;
  const own = await scope.actAs(userId);
  const { phone } = (await own.user.findUnique({
    where: { id: userId },
    select: { phone: true },
  }))!;
  let device: { id: string; name: string } | undefined;
  let mark: string | undefined;
  if (phone) {
    const known = (await devices.knownId(scope, browser.device, phone)) ?? undefined;
    mark = devices.issue(phone, undefined, known);
    device = await rememberDevice(scope, own, {
      userId,
      deviceHash: hashToken(mark.split('.')[0]!),
      name: deviceName(browser.agent),
      quiet: isNew,
    });
  }
  const token = await startSession(tx, {
    userId,
    oldToken: browser.oldToken,
    provedWith: means,
    deviceId: device?.id,
    name: device?.name,
  });
  return { kind: 'signed_in', token, userId, device: mark };
}

async function rememberDevice(
  { tx }: AccountsScope,
  own: PersonClient,
  input: { userId: string; deviceHash: string; name: string; quiet: boolean },
): Promise<{ id: string; name: string }> {
  const { userId, deviceHash, name, quiet } = input;
  const actor: Actor = { type: 'user', id: userId };
  // Not seen for as long as the mark in the browser is good: that browser would be new as well.
  const before = new Date(Date.now() - DEVICE_SECONDS * 1000);
  const old = await own.userDevice.findMany({
    where: { userId, lastSeenAt: { lt: before } },
    select: { id: true },
  });
  if (old.length > 0)
    await forgetDevices(
      tx,
      own,
      userId,
      old.map(({ id }) => id),
    );

  const { count } = await own.userDevice.createMany({
    data: [{ userId, deviceHash, name }],
    skipDuplicates: true,
  });
  const row = await own.userDevice.update({
    where: { userId_deviceHash: { userId, deviceHash } },
    data: { lastSeenAt: new Date() },
    select: { id: true, name: true },
  });
  if (count === 1) {
    await writePlatformAudit(
      { tx, actor },
      { action: 'device.add', targetType: 'UserDevice', targetId: row.id, after: { userId, name } },
    );
    if (!quiet) await raiseAlert({ tx }, userId, 'new_device', { device: name });
  }
  return row;
}

/** The sessions stay in the list, without their device. */
export async function forgetDevices(
  tx: AccountsScope['tx'],
  own: PersonClient,
  userId: string,
  ids: string[],
): Promise<void> {
  await tx.session.updateMany({
    where: { userId, deviceId: { in: ids } },
    data: { deviceId: null },
  });
  await own.userDevice.deleteMany({ where: { userId, id: { in: ids } } });
}
