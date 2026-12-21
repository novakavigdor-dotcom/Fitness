import { describe, expect, it } from 'vitest';
import {
  addDays,
  canChangeRestDays,
  editableDates,
  isDateString,
  isLocked,
  lockTime,
  mondayOf,
  torontoDate,
  torontoInstant,
  torontoOffsetMinutes,
  weekDates,
  weekdayIndex,
} from './time';

describe('Toronto dates', () => {
  it('uses the Toronto calendar day, not UTC', () => {
    // 03:30 UTC on Jan 6 is still Jan 5 in Toronto (UTC-5).
    expect(torontoDate(new Date('2027-01-06T03:30:00Z'))).toBe('2027-01-05');
    expect(torontoDate(new Date('2027-01-06T05:00:00Z'))).toBe('2027-01-06');
  });

  it('knows the offset in winter and summer', () => {
    expect(torontoOffsetMinutes(new Date('2027-01-15T12:00:00Z'))).toBe(-300);
    expect(torontoOffsetMinutes(new Date('2027-07-15T12:00:00Z'))).toBe(-240);
  });

  it('adds days across months and years', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2028-03-01', -1)).toBe('2028-02-29');
  });

  it('finds Mondays', () => {
    expect(weekdayIndex('2026-12-21')).toBe(0); // Monday
    expect(weekdayIndex('2026-12-27')).toBe(6); // Sunday
    expect(mondayOf('2026-12-27')).toBe('2026-12-21');
    expect(mondayOf('2027-01-01')).toBe('2026-12-28');
    expect(weekDates('2026-12-28')).toEqual([
      '2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02', '2027-01-03',
    ]);
  });

  it('validates date strings', () => {
    expect(isDateString('2027-02-29')).toBe(false);
    expect(isDateString('2028-02-29')).toBe(true);
    expect(isDateString('2027-1-01')).toBe(false);
    expect(isDateString(42)).toBe(false);
  });
});

describe('daylight saving', () => {
  it('a week that contains spring-forward still has 7 days, and midnight is correct', () => {
    // DST starts Sunday 2027-03-14 at 2:00.
    expect(weekDates('2027-03-08')[6]).toBe('2027-03-14');
    expect(torontoInstant('2027-03-14', 0).toISOString()).toBe('2027-03-14T05:00:00.000Z');
    expect(torontoInstant('2027-03-15', 0).toISOString()).toBe('2027-03-15T04:00:00.000Z');
  });

  it('noon lock is right on both sides of spring-forward', () => {
    expect(lockTime('2027-03-13').toISOString()).toBe('2027-03-14T16:00:00.000Z'); // noon EDT
    expect(lockTime('2027-03-12').toISOString()).toBe('2027-03-13T17:00:00.000Z'); // noon EST
  });

  it('noon lock is right on both sides of fall-back', () => {
    // DST ends Sunday 2026-11-01 at 2:00.
    expect(lockTime('2026-10-31').toISOString()).toBe('2026-11-01T17:00:00.000Z'); // noon EST
    expect(lockTime('2026-10-30').toISOString()).toBe('2026-10-31T16:00:00.000Z'); // noon EDT
  });

  it('the fall-back night belongs to the right day', () => {
    // 05:30Z on Nov 1 2026 = 01:30 EDT or 00:30 EST, either way Nov 1.
    expect(torontoDate(new Date('2026-11-01T05:30:00Z'))).toBe('2026-11-01');
    expect(torontoDate(new Date('2026-11-01T04:30:00Z'))).toBe('2026-11-01');
    expect(torontoDate(new Date('2026-11-01T03:30:00Z'))).toBe('2026-10-31');
  });
});

describe('locking', () => {
  it('yesterday is editable until noon, then locks', () => {
    const before = new Date('2027-01-06T16:59:00Z'); // 11:59 Toronto
    const after = new Date('2027-01-06T17:00:00Z'); // 12:00 Toronto
    expect(isLocked('2027-01-05', before)).toBe(false);
    expect(isLocked('2027-01-05', after)).toBe(true);
    expect(editableDates(before)).toEqual(['2027-01-06', '2027-01-05']);
    expect(editableDates(after)).toEqual(['2027-01-06']);
  });

  it('rest days can change only before Monday starts', () => {
    expect(canChangeRestDays('2027-01-11', new Date('2027-01-11T04:59:00Z'))).toBe(true); // Sun 23:59
    expect(canChangeRestDays('2027-01-11', new Date('2027-01-11T05:00:00Z'))).toBe(false);
  });
});
