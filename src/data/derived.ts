import { useEffect, useMemo, useState } from 'react';
import { CATEGORY_MAXES, DayPoints, ZERO_DAY, dayPoints, scoreWeek, usesCalorieGoal, watchPoints, type Goal, type Targets } from '../scoring/scoring';
import { ScoreBook, computeSeason, rankStandings, weekPairings, type PlayerSummary } from '../lib/league';
import { addDays, editableDates, mondayOf, torontoDate, weekDates } from '../lib/time';

/** How many past days of private logs each phone keeps loaded. */
export const LOG_WINDOW_DAYS = 14;
import { useApp } from './AppContext';
import { EMPTY_TARGETS, memberGoalFor, planFor } from './plan';
import type { AppState, FoodEntry, Member, WorkoutEntry } from './types';

/** Today's Toronto date; re-checks every 30 seconds so midnight and noon roll over. */
export function useNow(): { today: string; now: Date } {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 30000);
    const onVis = () => document.visibilityState === 'visible' && setNow(new Date());
    document.addEventListener('visibilitychange', onVis);
    return () => {
      clearInterval(id);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, []);
  return { today: torontoDate(now), now };
}

export function logsFor(state: AppState, date: string): { foods: FoodEntry[]; workouts: WorkoutEntry[] } {
  return {
    foods: state.foods.filter((f) => f.date === date).sort((a, b) => a.createdAt - b.createdAt),
    workouts: state.workouts.filter((w) => w.date === date).sort((a, b) => a.createdAt - b.createdAt),
  };
}

/** Goal, targets and points for one of my days, computed from my private logs. */
export function myDayPoints(state: AppState, date: string): { goal: Goal; targets: Targets; byGoal: boolean; points: DayPoints } {
  const plan = planFor(state.profile, mondayOf(date));
  const goal = plan?.goal ?? 'balanced';
  const targets = plan?.targets ?? EMPTY_TARGETS;
  const { foods, workouts } = logsFor(state, date);
  const byGoal = usesCalorieGoal(mondayOf(date), targets);
  return { goal, targets, byGoal, points: { ...dayPoints(foods, workouts, goal, targets, byGoal), wat: watchPoints(state.daily.find((d) => d.date === date)) } };
}

/**
 * Do my watch points count this week? With an opponent: only if we both wear
 * a watch. With no opponent (bye, no league): if I wear one.
 */
export function myWatchWeek(state: AppState, monday: string, today: string): { mine: boolean; counts: boolean; opponent: Member | null } {
  const uid = state.authUser?.uid;
  const book = new ScoreBook(state.scores.filter((s) => s.week === monday));
  const me = state.members.find((m) => m.uid === uid);
  const mine = me ? book.wears({ ...me, watch: state.profile?.hasWatch }, monday, today) : state.profile?.hasWatch === true;
  const pair = weekPairings(state.league?.schedule ?? {}, monday, state.members).find((p) => p.a === uid || p.b === uid);
  const oppId = pair ? (pair.a === uid ? pair.b : pair.a) : null;
  const opponent = state.members.find((m) => m.uid === oppId) ?? null;
  return { mine, counts: mine && (!opponent || book.wears(opponent, monday, today)), opponent };
}

/** My week with rest days filled in. Local logs win for recent days; older days use saved points. */
export function useMyWeek(monday: string, today: string) {
  const { state } = useApp();
  return useMemo(() => {
    const uid = state.authUser?.uid;
    const doc = state.scores.find((s) => s.uid === uid && s.week === monday);
    const windowStart = addDays(today, -LOG_WINDOW_DAYS);
    const editable = editableDates();
    const days: Record<string, DayPoints> = {};
    for (const d of weekDates(monday)) {
      if (d > today) continue;
      if (d < windowStart) {
        days[d] = doc?.days[d] ?? ZERO_DAY;
        continue;
      }
      const { points } = myDayPoints(state, d);
      // A locked day's watch points are what the league has saved; late syncs can't add to them.
      days[d] = state.league && !editable.includes(d) ? { ...points, wat: doc?.days[d]?.wat ?? 0 } : points;
    }
    const restDays = doc?.restDays ?? [];
    const watch = myWatchWeek(state, monday, today);
    return { result: scoreWeek({ dates: weekDates(monday), days, restDays, today, watch: watch.counts }), restDays, watch };
  }, [state, monday, today]);
}

export interface LeagueView {
  book: ScoreBook;
  season: Map<string, PlayerSummary>;
  standings: PlayerSummary[];
  active: Member[];
  memberById: Map<string, Member>;
  weeks: string[];
}

export function useLeagueView(today: string): LeagueView | null {
  const { state } = useApp();
  return useMemo(() => {
    if (!state.league) return null;
    const book = new ScoreBook(state.scores);
    const schedule = state.league.schedule ?? {};
    const season = computeSeason(schedule, state.members, book, today);
    const currentWeek = mondayOf(today);
    const active = state.members.filter(
      (m) => state.league!.memberUids.includes(m.uid) && (!m.removedFrom || m.removedFrom > currentWeek),
    );
    const standings = rankStandings(active.map((m) => season.get(m.uid)!).filter(Boolean));
    return {
      book,
      season,
      standings,
      active,
      memberById: new Map(state.members.map((m) => [m.uid, m])),
      weeks: Object.keys(schedule).sort(),
    };
  }, [state.league, state.members, state.scores, today]);
}

export function maxesFor(member: Member | undefined, monday: string) {
  const g = memberGoalFor(member, monday)?.goal ?? 'balanced';
  return { goal: g, maxes: CATEGORY_MAXES[g] };
}
