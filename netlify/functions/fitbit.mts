/**
 * Fitbit helper (Netlify Function, free tier). Keeps the Fitbit client secret
 * off the phone and turns Fitbit's replies into a few plain numbers. Stores nothing.
 *
 * POST /.netlify/functions/fitbit with JSON { action, ... }:
 *   exchange  { code, verifier, redirectUri } -> tokens
 *   refresh   { refreshToken }                -> fresh tokens (Fitbit refresh tokens work once)
 *   day       { accessToken, date }           -> that day's all-day stats
 *   revoke    { token }                       -> disconnects the app from the player's Fitbit
 *
 * Only these scopes are ever asked for: activity, heartrate, sleep,
 * oxygen_saturation, respiratory_rate, cardio_fitness. Never location,
 * weight or profile (which holds the birthday).
 */

declare const process: { env: Record<string, string | undefined> };

const API = 'https://api.fitbit.com';

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', 'cache-control': 'no-store' },
  });
}

const isToken = (v: unknown): v is string => typeof v === 'string' && v.length > 0 && v.length <= 2048 && /^[A-Za-z0-9._~+/=-]+$/.test(v);
const isDate = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v);

function fail(status: number): Response {
  if (status === 401 || status === 400) return json({ error: 'unauthorized' }, 401);
  if (status === 429) return json({ error: 'rate_limited' }, 429);
  return json({ error: 'fitbit_error', status }, 502);
}

async function token(params: Record<string, string>, clientId: string, secret: string): Promise<Response> {
  const r = await fetch(`${API}/oauth2/token`, {
    method: 'POST',
    headers: {
      'content-type': 'application/x-www-form-urlencoded',
      authorization: `Basic ${btoa(`${clientId}:${secret}`)}`,
    },
    body: new URLSearchParams({ client_id: clientId, ...params }),
  });
  if (!r.ok) return fail(r.status);
  const t = (await r.json()) as { access_token: string; refresh_token: string; expires_in: number; user_id?: string };
  return json({
    accessToken: t.access_token,
    refreshToken: t.refresh_token,
    expiresAt: Math.floor(Date.now() / 1000) + Number(t.expires_in || 0),
  });
}

const n = (v: unknown): number | undefined => {
  const x = typeof v === 'string' ? Number(v) : v;
  return typeof x === 'number' && Number.isFinite(x) && x > 0 ? x : undefined;
};

/** Fitbit gives VO2 max as "44-48" or "45". */
export function vo2(v: unknown): number | undefined {
  if (typeof v === 'number') return n(v);
  if (typeof v !== 'string') return undefined;
  const parts = v.split('-').map(Number).filter((x) => Number.isFinite(x) && x > 0);
  return parts.length ? parts.reduce((a, b) => a + b, 0) / parts.length : undefined;
}

/** Turns Fitbit's replies into the app's numbers. Exported for tests. */
export function normalize(r: {
  activity?: { summary?: Record<string, unknown> };
  sleep?: { summary?: { totalMinutesAsleep?: number; stages?: { deep?: number; rem?: number; light?: number; wake?: number } } };
  hrv?: { hrv?: { value?: { dailyRmssd?: number } }[] };
  spo2?: { value?: { avg?: number } } | { value?: { avg?: number } }[];
  br?: { br?: { value?: { breathingRate?: number } }[] };
  cardio?: { cardioScore?: { value?: { vo2Max?: string | number } }[] };
}): Record<string, number> {
  const s = r.activity?.summary ?? {};
  const dist = Array.isArray(s.distances)
    ? (s.distances as { activity?: string; distance?: number }[]).find((d) => d.activity === 'total')?.distance
    : undefined;
  const veryActive = n(s.veryActiveMinutes) ?? 0;
  const fairlyActive = n(s.fairlyActiveMinutes) ?? 0;
  const stages = r.sleep?.summary?.stages;
  const spo2 = Array.isArray(r.spo2) ? r.spo2[0] : r.spo2;
  const out: Record<string, number | undefined> = {
    steps: n(s.steps),
    activeCal: n(s.activityCalories),
    restingCal: n(s.caloriesBMR),
    totalCal: n(s.caloriesOut),
    exerciseMin: veryActive + fairlyActive || undefined,
    distanceKm: n(dist),
    floors: n(s.floors),
    restingHr: n(s.restingHeartRate),
    hrv: n(r.hrv?.hrv?.[0]?.value?.dailyRmssd),
    spo2: n(spo2?.value?.avg),
    respRate: n(r.br?.br?.[0]?.value?.breathingRate),
    vo2max: vo2(r.cardio?.cardioScore?.[0]?.value?.vo2Max),
    sleepMin: n(r.sleep?.summary?.totalMinutesAsleep),
    deepMin: n(stages?.deep),
    remMin: n(stages?.rem),
    lightMin: n(stages?.light),
    awakeMin: n(stages?.wake),
  };
  const clean: Record<string, number> = {};
  for (const [k, v] of Object.entries(out)) if (v !== undefined) clean[k] = v;
  return clean;
}

