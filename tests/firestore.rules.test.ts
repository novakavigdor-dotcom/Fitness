/**
 * Security rules tests. Run with: npm run test:rules
 * (starts the Firestore emulator, runs these tests, stops it).
 */
import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest';
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import {
  arrayRemove,
  arrayUnion,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
  type Firestore,
} from 'firebase/firestore';
import { addDays, currentMonday, isLocked, mondayOf, nextMonday, torontoDate } from '../src/lib/time';

let env: RulesTestEnvironment;

const LID = 'league1';
const CODE = 'ABCDEFGH23';
const TODAY = torontoDate();
const MONDAY = currentMonday();
const NEXT_MONDAY = nextMonday();
const OLD_MONDAY = addDays(MONDAY, -7);

const db = (uid: string): Firestore => env.authenticatedContext(uid).firestore() as unknown as Firestore;
const anon = (): Firestore => env.unauthenticatedContext().firestore() as unknown as Firestore;
const pts = (p: Partial<Record<'cal' | 'pro' | 'str' | 'car' | 'bon' | 'wat', number>> = {}) => ({
  cal: 0, pro: 0, str: 0, car: 0, bon: 0, ...p,
});

async function seed(opts: { status?: 'setup' | 'active'; members?: string[] } = {}) {
  const members = opts.members ?? ['alice', 'bob'];
  await env.withSecurityRulesDisabled(async (ctx) => {
    const fs = ctx.firestore();
    await setDoc(doc(fs, 'leagues', LID), {
      name: 'Test League',
      adminUid: 'alice',
      memberUids: members,
      status: opts.status ?? 'setup',
      inviteCode: CODE,
      createdAt: 1,
    });
    await setDoc(doc(fs, 'inviteCodes', CODE), { leagueId: LID, createdBy: 'alice' });
    for (const uid of members) {
      await setDoc(doc(fs, 'leagues', LID, 'members', uid), {
        uid,
        name: uid,
        photoURL: null,
        goals: { [OLD_MONDAY]: 'balanced' },
        joinedWith: CODE,
        joinedAt: 1,
      });
    }
    await setDoc(doc(fs, 'users', 'alice'), { displayName: 'Alice', leagueId: LID });
    await setDoc(doc(fs, 'users', 'alice', 'foods', 'f1'), { date: TODAY, name: 'Oats', cal: 400, protein: 20, createdAt: 1 });
  });
}

function scoreDoc(uid: string, week: string, date: string | null, p = pts(), extra: Record<string, unknown> = {}) {
  return {
    uid,
    week,
    goal: 'balanced',
    goalFrom: OLD_MONDAY,
    days: date ? { [date]: p } : {},
    ...(date ? { lastDate: date } : {}),
    ...extra,
  };
}

beforeAll(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-lockedin',
    firestore: { rules: readFileSync('firestore.rules', 'utf8'), host: '127.0.0.1', port: 8080 },
  });
});
afterAll(async () => env?.cleanup());
beforeEach(async () => {
  await env.clearFirestore();
  await seed();
});

describe('private data', () => {
  it('a user can read and write their own food', async () => {
    const alice = db('alice');
    await assertSucceeds(getDoc(doc(alice, 'users', 'alice', 'foods', 'f1')));
    await assertSucceeds(
      setDoc(doc(alice, 'users', 'alice', 'foods', 'f2'), { date: TODAY, name: 'Eggs', cal: 300, protein: 25, createdAt: 2 }),
    );
  });

  it("another user CANNOT read someone else's food", async () => {
    const bob = db('bob');
    await assertFails(getDoc(doc(bob, 'users', 'alice', 'foods', 'f1')));
    await assertFails(getDocs(collection(bob, 'users', 'alice', 'foods')));
    await assertFails(getDoc(doc(bob, 'users', 'alice')));
    await assertFails(getDocs(collection(bob, 'users', 'alice', 'workouts')));
    await assertFails(getDocs(collection(bob, 'users', 'alice', 'savedMeals')));
  });

  it("another user cannot write or delete someone else's food", async () => {
    const bob = db('bob');
    await assertFails(setDoc(doc(bob, 'users', 'alice', 'foods', 'x'), { date: TODAY, name: 'Hack', cal: 1, protein: 1, createdAt: 1 }));
    await assertFails(deleteDoc(doc(bob, 'users', 'alice', 'foods', 'f1')));
  });

  it('signed-out visitors can read nothing', async () => {
    await assertFails(getDoc(doc(anon(), 'users', 'alice', 'foods', 'f1')));
    await assertFails(getDoc(doc(anon(), 'leagues', LID)));
    await assertFails(getDoc(doc(anon(), 'inviteCodes', CODE)));
  });

  it('food for a locked day or a future day cannot be added', async () => {
    const alice = db('alice');
    const food = (date: string) => ({ date, name: 'x', cal: 100, protein: 5, createdAt: 1 });
    await assertFails(setDoc(doc(alice, 'users', 'alice', 'foods', 'old'), food(addDays(TODAY, -3))));
    await assertFails(setDoc(doc(alice, 'users', 'alice', 'foods', 'future'), food(addDays(TODAY, 1))));
    const yesterday = addDays(TODAY, -1);
    const write = setDoc(doc(alice, 'users', 'alice', 'foods', 'y'), food(yesterday));
    await (isLocked(yesterday) ? assertFails(write) : assertSucceeds(write));
  });

  it('bad food data is refused', async () => {
    const alice = db('alice');
    await assertFails(setDoc(doc(alice, 'users', 'alice', 'foods', 'b1'), { date: TODAY, name: 'x', cal: -5, protein: 0, createdAt: 1 }));
    await assertFails(setDoc(doc(alice, 'users', 'alice', 'foods', 'b2'), { date: TODAY, name: 'x', cal: 5, protein: 0, weight: 80, createdAt: 1 }));
  });
});

