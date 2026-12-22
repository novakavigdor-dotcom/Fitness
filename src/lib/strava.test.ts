import { describe, expect, it } from 'vitest';
import {
  MIN_SECONDS,
  SEEN_LIMIT,
  activityDate,
  effortFromExertion,
  effortFromHeartRate,
  highestHr,
  importEffort,
  referenceMaxHr,
  statsFor,
  fetchAfter,
  mergeSeen,
  needsRefresh,
  pickImports,
  toWorkout,
  typeForSport,
  type StravaActivity,
} from './strava';

const act = (over: Partial<StravaActivity> = {}): StravaActivity => ({
  id: 101,
  name: 'Morning Run',
  sport_type: 'Run',
  start_date_local: '2026-12-21T07:30:00Z',
  moving_time: 1800,
  elapsed_time: 2000,
  ...over,
});

describe('typeForSport', () => {
  it('maps gym work to strength', () => {
    for (const s of ['WeightTraining', 'Crossfit', 'Workout', 'HighIntensityIntervalTraining', 'Pilates']) {
      expect(typeForSport(s)).toBe('strength');
    }
  });
  it('maps yoga to the stretch bonus and walks to the walk bonus', () => {
    expect(typeForSport('Yoga')).toBe('stretch');
    expect(typeForSport('Walk')).toBe('walk');
  });
  it('maps everything else to cardio, including unknown sports', () => {
    for (const s of ['Run', 'Ride', 'Swim', 'Hike', 'Rowing', 'Soccer', 'SomethingNew', '']) {
      expect(typeForSport(s)).toBe('cardio');
    }
  });
});

describe('effortFromExertion', () => {
  it('uses the 1–10 rating', () => {
    expect(effortFromExertion(1)).toBe('easy');
    expect(effortFromExertion(4)).toBe('easy');
    expect(effortFromExertion(5)).toBe('medium');
    expect(effortFromExertion(7)).toBe('medium');
    expect(effortFromExertion(8)).toBe('hard');
    expect(effortFromExertion(10)).toBe('hard');
  });
  it('defaults to medium when unrated', () => {
    expect(effortFromExertion(undefined)).toBe('medium');
    expect(effortFromExertion(null)).toBe('medium');
    expect(effortFromExertion(NaN)).toBe('medium');
  });
});

describe('toWorkout', () => {
  it('converts a run', () => {
    expect(toWorkout(act({ perceived_exertion: 9 }))).toEqual({
      docId: 'strava_101',
      extId: '101',
      date: '2026-12-21',
      type: 'cardio',
      minutes: 30,
      effort: 'hard',
      title: 'Morning Run',
      source: 'strava',
      stats: { sport: 'Run' },
    });
  });
  it('uses the local date, not UTC, for a late-evening workout', () => {
    expect(toWorkout(act({ start_date_local: '2026-12-21T23:30:00Z' }))!.date).toBe('2026-12-21');
  });
  it('falls back to elapsed time when moving time is 0 (gym sessions)', () => {
    expect(toWorkout(act({ moving_time: 0, elapsed_time: 3600 }))!.minutes).toBe(60);
  });
  it('ignores activities under 5 minutes', () => {
    expect(toWorkout(act({ moving_time: MIN_SECONDS - 1, elapsed_time: MIN_SECONDS - 1 }))).toBeNull();
    expect(toWorkout(act({ moving_time: MIN_SECONDS }))).not.toBeNull();
  });
  it('caps minutes at a full day', () => {
    expect(toWorkout(act({ moving_time: 200000 }))!.minutes).toBe(1440);
  });
  it('rejects bad ids and dates', () => {
    expect(toWorkout(act({ id: 0 }))).toBeNull();
    expect(toWorkout(act({ id: -5 }))).toBeNull();
    expect(toWorkout(act({ start_date_local: 'yesterday' }))).toBeNull();
    expect(activityDate({ start_date_local: undefined as unknown as string })).toBeNull();
  });
  it('trims and shortens the title', () => {
    expect(toWorkout(act({ name: `  ${'x'.repeat(100)}  ` }))!.title).toHaveLength(80);
    expect(toWorkout(act({ name: undefined as unknown as string }))!.title).toBe('');
  });
});

describe('pickImports', () => {
  const editable = ['2026-12-20', '2026-12-21'];
  it('imports only editable days', () => {
    const got = pickImports(
      [act({ id: 1 }), act({ id: 2, start_date_local: '2026-12-19T10:00:00Z' }), act({ id: 3, start_date_local: '2026-12-20T10:00:00Z' })],
      [],
      editable,
    );
    expect(got.map((w) => w.extId)).toEqual(['1', '3']);
  });
  it('never re-adds something already imported (even if the player deleted it)', () => {
    expect(pickImports([act({ id: 1 }), act({ id: 2 })], ['1'], editable).map((w) => w.extId)).toEqual(['2']);
  });
  it('ignores the same activity listed twice', () => {
    expect(pickImports([act({ id: 1 }), act({ id: 1 })], [], editable)).toHaveLength(1);
  });
  it('returns nothing when there is nothing new', () => {
    expect(pickImports([], [], editable)).toEqual([]);
  });
});

