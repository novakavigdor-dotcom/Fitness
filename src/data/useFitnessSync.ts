import { useEffect, useRef } from 'react';
import { EMPTY_DAY, isEmptyDay, sharedDay, type SharedDay } from '../lib/fitness';
import { addDays, mondayOf, torontoDate } from '../lib/time';
import type { Actions, AppState } from './types';

const same = (a: SharedDay, b: SharedDay) => (Object.keys(EMPTY_DAY) as (keyof SharedDay)[]).every((k) => Math.abs((a[k] ?? 0) - (b[k] ?? 0)) < 1e-6);

/** The days whose fitness numbers we keep shared: this week and last week, up to today. */
export function fitnessDays(today: string): string[] {
  const start = addDays(mondayOf(today), -7);
  const out: string[] = [];
  for (let d = start; d <= today; d = addDays(d, 1)) out.push(d);
  return out;
}

/**
 * Keeps my shared daily fitness numbers in step with my private stats and
 * workouts. Only five totals per day leave the phone: calories burned, active
 * minutes, distance, steps and number of workouts.
 */
export function useFitnessSync(state: AppState, actions: Actions) {
  const lastSent = useRef(new Map<string, string>());
  useEffect(() => {
    const uid = state.authUser?.uid;
    if (!uid || !state.synced || !state.league || !state.league.memberUids.includes(uid)) return;
    for (const date of fitnessDays(torontoDate())) {
      const day = sharedDay(
        state.daily.find((d) => d.date === date),
        state.workouts.filter((w) => w.date === date),
      );
      const stored = state.fitness.find((f) => f.uid === uid && f.week === mondayOf(date))?.days[date];
      if (stored ? same(stored, day) : isEmptyDay(day)) continue;
      const key = `${date}:${JSON.stringify(day)}`;
      if (lastSent.current.get(date) === key) continue;
      lastSent.current.set(date, key);
      actions.writeFitnessDay(date, day);
    }
  }, [state, actions]);
}