describe('watch sync (Strava)', () => {
  const conn = { athleteId: 7, athleteName: 'Al', accessToken: 'a', refreshToken: 'r', expiresAt: 1, seen: ['1'], connectedAt: 1, lastSync: 1 };

  it('a user can save and read their own Strava connection', async () => {
    const alice = db('alice');
    await assertSucceeds(setDoc(doc(alice, 'users', 'alice', 'integrations', 'strava'), conn));
    await assertSucceeds(getDoc(doc(alice, 'users', 'alice', 'integrations', 'strava')));
    await assertSucceeds(deleteDoc(doc(alice, 'users', 'alice', 'integrations', 'strava')));
  });

  it("another user CANNOT read or change someone else's Strava connection", async () => {
    await env.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore() as unknown as Firestore, 'users', 'alice', 'integrations', 'strava'), conn);
    });
    const bob = db('bob');
    await assertFails(getDoc(doc(bob, 'users', 'alice', 'integrations', 'strava')));
    await assertFails(getDocs(collection(bob, 'users', 'alice', 'integrations')));
    await assertFails(setDoc(doc(bob, 'users', 'alice', 'integrations', 'strava'), conn));
    await assertFails(deleteDoc(doc(bob, 'users', 'alice', 'integrations', 'strava')));
    await assertFails(getDoc(doc(anon(), 'users', 'alice', 'integrations', 'strava')));
  });

  it('only the known connection with known fields can be saved', async () => {
    const alice = db('alice');
    await assertFails(setDoc(doc(alice, 'users', 'alice', 'integrations', 'other'), conn));
    await assertFails(setDoc(doc(alice, 'users', 'alice', 'integrations', 'strava'), { ...conn, gps: [43.6, -79.3] }));
    await assertFails(
      setDoc(doc(alice, 'users', 'alice', 'integrations', 'strava'), { ...conn, seen: Array.from({ length: 201 }, (_, i) => String(i)) }),
    );
  });

  it('an imported workout can be saved on an open day, never on a locked day', async () => {
    const alice = db('alice');
    const w = (date: string) => ({ date, type: 'cardio', minutes: 30, effort: 'medium', createdAt: 1, source: 'strava', extId: '123', title: 'Morning Run' });
    await assertSucceeds(setDoc(doc(alice, 'users', 'alice', 'workouts', 'strava_123'), w(TODAY)));
    await assertFails(setDoc(doc(alice, 'users', 'alice', 'workouts', 'strava_old'), w(addDays(TODAY, -3))));
  });

  it('a Fitbit workout can be saved like a Strava one; unknown sources cannot', async () => {
    const alice = db('alice');
    const w = { date: TODAY, type: 'strength', minutes: 45, effort: 'hard', createdAt: 1, source: 'fitbit', extId: '8812345', title: 'Weights', stats: { sport: 'STRENGTH_TRAINING', avgHr: 132, calories: 300 } };
    await assertSucceeds(setDoc(doc(alice, 'users', 'alice', 'workouts', 'fitbit_8812345'), w));
    await assertSucceeds(setDoc(doc(alice, 'users', 'alice', 'integrations', 'fitbit'), { accessToken: 'a', refreshToken: 'r', expiresAt: 1, seen: ['8812345'], maxHrSeen: 171 }));
    await assertFails(setDoc(doc(alice, 'users', 'alice', 'workouts', 'garmin_1'), { ...w, source: 'garmin' }));
    await assertFails(getDoc(doc(db('bob'), 'users', 'alice', 'workouts', 'fitbit_8812345')));
  });

  it('imported workouts cannot carry extra or bad data', async () => {
    const alice = db('alice');
    const base = { date: TODAY, type: 'cardio', minutes: 30, effort: 'medium', createdAt: 1 };
    await assertFails(setDoc(doc(alice, 'users', 'alice', 'workouts', 's1'), { ...base, source: 'garmin' }));
    await assertFails(setDoc(doc(alice, 'users', 'alice', 'workouts', 's2'), { ...base, source: 'strava', title: 'x'.repeat(81) }));
    await assertFails(setDoc(doc(alice, 'users', 'alice', 'workouts', 's3'), { ...base, source: 'strava', heartRate: 150 }));
  });
});

