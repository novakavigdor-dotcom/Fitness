import { describe, expect, it } from 'vitest';
import {
  cleanStats,
  fmtDuration,
  fmtKm,
  fmtPace,
  isEmptyDay,
  parseDurationMin,
  parseHealthLink,
  parseLooseNumber,
  sharedDay,
  speedLabel,
  sumDays,
  workoutStreak,
} from './fitness';

const TODAY = '2026-12-22';

describe('parseLooseNumber', () => {
  it('reads numbers the way phones write them', () => {
    expect(parseLooseNumber('8432')).toBe(8432);
    expect(parseLooseNumber('8,432')).toBe(8432);
    expect(parseLooseNumber('8 432')).toBe(8432);
    expect(parseLooseNumber('8.432')).toBe(8432);
    expect(parseLooseNumber('1,234.5')).toBe(1234.5);
    expect(parseLooseNumber('1.234,5')).toBe(1234.5);
    expect(parseLooseNumber('432.5 kcal')).toBe(432.5);
    expect(parseLooseNumber('3,2')).toBe(3.2);
    expect(parseLooseNumber('52 ms')).toBe(52);
    expect(parseLooseNumber('none')).toBeNaN();
  });
});

describe('deep and REM sleep from the iPhone Shortcut', () => {
  it('reads minutes, seconds, hours and h:mm:ss', () => {
    for (const [raw, min] of [['62', 62], ['3720', 62], ['1:02:00', 62], ['1 hr 2 min', 62], ['1.5', 90]] as const) {
      expect(parseDurationMin(raw, 'stage')).toBeCloseTo(min);
    }
  });

  it('a short stage in seconds is not mistaken for hours of it', () => {
    expect(parseDurationMin('900', 'stage')).toBe(15);
    expect(parseHealthLink('#deep=900&rem=5400&sleep=27000', '2026-12-22')!.stats).toEqual({ deepMin: 15, remMin: 90, sleepMin: 450 });
  });
});

describe('parseDurationMin', () => {
  it('understands hours, minutes, seconds and text', () => {
    expect(parseDurationMin('7.5', 'hours')).toBe(450);
    expect(parseDurationMin('450', 'hours')).toBe(450);
    expect(parseDurationMin('27000', 'hours')).toBe(450);
    expect(parseDurationMin('7 hr 30 min', 'hours')).toBe(450);
    expect(parseDurationMin('7h 30m', 'hours')).toBe(450);
    expect(parseDurationMin('7:30', 'hours')).toBe(450);
    expect(parseDurationMin('7:30:00', 'hours')).toBe(450);
    expect(parseDurationMin('45', 'minutes')).toBe(45);
    expect(parseDurationMin('45 min', 'minutes')).toBe(45);
  });
});

describe('parseHealthLink', () => {
  it('reads every stat the Shortcut sends', () => {
    const r = parseHealthLink(
      '#d=2026-12-22&steps=8,432&acal=512.4&rcal=1,690&ex=38&dist=6.21&fl=9&stand=11&rhr=58&hrv=47&spo2=0.97&resp=14.2&vo2=44.1&sleep=7 hr 12 min',
      TODAY,
    );
    expect(r).toEqual({
      date: '2026-12-22',
      stats: {
        steps: 8432,
        activeCal: 512,
        restingCal: 1690,
        totalCal: 2202,
        exerciseMin: 38,
        distanceKm: 6.21,
        floors: 9,
        standHours: 11,
        restingHr: 58,
        hrv: 47,
        spo2: 97,
        respRate: 14.2,
        vo2max: 44.1,
        sleepMin: 432,
      },
    });
  });
  it('converts miles and kilojoules', () => {
    const r = parseHealthLink('d=2026-12-22&dist=3.1 mi&acal=2000 kJ', TODAY)!;
    expect(r.stats.distanceKm).toBeCloseTo(4.99, 2);
    expect(r.stats.activeCal).toBe(478);
  });
  it('uses today when the date is missing or garbled', () => {
    expect(parseHealthLink('steps=100', TODAY)!.date).toBe(TODAY);
    expect(parseHealthLink('d=yesterday&steps=100', TODAY)!.date).toBe(TODAY);
  });
  it('refuses dates far in the past or future', () => {
    expect(parseHealthLink('d=2026-12-01&steps=100', TODAY)).toBeNull();
    expect(parseHealthLink('d=2027-01-05&steps=100', TODAY)).toBeNull();
    expect(parseHealthLink('d=2026-12-16&steps=100', TODAY)).not.toBeNull();
  });
  it('drops impossible values and empty fields', () => {
    const r = parseHealthLink('steps=9999999&rhr=-4&hrv=&acal=300', TODAY)!;
    expect(r.stats).toEqual({ activeCal: 300 });
  });
  it('returns null when nothing usable was sent', () => {
    expect(parseHealthLink('d=2026-12-22', TODAY)).toBeNull();
    expect(parseHealthLink('', TODAY)).toBeNull();
    expect(parseHealthLink('steps=abc', TODAY)).toBeNull();
  });
  it('ignores unknown fields such as location or weight', () => {
    expect(parseHealthLink('steps=10&weight=80&lat=43.6', TODAY)!.stats).toEqual({ steps: 10 });
  });
});

