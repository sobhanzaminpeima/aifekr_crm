import { z } from 'zod';
import { raiseAlert, type Alerts } from '@/lib/alerts';
import { databaseNow, type TenantScope } from '@/lib/db';
import { ownersOf } from '@/lib/pilot/owners';
import { providerOf } from '@/lib/resellers/provider';
import { wallClock } from '@/lib/time';
import {
  activity,
  daysBefore,
  FEATURES,
  hasStarted,
  openTalks,
  usesFeature,
  wroteAfter,
} from './goal';
import {
  fillText,
  infoOf,
  isHeld,
  isJourney,
  isQuiet,
  JOURNEY_NAMES,
  RESULT_DAYS,
  WEEK_LIMIT,
  type Journey,
} from './journeys';

// The one queue of all messages that keep customers. Whether a message may go is asked at the moment
// of sending: goal, answer, choice of the person, quiet hours, limit of the week. They stay inside the
// product: no SMS and no email leaves from here.

const DAY = 86_400_000;
export type Touch = {
  journey: Journey;
  /** Once for each business. */
  key: string;
  /** The alert with the usual text, and its numbers. */
  kind: keyof Alerts;
  data?: Record<string, string>;
  why?: Record<string, string | number>;
};

/** Before anything that counts the messages of the week, so that two workers do not both send. */
const lock = ({ tx, businessId }: TenantScope) =>
  tx.$queryRaw`select pg_advisory_xact_lock(hashtextextended(${`care:${businessId}`}, 0))::text`;

/** Puts one message into the queue. False: it is there already, or the journey is off. */
export async function queueTouch(s: TenantScope, touch: Touch, now: Date): Promise<boolean> {
  const journey = await s.tx.careJourney.findUnique({ where: { code: touch.journey } });
  if (!journey?.isOn) return false;
  const { priority, days, essential = false, marketing = false } = infoOf(touch.journey);
  const held = isHeld(s.businessId, touch.journey, journey.holdout);
  const { count } = await s.tx.careTouch.createMany({
    data: [
      {
        businessId: s.businessId,
        journey: touch.journey,
        key: touch.key,
        state: held ? 'held' : journey.needsYes ? 'proposed' : 'waiting',
        data: { kind: touch.kind, ...touch.data },
        ...(touch.why && { why: touch.why }),
        priority,
        essential,
        marketing,
        dueAt: now,
        createdAt: now,
        expiresAt: new Date(now.getTime() + days * DAY),
      },
    ],
    skipDuplicates: true,
  });
  return count === 1;
}

const kept = z.record(z.string(), z.string()).catch({});

/** Whether the thing that this message wanted has happened. */
async function isReached(
  s: TenantScope,
  journey: Journey,
  data: Record<string, string>,
  since: Date,
  now: Date,
): Promise<boolean> {
  switch (infoOf(journey).goal) {
    case 'started':
      return hasStarted(s);
    case 'feature': {
      const feature = FEATURES.find((name) => name === data.feature);
      return feature !== undefined && (await usesFeature(s, feature));
    }
    case 'use': {
      const { days } = await activity(s, daysBefore(now, 7), now);
      return days >= 3 && days > Number(data.days ?? 0);
    }
    case 'solved':
      return data.cause === 'talk' && (await openTalks(s, since)) === 0;
    default:
      return false;
  }
}

/**
 * Ends what has reached its goal or was answered. Also for messages that went out lately and for the
 * comparison group, because that is the result of the journey.
 */
export async function stopReached(s: TenantScope, now: Date): Promise<void> {
  const rows = await s.tx.careTouch.findMany({
    where: {
      OR: [
        { state: { in: ['proposed', 'waiting'] } },
        {
          state: { in: ['sent', 'held'] },
          goalAt: null,
          createdAt: { gt: daysBefore(now, RESULT_DAYS + 7) },
        },
      ],
    },
  });
  for (const row of rows) {
    if (!isJourney(row.journey)) continue;
    const since = row.sentAt ?? row.createdAt;
    if (now.getTime() - since.getTime() > RESULT_DAYS * DAY) continue;
    const isOpen = row.state === 'proposed' || row.state === 'waiting';
    if (await isReached(s, row.journey, kept.parse(row.data), since, now)) {
      await s.tx.careTouch.update({
        where: { id: row.id },
        data: isOpen ? { state: 'stopped', reason: 'goal', goalAt: now } : { goalAt: now },
      });
    } else if (isOpen && infoOf(row.journey).goal && (await wroteAfter(s, row.createdAt))) {
      await s.tx.careTouch.update({
        where: { id: row.id },
        data: { state: 'stopped', reason: 'answer' },
      });
    }
  }
}

