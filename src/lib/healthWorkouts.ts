/**
 * Fitbit / Pixel Watch workouts (from Google's Health API) -> Locked In workouts.
 * Pure, so it's easy to test. Scored exactly like Strava imports: same types,
 * same 5-minute floor, effort from heart rate.
 */
import type { WorkoutType } from '../scoring/scoring';
import { DEFAULT_MAX_HR, effortFromHeartRate, type ImportedWorkout, type WorkoutStats } from './strava';

/** What the Netlify function sends back for each workout. Never any GPS. */
export interface HealthExercise {
  id: string;
  name: string;
  /** Google's exerciseType, e.g. RUNNING, STRENGTH_TRAINING. */
  type: string;
  seconds: number;
  distanceKm?: number;
  avgHr?: number;
  calories?: number;
  elevM?: number;
  avgKmh?: number;
}

const STRENGTH = new Set([
  'STRENGTH_TRAINING',
  'WEIGHTLIFTING',
  'WEIGHTS',
  'FREE_WEIGHTS',
  'WEIGHT_MACHINES',
  'FUNCTIONAL_STRENGTH_TRAINING',
  'POWERLIFTING',
  'OLYMPIC_WEIGHTLIFTING',
  'CROSSFIT',
  'HIIT',
  'TABATA_WORKOUT',
  'CIRCUIT_TRAINING',
  'BODY_WEIGHT',
  'CALISTHENICS',
  'CORE_TRAINING',
  'ISOMETRIC_TRAINING',
  'PLYOMETRICS',
  'RESISTANCE_BANDS',
  'SANDBAG_TRAINING',
  'TRX',
  'BOOTCAMP',
  'F45_TRAINING',
  'PILATES',
  'MAT_PILATES',
  'PILATES_REFORMER',
  'CLUB_PILATES',
  'BARRE_CLASS',
  'BARRE3',
  'PURE_BARRE',
  'SOLIDCORE',
  'WORKOUT',
]);

const STRETCH = new Set(['STRETCHING', 'MOBILITY_TRAINING', 'FOAM_ROLLING', 'TAI_CHI', 'SOMATIC_MOVEMENT']);

const WALK = new Set([
  'WALKING',
  'DOG_WALKING',
  'POWER_WALKING',
  'NORDIC_WALKING',
  'TREADMILL_WALK',
  'INCLINE_WALK',
  'STROLLER_WALK',
  'WALK_WITH_WEIGHTS',
]);

/** Logged activities that aren't training. They never score. */
const SKIP = new Set([
  'EXERCISE_TYPE_UNSPECIFIED',
  'MEDITATE',
  'PRANAYAMA',
  'DRIVING',
  'TRAIN_TRAVEL',
  'MOTORCYCLE',
  'ATV_RIDING',
  'SNOWMOBILING',
  'RACE_CAR_DRIVING',
  'GO_KARTING',
  'ELECTRIC_SCOOTER',
  'ELECTRIC_BIKE',
  'JET_SKIING',
  'COOKING',
  'CLEANING',
  'LAUNDRY',
  'GROCERY_SHOPPING',
  'HOUSEHOLD_CHORES',
  'HOME_IMPROVEMENT',
  'CARPENTRY',
  'PAINTING',
  'SHOWERING',
  'CHILDCARE',
  'BABY_CARRYING',
  'ESPORTS',
  'MUSICAL_PERFORMANCE',
  'FISHING',
  'HUNTING',
  'BILLIARDS',
  'DARTS',
  'PHYSICAL_THERAPY',
]);

export function typeForExercise(t: string): WorkoutType | null {
  if (SKIP.has(t)) return null;
  if (t === 'SAUNA' || t === 'STEAM_ROOM') return 'sauna';
  if (t === 'COLD_PLUNGE') return 'cold';
  if (STRENGTH.has(t)) return 'strength';
  if (t.startsWith('YOGA') || t === 'COREPOWER_YOGA' || STRETCH.has(t)) return 'stretch';
  if (WALK.has(t)) return 'walk';
  return 'cardio';
}

const MIN_SECONDS = 5 * 60;

/** "STRENGTH_TRAINING" -> "Strength training", used when the watch gives no name. */
export function prettyType(t: string): string {
  const s = t.toLowerCase().replace(/_/g, ' ');
  return s.charAt(0).toUpperCase() + s.slice(1);
}

const num = (v: unknown, max: number, digits = 0): number | undefined => {
  const n = Number(v);
  if (v === undefined || v === null || !Number.isFinite(n) || n <= 0 || n > max) return undefined;
  const f = 10 ** digits;
  return Math.round(n * f) / f;
};

export function healthDocId(id: string): string {
  return `fitbit_${id}`;
}

export function toHealthWorkout(e: HealthExercise, date: string, maxHr: number = DEFAULT_MAX_HR): ImportedWorkout | null {
  if (!e || typeof e.id !== 'string' || !/^[A-Za-z0-9_-]{1,24}$/.test(e.id)) return null;
  const type = typeForExercise(String(e.type ?? ''));
  const secs = Number(e.seconds);
  if (!type || !Number.isFinite(secs) || secs < MIN_SECONDS) return null;
  const stats: WorkoutStats = {
    sport: String(e.type).slice(0, 40),
    distanceKm: num(e.distanceKm, 2000, 2),
    elevM: num(e.elevM, 20000),
    avgKmh: num(e.avgKmh, 300, 1),
    avgHr: num(e.avgHr, 250),
    calories: num(e.calories, 20000),
  };
  for (const k of Object.keys(stats) as (keyof WorkoutStats)[]) if (stats[k] === undefined) delete stats[k];
  const name = (typeof e.name === 'string' ? e.name : '').trim();
  return {
    docId: healthDocId(e.id),
    extId: e.id,
    date,
    type,
    minutes: Math.min(1440, Math.round(secs / 60)),
    effort: effortFromHeartRate(stats.avgHr, maxHr, type) ?? 'medium',
    title: (name || prettyType(String(e.type))).slice(0, 80),
    source: 'fitbit',
    stats,
  };
}

/** New workouts to add: on a day that can still be edited, and never imported before (so deleted ones stay deleted). */
export function pickHealthImports(
  days: readonly { date: string; exercises: readonly HealthExercise[] }[],
  seen: readonly string[],
  editable: readonly string[],
  maxHr: number = DEFAULT_MAX_HR,
): ImportedWorkout[] {
  const seenSet = new Set(seen);
  const ok = new Set(editable);
  const out: ImportedWorkout[] = [];
  for (const d of days) {
    if (!ok.has(d.date)) continue;
    for (const e of d.exercises ?? []) {
      const w = toHealthWorkout(e, d.date, maxHr);
      if (!w || seenSet.has(w.extId)) continue;
      seenSet.add(w.extId);
      out.push(w);
    }
  }
  return out;
}

/** Highest average heart rate seen, to estimate max when the player hasn't set one. */
export function highestAvgHr(days: readonly { exercises: readonly HealthExercise[] }[], before = 0): number {
  let hi = before;
  for (const d of days) for (const e of d.exercises ?? []) if (e.avgHr && e.avgHr > hi && e.avgHr <= 230) hi = e.avgHr;
  return Math.round(hi);
}