describe('fitness (watch stats)', () => {
  const day = (p: Record<string, number> = {}) => ({ cal: 500, min: 45, km: 5.2, steps: 9000, n: 1, ...p });
  const fit = (uid: string, week: string, date: string, d = day()) => ({ uid, week, days: { [date]: d }, lastDate: date, updatedAt: 1 });
  const fref = (fs: Firestore, uid: string, week: string) => doc(fs, 'leagues', LID, 'fitness', `${uid}_${week}`);
  const daily = { date: TODAY, source: 'apple', steps: 9000, activeCal: 500, restingHr: 58, hrv: 45, sleepMin: 420, updatedAt: 1 };

  it('a player can save and read their own daily stats, and nobody else can', async () => {
    const alice = db('alice');
    await assertSucceeds(setDoc(doc(alice, 'users', 'alice', 'daily', TODAY), daily));
    await assertSucceeds(getDoc(doc(alice, 'users', 'alice', 'daily', TODAY)));
    await assertSucceeds(setDoc(doc(alice, 'users', 'alice', 'daily', TODAY), { ...daily, source: 'screenshot' }));
    await assertFails(setDoc(doc(alice, 'users', 'alice', 'daily', TODAY), { ...daily, source: 'garmin-hack' }));
    const bob = db('bob');
    await assertFails(getDoc(doc(bob, 'users', 'alice', 'daily', TODAY)));
    await assertFails(getDocs(collection(bob, 'users', 'alice', 'daily')));
    await assertFails(setDoc(doc(bob, 'users', 'alice', 'daily', TODAY), daily));
  });

  it('daily stats cannot hold weight, birthday or location, or impossible numbers', async () => {
    const alice = db('alice');
    await assertFails(setDoc(doc(alice, 'users', 'alice', 'daily', TODAY), { ...daily, weight: 80 }));
    await assertFails(setDoc(doc(alice, 'users', 'alice', 'daily', TODAY), { ...daily, lat: 43.6 }));
    await assertFails(setDoc(doc(alice, 'users', 'alice', 'daily', TODAY), { ...daily, birthday: '1990-01-01' }));
    await assertFails(setDoc(doc(alice, 'users', 'alice', 'daily', TODAY), { ...daily, steps: 999999 }));
    await assertFails(setDoc(doc(alice, 'users', 'alice', 'daily', TODAY), { ...daily, date: addDays(TODAY, -1) }));
    await assertFails(setDoc(doc(alice, 'users', 'alice', 'daily', TODAY), { ...daily, source: 'garmin' }));
  });

  it('workout numbers from the watch are allowed, maps and GPS are not', async () => {
    const alice = db('alice');
    const w = { date: TODAY, type: 'cardio', minutes: 30, effort: 'hard', createdAt: 1, source: 'strava', extId: '1', title: 'Run' };
    await assertSucceeds(
      setDoc(doc(alice, 'users', 'alice', 'workouts', 'w1'), { ...w, stats: { sport: 'Run', distanceKm: 5, avgHr: 150, maxHr: 180, calories: 350, avgKmh: 10 } }),
    );
    await assertFails(setDoc(doc(alice, 'users', 'alice', 'workouts', 'w2'), { ...w, stats: { polyline: 'abc' } }));
    await assertFails(setDoc(doc(alice, 'users', 'alice', 'workouts', 'w3'), { ...w, stats: { startLat: 43.6 } }));
    await assertFails(setDoc(doc(alice, 'users', 'alice', 'workouts', 'w4'), { ...w, stats: { calories: 99999 } }));
  });

  it('a Fitbit connection is private to its owner', async () => {
    const alice = db('alice');
    await assertSucceeds(setDoc(doc(alice, 'users', 'alice', 'integrations', 'fitbit'), { accessToken: 'a', refreshToken: 'r', expiresAt: 1 }));
    await assertFails(getDoc(doc(db('bob'), 'users', 'alice', 'integrations', 'fitbit')));
  });

  it("league members can read each other's shared daily fitness", async () => {
    await assertSucceeds(setDoc(fref(db('alice'), 'alice', MONDAY), fit('alice', MONDAY, TODAY)));
    await assertSucceeds(getDoc(fref(db('bob'), 'alice', MONDAY)));
    await assertSucceeds(getDocs(collection(db('bob'), 'leagues', LID, 'fitness')));
  });

  it("outsiders can't read shared fitness, and nobody can write someone else's", async () => {
    await assertSucceeds(setDoc(fref(db('alice'), 'alice', MONDAY), fit('alice', MONDAY, TODAY)));
    await assertFails(getDoc(fref(db('carol'), 'alice', MONDAY)));
    await assertFails(getDoc(fref(anon(), 'alice', MONDAY)));
    await assertFails(setDoc(fref(db('bob'), 'alice', MONDAY), fit('alice', MONDAY, TODAY)));
    await assertFails(setDoc(fref(db('bob'), 'alice', MONDAY), fit('bob', MONDAY, TODAY)));
    await assertFails(setDoc(fref(db('carol'), 'carol', MONDAY), fit('carol', MONDAY, TODAY)));
  });

  it('shared fitness holds only the five numbers, within limits, never heart rate or sleep', async () => {
    const alice = db('alice');
    await assertFails(setDoc(fref(alice, 'alice', MONDAY), fit('alice', MONDAY, TODAY, day({ restingHr: 55 }))));
    await assertFails(setDoc(fref(alice, 'alice', MONDAY), fit('alice', MONDAY, TODAY, day({ sleepMin: 400 }))));
    await assertFails(setDoc(fref(alice, 'alice', MONDAY), fit('alice', MONDAY, TODAY, day({ steps: 300000 }))));
    await assertFails(setDoc(fref(alice, 'alice', MONDAY), fit('alice', MONDAY, TODAY, day({ cal: -5 }))));
    await assertFails(setDoc(fref(alice, 'alice', MONDAY), { ...fit('alice', MONDAY, TODAY), heartRate: 60 }));
  });

  it('shared fitness is written one day at a time, never for a future day or another week', async () => {
    const alice = db('alice');
    await assertFails(setDoc(fref(alice, 'alice', MONDAY), fit('alice', MONDAY, addDays(TODAY, 1))));
    await assertFails(setDoc(fref(alice, 'alice', NEXT_MONDAY), fit('alice', NEXT_MONDAY, TODAY)));
    await assertSucceeds(setDoc(fref(alice, 'alice', MONDAY), fit('alice', MONDAY, TODAY)));
    // two days in one write is refused
    await assertFails(
      setDoc(fref(alice, 'alice', MONDAY), {
        uid: 'alice',
        week: MONDAY,
        days: { [TODAY]: day({ cal: 1 }), [MONDAY === TODAY ? addDays(TODAY, 1) : MONDAY]: day({ cal: 2 }) },
        lastDate: TODAY,
      }),
    );
  });
});

