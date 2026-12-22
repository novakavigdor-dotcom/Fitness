/**
 * Strava helper (Netlify Function, free tier). It exists only to keep the
 * Strava client secret off the phone. It stores nothing.
 *
 * POST /.netlify/functions/strava with JSON { action, ... }:
 *   exchange     { code }          -> tokens (after the player approves on Strava)
 *   refresh      { refreshToken }  -> fresh tokens
 *   activities   { accessToken, after } -> recent activities, trimmed
 *   deauthorize  { accessToken }   -> disconnects the app from the player's Strava
 *
 *   details      { accessToken, ids } -> calories for up to 10 activities
 *
 * Activities are trimmed to workout numbers (time, distance, pace, heart rate,
 * cadence, power, calories). Maps, GPS points and locations never leave this
 * function.
 */

declare const process: { env: Record<string, string | undefined> };

const STRAVA = 'https://www.strava.com';
// Workout numbers only. Never maps, GPS points, start/end locations or the athlete's profile.
const KEEP = [
  'id',
  'name',
  'sport_type',
  'start_date_local',
  'moving_time',
  'elapsed_time',
  'perceived_exertion',
  'distance',
  'total_elevation_gain',
  'average_speed',
  'max_speed',
  'average_heartrate',
  'max_heartrate',
  'average_cadence',
  'average_watts',
] as const;

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', 'cache-control': 'no-store' },
  });
}

function isToken(v: unknown): v is string {
  return typeof v === 'string' && v.length > 0 && v.length <= 200 && /^[A-Za-z0-9._-]+$/.test(v);
}

async function fail(r: Response): Promise<Response> {
  if (r.status === 401 || r.status === 400) return json({ error: 'unauthorized' }, 401);
  if (r.status === 429) return json({ error: 'rate_limited' }, 429);
  if (r.status === 403) return json({ error: 'forbidden' }, 403);
  return json({ error: 'strava_error', status: r.status }, 502);
}

async function token(params: Record<string, string>, clientId: string, secret: string): Promise<Response> {
  const r = await fetch(`${STRAVA}/oauth/token`, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: clientId, client_secret: secret, ...params }),
  });
  if (!r.ok) return fail(r);
  const t = (await r.json()) as {
    access_token: string;
    refresh_token: string;
    expires_at: number;
    athlete?: { id?: number; firstname?: string };
  };
  const out: Record<string, unknown> = {
    accessToken: t.access_token,
    refreshToken: t.refresh_token,
    expiresAt: t.expires_at,
  };
  if (t.athlete) {
    out.athleteId = t.athlete.id ?? null;
    out.athleteName = (t.athlete.firstname ?? '').slice(0, 40);
  }
  return json(out);
}

export default async function handler(req: Request): Promise<Response> {
  if (req.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);

  // Only the app's own pages may call this.
  const origin = req.headers.get('origin');
  if (origin) {
    let ok = false;
    try {
      ok = new URL(origin).host === new URL(req.url).host;
    } catch {
      ok = false;
    }
    if (!ok) return json({ error: 'forbidden_origin' }, 403);
  }

  const clientId = process.env.STRAVA_CLIENT_ID || process.env.VITE_STRAVA_CLIENT_ID;
  const secret = process.env.STRAVA_CLIENT_SECRET;
  if (!clientId || !secret) return json({ error: 'not_configured' }, 503);

  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return json({ error: 'bad_request' }, 400);
  }
  if (!body || typeof body !== 'object') return json({ error: 'bad_request' }, 400);

  try {
    switch (body.action) {
      case 'exchange':
        if (!isToken(body.code)) return json({ error: 'bad_request' }, 400);
        return await token({ grant_type: 'authorization_code', code: body.code }, clientId, secret);

      case 'refresh':
        if (!isToken(body.refreshToken)) return json({ error: 'bad_request' }, 400);
        return await token({ grant_type: 'refresh_token', refresh_token: body.refreshToken }, clientId, secret);

      case 'activities': {
        const after = Number(body.after);
        if (!isToken(body.accessToken) || !Number.isFinite(after) || after < 0) return json({ error: 'bad_request' }, 400);
        const url = `${STRAVA}/api/v3/athlete/activities?after=${Math.floor(after)}&per_page=60`;
        const r = await fetch(url, { headers: { authorization: `Bearer ${body.accessToken}` } });
        if (!r.ok) return fail(r);
        const list = (await r.json()) as Record<string, unknown>[];
        const trimmed = (Array.isArray(list) ? list : []).map((a) => {
          const o: Record<string, unknown> = {};
          for (const k of KEEP) if (a[k] !== undefined) o[k] = a[k];
          return o;
        });
        return json({ activities: trimmed });
      }

      case 'details': {
        const ids = Array.isArray(body.ids) ? body.ids : [];
        if (!isToken(body.accessToken) || ids.length === 0 || ids.length > 10 || !ids.every((i) => Number.isSafeInteger(i) && (i as number) > 0)) {
          return json({ error: 'bad_request' }, 400);
        }
        const out = await Promise.all(
          (ids as number[]).map(async (id) => {
            const r = await fetch(`${STRAVA}/api/v3/activities/${id}`, { headers: { authorization: `Bearer ${body.accessToken}` } });
            if (!r.ok) return { id, status: r.status };
            const a = (await r.json()) as { calories?: number };
            return { id, calories: typeof a.calories === 'number' ? a.calories : null };
          }),
        );
        if (out.some((o) => 'status' in o && o.status === 401)) return json({ error: 'unauthorized' }, 401);
        return json({ details: out.filter((o) => !('status' in o)) });
      }

      case 'deauthorize': {
        if (!isToken(body.accessToken)) return json({ error: 'bad_request' }, 400);
        const r = await fetch(`${STRAVA}/oauth/deauthorize`, {
          method: 'POST',
          headers: { 'content-type': 'application/x-www-form-urlencoded' },
          body: new URLSearchParams({ access_token: body.accessToken }),
        });
        // Already disconnected counts as done.
        if (!r.ok && r.status !== 401) return fail(r);
        return json({ ok: true });
      }

      default:
        return json({ error: 'bad_request' }, 400);
    }
  } catch {
    return json({ error: 'network' }, 502);
  }
}
