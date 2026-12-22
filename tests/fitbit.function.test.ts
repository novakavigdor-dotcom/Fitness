import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import handler, { normalize, vo2 } from '../netlify/functions/fitbit.mjs';

const SITE = 'https://example.netlify.app';
const env = (globalThis as unknown as { process: { env: Record<string, string | undefined> } }).process.env;

const call = (body: unknown, origin: string | null = SITE) =>
  handler(
    new Request(`${SITE}/.netlify/functions/fitbit`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...(origin ? { origin } : {}) },
      body: JSON.stringify(body),
    }),
  );
const ok = (b: unknown) => new Response(JSON.stringify(b), { status: 200 });

let fetchMock: ReturnType<typeof vi.fn>;
beforeEach(() => {
  env.FITBIT_CLIENT_ID = 'ABC123';
  env.FITBIT_CLIENT_SECRET = 'fitbit-secret';
  fetchMock = vi.fn();
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => {
  vi.unstubAllGlobals();
  delete env.FITBIT_CLIENT_ID;
  delete env.FITBIT_CLIENT_SECRET;
});

describe('fitbit function', () => {
  it('rejects other websites and missing setup', async () => {
    expect((await call({ action: 'refresh', refreshToken: 'x' }, 'https://evil.example')).status).toBe(403);
    delete env.FITBIT_CLIENT_SECRET;
    expect((await call({ action: 'refresh', refreshToken: 'x' })).status).toBe(503);
  });

  it('exchanges a code with the secret and PKCE, only for this site', async () => {
    fetchMock.mockResolvedValue(ok({ access_token: 'a', refresh_token: 'r', expires_in: 28800, user_id: 'X' }));
    const r = await call({ action: 'exchange', code: 'c0de', verifier: 'v3rifier', redirectUri: `${SITE}/fitbit` });
    const body = await r.json();
    expect(body.accessToken).toBe('a');
    expect(body.refreshToken).toBe('r');
    expect(body.expiresAt).toBeGreaterThan(Date.now() / 1000);
    expect(JSON.stringify(body)).not.toContain('fitbit-secret');
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('https://api.fitbit.com/oauth2/token');
    expect(init.headers.authorization).toBe(`Basic ${btoa('ABC123:fitbit-secret')}`);
    const sent = new URLSearchParams(init.body);
    expect(sent.get('code_verifier')).toBe('v3rifier');
    expect((await call({ action: 'exchange', code: 'c', verifier: 'v', redirectUri: 'https://evil.example/fitbit' })).status).toBe(400);
  });

  it('collects a day from six Fitbit endpoints, tolerating ones the watch lacks', async () => {
    fetchMock.mockImplementation(async (url: string) => {
      if (url.includes('/activities/date/')) {
        return ok({
          summary: {
            steps: 9876,
            activityCalories: 640,
            caloriesBMR: 1700,
            caloriesOut: 2340,
            veryActiveMinutes: 20,
            fairlyActiveMinutes: 15,
            floors: 7,
            restingHeartRate: 57,
            distances: [{ activity: 'total', distance: 7.1 }],
          },
        });
      }
      if (url.includes('/sleep/')) return ok({ summary: { totalMinutesAsleep: 431, stages: { deep: 70, rem: 95, light: 240, wake: 40 } } });
      if (url.includes('/hrv/')) return ok({ hrv: [{ value: { dailyRmssd: 41.3 } }] });
      if (url.includes('/spo2/')) return new Response('', { status: 404 });
      if (url.includes('/br/')) return ok({ br: [{ value: { breathingRate: 15.2 } }] });
      return ok({ cardioScore: [{ value: { vo2Max: '44-48' } }] });
    });
    const r = await call({ action: 'day', accessToken: 'acc', date: '2026-12-22' });
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({
      date: '2026-12-22',
      stats: {
        steps: 9876,
        activeCal: 640,
        restingCal: 1700,
        totalCal: 2340,
        exerciseMin: 35,
        distanceKm: 7.1,
        floors: 7,
        restingHr: 57,
        hrv: 41.3,
        respRate: 15.2,
        vo2max: 46,
        sleepMin: 431,
        deepMin: 70,
        remMin: 95,
        lightMin: 240,
        awakeMin: 40,
      },
    });
    const urls = fetchMock.mock.calls.map((c) => c[0] as string);
    expect(urls.every((u) => u.startsWith('https://api.fitbit.com/'))).toBe(true);
    expect(urls.some((u) => /profile|body|weight|location/.test(u))).toBe(false);
  });

  it('passes on an expired login', async () => {
    fetchMock.mockResolvedValue(new Response('', { status: 401 }));
    expect((await call({ action: 'day', accessToken: 'acc', date: '2026-12-22' })).status).toBe(401);
  });

  it('refuses bad dates and tokens', async () => {
    expect((await call({ action: 'day', accessToken: 'acc', date: '../profile' })).status).toBe(400);
    expect((await call({ action: 'day', accessToken: 'a b', date: '2026-12-22' })).status).toBe(400);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe('normalize', () => {
  it('handles empty replies', () => {
    expect(normalize({})).toEqual({});
  });
  it('reads VO2 max ranges', () => {
    expect(vo2('44-48')).toBe(46);
    expect(vo2('45')).toBe(45);
    expect(vo2(undefined)).toBeUndefined();
  });
});
