/**
 * Turning Strava activities into Locked In workouts. Pure functions, no network.
 *
 * Only these fields ever reach the app (the server function strips everything
 * else, including maps, GPS points and heart-rate data).
 */
import type { Effort, WorkoutType } from '../scoring/scoring';

export interface StravaActivity {
  id: number;
  name: string;
  sport_type: string;
  /** Local start time as Strava gives it, e.g. "2026-12-21T07:30:00Z" (the Z is not real UTC). */
  start_date_local: string;
  moving_time: number;
  elapsed_time: number;
  /** 1–10 if the athlete rated how hard it felt. */
  perceived_exertion?: number | null;
  /** Metres. */
  distance?: number;
  /** Metres climbed. */
  total_elevation_gain?: number;
  /** Metres per second. */
  average_speed?: number;
  max_speed?: number;
  average_heartrate?: number;
  max_heartrate?: number;
  average_cadence?: number;
  average_watts?: number;
  /** Only on the detailed activity (fetched separately). */
  calories?: number;
}

/** Workout numbers from the watch. All optional: manual logs and some sports have none. */
export interface WorkoutStats {
  sport?: string;
  distanceKm?: number;
  elevM?: number;
  /** km/h */
  avgKmh?: number;
  maxKmh?: number;
  avgHr?: number;
  maxHr?: number;
  cadence?: number;
  watts?: number;
  calories?: number;
}

export interface ImportedWorkout {
  /** Firestore document id, fixed so the same activity is never added twice. */
  docId: string;
  extId: string;
  date: string;
  type: WorkoutType;
  minutes: number;
  effort: Effort;
  title: string;
  source: 'strava' | 'fitbit';
  stats: WorkoutStats;
}

const STRENGTH = new Set([
  'WeightTraining',
  'Crossfit',
  'Workout',
  'HighIntensityIntervalTraining',
  'Pilates',
]);
const STRETCH = new Set(['Yoga']);
const WALK = new Set(['Walk']);

/** Activities shorter than this are ignored (accidental starts on the watch). */
export const MIN_SECONDS = 5 * 60;

export function typeForSport(sport: string): WorkoutType {
  if (STRENGTH.has(sport)) return 'strength';
  if (STRETCH.has(sport)) return 'stretch';
  if (WALK.has(sport)) return 'walk';
  return 'cardio';
}

/** Strava's 1–10 "how did it feel" rating. Unrated activities count as medium; the player can change it. */
export function effortFromExertion(rating: number | null | undefined): Effort {
  if (typeof rating !== 'number' || !Number.isFinite(rating)) return 'medium';
  if (rating <= 4) return 'easy';
  if (rating <= 7) return 'medium';
  return 'hard';
}

/**
 * Effort from heart rate: the average for the workout as a share of the
 * player's max. Lifting keeps the heart rate lower than running, so strength
 * has lower cut-offs. Returns null when there's no heart rate.
 */
export function effortFromHeartRate(avgHr: number | undefined, maxHr: number, type: WorkoutType): Effort | null {
  if (!avgHr || !Number.isFinite(avgHr) || avgHr <= 0 || !maxHr || maxHr <= 0) return null;
  const share = avgHr / maxHr;
  const [easy, medium] = type === 'strength' ? [0.6, 0.72] : [0.65, 0.78];
  if (share < easy) return 'easy';
  if (share < medium) return 'medium';
  return 'hard';
}

/** The max heart rate used for effort: the player's own number, else the highest seen (at least 170). */
export const DEFAULT_MAX_HR = 170;
export function referenceMaxHr(setByPlayer: number | undefined, highestSeen: number | undefined): number {
  if (setByPlayer && setByPlayer >= 120 && setByPlayer <= 230) return setByPlayer;
  return Math.max(DEFAULT_MAX_HR, Math.min(230, highestSeen ?? 0));
}

/** Effort for an import: what the player rated on Strava, else heart rate, else medium. */
export function importEffort(a: Pick<StravaActivity, 'perceived_exertion' | 'average_heartrate'>, type: WorkoutType, maxHr: number): Effort {
  if (typeof a.perceived_exertion === 'number' && Number.isFinite(a.perceived_exertion)) return effortFromExertion(a.perceived_exertion);
  return effortFromHeartRate(a.average_heartrate, maxHr, type) ?? 'medium';
}

