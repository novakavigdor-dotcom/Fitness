import { describe, expect, it } from 'vitest';
import { DayPoints } from '../scoring/scoring';
import {
  ScoreBook,
  ScoreWeekLike,
  computeSeason,
  cycleLength,
  rankStandings,
  recordText,
  roundRobin,
  shuffle,
  weekPairings,
} from './league';
import { weekDates } from './time';

const START = '2027-01-04';
const day = (total: number): DayPoints => ({ cal: total, pro: 0, str: 0, car: 0, bon: 0 });
function fullWeek(uid: string, week: string, perDay: number): ScoreWeekLike {
  const days: Record<string, DayPoints> = {};
  for (const d of weekDates(week)) days[d] = day(perDay);
  return { uid, week, days };
}

describe('round robin', () => {
  for (const n of [2, 3, 4, 5, 8, 11, 12]) {
    it(`${n} players: everyone meets everyone once per cycle`, () => {
      const ids = Array.from({ length: n }, (_, i) => `p${i}`);
      const weeks = cycleLength(n);
      const s = roundRobin(ids, START, weeks);
      expect(Object.keys(s)).toHaveLength(weeks);
      const met = new Set<string>();
      for (const pairs of Object.values(s)) {
        const seen = new Set<string>();
        let byes = 0;
        for (const p of pairs) {
          expect(seen.has(p.a)).toBe(false);
          seen.add(p.a);
          if (p.b === null) {
            byes++;
            continue;
          }
          expect(seen.has(p.b)).toBe(false);
          seen.add(p.b);
          met.add([p.a, p.b].sort().join('|'));
        }
        expect(seen.size).toBe(n); // everyone plays (or has a bye) every week
        expect(byes).toBe(n % 2); // odd = exactly one bye a week
      }
      expect(met.size).toBe((n * (n - 1)) / 2);
    });
  }

  it('weeks are Mondays 7 days apart and cycles repeat', () => {
    const s = roundRobin(['a', 'b', 'c', 'd'], START, 7);
    expect(Object.keys(s)).toEqual([
      '2027-01-04', '2027-01-11', '2027-01-18', '2027-01-25', '2027-02-01', '2027-02-08', '2027-02-15',
    ]);
  });

  it('every player gets exactly one bye per cycle with odd numbers', () => {
    const s = roundRobin(['a', 'b', 'c', 'd', 'e'], START, 5);
    const byes = Object.values(s).flatMap((ps) => ps.filter((p) => p.b === null).map((p) => p.a));
    expect(byes.sort()).toEqual(['a', 'b', 'c', 'd', 'e']);
  });

  it('shuffle keeps every player', () => {
    let seed = 1;
    const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    expect(shuffle(['a', 'b', 'c', 'd'], rand).sort()).toEqual(['a', 'b', 'c', 'd']);
  });
});

describe('removals', () => {
  it('opponent of a removed player gets a bye from that week on', () => {
    const s = { [START]: [{ a: 'x', b: 'y' }], '2027-01-11': [{ a: 'y', b: 'x' }] };
    const members = [{ uid: 'x' }, { uid: 'y', removedFrom: '2027-01-11' }];
    expect(weekPairings(s, START, members)).toEqual([{ a: 'x', b: 'y' }]);
    expect(weekPairings(s, '2027-01-11', members)).toEqual([{ a: 'x', b: null }]);
  });
});

