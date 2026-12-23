import { periodDays, type Calendar, type Day, type Period } from './day';

const clocks = new Map<string, Intl.DateTimeFormat>();

/** Throws a RangeError for an unknown zone. */
function clockOf(zone: string): Intl.DateTimeFormat {
  let clock = clocks.get(zone);
  if (!clock) {
    clock = new Intl.DateTimeFormat('en-u-ca-gregory-nu-latn', {
      timeZone: zone,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
    clocks.set(zone, clock);
  }
  return clock;
}

export function isTimeZone(zone: string): boolean {
  try {
    clockOf(zone);
    return true;
  } catch {
    return false;
  }
}

/** What a calendar and a clock on the wall show in this zone. */
export function wallClock(instant: Date, zone: string): { day: Day; time: string } {
  const parts = Object.fromEntries(
    clockOf(zone)
      .formatToParts(instant)
      .map((part) => [part.type, part.value]),
  );
  return {
    day: `${parts.year!.padStart(4, '0')}-${parts.month}-${parts.day}` as Day,
    time: `${parts.hour}:${parts.minute}:${parts.second}`,
  };
}

export const dayIn = (instant: Date, zone: string): Day => wallClock(instant, zone).day;

const wallMs = (ms: number, zone: string) => {
  const { day, time } = wallClock(new Date(ms), zone);
  return Date.parse(`${day}T${time}Z`);
};

const DAY_MS = 86_400_000;

/**
 * The instant of a wall time "HH:mm". When the clock is put back and the time comes twice, the first
 * one counts. When it is put forward and the time does not exist, it moves later by the same step.
 */
export function instantOf(day: Day, time: string, zone: string): Date {
  const wall = Date.parse(`${day}T${time}Z`);
  if (Number.isNaN(wall)) throw new RangeError(`Not a day and time: ${day} ${time}`);
  const offsets = [wall - DAY_MS, wall + DAY_MS].map((ms) => wallMs(ms, zone) - ms);
  const fits = offsets.map((offset) => wall - offset).filter((ms) => wallMs(ms, zone) === wall);
  return new Date(fits.length > 0 ? Math.min(...fits) : wall - offsets[0]!);
}

/** The first moment of the day. It is not always 00:00: some zones changed their clock at midnight. */
export function startOfDay(day: Day, zone: string): Date {
  const instant = instantOf(day, '00:00', zone).getTime();
  if (wallMs(instant, zone) === Date.parse(day)) return new Date(instant);
  // Midnight was skipped. Look for the moment of the change.
  let before = instant - DAY_MS;
  let after = instant;
  while (after - before > 1) {
    const middle = Math.floor((before + after) / 2);
    if (dayIn(new Date(middle), zone) >= day) after = middle;
    else before = middle;
  }
  return new Date(after);
}

/**
 * The period around `day` as instants for a query: `from <= time AND time < until`. The end is not
 * included, so no last millisecond is lost.
 */
export function periodRange(
  day: Day,
  period: Period,
  { zone, calendar }: { zone: string; calendar: Calendar },
): { from: Date; until: Date } {
  const { from, next } = periodDays(day, period, calendar);
  return { from: startOfDay(from, zone), until: startOfDay(next, zone) };
}
