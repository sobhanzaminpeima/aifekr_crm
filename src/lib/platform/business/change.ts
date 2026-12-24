import { writePlatformAudit } from '@/lib/audit';
import { checkBusiness } from '@/lib/business/create';
import { isModule } from '@/lib/business/modules';
import { cleanName } from '@/lib/business/name';
import type { PlatformScope, Region } from '@/lib/db';
import { AppError } from '@/lib/errors';
import { parsePhone } from '@/lib/phone';
import { authorizePlatform } from '@/lib/platform/authorize';
import type { PlatformProof } from '@/lib/platform/proof';
import { cleanText } from '@/lib/text/normalize';
import { checkReason, isId, openForWork, openUnlessClosed, writeBoth } from './open';

// Smaller work on one business: a new one, its modules, and what we note about it.

export type NewCustomer = {
  /** From the page of the form, so that sending it twice makes one business. */
  id: string;
  phone: string;
  owner: string;
  name: string;
  region: Region;
  industry: string;
  branch: string;
};

/** Makes a business for the person with this number, who gets in with an SMS code as always. */
export async function createForCustomer(scope: PlatformScope, input: NewCustomer): Promise<void> {
  await authorizePlatform(scope, 'business.create');
  const { id, region, industry } = input;
  if (!isId(id)) throw new AppError('not_found');
  const { name, branch } = checkBusiness(input);
  const phone = parsePhone(input.phone);
  if (!phone.ok || phone.kind === 'landline') throw new AppError('business.phone');
  let owner: string;
  try {
    owner = cleanName(input.owner);
  } catch {
    throw new AppError('business.owner');
  }
  // The answer to the first sending was lost. The business is there.
  if (await scope.tx.business.findUnique({ where: { id }, select: { id: true } })) return;
  const own = await scope.forBusiness(id);
  const made = await scope.createBusiness({
    phone: phone.e164,
    owner,
    name,
    region,
    industry,
    branch,
  });
  await writeBoth(
    scope,
    { id, own },
    {
      action: 'business.create',
      after: { name, region, industry, branch, ownerId: made.userId },
    },
  );
}

/** The same switch that the business has in its own settings. It deletes nothing. */
export async function setModule(
  scope: PlatformScope,
  { id, module, isOn }: { id: string; module: string; isOn: boolean },
): Promise<void> {
  await authorizePlatform(scope, 'business.modules');
  if (!isModule(module)) throw new AppError('not_found');
  const business = await openUnlessClosed(scope, id);
  const { moduleSwitch } = business.own;
  const where = { businessId_module: { businessId: id, module } };
  const now = await moduleSwitch.findUnique({ where });
  if (now?.isOn === isOn) return;
  await moduleSwitch.upsert({
    where,
    create: { businessId: id, module, isOn },
    update: { isOn },
  });
  await writeBoth(scope, business, {
    action: 'business.modules',
    before: { module, isOn: now?.isOn ?? 'default' },
    after: { module, isOn },
  });
}

const MAX_NOTE = 4000;

/** Only for us. It goes into our log alone, because the owner reads the other one. */
export async function addNote(
  scope: PlatformScope,
  { id, text: typed }: { id: string; text: string },
): Promise<void> {
  const me = await authorizePlatform(scope, 'business.note');
  const text = cleanText(typed);
  if (!text || text.length > MAX_NOTE) throw new AppError('business.note_text');
  const { own } = await openForWork(scope, id);
  const note = await own.businessNote.create({
    data: { businessId: id, text, createdById: me.staffId },
    select: { id: true },
  });
  await writePlatformAudit(scope, {
    action: 'business.note',
    targetType: 'Business',
    targetId: id,
    after: { noteId: note.id },
  });
}

/** Takes a note away from the page. The row stays. */
export async function removeNote(
  scope: PlatformScope,
  { id, noteId }: { id: string; noteId: string },
): Promise<void> {
  const me = await authorizePlatform(scope, 'business.note');
  if (!isId(noteId)) throw new AppError('not_found');
  const { own } = await openForWork(scope, id);
  const { count } = await own.businessNote.updateMany({
    where: { id: noteId, businessId: id, deletedAt: null },
    data: { deletedAt: new Date(), deletedById: me.staffId },
  });
  if (count === 0) throw new AppError('not_found');
  await writePlatformAudit(scope, {
    action: 'business.note_remove',
    targetType: 'Business',
    targetId: id,
    before: { noteId },
  });
}

/** On or off for this one business, whatever the share says. null: the share decides again. */
export async function chooseFlag(
  scope: PlatformScope,
  input: { id: string; flag: string; isOn: boolean | null; reason: string },
  proof?: PlatformProof,
): Promise<void> {
  await authorizePlatform(scope, 'flag.edit', proof);
  const { id, flag, isOn } = input;
  const reason = checkReason(input.reason);
  const known = await scope.tx.featureFlag.findUnique({ where: { name: flag } });
  if (!known) throw new AppError('not_found');
  const business = await openUnlessClosed(scope, id);
  const { featureFlagChoice } = business.own;
  const where = { businessId_flag: { businessId: id, flag } };
  const now = await featureFlagChoice.findUnique({ where });
  if ((now?.isOn ?? null) === isOn) throw new AppError('business.already');
  if (isOn === null) await featureFlagChoice.delete({ where });
  else {
    await featureFlagChoice.upsert({
      where,
      create: { businessId: id, flag, isOn },
      update: { isOn },
    });
  }
  await writeBoth(scope, business, {
    action: 'flag.choose',
    before: { flag, isOn: now?.isOn ?? 'share' },
    after: { flag, isOn: isOn ?? 'share', reason },
  });
}
