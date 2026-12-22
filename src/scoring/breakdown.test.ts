import { describe, expect, it } from 'vitest';
import { bestMoves, breakdown, type BreakdownInput, type RowKey } from './breakdown';
import { dayPoints, dayTotal, watchPoints, type Goal, type WorkoutLike } from './scoring';

const targets = { calMin: 2500, calMax: 3500, protein: 200, strengthMin: 0, cardioMin: 0 };
const make = (p: Partial<BreakdownInput> & { goal?: Goal } = {}): BreakdownInput => {
  const foods = p.foods ?? [{ cal: 1809, protein: 105 }];
  const workouts = p.workouts ?? [];
  const goal = p.goal ?? 'build';
  return {
    foods, workouts, goal, targets, isRest: false, isToday: true, byGoal: false, watchCounts: false,
    ...p,
    effective: p.effective ?? { ...dayPoints(foods, workouts, goal, p.targets ?? targets, p.byGoal ?? false), wat: watchPoints(p.watchStats) },
  };
};
const row = (i: BreakdownInput, k: RowKey) => breakdown(i).find((r) => r.key === k)!;
const cardio = (minutes: number, effort: WorkoutLike['effort'] = 'hard'): WorkoutLike => ({ type: 'cardio', minutes, effort });

describe('points breakdown', () => {
  it('rows add up to the score', () => {
    const watchStats = { sleepMin: 430, deepMin: 50, remMin: 70, steps: 8200, totalCal: 2300 };
    const i = make({ watchCounts: true, watchStats, workouts: [cardio(20, 'medium'), { type: 'strength', minutes: 50, effort: 'easy' }, { type: 'walk', minutes: 0, effort: 'easy' }] });
    expect(breakdown(i).reduce((s, r) => s + r.pts, 0)).toBeCloseTo(dayTotal(i.effective, true));
  });

  it('every step gives exactly the points it promises', () => {
    for (const done of [[], [cardio(15)], [cardio(20, 'medium')], [cardio(28, 'easy')]]) {
      const i = make({ workouts: done });
      for (const s of row(i, 'car').more) {
        const after = make({ workouts: [...done, cardio(parseInt(s.text))] });
        expect(after.effective.car - i.effective.car).toBeCloseTo(s.pts);
      }
    }
    const i = make();
    for (const s of row(i, 'cal').more) {
      const after = make({ foods: [{ cal: 1809 + Number(s.text.split(' ')[0].replace(',', '')), protein: 105 }] });
      expect(after.effective.cal - i.effective.cal).toBeCloseTo(s.pts);
    }
  });

  it('15 min of hard cardio: 15 more adds 12, 45 more adds 28', () => {
    expect(row(make({ workouts: [cardio(15)] }), 'car').more).toEqual([
      { text: '15 more min (hard)', pts: 12 },
      { text: '45 more min (hard)', pts: 28 },
    ]);
  });

  it('never tells someone over their range to eat more', () => {
    const r = row(make({ goal: 'lose', foods: [{ cal: 3700, protein: 210 }] }), 'cal');
    expect(r.more).toEqual([]);
    expect(r.note).toContain('Over your range');
    expect(row(make({ goal: 'lose', foods: [{ cal: 2600, protein: 0 }] }), 'cal').more).toEqual([]);
  });

  it('with a personal goal: steps lead to it, then stop', () => {
    const i = make({ byGoal: true });
    const r = row(i, 'cal');
    expect(r.had).toBe('1,809 of 3,000 cal');
    expect(r.more.map((m) => m.text)).toEqual(['500 more cal', '1,191 more cal']);
    expect(r.pts + r.more[1].pts).toBeCloseTo(37);
    expect(row(make({ byGoal: true, foods: [{ cal: 3600, protein: 0 }] }), 'cal').more).toEqual([]);
    expect(row(make({ byGoal: true, goal: 'lose', foods: [{ cal: 3600, protein: 0 }] }), 'cal').note).toContain('Over your goal');
  });

  it('rest days have no training steps, yesterday has no steps to walk', () => {
    expect(row(make({ isRest: true }), 'str').more).toEqual([]);
    expect(row(make({ watchCounts: true, isToday: false, watchStats: { steps: 4000 } }), 'steps').more).toEqual([]);
  });

  it('a full day has nothing left', () => {
    const i = make({ foods: [{ cal: 3000, protein: 200 }], workouts: [cardio(60), { type: 'strength', minutes: 60, effort: 'hard' }, ...(['walk', 'stretch', 'sauna', 'cold'] as const).map((type) => ({ type, minutes: 0, effort: 'easy' as const }))] });
    expect(bestMoves(breakdown(i))).toEqual([]);
  });

  it('best moves are the biggest gains first', () => {
    const m = bestMoves(breakdown(make()));
    expect(m.map((x) => x.label)).toEqual(['Cardio', 'Strength', 'Calories eaten']);
    expect(m[0].pts).toBe(34);
  });
});