/** The business has written to us: at once, nothing that asked for an answer goes out any more. */
export async function stopAfterAnswer({ tx }: TenantScope): Promise<void> {
  const journeys = JOURNEY_NAMES.filter((name) => infoOf(name).goal);
  await tx.careTouch.updateMany({
    where: { state: { in: ['proposed', 'waiting'] }, journey: { in: journeys } },
    data: { state: 'stopped', reason: 'answer' },
  });
}

/** Who of the owners hears this one: `now`, and `later` where it is quiet at the moment. */
async function listeners(s: TenantScope, journey: Journey, hour: number) {
  const owners = await ownersOf(s);
  const choices = await s.tx.careChoice.findMany({ where: { userId: { in: owners } } });
  const { marketing, essential } = infoOf(journey);
  const willing = owners
    .map((userId) => ({ userId, choice: choices.find((one) => one.userId === userId) }))
    .filter(
      ({ choice }) =>
        (essential || !choice?.off.includes(journey)) && (!marketing || !!choice?.marketingAt),
    );
  const [now, later]: [string[], string[]] = [[], []];
  for (const { userId, choice } of willing)
    (isQuiet(hour, choice?.quietFrom ?? 21, choice?.quietTo ?? 9) ? later : now).push(userId);
  return { now, later };
}

/** Sends what may go now. It can run as often as it likes. */
export async function sendCare(s: TenantScope, at?: Date): Promise<number> {
  await lock(s);
  const now = at ?? (await databaseNow(s.tx));
  await stopReached(s, now);
  const waiting = await s.tx.careTouch.findMany({
    where: { state: 'waiting', dueAt: { lte: now } },
    orderBy: [{ priority: 'desc' }, { dueAt: 'asc' }, { id: 'asc' }],
  });
  if (waiting.length === 0) return 0;
  const { region, status } = await s.tx.business.findUniqueOrThrow({
    where: { id: s.businessId },
    select: { region: true, status: true },
  });
  if (status !== 'active') return 0;
  const zone = region === 'iran' ? 'Asia/Tehran' : 'UTC';
  const hour = Number(wallClock(now, zone).time.slice(0, 2));
  const provider = await providerOf(s);
  let left =
    WEEK_LIMIT -
    (await s.tx.careTouch.count({
      where: { essential: false, toldAt: { gt: daysBefore(now, 7) } },
    }));
  const rows = await s.tx.careJourney.findMany();
  let sent = 0;
  for (const row of waiting) {
    const isBegun = row.toldAt !== null;
    const done = { state: 'sent', sentAt: row.toldAt ?? now };
    // What one owner has heard was sent, also when it became too late for another.
    const skip = (reason: string) =>
      s.tx.careTouch.update({
        where: { id: row.id },
        data: isBegun ? done : { state: 'skipped', reason },
      });
    const journey = rows.find(({ code }) => code === row.journey);
    if (!isJourney(row.journey) || !journey?.isOn) await skip('off');
    else if (row.expiresAt <= now) await skip('late');
    else if (provider?.careOff.includes(row.journey)) await skip('provider');
    else {
      const found = await listeners(s, row.journey, hour);
      const willing = found.now.filter((id) => !row.toldIds.includes(id));
      const isAll = found.later.every((id) => row.toldIds.includes(id));
      if (willing.length === 0 && isAll) await skip('choice');
      else if (willing.length > 0 && (isBegun || row.essential || left > 0)) {
        const data = kept.parse(row.data);
        const { kind, ...numbers } = data;
        const own = row.text ?? (region === 'iran' ? journey.textFa : journey.textEn);
        for (const userId of willing) {
          if (own) await raiseAlert(s, userId, 'care_note', { text: fillText(own, numbers) });
          else await raiseAlert(s, userId, kind as 'welcome', numbers as Record<string, never>);
        }
        await s.tx.careTouch.update({
          where: { id: row.id },
          data: {
            toldIds: [...row.toldIds, ...willing],
            toldAt: row.toldAt ?? now,
            ...(isAll && done),
          },
        });
        if (!row.essential && !isBegun) left -= 1;
        sent += 1;
      }
    }
  }
  return sent;
}

/** Whether there is something to send, for the plan of the worker. */
export const hasCare = async ({ tx }: TenantScope, now: Date): Promise<boolean> =>
  (await tx.careTouch.findFirst({
    where: { state: 'waiting', dueAt: { lte: now } },
    select: { id: true },
  })) !== null;
