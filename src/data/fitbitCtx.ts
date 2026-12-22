/** Fitbit and Apple Health: shared bits screens use. No Firebase here. */
import { createContext, useContext } from 'react';
import { NO_STRAVA, type StravaView } from './stravaCtx';

/** Same shape as the Strava connection. */
export type ConnectionView = StravaView;

export const FitbitContext = createContext<ConnectionView>(NO_STRAVA);
export function useFitbit(): ConnectionView {
  return useContext(FitbitContext);
}

export const FITBIT_CALLBACK_PATH = '/fitbit';
export const FITBIT_PENDING_KEY = 'lockedin-fitbit-pending';
export const HEALTH_PATH = '/health';
export const HEALTH_PENDING_KEY = 'lockedin-health-pending';

/** Only what the Fitness page shows. Never location, weight or profile (birthday). */
export const FITBIT_SCOPES = 'activity heartrate sleep oxygen_saturation respiratory_rate cardio_fitness';

export interface PendingFitbit {
  code?: string;
  state?: string;
  error?: string;
  at: number;
}

const remember = (key: string, value: unknown) => {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* private mode */
  }
};

/**
 * Runs once at startup. Catches Fitbit sending the player back, and the
 * iPhone Shortcut's link (/health#steps=…), then moves to the Fitness page.
 * The numbers are saved once the player is signed in.
 */
export function captureFitnessReturns(): void {
  const path = window.location.pathname;
  if (path === FITBIT_CALLBACK_PATH) {
    const q = new URLSearchParams(window.location.search);
    remember(FITBIT_PENDING_KEY, {
      code: q.get('code') ?? undefined,
      state: q.get('state') ?? undefined,
      error: q.get('error') ?? undefined,
      at: Date.now(),
    } satisfies PendingFitbit);
    window.history.replaceState(null, '', '/fitness');
  } else if (path === HEALTH_PATH) {
    // The numbers are in the part after # so they never reach any server's logs.
    remember(HEALTH_PENDING_KEY, { fragment: window.location.hash || window.location.search, at: Date.now() });
    window.history.replaceState(null, '', '/fitness');
  }
}

function base64url(bytes: Uint8Array): string {
  let s = '';
  bytes.forEach((b) => (s += String.fromCharCode(b)));
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/** PKCE pair for Fitbit's sign-in. */
export async function pkcePair(): Promise<{ verifier: string; challenge: string }> {
  const raw = new Uint8Array(48);
  crypto.getRandomValues(raw);
  const verifier = base64url(raw);
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier)));
  return { verifier, challenge: base64url(digest) };
}

export async function fitbitCall<T>(body: Record<string, unknown>): Promise<T> {
  let r: Response;
  try {
    r = await fetch('/.netlify/functions/fitbit', {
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
