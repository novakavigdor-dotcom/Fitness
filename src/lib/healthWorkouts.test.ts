import { describe, expect, it } from 'vitest';
import { highestAvgHr, pickHealthImports, prettyType, toHealthWorkout, typeForExercise, type HealthExercise } from './healthWorkouts';

const run: HealthExercise = { id: '8812345', name: 'Run', type: 'RUNNING', seconds: 1834, distanceKm: 5.6, avgHr: 158, calories: 410, elevM: 40, avgKmh: 11.2 };

describe('Fitbit workouts', () => {
  it('maps Google exercise types onto the league categories', () => {
    expect(typeForExercise('RUNNING')).toBe('cardio');
    expect(typeForExercise('SWIMMING_POOL')).toBe('cardio');
    expect(typeForExercise('STRENGTH_TRAINING')).toBe('strength');
    expect(typeForExercise('WEIGHTS')).toBe('strength');
    expect(typeForExercise('HIIT')).toBe('strength');
    expect(typeForExercise('YOGA_VINYASA')).toBe('stretch');
    expect(typeForExercise('STRETCHING')).toBe('stretch');
    expect(typeForExercise('WALKING')).toBe('walk');
    expect(typeForExercise('DOG_WALKING')).toBe('walk');
    expect(typeForExercise('SAUNA')).toBe('sauna');
    expect(typeForExercise('COLD_PLUNGE')).toBe('cold');
    expect(typeForExercise('DRIVING')).toBeNull();
    expect(typeForExercise('MEDITATE')).toBeNull();
    expect(typeForExercise('LAUNDRY')).toBeNull();
  });

  it('turns a run into a scored workout with effort from heart rate', () => {
    const w = toHealthWorkout(run, '2026-12-22', 180)!;
    expect(w).toMatchObject({
      docId: 'fitbit_8812345',
      extId: '8812345',
      date: '2026-12-22',
      type: 'cardio',
      minutes: 31,
      effort: 'hard', // 158 / 180 = 88%
      title: 'Run',
      source: 'fitbit',
      stats: { sport: 'RUNNING', distanceKm: 5.6, avgHr: 158, calories: 410, elevM: 40, avgKmh: 11.2 },
    });
    expect(toHealthWorkout({ ...run, avgHr: 110 }, '2026-12-22', 180)!.effort).toBe('easy');
    expect(toHealthWorkout({ ...run, avgHr: undefined }, '2026-12-22', 180)!.effort).toBe('medium');
  });

  it('skips short workouts, non-training and bad ids; names unnamed ones', () => {
    expect(toHealthWorkout({ ...run, seconds: 200 }, '2026-12-22')).toBeNull();
    expect(toHealthWorkout({ ...run, type: 'DRIVING' }, '2026-12-22')).toBeNull();
    expect(toHealthWorkout({ ...run, id: 'bad/id' }, '2026-12-22')).toBeNull();
    expect(toHealthWorkout({ ...run, name: '', type: 'STRENGTH_TRAINING' }, '2026-12-22')!.title).toBe('Strength training');
    expect(prettyType('OUTDOOR_BIKE')).toBe('Outdoor bike');
  });

  it('only adds new workouts on days that can still be edited', () => {
    const days = [
      { date: '2026-12-21', exercises: [{ ...run, id: 'old' }] },
      { date: '2026-12-22', exercises: [run, { ...run, id: 'gone' }, run] },
    ];
    const add = pickHealthImports(days, ['gone'], ['2026-12-22'], 180);
    expect(add.map((w) => w.extId)).toEqual(['8812345']);
  });

  it('tracks the highest average heart rate seen', () => {
    expect(highestAvgHr([{ exercises: [run, { ...run, avgHr: 171 }, { ...run, avgHr: 260 }] }], 150)).toBe(171);
  });
});
