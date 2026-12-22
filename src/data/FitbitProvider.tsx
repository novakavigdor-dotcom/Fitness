/**
 * All-day stats from Fitbit / Pixel Watch (real app only).
 *
 * The connection lives at users/{uid}/integrations/fitbit (only the player can
 * read it). Each sync saves today's and yesterday's numbers to the player's
 * private users/{uid}/daily. Nothing here changes league points.
 */
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { deleteDoc, doc, onSnapshot, setDoc, updateDoc } from 'firebase/firestore';
import { useBanner } from '../components/Banner';
import { cleanStats } from '../lib/fitness';
import { needsRefresh } from '../lib/strava';
import { addDays, torontoDate } from '../lib/time';
import { useApp } from './AppContext';
import { fitbitClientId, fitbitConfigured } from './config';
import { getFirebase } from './firebase';
import {
  FITBIT_CALLBACK_PATH,
  FITBIT_PENDING_KEY,
  FITBIT_SCOPES,
  FitbitContext,
  fitbitCall,
  pkcePair,
  type ConnectionView,
  type PendingFitbit,
} from './fitbitCtx';
import type { StravaError } from './stravaCtx';

interface Conn {
  accessToken: string;
  refreshToken: string;
  expiresAt: number;
  lastSync?: number;
  connectedAt?: number;
  lastError?: StravaError;
}

interface Tokens {
  accessToken: string;
  refreshToken: string;
  expiresAt: number;
}

const AUTO_SYNC_MS = 20 * 60 * 1000;
const known: StravaError[] = ['reconnect', 'server', 'rate_limited', 'network'];

export function FitbitProvider({ children }: { children: ReactNode }) {
  const { state, actions } = useApp();
  const banner = useBanner();
  const uid = state.authUser?.uid ?? '';
  const { db } = getFirebase();
  const ref = useMemo(() => doc(db, 'users', uid, 'integrations', 'fitbit'), [db, uid]);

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

  /** Fitbit refresh tokens work once, so save the new pair straight away. */
  const fresh = useCallback(
    async (c: Conn, force = false): Promise<Conn> => {
      if (!force && !needsRefresh(c.expiresAt, Date.now())) return c;
      const t = await fitbitCall<Tokens>({ action: 'refresh', refreshToken: c.refreshToken });
      const next = { ...c, ...t };
      connRef.current = next;
      await updateDoc(ref, { accessToken: t.accessToken, refreshToken: t.refreshToken, expiresAt: t.expiresAt });
      return next;
    },
    [ref],
  );

  const sync = useCallback(
    async (start: Conn, quiet: boolean): Promise<number> => {
      if (busy.current) return 0;
      busy.current = true;
      setSyncing(true);
      try {
        let c = await fresh(start);
        const today = torontoDate();
        let saved = 0;
        for (const date of [addDays(today, -1), today]) {
          let reply: { stats: Record<string, number> };
          try {
            reply = await fitbitCall({ action: 'day', accessToken: c.accessToken, date });
          } catch (e) {
            if ((e as Error).message !== 'reconnect') throw e;
            c = await fresh(c, true); // token was cut short: refresh once and retry
            reply = await fitbitCall({ action: 'day', accessToken: c.accessToken, date });
          }
          const stats = cleanStats(reply.stats ?? {});
          if (Object.keys(stats).length) {
            await actions.saveDaily(date, 'fitbit', stats);
            saved++;
          }
        }
        await updateDoc(ref, { lastSync: Date.now(), lastError: null });
        setError(null);
        return saved;
      } catch (e) {
        const msg = (e as Error).message as StravaError;
        const err: StravaError = known.includes(msg) ? msg : 'server';
        setError(err);
        if (err === 'reconnect') updateDoc(ref, { lastError: 'reconnect' }).catch(() => {});
        if (!quiet) throw new Error(err ?? 'server');
        return 0;
      } finally {
        busy.current = false;
        setSyncing(false);
      }
    },
    [actions, fresh, ref],
  );

  // Finish connecting when Fitbit sends the player back.
  useEffect(() => {
    if (!uid) return;
    let pending: PendingFitbit | null = null;
    try {
      pending = JSON.parse(localStorage.getItem(FITBIT_PENDING_KEY) ?? 'null');
      localStorage.removeItem(FITBIT_PENDING_KEY);
    } catch {
      pending = null;
    }
    if (!pending || Date.now() - pending.at > 30 * 60 * 1000) return;
    const [stateUid, verifier] = (pending.state ?? '').split('.');
    if (pending.error || !pending.code || !verifier) {
      banner({ text: 'Fitbit was not connected.' });
      return;
    }
    if (stateUid !== uid) {
      banner({ text: 'That Fitbit link was for a different account. Try again.' });
      return;
    }
    (async () => {
      try {
        setSyncing(true);
        const t = await fitbitCall<Tokens>({
          action: 'exchange',
          code: pending!.code,
          verifier,
          redirectUri: `${window.location.origin}${FITBIT_CALLBACK_PATH}`,
        });
        const c: Conn = { ...t, connectedAt: Date.now(), lastSync: 0, lastError: null };
        await setDoc(ref, c);
        connRef.current = c;
        setSyncing(false);
        await sync(c, false);
        banner({ text: 'Fitbit connected' });
      } catch (e) {
        setSyncing(false);
        banner({
          text: (e as Error).message === 'network' ? 'No connection. Try connecting Fitbit again when online.' : 'Fitbit could not be connected. Try again.',
        });
      }
    })();
  }, [uid, ref, sync, banner]);

  // Sync on open and when the app comes back to the front.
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

  const value = useMemo<ConnectionView>(
    () => ({
      available: fitbitConfigured,
      connected: !!conn,
      lastSync: conn?.lastSync,
      syncing,
      error,
      connect() {
        void pkcePair().then(({ verifier, challenge }) => {
          // The verifier rides along in `state` because, on iPhone, Fitbit may send
          // the player back to Safari instead of the installed app. The client
          // secret (kept on the server) is what protects the exchange.
          const q = new URLSearchParams({
            response_type: 'code',
            client_id: fitbitClientId,
            scope: FITBIT_SCOPES,
            code_challenge: challenge,
            code_challenge_method: 'S256',
            redirect_uri: `${window.location.origin}${FITBIT_CALLBACK_PATH}`,
            state: `${uid}.${verifier}`,
          });
          window.location.assign(`https://www.fitbit.com/oauth2/authorize?${q}`);
        });
      },
      async disconnect() {
        const c = connRef.current;
        if (c) {
          try {
            await fitbitCall({ action: 'revoke', token: c.refreshToken });
          } catch {
            /* Still remove it here; the player can also remove it in Fitbit's settings. */
          }
        }
        await deleteDoc(ref);
        setError(null);
      },
      async syncNow() {
        const c = connRef.current;
        return c ? sync(c, false) : 0;
      },
    }),
    [conn, syncing, error, uid, ref, sync],
  );

  return <FitbitContext.Provider value={value}>{children}</FitbitContext.Provider>;
}
