import { describe, expect, it } from 'vitest';
import {
  BONUS_MAX,
  CATEGORY_MAXES,
  DAY_MAX,
  DayPoints,
  bonusPoints,
  calorieGoal,
  caloriePoints,
  clampDay,
  dayPoints,
  dayTotal,
  fmtAvg,
  fmtPts,
  isPerfectDay,
  outcome,
  proteinPoints,
  scoreWeek,
  trainingPoints,
  levelPoints,
  gainCaloriePoints,
  goalCaloriePoints,
  usesCalorieGoal,
  STRENGTH_LEVELS,
  CARDIO_LEVELS,
  FULL_DAY_MAX,
  WATCH_LEVELS,
  WATCH_MAX,
  levelsMax,
  watchPoints,
  watchPointsCount,
  validRestDays,
  winProbability,
  type Goal,
  type Targets,
} from './scoring';

const T: Targets = { calMin: 2330, calMax: 2630, protein: 160, strengthMin: 60, cardioMin: 30 };
const WEEK = ['2027-01-04', '2027-01-05', '2027-01-06', '2027-01-07', '2027-01-08', '2027-01-09', '2027-01-10'];
const day = (p: Partial<DayPoints>): DayPoints => ({ cal: 0, pro: 0, str: 0, car: 0, bon: 0, ...p });

describe('category maxes', () => {
  it('every goal: strength 32, cardio 34, calories 37, protein 20; 134 with bonus, 200 with watch', () => {
    for (const g of Object.keys(CATEGORY_MAXES) as Goal[]) {
      expect(CATEGORY_MAXES[g]).toEqual({ cal: 37, pro: 20, str: 32, car: 34 });
    }
    expect(DAY_MAX).toBe(134);
    expect(FULL_DAY_MAX).toBe(200);
    expect(BONUS_MAX).toBe(11);
  });

  it('watch levels add up to 66', () => {
    expect(Object.values(WATCH_LEVELS).reduce((t, w) => t + levelsMax(w.levels), 0)).toBe(WATCH_MAX);
    expect(WATCH_MAX).toBe(66);
  });
});

describe('calories', () => {
  it('rises in proportion below the range', () => {
    expect(caloriePoints(1165, 2330, 2630, 26)).toBeCloseTo(13);
    expect(caloriePoints(523, 2330, 2630, 31)).toBeCloseTo((31 * 523) / 2330);
  });

  it('gives full points anywhere inside the range, including both edges', () => {
    expect(caloriePoints(2330, 2330, 2630, 26)).toBe(26);
    expect(caloriePoints(2500, 2330, 2630, 26)).toBe(26);
    expect(caloriePoints(2630, 2330, 2630, 26)).toBe(26);
  });

  it('drops evenly to 0 at 30% over the top', () => {
    const limit = 2630 * 1.3;
    const mid = 2630 + (limit - 2630) / 2;
    expect(caloriePoints(mid, 2330, 2630, 26)).toBeCloseTo(13);
    expect(caloriePoints(limit, 2330, 2630, 26)).toBe(0);
    expect(caloriePoints(limit + 500, 2330, 2630, 26)).toBe(0);
  });

  it('eating under the range never beats hitting it', () => {
    for (let c = 0; c < 2330; c += 37) {
      expect(caloriePoints(c, 2330, 2630, 31)).toBeLessThan(caloriePoints(2330, 2330, 2630, 31));
    }
  });

  it('handles zero, negative, missing and swapped inputs', () => {
    expect(caloriePoints(0, 2330, 2630, 26)).toBe(0);
    expect(caloriePoints(-100, 2330, 2630, 26)).toBe(0);
    expect(caloriePoints(NaN, 2330, 2630, 26)).toBe(0);
    expect(caloriePoints(2000, 0, 0, 26)).toBe(0); // no target set
    expect(caloriePoints(2500, 2630, 2330, 26)).toBe(26); // range typed backwards
    expect(caloriePoints(2000, 0, 2000, 26)).toBe(26); // single number
    expect(caloriePoints(2000, 2000, 2000, 26)).toBe(26);
    expect(caloriePoints(2500, 2330, 2630, 0)).toBe(0);
  });
});

