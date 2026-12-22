import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  GoogleAuthProvider,
  getRedirectResult,
  onAuthStateChanged,
  reauthenticateWithPopup,
  signInWithPopup,
  signInWithRedirect,
  signOut as fbSignOut,
  deleteUser,
} from 'firebase/auth';
import {
  arrayRemove,
  arrayUnion,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  waitForPendingWrites,
  where,
  writeBatch,
  type DocumentData,
} from 'firebase/firestore';
import { roundRobin, shuffle } from '../lib/league';
import { addDays, currentMonday, mondayOf, nextMonday, torontoDate } from '../lib/time';
import { AppContext } from './AppContext';
import { getFirebase } from './firebase';
import { LOG_WINDOW_DAYS } from './derived';
import { memberGoalFor, planFor, withPlan } from './plan';
import type { Actions, AppState, ChatMessage, FitnessWeekDoc, FoodEntry, League, Member, ScoreWeekDoc, UserProfile, WorkoutEntry } from './types';
import type { DailyStats } from '../lib/fitness';
import { useFitnessSync } from './useFitnessSync';
import { useScoreSync } from './useScoreSync';
import { newInviteCode } from './util';

const initial: AppState = {
  mode: 'firebase',
  booting: true,
  authUser: null,
  profile: undefined,
  league: null,
  leagueLost: false,
  members: [],
  scores: [],
  messages: [],
  foods: [],
  workouts: [],
  savedMeals: [],
  daily: [],
  fitness: [],
  synced: false,
  online: typeof navigator === 'undefined' ? true : navigator.onLine,
};

function isStandalone(): boolean {
  return (
    window.matchMedia?.('(display-mode: standalone)').matches ||
    (navigator as unknown as { standalone?: boolean }).standalone === true
  );
}

/** Strips undefined fields (Firestore refuses them). */
function clean<T extends object>(o: T): T {
  return Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as T;
}

