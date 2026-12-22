/**
 * End-to-end test: two players on two "phones" (separate browsers) use the
 * real app against the local Firebase emulators.
 *
 *   npm run test:e2e
 *
 * Needs Playwright with Chromium (npx playwright install chromium) and Java 25+.
 */
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { chromium, devices } = require('playwright');

const PORT = 5180;
const URL = `http://127.0.0.1:${PORT}`;
const PROJECT = 'demo-lockedin';
const FS = `http://127.0.0.1:8080/v1/projects/${PROJECT}/databases/(default)/documents`;

let failures = 0;
const ok = (cond, msg) => {
  console.log(`${cond ? '  ✓' : '  ✗'} ${msg}`);
  if (!cond) failures++;
};

function torontoToday() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Toronto' }).format(new Date());
}
function mondayOf(d) {
  const [y, m, day] = d.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, day));
  dt.setUTCDate(dt.getUTCDate() - ((dt.getUTCDay() + 6) % 7));
  return dt.toISOString().slice(0, 10);
}

const vite = spawn('npx', ['vite', '--port', String(PORT), '--strictPort', '--host', '127.0.0.1'], {
  env: {
    ...process.env,
    VITE_USE_EMULATORS: '1',
    VITE_FIREBASE_API_KEY: 'demo-key',
    VITE_FIREBASE_AUTH_DOMAIN: '127.0.0.1',
    VITE_FIREBASE_PROJECT_ID: PROJECT,
    VITE_FIREBASE_APP_ID: 'demo-app',
    VITE_STRAVA_CLIENT_ID: '99999',
    VITE_FITBIT_CLIENT_ID: '123-test.apps.googleusercontent.com',
  },
  stdio: 'pipe',
  detached: true, // own process group, so we can stop npx and vite together
});
const stopVite = () => {
  try {
    process.kill(-vite.pid);
  } catch {
    /* already stopped */
  }
};
process.on('exit', stopVite);
let viteOut = '';
await new Promise((resolve, reject) => {
  vite.stdout.on('data', (d) => {
    viteOut += d;
    if (viteOut.includes('ready')) resolve();
  });
  vite.stderr.on('data', (d) => (viteOut += d));
  vite.on('exit', () => reject(new Error(`Vite did not start (stop any other "npm run dev" first):\n${viteOut}`)));
});

const browser = await chromium.launch();
const phone = async () => {
  const ctx = await browser.newContext({ ...devices['iPhone 13'], timezoneId: 'America/Toronto' });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => console.log('   page error:', e.message));
  return page;
};

async function signUp(page, sub, name, goal) {
  await page.goto(URL);
  await page.waitForFunction(() => window.__test);
  await page.evaluate(([s, n]) => window.__test.signIn(s, n), [sub, name]);
  await page.getByText('What should friends call you?').waitFor();
  await page.locator('input').first().fill(name);
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByText(goal, { exact: true }).click();
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByText('Do you wear a fitness watch?').waitFor();
  await page.getByText(goal === 'Gain weight' ? 'No watch' : '⌚ Yes, I have a watch', { exact: true }).click();
  await page.getByRole('button', { name: 'Continue' }).click();
  const inputs = page.locator('input');
  await inputs.nth(0).fill('2000');
  await inputs.nth(1).fill('2400');
  await inputs.nth(2).fill('150');
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByText('Join your league').waitFor();
}