describe('protein', () => {
  it('is proportional up to the target, then capped', () => {
    expect(proteinPoints(80, 160, 31)).toBeCloseTo(15.5);
    expect(proteinPoints(160, 160, 31)).toBe(31);
    expect(proteinPoints(400, 160, 31)).toBe(31);
  });

  it('handles bad input', () => {
    expect(proteinPoints(100, 0, 31)).toBe(0);
    expect(proteinPoints(-5, 160, 31)).toBe(0);
    expect(proteinPoints(Infinity, 160, 31)).toBe(0);
  });
});

describe('strength and cardio levels', () => {
  const hard = (minutes: number) => [{ minutes, effort: 'hard' as const }];
  it('strength levels stack: 30 min 6, 45 min 17, 60 min 32', () => {
    expect(trainingPoints(hard(30), STRENGTH_LEVELS)).toBe(6);
    expect(trainingPoints(hard(45), STRENGTH_LEVELS)).toBe(17);
    expect(trainingPoints(hard(60), STRENGTH_LEVELS)).toBe(32);
    expect(trainingPoints(hard(120), STRENGTH_LEVELS)).toBe(32);
  });

  it('cardio levels stack: 15 min 6, 30 min 18, 60 min 34', () => {
    expect(trainingPoints(hard(15), CARDIO_LEVELS)).toBe(6);
    expect(trainingPoints(hard(30), CARDIO_LEVELS)).toBe(18);
    expect(trainingPoints(hard(60), CARDIO_LEVELS)).toBe(34);
  });

  it('rises evenly between levels', () => {
    expect(levelPoints(15, STRENGTH_LEVELS)).toBe(3);
    expect(levelPoints(52.5, STRENGTH_LEVELS)).toBe(24.5);
    expect(levelPoints(45, CARDIO_LEVELS)).toBe(26);
  });

  it('effort: medium 80%, easy 60%', () => {
    expect(trainingPoints([{ minutes: 60, effort: 'medium' }], STRENGTH_LEVELS)).toBeCloseTo(25.6);
    expect(trainingPoints([{ minutes: 60, effort: 'easy' }], STRENGTH_LEVELS)).toBeCloseTo(19.2);
  });

  it('sessions add their minutes; effort averaged by minutes', () => {
    expect(trainingPoints([...hard(30), ...hard(30)], STRENGTH_LEVELS)).toBe(32);
    expect(trainingPoints([{ minutes: 30, effort: 'easy' }, { minutes: 30, effort: 'hard' }], STRENGTH_LEVELS)).toBeCloseTo(32 * 0.8);
    expect(trainingPoints([], STRENGTH_LEVELS)).toBe(0);
    expect(trainingPoints([{ minutes: NaN, effort: 'hard' }], STRENGTH_LEVELS)).toBe(0);
  });
});

describe('watch points in a matchup', () => {
  it('count only when both players have a watch', () => {
    expect(watchPointsCount(true, true)).toBe(true);
    expect(watchPointsCount(true, false)).toBe(false);
    expect(watchPointsCount(undefined, true)).toBe(false);
  });
});

describe('watch points', () => {
  const full = { sleepMin: 480, deepMin: 60, remMin: 60, steps: 15000, totalCal: 3500 };
  it('a full watch day is 66, and missing stats are 0', () => {
    expect(watchPoints(full)).toBe(66);
    expect(watchPoints(undefined)).toBe(0);
    expect(watchPoints({ steps: 10000 })).toBe(7);
    expect(watchPoints({ activeCal: 500, restingCal: 1500 })).toBe(18);
  });

  it('only count when switched on: 200 with, 134 without', () => {
    const p = day({ cal: 37, pro: 20, str: 32, car: 34, bon: 11, wat: 66 });
    expect(dayTotal(p)).toBe(134);
    expect(dayTotal(p, true)).toBe(200);
    expect(isPerfectDay(134, true)).toBe(false);
    expect(isPerfectDay(200, true)).toBe(true);
    const wk = { dates: WEEK, days: { [WEEK[0]]: p }, restDays: [], today: WEEK[0] };
    expect(scoreWeek(wk).score).toBe(134);
    expect(scoreWeek({ ...wk, watch: true }).score).toBe(200);
  });

  it('days saved before watch points existed still score', () => {
    expect(scoreWeek({ dates: WEEK, days: { [WEEK[0]]: day({ cal: 20 }) }, restDays: [], today: WEEK[0], watch: true }).score).toBe(20);
  });
});