export function FirebaseProvider({ children }: { children: ReactNode }) {
  const { auth, db } = useMemo(() => getFirebase(), []);
  const [state, setState] = useState<AppState>(initial);
  const stateRef = useRef(state);
  stateRef.current = state;
  const patch = (p: Partial<AppState>) => setState((s) => ({ ...s, ...p }));
  const syncedParts = useRef(new Set<string>());

  // ------------------------------------------------------------ auth
  useEffect(() => {
    getRedirectResult(auth).catch((e) => console.warn('Sign-in redirect failed', e));
    return onAuthStateChanged(auth, (u) => {
      syncedParts.current.clear();
      setState({
        ...initial,
        booting: false,
        authUser: u ? { uid: u.uid, displayName: u.displayName, photoURL: u.photoURL } : null,
        profile: u ? undefined : null,
      });
    });
  }, [auth]);

  useEffect(() => {
    const on = () => patch({ online: true });
    const off = () => patch({ online: false });
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    return () => {
      window.removeEventListener('online', on);
      window.removeEventListener('offline', off);
    };
  }, []);

  const uid = state.authUser?.uid;
  const leagueId = state.profile?.leagueId ?? null;
  const [leagueAttempt, setLeagueAttempt] = useState(0);
  const leagueRetries = useRef(0);
  useEffect(() => {
    leagueRetries.current = 0;
  }, [leagueId]);

  const markSynced = (part: string, fromCache: boolean) => {
    if (fromCache) return;
    syncedParts.current.add(part);
    const needed = ['foods', 'workouts', ...(leagueIdRef.current ? ['scores'] : [])];
    if (needed.every((p) => syncedParts.current.has(p)) && !stateRef.current.synced) patch({ synced: true });
  };
  const leagueIdRef = useRef(leagueId);
  leagueIdRef.current = leagueId;

  // --------------------------------------------------- private data
  useEffect(() => {
    if (!uid) return;
    const since = addDays(torontoDate(), -LOG_WINDOW_DAYS);
    const unsubs = [
      onSnapshot(doc(db, 'users', uid), (snap) => {
        patch({ profile: snap.exists() ? (snap.data() as UserProfile) : null });
      }),
      onSnapshot(
        query(collection(db, 'users', uid, 'foods'), where('date', '>=', since)),
        { includeMetadataChanges: true },
        (snap) => {
          patch({ foods: snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<FoodEntry, 'id'>) })) });
          markSynced('foods', snap.metadata.fromCache);
        },
      ),
      onSnapshot(
        query(collection(db, 'users', uid, 'workouts'), where('date', '>=', since)),
        { includeMetadataChanges: true },
        (snap) => {
          patch({ workouts: snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<WorkoutEntry, 'id'>) })) });
          markSynced('workouts', snap.metadata.fromCache);
        },
      ),
      onSnapshot(query(collection(db, 'users', uid, 'daily'), where('date', '>=', since)), (snap) => {
        patch({ daily: snap.docs.map((d) => d.data() as DailyStats) });
      }),
      onSnapshot(collection(db, 'users', uid, 'savedMeals'), (snap) => {
        patch({ savedMeals: snap.docs.map((d) => ({ id: d.id, ...(d.data() as DocumentData) })) as AppState['savedMeals'] });
      }),
    ];
    return () => unsubs.forEach((u) => u());
  }, [uid, db]);

  // ---------------------------------------------------- league data
  useEffect(() => {
    if (!uid || !leagueId) {
      patch({ league: null, members: [], scores: [], messages: [], fitness: [] });
      return;
    }
    // Right after creating or joining, listeners can reach the server before the
    // join itself has saved and get refused. Wait for our writes, retry, and only
    // then decide we really aren't in the league.
    let handled = false;
    const lost = (e: { code?: string }) => {
      if (e.code !== 'permission-denied' || handled) return;
      handled = true;
      waitForPendingWrites(db)
        .catch(() => undefined)
        .then(() => {
          if (leagueRetries.current < 3) {
            leagueRetries.current++;
            setTimeout(() => setLeagueAttempt((n) => n + 1), 400 * leagueRetries.current);
          } else patch({ leagueLost: true, league: null });
        });
    };
    const unsubs = [
      onSnapshot(
        doc(db, 'leagues', leagueId),
        { includeMetadataChanges: true },
        (snap) => {
          const settled = !snap.metadata.fromCache && !snap.metadata.hasPendingWrites;
          if (!snap.exists()) return settled ? patch({ leagueLost: true, league: null }) : undefined;
          const l = { id: snap.id, ...(snap.data() as Omit<League, 'id'>) };
          if (!l.memberUids?.includes(uid)) return settled ? patch({ leagueLost: true, league: null }) : undefined;
          leagueRetries.current = 0;
          patch({ league: l, leagueLost: false });
        },
        lost,
      ),
      onSnapshot(
        collection(db, 'leagues', leagueId, 'members'),
        (snap) => patch({ members: snap.docs.map((d) => d.data() as Member) }),
        lost,
      ),
      onSnapshot(
        collection(db, 'leagues', leagueId, 'scores'),
        { includeMetadataChanges: true },
        (snap) => {
          patch({
            scores: snap.docs.map((d) => {
              const x = d.data() as ScoreWeekDoc;
              return { ...x, days: x.days ?? {}, restDays: x.restDays ?? [] };
            }),
          });
          markSynced('scores', snap.metadata.fromCache);
        },
        lost,
      ),
      onSnapshot(
        query(collection(db, 'leagues', leagueId, 'fitness'), where('week', '>=', addDays(currentMonday(), -7))),
        (snap) =>
          patch({
            fitness: snap.docs.map((d) => {
              const x = d.data() as FitnessWeekDoc;
              return { uid: x.uid, week: x.week, days: x.days ?? {} };
            }),
          }),
        () => undefined,
      ),
      onSnapshot(
        query(collection(db, 'leagues', leagueId, 'messages'), orderBy('createdAt', 'desc'), limit(100)),
        (snap) =>
          patch({
            messages: snap.docs
              .map((d) => {
                const x = d.data({ serverTimestamps: 'estimate' });
                return { id: d.id, uid: x.uid, text: x.text, createdAt: x.createdAt?.toMillis?.() ?? Date.now() } as ChatMessage;
              })
              .reverse(),
          }),
        lost,
      ),
    ];
    return () => unsubs.forEach((u) => u());
  }, [uid, leagueId, db, leagueAttempt]);

  // -------------------------------------------------------- actions
  const actions = useMemo<Actions>(() => {
    const me = () => {
      const u = auth.currentUser;
      if (!u) throw new Error('Not signed in');
      return u.uid;
    };
    const lid = () => stateRef.current.profile?.leagueId ?? null;
    const userRef = () => doc(db, 'users', me());
    const swallow = (p: Promise<unknown>) => p.catch((e) => console.warn('Write failed', e));

    const memberDoc = (name: string) => {
      const profile = stateRef.current.profile;
      const monday = currentMonday();
      const plan = planFor(profile, monday);
      return {
        uid: me(),
        name,
        photoURL: auth.currentUser?.photoURL ?? null,
        goals: { [plan?.from && plan.from <= monday ? plan.from : monday]: plan?.goal ?? 'balanced' },
        watch: profile?.hasWatch === true,
        joinedAt: Date.now(),
      };
    };

    // After joining, copy a goal change that is waiting for next Monday.
    const publishPendingGoal = async (leagueIdValue: string) => {
      const profile = stateRef.current.profile;
      const next = (profile?.plans ?? []).find((p) => p.from > currentMonday());
      if (next) {
        await updateDoc(doc(db, 'leagues', leagueIdValue, 'members', me()), {
          [`goals.${next.from}`]: next.goal,
          goalChangeFrom: next.from,
        });
      }
    };

    return {
      async signIn() {
        const provider = new GoogleAuthProvider();
        provider.setCustomParameters({ prompt: 'select_account' });
        if (isStandalone()) return signInWithRedirect(auth, provider);
        try {
          await signInWithPopup(auth, provider);
        } catch (e) {
          const code = (e as { code?: string }).code ?? '';
          if (code.includes('popup-blocked') || code.includes('operation-not-supported') || code.includes('web-storage')) {
            await signInWithRedirect(auth, provider);
          } else if (!code.includes('popup-closed') && !code.includes('cancelled-popup')) throw e;
        }
      },

      async signOut() {
        await fbSignOut(auth);
      },

      async saveProfile({ displayName, goal, targets, hasWatch }) {
        const existing = stateRef.current.profile;
        const from = existing?.plans?.length ? nextMonday() : currentMonday();
        const plans = withPlan(existing?.plans ?? [], from, goal, targets);
        await setDoc(
          userRef(),
          clean({
            displayName,
            photoURL: auth.currentUser?.photoURL ?? null,
            plans,
            leagueId: existing?.leagueId ?? null,
            ...(hasWatch !== undefined ? { hasWatch } : {}),
          }),
          { merge: true },
        );
      },

      async createLeague(name) {
        const uidValue = me();
        const code = newInviteCode();
        const leagueRef = doc(collection(db, 'leagues'));
        const b = writeBatch(db);
        b.set(leagueRef, { name: name.trim().slice(0, 40), adminUid: uidValue, memberUids: [uidValue], status: 'setup', inviteCode: code, createdAt: Date.now() });
        b.set(doc(db, 'inviteCodes', code), { leagueId: leagueRef.id, createdBy: uidValue });
        b.set(doc(db, 'leagues', leagueRef.id, 'members', uidValue), { ...memberDoc(stateRef.current.profile?.displayName ?? 'Player'), joinedWith: code });
        b.set(userRef(), { leagueId: leagueRef.id }, { merge: true });
        await b.commit();
        await publishPendingGoal(leagueRef.id).catch(() => undefined);
      },

      async joinLeague(rawCode) {
        const code = rawCode.toUpperCase().replace(/[^A-Z0-9]/g, '');
        const codeSnap = await getDoc(doc(db, 'inviteCodes', code));
        if (!codeSnap.exists()) throw new Error("That code didn't work. Check it and try again.");
        const leagueIdValue = codeSnap.data().leagueId as string;
        const b = writeBatch(db);
        b.update(doc(db, 'leagues', leagueIdValue), { memberUids: arrayUnion(me()) });
        b.set(doc(db, 'leagues', leagueIdValue, 'members', me()), { ...memberDoc(stateRef.current.profile?.displayName ?? 'Player'), joinedWith: code });
        b.set(userRef(), { leagueId: leagueIdValue }, { merge: true });
        try {
          await b.commit();
        } catch {
          throw new Error("Couldn't join. The league may be full (12 max) or its season has already started.");
        }
        await publishPendingGoal(leagueIdValue).catch(() => undefined);
      },

      addFood(f) {
        const ref = doc(collection(db, 'users', me(), 'foods'));
        swallow(setDoc(ref, clean({ ...f, createdAt: Date.now() })));
        return ref.id;
      },
      updateFood({ id, ...f }) {
        swallow(setDoc(doc(db, 'users', me(), 'foods', id), clean(f)));
      },
      deleteFood(id) {
        swallow(deleteDoc(doc(db, 'users', me(), 'foods', id)));
      },
      restoreFood({ id, ...f }) {
        swallow(setDoc(doc(db, 'users', me(), 'foods', id), clean(f)));
      },
      addWorkout(w) {
        const ref = doc(collection(db, 'users', me(), 'workouts'));
        swallow(setDoc(ref, clean({ ...w, createdAt: Date.now() })));
        return ref.id;
      },
      updateWorkout({ id, ...w }) {
        swallow(setDoc(doc(db, 'users', me(), 'workouts', id), clean(w)));
      },
      deleteWorkout(id) {
        swallow(deleteDoc(doc(db, 'users', me(), 'workouts', id)));
      },
      restoreWorkout({ id, ...w }) {
        swallow(setDoc(doc(db, 'users', me(), 'workouts', id), clean(w)));
      },
      saveMeal(m) {
        swallow(setDoc(doc(collection(db, 'users', me(), 'savedMeals')), clean(m)));
      },
      deleteMeal(id) {
        swallow(deleteDoc(doc(db, 'users', me(), 'savedMeals', id)));
      },

      changePlan(goal, targets) {
        const from = nextMonday();
        const plans = withPlan(stateRef.current.profile?.plans ?? [], from, goal, targets);
        swallow(setDoc(userRef(), { plans }, { merge: true }));
        const l = lid();
        if (!l) return;
        swallow(updateDoc(doc(db, 'leagues', l, 'members', me()), { [`goals.${from}`]: goal, goalChangeFrom: from }));
        const nextDoc = stateRef.current.scores.find((s) => s.uid === me() && s.week === from);
        if (nextDoc) swallow(updateDoc(doc(db, 'leagues', l, 'scores', `${me()}_${from}`), { goal, goalFrom: from }));
      },

      setMacroTargets(m) {
        swallow(setDoc(userRef(), { macroTargets: clean(m) }, { merge: true }));
      },

      setDisplayName(name) {
        const n = name.trim().slice(0, 40);
        if (!n) return;
        swallow(setDoc(userRef(), { displayName: n }, { merge: true }));
        const l = lid();
        if (l) swallow(updateDoc(doc(db, 'leagues', l, 'members', me()), { name: n }));
      },

      setRestDays(week, days) {
        const l = lid();
        if (!l) return;
        const s = stateRef.current;
        const memberMe = s.members.find((m) => m.uid === me());
        const g = memberGoalFor(memberMe, week);
        if (!g) return;
        swallow(
          setDoc(
            doc(db, 'leagues', l, 'scores', `${me()}_${week}`),
            { uid: me(), week, goal: g.goal, goalFrom: g.from, restDays: days, days: {} },
            { merge: true },
          ),
        );
      },

      async saveDaily(date, source, stats) {
        await setDoc(doc(db, 'users', me(), 'daily', date), { ...clean(stats), date, source, updatedAt: Date.now() }, { merge: true });
      },

      setHasWatch(v) {
        swallow(setDoc(userRef(), { hasWatch: v }, { merge: true }));
        const l = lid();
        if (l) swallow(updateDoc(doc(db, 'leagues', l, 'members', me()), { watch: v }));
      },

      setMaxHr(bpm) {
        swallow(setDoc(userRef(), { maxHr: bpm && bpm >= 120 && bpm <= 230 ? Math.round(bpm) : null }, { merge: true }));
      },

      writeFitnessDay(date, day) {
        const l = lid();
        if (!l) return;
        const week = mondayOf(date);
        swallow(
          setDoc(
            doc(db, 'leagues', l, 'fitness', `${me()}_${week}`),
            { uid: me(), week, lastDate: date, days: { [date]: day }, updatedAt: Date.now() },
            { merge: true },
          ),
        );
      },

      writeDayPoints(date, points, goal, goalFrom, watch) {
        const l = lid();
        if (!l) return;
        const week = mondayOf(date);
        const ref = doc(db, 'leagues', l, 'scores', `${me()}_${week}`);
        const base = { uid: me(), week, goal, goalFrom, lastDate: date };
        swallow(
          setDoc(ref, { ...base, watch, days: { [date]: points } }, { merge: true }).catch(() => {
            // Security rules from before watch points refuse the new fields: save the rest anyway.
            const { wat: _wat, ...rest } = points;
            void _wat;
            return setDoc(ref, { ...base, days: { [date]: rest } }, { merge: true });
          }),
        );
      },

      sendMessage(text) {
        const l = lid();
        const t = text.trim().slice(0, 500);
        if (!l || !t) return;
        swallow(setDoc(doc(collection(db, 'leagues', l, 'messages')), { uid: me(), text: t, createdAt: serverTimestamp() }));
      },

      async startSeason(startMonday, weeks) {
        const l = stateRef.current.league;
        if (!l) return;
        const schedule = roundRobin(shuffle(l.memberUids), startMonday, weeks);
        await updateDoc(doc(db, 'leagues', l.id), { status: 'active', seasonStart: startMonday, weeks, schedule });
      },

      async removeMember(target) {
        const l = stateRef.current.league;
        if (!l) return;
        const b = writeBatch(db);
        b.update(doc(db, 'leagues', l.id), { memberUids: arrayRemove(target) });
        if (l.status === 'setup') b.delete(doc(db, 'leagues', l.id, 'members', target));
        else b.update(doc(db, 'leagues', l.id, 'members', target), { removedFrom: currentMonday() });
        await b.commit();
      },

      async exportData() {
        const u = me();
        const all = async (name: string) =>
          (await getDocs(collection(db, 'users', u, name))).docs.map((d) => ({ id: d.id, ...d.data() }));
        const s = stateRef.current;
        return {
          exportedAt: new Date().toISOString(),
          profile: s.profile,
          foods: await all('foods'),
          workouts: await all('workouts'),
          savedMeals: await all('savedMeals'),
          dailyStats: await all('daily'),
          // The Strava connection, without its private access tokens.
          watchSync: (await all('integrations')).map((c) => {
            const { accessToken: _a, refreshToken: _r, ...rest } = c as Record<string, unknown>;
            void _a;
            void _r;
            return rest;
          }),
          leaguePoints: s.scores.filter((x) => x.uid === u),
          chatMessages: s.messages.filter((m) => m.uid === u),
        };
      },

      async deleteAccount() {
        const user = auth.currentUser;
        if (!user) return;
        const u = user.uid;
        const s = stateRef.current;
        // 1. Leave the league. Past points stay (as numbers only) so friends' records don't change.
        //    Shared fitness numbers are removed.
        if (s.league) {
          const l = s.league;
          try {
            const mine = await getDocs(query(collection(db, 'leagues', l.id, 'fitness'), where('uid', '==', u)));
            await Promise.all(mine.docs.map((d) => deleteDoc(d.ref)));
          } catch {
            /* best effort */
          }
          const others = l.memberUids.filter((x) => x !== u);
          const b = writeBatch(db);
          if (l.status === 'setup') b.delete(doc(db, 'leagues', l.id, 'members', u));
          else b.update(doc(db, 'leagues', l.id, 'members', u), { name: 'Former player', photoURL: null, removedFrom: currentMonday() });
          const leagueUpdate: Record<string, unknown> = { memberUids: arrayRemove(u) };
          if (l.adminUid === u && others.length) leagueUpdate.adminUid = others[0];
          b.update(doc(db, 'leagues', l.id), leagueUpdate);
          if (l.adminUid === u && !others.length) b.delete(doc(db, 'inviteCodes', l.inviteCode));
          await b.commit();
        }
        // 2. Disconnect Strava (best effort), then delete every private document.
        try {
          const strava = await getDoc(doc(db, 'users', u, 'integrations', 'strava'));
          const token = strava.exists() ? (strava.data().accessToken as string) : '';
          if (token) {
            await fetch('/.netlify/functions/strava', {
              method: 'POST',
              headers: { 'content-type': 'application/json' },
              body: JSON.stringify({ action: 'deauthorize', accessToken: token }),
            });
          }
        } catch {
          /* The player can also remove the app in Strava's settings. */
        }
        try {
          const fitbit = await getDoc(doc(db, 'users', u, 'integrations', 'fitbit'));
          const token = fitbit.exists() ? (fitbit.data().refreshToken as string) : '';
          if (token) {
            await fetch('/.netlify/functions/fitbit', {
              method: 'POST',
              headers: { 'content-type': 'application/json' },
              body: JSON.stringify({ action: 'revoke', token }),
            });
          }
        } catch {
          /* The player can also remove the app in Fitbit's settings. */
        }
        for (const name of ['foods', 'workouts', 'savedMeals', 'daily', 'integrations']) {
          const snap = await getDocs(collection(db, 'users', u, name));
          for (let i = 0; i < snap.docs.length; i += 400) {
            const b = writeBatch(db);
            snap.docs.slice(i, i + 400).forEach((d) => b.delete(d.ref));
            await b.commit();
          }
        }
        await deleteDoc(doc(db, 'users', u));
        // 3. Delete the sign-in account itself.
        try {
          await deleteUser(user);
        } catch (e) {
          if ((e as { code?: string }).code === 'auth/requires-recent-login') {
            await reauthenticateWithPopup(user, new GoogleAuthProvider());
            await deleteUser(user);
          } else throw e;
        }
      },

      clearLostLeague() {
        swallow(setDoc(userRef(), { leagueId: null }, { merge: true }));
        patch({ leagueLost: false });
      },
    };
  }, [auth, db]);

  useScoreSync(state, actions);
  useFitnessSync(state, actions);

  return <AppContext.Provider value={{ state, actions }}>{children}</AppContext.Provider>;
}