describe('invite codes and leagues', () => {
  it('a code can be looked up but codes and leagues cannot be listed', async () => {
    const carol = db('carol');
    await assertSucceeds(getDoc(doc(carol, 'inviteCodes', CODE)));
    await assertFails(getDocs(collection(carol, 'inviteCodes')));
    await assertFails(getDocs(collection(carol, 'leagues')));
    await assertFails(getDocs(collection(db('alice'), 'leagues')));
  });

  it('non-members cannot read a league or its data', async () => {
    const carol = db('carol');
    await assertFails(getDoc(doc(carol, 'leagues', LID)));
    await assertFails(getDocs(collection(carol, 'leagues', LID, 'members')));
    await assertFails(getDocs(collection(carol, 'leagues', LID, 'scores')));
    await assertFails(getDocs(collection(carol, 'leagues', LID, 'messages')));
  });

  it('members can read league data', async () => {
    const bob = db('bob');
    await assertSucceeds(getDoc(doc(bob, 'leagues', LID)));
    await assertSucceeds(getDocs(collection(bob, 'leagues', LID, 'members')));
    await assertSucceeds(getDocs(collection(bob, 'leagues', LID, 'scores')));
  });

  it('anyone can create a league with a fresh code', async () => {
    const dave = db('dave');
    const b = writeBatch(dave);
    b.set(doc(dave, 'leagues', 'L2'), { name: 'Dave League', adminUid: 'dave', memberUids: ['dave'], status: 'setup', inviteCode: 'ZZZZZZZZ22', createdAt: 1 });
    b.set(doc(dave, 'inviteCodes', 'ZZZZZZZZ22'), { leagueId: 'L2', createdBy: 'dave' });
    b.set(doc(dave, 'leagues', 'L2', 'members', 'dave'), { uid: 'dave', name: 'Dave', photoURL: null, goals: { [MONDAY]: 'build' }, joinedWith: 'ZZZZZZZZ22', joinedAt: 1 });
    await assertSucceeds(b.commit());
  });

  it('a short, guessable code is refused', async () => {
    const dave = db('dave');
    const b = writeBatch(dave);
    b.set(doc(dave, 'leagues', 'L3'), { name: 'x', adminUid: 'dave', memberUids: ['dave'], status: 'setup', inviteCode: 'AAAA', createdAt: 1 });
    b.set(doc(dave, 'inviteCodes', 'AAAA'), { leagueId: 'L3', createdBy: 'dave' });
    await assertFails(b.commit());
  });

  it('you cannot take over an existing code', async () => {
    const dave = db('dave');
    await assertFails(setDoc(doc(dave, 'inviteCodes', CODE), { leagueId: 'mine', createdBy: 'dave' }));
  });

  const join = (uid: string, code: string) => {
    const fs = db(uid);
    const b = writeBatch(fs);
    b.update(doc(fs, 'leagues', LID), { memberUids: arrayUnion(uid) });
    b.set(doc(fs, 'leagues', LID, 'members', uid), { uid, name: uid, photoURL: null, goals: { [MONDAY]: 'lose' }, joinedWith: code, joinedAt: 1 });
    return b.commit();
  };

  it('joining with the right code works', async () => {
    await assertSucceeds(join('carol', CODE));
  });

  it('joining with a wrong code fails', async () => {
    await assertFails(join('carol', 'WRONGCODE2'));
  });

  it('you cannot add someone else to a league', async () => {
    const carol = db('carol');
    await assertFails(updateDoc(doc(carol, 'leagues', LID), { memberUids: arrayUnion('mallory') }));
  });

  it('a league is capped at 12 players', async () => {
    await env.clearFirestore();
    await seed({ members: Array.from({ length: 12 }, (_, i) => (i === 0 ? 'alice' : `p${i}`)) });
    await assertFails(join('carol', CODE));
  });

  it('nobody can join after the season starts', async () => {
    await env.clearFirestore();
    await seed({ status: 'active' });
    await assertFails(join('carol', CODE));
  });
});

