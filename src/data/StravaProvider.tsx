/**
 * Watch sync through Strava (real app only).
 *
 * The connection lives at users/{uid}/integrations/strava, which only the
 * player can read. Activities come through our Netlify function, which strips
 * GPS, maps and heart rate. Imported workouts are saved like hand-logged ones,
 * so scoring, locking and privacy work exactly the same.
 */
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { deleteDoc, doc, onSnapshot, setDoc, updateDoc } from 'firebase/firestore';
import { useBanner } from '../components/Banner';
import { editableDates } from '../lib/time';
import { fetchAfter, highestHr, mergeSeen, needsRefresh, pickImports, referenceMaxHr, type StravaActivity } from '../lib/strava';
import { useApp } from './AppContext';
import { stravaClientId, stravaConfigured } from './config';
import { getFirebase } from './firebase';
import {
  STRAVA_CALLBACK_PATH,
  STRAVA_PENDING_KEY,
  StravaContext,
  stravaCall,
  type PendingStrava,
  type StravaError,
  type StravaView,
} from './stravaCtx';

interface Conn {
  athleteId?: number | null;
  athleteName?: string;
  accessToken: string;
  refreshToken: string;
  expiresAt: number;
  seen?: string[];
  lastSync?: number;
  connectedAt?: number;
  lastError?: StravaError;
  /** Highest heart rate seen in any activity (for effort when the player hasn't set a max). */
  maxHrSeen?: number;
}

interface Tokens {
  accessToken: string;
  refreshToken: string;
  expiresAt: number;
  athleteId?: number | null;
  athleteName?: string;
}

/** Sync on open, then at most this often while the app stays open. */
const AUTO_SYNC_MS = 15 * 60 * 1000;

