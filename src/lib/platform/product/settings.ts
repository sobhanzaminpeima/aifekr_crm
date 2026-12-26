import { writePlatformAudit } from '@/lib/audit';
import { databaseNow, type PlatformScope } from '@/lib/db';
import { AppError } from '@/lib/errors';
import { MAINTENANCE, maintenanceOf } from '@/lib/maintenance';
import { mayPlatform } from '@/lib/platform/actions';
import { authorizePlatform } from '@/lib/platform/authorize';
import type { PlatformProof } from '@/lib/platform/proof';
import { checkContact, CONTACT, contactOf } from '@/lib/announcements/contact';

// Only what the program really reads is here. A later stage adds its setting together with its reader.

export async function readSettings(scope: PlatformScope) {
  const me = await authorizePlatform(scope, 'setting.view');
  const row = await scope.tx.platformSetting.findUnique({ where: { name: CONTACT } });
  const changedBy =
    row &&
    (await scope.tx.platformStaff.findUnique({
      where: { id: row.updatedById },
      select: { name: true },
    }));
  return {
    canEdit: mayPlatform(me.role, 'setting.edit'),
    contact: contactOf(row?.value),
    maintenance: maintenanceOf(
      (await scope.tx.platformSetting.findUnique({ where: { name: MAINTENANCE } }))?.value,
    ),
    changed: row && { at: row.updatedAt, by: changedBy?.name ?? null },
  };
}

/** How customers reach us. Everybody may know it, so it is no secret. */
export async function saveContact(
  scope: PlatformScope,
  typed: { phone: string; email: string },
  proof?: PlatformProof,
): Promise<void> {
  const me = await authorizePlatform(scope, 'setting.edit', proof);
  const contact = checkContact(typed);
  if (!contact.phone && !contact.email) throw new AppError('setting.contact_empty');
  const { platformSetting } = scope.tx;
  const now = await platformSetting.findUnique({ where: { name: CONTACT } });
  await platformSetting.upsert({
    where: { name: CONTACT },
    create: { name: CONTACT, value: contact, updatedById: me.staffId },
    update: { value: contact, updatedById: me.staffId },
  });
  await writePlatformAudit(scope, {
    action: 'setting.save',
    targetType: 'PlatformSetting',
    targetId: CONTACT,
    before: now ? contactOf(now.value) : undefined,
    after: contact,
  });
}

/** `minutes` is only what people read. It ends when somebody of us ends it. */
export async function switchMaintenance(
  scope: PlatformScope,
  { isOn, minutes }: { isOn: boolean; minutes: number },
  proof?: PlatformProof,
): Promise<void> {
  const me = await authorizePlatform(scope, 'maintenance.switch', proof);
  if (isOn && !(Number.isInteger(minutes) && minutes >= 5 && minutes <= 24 * 60))
    throw new AppError('setting.minutes');
  const now = await databaseNow(scope.tx);
  const until = isOn ? new Date(now.getTime() + minutes * 60_000).toISOString() : null;
  const value = { isOn, until };
  await scope.tx.platformSetting.upsert({
    where: { name: MAINTENANCE },
    create: { name: MAINTENANCE, value, updatedById: me.staffId },
    update: { value, updatedById: me.staffId },
  });
  await writePlatformAudit(scope, {
    action: isOn ? 'maintenance.start' : 'maintenance.end',
    targetType: 'PlatformSetting',
    targetId: MAINTENANCE,
    after: value,
  });
}
