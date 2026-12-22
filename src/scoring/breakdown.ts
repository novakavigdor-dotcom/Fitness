/**
 * "Where did my points come from, and how do I get more?" for one day.
 * Every number comes from the real scoring functions, so it always matches the score.
 */
import {
  BONUS_MAX,
  BONUS_POINTS,
  CARDIO_LEVELS,
  CATEGORY_MAXES,
  EFFORT_MULTIPLIER,
  GAIN_CALORIE_LEVELS,
  STRENGTH_LEVELS,
  WATCH_LEVELS,
  calorieGoal,
  caloriePoints,
  gainCaloriePoints,
  goalCaloriePoints,
  CALORIE_GOAL_SLACK,
  levelPoints,
  levelsMax,
  proteinPoints,
  trainingPoints,
  watchParts,
  type BonusType,
  type DayPoints,
  type FoodLike,
  type Goal,
  type Level,
  type Targets,
  type WatchLike,
  type WatchPart,
  type WorkoutLike,
} from './scoring';

export interface Step {
  /** What to do, e.g. "30 more min (hard)". */
  text: string;
  /** Points it adds on top of what's there now. */
  pts: number;
}

export type RowKey = 'cal' | 'pro' | 'str' | 'car' | 'bon' | WatchPart;

export interface Row {
  key: RowKey;
  label: string;
  /** What was logged, e.g. "30 min · Medium (80%)". */
  had: string;
  pts: number;
  max: number;
  /** Ways to add points. Bonus: each one adds up. Others: a next step, then the full one. */
  more: Step[];
  note?: string;
}

export interface BreakdownInput {
  foods: FoodLike[];
  workouts: WorkoutLike[];
  goal: Goal;
  targets: Targets;
  /** Calories scored by the personal goal (false: a week under the old rules). */
  byGoal: boolean;
  /** The day's final points, rest day average included. */
  effective: DayPoints;
  isRest: boolean;
  /** False for yesterday: you can still log what you forgot, but not walk more steps. */
  isToday: boolean;
  watchCounts: boolean;
  watchStats?: WatchLike;
}

const int = (x: number) => Math.round(x).toLocaleString('en-US');
const BONUS_LABEL: Record<BonusType, string> = { walk: 'Walk', stretch: 'Stretch', sauna: 'Sauna', cold: 'Cold plunge' };

