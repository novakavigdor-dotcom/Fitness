/**
 * LOCKED IN — ALL SCORING LIVES HERE.
 *
 * Pure functions only: no Firebase, no React, no clocks. Every number is kept
 * unrounded; round only when showing it on screen (see fmtPts / fmtAvg).
 *
 * A day is worth at most 175: strength 42 + cardio 44 + calories 48 +
 * protein 26 + bonus 15. Strength, cardio and (for Gain weight) calories use
 * stacking levels: every level you reach adds its points on top.
 * Sleep, steps and calories burned are planned (COMING_SOON) and score 0.
 */

export type Goal = 'build' | 'lose' | 'balanced';
export type Effort = 'easy' | 'medium' | 'hard';
export type Category = 'cal' | 'pro' | 'str' | 'car';
export type BonusType = 'walk' | 'stretch' | 'sauna' | 'cold';
export type WorkoutType = 'strength' | 'cardio' | BonusType;

export interface Targets {
  /** Bottom of the calorie range. */
  calMin: number;
  /** Top of the calorie range. */
  calMax: number;
  /** Protein target in grams. */
  protein: number;
  /** No longer used for points (strength and cardio use fixed levels). Kept for old profiles. */
  strengthMin: number;
  /** No longer used for points. Kept for old profiles. */
  cardioMin: number;
}

/** Points earned in one day, per category. */
export interface DayPoints {
  cal: number;
  pro: number;
  str: number;
  car: number;
  bon: number;
}

export interface FoodLike {
  cal: number;
  protein: number;
}

export interface WorkoutLike {
  type: WorkoutType;
  minutes: number;
  effort: Effort;
}

export const GOAL_LABEL: Record<Goal, string> = {
  build: 'Gain weight',
  lose: 'Lose weight',
  balanced: 'Maintain',
};

/** The same for every goal; goals only change how calories eaten score. */
const MAXES: Record<Category, number> = { cal: 48, pro: 26, str: 42, car: 44 };
export const CATEGORY_MAXES: Record<Goal, Record<Category, number>> = {
  build: MAXES,
  lose: MAXES,
  balanced: MAXES,
};

/** A level: reach `at` and earn `pts` more, on top of every level below it. */
export interface Level {
  at: number;
  pts: number;
}

/** Strength minutes (points at Hard effort). 60 min = 8 + 14 + 20 = 42. */
export const STRENGTH_LEVELS: Level[] = [
  { at: 30, pts: 8 },
  { at: 45, pts: 14 },
  { at: 60, pts: 20 },
];

/** Cardio minutes (points at Hard effort). 60 min = 8 + 16 + 20 = 44. */
export const CARDIO_LEVELS: Level[] = [
  { at: 15, pts: 8 },
  { at: 30, pts: 16 },
  { at: 60, pts: 20 },
];

/** Calories eaten, Gain weight only. 3,000 cal = 48. */
export const GAIN_CALORIE_LEVELS: Level[] = [
  { at: 1000, pts: 4 },
  { at: 1500, pts: 5 },
  { at: 2000, pts: 6 },
  { at: 2500, pts: 8 },
  { at: 2800, pts: 10 },
  { at: 3000, pts: 15 },
];

/** Planned categories that need watch data. Shown as "coming soon", worth 0 for now. */
export const COMING_SOON: { key: string; label: string; max: number; levels: string[] }[] = [
  { key: 'sleep', label: 'Sleep', max: 17, levels: ['6 h: 3', '7 h: 4', '8 h+: 5', 'Deep sleep 1 h: 3', 'REM 1 h: 2'] },
  { key: 'steps', label: 'Steps', max: 15, levels: ['5,000: 3', '10,000: 4', '15,000: 8'] },
  { key: 'burn', label: 'Calories burned', max: 34, levels: ['1,000: 6', '2,000: 12', '3,500+: 16'] },
];

/**
 * Watch points (the COMING_SOON categories, once turned on) count only in a
 * matchup where BOTH players wear a watch. Standings always use the no-watch
 * points, so everyone in the league is compared on the same things.
 */
export function watchPointsCount(a: boolean | undefined, b: boolean | undefined): boolean {
  return a === true && b === true;
}

/**
 * Stacking levels, smoothed: points rise evenly between levels, so 40 min
 * of strength is worth more than 30 and less than 45. Capped at the top level.
 */