const num = (v: unknown, max: number, digits = 0): number | undefined => {
  const n = Number(v);
  if (v === undefined || v === null || !Number.isFinite(n) || n <= 0 || n > max) return undefined;
  const f = 10 ** digits;
  return Math.round(n * f) / f;
};

export function statsFor(a: StravaActivity): WorkoutStats {
  const s: WorkoutStats = {
    sport: typeof a.sport_type === 'string' && a.sport_type ? a.sport_type.slice(0, 40) : undefined,
    distanceKm: num((a.distance ?? 0) / 1000, 2000, 2),
    elevM: num(a.total_elevation_gain, 20000),
    avgKmh: num((a.average_speed ?? 0) * 3.6, 300, 1),
    maxKmh: num((a.max_speed ?? 0) * 3.6, 300, 1),
    avgHr: num(a.average_heartrate, 250),
    maxHr: num(a.max_heartrate, 250),
    cadence: num(a.average_cadence, 300),
    watts: num(a.average_watts, 3000),
    calories: num(a.calories, 20000),
  };
  for (const k of Object.keys(s) as (keyof WorkoutStats)[]) if (s[k] === undefined) delete s[k];
  return s;
}

export function activityDate(a: Pick<StravaActivity, 'start_date_local'>): string | null {
  const d = typeof a.start_date_local === 'string' ? a.start_date_local.slice(0, 10) : '';
  return /^\d{4}-\d{2}-\d{2}$/.test(d) ? d : null;
}

export function docIdFor(activityId: number | string): string {
  return `strava_${activityId}`;
}

export function toWorkout(a: StravaActivity, maxHr: number = DEFAULT_MAX_HR): ImportedWorkout | null {
  const date = activityDate(a);
  if (!date || !Number.isSafeInteger(a.id) || a.id <= 0) return null;
  const seconds = Math.max(0, Number(a.moving_time) || 0) || Math.max(0, Number(a.elapsed_time) || 0);
  if (seconds < MIN_SECONDS) return null;
  const type = typeForSport(a.sport_type);
  return {
    docId: docIdFor(a.id),
    extId: String(a.id),
    date,
    type,
    minutes: Math.min(1440, Math.round(seconds / 60)),
    effort: importEffort(a, type, maxHr),
    title: (typeof a.name === 'string' ? a.name : '').trim().slice(0, 80),
    source: 'strava',
    stats: statsFor(a),
  };
}

/**
 * Which activities to add: on a day that can still be edited, long enough, and
 * never imported before. "Seen" remembers imports, so a workout the player
 * deleted is not added back.
 */
export function pickImports(
  activities: StravaActivity[],
  seen: readonly string[],
  editable: readonly string[],
  maxHr: number = DEFAULT_MAX_HR,
): ImportedWorkout[] {
  const seenSet = new Set(seen);
  const days = new Set(editable);
  const out: ImportedWorkout[] = [];
  for (const a of activities) {
    const w = toWorkout(a, maxHr);
    if (!w || seenSet.has(w.extId) || !days.has(w.date)) continue;
    seenSet.add(w.extId);
    out.push(w);
  }
  return out;
}

/** Keep the most recent ids only, so the list never grows without limit. */
export const SEEN_LIMIT = 200;
export function mergeSeen(seen: readonly string[], added: readonly string[]): string[] {
  const all = [...seen.filter((s) => !added.includes(s)), ...added];
  return all.slice(Math.max(0, all.length - SEEN_LIMIT));
}

/** Unix seconds to ask Strava for: a day before the earliest editable date, to cover time zones. */
export function fetchAfter(editable: readonly string[]): number {
  const first = [...editable].sort()[0];
  return Math.floor(Date.parse(`${first}T00:00:00Z`) / 1000) - 36 * 3600;
}

/** Refresh the access token if it expires within 5 minutes. */
export function needsRefresh(expiresAt: number, nowMs: number): boolean {
  return !expiresAt || expiresAt * 1000 - nowMs < 5 * 60 * 1000;
}

/** Highest max heart rate across activities (used as the reference when the player hasn't set one). */
export function highestHr(activities: readonly Pick<StravaActivity, 'max_heartrate'>[], before = 0): number {
  let hi = before;
  for (const a of activities) {
    const v = Number(a.max_heartrate);
    if (Number.isFinite(v) && v > hi && v <= 230) hi = v;
  }
  return Math.round(hi);
}