describe('cleanStats', () => {
  it('keeps believable numbers and rounds them', () => {
    expect(cleanStats({ steps: 100.6, distanceKm: 1.23456, spo2: 98.26, restingHr: 300 })).toEqual({
      steps: 101,
      distanceKm: 1.23,
      spo2: 98.3,
    });
  });
});

describe('sharedDay', () => {
  const run = { date: TODAY, minutes: 30, stats: { calories: 300, distanceKm: 5 } };
  const lift = { date: TODAY, minutes: 45 };
  it('uses workouts when there are no all-day stats', () => {
    expect(sharedDay(undefined, [run, lift])).toEqual({ cal: 300, min: 75, km: 5, steps: 0, n: 2 });
  });
  it('takes the larger of all-day and workout numbers instead of adding them', () => {
    expect(
      sharedDay({ date: TODAY, source: 'apple', activeCal: 650, exerciseMin: 40, distanceKm: 4, steps: 9000 }, [run, lift]),
    ).toEqual({ cal: 650, min: 75, km: 5, steps: 9000, n: 2 });
  });
  it('is empty on a day with nothing', () => {
    expect(isEmptyDay(sharedDay(undefined, []))).toBe(true);
  });
  it('never goes over the shared limits', () => {
    expect(sharedDay({ date: TODAY, source: 'fitbit', steps: 999999 }, []).steps).toBe(200000);
  });
});

describe('sumDays / streak', () => {
  it('adds up a week', () => {
    expect(sumDays([{ cal: 1, min: 2, km: 1.111, steps: 4, n: 1 }, { cal: 10, min: 20, km: 2.222, steps: 40, n: 2 }])).toEqual({
      cal: 11,
      min: 22,
      km: 3.33,
      steps: 44,
      n: 3,
    });
  });
  it('counts days in a row with a workout', () => {
    expect(workoutStreak(['2026-12-22', '2026-12-21', '2026-12-20', '2026-12-18'], TODAY)).toBe(3);
    expect(workoutStreak(['2026-12-21', '2026-12-20'], TODAY)).toBe(2); // today not done yet
    expect(workoutStreak(['2026-12-19'], TODAY)).toBe(0);
    expect(workoutStreak([], TODAY)).toBe(0);
  });
});

describe('formatting', () => {
  it('formats time, pace, speed and distance', () => {
    expect(fmtDuration(45)).toBe('45 min');
    expect(fmtDuration(60)).toBe('1 h');
    expect(fmtDuration(452)).toBe('7 h 32 min');
    expect(fmtPace(12)).toBe('5:00 /km');
    expect(fmtPace(0)).toBe('—');
    expect(speedLabel('Run', 12)).toEqual({ label: 'Pace', value: '5:00 /km' });
    expect(speedLabel('Ride', 28.44)).toEqual({ label: 'Speed', value: '28.4 km/h' });
    expect(fmtKm(5.234)).toBe('5.23 km');
    expect(fmtKm(42.2)).toBe('42.2 km');
    expect(fmtKm(120.4)).toBe('120 km');
  });
});