describe('mergeSeen', () => {
  it('adds new ids and keeps the list bounded', () => {
    const old = Array.from({ length: SEEN_LIMIT }, (_, i) => String(i));
    const merged = mergeSeen(old, ['new1', 'new2']);
    expect(merged).toHaveLength(SEEN_LIMIT);
    expect(merged.slice(-2)).toEqual(['new1', 'new2']);
    expect(merged[0]).toBe('2');
  });
  it('does not duplicate', () => {
    expect(mergeSeen(['a', 'b'], ['b'])).toEqual(['a', 'b']);
  });
});

describe('fetchAfter / needsRefresh', () => {
  it('starts 36 hours before the earliest editable day', () => {
    expect(fetchAfter(['2026-12-21', '2026-12-20'])).toBe(Date.parse('2026-12-20T00:00:00Z') / 1000 - 36 * 3600);
  });
  it('refreshes tokens that are expired or about to expire', () => {
    const now = Date.parse('2026-12-21T12:00:00Z');
    expect(needsRefresh(0, now)).toBe(true);
    expect(needsRefresh(now / 1000 - 10, now)).toBe(true);
    expect(needsRefresh(now / 1000 + 60, now)).toBe(true);
    expect(needsRefresh(now / 1000 + 3600, now)).toBe(false);
  });
});

describe('heart-rate effort', () => {
  it('uses the share of max heart rate, with lower cut-offs for lifting', () => {
    expect(effortFromHeartRate(110, 190, 'cardio')).toBe('easy'); // 58%
    expect(effortFromHeartRate(135, 190, 'cardio')).toBe('medium'); // 71%
    expect(effortFromHeartRate(160, 190, 'cardio')).toBe('hard'); // 84%
    expect(effortFromHeartRate(110, 190, 'strength')).toBe('easy'); // 58%
    expect(effortFromHeartRate(125, 190, 'strength')).toBe('medium'); // 66%
    expect(effortFromHeartRate(140, 190, 'strength')).toBe('hard'); // 74%
  });
  it('gives no answer without heart rate', () => {
    expect(effortFromHeartRate(undefined, 190, 'cardio')).toBeNull();
    expect(effortFromHeartRate(0, 190, 'cardio')).toBeNull();
    expect(effortFromHeartRate(150, 0, 'cardio')).toBeNull();
  });
  it('prefers the rating the player gave on Strava, then heart rate, then medium', () => {
    expect(importEffort({ perceived_exertion: 2, average_heartrate: 170 }, 'cardio', 190)).toBe('easy');
    expect(importEffort({ average_heartrate: 170 }, 'cardio', 190)).toBe('hard');
    expect(importEffort({}, 'cardio', 190)).toBe('medium');
  });
  it('chooses a sensible reference max heart rate', () => {
    expect(referenceMaxHr(185, 200)).toBe(185);
    expect(referenceMaxHr(undefined, 192)).toBe(192);
    expect(referenceMaxHr(undefined, 150)).toBe(170); // never went hard yet
    expect(referenceMaxHr(undefined, undefined)).toBe(170);
    expect(referenceMaxHr(90, 180)).toBe(180); // silly input ignored
    expect(highestHr([{ max_heartrate: 150 }, { max_heartrate: 188.4 }, { max_heartrate: 400 }], 160)).toBe(188);
  });
  it('a hard run by heart rate imports as hard', () => {
    expect(toWorkout(act({ average_heartrate: 165, max_heartrate: 182 }), 190)!.effort).toBe('hard');
  });
});

describe('statsFor', () => {
  it('converts units and keeps only real numbers', () => {
    expect(
      statsFor(
        act({
          distance: 10234,
          total_elevation_gain: 85.4,
          average_speed: 3.2,
          max_speed: 5.1,
          average_heartrate: 152.6,
          max_heartrate: 181,
          average_cadence: 84.2,
          calories: 702.3,
        }),
      ),
    ).toEqual({ sport: 'Run', distanceKm: 10.23, elevM: 85, avgKmh: 11.5, maxKmh: 18.4, avgHr: 153, maxHr: 181, cadence: 84, calories: 702 });
  });
  it('drops zeros, nonsense and missing values', () => {
    expect(statsFor(act({ distance: 0, average_heartrate: -1, average_watts: 99999, calories: NaN }))).toEqual({ sport: 'Run' });
  });
});