describe('admin powers', () => {
  it('only the admin can remove a member', async () => {
    await assertFails(updateDoc(doc(db('bob'), 'leagues', LID), { memberUids: arrayRemove('alice') }));
    await assertSucceeds(updateDoc(doc(db('alice'), 'leagues', LID), { memberUids: arrayRemove('bob') }));
  });

  it('only the admin can start the season', async () => {
    const start = { status: 'active', seasonStart: NEXT_MONDAY, weeks: 1, schedule: { [NEXT_MONDAY]: [{ a: 'alice', b: 'bob' }] } };
    await assertFails(updateDoc(doc(db('bob'), 'leagues', LID), start));
    await assertSucceeds(updateDoc(doc(db('alice'), 'leagues', LID), start));
  });

  it('the season start must be a Monday and the schedule cannot be rewritten later', async () => {
    const tuesday = addDays(NEXT_MONDAY, 1);
    await assertFails(updateDoc(doc(db('alice'), 'leagues', LID), { status: 'active', seasonStart: tuesday, weeks: 1, schedule: {} }));
    await assertSucceeds(updateDoc(doc(db('alice'), 'leagues', LID), { status: 'active', seasonStart: NEXT_MONDAY, weeks: 1, schedule: {} }));
    await assertFails(updateDoc(doc(db('alice'), 'leagues', LID), { schedule: { [NEXT_MONDAY]: [] } }));
  });

  it('the admin cannot add people directly', async () => {
    await assertFails(updateDoc(doc(db('alice'), 'leagues', LID), { memberUids: arrayUnion('mallory') }));
  });

  it("a member cannot make themselves admin", async () => {
    await assertFails(updateDoc(doc(db('bob'), 'leagues', LID), { adminUid: 'bob' }));
  });

  it('only the admin can mark another member as removed', async () => {
    await assertFails(updateDoc(doc(db('bob'), 'leagues', LID, 'members', 'alice'), { removedFrom: MONDAY }));
    await assertSucceeds(updateDoc(doc(db('alice'), 'leagues', LID, 'members', 'bob'), { removedFrom: MONDAY }));
  });
});

