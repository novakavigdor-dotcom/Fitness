/**
 * League logic: round-robin schedule, results and standings.
 * Pure functions. Results are always worked out from saved daily points;
 * nobody ever stores a win or a record.
 */
import { DayPoints, Outcome, WeekResult, outcome, scoreWeek, watchPointsCount, winProbability } from '../scoring/scoring';
import { addDays, weekDates } from './time';

export interface Pairing {
  a: string;
  /** null = bye */
  b: string | null;
}

export type Schedule = Record<string, Pairing[]>; // Monday → pairings

export interface ScoreWeekLike {
  uid: string;
  week: string;
  days: Record<string, DayPoints>;
  restDays?: number[];
  watch?: boolean;
}

export interface MemberLike {
  uid: string;
  /** First Monday the player is no longer in the league (removed or left). */
  removedFrom?: string | null;
  watch?: boolean;
}

/** Simple seeded shuffle so a schedule can be made reproducible in tests. */
export function shuffle<T>(items: T[], random: () => number = Math.random): T[] {
  const a = [...items];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/**
 * Circle-method round robin. With an odd number of players one gets a bye
 * each week. The cycle repeats to fill `weeks` weeks, swapping sides on
 * repeat cycles.
 */
export function roundRobin(uids: string[], startMonday: string, weeks: number): Schedule {
  const players: (string | null)[] = [...uids];
  if (players.length % 2 === 1) players.push(null);
  const n = players.length;
  const rounds: Pairing[][] = [];
  const rot = [...players];
  for (let r = 0; r < n - 1; r++) {
    const pairs: Pairing[] = [];
    for (let i = 0; i < n / 2; i++) {
      let a = rot[i];
      let b = rot[n - 1 - i];
      if (r % 2 === 1 && i === 0) [a, b] = [b, a]; // vary sides for the fixed player
      if (a === null) [a, b] = [b, a];
      if (a !== null) pairs.push({ a, b });
    }
    rounds.push(pairs);
    // keep rot[0] fixed, rotate the rest clockwise
    rot.splice(1, 0, rot.pop()!);
  }
  const schedule: Schedule = {};
  for (let w = 0; w < weeks; w++) {
    const cycle = Math.floor(w / rounds.length);
    const round = rounds[w % rounds.length] ?? [];
    schedule[addDays(startMonday, w * 7)] = round.map((p) =>
      cycle % 2 === 1 && p.b !== null ? { a: p.b, b: p.a } : { ...p },
    );
  }
  return schedule;
}

export function cycleLength(players: number): number {
  return players % 2 === 0 ? players - 1 : players;
}

function isActive(m: MemberLike | undefined, monday: string): boolean {
  return !!m && (!m.removedFrom || monday < m.removedFrom);
}

/**
 * Pairings for a week after removals: if one side has left, the other gets a
 * bye from that week on. Earlier weeks are unchanged.
 */
export function weekPairings(schedule: Schedule, monday: string, members: MemberLike[]): Pairing[] {
  const byId = new Map(members.map((m) => [m.uid, m]));
  const out: Pairing[] = [];
  for (const p of schedule[monday] ?? []) {
    const aIn = isActive(byId.get(p.a), monday);
    const bIn = p.b !== null && isActive(byId.get(p.b), monday);
    if (aIn && bIn) out.push(p);
    else if (aIn) out.push({ a: p.a, b: null });
    else if (bIn) out.push({ a: p.b!, b: null });
  }
  return out;
}

export function seasonWeeks(schedule: Schedule): string[] {
  return Object.keys(schedule).sort();
}

export class ScoreBook {
  private map = new Map<string, ScoreWeekLike>();
  constructor(docs: ScoreWeekLike[]) {
    for (const d of docs) this.map.set(`${d.uid}_${d.week}`, d);
  }
  /** `watch`: add watch points (only for a matchup where they count). */
  week(uid: string, monday: string, today: string, watch = false): WeekResult {
    const doc = this.map.get(`${uid}_${monday}`);
    return scoreWeek({ dates: weekDates(monday), days: doc?.days ?? {}, restDays: doc?.restDays ?? [], today, watch });
  }
  /**
   * Did this player wear a watch that week? Once saved as yes it stays yes. During the
   * week, turning the setting on also counts; after it, only what was saved does.
   */
  wears(m: MemberLike | undefined, monday: string, today: string): boolean {
    if (!m) return false;
    const doc = this.map.get(`${m.uid}_${monday}`);
    if (doc?.watch === true) return true;
    return today < addDays(monday, 7) || !doc ? m.watch === true : false;
  }
  watchCounts(a: MemberLike | undefined, b: MemberLike | undefined, monday: string, today: string): boolean {
    return watchPointsCount(this.wears(a, monday, today), this.wears(b, monday, today));
  }
  raw(uid: string, monday: string): ScoreWeekLike | undefined {
    return this.map.get(`${uid}_${monday}`);
  }
}

export interface MatchResult {
  week: string;
  weekNumber: number;
  opponent: string | null; // null = bye
  mine: number;
  theirs: number;
  complete: boolean;
  outcome: Outcome | null; // null while in progress or on a bye
}

export interface PlayerSummary {
  uid: string;
  wins: number;
  losses: number;
  ties: number;
  /** Average daily score over all season days up to today. */
  seasonAvg: number;
  seasonDays: number;
  /** Days with something logged (or a rest day) this season. */
  loggedDays: number;
  matches: MatchResult[];
  /** Score per season week (for the points history chart). */
  weekly: { week: string; score: number; complete: boolean }[];
}

export function recordText(p: Pick<PlayerSummary, 'wins' | 'losses' | 'ties'>): string {
  return p.ties ? `${p.wins}-${p.losses}-${p.ties}` : `${p.wins}-${p.losses}`;
}

export function computeSeason(
  schedule: Schedule,
  members: MemberLike[],
  scores: ScoreBook,
  today: string,
): Map<string, PlayerSummary> {
  const weeks = seasonWeeks(schedule);
  const result = new Map<string, PlayerSummary>();
  for (const m of members) {
    result.set(m.uid, { uid: m.uid, wins: 0, losses: 0, ties: 0, seasonAvg: 0, seasonDays: 0, loggedDays: 0, matches: [], weekly: [] });
  }
  const sums = new Map<string, number>();
  const byId = new Map(members.map((m) => [m.uid, m]));

  weeks.forEach((monday, idx) => {
    if (monday > today) return;
    for (const m of members) {
      if (!isActive(m, monday)) continue;
      const w = scores.week(m.uid, monday, today);
      const s = result.get(m.uid)!;
      s.seasonDays += w.elapsed.length;
      s.loggedDays += w.loggedDays;
      sums.set(m.uid, (sums.get(m.uid) ?? 0) + w.score * w.elapsed.length);
      s.weekly.push({ week: monday, score: w.score, complete: w.complete });
    }
    for (const p of weekPairings(schedule, monday, members)) {
      const watch = scores.watchCounts(byId.get(p.a), p.b ? byId.get(p.b) : undefined, monday, today);
      const wa = scores.week(p.a, monday, today, watch);
      if (p.b === null) {
        result.get(p.a)?.matches.push({ week: monday, weekNumber: idx + 1, opponent: null, mine: wa.score, theirs: 0, complete: wa.complete, outcome: null });
        continue;
      }
      const wb = scores.week(p.b, monday, today, watch);
      const complete = wa.complete && wb.complete;
      const oa = complete ? outcome(wa.score, wb.score) : null;
      const ob = complete ? outcome(wb.score, wa.score) : null;
      const sa = result.get(p.a);
      const sb = result.get(p.b);
      sa?.matches.push({ week: monday, weekNumber: idx + 1, opponent: p.b, mine: wa.score, theirs: wb.score, complete, outcome: oa });
      sb?.matches.push({ week: monday, weekNumber: idx + 1, opponent: p.a, mine: wb.score, theirs: wa.score, complete, outcome: ob });
      for (const [s, o] of [[sa, oa], [sb, ob]] as const) {
        if (!s || !o) continue;
        if (o === 'W') s.wins++;
        else if (o === 'L') s.losses++;
        else s.ties++;
      }
    }
  });

  for (const s of result.values()) s.seasonAvg = s.seasonDays ? (sums.get(s.uid) ?? 0) / s.seasonDays : 0;
  return result;
}

/** Standings: most wins first, then the higher season average. */
export function rankStandings(players: PlayerSummary[]): PlayerSummary[] {
  return [...players].sort((x, y) => (y.wins !== x.wins ? y.wins - x.wins : y.seasonAvg - x.seasonAvg));
}

/** Win probability for a in a live matchup, or null when hidden. */
export function matchupOdds(
  a: { week: WeekResult; summary: PlayerSummary | undefined },
  b: { week: WeekResult; summary: PlayerSummary | undefined },
): number | null {
  // The season average has no watch points, so add this week's when they count (0 when they don't).
  const exp = (x: typeof a) =>
    x.summary && x.summary.seasonDays > 0 ? x.summary.seasonAvg + (x.week.category.wat ?? 0) : x.week.score;
  return winProbability(
    { week: a.week, expected: exp(a), seasonLoggedDays: a.summary?.loggedDays ?? 0 },
    { week: b.week, expected: exp(b), seasonLoggedDays: b.summary?.loggedDays ?? 0 },
  );
}
