/**
 * Fitbit / Pixel Watch helper (Netlify Function, free tier), through Google's
 * Health API (the old Fitbit Web API was turned off on Nov 2, 2026). Keeps the
 * Google client secret off the phone and turns Google's replies into a few
 * plain numbers. Stores nothing.
 *
 * POST /.netlify/functions/fitbit with JSON { action, ... }:
 *   exchange  { code, verifier, redirectUri } -> tokens
 *   refresh   { refreshToken }                -> a fresh access token
 *   day       { accessToken, date }           -> that day's all-day stats + workouts
 *   revoke    { token }                       -> disconnects the app from the player's Google account
 *
 * Only read-only scopes for activity, health metrics and sleep are asked for.
 * Never location (exercise GPS), profile (birthday, weight) or anything else.
 */

declare const process: { env: Record<string, string | undefined> };

const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const REVOKE_URL = 'https://oauth2.googleapis.com/revoke';
const API = 'https://health.googleapis.com/v4/users/me/dataTypes';

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', 'cache-control': 'no-store' },
  });
}

const isToken = (v: unknown): v is string => typeof v === 'string' && v.length > 0 && v.length <= 4096 && /^[A-Za-z0-9._~+/=-]+$/.test(v);
const isDate = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v);

function fail(status: number): Response {
  if (status === 401 || status === 400) return json({ error: 'unauthorized' }, 401);
  // Google says no: API not turned on, or the player isn't on the app's test-user list.
  if (status === 403) return json({ error: 'blocked' }, 403);
  if (status === 429) return json({ error: 'rate_limited' }, 429);
  return json({ error: 'google_error', status }, 502);
}

async function token(params: Record<string, string>, clientId: string, secret: string): Promise<Response> {
  const r = await fetch(TOKEN_URL, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: clientId, client_secret: secret, ...params }),
  });
  if (!r.ok) return fail(r.status);
  const t = (await r.json()) as { access_token: string; refresh_token?: string; expires_in: number };
  // Google only sends a refresh token on the first exchange; refreshes keep the old one.
  return json({
    accessToken: t.access_token,
    ...(t.refresh_token ? { refreshToken: t.refresh_token } : {}),
    expiresAt: Math.floor(Date.now() / 1000) + Number(t.expires_in || 0),
  });
}

// ------------------------------------------------------------------ dates

export function nextDay(d: string): string {
  const t = new Date(`${d}T12:00:00Z`);
  t.setUTCDate(t.getUTCDate() + 1);
  return t.toISOString().slice(0, 10);
}

const civil = (d: string) => {
  const [year, month, day] = d.split('-').map(Number);
  return { date: { year, month, day } };
};

// ------------------------------------------------------------------ numbers

const n = (v: unknown): number | undefined => {
  const x = typeof v === 'string' ? Number(v) : v;
  return typeof x === 'number' && Number.isFinite(x) && x > 0 ? x : undefined;
};
const round = (v: number | undefined, digits = 0) => (v === undefined ? undefined : Math.round(v * 10 ** digits) / 10 ** digits);

/** "1834s" or "1834.5s" -> seconds. */
export function seconds(v: unknown): number | undefined {
  if (typeof v !== 'string') return undefined;
  const m = /^(\d+(?:\.\d+)?)s$/.exec(v);
  return m ? n(Number(m[1])) : undefined;
}

type Obj = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

export interface Replies {
  steps?: Obj;
  totalCal?: Obj;
  activeCal?: Obj;
  distance?: Obj;
  floors?: Obj;
  activeMin?: Obj;
  restingHr?: Obj;
  hrv?: Obj;
  spo2?: Obj;
  resp?: Obj;
  vo2?: Obj;
  sleep?: Obj;
  exercise?: Obj;
}

/** A workout as the app gets it. Never any GPS. */
export interface HealthExercise {
  id: string;
  name: string;
  type: string;
  seconds: number;
  distanceKm?: number;
  avgHr?: number;
  calories?: number;
  elevM?: number;
  avgKmh?: number;
}

