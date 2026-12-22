import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import handler from '../netlify/functions/strava.mjs';

const SITE = 'https://example.netlify.app';
const env = (globalThis as unknown as { process: { env: Record<string, string | undefined> } }).process.env;

function call(body: unknown, init: { method?: string; origin?: string | null } = {}) {
  const headers: Record<string, string> = { 'content-type': 'application/json' };
  if (init.origin !== null) headers.origin = init.origin ?? SITE;
  return handler(
    new Request(`${SITE}/.netlify/functions/strava`, {
      method: init.method ?? 'POST',
      headers,
      body: init.method === 'GET' ? undefined : JSON.stringify(body),
    }),
  );
}

let fetchMock: ReturnType<typeof vi.fn>;

beforeEach(() => {
  env.STRAVA_CLIENT_ID = '12345';
  env.STRAVA_CLIENT_SECRET = 'shh-secret';
  fetchMock = vi.fn();
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => {
  vi.unstubAllGlobals();
  delete env.STRAVA_CLIENT_ID;
  delete env.STRAVA_CLIENT_SECRET;
});

const ok = (body: unknown) => new Response(JSON.stringify(body), { status: 200 });

describe('strava function', () => {
  it('rejects other websites', async () => {
    const r = await call({ action: 'refresh', refreshToken: 'abc' }, { origin: 'https://evil.example' });
    expect(r.status).toBe(403);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('rejects GET and unknown actions', async () => {
    expect((await call(null, { method: 'GET' })).status).toBe(405);
    expect((await call({ action: 'nope' })).status).toBe(400);
  });

  it('says when Strava keys are missing', async () => {
    delete env.STRAVA_CLIENT_SECRET;
    expect((await call({ action: 'refresh', refreshToken: 'abc' })).status).toBe(503);
  });

  it('rejects odd-looking tokens without calling Strava', async () => {
    expect((await call({ action: 'exchange', code: 'a b' })).status).toBe(400);
    expect((await call({ action: 'activities', accessToken: 'x'.repeat(300), after: 1 })).status).toBe(400);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('exchanges a code using the secret, and never returns the secret', async () => {
    fetchMock.mockResolvedValue(
      ok({ access_token: 'acc', refresh_token: 'ref', expires_at: 999, athlete: { id: 7, firstname: 'Sam', lastname: 'Private', city: 'Toronto' } }),
    );
    const r = await call({ action: 'exchange', code: 'code123' });
    expect(r.status).toBe(200);
    const body = await r.json();
    expect(body).toEqual({ accessToken: 'acc', refreshToken: 'ref', expiresAt: 999, athleteId: 7, athleteName: 'Sam' });
    expect(JSON.stringify(body)).not.toContain('shh-secret');
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('https://www.strava.com/oauth/token');
    const sent = new URLSearchParams(init.body as URLSearchParams);
    expect(sent.get('client_secret')).toBe('shh-secret');
    expect(sent.get('grant_type')).toBe('authorization_code');
  });

  it('returns calories from activity details and refuses odd id lists', async () => {
    fetchMock.mockImplementation(async (url: string) => ok({ id: Number(url.split('/').pop()), calories: 612.5, map: { polyline: 'x' }, start_latlng: [1, 2] }));
    const r = await call({ action: 'details', accessToken: 'acc', ids: [11, 12] });
    expect(await r.json()).toEqual({ details: [{ id: 11, calories: 612.5 }, { id: 12, calories: 612.5 }] });
    expect((await call({ action: 'details', accessToken: 'acc', ids: [] })).status).toBe(400);
    expect((await call({ action: 'details', accessToken: 'acc', ids: Array.from({ length: 11 }, (_, i) => i + 1) })).status).toBe(400);
    expect((await call({ action: 'details', accessToken: 'acc', ids: ['../athlete'] })).status).toBe(400);
  });

  it('strips maps, GPS and locations from activities but keeps workout numbers', async () => {
    fetchMock.mockResolvedValue(
      ok([
        {
          id: 1,
          name: 'Run',
          sport_type: 'Run',
          start_date_local: '2026-12-21T07:00:00Z',
          moving_time: 1800,
          elapsed_time: 1900,
          start_latlng: [43.6, -79.3],
          end_latlng: [43.7, -79.4],
          map: { summary_polyline: 'abc' },
          average_heartrate: 150,
          distance: 5000,
          location_city: 'Toronto',
          athlete: { id: 7 },
        },
      ]),
    );
    const r = await call({ action: 'activities', accessToken: 'acc', after: 1000 });
    const body = await r.json();
    expect(body.activities).toEqual([
      {
        id: 1,
        name: 'Run',
        sport_type: 'Run',
        start_date_local: '2026-12-21T07:00:00Z',
        moving_time: 1800,
        elapsed_time: 1900,
        average_heartrate: 150,
        distance: 5000,
      },
    ]);
    expect(fetchMock.mock.calls[0][0]).toBe('https://www.strava.com/api/v3/athlete/activities?after=1000&per_page=60');
    expect(fetchMock.mock.calls[0][1].headers.authorization).toBe('Bearer acc');
  });

  it('passes on expired tokens and rate limits', async () => {
    fetchMock.mockResolvedValueOnce(new Response('', { status: 401 }));
    expect((await call({ action: 'activities', accessToken: 'acc', after: 1 })).status).toBe(401);
    fetchMock.mockResolvedValueOnce(new Response('', { status: 429 }));
    expect((await call({ action: 'activities', accessToken: 'acc', after: 1 })).status).toBe(429);
  });

  it('treats an already-disconnected account as disconnected', async () => {
    fetchMock.mockResolvedValue(new Response('', { status: 401 }));
    const r = await call({ action: 'deauthorize', accessToken: 'acc' });
    expect(r.status).toBe(200);
  });

  it('allows same-site calls without an Origin header', async () => {
    fetchMock.mockResolvedValue(ok({ access_token: 'a', refresh_token: 'b', expires_at: 1 }));
    expect((await call({ action: 'refresh', refreshToken: 'abc' }, { origin: null })).status).toBe(200);
  });

  it('reports a network failure', async () => {
    fetchMock.mockRejectedValue(new Error('down'));
    expect((await call({ action: 'refresh', refreshToken: 'abc' })).status).toBe(502);
  });
});