export function levelPoints(value: number, levels: Level[]): number {
  const v = clean(value);
  let prevAt = 0;
  let sum = 0;
  for (const l of levels) {
    if (v >= l.at) {
      sum += l.pts;
      prevAt = l.at;
      continue;
    }
    return sum + (l.pts * (v - prevAt)) / (l.at - prevAt);
  }
  return sum;
}

export function levelsMax(levels: Level[]): number {
  return levels.reduce((s, l) => s + l.pts, 0);
}

export const BONUS_POINTS: Record<BonusType, number> = {
  walk: 5,
  stretch: 4,
  sauna: 3,
  cold: 3,
};

export const BONUS_MAX = 15;
export const BASE_MAX = MAXES.cal + MAXES.pro + MAXES.str + MAXES.car; // 160
export const DAY_MAX = BASE_MAX + BONUS_MAX; // 175

export const EFFORT_MULTIPLIER: Record<Effort, number> = {
  easy: 0.6,
  medium: 0.8,
  hard: 1.0,
};

/** How far over the top of the calorie range points reach zero (30%). */
export const CALORIE_OVER_LIMIT = 0.3;

export const ZERO_DAY: DayPoints = { cal: 0, pro: 0, str: 0, car: 0, bon: 0 };

/** Treats NaN, Infinity, negatives and non-numbers as 0. */
function clean(n: unknown): number {
  return typeof n === 'number' && Number.isFinite(n) && n > 0 ? n : 0;
}

function clamp(n: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, n));
}

/**
 * Calories:
 *  - below the range: points rise in proportion (half of the bottom = half the points)
 *  - inside the range: full points
 *  - above the range: points drop evenly to 0 at 30% over the top
 * So eating under the range can never beat hitting it.
 */
export function caloriePoints(calories: number, calMin: number, calMax: number, max: number): number {
  const cal = clean(calories);
  let lo = clean(calMin);
  let hi = clean(calMax);
  const m = clean(max);
  if (m === 0 || cal === 0) return 0;
  if (lo > hi) [lo, hi] = [hi, lo];
  if (hi === 0) return 0; // no target set
  if (lo === 0) lo = hi; // only a top given: treat it as a single number
  if (cal < lo) return (m * cal) / lo;
  if (cal <= hi) return m;
  const limit = hi * (1 + CALORIE_OVER_LIMIT);
  if (cal >= limit) return 0;
  return m * (1 - (cal - hi) / (limit - hi));
}

/** Gain weight: the more you eat, the more you earn, by stacking levels up to 3,000 cal. */
export function gainCaloriePoints(calories: number): number {
  return levelPoints(calories, GAIN_CALORIE_LEVELS);
}

/** Protein: in proportion up to the target, then capped. */
export function proteinPoints(grams: number, target: number, max: number): number {
  const g = clean(grams);
  const t = clean(target);
  const m = clean(max);
  if (t === 0 || m === 0) return 0;
  return m * Math.min(1, g / t);
}

/**
 * Strength or cardio for the day: the day's minutes add up and go through the
 * levels, then × effort (easy 0.6, medium 0.8, hard 1.0). With sessions of
 * different effort, the effort is averaged by minutes.
 */
export function trainingPoints(sessions: { minutes: number; effort: Effort }[], levels: Level[]): number {
  let minutes = 0;
  let weighted = 0;
  for (const s of sessions) {
    const m = clean(s.minutes);
    minutes += m;
    weighted += m * (EFFORT_MULTIPLIER[s.effort] ?? 0);
  }
  if (minutes === 0) return 0;
  return Math.min(levelsMax(levels), levelPoints(minutes, levels) * (weighted / minutes));
}

/** Each bonus counts once a day. */
export function bonusPoints(types: WorkoutType[]): number {
  const seen = new Set<BonusType>();
  for (const t of types) if (t in BONUS_POINTS) seen.add(t as BonusType);
  let sum = 0;
  for (const t of seen) sum += BONUS_POINTS[t];
  return Math.min(BONUS_MAX, sum);
}

