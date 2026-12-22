/** Watch sync (Strava): shared types and the hook screens use. No Firebase here. */
import { createContext, useContext } from 'react';

export type StravaError = 'reconnect' | 'blocked' | 'server' | 'rate_limited' | 'network' | null;

export interface StravaView {
  /** The real app with Strava set up. False in the demo and when keys are missing. */
  available: boolean;
  connected: boolean;
  athleteName?: string;
  lastSync?: number;
  syncing: boolean;
  error: StravaError;
  connect(): void;
  disconnect(): Promise<void>;
  /** Returns how many workouts were added. */
  syncNow(): Promise<number>;
}

export const NO_STRAVA: StravaView = {
  available: false,
  connected: false,
  syncing: false,
  error: null,
  connect() {},
  async disconnect() {},
  async syncNow() {
    return 0;
  },
};

export const StravaContext = createContext<StravaView>(NO_STRAVA);

export function useStrava(): StravaView {
  return useContext(StravaContext);
}

/** Where Strava sends the player back to. */
export const STRAVA_CALLBACK_PATH = '/strava';
export const STRAVA_PENDING_KEY = 'lockedin-strava-pending';

export interface PendingStrava {
  code?: string;
  state?: string;
  scope?: string;
  error?: string;
  at: number;
}

/**
 * Runs once at startup, before the router. If Strava just sent the player back,
 * remember the answer and move to Profile, where it's finished once signed in.
 */
export function captureStravaCallback(): void {
  if (window.location.pathname !== STRAVA_CALLBACK_PATH) return;
  const q = new URLSearchParams(window.location.search);
  const pending: PendingStrava = {
    code: q.get('code') ?? undefined,
    state: q.get('state') ?? undefined,
    scope: q.get('scope') ?? undefined,
    error: q.get('error') ?? undefined,
    at: Date.now(),
  };
  try {
    localStorage.setItem(STRAVA_PENDING_KEY, JSON.stringify(pending));
  } catch {
    /* private mode: nothing to do */
  }
  window.history.replaceState(null, '', '/fitness#sources');
}

/** Calls the Netlify function. Throws an Error whose message is a StravaError. */
export async function stravaCall<T>(body: Record<string, unknown>): Promise<T> {
  let r: Response;
  try {
    r = await fetch('/.netlify/functions/strava', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });
  } catch {
    throw new Error('network');
  }
  if (r.ok) return (await r.json()) as T;
  if (r.status === 401) throw new Error('reconnect');
  if (r.status === 429) throw new Error('rate_limited');
  throw new Error('server');
}

export function ago(ms: number, now = Date.now()): string {
  const s = Math.max(0, Math.round((now - ms) / 1000));
  if (s < 60) return 'just now';
  const m = Math.round(s / 60);
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} h ago`;
  return `${Math.round(h / 24)} d ago`;
}
