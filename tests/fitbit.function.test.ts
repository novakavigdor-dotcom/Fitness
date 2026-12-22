import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import handler, { dayRequests, exercises, nextDay, normalize, seconds, shortId } from '../netlify/functions/fitbit.mjs';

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
  env.FITBIT_CLIENT_ID = '123-abc.apps.googleusercontent.com';
  env.FITBIT_CLIENT_SECRET = 'google-secret';
  fetchMock = vi.fn();
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => {
  vi.unstubAllGlobals();
  delete env.FITBIT_CLIENT_ID;
  delete env.FITBIT_CLIENT_SECRET;
});

/** Replies shaped like the Google Health API v4 discovery document describes. */
function googleDay(url: string, init?: RequestInit): Response {
  const body = init?.body ? JSON.parse(String(init.body)) : null;
  const one = (v: object) => ok({ rollupDataPoints: [{ civilStartTime: body?.range?.start, ...v }] });
  if (url.includes('/steps/')) return one({ steps: { countSum: '9876' } });
  if (url.includes('/total-calories/')) return one({ totalCalories: { kcalSum: 2340.4 } });
  if (url.includes('/active-energy-burned/')) return one({ activeEnergyBurned: { kcalSum: 640.2 } });
  if (url.includes('/distance/')) return one({ distance: { millimetersSum: '7100000' } });
  if (url.includes('/floors/')) return one({ floors: { countSum: '7' } });
  if (url.includes('/active-minutes/'))
    return one({
      activeMinutes: {
        activeMinutesRollupByActivityLevel: [
          { activityLevel: 'LIGHT', activeMinutesSum: '120' },
          { activityLevel: 'MODERATE', activeMinutesSum: '15' },
          { activityLevel: 'VIGOROUS', activeMinutesSum: '20' },
        ],
      },
    });
  if (url.includes('/daily-resting-heart-rate/')) return ok({ dataPoints: [{ dailyRestingHeartRate: { beatsPerMinute: '57', date: {} } }] });
  if (url.includes('/daily-heart-rate-variability/'))
    return ok({ dataPoints: [{ dailyHeartRateVariability: { averageHeartRateVariabilityMilliseconds: 41.3 } }] });
  if (url.includes('/daily-oxygen-saturation/')) return new Response('', { status: 404 });
  if (url.includes('/daily-respiratory-rate/')) return ok({ dataPoints: [{ dailyRespiratoryRate: { breathsPerMinute: 15.24 } }] });
  if (url.includes('/daily-vo2-max/')) return ok({ dataPoints: [{ dailyVo2Max: { vo2Max: 46.04 } }] });
  if (url.includes('/sleep/'))
    return ok({
      dataPoints: [
        { sleep: { metadata: { nap: true }, summary: { minutesAsleep: '30' } } },
        {
          sleep: {
            metadata: { mainSleep: true },
            summary: {
              minutesAsleep: '431',
              stagesSummary: [
                { type: 'DEEP', minutes: '70' },
                { type: 'REM', minutes: '95' },
                { type: 'LIGHT', minutes: '266' },
                { type: 'AWAKE', minutes: '40' },
              ],
            },
          },
        },
      ],
    });
  if (url.includes('/exercise/'))
    return ok({
      dataPoints: [
        {
          name: 'users/me/dataTypes/exercise/dataPoints/8812345',
          exercise: {
            displayName: 'Run',
            exerciseType: 'RUNNING',
            activeDuration: '1834s',
            interval: { startTime: '2026-12-22T12:00:00Z', endTime: '2026-12-22T12:32:00Z' },
            metricsSummary: {
              distanceMillimeters: 5600000,
              averageHeartRateBeatsPerMinute: '158',
              caloriesKcal: 410.4,
              elevationGainMillimeters: 40000,
              averageSpeedMillimetersPerSecond: 3110,
            },
            exerciseMetadata: { hasGps: true },
          },
        },
      ],
    });
  return new Response('', { status: 404 });
}