describe('scores', () => {
  const ref = (fs: Firestore, uid: string, week: string) => doc(fs, 'leagues', LID, 'scores', `${uid}_${week}`);

  it("a player can write their own points for today", async () => {
    const alice = db('alice');
    await assertSucceeds(setDoc(ref(alice, 'alice', MONDAY), scoreDoc('alice', MONDAY, TODAY, pts({ cal: 26, pro: 13.37, bon: 11 }))));
  });

  it("a player cannot write someone else's points", async () => {
    const bob = db('bob');
    await assertFails(setDoc(ref(bob, 'alice', MONDAY), scoreDoc('alice', MONDAY, TODAY, pts({ cal: 1 }))));
    await assertFails(setDoc(ref(bob, 'alice', MONDAY), scoreDoc('bob', MONDAY, TODAY, pts({ cal: 1 }))));
  });

  it('non-members cannot write points', async () => {
    await assertFails(setDoc(ref(db('carol'), 'carol', MONDAY), scoreDoc('carol', MONDAY, TODAY)));
  });

  it('points cannot go over a category max', async () => {
    const alice = db('alice');
    await assertFails(setDoc(ref(alice, 'alice', MONDAY), scoreDoc('alice', MONDAY, TODAY, pts({ cal: 38 }))));
    await assertFails(setDoc(ref(alice, 'alice', MONDAY), scoreDoc('alice', MONDAY, TODAY, pts({ bon: 12 }))));
    await assertFails(setDoc(ref(alice, 'alice', MONDAY), scoreDoc('alice', MONDAY, TODAY, pts({ str: -1 }))));
  });

  it('watch points: one combined number, at most 66, never the sleep behind it', async () => {
    const alice = db('alice');
    const w = (p: ReturnType<typeof pts>) => scoreDoc('alice', MONDAY, TODAY, p, { watch: true });
    await assertFails(setDoc(ref(alice, 'alice', MONDAY), w(pts({ wat: 67 }))));
    await assertFails(setDoc(ref(alice, 'alice', MONDAY), w({ ...pts({ wat: 5 }), sleep: 5 } as ReturnType<typeof pts>)));
    await assertSucceeds(setDoc(ref(alice, 'alice', MONDAY), w(pts({ wat: 66 }))));
  });

  it('no watch can become yes during the week, but not after it ended', async () => {
    const alice = db('alice');
    await assertSucceeds(setDoc(ref(alice, 'alice', MONDAY), scoreDoc('alice', MONDAY, TODAY, pts(), { watch: false })));
    await assertSucceeds(setDoc(ref(alice, 'alice', MONDAY), { watch: true, days: { [TODAY]: pts({ wat: 30 }) }, lastDate: TODAY }, { merge: true }));
    await env.withSecurityRulesDisabled(async (c) => {
      await setDoc(ref(c.firestore() as unknown as Firestore, 'alice', OLD_MONDAY), scoreDoc('alice', OLD_MONDAY, null, pts(), { watch: false }));
    });
    await assertFails(setDoc(ref(alice, 'alice', OLD_MONDAY), { watch: true }, { merge: true }));
  });

  it('wearing a watch is locked in once saved for the week', async () => {
    const alice = db('alice');
    await assertFails(setDoc(ref(alice, 'alice', MONDAY), scoreDoc('alice', MONDAY, TODAY, pts(), { watch: 'yes' })));
    await assertSucceeds(setDoc(ref(alice, 'alice', MONDAY), scoreDoc('alice', MONDAY, TODAY, pts())));
    await assertSucceeds(setDoc(ref(alice, 'alice', MONDAY), { watch: true }, { merge: true }));
    await assertFails(setDoc(ref(alice, 'alice', MONDAY), { watch: false }, { merge: true }));
  });

  it('switching goal does not raise the caps (strength stays at most 32)', async () => {
    const alice = db('alice');
    await assertFails(
      setDoc(ref(alice, 'alice', MONDAY), { ...scoreDoc('alice', MONDAY, TODAY, pts({ str: 33 })), goal: 'build' }),
    );
    await assertSucceeds(setDoc(ref(alice, 'alice', MONDAY), scoreDoc('alice', MONDAY, TODAY, pts({ str: 32, car: 34, cal: 37 }))));
  });

  it('locked days cannot be changed', async () => {
    const alice = db('alice');
    const old = addDays(TODAY, -3);
    await assertFails(setDoc(ref(alice, 'alice', mondayOf(old)), scoreDoc('alice', mondayOf(old), old, pts({ cal: 5 }))));
  });

  it('yesterday locks at noon Toronto time', async () => {
    const alice = db('alice');
    const y = addDays(TODAY, -1);
    const write = setDoc(ref(alice, 'alice', mondayOf(y)), scoreDoc('alice', mondayOf(y), y, pts({ cal: 5 })));
    await (isLocked(y) ? assertFails(write) : assertSucceeds(write));
  });

  it('future days cannot be scored', async () => {
    const alice = db('alice');
    const tomorrow = addDays(TODAY, 1);
    await assertFails(setDoc(ref(alice, 'alice', mondayOf(tomorrow)), scoreDoc('alice', mondayOf(tomorrow), tomorrow, pts({ cal: 5 }))));
  });

  it('a locked day already saved cannot be edited later', async () => {
    const old = addDays(TODAY, -3);
    const week = mondayOf(old);
    await env.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), 'leagues', LID, 'scores', `alice_${week}`), scoreDoc('alice', week, old, pts({ cal: 5 })));
    });
    const alice = db('alice');
    await assertFails(setDoc(ref(alice, 'alice', week), { lastDate: old, days: { [old]: pts({ cal: 26 }) } }, { merge: true }));
  });

  it('only one day can change per write', async () => {
    const alice = db('alice');
    const y = addDays(TODAY, -1);
    await assertFails(
      setDoc(ref(alice, 'alice', MONDAY), { ...scoreDoc('alice', MONDAY, TODAY), days: { [TODAY]: pts(), [y]: pts() } }),
    );
  });

  it('wins or records can never be written', async () => {
    const alice = db('alice');
    await assertFails(setDoc(ref(alice, 'alice', MONDAY), { ...scoreDoc('alice', MONDAY, TODAY), wins: 12 }));
    await assertFails(updateDoc(doc(alice, 'leagues', LID), { record: '12-0' }));
    await assertFails(setDoc(doc(alice, 'leagues', LID, 'members', 'alice'), { wins: 5 }, { merge: true }));
  });

  it('a player can set only their own watch flag, and only to yes/no', async () => {
    await assertSucceeds(updateDoc(doc(db('alice'), 'leagues', LID, 'members', 'alice'), { watch: true }));
    await assertFails(updateDoc(doc(db('alice'), 'leagues', LID, 'members', 'alice'), { watch: 'yes' }));
    await assertFails(updateDoc(doc(db('bob'), 'leagues', LID, 'members', 'alice'), { watch: false }));
  });

  it('rest days for next week can be set; this week is locked once it starts', async () => {
    const alice = db('alice');
    await assertSucceeds(setDoc(ref(alice, 'alice', NEXT_MONDAY), scoreDoc('alice', NEXT_MONDAY, null, pts(), { restDays: [2, 5] })));
    await assertFails(setDoc(ref(alice, 'alice', MONDAY), scoreDoc('alice', MONDAY, null, pts(), { restDays: [2] })));
  });

  it('at most 2 rest days a week', async () => {
    const alice = db('alice');
    await assertFails(setDoc(ref(alice, 'alice', NEXT_MONDAY), scoreDoc('alice', NEXT_MONDAY, null, pts(), { restDays: [0, 1, 2] })));
    await assertFails(setDoc(ref(alice, 'alice', NEXT_MONDAY), scoreDoc('alice', NEXT_MONDAY, null, pts(), { restDays: [9] })));
  });

  it('a week already saved with 3 rest days can still save scores', async () => {
    await env.withSecurityRulesDisabled(async (c) => {
      await setDoc(ref(c.firestore() as unknown as Firestore, 'alice', MONDAY), scoreDoc('alice', MONDAY, null, pts(), { restDays: [0, 1, 2] }));
    });
    const alice = db('alice');
    await assertSucceeds(setDoc(ref(alice, 'alice', MONDAY), { days: { [TODAY]: pts({ cal: 5 }) }, lastDate: TODAY }, { merge: true }));
  });

  it('the week id must be a Monday', async () => {
    const alice = db('alice');
    const notMonday = addDays(MONDAY, 1);
    await assertFails(setDoc(ref(alice, 'alice', notMonday), scoreDoc('alice', notMonday, null)));
  });
});

