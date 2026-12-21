import { useEffect, useMemo, useState } from 'react';
import { CATEGORY_MAXES, DayPoints, ZERO_DAY, dayPoints, dayTotal, scoreWeek, type Goal, type Targets } from '../scoring/scoring';
import { ScoreBook, computeSeason, rankStandings, type PlayerSummary } from '../lib/league';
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
export function myDayPoints(state: AppState, date: string): { goal: Goal; targets: Targets; points: DayPoints } {
  const plan = planFor(state.profile, mondayOf(date));
  const goal = plan?.goal ?? 'balanced';
  const targets = plan?.targets ?? EMPTY_TARGETS;
  const { foods, workouts } = logsFor(state, date);
  return { goal, targets, points: dayPoints(foods, workouts, goal, targets) };
}

/** My week with rest days filled in. Local logs win for recent days; older days use saved points. */
export function useMyWeek(monday: string, today: string) {
  const { state } = useApp();
  return useMemo(() => {
    const uid = state.authUser?.uid;
    const doc = state.scores.find((s) => s.uid === uid && s.week === monday);
    const windowStart = addDays(today, -LOG_WINDOW_DAYS);
    const days: Record<string, DayPoints> = {};
    for (const d of weekDates(monday)) {
      if (d > today) continue;
      days[d] = d >= windowStart ? myDayPoints(state, d).points : doc?.days[d] ?? ZERO_DAY;
    }
    const restDays = doc?.restDays ?? [];
    return { result: scoreWeek({ dates: weekDates(monday), days, restDays, today }), restDays };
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

export function totalOf(p: DayPoints | undefined): number {
  return p ? dayTotal(p) : 0;
}

/** Dates whose points can still be saved. */
export function useEditableDates(now: Date): string[] {
  return editableDates(now);
}