describe('fitbit function (Google Health API)', () => {
  it('rejects other websites and missing setup', async () => {
    expect((await call({ action: 'refresh', refreshToken: 'x' }, 'https://evil.example')).status).toBe(403);
    delete env.FITBIT_CLIENT_SECRET;
    expect((await call({ action: 'refresh', refreshToken: 'x' })).status).toBe(503);
  });

  it("exchanges a code at Google with the secret and PKCE, only for this site", async () => {
    fetchMock.mockResolvedValue(ok({ access_token: 'a', refresh_token: 'r', expires_in: 3599, scope: 'x', token_type: 'Bearer' }));
    const r = await call({ action: 'exchange', code: '4/0c0de', verifier: 'v3rifier', redirectUri: `${SITE}/fitbit` });
    const body = await r.json();
    expect(body.accessToken).toBe('a');
    expect(body.refreshToken).toBe('r');
    expect(body.expiresAt).toBeGreaterThan(Date.now() / 1000);
    expect(JSON.stringify(body)).not.toContain('google-secret');
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('https://oauth2.googleapis.com/token');
    const sent = new URLSearchParams(init.body);
    expect(sent.get('client_secret')).toBe('google-secret');
    expect(sent.get('code_verifier')).toBe('v3rifier');
    expect(sent.get('grant_type')).toBe('authorization_code');
    expect((await call({ action: 'exchange', code: 'c', verifier: 'v', redirectUri: 'https://evil.example/fitbit' })).status).toBe(400);
  });

  it('refresh keeps the old refresh token (Google sends none back)', async () => {
    fetchMock.mockResolvedValue(ok({ access_token: 'a2', expires_in: 3599 }));
    const body = await (await call({ action: 'refresh', refreshToken: '1//refresh' })).json();
    expect(body.accessToken).toBe('a2');
    expect('refreshToken' in body).toBe(false);
  });

  it('expired consent (7-day testing limit) asks the player to reconnect', async () => {
    fetchMock.mockResolvedValue(new Response(JSON.stringify({ error: 'invalid_grant' }), { status: 400 }));
    const r = await call({ action: 'refresh', refreshToken: '1//old' });
    expect(r.status).toBe(401);
  });

  it('collects a day: rollups, daily summaries, main sleep and workouts, tolerating missing ones', async () => {
    fetchMock.mockImplementation(async (url: string, init?: RequestInit) => googleDay(url, init));
    const r = await call({ action: 'day', accessToken: 'ya29.acc', date: '2026-12-22' });
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({
      date: '2026-12-22',
      stats: {
        steps: 9876,
        totalCal: 2340,
        activeCal: 640,
        restingCal: 1700,
        exerciseMin: 35,
        distanceKm: 7.1,
        floors: 7,
        restingHr: 57,
        hrv: 41,
        respRate: 15.2,
        vo2max: 46,
        sleepMin: 431,
        deepMin: 70,
        remMin: 95,
        lightMin: 266,
        awakeMin: 40,
      },
      exercises: [{ id: '8812345', name: 'Run', type: 'RUNNING', seconds: 1834, distanceKm: 5.6, avgHr: 158, calories: 410, elevM: 40, avgKmh: 11.2 }],
    });
    expect(fetchMock).toHaveBeenCalledTimes(13);
    for (const [url, init] of fetchMock.mock.calls) {
      expect(url).toMatch(/^https:\/\/health\.googleapis\.com\/v4\/users\/me\/dataTypes\//);
      expect(init.headers.authorization).toBe('Bearer ya29.acc');
    }
  });

  it('never returns GPS or anything it was not asked for', async () => {
    fetchMock.mockImplementation(async (url: string, init?: RequestInit) => googleDay(url, init));
    const text = JSON.stringify(await (await call({ action: 'day', accessToken: 'acc', date: '2026-12-22' })).json());
    expect(text).not.toMatch(/hasGps|startTime|users\/me/);
  });

  it('a refused token means reconnect; Google saying no means setup is blocked', async () => {
    fetchMock.mockResolvedValue(new Response('', { status: 401 }));
    expect((await call({ action: 'day', accessToken: 'acc', date: '2026-12-22' })).status).toBe(401);
    fetchMock.mockResolvedValue(new Response('', { status: 403 }));
    const r = await call({ action: 'day', accessToken: 'acc', date: '2026-12-22' });
    expect(r.status).toBe(403);
    expect((await r.json()).error).toBe('blocked');
  });

  it('builds the documented request shapes', () => {
    const reqs = dayRequests('2026-12-31');
    const steps = reqs.find((q) => q.key === 'steps')!;
    expect(steps.url).toBe('https://health.googleapis.com/v4/users/me/dataTypes/steps/dataPoints:dailyRollUp');
    expect(steps.body).toEqual({
      range: { start: { date: { year: 2026, month: 12, day: 31 } }, end: { date: { year: 2027, month: 1, day: 1 } } },
      windowSizeDays: 1,
    });
    const hrv = new globalThis.URL(reqs.find((q) => q.key === 'hrv')!.url);
    expect(hrv.searchParams.get('filter')).toBe('daily_heart_rate_variability.date >= "2026-12-31" AND daily_heart_rate_variability.date < "2027-01-01"');
    const sleep = new globalThis.URL(reqs.find((q) => q.key === 'sleep')!.url);
    expect(sleep.searchParams.get('filter')).toContain('sleep.interval.civil_end_time >= "2026-12-31"');
    const ex = new globalThis.URL(reqs.find((q) => q.key === 'exercise')!.url);
    expect(ex.searchParams.get('pageSize')).toBe('25');
  });

  it('revokes at Google', async () => {
    fetchMock.mockResolvedValue(ok({}));
    expect((await call({ action: 'revoke', token: '1//r' })).status).toBe(200);
    expect(fetchMock.mock.calls[0][0]).toBe('https://oauth2.googleapis.com/revoke');
  });

  it('small helpers', () => {
    expect(nextDay('2026-02-28')).toBe('2026-03-01');
    expect(seconds('1834s')).toBe(1834);
    expect(seconds('12.5s')).toBe(12.5);
    expect(seconds('abc')).toBeUndefined();
    expect(shortId('users/me/dataTypes/exercise/dataPoints/abc:def')).toBe('abcdef');
    expect(shortId('x'.repeat(40))).toHaveLength(24);
    expect(shortId(undefined)).toBeNull();
    expect(exercises({ dataPoints: [{ name: 'users/me/dataTypes/exercise/dataPoints/1', exercise: { exerciseType: 'YOGA' } }] })).toEqual([]);
    expect(normalize({})).toEqual({});
  });
});