describe('exactly what the app sends', () => {
  const ref = (fs: Firestore, week: string) => doc(fs, 'leagues', LID, 'scores', `alice_${week}`);

  it('repeated merge writes for today (log, edit, undo) all pass', async () => {
    const alice = db('alice');
    const write = (p: ReturnType<typeof pts>) =>
      setDoc(ref(alice, MONDAY), { uid: 'alice', week: MONDAY, goal: 'balanced', goalFrom: OLD_MONDAY, lastDate: TODAY, days: { [TODAY]: p } }, { merge: true });
    await assertSucceeds(write(pts({ cal: 10 })));
    await assertSucceeds(write(pts({ cal: 26, pro: 20, str: 21 })));
    await assertSucceeds(write(pts()));
  });

  it('a goal change for next Monday then updating next week\'s rest-day doc passes', async () => {
    const alice = db('alice');
    await assertSucceeds(
      setDoc(ref(alice, NEXT_MONDAY), { uid: 'alice', week: NEXT_MONDAY, goal: 'balanced', goalFrom: OLD_MONDAY, restDays: [6], days: {} }, { merge: true }),
    );
    await assertSucceeds(updateDoc(doc(alice, 'leagues', LID, 'members', 'alice'), { [`goals.${NEXT_MONDAY}`]: 'build', goalChangeFrom: NEXT_MONDAY }));
    await assertSucceeds(updateDoc(ref(alice, NEXT_MONDAY), { goal: 'build', goalFrom: NEXT_MONDAY }));
  });

  it('leaving the league (account deletion) passes, and the admin hands over', async () => {
    const alice = db('alice');
    const b = writeBatch(alice);
    b.update(doc(alice, 'leagues', LID, 'members', 'alice'), { name: 'Former player', photoURL: null, removedFrom: MONDAY });
    b.update(doc(alice, 'leagues', LID), { memberUids: arrayRemove('alice'), adminUid: 'bob' });
    await assertSucceeds(b.commit());
  });

  it('a non-admin cannot hand admin to someone while leaving', async () => {
    const bob = db('bob');
    await assertFails(updateDoc(doc(bob, 'leagues', LID), { memberUids: arrayRemove('bob'), adminUid: 'bob' }));
  });
});