function hm(min: number): string {
  const m = Math.round(min);
  return m < 60 ? `${m} min` : m % 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${m / 60} h`;
}

/** The next level worth aiming for (at least `minGap` away) and the top one. */
function goals(value: number, levels: Level[], minGap: number): number[] {
  const top = levels[levels.length - 1].at;
  if (value >= top) return [];
  const next = levels.find((l) => l.at - value >= minGap)?.at ?? top;
  return next === top ? [top] : [next, top];
}

const useful = (steps: Step[]) => steps.filter((s) => s.pts >= 0.05);

function trainingRow(key: 'str' | 'car', label: string, levels: Level[], i: BreakdownInput): Row {
  const type = key === 'str' ? 'strength' : 'cardio';
  const max = levelsMax(levels);
  if (i.isRest) return { key, label, had: 'Rest day', pts: i.effective[key], max, more: [], note: "Rest days get your average from this week's training days." };
  const done = i.workouts.filter((w) => w.type === type && w.minutes > 0);
  const minutes = done.reduce((s, w) => s + w.minutes, 0);
  const now = trainingPoints(done, levels);
  const share = minutes ? done.reduce((s, w) => s + w.minutes * EFFORT_MULTIPLIER[w.effort], 0) / minutes : 0;
  const efforts = new Set(done.map((w) => w.effort));
  const effort = efforts.size === 1 ? done[0].effort[0].toUpperCase() + done[0].effort.slice(1) : 'Mixed effort';
  const more = goals(minutes, levels, 10).map((at) => {
    const add = Math.ceil(at - minutes);
    return {
      text: `${add} ${minutes ? 'more ' : ''}min (hard)`,
      pts: trainingPoints([...done, { minutes: add, effort: 'hard' as const }], levels) - now,
    };
  });
  return {
    key,
    label,
    had: minutes ? `${int(minutes)} min · ${effort} (${Math.round(share * 100)}%)` : 'Nothing logged',
    pts: i.effective[key],
    max,
    more: useful(more),
    note: minutes && share < 0.995 ? 'Hard effort pays 100%, medium 80%, easy 60%.' : undefined,
  };
}

function calorieRow(i: BreakdownInput): Row {
  const max = CATEGORY_MAXES[i.goal].cal;
  const cal = i.foods.reduce((s, f) => s + f.cal, 0);
  const row = { key: 'cal' as const, label: 'Calories eaten', had: cal ? `${int(cal)} cal` : 'Nothing logged', pts: i.effective.cal, max };
  const add = (to: number, score: (c: number) => number): Step => ({ text: `${int(Math.ceil(to - cal))} ${cal ? 'more ' : ''}cal`, pts: score(to) - score(cal) });
  if (i.byGoal) {
    const g = calorieGoal(i.targets);
    if (!g) return { ...row, more: [], note: 'Set your calorie goal in Profile to earn these.' };
    row.had = `${int(cal)} of ${int(g)} cal`;
    const score = (c: number) => goalCaloriePoints(c, g, i.goal, max);
    if (cal < g) return { ...row, more: useful((g - cal > 700 ? [cal + 500, g] : [g]).map((to) => add(to, score))) };
    if (i.goal === 'build' || cal <= g * (1 + CALORIE_GOAL_SLACK)) return { ...row, more: [] };
    return { ...row, more: [], note: 'Over your goal. Points drop the further over you go.' };
  }
  if (i.goal === 'build') return { ...row, more: useful(goals(cal, GAIN_CALORIE_LEVELS, 100).map((at) => add(at, gainCaloriePoints))) };
  const lo = Math.min(i.targets.calMin, i.targets.calMax) || i.targets.calMax;
  const hi = Math.max(i.targets.calMin, i.targets.calMax);
  if (!hi) return { ...row, more: [], note: 'Set your calorie range in Profile to earn these.' };
  if (cal > hi) return { ...row, more: [], note: `Over your range (${int(lo)}–${int(hi)}). Points drop the further over you go.` };
  if (cal >= lo) return { ...row, more: [] };
  return { ...row, more: useful([add(lo, (c) => caloriePoints(c, i.targets.calMin, i.targets.calMax, max))]) };
}

function proteinRow(i: BreakdownInput): Row {
  const max = CATEGORY_MAXES[i.goal].pro;
  const g = i.foods.reduce((s, f) => s + f.protein, 0);
  const target = i.targets.protein;
  const row = { key: 'pro' as const, label: 'Protein', had: g ? `${int(g)} g` : 'Nothing logged', pts: i.effective.pro, max };
  if (!target) return { ...row, more: [], note: 'Set your protein target in Profile to earn these.' };
  const left = target - g;
  const adds = left <= 0 ? [] : left > 40 ? [25, left] : [left];
  const score = (x: number) => proteinPoints(x, target, max);
  return { ...row, more: useful(adds.map((a) => ({ text: `${int(Math.ceil(a))} g${g ? ' more' : ''}`, pts: score(g + a) - score(g) }))) };
}

function bonusRow(i: BreakdownInput): Row {
  const all = Object.keys(BONUS_POINTS) as BonusType[];
  const done = all.filter((b) => i.workouts.some((w) => w.type === b));
  return {
    key: 'bon',
    label: 'Bonus',
    had: done.length ? done.map((b) => `${BONUS_LABEL[b]} +${BONUS_POINTS[b]}`).join(' · ') : 'Nothing logged',
    pts: i.effective.bon,
    max: BONUS_MAX,
    more: all.filter((b) => !done.includes(b)).map((b) => ({ text: BONUS_LABEL[b], pts: BONUS_POINTS[b] })),
  };
}

function watchRows(i: BreakdownInput): Row[] {
  const s = i.watchStats ?? {};
  const pts = watchParts(i.watchStats);
  const burned = s.totalCal || (s.activeCal ?? 0) + (s.restingCal ?? 0);
  return (Object.keys(WATCH_LEVELS) as WatchPart[]).map((key) => {
    const { label, levels } = WATCH_LEVELS[key];
    const base = { key, label, pts: pts[key], max: levelsMax(levels) };
    if (key === 'steps' || key === 'burn') {
      const v = key === 'steps' ? s.steps ?? 0 : burned;
      const unit = key === 'steps' ? 'steps' : 'cal';
      const steps = goals(v, levels, key === 'steps' ? 500 : 100).map((at) => ({
        text: `${int(Math.ceil(at - v))} ${v ? 'more ' : ''}${unit}`,
        pts: levelPoints(at, levels) - pts[key],
      }));
      return { ...base, had: v ? `${int(v)} ${unit}` : 'No data yet', more: i.isToday ? useful(steps) : [] };
    }
    const min = (key === 'sleep' ? s.sleepMin : key === 'deep' ? s.deepMin : s.remMin) ?? 0;
    const top = levels[levels.length - 1].at;
    return {
      ...base,
      had: min ? hm(min) : 'No data yet',
      more: [],
      note: pts[key] < base.max - 0.05 ? `${top} h gets all ${base.max}. Tonight's sleep counts for tomorrow.` : undefined,
    };
  });
}

/** One row per way to score. Watch rows only when watch points count. */
export function breakdown(i: BreakdownInput): Row[] {
  return [
    calorieRow(i),
    proteinRow(i),
    trainingRow('str', 'Strength', STRENGTH_LEVELS, i),
    trainingRow('car', 'Cardio', CARDIO_LEVELS, i),
    bonusRow(i),
    ...(i.watchCounts ? watchRows(i) : []),
  ];
}

/** The biggest point gains still open, one per category. */
export function bestMoves(rows: Row[], count = 3): (Step & { label: string })[] {
  return rows
    .flatMap((r) => {
      // Calories burned mostly tick up by themselves, so they aren't a "do this now" tip.
      if (!r.more.length || r.key === 'burn') return [];
      if (r.key === 'bon') return [{ label: r.label, text: r.more.map((m) => m.text.toLowerCase()).join(' + '), pts: r.more.reduce((s, m) => s + m.pts, 0) }];
      return [{ label: r.label, ...r.more[r.more.length - 1] }];
    })
    .sort((a, b) => b.pts - a.pts)
    .slice(0, count);
}
