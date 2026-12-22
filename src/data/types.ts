import type { DayPoints, Effort, Goal, Targets, WorkoutType } from '../scoring/scoring';
import type { Schedule } from '../lib/league';
import type { DailyStats, SharedDay, StatKey } from '../lib/fitness';
import type { WorkoutStats } from '../lib/strava';

/** A goal + targets that apply from a Monday on. */
export interface PlanEntry {
  from: string;
  goal: Goal;
  targets: Targets;
}

export interface MacroTargets {
  carbs?: number;
  fat?: number;
  fiber?: number;
}

/** PRIVATE: users/{uid}. Only the owner can read it. */
export interface UserProfile {
  displayName: string;
  photoURL: string | null;
  plans: PlanEntry[];
  leagueId: string | null;
  macroTargets?: MacroTargets;
  /** Optional: the player's max heart rate, for setting workout effort. */
  maxHr?: number | null;
  /** Wears a fitness watch. Watch points only count in matchups where both players have one. */
  hasWatch?: boolean;
}

export interface FoodEntry {
  id: string;
  date: string;
  name: string;
  cal: number;
  protein: number;
  carbs?: number;
  fat?: number;
  fiber?: number;
  createdAt: number;
}

export interface WorkoutEntry {
  id: string;
  date: string;
  type: WorkoutType;
  minutes: number;
  effort: Effort;
  muscles?: string[];
  createdAt: number;
  /** Where it came from (missing = typed in by hand). */
  source?: 'manual' | 'strava' | 'fitbit';
  /** Strava activity id, for "View on Strava". */
  extId?: string;
  /** Activity name from Strava. */
  title?: string;
  /** Numbers from the watch (distance, heart rate, calories…). */
  stats?: WorkoutStats;
}

export interface SavedMeal {
  id: string;
  name: string;
  cal: number;
  protein: number;
  carbs?: number;
  fat?: number;
  fiber?: number;
}

export interface League {
  id: string;
  name: string;
  adminUid: string;
  memberUids: string[];
  status: 'setup' | 'active';
  inviteCode: string;
  seasonStart?: string;
  weeks?: number;
  schedule?: Schedule;
}

/** SHARED with the league: name, photo, goal type. */
export interface Member {
  uid: string;
  name: string;
  photoURL: string | null;
  goals: Record<string, Goal>;
  removedFrom?: string | null;
  /** SHARED: has a fitness watch (decides if watch points count in a matchup). */
  watch?: boolean;
}

/** SHARED with the league: points per day for one week. */
export interface ScoreWeekDoc {
  uid: string;
  week: string;
  goal: Goal;
  goalFrom: string;
  days: Record<string, DayPoints>;
  restDays: number[];
  /** Wore a watch this week. Locked in once the week starts, so changing the setting never rewrites results. */
  watch?: boolean;
}

/** SHARED: leagues/{id}/fitness/{uid}_{monday}. Daily fitness numbers, no heart rate or sleep. */
export interface FitnessWeekDoc {
  uid: string;
  week: string;
  days: Record<string, SharedDay>;
}

export interface ChatMessage {
  id: string;
  uid: string;
  text: string;
  createdAt: number | null;
}

export interface AuthUser {
  uid: string;
  displayName: string | null;
  photoURL: string | null;
}

export interface AppState {
  mode: 'firebase' | 'demo';
  /** Still working out who is signed in. */
  booting: boolean;
  authUser: AuthUser | null;
  /** null = signed in but not set up yet. undefined = still loading. */
  profile: UserProfile | null | undefined;
  league: League | null;
  /** True when the user was removed from (or can no longer see) their league. */
  leagueLost: boolean;
  members: Member[];
  scores: ScoreWeekDoc[];
  messages: ChatMessage[];
  foods: FoodEntry[];
  workouts: WorkoutEntry[];
  savedMeals: SavedMeal[];
  /** PRIVATE all-day stats (last two weeks). */
  daily: DailyStats[];
  /** SHARED fitness numbers for the league (this week and last). */
  fitness: FitnessWeekDoc[];
  /** Logs and scores have loaded from the server at least once (safe to sync points). */
  synced: boolean;
  online: boolean;
}

export type NewFood = Omit<FoodEntry, 'id' | 'createdAt'>;
export type NewWorkout = Omit<WorkoutEntry, 'id' | 'createdAt'>;

export interface Actions {
  signIn(): Promise<void>;
  signOut(): Promise<void>;
  saveProfile(p: { displayName: string; goal: Goal; targets: Targets; hasWatch?: boolean }): Promise<void>;
  setHasWatch(v: boolean): void;
  createLeague(name: string): Promise<void>;
  joinLeague(code: string): Promise<void>;

  addFood(f: NewFood): string;
  updateFood(f: FoodEntry): void;
  deleteFood(id: string): void;
  restoreFood(f: FoodEntry): void;
  addWorkout(w: NewWorkout): string;
  updateWorkout(w: WorkoutEntry): void;
  deleteWorkout(id: string): void;
  restoreWorkout(w: WorkoutEntry): void;
  saveMeal(m: Omit<SavedMeal, 'id'>): void;
  deleteMeal(id: string): void;

  /** Goal / target change, starts next Monday. */
  changePlan(goal: Goal, targets: Targets): void;
  setMacroTargets(m: MacroTargets): void;
  setDisplayName(name: string): void;
  setRestDays(week: string, days: number[]): void;
  /** Saves all-day stats from Apple Health or Fitbit (private). */
  saveDaily(date: string, source: DailyStats['source'], stats: Partial<Record<StatKey, number>>): Promise<void>;
  /** Max heart rate for effort; null clears it. */
  setMaxHr(bpm: number | null): void;
  /** Shares one day's fitness numbers with the league (called by the sync hook). */
  writeFitnessDay(date: string, day: SharedDay): void;
  /** Saves one day's points to the league (called by the sync hook). */
  writeDayPoints(date: string, points: import('../scoring/scoring').DayPoints, goal: Goal, goalFrom: string, watch: boolean): void;

  sendMessage(text: string): void;
  startSeason(startMonday: string, weeks: number): Promise<void>;
  removeMember(uid: string): Promise<void>;
  exportData(): Promise<unknown>;
  deleteAccount(): Promise<void>;
  clearLostLeague(): void;
}