/** All points for one day from that day's food and workouts. */
export function dayPoints(
  foods: FoodLike[],
  workouts: WorkoutLike[],
  goal: Goal,
  targets: Targets,
): DayPoints {
  const maxes = CATEGORY_MAXES[goal];
  const calories = foods.reduce((s, f) => s + clean(f.cal), 0);
  const protein = foods.reduce((s, f) => s + clean(f.protein), 0);
  return {
    cal: goal === 'build' ? gainCaloriePoints(calories) : caloriePoints(calories, targets.calMin, targets.calMax, maxes.cal),
    pro: proteinPoints(protein, targets.protein, maxes.pro),
    str: trainingPoints(workouts.filter((w) => w.type === 'strength'), STRENGTH_LEVELS),
    car: trainingPoints(workouts.filter((w) => w.type === 'cardio'), CARDIO_LEVELS),
    bon: bonusPoints(workouts.map((w) => w.type)),
  };
}

export function dayTotal(p: DayPoints): number {
  return p.cal + p.pro + p.str + p.car + p.bon;
}

export function isPerfectDay(total: number): boolean {
  return total >= DAY_MAX - 1e-6;
}

/** Makes sure stored points can never go over a category max (used before saving). */
export function clampDay(p: DayPoints, goal: Goal): DayPoints {
  const m = CATEGORY_MAXES[goal];
  return {
    cal: clamp(clean(p.cal), 0, m.cal),
    pro: clamp(clean(p.pro), 0, m.pro),
    str: clamp(clean(p.str), 0, m.str),
    car: clamp(clean(p.car), 0, m.car),
    bon: clamp(clean(p.bon), 0, BONUS_MAX),
  };
}

// ---------------------------------------------------------------------------
// Weeks, rest days and matchups
// ---------------------------------------------------------------------------

/** One player's week as stored in the league: raw points per date and rest days. */
export interface WeekInput {
  /** The 7 dates of the week, Monday first. */
  dates: string[];
  /** Raw points per date. Missing dates count as 0. */
  days: Record<string, DayPoints | undefined>;
  /** Rest days as weekday indexes, 0 = Monday. At most 3 are used. */
  restDays: number[];
  /** Today's date. Days after today have not happened yet. */
  today: string;
}

export interface WeekResult {
  /** Points per elapsed date after rest days are filled in. */
  effective: Record<string, DayPoints>;
  /** Total per elapsed date. */
  totals: Record<string, number>;
  /** Dates that have happened (Monday .. min(today, Sunday)). */
  elapsed: string[];
  /** Average of all elapsed days. Equals the final score once the week is over. */
  score: number;
  /** True once all 7 days have passed or are today. */
  complete: boolean;
  /** Category averages over elapsed days (what the matchup rows show). */
  category: DayPoints;
  /** Days with something logged (or a planned rest day). */
  loggedDays: number;
  /** Sum of totals for elapsed days before today. */
  sumBeforeToday: number;
  daysBeforeToday: number;
  /** Today's total if today is in this week, otherwise null. */
  todayTotal: number | null;
}

export function validRestDays(rest: number[]): number[] {
  const out: number[] = [];
  for (const r of rest) {
    if (Number.isInteger(r) && r >= 0 && r <= 6 && !out.includes(r)) out.push(r);
    if (out.length === 3) break;
  }
  return out;
}

/**
 * Rest days: on a planned rest day, strength and cardio points equal the
 * player's average strength and cardio from their training days that week
 * (so far). Unlogged training days count as 0. If no training day has
 * happened yet, the rest day shows 0 until one has.
 * Food and bonus points on a rest day are earned normally.
 */
export function scoreWeek(input: WeekInput): WeekResult {
  const rest = validRestDays(input.restDays);
  const elapsed = input.dates.filter((d) => d <= input.today);
  const raw = (d: string): DayPoints => input.days[d] ?? ZERO_DAY;

  const trainingDates = elapsed.filter((_, i) => !rest.includes(i));
  const n = trainingDates.length;
  const avgStr = n ? trainingDates.reduce((s, d) => s + clean(raw(d).str), 0) / n : 0;
  const avgCar = n ? trainingDates.reduce((s, d) => s + clean(raw(d).car), 0) / n : 0;

  const effective: Record<string, DayPoints> = {};
  const totals: Record<string, number> = {};
  const category: DayPoints = { ...ZERO_DAY };
  let loggedDays = 0;
  let sumBeforeToday = 0;
  let daysBeforeToday = 0;
  let todayTotal: number | null = null;

  elapsed.forEach((d, i) => {
    const r = raw(d);
    const isRest = rest.includes(i);
    const p: DayPoints = isRest ? { ...r, str: avgStr, car: avgCar } : { ...r };
    effective[d] = p;
    const t = dayTotal(p);
    totals[d] = t;
    (Object.keys(category) as (keyof DayPoints)[]).forEach((k) => (category[k] += p[k]));
    if (isRest || dayTotal(r) > 0) loggedDays++;
    if (d === input.today) todayTotal = t;
    else {
      sumBeforeToday += t;
      daysBeforeToday++;
    }
  });

  const count = elapsed.length;
  if (count) (Object.keys(category) as (keyof DayPoints)[]).forEach((k) => (category[k] /= count));
  const sum = Object.values(totals).reduce((a, b) => a + b, 0);

  return {
    effective,
    totals,
    elapsed,
    score: count ? sum / count : 0,
    complete: count === 7,
    category,
    loggedDays,
    sumBeforeToday,
    daysBeforeToday,
    todayTotal,
  };
}