try {
  console.log('Two phones, one league');
  const alice = await phone();
  const bob = await phone();

  await signUp(alice, 'alice', 'Alice', 'Lose weight');
  await signUp(bob, 'bob', 'Bob', 'Gain weight');
  ok(true, 'both players signed in and set goals and targets');

  // Alice creates the league
  await alice.getByRole('button', { name: 'Create a league' }).click();
  await alice.locator('input').first().fill('Test League');
  await alice.getByRole('button', { name: 'Create league' }).click();
  await alice.getByText('DAILY SCORE').waitFor();
  await alice.getByRole('link', { name: 'Profile' }).click();
  const code = (await alice.locator('.code-box').first().textContent()).replace('-', '').trim();
  ok(/^[A-HJ-NP-Z2-9]{10}$/.test(code), `league created with a 10-character invite code (${code})`);

  // Bob joins with the code
  await bob.locator('input').first().fill(code);
  await bob.getByRole('button', { name: 'Join league' }).click();
  await bob.getByText('DAILY SCORE').waitFor();
  ok(true, 'Bob joined with the invite code');

  // Alice (admin) starts the season
  await alice.getByRole('link', { name: 'League' }).click();
  await alice.getByText('Start the season').waitFor();
  await alice.getByRole('button', { name: /Start season/ }).click();
  await alice.getByText('Season scheduled').waitFor();
  ok(true, 'admin started the season');
  for (const [who, page] of [['Alice', alice], ['Bob', bob]]) {
    await page.getByRole('dialog', { name: /Season starts|The season is on/ }).waitFor();
    await page.getByRole('button', { name: 'Got it' }).click();
    await page.reload();
    await page.locator('.nav').waitFor();
    await page.waitForTimeout(1500);
    ok((await page.getByRole('button', { name: 'Got it' }).count()) === 0, `${who} got the season rules pop-up, once`);
  }

  const aliceUid = await alice.evaluate(() => window.__test.uid());
  const bobUid = await bob.evaluate(() => window.__test.uid());
  const leagueId = await alice.evaluate(async (uid) => {
    const r = await fetch(`http://127.0.0.1:8080/v1/projects/demo-lockedin/databases/(default)/documents/users/${uid}`, {
      headers: { Authorization: `Bearer ${await window.__test.token()}` },
    });
    return (await r.json()).fields.leagueId.stringValue;
  }, aliceUid);

  // If today isn't a Monday the season starts next week. Move it to this week
  // (test-only, using the emulator's admin access) so we can see live points.
  const monday = mondayOf(torontoToday());
  await fetch(`${FS}/leagues/${leagueId}?updateMask.fieldPaths=seasonStart&updateMask.fieldPaths=schedule`, {
    method: 'PATCH',
    headers: { Authorization: 'Bearer owner', 'Content-Type': 'application/json' },
    body: JSON.stringify({
      fields: {
        seasonStart: { stringValue: monday },
        schedule: {
          mapValue: {
            fields: {
              [monday]: {
                arrayValue: {
                  values: [{ mapValue: { fields: { a: { stringValue: aliceUid }, b: { stringValue: bobUid } } } }],
                },
              },
            },
          },
        },
      },
    }),
  });

  // The test moved the season's start date, so the pop-up may show again for the "new" season
  await alice.waitForTimeout(1500);
  for (const page of [alice, bob]) {
    const gotIt = page.getByRole('button', { name: 'Got it' });
    if (await gotIt.count()) await gotIt.click();
  }

  // Bob opens his matchup and watches
  await bob.getByRole('link', { name: 'Matchup' }).click();
  await bob.locator('.vs-card').waitFor();
  const aliceScoreOnBob = () => bob.locator('.vs-side').first().locator('.vs-score').textContent();
  const sideNames = await bob.locator('.vs-name').allTextContents();
  ok(sideNames.includes('Alice') && sideNames.includes('Bob'), `Bob's matchup is against Alice (${sideNames.join(' vs ')})`);

  const scoreFor = async (name) => {
    const sides = bob.locator('.vs-side');
    for (let i = 0; i < 2; i++) {
      if ((await sides.nth(i).locator('.vs-name').textContent()) === name) return Number(await sides.nth(i).locator('.vs-score').textContent());
    }
    return NaN;
  };
  const before = await scoreFor('Alice');

  // Alice logs food on her phone
  await alice.getByRole('link', { name: 'Today' }).click();
  await alice.getByRole('button', { name: 'Log food' }).first().click();
  await alice.locator('.sheet input').nth(0).fill('Chicken and rice');
  await alice.locator('.sheet input').nth(1).fill('2100');
  await alice.locator('.sheet input').nth(2).fill('150');
  await alice.getByRole('button', { name: 'Log food' }).last().click();
  await alice.getByText('Chicken and rice logged').waitFor();
  ok(true, 'Alice logged food');

  // Bob's screen updates live, no reload
  let after = before;
  for (let i = 0; i < 40 && !(after > before); i++) {
    await bob.waitForTimeout(250);
    after = await scoreFor('Alice');
  }
  ok(after > before, `Bob sees Alice's score update live, no reload (${before} → rising)`);
  await bob.waitForTimeout(1500); // let the count-up animation finish
  // Lose weight: calories in range 37 + protein at target 20 = 57 for today (Monday-only average if today is Monday)
  const todayIdx = (new Date(new Date().toLocaleString('en-US', { timeZone: 'America/Toronto' })).getDay() + 6) % 7;
  const expectedAlice = 57 / (todayIdx + 1);
  const settledAlice = await scoreFor('Alice');
  ok(Math.abs(settledAlice - expectedAlice) < 0.06, `Alice's live week score is exactly right (${settledAlice}, expected ${expectedAlice.toFixed(1)})`);

  // Bob logs a workout, Alice sees it
  await bob.getByRole('link', { name: 'Today' }).click();
  await bob.getByRole('button', { name: 'Log workout' }).first().click();
  await bob.locator('.sheet .grid-3 button', { hasText: 'Strength' }).click();
  await bob.locator('.sheet .chips button', { hasText: '45' }).click();
  await bob.locator('.sheet .segmented button', { hasText: 'Hard' }).click();
  await bob.getByRole('button', { name: 'Log workout' }).last().click();
  await bob.getByText(/Strength logged, 45 min, Hard/).waitFor();
  ok(true, 'Bob logged a workout (banner shown)');

  await alice.getByRole('link', { name: 'Matchup' }).click();
  await alice.locator('.vs-card').waitFor();
  let bobOnAlice = 0;
  for (let i = 0; i < 40 && !(bobOnAlice > 0); i++) {
    await alice.waitForTimeout(250);
    const sides = alice.locator('.vs-side');
    for (let k = 0; k < 2; k++) {
      if ((await sides.nth(k).locator('.vs-name').textContent()) === 'Bob') bobOnAlice = Number(await sides.nth(k).locator('.vs-score').textContent());
    }
  }
  ok(bobOnAlice > 0, `Alice sees Bob's points live`);
  await alice.waitForTimeout(1500);
  const sidesA = alice.locator('.vs-side');
  for (let k = 0; k < 2; k++) {
    if ((await sidesA.nth(k).locator('.vs-name').textContent()) === 'Bob') bobOnAlice = Number(await sidesA.nth(k).locator('.vs-score').textContent());
  }
  // 45 min hard strength = 6 + 11 = 17 points
  const dayIdx = (new Date(new Date().toLocaleString('en-US', { timeZone: 'America/Toronto' })).getDay() + 6) % 7;
  ok(Math.abs(bobOnAlice - 17 / (dayIdx + 1)) < 0.06, `Bob's score on Alice's phone is exactly right (${bobOnAlice})`);

  // Privacy: Bob tries to read Alice's food and targets with his own login
  const peek = await bob.evaluate(
    async ([aliceId]) => {
      const t = await window.__test.token();
      const get = async (path) =>
        (await fetch(`http://127.0.0.1:8080/v1/projects/demo-lockedin/databases/(default)/documents/${path}`, { headers: { Authorization: `Bearer ${t}` } })).status;
      return { foods: await get(`users/${aliceId}/foods`), profile: await get(`users/${aliceId}`) };
    },
    [aliceUid],
  );
  ok(peek.foods === 403 && peek.profile === 403, `Bob CANNOT read Alice's food or targets (HTTP ${peek.foods}, ${peek.profile})`);

  // And nothing about food is in the shared score data Bob can read
  const shared = await bob.evaluate(async ([lid]) => {
    const t = await window.__test.token();
    const r = await fetch(`http://127.0.0.1:8080/v1/projects/demo-lockedin/databases/(default)/documents/leagues/${lid}/scores`, { headers: { Authorization: `Bearer ${t}` } });
    return JSON.stringify(await r.json());
  }, [leagueId]);
  ok(!/Chicken|2100|protein"/.test(shared), 'shared league data holds only points, no food names or calories');

  // ---------------------------------------------------------- watch sync
  console.log('Watch sync (Strava, with Strava itself stood in for)');
  const at = (time) => `${torontoToday()}T${time}Z`;
  const fnCalls = [];
  await alice.route('https://www.strava.com/oauth/authorize**', (route) => {
    const q = new globalThis.URL(route.request().url()).searchParams;
    route.fulfill({
      status: 302,
      headers: { location: `${URL}/strava?state=${q.get('state')}&code=testcode&scope=read,activity:read_all` },
    });
  });
  await alice.route('**/.netlify/functions/strava', async (route) => {
    const body = JSON.parse(route.request().postData() || '{}');
    fnCalls.push(body.action);
    const reply = (o) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(o) });
    if (body.action === 'exchange' || body.action === 'refresh') {
      return reply({ accessToken: 'acc', refreshToken: 'ref', expiresAt: Math.floor(Date.now() / 1000) + 21600, athleteId: 7, athleteName: 'Alice' });
    }
    if (body.action === 'activities') {
      return reply({
        activities: [
          { id: 9001, name: 'Lunch Run', sport_type: 'Run', start_date_local: at('12:00:00'), moving_time: 1800, elapsed_time: 1900, perceived_exertion: 9,
            distance: 5600, average_heartrate: 158, max_heartrate: 176, total_elevation_gain: 40, average_speed: 3.11, calories: 410, start_latlng: [43.6, -79.4], map: { summary_polyline: 'abc' } },
          { id: 9002, name: 'Evening Yoga', sport_type: 'Yoga', start_date_local: at('19:00:00'), moving_time: 1200, elapsed_time: 1200 },
          { id: 9003, name: 'Oops', sport_type: 'Walk', start_date_local: at('08:00:00'), moving_time: 60, elapsed_time: 60 },
          { id: 9004, name: 'Old Ride', sport_type: 'Ride', start_date_local: '2020-01-01T08:00:00Z', moving_time: 3600, elapsed_time: 3600 },
        ],
      });
    }
    return reply({ ok: true });
  });

  await alice.getByRole('link', { name: 'Fitness' }).click();
  await alice.getByRole('button', { name: 'Connect with Strava' }).click();
  await alice.getByText(/Strava connected · 2 workouts added/).waitFor({ timeout: 20000 });
  ok(true, 'Alice connected Strava and 2 workouts came in (too-short and old ones skipped)');

  await alice.getByRole('link', { name: 'Today' }).click();
  await alice.locator('.tag-strava').first().waitFor();
  ok((await alice.locator('.tag-strava').count()) === 2, 'imported workouts show on Today with a Strava tag');
  if (process.env.E2E_SHOTS) {
    await alice.waitForTimeout(1200);
    await alice.locator('.tag-strava').first().scrollIntoViewIfNeeded();
    await alice.screenshot({ path: `${process.env.E2E_SHOTS}/strava-today.png` });
    await alice.locator('.tag-strava').first().click();
    await alice.waitForTimeout(500);
    await alice.screenshot({ path: `${process.env.E2E_SHOTS}/strava-edit.png` });
    await alice.keyboard.press('Escape');
    await alice.goto(`${URL}/fitness`);
  }

  await alice.getByRole('link', { name: 'Fitness' }).click();
  await alice.getByRole('button', { name: 'Sync now' }).click();
  await alice.getByText('Up to date. No new workouts.').waitFor();
  ok(true, 'syncing again does not add the same workouts twice');

  // The run's details show on the Fitness tab
  await alice.getByText('Lunch Run').waitFor();
  const runCard = await alice.locator('.fit-workout', { hasText: 'Lunch Run' }).textContent();
  ok(/5\.60? km/.test(runCard) && /158 bpm/.test(runCard) && /410 cal/.test(runCard), 'Fitness tab shows the run: distance, heart rate, calories');
  const savedRun = await alice.evaluate(async ([uid]) => {
    const t = await window.__test.token();
    const r = await fetch(`http://127.0.0.1:8080/v1/projects/demo-lockedin/databases/(default)/documents/users/${uid}/workouts/strava_9001`, { headers: { Authorization: `Bearer ${t}` } });
    return JSON.stringify(await r.json());
  }, [aliceUid]);
  ok(/avgHr/.test(savedRun) && !/latlng|polyline|summary_/.test(savedRun), 'workout stats are saved, maps and GPS are not');
  if (process.env.E2E_SHOTS) {
    await alice.screenshot({ path: `${process.env.E2E_SHOTS}/fitness-tab.png`, fullPage: true });
  }

  // Points: lose-weight cardio 30 of 30 min, hard = 22; yoga = stretch bonus 4; plus food 52
  let aliceToday = null;
  for (let i = 0; i < 40; i++) {
    aliceToday = await alice.evaluate(
      async ([lid, uid, week, day]) => {
        const t = await window.__test.token();
        const r = await fetch(
          `http://127.0.0.1:8080/v1/projects/demo-lockedin/databases/(default)/documents/leagues/${lid}/scores/${uid}_${week}`,
          { headers: { Authorization: `Bearer ${t}` } },
        );
        const d = (await r.json()).fields?.days?.mapValue?.fields?.[day]?.mapValue?.fields;
        const n = (f) => Number(f?.integerValue ?? f?.doubleValue ?? 0);
        return d ? { car: n(d.car), bon: n(d.bon), total: n(d.cal) + n(d.pro) + n(d.str) + n(d.car) + n(d.bon) } : null;
      },
      [leagueId, aliceUid, mondayOf(torontoToday()), torontoToday()],
    );
    if (aliceToday?.car > 0 && aliceToday?.bon > 0) break;
    await alice.waitForTimeout(250);
  }
  ok(
    aliceToday && Math.abs(aliceToday.car - 18) < 0.01 && aliceToday.bon === 3 && Math.abs(aliceToday.total - 78) < 0.01,
    `Strava workouts score exactly like logged ones (cardio ${aliceToday?.car}, bonus ${aliceToday?.bon}, day ${aliceToday?.total})`,
  );

  const peekStrava = await bob.evaluate(async ([aliceId]) => {
    const t = await window.__test.token();
    const get = async (path) =>
      (await fetch(`http://127.0.0.1:8080/v1/projects/demo-lockedin/databases/(default)/documents/${path}`, { headers: { Authorization: `Bearer ${t}` } })).status;
    return { conn: await get(`users/${aliceId}/integrations/strava`), workouts: await get(`users/${aliceId}/workouts`) };
  }, [aliceUid]);
  ok(peekStrava.conn === 403 && peekStrava.workouts === 403, `Bob CANNOT read Alice's Strava connection or workouts (HTTP ${peekStrava.conn}, ${peekStrava.workouts})`);

  // ------------------------------------------------- Apple Health link + shared totals
  console.log('Fitness: Apple Health Shortcut link and shared totals');
  await alice.goto(`${URL}/health#d=${torontoToday()}&steps=11,204&acal=640&rcal=1500&ex=52&dist=8.4 km&rhr=54&hrv=61&sleep=7 hr 20 min&deep=3720&rem=1:35:00`);
  await alice.getByText(/Apple Health synced · 11,204 steps/).waitFor({ timeout: 15000 });
  ok(alice.url().endsWith('/fitness'), 'the Shortcut link saves the numbers and lands on Fitness (numbers removed from the address)');
  await alice.getByText('7 h').first().waitFor();

  let fit = null;
  for (let i = 0; i < 40; i++) {
    fit = await bob.evaluate(
      async ([lid, aliceId, week, day]) => {
        const t = await window.__test.token();
        const get = (path) => fetch(`http://127.0.0.1:8080/v1/projects/demo-lockedin/databases/(default)/documents/${path}`, { headers: { Authorization: `Bearer ${t}` } });
        const r = await get(`leagues/${lid}/fitness/${aliceId}_${week}`);
        const body = await r.json();
        const d = body.fields?.days?.mapValue?.fields?.[day]?.mapValue?.fields;
        const n = (f) => Number(f?.integerValue ?? f?.doubleValue ?? 0);
        return {
          status: r.status,
          day: d ? { cal: n(d.cal), min: n(d.min), steps: n(d.steps), n: n(d.n) } : null,
          raw: JSON.stringify(body),
          daily: (await get(`users/${aliceId}/daily/${day}`)).status,
        };
      },
      [leagueId, aliceUid, mondayOf(torontoToday()), torontoToday()],
    );
    if (fit.day?.steps === 11204) break;
    await bob.waitForTimeout(250);
  }
  ok(
    fit.status === 200 && fit.day?.steps === 11204 && fit.day?.cal === 640 && fit.day?.min === 52 && fit.day?.n === 2,
    `Bob can see Alice's shared daily totals (${JSON.stringify(fit.day)})`,
  );
  ok(!/hrv|restingHr|sleep|"54"|"61"/.test(fit.raw), 'shared totals hold no heart rate or sleep');
  ok(fit.daily === 403, `Bob CANNOT read Alice's private watch stats (HTTP ${fit.daily})`);

  // Whoever said "no watch" turns it on mid-week: the week becomes out of 200 for both
  const watchOn = async (page, uid) => {
    await page.getByRole('link', { name: 'Profile' }).click();
    await page.getByRole('button', { name: /I have a watch/ }).click();
    for (let i = 0; i < 40; i++) {
      const r = await fetch(`${FS}/leagues/${leagueId}/scores/${uid}_${monday}`, { headers: { Authorization: 'Bearer owner' } });
      const f = (await r.json()).fields;
      if (f?.watch?.booleanValue === true) return true;
      await page.waitForTimeout(250);
    }
    return false;
  };
  ok(await watchOn(alice, aliceUid), 'turning the watch on mid-week is saved for this week');
  await bob.getByRole('link', { name: 'Profile' }).click();
  await bob.getByRole('button', { name: /I have a watch/ }).click();
  await alice.getByRole('link', { name: 'Today' }).click();
  await alice.getByText('/ 200 pts').first().waitFor({ timeout: 10000 });
  ok(true, "Alice's day is now out of 200");
  await alice.getByRole('button', { name: /See your points/ }).click();
  const pts = alice.getByRole('dialog', { name: "Today's points" });
  await pts.waitFor();
  const rowPts = await pts.locator('.points-head .metric-pts').allTextContents();
  const rowSum = rowPts.reduce((s, t) => s + parseFloat(t), 0);
  const shown = parseFloat(await pts.locator('.points-total').textContent());
  ok(rowPts.length === 10 && Math.abs(rowSum - shown) < 0.6, `the points breakdown adds up (${rowSum.toFixed(1)} vs ${shown})`);
  await pts.getByRole('button', { name: 'Close' }).click();
  await alice.getByRole('link', { name: 'Fitness' }).click();

  await bob.getByRole('link', { name: 'League' }).click();
  await bob.getByRole('button', { name: 'Fitness', exact: true }).click();
  await bob.getByRole('tab', { name: 'Steps' }).click();
  await bob.locator('.lb-row', { hasText: '11,204' }).waitFor({ timeout: 10000 });
  ok(true, "Alice's steps show on Bob's League → Fitness board");
  if (process.env.E2E_SHOTS) await bob.screenshot({ path: `${process.env.E2E_SHOTS}/league-fitness.png` });

  await alice.getByRole('button', { name: 'Disconnect Strava' }).click();
  await alice.getByRole('button', { name: 'Disconnect', exact: true }).click();
  await alice.getByRole('button', { name: 'Connect with Strava' }).waitFor();
  ok(fnCalls.includes('deauthorize'), 'disconnecting also tells Strava to remove access');

  // ---------------------------------------------------------- Fitbit (through Google's Health API)
  console.log('Fitbit (with Google stood in for)');
  const fitCalls = [];
  let authUrl = null;
  await alice.route('https://accounts.google.com/o/oauth2/v2/auth**', (route) => {
    authUrl = new globalThis.URL(route.request().url());
    route.fulfill({ status: 302, headers: { location: `${URL}/fitbit?state=${authUrl.searchParams.get('state')}&code=4/testcode` } });
  });
  await alice.route('**/.netlify/functions/fitbit', async (route) => {
    const body = JSON.parse(route.request().postData() || '{}');
    fitCalls.push(body);
    const reply = (o) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(o) });
    if (body.action === 'exchange') return reply({ accessToken: 'ya29', refreshToken: '1//r', expiresAt: Math.floor(Date.now() / 1000) + 3600 });
    if (body.action === 'day') {
      const today = body.date === torontoToday();
      return reply({
        date: body.date,
        stats: today ? { steps: 12001, activeCal: 700, totalCal: 2400, exerciseMin: 61, restingHr: 52, sleepMin: 450 } : { steps: 8000 },
        exercises: today
          ? [
              { id: 'w1', name: 'Weights', type: 'STRENGTH_TRAINING', seconds: 2700, avgHr: 150, calories: 300 },
              { id: 'w2', name: 'Drive', type: 'DRIVING', seconds: 1800 },
            ]
          : [],
      });
    }
    return reply({ ok: true });
  });

  await alice.getByRole('button', { name: 'Connect Fitbit' }).click();
  await alice.getByText(/Fitbit connected · 1 workout added/).waitFor({ timeout: 20000 });
  ok(
    authUrl?.searchParams.get('access_type') === 'offline' &&
      /googlehealth\.sleep\.readonly/.test(authUrl.searchParams.get('scope')) &&
      !/location|profile/.test(authUrl.searchParams.get('scope')),
    'Fitbit signs in with Google, read-only, never asking for location or profile',
  );
  ok(fitCalls.find((c) => c.action === 'exchange')?.verifier?.length > 40, 'the sign-in is protected with PKCE');
  ok(true, 'Fitbit connected: the strength workout came in, the drive was skipped');

  await alice.getByRole('link', { name: 'Today' }).click();
  await alice.locator('.tag-fitbit').first().waitFor();
  let aliceStr = null;
  for (let i = 0; i < 40; i++) {
    aliceStr = await alice.evaluate(
      async ([lid, uid, week, day]) => {
        const t = await window.__test.token();
        const r = await fetch(
          `http://127.0.0.1:8080/v1/projects/demo-lockedin/databases/(default)/documents/leagues/${lid}/scores/${uid}_${week}`,
          { headers: { Authorization: `Bearer ${t}` } },
        );
        const d = (await r.json()).fields?.days?.mapValue?.fields?.[day]?.mapValue?.fields;
        return Number(d?.str?.integerValue ?? d?.str?.doubleValue ?? 0);
      },
      [leagueId, aliceUid, mondayOf(torontoToday()), torontoToday()],
    );
    if (aliceStr > 0) break;
    await alice.waitForTimeout(250);
  }
  ok(aliceStr > 0, `the Fitbit workout scores strength points (${aliceStr})`);

  await alice.getByRole('link', { name: 'Fitness' }).click();
  await alice.getByText('12,001').first().waitFor({ timeout: 10000 });
  ok(true, "Fitbit's all-day numbers show on the Fitness tab");
  if (process.env.E2E_SHOTS) await alice.screenshot({ path: `${process.env.E2E_SHOTS}/fitbit.png`, fullPage: true });

  await alice.getByRole('button', { name: 'Disconnect Fitbit' }).click();
  await alice.getByRole('button', { name: 'Disconnect', exact: true }).click();
  await alice.getByRole('button', { name: 'Connect Fitbit' }).waitFor();
  ok(fitCalls.some((c) => c.action === 'revoke'), 'disconnecting also revokes Google access');
} catch (e) {
  console.error(e);
  failures++;
  if (process.env.E2E_SHOTS) {
    const pages = browser.contexts().map((c) => c.pages()[0]);
    for (const [i, p] of pages.entries()) await p?.screenshot({ path: `${process.env.E2E_SHOTS}/fail-${i}.png` });
  }
} finally {
  await browser.close();
  stopVite();
}

console.log(failures ? `\n${failures} check(s) failed` : '\nAll end-to-end checks passed');
process.exit(failures ? 1 : 0);
