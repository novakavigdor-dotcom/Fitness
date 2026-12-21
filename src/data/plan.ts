import type { Goal, Targets } from '../scoring/scoring';
import type { Member, PlanEntry, UserProfile } from './types';

/** The plan (goal + targets) that applies in the week starting `monday`. */
export function planFor(profile: UserProfile | null | undefined, monday: string): PlanEntry | null {
  const plans = [...(profile?.plans ?? [])].sort((a, b) => a.from.localeCompare(b.from));
  if (!plans.length) return null;
  let found: PlanEntry | null = null;
  for (const p of plans) if (p.from <= monday) found = p;
  return found ?? plans[0];
}

/** A plan that starts after `monday`, if one is waiting. */
export function pendingPlan(profile: UserProfile | null | undefined, monday: string): PlanEntry | null {
  const later = (profile?.plans ?? []).filter((p) => p.from > monday).sort((a, b) => a.from.localeCompare(b.from));
  return later[0] ?? null;
}

/** Adds a plan from `from`, dropping any plan that started on or after it. */
export function withPlan(plans: PlanEntry[], from: string, goal: Goal, targets: Targets): PlanEntry[] {
  return [...plans.filter((p) => p.from < from), { from, goal, targets }].sort((a, b) => a.from.localeCompare(b.from));
}

/** The goal a member had in the week starting `monday`, as stored publicly. */
export function memberGoalFor(member: Member | undefined, monday: string): { goal: Goal; from: string } | null {
  if (!member) return null;
  const keys = Object.keys(member.goals ?? {}).sort();
  if (!keys.length) return null;
  let from: string | null = null;
  for (const k of keys) if (k <= monday) from = k;
  if (!from) return null;
  return { goal: member.goals[from], from };
}

export const EMPTY_TARGETS: Targets = { calMin: 0, calMax: 0, protein: 0, strengthMin: 0, cardioMin: 0 };