export type Outcome = 'W' | 'L' | 'T';

/** Results are decided on the final (7-day) score. Equal scores are a tie. */
export function outcome(mine: number, theirs: number): Outcome {
  const a = Math.round(mine * 1e6);
  const b = Math.round(theirs * 1e6);
  return a > b ? 'W' : a < b ? 'L' : 'T';
}

// ---------------------------------------------------------------------------
// Win probability
// ---------------------------------------------------------------------------

export interface WinInput {
  /** This week so far. */
  week: WeekResult;
  /** Expected daily score (season average, or this week's if no history). */
  expected: number;
  /** Logged days across the season (shown only once both have 3). */
  seasonLoggedDays: number;
}

/** Typical day-to-day spread of a daily score, in points. */
export const DAILY_SPREAD = 38;
/** How unsure we are that a player's season average is their true level, in points. */
export const AVERAGE_SPREAD = 15;
export const MIN_LOGGED_DAYS_FOR_ODDS = 3;

function normalCdf(z: number): number {
  // Abramowitz-Stegun approximation of the standard normal CDF.
  const t = 1 / (1 + 0.2316419 * Math.abs(z));
  const d = 0.3989423 * Math.exp((-z * z) / 2);
  const p = d * t * (0.3193815 + t * (-0.3565638 + t * (1.781478 + t * (-1.821256 + t * 1.330274))));
  return z > 0 ? 1 - p : p;
}

function project(w: WinInput): { mean: number; remaining: number } {
  // Today is still being played, so count it as at least the expected score.
  const today = w.week.todayTotal === null ? 0 : Math.max(w.week.todayTotal, w.expected);
  const todayCount = w.week.todayTotal === null ? 0 : 1;
  const done = w.week.daysBeforeToday;
  const after = 7 - done - todayCount;
  const mean = (w.week.sumBeforeToday + today + after * clean(w.expected)) / 7;
  // Uncertainty comes from days not yet finished (today counts as half).
  return { mean, remaining: after + todayCount * 0.5 };
}

/**
 * Chance that player A beats player B, 0..1, or null when it should be hidden
 * (either player has fewer than 3 logged days in the season).
 */
export function winProbability(a: WinInput, b: WinInput): number | null {
  if (a.seasonLoggedDays < MIN_LOGGED_DAYS_FOR_ODDS || b.seasonLoggedDays < MIN_LOGGED_DAYS_FOR_ODDS) return null;
  const pa = project(a);
  const pb = project(b);
  const diff = pa.mean - pb.mean;
  // Each unfinished day adds day-to-day noise; the expected level itself is
  // also uncertain, which matters more the more of the week is left.
  const v = (r: number) => (r * DAILY_SPREAD ** 2) / 49 + (r / 7) ** 2 * AVERAGE_SPREAD ** 2;
  const variance = v(pa.remaining) + v(pb.remaining);
  if (variance <= 0) return outcome(pa.mean, pb.mean) === 'W' ? 1 : outcome(pa.mean, pb.mean) === 'L' ? 0 : 0.5;
  const p = normalCdf(diff / Math.sqrt(variance));
  return clamp(p, 0.01, 0.99);
}

// ---------------------------------------------------------------------------
// Display helpers (the only place numbers get rounded)
// ---------------------------------------------------------------------------

export function fmtPts(n: number): string {
  return String(Math.round(n));
}

export function fmtAvg(n: number): string {
  return (Math.round(n * 10) / 10).toFixed(1);
}
