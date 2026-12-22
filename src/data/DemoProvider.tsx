import { useMemo, useRef, useState, type ReactNode } from 'react';
import { CATEGORY_MAXES, clampDay, WATCH_MAX, dayPoints, watchPoints, type DayPoints, type Goal, type Targets } from '../scoring/scoring';
import { roundRobin, shuffle } from '../lib/league';
import { addDays, currentMonday, mondayOf, nextMonday, torontoDate, weekDates } from '../lib/time';
import { AppContext } from './AppContext';
import { withPlan } from './plan';
import type { Actions, AppState, ChatMessage, FitnessWeekDoc, FoodEntry, Member, ScoreWeekDoc, UserProfile, WorkoutEntry } from './types';
import { useScoreSync } from './useScoreSync';
import { fitnessDays, useFitnessSync } from './useFitnessSync';
import { sharedDay, type DailyStats, type SharedDay } from '../lib/fitness';

function rng(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const ME = 'me';
const PLAYERS: { uid: string; name: string; goal: Goal; skill: number }[] = [
  { uid: ME, name: 'Alex Rivera', goal: 'balanced', skill: 0.86 },
  { uid: 'p1', name: 'Marcus Bell', goal: 'build', skill: 0.92 },
  { uid: 'p2', name: 'Priya Shah', goal: 'lose', skill: 0.88 },
  { uid: 'p3', name: 'Jordan Okafor', goal: 'balanced', skill: 0.81 },
  { uid: 'p4', name: 'Sam Novak', goal: 'build', skill: 0.77 },
  { uid: 'p5', name: 'Lena Fischer', goal: 'lose', skill: 0.84 },
  { uid: 'p6', name: 'Diego Morales', goal: 'build', skill: 0.7 },
  { uid: 'p7', name: 'Chloe Tremblay', goal: 'balanced', skill: 0.9 },
  { uid: 'p8', name: 'Tyler Brooks', goal: 'lose', skill: 0.62 },
  { uid: 'p9', name: 'Hana Sato', goal: 'balanced', skill: 0.79 },
  { uid: 'p10', name: 'Owen Gallagher', goal: 'build', skill: 0.73 },
  { uid: 'p11', name: 'Nia Thompson', goal: 'lose', skill: 0.68 },
];

const MY_TARGETS: Targets = { calMin: 2330, calMax: 2630, protein: 160, strengthMin: 60, cardioMin: 30 };

const FOODS = [
  { name: 'Greek yogurt + berries', cal: 280, protein: 24, carbs: 30, fat: 6, fiber: 4 },
  { name: 'Chicken rice bowl', cal: 720, protein: 52, carbs: 80, fat: 18, fiber: 6 },
  { name: 'Protein shake', cal: 240, protein: 40, carbs: 10, fat: 4, fiber: 1 },
  { name: 'Eggs on toast', cal: 450, protein: 26, carbs: 35, fat: 22, fiber: 4 },
  { name: 'Salmon, potatoes, greens', cal: 680, protein: 45, carbs: 55, fat: 28, fiber: 8 },
  { name: 'Oats + banana + PB', cal: 520, protein: 18, carbs: 75, fat: 16, fiber: 9 },
  { name: 'Turkey wrap', cal: 480, protein: 35, carbs: 45, fat: 15, fiber: 5 },
];

function fakeDay(r: () => number, goal: Goal, skill: number, isRest: boolean, fraction = 1): DayPoints {
  const m = CATEGORY_MAXES[goal];
  const f = () => Math.max(0, Math.min(1, (skill + (r() - 0.5) * 0.5) * fraction));
  const missed = r() < 0.06; // the occasional unlogged day
  if (missed) return { cal: 0, pro: 0, str: 0, car: 0, bon: 0 };
  const bonus = [4, 3, 2, 2].reduce((s, b) => s + (r() < skill * 0.7 * fraction ? b : 0), 0);
  return clampDay(
    {
      cal: m.cal * f(),
      pro: m.pro * f(),
      str: isRest ? 0 : m.str * (r() < 0.25 ? 1 : f()),
      car: isRest ? 0 : m.car * f(),
      bon: bonus,
      wat: WATCH_MAX * f(),
    },
    goal,
  );
}

function buildDemo(): AppState {
  const r = rng(20261221);
  const today = torontoDate();
  const thisMonday = currentMonday();
  const seasonStart = addDays(thisMonday, -21);
  const ids = PLAYERS.map((p) => p.uid);
  const schedule = roundRobin(shuffle(ids, rng(7)), seasonStart, 11);

  // Most demo players wear a watch; a few don't, to show both kinds of matchup.
  const members: Member[] = PLAYERS.map((p, i) => ({ uid: p.uid, name: p.name, photoURL: null, goals: { [seasonStart]: p.goal }, watch: i % 4 !== 3 }));
  const profile: UserProfile = {
    displayName: 'Alex Rivera',
    photoURL: null,
    leagueId: 'demo',
    plans: [{ from: seasonStart, goal: 'balanced', targets: MY_TARGETS }],
    macroTargets: { carbs: 280, fat: 80, fiber: 35 },
    hasWatch: true,
  };

  // My private logs for the last 14 days (today partly done).
  const foods: FoodEntry[] = [];
  const workouts: WorkoutEntry[] = [];
  let n = 0;
  for (let i = 14; i >= 0; i--) {
    const date = addDays(today, -i);
    const isToday = i === 0;
    const meals = isToday ? 2 : 4;
    for (let k = 0; k < meals; k++) {
      const f = FOODS[Math.floor(r() * FOODS.length)];
      foods.push({ id: `f${n++}`, date, ...f, createdAt: Date.now() - i * 86400000 + k * 3600000 });
    }
    if (!isToday && r() < 0.8) {
      const minutes = [45, 60, 75][Math.floor(r() * 3)];
      const avgHr = Math.round(118 + r() * 22);
      workouts.push({
        id: `w${n++}`,
        date,
        type: 'strength',
        minutes,
        effort: avgHr / 188 >= 0.72 ? 'hard' : 'medium',
        muscles: ['Chest', 'Back'],
        createdAt: Date.now() - i * 86400000,
        source: 'strava',
        extId: String(9000 + n),
        title: 'Upper body',
        stats: { sport: 'WeightTraining', avgHr, maxHr: avgHr + 30, calories: Math.round(minutes * (5.5 + r() * 2)) },
      });
    }
    if (r() < 0.6 || isToday) {
      const km = Math.round((4 + r() * 4) * 100) / 100;
      const kmh = 10 + r() * 2.5;
      const avgHr = Math.round(138 + r() * 24);
      workouts.push({
        id: `w${n++}`,
        date,
        type: 'cardio',
        minutes: Math.round((km / kmh) * 60),
        effort: avgHr / 188 >= 0.78 ? 'hard' : 'medium',
        createdAt: Date.now() - i * 86400000 + 1,
        source: 'strava',
        extId: String(9100 + n),
        title: isToday ? 'Lunch Run' : r() < 0.5 ? 'Morning Run' : 'Evening Run',
        stats: {
          sport: 'Run',
          distanceKm: km,
          avgKmh: Math.round(kmh * 10) / 10,
          maxKmh: Math.round((kmh + 3) * 10) / 10,
          avgHr,
          maxHr: avgHr + 18,
          cadence: Math.round(80 + r() * 8),
          elevM: Math.round(20 + r() * 60),
          calories: Math.round(km * 68),
        },
      });
    }
    if (r() < 0.7) workouts.push({ id: `w${n++}`, date, type: 'walk', minutes: 30, effort: 'easy', createdAt: Date.now() - i * 86400000 + 2 });
    if (!isToday && r() < 0.4) workouts.push({ id: `w${n++}`, date, type: 'stretch', minutes: 10, effort: 'easy', createdAt: Date.now() - i * 86400000 + 3 });
  }

  // My all-day watch stats (as if from Apple Health), last 14 days.
  const daily: DailyStats[] = [];
  for (let i = 14; i >= 0; i--) {
    const date = addDays(today, -i);
    const part = i === 0 ? 0.55 : 1;
    const sleep = Math.round(360 + r() * 110);
    const deep = Math.round(sleep * (0.13 + r() * 0.06));
    const rem = Math.round(sleep * (0.19 + r() * 0.06));
    daily.push({
      date,
      source: 'apple',
      steps: Math.round((6500 + r() * 7000) * part),
      activeCal: Math.round((420 + r() * 420) * part),
      restingCal: Math.round(1750 * part),
      totalCal: Math.round((2170 + r() * 420) * part),
      exerciseMin: Math.round((25 + r() * 65) * part),
      distanceKm: Math.round((4.5 + r() * 6) * part * 100) / 100,
      floors: Math.round((4 + r() * 14) * part),
      standHours: Math.round((8 + r() * 5) * part),
      restingHr: Math.round(54 + r() * 7),
      hrv: Math.round(38 + r() * 22),
      spo2: Math.round((96 + r() * 3) * 10) / 10,
      respRate: Math.round((13.5 + r() * 2.5) * 10) / 10,
      vo2max: Math.round((45 + r() * 1.2) * 10) / 10,
      sleepMin: sleep,
      deepMin: deep,
      remMin: rem,
      awakeMin: Math.round(15 + r() * 25),
      lightMin: sleep - deep - rem,
    });
  }

  // Everyone's shared fitness numbers, this week and last.
  const fitness: FitnessWeekDoc[] = [];
  for (const p of PLAYERS) {
    const byWeek = new Map<string, Record<string, SharedDay>>();
    for (const d of fitnessDays(today)) {
      let day: SharedDay;
      if (p.uid === ME) {
        day = sharedDay(daily.find((x) => x.date === d), workouts.filter((w) => w.date === d));
      } else {
        const part = d === today ? 0.55 : 1;
        const active = p.skill * part;
        day = {
          cal: Math.round((250 + r() * 600) * active),
          min: Math.round((20 + r() * 70) * active),
          km: Math.round((2 + r() * 9) * active * 100) / 100,
          steps: Math.round((4000 + r() * 10000) * active),
          n: r() < active ? (r() < 0.3 ? 2 : 1) : 0,
        };
      }
      const w = mondayOf(d);
      byWeek.set(w, { ...(byWeek.get(w) ?? {}), [d]: day });
    }
    for (const [week, days] of byWeek) fitness.push({ uid: p.uid, week, days });
  }

  const dayFraction = (() => {
    const h = Number(new Intl.DateTimeFormat('en-US', { timeZone: 'America/Toronto', hour: 'numeric', hourCycle: 'h23' }).format(new Date()));
    return Math.max(0.25, Math.min(1, h / 21));
  })();

  const scores: ScoreWeekDoc[] = [];
  for (let w = seasonStart; w <= thisMonday; w = addDays(w, 7)) {
    for (const p of PLAYERS) {
      const restDays = r() < 0.6 ? [Math.floor(r() * 7)] : [];
      const days: Record<string, DayPoints> = {};
      for (const [i, d] of weekDates(w).entries()) {
        if (d > today) continue;
        if (p.uid === ME && d >= addDays(today, -14)) {
          const dayFoods = foods.filter((f) => f.date === d);
          const dayWorkouts = workouts.filter((x) => x.date === d);
          days[d] = { ...dayPoints(dayFoods, dayWorkouts, p.goal, MY_TARGETS), wat: watchPoints(daily.find((x) => x.date === d)) };
        } else {
          days[d] = fakeDay(r, p.goal, p.skill, restDays.includes(i), d === today ? dayFraction : 1);
        }
      }
      scores.push({ uid: p.uid, week: w, goal: p.goal, goalFrom: seasonStart, days, restDays: p.uid === ME ? [] : restDays, watch: members.find((m) => m.uid === p.uid)?.watch === true });
    }
  }

  const lines: [string, string, number][] = [
    ['p1', 'Week 4. Nobody is catching me 😤', 26],
    ['p7', 'Big talk for someone with a 2 on cardio yesterday', 25],
    ['p2', 'Perfect day yesterday. Gold ring hits different', 20],
    ['p3', 'Rest day today, legs are done', 8],
    [ME, 'Locked in. Sauna + cold plunge tonight for the bonus', 3],
    ['p5', 'Who is up for a group walk Saturday? Free 4 pts', 1],
  ];
  const messages: ChatMessage[] = lines.map(([uid, text, hoursAgo], i) => ({ id: `m${i}`, uid, text, createdAt: Date.now() - hoursAgo * 3600000 }));

  return {
    mode: 'demo',
    booting: false,
    authUser: { uid: ME, displayName: 'Alex Rivera', photoURL: null },
    profile,
    league: { id: 'demo', name: 'Iron Valley League', adminUid: ME, memberUids: ids, status: 'active', inviteCode: 'DEMOK7X2QP', seasonStart, weeks: 11, schedule },
    leagueLost: false,
    members,
    scores,
    messages,
    foods,
    workouts,
    savedMeals: [
      { id: 's1', name: 'Post-workout shake', cal: 240, protein: 40, carbs: 10, fat: 4, fiber: 1 },
      { id: 's2', name: 'Chicken rice bowl', cal: 720, protein: 52, carbs: 80, fat: 18, fiber: 6 },
    ],
    daily,
    fitness,
    synced: true,
    online: true,
  };
}

export function DemoProvider({ children, onExit }: { children: ReactNode; onExit: () => void }) {
  const [state, setState] = useState<AppState>(buildDemo);
  const ref = useRef(state);
  ref.current = state;
  const set = (fn: (s: AppState) => Partial<AppState>) => setState((s) => ({ ...s, ...fn(s) }));
  const id = () => Math.random().toString(36).slice(2, 10);

  const actions = useMemo<Actions>(
    () => ({
      async signIn() {},
      async signOut() {
        onExit();
      },
      async saveProfile({ displayName, goal, targets }) {
        set((s) => ({ profile: { ...s.profile!, displayName, plans: withPlan(s.profile!.plans, nextMonday(), goal, targets) } }));
      },
      async createLeague() {},
      async joinLeague() {},
      addFood(f) {
        const nid = id();
        set((s) => ({ foods: [...s.foods, { ...f, id: nid, createdAt: Date.now() }] }));
        return nid;
      },
      updateFood(f) {
        set((s) => ({ foods: s.foods.map((x) => (x.id === f.id ? f : x)) }));
      },
      deleteFood(fid) {
        set((s) => ({ foods: s.foods.filter((x) => x.id !== fid) }));
      },
      restoreFood(f) {
        set((s) => ({ foods: [...s.foods.filter((x) => x.id !== f.id), f] }));
      },
      addWorkout(w) {
        const nid = id();
        set((s) => ({ workouts: [...s.workouts, { ...w, id: nid, createdAt: Date.now() }] }));
        return nid;
      },
      updateWorkout(w) {
        set((s) => ({ workouts: s.workouts.map((x) => (x.id === w.id ? w : x)) }));
      },
      deleteWorkout(wid) {
        set((s) => ({ workouts: s.workouts.filter((x) => x.id !== wid) }));
      },
      restoreWorkout(w) {
        set((s) => ({ workouts: [...s.workouts.filter((x) => x.id !== w.id), w] }));
      },
      saveMeal(m) {
        set((s) => ({ savedMeals: [...s.savedMeals, { ...m, id: id() }] }));
      },
      deleteMeal(mid) {
        set((s) => ({ savedMeals: s.savedMeals.filter((x) => x.id !== mid) }));
      },
      changePlan(goal, targets) {
        const from = nextMonday();
        set((s) => ({
          profile: { ...s.profile!, plans: withPlan(s.profile!.plans, from, goal, targets) },
          members: s.members.map((m) => (m.uid === ME ? { ...m, goals: { ...m.goals, [from]: goal } } : m)),
        }));
      },
      setMacroTargets(m) {
        set((s) => ({ profile: { ...s.profile!, macroTargets: m } }));
      },
      setDisplayName(name) {
        set((s) => ({
          profile: { ...s.profile!, displayName: name },
          members: s.members.map((m) => (m.uid === ME ? { ...m, name } : m)),
        }));
      },
      setRestDays(week, days) {
        set((s) => {
          const exists = s.scores.some((x) => x.uid === ME && x.week === week);
          return {
            scores: exists
              ? s.scores.map((x) => (x.uid === ME && x.week === week ? { ...x, restDays: days } : x))
              : [...s.scores, { uid: ME, week, goal: 'balanced', goalFrom: week, days: {}, restDays: days }],
          };
        });
      },
      async saveDaily(date, source, stats) {
        set((s) => ({
          daily: [...s.daily.filter((d) => d.date !== date), { ...(s.daily.find((d) => d.date === date) ?? {}), ...stats, date, source }],
        }));
      },
      setHasWatch(v) {
        set((s) => ({
          profile: { ...s.profile!, hasWatch: v },
          members: s.members.map((m) => (m.uid === ME ? { ...m, watch: v } : m)),
        }));
      },
      setMaxHr(bpm) {
        set((s) => ({ profile: { ...s.profile!, maxHr: bpm } }));
      },
      writeFitnessDay(date, day) {
        const week = mondayOf(date);
        set((s) => {
          const exists = s.fitness.some((x) => x.uid === ME && x.week === week);
          return {
            fitness: exists
              ? s.fitness.map((x) => (x.uid === ME && x.week === week ? { ...x, days: { ...x.days, [date]: day } } : x))
              : [...s.fitness, { uid: ME, week, days: { [date]: day } }],
          };
        });
      },
      writeDayPoints(date, points, goal, goalFrom, watch) {
        const week = mondayOf(date);
        set((s) => {
          const exists = s.scores.some((x) => x.uid === ME && x.week === week);
          return {
            scores: exists
              ? s.scores.map((x) => (x.uid === ME && x.week === week ? { ...x, watch, days: { ...x.days, [date]: points } } : x))
              : [...s.scores, { uid: ME, week, goal, goalFrom, days: { [date]: points }, restDays: [], watch }],
          };
        });
      },
      sendMessage(text) {
        const t = text.trim();
        if (t) set((s) => ({ messages: [...s.messages, { id: id(), uid: ME, text: t, createdAt: Date.now() }] }));
      },
      async startSeason() {},
      async removeMember(uid) {
        set((s) => ({
          league: s.league && { ...s.league, memberUids: s.league.memberUids.filter((x) => x !== uid) },
          members: s.members.map((m) => (m.uid === uid ? { ...m, removedFrom: currentMonday() } : m)),
        }));
      },
      async exportData() {
        const s = ref.current;
        return { note: 'Demo data', profile: s.profile, foods: s.foods, workouts: s.workouts, savedMeals: s.savedMeals };
      },
      async deleteAccount() {
        onExit();
      },
      clearLostLeague() {},
    }),
    [onExit],
  );

  useScoreSync(state, actions);
  useFitnessSync(state, actions);

  return <AppContext.Provider value={{ state, actions }}>{children}</AppContext.Provider>;
}