describe('personal calorie goal', () => {
  it('proportional below, full at the goal, for everyone', () => {
    for (const g of ['build', 'lose', 'balanced'] as const) {
      expect(goalCaloriePoints(1250, 2500, g, 37)).toBeCloseTo(18.5);
      expect(goalCaloriePoints(2500, 2500, g, 37)).toBe(37);
      expect(goalCaloriePoints(2600, 2500, g, 37)).toBe(37);
      expect(goalCaloriePoints(2500, 0, g, 37)).toBe(0);
      expect(goalCaloriePoints(NaN, 2500, g, 37)).toBe(0);
    }
  });
  it('over the goal costs points only for lose and maintain', () => {
    expect(goalCaloriePoints(4000, 2500, 'build', 37)).toBe(37);
    expect(goalCaloriePoints(2937.5, 2500, 'lose', 37)).toBeCloseTo(18.5);
    expect(goalCaloriePoints(3250, 2500, 'balanced', 37)).toBe(0);
  });
  it('an old range counts as its middle, and switches on the Monday', () => {
    const range = { ...T, calMin: 2500, calMax: 3500 };
    expect(calorieGoal(range)).toBe(3000);
    expect(usesCalorieGoal('2026-12-21', range)).toBe(false);
    expect(usesCalorieGoal('2026-12-28', range)).toBe(true);
    expect(usesCalorieGoal('2026-12-21', { ...T, calMin: 2800, calMax: 2800 })).toBe(true);
  });
});

describe('gain weight calories', () => {
  it('stack up to 37 at 3,000 cal', () => {
    expect(gainCaloriePoints(1000)).toBe(3);
    expect(gainCaloriePoints(1500)).toBe(7);
    expect(gainCaloriePoints(2000)).toBe(12);
    expect(gainCaloriePoints(2500)).toBe(18);
    expect(gainCaloriePoints(2800)).toBe(26);
    expect(gainCaloriePoints(3000)).toBe(37);
    expect(gainCaloriePoints(4500)).toBe(37);
    expect(gainCaloriePoints(0)).toBe(0);
  });
});

describe('bonus', () => {
  it('walk 4, stretch 3, sauna 2, cold plunge 2', () => {
    expect(bonusPoints(['walk'])).toBe(4);
    expect(bonusPoints(['stretch'])).toBe(3);
    expect(bonusPoints(['sauna'])).toBe(2);
    expect(bonusPoints(['cold'])).toBe(2);
    expect(bonusPoints(['walk', 'stretch', 'sauna', 'cold'])).toBe(11);
  });

  it('each counts once a day', () => {
    expect(bonusPoints(['walk', 'walk', 'walk'])).toBe(4);
  });

  it('strength and cardio are not bonus', () => {
    expect(bonusPoints(['strength', 'cardio'])).toBe(0);
  });
});

