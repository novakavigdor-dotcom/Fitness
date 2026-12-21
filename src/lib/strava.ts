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
  source: 'strava';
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

export function activityDate(a: Pick<StravaActivity, 'start_date_local'>): string | null {
  const d = typeof a.start_date_local === 'string' ? a.start_date_local.slice(0, 10) : '';
  return /^\d{4}-\d{2}-\d{2}$/.test(d) ? d : null;
}

export function docIdFor(activityId: number | string): string {
  return `strava_${activityId}`;
}

export function toWorkout(a: StravaActivity): ImportedWorkout | null {
  const date = activityDate(a);
  if (!date || !Number.isSafeInteger(a.id) || a.id <= 0) return null;
  const seconds = Math.max(0, Number(a.moving_time) || 0) || Math.max(0, Number(a.elapsed_time) || 0);
  if (seconds < MIN_SECONDS) return null;
  return {
    docId: docIdFor(a.id),
    extId: String(a.id),
    date,
    type: typeForSport(a.sport_type),
    minutes: Math.min(1440, Math.round(seconds / 60)),
    effort: effortFromExertion(a.perceived_exertion),
    title: (typeof a.name === 'string' ? a.name : '').trim().slice(0, 80),
    source: 'strava',
  };
}

/**
 * Which activities to add: on a day that can still be edited, long enough, and
 * never imported before. "Seen" remembers imports, so a workout the player
 * deleted is not added back.
 */
export function pickImports(activities: StravaActivity[], seen: readonly string[], editable: readonly string[]): ImportedWorkout[] {
  const seenSet = new Set(seen);
  const days = new Set(editable);
  const out: ImportedWorkout[] = [];
  for (const a of activities) {
    const w = toWorkout(a);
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