describe('season results', () => {
  const schedule = { [START]: [{ a: 'a', b: 'b' }, { a: 'c', b: null }], '2027-01-11': [{ a: 'a', b: 'c' }, { a: 'b', b: null }] };
  const members = [{ uid: 'a' }, { uid: 'b' }, { uid: 'c' }];

  it('wins, losses, byes and averages come from saved points', () => {
    const book = new ScoreBook([fullWeek('a', START, 90), fullWeek('b', START, 80), fullWeek('c', START, 100)]);
    const s = computeSeason(schedule, members, book, '2027-01-11');
    const a = s.get('a')!;
    expect(recordText(a)).toBe('1-0');
    expect(recordText(s.get('b')!)).toBe('0-1');
    expect(recordText(s.get('c')!)).toBe('0-0'); // a bye is not a win or loss
    // a: 7 days at 90 + Monday of week 2 at 0 → 630/8
    expect(a.seasonAvg).toBeCloseTo(630 / 8);
    expect(a.matches[1].complete).toBe(false);
    expect(a.matches[1].outcome).toBeNull();
  });

  it('a tie counts as a tie', () => {
    const book = new ScoreBook([fullWeek('a', START, 85), fullWeek('b', START, 85)]);
    const s = computeSeason(schedule, members, book, '2027-01-13');
    expect(recordText(s.get('a')!)).toBe('0-0-1');
    expect(recordText(s.get('b')!)).toBe('0-0-1');
  });

  it('nothing counts before the season starts', () => {
    const book = new ScoreBook([fullWeek('a', START, 85)]);
    const s = computeSeason(schedule, members, book, '2027-01-01');
    expect(s.get('a')!.seasonDays).toBe(0);
    expect(s.get('a')!.seasonAvg).toBe(0);
  });

  it('standings sort by wins, then season average', () => {
    const p = (uid: string, wins: number, seasonAvg: number) => ({ uid, wins, losses: 0, ties: 0, seasonAvg, seasonDays: 1, loggedDays: 1, matches: [], weekly: [] });
    const ranked = rankStandings([p('low', 3, 70), p('top', 5, 60), p('mid', 3, 90)]);
    expect(ranked.map((r) => r.uid)).toEqual(['top', 'mid', 'low']);
  });
});

describe('watch points in matchups', () => {
  const schedule = { [START]: [{ a: 'x', b: 'y' }] };
  // y earns less food/training but far more watch points
  const book = (xw?: boolean, yw?: boolean) => {
    const wk = (uid: string, cal: number, wat: number, watch?: boolean): ScoreWeekLike => ({
      uid, week: START, watch, days: Object.fromEntries(weekDates(START).map((d) => [d, { ...day(cal), wat }])),
    });
    return new ScoreBook([wk('x', 30, 0, xw), wk('y', 20, 50, yw)]);
  };
  const players = (w: boolean) => [{ uid: 'x', watch: w }, { uid: 'y', watch: w }];

  it('decide the matchup when both wear a watch, but never the season average', () => {
    const s = computeSeason(schedule, players(true), book(true, true), '2027-01-11');
    expect(s.get('y')!.wins).toBe(1);
    expect(s.get('y')!.matches[0].mine).toBe(70);
    expect(s.get('y')!.seasonAvg).toBe(20);
  });

  it('come off when one player has no watch', () => {
    const s = computeSeason(schedule, players(true), book(false, true), '2027-01-11');
    expect(s.get('x')!.wins).toBe(1);
    expect(s.get('y')!.matches[0].mine).toBe(20);
  });

  it('turning the setting on mid-week counts even after a day was saved as no watch', () => {
    const b = book(false, true);
    const on = { uid: 'x', watch: true };
    expect(b.wears(on, START, weekDates(START)[1])).toBe(true);
    expect(b.wears({ uid: 'x', watch: false }, START, weekDates(START)[1])).toBe(false);
    expect(b.wears(on, START, '2027-01-11')).toBe(false); // week over: only what was saved
    expect(book(true, true).wears({ uid: 'x', watch: false }, START, weekDates(START)[1])).toBe(true); // can't be switched off
  });

  it('changing the setting later never changes a past result', () => {
    for (const now of [true, false]) {
      expect(computeSeason(schedule, players(now), book(true, true), '2027-01-11').get('y')!.wins).toBe(1);
      expect(computeSeason(schedule, players(now), book(), '2027-01-11').get('x')!.wins).toBe(1);
    }
  });
});