describe('a whole day', () => {
  it('a perfect day is exactly 134', () => {
    const p = dayPoints(
      [{ cal: 2480, protein: 170 }],
      [
        { type: 'strength', minutes: 60, effort: 'hard' },
        { type: 'cardio', minutes: 60, effort: 'hard' },
        { type: 'walk', minutes: 30, effort: 'easy' },
        { type: 'stretch', minutes: 10, effort: 'easy' },
        { type: 'sauna', minutes: 15, effort: 'easy' },
        { type: 'cold', minutes: 3, effort: 'easy' },
      ],
      'balanced',
      T,
    );
    expect(dayTotal(p)).toBe(134);
    expect(isPerfectDay(dayTotal(p))).toBe(true);
  });

  it('a perfect day: cardio needs 60 min, strength 60 min, all hard', () => {
    const p = dayPoints([{ cal: 3000, protein: 170 }], [
      { type: 'strength', minutes: 60, effort: 'hard' },
      { type: 'cardio', minutes: 60, effort: 'hard' },
    ], 'build', T);
    expect(p).toEqual({ cal: 37, pro: 20, str: 32, car: 34, bon: 0 });
  });

  it('old weeks: gain weight scores calories by levels', () => {
    expect(dayPoints([{ cal: 2000, protein: 0 }], [], 'build', T, false).cal).toBe(12);
    expect(dayPoints([{ cal: 2400, protein: 0 }], [], 'balanced', T, false).cal).toBe(37);
  });

  it('sums food from several entries', () => {
    const p = dayPoints([{ cal: 1240, protein: 80 }, { cal: 1240, protein: 80 }], [], 'lose', T);
    expect(p.cal).toBe(37);
    expect(p.pro).toBe(20);
  });

  it('nothing logged is 0', () => {
    expect(dayTotal(dayPoints([], [], 'build', T))).toBe(0);
  });

  it('clampDay never lets points go over a category max', () => {
    const c = clampDay(day({ cal: 99, pro: -4, str: 49, car: 50, bon: 40 }), 'build');
    expect(c).toEqual({ cal: 37, pro: 0, str: 32, car: 34, bon: 11 });
  });

  it('does not round internally', () => {
    const p = dayPoints([{ cal: 1000, protein: 0 }], [], 'balanced', T);
    expect(p.cal).toBeCloseTo((37 * 1000) / 2480, 10);
    expect(fmtPts(p.cal)).toBe('15');
    expect(fmtAvg(96.849)).toBe('96.8');
  });
});

describe('weeks and rest days', () => {
  it('live score is the average of days so far, including today', () => {
    const w = scoreWeek({
      dates: WEEK,
      days: { '2027-01-04': day({ cal: 20 }), '2027-01-05': day({ cal: 40 }), '2027-01-06': day({ cal: 30 }) },
      restDays: [],
      today: '2027-01-06',
    });
    expect(w.score).toBeCloseTo(30);
    expect(w.complete).toBe(false);
    expect(w.todayTotal).toBe(30);
  });

  it('unlogged days count as 0', () => {
    const w = scoreWeek({ dates: WEEK, days: { '2027-01-04': day({ cal: 60 }) }, restDays: [], today: '2027-01-06' });
    expect(w.score).toBeCloseTo(20);
    expect(w.loggedDays).toBe(1);
  });

  it('final score is the average of all 7 days', () => {
    const days: Record<string, DayPoints> = {};
    WEEK.forEach((d, i) => (days[d] = day({ cal: i * 10 })));
    const w = scoreWeek({ dates: WEEK, days, restDays: [], today: '2027-02-01' });
    expect(w.complete).toBe(true);
    expect(w.score).toBeCloseTo(30);
    expect(w.todayTotal).toBeNull();
  });

  it('a future week scores 0 with nothing elapsed', () => {
    const w = scoreWeek({ dates: WEEK, days: {}, restDays: [], today: '2027-01-01' });
    expect(w.score).toBe(0);
    expect(w.elapsed).toEqual([]);
  });

  it('rest days get the average strength and cardio of training days', () => {
    const days: Record<string, DayPoints> = {};
    WEEK.forEach((d) => (days[d] = day({ str: 20, car: 10, cal: 5 })));
    days['2027-01-05'] = day({ str: 40, car: 20, cal: 5 });
    days['2027-01-07'] = day({ cal: 5 }); // rest day (Thursday), nothing trained
    const w = scoreWeek({ dates: WEEK, days, restDays: [3], today: '2027-02-01' });
    // Training days: 6 days → str avg = (20*5+40)/6, car avg = (10*5+20)/6
    expect(w.effective['2027-01-07'].str).toBeCloseTo(140 / 6);
    expect(w.effective['2027-01-07'].car).toBeCloseTo(70 / 6);
    expect(w.effective['2027-01-07'].cal).toBe(5);
  });

  it('resting does not cost points compared with an average training day', () => {
    const train = day({ cal: 26, pro: 26, str: 28, car: 20 });
    const days: Record<string, DayPoints> = {};
    WEEK.forEach((d) => (days[d] = train));
    const noRest = scoreWeek({ dates: WEEK, days, restDays: [], today: '2027-02-01' });
    const withRest = scoreWeek({
      dates: WEEK,
      days: { ...days, '2027-01-10': day({ cal: 26, pro: 26 }) },
      restDays: [6],
      today: '2027-02-01',
    });
    expect(withRest.score).toBeCloseTo(noRest.score);
  });

  it('unlogged training days pull the rest-day average down', () => {
    const w = scoreWeek({
      dates: WEEK,
      days: { '2027-01-04': day({ str: 48 }) },
      restDays: [2],
      today: '2027-01-06',
    });
    // Training days so far: Mon (48) and Tue (0) → 24
    expect(w.effective['2027-01-06'].str).toBe(24);
  });

  it('a rest day before any training day shows 0 until one happens', () => {
    const w = scoreWeek({ dates: WEEK, days: {}, restDays: [0], today: '2027-01-04' });
    expect(w.effective['2027-01-04'].str).toBe(0);
    expect(w.loggedDays).toBe(1); // a planned rest day counts as a logged day
  });

  it('saved rest days: junk is dropped, older weeks may have 3', () => {
    expect(validRestDays([0, 0, 7, -1, 2, 4, 5, 1.5])).toEqual([0, 2, 4]);
  });

  it('category averages cover only elapsed days', () => {
    const w = scoreWeek({
      dates: WEEK,
      days: { '2027-01-04': day({ pro: 30 }), '2027-01-05': day({ pro: 10 }) },
      restDays: [],
      today: '2027-01-05',
    });
    expect(w.category.pro).toBe(20);
  });
});

