/**
 * Date helpers. Every "day" in Locked In is a calendar day in America/Toronto,
 * written as a 'YYYY-MM-DD' string. Weeks run Monday to Sunday and are named
 * by their Monday. All functions are pure (pass `now` in tests).
 */

export const ZONE = 'America/Toronto';

const dateFmt = new Intl.DateTimeFormat('en-CA', {
  timeZone: ZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

const partsFmt = new Intl.DateTimeFormat('en-US', {
  timeZone: ZONE,
  hourCycle: 'h23',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
});

/** Toronto calendar date of an instant. */
export function torontoDate(at: Date = new Date()): string {
  return dateFmt.format(at);
}

function parse(date: string): [number, number, number] {
  const [y, m, d] = date.split('-').map(Number);
  return [y, m, d];
}

function fmt(y: number, m: number, d: number): string {
  return `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

export function isDateString(s: unknown): s is string {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const [y, m, d] = parse(s);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

export function addDays(date: string, n: number): string {
  const [y, m, d] = parse(date);
  const dt = new Date(Date.UTC(y, m - 1, d + n));
  return fmt(dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate());
}

/** 0 = Monday ... 6 = Sunday */
export function weekdayIndex(date: string): number {
  const [y, m, d] = parse(date);
  return (new Date(Date.UTC(y, m - 1, d)).getUTCDay() + 6) % 7;
}

export function mondayOf(date: string): string {
  return addDays(date, -weekdayIndex(date));
}

export function weekDates(monday: string): string[] {
  return Array.from({ length: 7 }, (_, i) => addDays(monday, i));
}

export function daysBetween(a: string, b: string): number {
  const [y1, m1, d1] = parse(a);
  const [y2, m2, d2] = parse(b);
  return Math.round((Date.UTC(y2, m2 - 1, d2) - Date.UTC(y1, m1 - 1, d1)) / 86400000);
}

export function currentMonday(now: Date = new Date()): string {
  return mondayOf(torontoDate(now));
}

export function nextMonday(now: Date = new Date()): string {
  return addDays(currentMonday(now), 7);
}

/** Toronto UTC offset in minutes at an instant (e.g. -300 in winter, -240 in summer). */
export function torontoOffsetMinutes(at: Date): number {
  const p: Record<string, number> = {};
  for (const part of partsFmt.formatToParts(at)) {
    if (part.type !== 'literal') p[part.type] = Number(part.value);
  }
  const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  return Math.round((asUtc - Math.floor(at.getTime() / 1000) * 1000) / 60000);
}

/** The instant when the Toronto wall clock shows `date` at `hour`:00. */
export function torontoInstant(date: string, hour = 0): Date {
  const [y, m, d] = parse(date);
  const wall = Date.UTC(y, m - 1, d, hour);
  // Two passes handle the offset changing between the guess and the answer.
  let guess = wall - torontoOffsetMinutes(new Date(wall)) * 60000;
  guess = wall - torontoOffsetMinutes(new Date(guess)) * 60000;
  return new Date(guess);
}

/** Entries for `date` can be changed until noon the next day, Toronto time. */
export function lockTime(date: string): Date {
  return torontoInstant(addDays(date, 1), 12);
}

export function isLocked(date: string, now: Date = new Date()): boolean {
  return now.getTime() >= lockTime(date).getTime();
}

/** Days that can still be edited right now: today, and yesterday before noon. */
export function editableDates(now: Date = new Date()): string[] {
  const today = torontoDate(now);
  const yesterday = addDays(today, -1);
  return isLocked(yesterday, now) ? [today] : [today, yesterday];
}

/** Rest days for a week must be chosen before that week's Monday starts. */
export function canChangeRestDays(monday: string, now: Date = new Date()): boolean {
  return now.getTime() < torontoInstant(monday, 0).getTime();
}

export const DAY_SHORT = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

export function prettyDate(date: string): string {
  const [y, m, d] = parse(date);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  });
}

export function shortDate(date: string): string {
  const [y, m, d] = parse(date);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  });
}
