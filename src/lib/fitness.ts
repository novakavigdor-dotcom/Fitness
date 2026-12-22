/**
 * Fitness numbers: all-day stats from the watch, daily and weekly roll-ups,
 * streaks and formatting. Pure functions, no network or clocks.
 *
 * Points come only from scoring.ts, which turns sleep, steps and calories
 * burned into watch points.
 */
import type { WorkoutStats } from './strava';
import { addDays } from './time';

/** PRIVATE: users/{uid}/daily/{date}. All-day stats from Apple Health or Fitbit. */
export interface DailyStats {
  date: string;
  /** screenshot = read by the player's own AI app from a watch-app screenshot (Samsung, Garmin…). */
  source: 'apple' | 'fitbit' | 'screenshot';
  steps?: number;
  /** Calories burned by moving (kcal). */
  activeCal?: number;
  /** Calories burned at rest (kcal). */
  restingCal?: number;
  /** Total calories burned (kcal). */
  totalCal?: number;
  exerciseMin?: number;
  distanceKm?: number;
  floors?: number;
  standHours?: number;
  restingHr?: number;
  /** Heart-rate variability (ms). */
  hrv?: number;
  /** Blood oxygen (%). */
  spo2?: number;
  /** Breaths per minute. */
  respRate?: number;
  /** ml/kg/min */
  vo2max?: number;
  sleepMin?: number;
  deepMin?: number;
  remMin?: number;
  lightMin?: number;
  awakeMin?: number;
  updatedAt?: number;
}

export type StatKey = Exclude<keyof DailyStats, 'date' | 'source' | 'updatedAt'>;

/** Largest believable value for each stat. Anything above is dropped. Mirrored in firestore.rules. */
export const STAT_LIMITS: Record<StatKey, number> = {
  steps: 200000,
  activeCal: 20000,
  restingCal: 10000,
  totalCal: 30000,
  exerciseMin: 1440,
  distanceKm: 500,
  floors: 2000,
  standHours: 24,
  restingHr: 250,
  hrv: 500,
  spo2: 100,
  respRate: 80,
  vo2max: 100,
  sleepMin: 1440,
  deepMin: 1440,
  remMin: 1440,
  lightMin: 1440,
  awakeMin: 1440,
};

export const STAT_KEYS = Object.keys(STAT_LIMITS) as StatKey[];

/** Keeps only believable numbers, rounded. */
export function cleanStats(input: Partial<Record<StatKey, unknown>>): Partial<Record<StatKey, number>> {
  const out: Partial<Record<StatKey, number>> = {};
  for (const k of STAT_KEYS) {
    const v = Number(input[k]);
    if (input[k] === undefined || input[k] === null || input[k] === '' || !Number.isFinite(v) || v < 0 || v > STAT_LIMITS[k]) continue;
    const digits = k === 'distanceKm' ? 2 : k === 'respRate' || k === 'vo2max' || k === 'spo2' ? 1 : 0;
    const f = 10 ** digits;
    out[k] = Math.round(v * f) / f;
  }
  return out;
}

// ------------------------------------------------------------ Apple Health link

/**
 * Reads a number the way the iPhone Shortcut may write it: "8,432", "8 432",
 * "432.5 kcal", "3,2" (decimal comma). Returns NaN when there's no number.
 */
export function parseLooseNumber(raw: string): number {
  const t = raw.trim().replace(/[\u00a0\u202f\s](?=\d{3}\b)/g, '');
  const m = t.match(/-?\d[\d.,]*/);
  if (!m) return NaN;
  let s = m[0];
  if (/^\d{1,3}(,\d{3})+(\.\d+)?$/.test(s)) s = s.replace(/,/g, ''); // 8,432 or 1,234.5
  else if (/^\d{1,3}(\.\d{3})+(,\d+)?$/.test(s)) s = s.replace(/\./g, '').replace(',', '.'); // 8.432 or 1.234,5
  else s = s.replace(',', '.'); // 3,2
  return Number(s);
}

/** Distance: km by default; understands "mi" and "m". */
export function parseDistanceKm(raw: string): number {
  const n = parseLooseNumber(raw);
  if (!Number.isFinite(n)) return NaN;
  const unit = raw.toLowerCase().replace(/[\d.,\s]/g, '');
  if (unit.startsWith('mi')) return n * 1.609344;
  if (unit === 'm') return n / 1000;
  return n;
}

