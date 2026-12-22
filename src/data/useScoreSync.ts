import { useEffect, useRef } from 'react';
import { clampDay, type DayPoints } from '../scoring/scoring';
import { editableDates, mondayOf } from '../lib/time';
import { memberGoalFor } from './plan';
import { myDayPoints } from './derived';
import type { Actions, AppState } from './types';

const same = (a: DayPoints, b: DayPoints) =>
  (['cal', 'pro', 'str', 'car', 'bon', 'wat'] as const).every((k) => Math.abs((a[k] ?? 0) - (b[k] ?? 0)) < 1e-6);

/**
 * Keeps my shared daily points in step with my private logs.
 * Only category points leave the phone; food and workouts never do.
 * Runs for today and (until noon) yesterday, once logs have loaded.
 */
export function useScoreSync(state: AppState, actions: Actions) {
  const lastSent = useRef(new Map<string, string>());
  useEffect(() => {
    const uid = state.authUser?.uid;
    if (!uid || !state.synced || !state.league || !state.profile) return;
    const me = state.members.find((m) => m.uid === uid);
    if (!me || !state.league.memberUids.includes(uid)) return;

    for (const date of editableDates(new Date())) {
      const week = mondayOf(date);
      const doc = state.scores.find((s) => s.uid === uid && s.week === week);
      const g = doc ? { goal: doc.goal, from: doc.goalFrom } : memberGoalFor(me, week);
      if (!g) continue;
      const { points } = myDayPoints(state, date);
      const stored = doc?.days[date];
      // The week's first saved day locks in whether I wear a watch this week.
      const watch = doc?.watch ?? state.profile.hasWatch === true;
      // No watch stats loaded for this day: keep what's saved instead of wiping it.
      const wat = !watch ? 0 : state.daily.some((d) => d.date === date) ? points.wat : stored?.wat ?? 0;
      const clamped = clampDay({ ...points, wat }, g.goal);
      if (stored ? same(stored, clamped) : clamped.cal + clamped.pro + clamped.str + clamped.car + clamped.bon + (clamped.wat ?? 0) === 0) continue;
      const key = `${date}:${JSON.stringify(clamped)}`;
      if (lastSent.current.get(date) === key) continue; // already queued
      lastSent.current.set(date, key);
      actions.writeDayPoints(date, clamped, g.goal, g.from, watch);
    }
  }, [state, actions]);
}