export function StravaProvider({ children }: { children: ReactNode }) {
  const { state } = useApp();
  const banner = useBanner();
  const maxHrRef = useRef<number | null | undefined>(state.profile?.maxHr);
  maxHrRef.current = state.profile?.maxHr;
  const uid = state.authUser?.uid ?? '';
  const { db } = getFirebase();
  const ref = useMemo(() => doc(db, 'users', uid, 'integrations', 'strava'), [db, uid]);

  const [conn, setConn] = useState<Conn | null | undefined>(undefined);
  const [syncing, setSyncing] = useState(false);
  const [error, setError] = useState<StravaError>(null);
  const connRef = useRef<Conn | null | undefined>(undefined);
  const busy = useRef(false);

  useEffect(
    () =>
      onSnapshot(
        ref,
        (snap) => {
          const c = snap.exists() ? (snap.data() as Conn) : null;
          connRef.current = c;
          setConn(c);
          if (c?.lastError) setError(c.lastError);
        },
        () => setConn(null),
      ),
    [ref],
  );

  const sync = useCallback(
    async (start: Conn, quiet: boolean): Promise<number> => {
      if (busy.current) return 0;
      busy.current = true;
      setSyncing(true);
      try {
        let c = start;
        if (needsRefresh(c.expiresAt, Date.now())) {
          const t = await stravaCall<Tokens>({ action: 'refresh', refreshToken: c.refreshToken });
          c = { ...c, accessToken: t.accessToken, refreshToken: t.refreshToken, expiresAt: t.expiresAt };
          await updateDoc(ref, { accessToken: c.accessToken, refreshToken: c.refreshToken, expiresAt: c.expiresAt });
        }
        const days = editableDates();
        const { activities } = await stravaCall<{ activities: StravaActivity[] }>({
          action: 'activities',
          accessToken: c.accessToken,
          after: fetchAfter(days),
        });
        const maxHrSeen = highestHr(activities, c.maxHrSeen ?? 0);
        const add = pickImports(activities, c.seen ?? [], days, referenceMaxHr(maxHrRef.current ?? undefined, maxHrSeen));
        // Calories are only on each activity's detail page: ask for them (10 at a time).
        for (let i = 0; i < add.length; i += 10) {
          const chunk = add.slice(i, i + 10);
          try {
            const { details } = await stravaCall<{ details: { id: number; calories: number | null }[] }>({
              action: 'details',
              accessToken: c.accessToken,
              ids: chunk.map((w) => Number(w.extId)),
            });
            for (const d of details) {
              const w = chunk.find((x) => x.extId === String(d.id));
              if (w && typeof d.calories === 'number' && d.calories > 0 && d.calories <= 20000) w.stats.calories = Math.round(d.calories);
            }
          } catch {
            /* calories are a nice-to-have */
          }
        }
        const now = Date.now();
        await Promise.all(
          add.map(({ docId, ...w }, i) =>
            setDoc(doc(db, 'users', uid, 'workouts', docId), { ...w, createdAt: now + i }).catch((e) =>
              console.warn('Strava workout not saved', e),
            ),
          ),
        );
        await updateDoc(ref, {
          seen: mergeSeen(c.seen ?? [], add.map((w) => w.extId)),
          lastSync: now,
          lastError: null,
          maxHrSeen,
        });
        setError(null);
        if (add.length && quiet) {
          banner({ text: `${add.length} workout${add.length === 1 ? '' : 's'} added from Strava` });
        }
        return add.length;
      } catch (e) {
        const code = ((e as Error).message as StravaError) || 'server';
        const known: StravaError[] = ['reconnect', 'server', 'rate_limited', 'network'];
        const err = known.includes(code) ? code : 'server';
        setError(err);
        if (err === 'reconnect') updateDoc(ref, { lastError: 'reconnect' }).catch(() => {});
        if (!quiet) throw new Error(err ?? 'server');
        return 0;
      } finally {
        busy.current = false;
        setSyncing(false);
      }
    },
    [banner, db, ref, uid],
  );

  // Finish a connection when the player comes back from Strava.
  useEffect(() => {
    if (!uid) return;
    let pending: PendingStrava | null = null;
    try {
      pending = JSON.parse(localStorage.getItem(STRAVA_PENDING_KEY) ?? 'null');
      localStorage.removeItem(STRAVA_PENDING_KEY);
    } catch {
      pending = null;
    }
    if (!pending || Date.now() - pending.at > 30 * 60 * 1000) return;
    if (pending.error || !pending.code) {
      banner({ text: 'Strava was not connected.' });
      return;
    }
    if (pending.state !== uid) {
      banner({ text: 'That Strava link was for a different account. Try again.' });
      return;
    }
    if (!(pending.scope ?? '').includes('activity:read')) {
      banner({ text: 'Strava needs permission to see your activities. Try again and leave that box ticked.' });
      return;
    }
    (async () => {
      try {
        setSyncing(true);
        const t = await stravaCall<Tokens>({ action: 'exchange', code: pending!.code });
        const c: Conn = {
          athleteId: t.athleteId ?? null,
          athleteName: t.athleteName ?? '',
          accessToken: t.accessToken,
          refreshToken: t.refreshToken,
          expiresAt: t.expiresAt,
          seen: [],
          connectedAt: Date.now(),
          lastSync: 0,
          lastError: null,
        };
        await setDoc(ref, c);
        connRef.current = c;
        setSyncing(false);
        const n = await sync(c, false);
        banner({ text: n ? `Strava connected · ${n} workout${n === 1 ? '' : 's'} added` : 'Strava connected' });
      } catch (e) {
        setSyncing(false);
        const msg = (e as Error).message;
        banner({
          text: msg === 'network' ? 'No connection. Try connecting Strava again when you are online.' : 'Strava could not be connected. Try again.',
        });
      }
    })();
  }, [uid, ref, sync, banner]);

  // Sync when the app opens and whenever it comes back to the front.
  useEffect(() => {
    if (!conn || conn.lastError === 'reconnect') return;
    const maybe = () => {
      const c = connRef.current;
      if (!c || document.visibilityState !== 'visible' || !navigator.onLine) return;
      if (Date.now() - (c.lastSync ?? 0) < AUTO_SYNC_MS) return;
      void sync(c, true);
    };
    maybe();
    document.addEventListener('visibilitychange', maybe);
    window.addEventListener('online', maybe);
    return () => {
      document.removeEventListener('visibilitychange', maybe);
      window.removeEventListener('online', maybe);
    };
  }, [conn, sync]);

  const value = useMemo<StravaView>(
    () => ({
      available: stravaConfigured,
      connected: !!conn,
      athleteName: conn?.athleteName,
      lastSync: conn?.lastSync,
      syncing,
      error,
      connect() {
        const q = new URLSearchParams({
          client_id: stravaClientId,
          redirect_uri: `${window.location.origin}${STRAVA_CALLBACK_PATH}`,
          response_type: 'code',
          approval_prompt: 'auto',
          scope: 'activity:read_all',
          state: uid,
        });
        window.location.assign(`https://www.strava.com/oauth/authorize?${q}`);
      },
      async disconnect() {
        const c = connRef.current;
        if (c) {
          try {
            let token = c.accessToken;
            if (needsRefresh(c.expiresAt, Date.now())) {
              token = (await stravaCall<Tokens>({ action: 'refresh', refreshToken: c.refreshToken })).accessToken;
            }
            await stravaCall({ action: 'deauthorize', accessToken: token });
          } catch {
            /* Still remove it here; the player can also revoke it in Strava's settings. */
          }
        }
        await deleteDoc(ref);
        setError(null);
      },
      async syncNow() {
        const c = connRef.current;
        if (!c) return 0;
        return sync(c, false);
      },
    }),
    [conn, syncing, error, uid, ref, sync],
  );

  return <StravaContext.Provider value={value}>{children}</StravaContext.Provider>;
}