/** Google's ids can be long: keep a short, safe, stable one. */
export function shortId(name: unknown): string | null {
  if (typeof name !== 'string') return null;
  const last = name.split('/').pop() ?? '';
  const safe = last.replace(/[^A-Za-z0-9_-]/g, '');
  if (!safe) return null;
  return safe.length <= 24 ? safe : safe.slice(-24);
}

export function exercises(reply: Obj | undefined): HealthExercise[] {
  const out: HealthExercise[] = [];
  for (const p of reply?.dataPoints ?? []) {
    const e = p?.exercise;
    const id = shortId(p?.name);
    if (!e || !id) continue;
    const start = Date.parse(e.interval?.startTime ?? '');
    const end = Date.parse(e.interval?.endTime ?? '');
    const secs = seconds(e.activeDuration) ?? (Number.isFinite(start) && Number.isFinite(end) && end > start ? (end - start) / 1000 : undefined);
    if (!secs) continue;
    const m = e.metricsSummary ?? {};
    const mmps = n(m.averageSpeedMillimetersPerSecond);
    out.push({
      id,
      name: (typeof e.displayName === 'string' ? e.displayName : '').slice(0, 80),
      type: typeof e.exerciseType === 'string' ? e.exerciseType.slice(0, 40) : 'OTHER',
      seconds: Math.round(secs),
      distanceKm: round(n(m.distanceMillimeters) !== undefined ? n(m.distanceMillimeters)! / 1e6 : undefined, 2),
      avgHr: round(n(m.averageHeartRateBeatsPerMinute)),
      calories: round(n(m.caloriesKcal)),
      elevM: round(n(m.elevationGainMillimeters) !== undefined ? n(m.elevationGainMillimeters)! / 1000 : undefined),
      avgKmh: round(mmps !== undefined ? mmps * 0.0036 : undefined, 1),
    });
  }
  for (const x of out) for (const k of Object.keys(x) as (keyof HealthExercise)[]) if (x[k] === undefined) delete x[k];
  return out;
}

/** The main sleep that ended on this day (or the longest one). */
function mainSleep(reply: Obj | undefined): Obj | undefined {
  const all = (reply?.dataPoints ?? []).map((p: Obj) => p?.sleep).filter(Boolean) as Obj[];
  return all.find((s) => s.metadata?.mainSleep) ?? all.sort((a, b) => (n(b.summary?.minutesAsleep) ?? 0) - (n(a.summary?.minutesAsleep) ?? 0))[0];
}

const rollup = (reply: Obj | undefined) => reply?.rollupDataPoints?.[0] ?? {};
const daily = (reply: Obj | undefined, key: string) => reply?.dataPoints?.[0]?.[key] ?? {};

/** Turns Google's replies into the app's numbers. Exported for tests. */
export function normalize(r: Replies): Record<string, number> {
  const total = n(rollup(r.totalCal).totalCalories?.kcalSum);
  const active = n(rollup(r.activeCal).activeEnergyBurned?.kcalSum);
  const levels = (rollup(r.activeMin).activeMinutes?.activeMinutesRollupByActivityLevel ?? []) as Obj[];
  const exerciseMin = levels
    .filter((l) => l.activityLevel === 'MODERATE' || l.activityLevel === 'VIGOROUS')
    .reduce((s, l) => s + (n(l.activeMinutesSum) ?? 0), 0);
  const mm = n(rollup(r.distance).distance?.millimetersSum);
  const sleep = mainSleep(r.sleep);
  const stage = (t: string) => n((sleep?.summary?.stagesSummary ?? []).find((s: Obj) => s.type === t)?.minutes);

  const out: Record<string, number | undefined> = {
    steps: n(rollup(r.steps).steps?.countSum),
    totalCal: round(total),
    activeCal: round(active),
    restingCal: total !== undefined && active !== undefined && total > active ? Math.round(total - active) : undefined,
    exerciseMin: exerciseMin || undefined,
    distanceKm: round(mm !== undefined ? mm / 1e6 : undefined, 2),
    floors: n(rollup(r.floors).floors?.countSum),
    restingHr: n(daily(r.restingHr, 'dailyRestingHeartRate').beatsPerMinute),
    hrv: round(n(daily(r.hrv, 'dailyHeartRateVariability').averageHeartRateVariabilityMilliseconds)),
    spo2: round(n(daily(r.spo2, 'dailyOxygenSaturation').averagePercentage), 1),
    respRate: round(n(daily(r.resp, 'dailyRespiratoryRate').breathsPerMinute), 1),
    vo2max: round(n(daily(r.vo2, 'dailyVo2Max').vo2Max), 1),
    sleepMin: n(sleep?.summary?.minutesAsleep),
    deepMin: stage('DEEP'),
    remMin: stage('REM'),
    lightMin: stage('LIGHT'),
    awakeMin: stage('AWAKE'),
  };
  const clean: Record<string, number> = {};
  for (const [k, v] of Object.entries(out)) if (v !== undefined) clean[k] = v;
  return clean;
}

