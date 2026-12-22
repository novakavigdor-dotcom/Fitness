/**
 * LOCKED IN — ALL SCORING LIVES HERE.
 *
 * Pure functions only: no Firebase, no React, no clocks. Every number is kept
 * unrounded; round only when showing it on screen (see fmtPts / fmtAvg).
 *
 * A day is worth at most 200: strength 32 + cardio 34 + calories 37 +
 * protein 20 + bonus 11 (= 134), plus 66 from watch stats. The 66 only counts
 * in a matchup where both players wear a watch; otherwise it's out of 134.
 * Strength, cardio and (for Gain weight) calories use
 * stacking levels: every level you reach adds its points on top.
 */

export type Goal = 'build' | 'lose' | 'balanced';
export type Effort = 'easy' | 'medium' | 'hard';
export type Category = 'cal' | 'pro' | 'str' | 'car';
export type BonusType = 'walk' | 'stretch' | 'sauna' | 'cold';
export type WorkoutType = 'strength' | 'cardio' | BonusType;

export interface Targets {
  /** Daily calorie goal: calMin and calMax hold the same number. Older plans have a range; see calorieGoal(). */
  calMin: number;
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
  /** Watch points: sleep + steps + calories burned, combined so sleep itself stays private. */
  wat?: number;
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
const MAXES: Record<Category, number> = { cal: 37, pro: 20, str: 32, car: 34 };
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

/** Strength minutes (points at Hard effort). 60 min = 6 + 11 + 15 = 32. */
export const STRENGTH_LEVELS: Level[] = [
  { at: 30, pts: 6 },
  { at: 45, pts: 11 },
  { at: 60, pts: 15 },
];

/** Cardio minutes (points at Hard effort). 60 min = 6 + 12 + 16 = 34. */
export const CARDIO_LEVELS: Level[] = [
  { at: 15, pts: 6 },
  { at: 30, pts: 12 },
  { at: 60, pts: 16 },
];

/** Old Gain weight calorie levels, used only for weeks before CALORIE_GOAL_FROM. */
export const GAIN_CALORIE_LEVELS: Level[] = [
  { at: 1000, pts: 3 },
  { at: 1500, pts: 4 },
  { at: 2000, pts: 5 },
  { at: 2500, pts: 6 },
  { at: 2800, pts: 8 },
  { at: 3000, pts: 11 },
];

export type WatchPart = 'sleep' | 'deep' | 'rem' | 'steps' | 'burn';

/** Watch stats, 66 points in all. Sleep is in hours; burn is total calories burned. */
export const WATCH_LEVELS: Record<WatchPart, { label: string; unit: string; levels: Level[] }> = {
  sleep: { label: 'Sleep', unit: 'h', levels: [{ at: 6, pts: 3 }, { at: 7, pts: 4 }, { at: 8, pts: 5 }] },
  deep: { label: 'Deep sleep', unit: 'h', levels: [{ at: 1, pts: 3 }] },
  rem: { label: 'REM sleep', unit: 'h', levels: [{ at: 1, pts: 2 }] },
  steps: { label: 'Steps', unit: 'steps', levels: [{ at: 5000, pts: 3 }, { at: 10000, pts: 4 }, { at: 15000, pts: 8 }] },
  burn: { label: 'Calories burned', unit: 'cal', levels: [{ at: 1000, pts: 6 }, { at: 2000, pts: 12 }, { at: 3500, pts: 16 }] },
};
export const WATCH_MAX = 66;

export interface WatchLike {
  sleepMin?: number;
  deepMin?: number;
  remMin?: number;
  steps?: number;
  activeCal?: number;
  restingCal?: number;
  totalCal?: number;
}

/** Points per watch stat for one day. Missing stats are worth 0. */
export function watchParts(d: WatchLike | undefined): Record<WatchPart, number> {
  const burned = clean(d?.totalCal) || clean(d?.activeCal) + clean(d?.restingCal);
  return {
    sleep: levelPoints(clean(d?.sleepMin) / 60, WATCH_LEVELS.sleep.levels),
    deep: levelPoints(clean(d?.deepMin) / 60, WATCH_LEVELS.deep.levels),
    rem: levelPoints(clean(d?.remMin) / 60, WATCH_LEVELS.rem.levels),
    steps: levelPoints(clean(d?.steps), WATCH_LEVELS.steps.levels),
    burn: levelPoints(burned, WATCH_LEVELS.burn.levels),
  };
}

export function watchPoints(d: WatchLike | undefined): number {
  const p = watchParts(d);
  return Math.min(WATCH_MAX, p.sleep + p.deep + p.rem + p.steps + p.burn);
}

/**
 * Watch points count only in a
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
  walk: 4,
  stretch: 3,
  sauna: 2,
  cold: 2,
};

export const BONUS_MAX = 11;
export const BASE_MAX = MAXES.cal + MAXES.pro + MAXES.str + MAXES.car; // 123
/** Without watch points (also what standings use). */
export const DAY_MAX = BASE_MAX + BONUS_MAX; // 134
/** With watch points. */
export const FULL_DAY_MAX = DAY_MAX + WATCH_MAX; // 200

export function dayMax(watch: boolean): number {
  return watch ? FULL_DAY_MAX : DAY_MAX;
}

export const EFFORT_MULTIPLIER: Record<Effort, number> = {
  easy: 0.6,
  medium: 0.8,
  hard: 1.0,
};

/** How far over the top of the calorie range points reach zero (30%). */
export const CALORIE_OVER_LIMIT = 0.3;

export const ZERO_DAY: DayPoints = { cal: 0, pro: 0, str: 0, car: 0, bon: 0, wat: 0 };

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

/** Old Gain weight rule (weeks before CALORIE_GOAL_FROM): stacking levels up to 3,000 cal. */
export function gainCaloriePoints(calories: number): number {
  return levelPoints(calories, GAIN_CALORIE_LEVELS);
}

/** The Monday everyone's calorie points moved from ranges and levels to one personal goal. */
export const CALORIE_GOAL_FROM = '2026-12-28';

/** Lose and Maintain keep full points up to 5% over their goal. */
export const CALORIE_GOAL_SLACK = 0.05;

/** The one daily calorie goal. A range from an older plan counts as its middle. */
export function calorieGoal(t: Targets): number {
  const lo = clean(t.calMin);
  const hi = clean(t.calMax);
  return Math.round(lo && hi ? (lo + hi) / 2 : lo || hi);
}

/** Does this week score calories by the personal goal? Plans saved as one number always do. */
export function usesCalorieGoal(week: string, t: Targets): boolean {
  return week >= CALORIE_GOAL_FROM || (clean(t.calMin) > 0 && t.calMin === t.calMax);
}

/**
 * Calories against the player's own goal: in proportion up to it, full points at it.
 * Gain weight stays full above it. Lose and Maintain stay full up to 5% over,
 * then drop evenly to 0 at 30% over.
 */
export function goalCaloriePoints(calories: number, target: number, goal: Goal, max: number): number {
  const c = clean(calories);
  const t = clean(target);
  const m = clean(max);
  if (!t || !c || !m) return 0;
  if (c <= t) return (m * c) / t;
  const full = t * (1 + CALORIE_GOAL_SLACK);
  const zero = t * (1 + CALORIE_OVER_LIMIT);
  if (goal === 'build' || c <= full) return m;
  return c >= zero ? 0 : (m * (zero - c)) / (zero - full);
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
  /** False only for weeks scored under the old range and level rules. */
  byGoal = true,
): DayPoints {
  const maxes = CATEGORY_MAXES[goal];
  const calories = foods.reduce((s, f) => s + clean(f.cal), 0);
  const protein = foods.reduce((s, f) => s + clean(f.protein), 0);
  return {
    cal: byGoal ? goalCaloriePoints(calories, calorieGoal(targets), goal, maxes.cal) : goal === 'build' ? gainCaloriePoints(calories) : caloriePoints(calories, targets.calMin, targets.calMax, maxes.cal),
    pro: proteinPoints(protein, targets.protein, maxes.pro),
    str: trainingPoints(workouts.filter((w) => w.type === 'strength'), STRENGTH_LEVELS),
    car: trainingPoints(workouts.filter((w) => w.type === 'cardio'), CARDIO_LEVELS),
    bon: bonusPoints(workouts.map((w) => w.type)),
  };
}

/** A day's total. Watch points are only added when they count. */
export function dayTotal(p: DayPoints, watch = false): number {
  return p.cal + p.pro + p.str + p.car + p.bon + (watch ? clean(p.wat) : 0);
}

export function isPerfectDay(total: number, watch = false): boolean {
  return total >= dayMax(watch) - 1e-6;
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
    ...(p.wat === undefined ? {} : { wat: clamp(clean(p.wat), 0, WATCH_MAX) }),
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
  /** Rest days as weekday indexes, 0 = Monday. At most MAX_REST_DAYS can be picked (3 in older weeks). */
  restDays: number[];
  /** Today's date. Days after today have not happened yet. */
  today: string;
  /** Count watch points. Off unless both players in the matchup wear a watch. */
  watch?: boolean;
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

/** Most rest days a player can pick per week. */
export const MAX_REST_DAYS = 2;

/** Reads saved rest days. Allows 3 because weeks planned before the limit became 2 keep theirs. */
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
  const watch = input.watch === true;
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
    const p: DayPoints = { ...r, ...(isRest ? { str: avgStr, car: avgCar } : {}), wat: watch ? clean(r.wat) : 0 };
    effective[d] = p;
    const t = dayTotal(p, watch);
    totals[d] = t;
    (Object.keys(category) as (keyof DayPoints)[]).forEach((k) => (category[k] = (category[k] ?? 0) + (p[k] ?? 0)));
    if (isRest || dayTotal(r) > 0) loggedDays++;
    if (d === input.today) todayTotal = t;
    else {
      sumBeforeToday += t;
      daysBeforeToday++;
    }
  });

  const count = elapsed.length;
  if (count) (Object.keys(category) as (keyof DayPoints)[]).forEach((k) => (category[k] = (category[k] ?? 0) / count));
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