describe('results', () => {
  it('ties are ties, even with float noise', () => {
    expect(outcome(80.1, 80.1)).toBe('T');
    expect(outcome(0.1 + 0.2, 0.3)).toBe('T');
    expect(outcome(80.2, 80.1)).toBe('W');
    expect(outcome(80, 80.1)).toBe('L');
  });
});

describe('win probability', () => {
  const week = (scores: number[], today: string) => {
    const days: Record<string, DayPoints> = {};
    scores.forEach((s, i) => (days[WEEK[i]] = day({ cal: s })));
    return scoreWeek({ dates: WEEK, days, restDays: [], today });
  };

  it('is hidden until both players have 3 logged days', () => {
    const w = week([80], WEEK[0]);
    expect(winProbability({ week: w, expected: 80, seasonLoggedDays: 2 }, { week: w, expected: 80, seasonLoggedDays: 9 })).toBeNull();
  });

  it('is 50/50 for identical players', () => {
    const w = week([80, 80], WEEK[1]);
    const p = winProbability({ week: w, expected: 80, seasonLoggedDays: 5 }, { week: w, expected: 80, seasonLoggedDays: 5 });
    expect(p).toBeCloseTo(0.5);
  });

  it('favours the better average and the current leader', () => {
    const a = week([100, 100, 100], WEEK[2]);
    const b = week([60, 60, 60], WEEK[2]);
    const p = winProbability({ week: a, expected: 95, seasonLoggedDays: 10 }, { week: b, expected: 70, seasonLoggedDays: 10 })!;
    expect(p).toBeGreaterThan(0.9);
    expect(p).toBeLessThanOrEqual(0.99);
  });

  it('a finished week is certain', () => {
    const a = week([90, 90, 90, 90, 90, 90, 90], '2027-02-01');
    const b = week([80, 80, 80, 80, 80, 80, 80], '2027-02-01');
    expect(winProbability({ week: a, expected: 50, seasonLoggedDays: 7 }, { week: b, expected: 100, seasonLoggedDays: 7 })).toBe(1);
  });

  it('is not overconfident early in the week', () => {
    const a = week([20], WEEK[0]);
    const b = week([50], WEEK[0]);
    const p = winProbability({ week: a, expected: 80, seasonLoggedDays: 9 }, { week: b, expected: 61, seasonLoggedDays: 9 })!;
    expect(p).toBeGreaterThan(0.6);
    expect(p).toBeLessThan(0.92);
  });

  it('A and B chances add up to 1', () => {
    const a = week([90, 70], WEEK[1]);
    const b = week([80, 85], WEEK[1]);
    const pa = winProbability({ week: a, expected: 85, seasonLoggedDays: 4 }, { week: b, expected: 82, seasonLoggedDays: 4 })!;
    const pb = winProbability({ week: b, expected: 82, seasonLoggedDays: 4 }, { week: a, expected: 85, seasonLoggedDays: 4 })!;
    expect(pa + pb).toBeCloseTo(1, 5);
  });
});