/** Every request one day needs. Exported for tests. */
export function dayRequests(d: string): { key: keyof Replies; url: string; body?: unknown }[] {
  const end = nextDay(d);
  const roll = (type: string) => ({
    url: `${API}/${type}/dataPoints:dailyRollUp`,
    body: { range: { start: civil(d), end: civil(end) }, windowSizeDays: 1 },
  });
  const list = (type: string, filter: string, pageSize?: number) => ({
    url: `${API}/${type}/dataPoints?${new URLSearchParams({ filter, ...(pageSize ? { pageSize: String(pageSize) } : {}) })}`,
  });
  const byDate = (type: string) => {
    const f = type.replace(/-/g, '_');
    return list(type, `${f}.date >= "${d}" AND ${f}.date < "${end}"`);
  };
  return [
    { key: 'steps', ...roll('steps') },
    { key: 'totalCal', ...roll('total-calories') },
    { key: 'activeCal', ...roll('active-energy-burned') },
    { key: 'distance', ...roll('distance') },
    { key: 'floors', ...roll('floors') },
    { key: 'activeMin', ...roll('active-minutes') },
    { key: 'restingHr', ...byDate('daily-resting-heart-rate') },
    { key: 'hrv', ...byDate('daily-heart-rate-variability') },
    { key: 'spo2', ...byDate('daily-oxygen-saturation') },
    { key: 'resp', ...byDate('daily-respiratory-rate') },
    { key: 'vo2', ...byDate('daily-vo2-max') },
    { key: 'sleep', ...list('sleep', `sleep.interval.civil_end_time >= "${d}" AND sleep.interval.civil_end_time < "${end}"`) },
    { key: 'exercise', ...list('exercise', `exercise.interval.civil_start_time >= "${d}" AND exercise.interval.civil_start_time < "${end}"`, 25) },
  ];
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
        const headers = { authorization: `Bearer ${body.accessToken}` };
        const reqs = dayRequests(body.date);
        const replies = await Promise.all(
          reqs.map((q) =>
            fetch(
              q.url,
              q.body
                ? { method: 'POST', headers: { ...headers, 'content-type': 'application/json' }, body: JSON.stringify(q.body) }
                : { headers },
            ).catch(() => null),
          ),
        );
        // Steps decide whether the connection works; the rest depend on the watch model.
        const main = replies[0];
        if (!main) return json({ error: 'network' }, 502);
        if (!main.ok) return fail(main.status);
        const data: Replies = {};
        await Promise.all(
          replies.map(async (r, i) => {
            if (r?.ok) {
              try {
                data[reqs[i].key] = await r.json();
              } catch {
                /* skip */
              }
            }
          }),
        );
        return json({ date: body.date, stats: normalize(data), exercises: exercises(data.exercise) });
      }

      case 'revoke': {
        if (!isToken(body.token)) return json({ error: 'bad_request' }, 400);
        const r = await fetch(REVOKE_URL, {
          method: 'POST',
          headers: { 'content-type': 'application/x-www-form-urlencoded' },
          body: new URLSearchParams({ token: body.token }),
        });
        if (!r.ok && r.status !== 400) return fail(r.status);
        return json({ ok: true });
      }

      default:
        return json({ error: 'bad_request' }, 400);
    }
  } catch {
    return json({ error: 'network' }, 502);
  }
}