/** Energy: kcal by default; understands "kJ". */
export function parseKcal(raw: string): number {
  const n = parseLooseNumber(raw);
  return /kj/i.test(raw) ? n / 4.184 : n;
}

/** Sleep or exercise time in minutes: "7.5" hours, "450" minutes, "27000" seconds, "7 hr 30 min", "7:30". */
export function parseDurationMin(raw: string, plainUnit: 'hours' | 'minutes' | 'stage'): number {
  const t = raw.trim().toLowerCase();
  const hms = t.match(/^(\d{1,2}):(\d{2}):(\d{2})$/);
  if (hms) return Number(hms[1]) * 60 + Number(hms[2]) + Number(hms[3]) / 60;
  const hm = t.match(/^(\d{1,2}):(\d{2})$/);
  if (hm) return Number(hm[1]) * 60 + Number(hm[2]);
  const h = t.match(/(\d+(?:[.,]\d+)?)\s*(?:hours|hour|hrs|hr|h)(?![a-z])/);
  const m = t.match(/(\d+(?:[.,]\d+)?)\s*(?:minutes|minute|mins|min|m)(?![a-z])/);
  if (h || m) return (h ? parseLooseNumber(h[1]) * 60 : 0) + (m ? parseLooseNumber(m[1]) : 0);
  const n = parseLooseNumber(t);
  if (!Number.isFinite(n)) return NaN;
  if (n > 1440) return n / 60; // seconds
  // One sleep stage never lasts 5+ hours, so a bigger number is seconds; "1.2" is hours.
  if (plainUnit === 'stage' && n > 300) return n / 60;
  if (plainUnit === 'stage' && n < 6 && !Number.isInteger(n)) return n * 60;
  if (plainUnit === 'hours' && n <= 24) return n * 60;
  return n;
}

/** Short names used in the Shortcut's link. */
const LINK_KEYS: Record<string, { key: StatKey; parse: (raw: string) => number }> = {
  steps: { key: 'steps', parse: parseLooseNumber },
  acal: { key: 'activeCal', parse: parseKcal },
  rcal: { key: 'restingCal', parse: parseKcal },
  ex: { key: 'exerciseMin', parse: (r) => parseDurationMin(r, 'minutes') },
  dist: { key: 'distanceKm', parse: parseDistanceKm },
  fl: { key: 'floors', parse: parseLooseNumber },
  stand: { key: 'standHours', parse: parseLooseNumber },
  rhr: { key: 'restingHr', parse: parseLooseNumber },
  hrv: { key: 'hrv', parse: parseLooseNumber },
  spo2: { key: 'spo2', parse: (r) => {
    const n = parseLooseNumber(r);
    return n > 0 && n <= 1 ? n * 100 : n;
  } },
  resp: { key: 'respRate', parse: parseLooseNumber },
  vo2: { key: 'vo2max', parse: parseLooseNumber },
  sleep: { key: 'sleepMin', parse: (r) => parseDurationMin(r, 'hours') },
  deep: { key: 'deepMin', parse: (r) => parseDurationMin(r, 'stage') },
  rem: { key: 'remMin', parse: (r) => parseDurationMin(r, 'stage') },
  light: { key: 'lightMin', parse: (r) => parseDurationMin(r, 'minutes') },
  awake: { key: 'awakeMin', parse: (r) => parseDurationMin(r, 'minutes') },
};

export const LINK_PARAMS = Object.keys(LINK_KEYS);

/**
 * Reads the link the iPhone Shortcut opens, e.g.
 * https://site/health#d=2026-12-22&steps=8432&acal=512&sleep=7.4
 * Returns null if it holds no usable numbers.
 */