export default async function handler(req: Request): Promise<Response> {
  if (req.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);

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

  const clientId = process.env.FITBIT_CLIENT_ID || process.env.VITE_FITBIT_CLIENT_ID;
  const secret = process.env.FITBIT_CLIENT_SECRET;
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
      case 'exchange': {
        const redirect = typeof body.redirectUri === 'string' ? body.redirectUri : '';
        let sameSite = false;
        try {
          sameSite = new URL(redirect).host === new URL(req.url).host;
        } catch {
          sameSite = false;
        }
        if (!isToken(body.code) || !isToken(body.verifier) || !sameSite) return json({ error: 'bad_request' }, 400);
        return await token(
          { grant_type: 'authorization_code', code: body.code, code_verifier: body.verifier, redirect_uri: redirect },
          clientId,
          secret,
        );
      }

      case 'refresh':
        if (!isToken(body.refreshToken)) return json({ error: 'bad_request' }, 400);
        return await token({ grant_type: 'refresh_token', refresh_token: body.refreshToken }, clientId, secret);

      case 'day': {
        if (!isToken(body.accessToken) || !isDate(body.date)) return json({ error: 'bad_request' }, 400);
        const d = body.date;
        const headers = { authorization: `Bearer ${body.accessToken}` };
        const paths = {
          activity: `/1/user/-/activities/date/${d}.json`,
          sleep: `/1.2/user/-/sleep/date/${d}.json`,
          hrv: `/1/user/-/hrv/date/${d}.json`,
          spo2: `/1/user/-/spo2/date/${d}.json`,
          br: `/1/user/-/br/date/${d}.json`,
          cardio: `/1/user/-/cardioscore/date/${d}.json`,
        };
        const entries = Object.entries(paths);
        const replies = await Promise.all(entries.map(([, p]) => fetch(`${API}${p}`, { headers })));
        // The activity summary is required; the rest depend on the watch model.
        const main = replies[0];
        if (!main.ok) return fail(main.status);
        const data: Record<string, unknown> = {};
        await Promise.all(
          replies.map(async (r, i) => {
            if (r.ok) {
              try {
                data[entries[i][0]] = await r.json();
              } catch {
                /* skip */
              }
            }
          }),
        );
        return json({ date: d, stats: normalize(data as Parameters<typeof normalize>[0]) });
      }

      case 'revoke': {
        if (!isToken(body.token)) return json({ error: 'bad_request' }, 400);
        const r = await fetch(`${API}/oauth2/revoke`, {
          method: 'POST',
          headers: {
            'content-type': 'application/x-www-form-urlencoded',
            authorization: `Basic ${btoa(`${clientId}:${secret}`)}`,
          },
          body: new URLSearchParams({ token: body.token }),
        });
        if (!r.ok && r.status !== 401 && r.status !== 400) return fail(r.status);
        return json({ ok: true });
      }

      default:
        return json({ error: 'bad_request' }, 400);
    }
  } catch {
    return json({ error: 'network' }, 502);
  }
}