describe('goal changes', () => {
  const member = (fs: Firestore) => doc(fs, 'leagues', LID, 'members', 'alice');
  it('start on a future Monday', async () => {
    await assertSucceeds(updateDoc(member(db('alice')), { goals: { [OLD_MONDAY]: 'balanced', [NEXT_MONDAY]: 'build' }, goalChangeFrom: NEXT_MONDAY }));
  });
  it('cannot be back-dated to this week', async () => {
    await assertFails(updateDoc(member(db('alice')), { goals: { [OLD_MONDAY]: 'balanced', [MONDAY]: 'build' }, goalChangeFrom: MONDAY }));
  });
  it("cannot be made for someone else", async () => {
    await assertFails(updateDoc(member(db('bob')), { goals: { [OLD_MONDAY]: 'balanced', [NEXT_MONDAY]: 'build' }, goalChangeFrom: NEXT_MONDAY }));
  });
});

describe('chat', () => {
  it('members can post as themselves', async () => {
    const bob = db('bob');
    await assertSucceeds(setDoc(doc(bob, 'leagues', LID, 'messages', 'm1'), { uid: 'bob', text: 'Locked in.', createdAt: serverTimestamp() }));
  });
  it('nobody can post as someone else', async () => {
    const bob = db('bob');
    await assertFails(setDoc(doc(bob, 'leagues', LID, 'messages', 'm2'), { uid: 'alice', text: 'hi', createdAt: serverTimestamp() }));
  });
  it('non-members cannot post', async () => {
    const carol = db('carol');
    await assertFails(setDoc(doc(carol, 'leagues', LID, 'messages', 'm3'), { uid: 'carol', text: 'hi', createdAt: serverTimestamp() }));
  });
});