export function parseHealthLink(fragment: string, today: string): { date: string; stats: Partial<Record<StatKey, number>> } | null {
  const q = new URLSearchParams(fragment.replace(/^[#?]/, ''));
  let date = (q.get('d') ?? '').trim().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) date = today;
  // Only today or the last week: the Shortcut sends today's numbers.
  if (date > addDays(today, 1) || date < addDays(today, -7)) return null;
  const raw: Partial<Record<StatKey, unknown>> = {};
  for (const [param, { key, parse }] of Object.entries(LINK_KEYS)) {
    const v = q.get(param);
    if (v !== null && v.trim() !== '') raw[key] = parse(v);
  }
  const stats = cleanStats(raw);
  if (stats.activeCal !== undefined && stats.restingCal !== undefined) {
    const total = stats.activeCal + stats.restingCal;
    if (total <= STAT_LIMITS.totalCal) stats.totalCal = Math.round(total);
  }
  return Object.keys(stats).length ? { date, stats } : null;
}

// ------------------------------------------------------------ roll-ups

export interface WorkoutLikeStats {
  date: string;
  minutes: number;
  stats?: WorkoutStats;
}

/** SHARED with the league: one day's fitness numbers. No heart rate, no sleep. */
export interface SharedDay {
  /** Active calories burned. */
  cal: number;
  /** Active minutes. */
  min: number;
  km: number;
  steps: number;
  /** Number of workouts. */
  n: number;
}

export const SHARED_LIMITS: Record<keyof SharedDay, number> = {
  cal: 20000,
  min: 1440,
  km: 500,
  steps: 200000,
  n: 50,
};

export const EMPTY_DAY: SharedDay = { cal: 0, min: 0, km: 0, steps: 0, n: 0 };

/**
 * One day's shareable numbers. The watch's all-day numbers already include
 * workouts, so we take the larger of the two rather than adding them.
 */
export function sharedDay(daily: DailyStats | undefined, workouts: readonly WorkoutLikeStats[]): SharedDay {
  const wCal = workouts.reduce((s, w) => s + (w.stats?.calories ?? 0), 0);
  const wMin = workouts.reduce((s, w) => s + (w.minutes || 0), 0);
  const wKm = workouts.reduce((s, w) => s + (w.stats?.distanceKm ?? 0), 0);
  const d: SharedDay = {
    cal: Math.round(Math.max(daily?.activeCal ?? 0, wCal)),
    min: Math.round(Math.max(daily?.exerciseMin ?? 0, wMin)),
    km: Math.round(Math.max(daily?.distanceKm ?? 0, wKm) * 100) / 100,
    steps: Math.round(daily?.steps ?? 0),
    n: workouts.length,
  };
  for (const k of Object.keys(d) as (keyof SharedDay)[]) d[k] = Math.min(SHARED_LIMITS[k], d[k]);
  return d;
}

export function isEmptyDay(d: SharedDay): boolean {
  return d.cal === 0 && d.min === 0 && d.km === 0 && d.steps === 0 && d.n === 0;
}

export function sumDays(days: readonly SharedDay[]): SharedDay {
  const t = { ...EMPTY_DAY };
  for (const d of days) {
    t.cal += d.cal || 0;
    t.min += d.min || 0;
    t.km += d.km || 0;
    t.steps += d.steps || 0;
    t.n += d.n || 0;
  }
  t.km = Math.round(t.km * 100) / 100;
  return t;
}

/** Days in a row with at least one workout, ending today (or yesterday, if today has none yet). */
export function workoutStreak(datesWithWorkouts: Iterable<string>, today: string): number {
  const set = new Set(datesWithWorkouts);
  let day = set.has(today) ? today : addDays(today, -1);
  let n = 0;
  while (set.has(day)) {
    n++;
    day = addDays(day, -1);
  }
  return n;
}

// ------------------------------------------------------------ formatting

export function fmtDuration(min: number): string {
  const m = Math.round(min);
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  const r = m % 60;
  return r ? `${h} h ${r} min` : `${h} h`;
}

/** Minutes per km, e.g. "5:12 /km". */
export function fmtPace(kmh: number): string {
  if (!kmh || kmh <= 0) return '—';
  const secs = Math.round(3600 / kmh);
  return `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')} /km`;
}

const PACE_SPORTS = /run|walk|hik/i;
/** Running and walking show pace; everything else shows speed. */
export function speedLabel(sport: string | undefined, kmh: number): { label: string; value: string } {
  if (sport && PACE_SPORTS.test(sport)) return { label: 'Pace', value: fmtPace(kmh) };
  return { label: 'Speed', value: `${kmh.toFixed(1)} km/h` };
}

export function fmtInt(n: number): string {
  return Math.round(n).toLocaleString('en-US');
}

export function fmtKm(km: number): string {
  return km >= 100 ? `${Math.round(km)} km` : `${km.toFixed(km >= 10 ? 1 : 2)} km`;
}
