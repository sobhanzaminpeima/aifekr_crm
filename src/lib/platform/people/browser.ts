import { deviceName } from '@/lib/accounts/device-name';
import { createKnownDevice, DEVICE_SECONDS } from '@/lib/accounts/known-device';
import { hashToken } from '@/lib/accounts/token';
import { writePlatformAudit } from '@/lib/audit';
import type { KeyedHash } from '@/lib/crypto/keyed-hash';
import type { PlatformScope } from '@/lib/db';
import { alertStaff, staffIdsOf } from '../alerts';
import { startStaffSession, type StrongMeans } from '../session';
import { asPerson, type Tx } from './tools';

/** What a browser brings to the sign-in, whatever it contains. */
export type Browser = {
  /** The session that it had until now. It ends. */
  oldToken?: string;
  /** The mark of a browser that this person has used before. It opens nothing. */
  device?: string;
  /** The User-Agent header. */
  agent?: string | null;
  address: string | null;
};
export type SignedInStaff = { kind: 'signed_in'; token: string; device: string };

export function createBrowsers(hash: KeyedHash) {
  const marks = createKnownDevice(hash);
  // Never the same as a phone number of /app, which starts with a plus sign.
  const subject = (login: string) => `admin:${login}`;
  const oldest = () => new Date(Date.now() - DEVICE_SECONDS * 1000);

  /** The id of the browser, while it is also among the devices of the person with this name. */
  async function knownId(tx: Tx, mark: string | undefined, login: string): Promise<string | null> {
    const id = marks.idOf(mark, subject(login));
    if (!id) return null;
    const count = await tx.platformDevice.count({
      where: { deviceHash: hashToken(id), staff: { login }, lastSeenAt: { gt: oldest() } },
    });
    return count > 0 ? id : null;
  }

  /**
   * All proofs are right. The account may have been closed in the meantime: then null. Remembers the
   * browser, warns about a new one, and opens the session.
   */
  async function open(
    { tx, actor }: PlatformScope,
    input: { staffId: string; means: StrongMeans; browser: Browser; isFirst?: boolean },
  ): Promise<SignedInStaff | null> {
    const { staffId, means, browser, isFirst = false } = input;
    const person = await tx.platformStaff.findFirst({
      where: { id: staffId, status: 'active' },
      select: { login: true, isEmergency: true },
    });
    if (!person) return null;
    const { login, isEmergency } = person;
    const known = await knownId(tx, browser.device, login);
    const mark = marks.issue(subject(login), undefined, known ?? undefined);
    const deviceHash = hashToken(mark.split('.')[0]!);
    const name = deviceName(browser.agent);
    if (!known) {
      await tx.platformDevice.createMany({ data: [{ staffId, deviceHash, name }] });
    }
    const device = await tx.platformDevice.update({
      where: { staffId_deviceHash: { staffId, deviceHash } },
      data: { lastSeenAt: new Date() },
      select: { id: true, name: true },
    });
    if (!known) {
      await writePlatformAudit(
        { tx, actor: asPerson(staffId) },
        {
          action: 'platform_device.add',
          targetType: 'PlatformDevice',
          targetId: device.id,
          after: { staffId, name, address: browser.address },
        },
      );
      if (!isFirst && !isEmergency)
        await alertStaff({ tx }, [staffId], 'new_device', { device: name });
    }
    if (isEmergency) {
      const owners = await staffIdsOf({ tx }, { roles: ['owner'] });
      await alertStaff({ tx }, owners, 'emergency_used', { device: name });
    }
    const { token } = await startStaffSession(
      { tx, actor },
      {
        staffId,
        provedWith: means,
        oldToken: browser.oldToken,
        deviceId: device.id,
        name: device.name,
        address: browser.address,
      },
    );
    return { kind: 'signed_in', token, device: mark };
  }

  return { knownId, open };
}
export type Browsers = ReturnType<typeof createBrowsers>;

/** These browsers are strangers again: their next sign-in is a new device. */
export const forgetStaffDevices = (tx: Tx, staffId: string, ids?: string[]) =>
  tx.platformDevice.updateMany({
    where: { staffId, ...(ids && { id: { in: ids } }) },
    data: { lastSeenAt: new Date(0) },
  });
