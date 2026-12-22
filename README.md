# Locked In

Fantasy football, but the players are you and your friends. You earn points from food and workouts, face one friend a week, and climb the league table.

- Private leagues of 2 to 12 people
- Works on Android Chrome and iPhone Safari and installs to the home screen
- Logging takes a few seconds, works offline, and syncs later
- Your food, workouts and targets stay private. Friends only see your points.
- No ads, no analytics, no trackers. Runs on Firebase's free plan.

---

## Contents

1. [Try the demo](#1-try-the-demo)
2. [Set up Firebase](#2-set-up-firebase-about-10-minutes)
3. [Put it online with Netlify](#3-put-it-online-with-netlify-about-10-minutes)
4. [Make Google sign-in work on phones](#4-make-google-sign-in-work-on-phones-important)
5. [Install it on your phone](#5-install-it-on-your-phone)
6. [Your first real test with a friend](#6-your-first-real-test-with-a-friend)
   - [Optional: the Fitness tab and watch sync](#optional-the-fitness-tab-and-watch-sync)
7. [Running the tests](#7-running-the-tests)
8. [How it works](#8-how-it-works)
9. [Troubleshooting](#9-troubleshooting)

---

## 1. Try the demo

The demo has 12 fake players and a season already in week 4, so you can see every screen without setting anything up.

On your computer you need **Node.js 22 or newer** (download it from nodejs.org). Then, in a terminal, inside this folder:

```bash
npm install
```

```bash
npm run dev
```

Open http://localhost:5173 and tap **Try the demo league**. Once the app is online (step 3), the demo also works there: add `/?demo=1` to your site address.

---

## 2. Set up Firebase (about 10 minutes)

Firebase stores the data and handles Google sign-in. The free **Spark** plan is enough; you never need to add a credit card.

### 2a. Create the project

1. Go to **https://console.firebase.google.com** and sign in with your Google account.
2. Click **Create a project** (or **Add project**).
3. Name it, for example `locked-in`. Click **Continue**.
4. When asked about **Google Analytics**, turn it **off** (Locked In uses no trackers). Click **Create project**, then **Continue**.

### 2b. Turn on Google sign-in

1. In the left menu click **Build → Authentication**, then **Get started**.
2. On the **Sign-in method** tab click **Google**.
3. Flip the switch to **Enable**, pick your email as the **Project support email**, and click **Save**.

### 2c. Create the database

1. In the left menu click **Build → Firestore Database**, then **Create database**.
2. Choose **Standard edition** if asked.
3. For location pick **northamerica-northeast1 (Montréal)** or **nam5 (United States)**. You can't change this later.
4. Choose **Start in production mode** and click **Create**.

### 2d. Add the security rules

These rules keep everyone's food private and stop anyone from faking points or reading other leagues.

1. In **Firestore Database**, open the **Rules** tab.
2. Delete everything in the editor.
3. Open the file `firestore.rules` from this project, copy **all** of it, and paste it in.
4. Click **Publish**.

> Every time `firestore.rules` changes in this project, repeat these four steps.

### 2e. Get your app keys

1. Click the **gear icon ⚙ → Project settings** (top of the left menu).
2. Scroll to **Your apps** and click the **`</>`** (Web) button.
3. Give it a nickname such as `locked-in-web`. Leave **Firebase Hosting** unticked. Click **Register app**.
4. You'll see a block of code with `firebaseConfig = { ... }`. Keep this page open; you need these six values in the next step:

| In Firebase           | Environment variable name            |
| --------------------- | ------------------------------------ |
| `apiKey`              | `VITE_FIREBASE_API_KEY`              |
| `authDomain`          | `VITE_FIREBASE_AUTH_DOMAIN`          |
| `projectId`           | `VITE_FIREBASE_PROJECT_ID`           |
| `storageBucket`       | `VITE_FIREBASE_STORAGE_BUCKET`       |
| `messagingSenderId`   | `VITE_FIREBASE_MESSAGING_SENDER_ID`  |
| `appId`               | `VITE_FIREBASE_APP_ID`               |

These keys are not secret passwords; they only identify your project. The security rules are what protect the data.

**Optional, to use real Firebase on your own computer:** copy `.env.example` to a new file named `.env.local`, fill in the six values, and run `npm run dev` again. For local use, `VITE_FIREBASE_AUTH_DOMAIN` should be the `authDomain` Firebase showed you (`your-project.firebaseapp.com`).

---

## 3. Put it online with Netlify (about 10 minutes)

1. Make sure this project is on GitHub.
2. Go to **https://app.netlify.com** and sign up or sign in (signing in with GitHub is easiest).
3. Click **Add new site → Import an existing project → GitHub**, allow access, and pick this repository.
4. Netlify reads `netlify.toml` and fills in the build settings for you (build command `npm run build`, publish directory `dist`). Don't change them.
5. Click **Add environment variables** (or after the first deploy: **Site configuration → Environment variables → Add a variable**) and add all six variables from step 2e.
   - For `VITE_FIREBASE_AUTH_DOMAIN`, use the `authDomain` value from Firebase for now. You'll change it in step 4.
6. Click **Deploy**. After a minute or two you get an address like `https://glittering-otter-123abc.netlify.app`.
7. Optional: give it a nicer name under **Site configuration → Site details → Change site name**, for example `lockedin-crew`, which gives `https://lockedin-crew.netlify.app`.

---

## 4. Make Google sign-in work on phones (important)

iPhone Safari and installed home-screen apps block sign-in that bounces through another website. The fix is to run sign-in on **your own Netlify address**. This project already sends `/__/auth/...` through to Firebase (see `vite.config.ts`); you just need to point things at your address.

Below, replace `lockedin-crew.netlify.app` with **your** Netlify address (no `https://`, no slash at the end).

1. **Netlify:** go to **Site configuration → Environment variables**, edit `VITE_FIREBASE_AUTH_DOMAIN`, and set it to `lockedin-crew.netlify.app`.
2. **Netlify:** go to **Deploys → Trigger deploy → Deploy site** so the change takes effect.
3. **Firebase:** go to **Authentication → Settings → Authorized domains → Add domain**, enter `lockedin-crew.netlify.app`, and click **Add**.
4. **Google Cloud:** go to **https://console.cloud.google.com/apis/credentials** and make sure your Firebase project is selected at the top.
   1. Under **OAuth 2.0 Client IDs**, click **Web client (auto created by Google Service)**.
   2. Under **Authorized redirect URIs**, click **Add URI** and enter `https://lockedin-crew.netlify.app/__/auth/handler`
   3. Click **Save**. It can take 5 minutes to start working.
5. If friends see "Access blocked" or "app not verified" when signing in: in the same Google Cloud console open **Google Auth Platform → Audience** (older consoles: **OAuth consent screen**) and click **Publish app**. Sign-in only asks for name, email and photo, so no review is needed.

---

## 5. Install it on your phone

- **iPhone:** open your Netlify address in **Safari** (not Chrome). Tap the **Share** button (square with an arrow), scroll down, and tap **Add to Home Screen**, then **Add**.
- **Android:** open your address in **Chrome**. Tap **Install** when Chrome offers it, or use the **Install app** button on the Profile screen, or Chrome's **⋮ menu → Install app**.

Open it from the home-screen icon from then on. It opens full screen like a normal app and keeps working with no signal.

---

## 6. Your first real test with a friend

Do this once with two phones to make sure everything is connected.

1. **Phone A:** open the app, tap **Continue with Google**, enter a name, pick a goal, and type in your own targets.
2. **Phone A:** choose **Create a league**, name it, and tap **Create league**. Go to **Profile** and tap **Share invite** to send the code.
3. **Phone B:** sign in with a *different* Google account, set it up the same way, choose **I have a code**, and enter the code.
4. **Phone A** (the admin): go to **League** and tap **Start season**. If today is Monday you can start today; otherwise the season starts next Monday and the Matchup screen shows your first game from then.
5. Once the season has started, log some food on phone A. Open **Matchup** on phone B: phone A's score should change within a few seconds, without refreshing.
6. On phone B, tap phone A's player on the **League** screen: you'll see the record and points, but never food or workouts.

### Optional: the Fitness tab and watch sync

The **Fitness** tab is your own watch dashboard: calories burned (active, resting, total), active minutes, steps, distance, floors, stand hours, resting heart rate, HRV, blood oxygen, breathing rate, VO2 max, sleep with stages, every workout's pace, heart rate, calories, climb, cadence and power, a week chart, streaks and bests. Each tile shows how today compares with your 7-day average.

**How it feeds the points.** Watch workouts score exactly like logged ones (the day is still capped at the same maxes). What changes is effort: instead of you picking Easy/Medium/Hard, it's set from the workout's average heart rate compared with your max heart rate (cardio: hard from 78%, medium from 65%; strength: hard from 72%, medium from 60%). Your max is the highest heart rate seen in your workouts, or set it yourself by tapping it on the Fitness tab. A "How did it feel?" rating on Strava wins if you set one.

**What friends see.** League → **Fitness** shows everyone's daily and weekly **calories burned, active minutes, distance, steps and number of workouts**. That's always on. Heart rate, sleep and everything else on the Fitness tab stay private, and so does food. The fitness board is just for bragging rights: it doesn't change matchups.

A web app can't read a watch directly, so there are three ways in. Use whichever fits each player:

| | Brings in | Works with |
| --- | --- | --- |
| **Strava** | Workouts, with every detail | Apple Watch, Garmin, Fitbit, Pixel, Samsung, Coros, Polar, Suunto… |
| **Fitbit** | Workouts + all-day stats + sleep, automatically | Fitbit and Pixel Watch |
| **Apple Health Shortcut** | All-day stats + sleep, when you run it | iPhone + Apple Watch |

Each card on the Fitness tab stays hidden or shows "not set up" until its part below is done.

#### Strava (about 10 minutes, once by the admin)

**A. Create a Strava app**

1. Sign in at https://www.strava.com and go to https://www.strava.com/settings/api.
2. Fill in the form:
   - **Application Name:** `Locked In`
   - **Category:** Training
   - **Website:** your Netlify address, e.g. `https://fitness-fantas.netlify.app`
   - **Authorization Callback Domain:** the same address *without* `https://`, e.g. `fitness-fantas.netlify.app`
3. Agree to the terms, click **Create**, and upload any square image as the icon (Strava asks for one).
4. The page now shows a **Client ID** (a number) and a **Client Secret** (click **Show**). Keep this tab open.

**B. Add two Netlify variables**

Netlify → your project → **Project configuration → Environment variables → Add a variable**:

| Key | Value | Secret? |
| --- | ----- | ------- |
| `VITE_STRAVA_CLIENT_ID` | the Client ID number | **No** (it's public, like the Firebase keys) |
| `STRAVA_CLIENT_SECRET` | the Client Secret | **Yes**: tick "Contains secret values" |

The secret is only used by a tiny Netlify Function (`netlify/functions/strava.mts`) and never reaches anyone's phone. Then **Deploys → Trigger deploy → Deploy site**.

**C. Let your friends connect**

New Strava apps start with room for only **1 connected athlete** (you). On the Strava API page, look at **Athlete Capacity**. To let the whole league connect, use the link there to request more (Strava's developer program form). Until it's approved, friends see an error from Strava when they tap Connect.

**D. Connect**

Each player: **Fitness → Connections → Connect with Strava → Authorize**. Make sure your watch app is set to upload to Strava.

- New workouts come in when you open the app (and every 15 minutes while it's open), or tap **Sync now**.
- Like anything you log, they only count for today, or yesterday until noon. Workouts that reach Strava later than that aren't added.
- Gym, CrossFit, HIIT, Pilates and "Workout" count as **strength**; yoga as the **stretch** bonus; walks as the **walk** bonus; everything else (runs, rides, swims, hikes, sports…) as **cardio**. Activities under 5 minutes are skipped.
- Saved with each workout, privately: distance, pace or speed, average and max heart rate, calories, climb, cadence and power. **Maps, GPS and locations are stripped** by the function before they reach the app.
- **Disconnect** on the Fitness tab (or in Strava → Settings → My Apps) removes access. Workouts already added stay; delete them like any log. Deleting your account disconnects Strava too.

#### Fitbit / Pixel Watch (about 15 minutes, once by the admin)

Google turned off the old Fitbit developer API on November 2, 2026. Fitbit data now comes through Google's **Google Health API**, set up in **Google Cloud** (not on dev.fitbit.com). Each player signs in with the Google account their Fitbit app uses.

Fitbit brings in **workouts that score points** (effort from heart rate) plus all the all-day stats and sleep. If a player also connects Strava, their workouts come from Strava only, so nothing counts twice.

**A. Make a separate Google Cloud project** (keep it apart from Firebase, so sign-in to the app is never affected)

1. Go to https://console.cloud.google.com, click the project picker at the top → **New project**. Name: `Locked In Health` → **Create**, then select it.
2. Go to **APIs & Services → Library**, search **Google Health API**, open it and click **Enable**.

**B. Set up the sign-in screen**

1. Go to **Google Auth Platform** (https://console.cloud.google.com/auth/overview) → **Get started**.
2. **App name:** `Locked In`; **User support email:** yours → Next. **Audience:** **External** → Next. **Contact email:** yours → Next. Agree → **Create**.
3. **Audience → Test users → Add users:** type the Google email of every player who'll connect a Fitbit (the one their Fitbit app is signed in with), including yours → **Save**. Leave the app in **Testing**.
4. **Data access → Add or remove scopes:** paste these three, one per line, then **Update → Save**:
   ```
   https://www.googleapis.com/auth/googlehealth.activity_and_fitness.readonly
   https://www.googleapis.com/auth/googlehealth.health_metrics_and_measurements.readonly
   https://www.googleapis.com/auth/googlehealth.sleep.readonly
   ```

**C. Create the web client**

1. **Clients → Create client.** **Application type:** Web application. **Name:** `Locked In web`.
2. **Authorized redirect URIs → Add URI:** your address + `/fitbit`, e.g. `https://fitness-fantas.netlify.app/fitbit` → **Create**.
3. Copy the **Client ID** (ends in `.apps.googleusercontent.com`) and the **Client secret**.

**D. Add two Netlify variables**, then trigger a deploy

| Key | Value | Secret? |
| --- | ----- | ------- |
| `VITE_FITBIT_CLIENT_ID` | the Client ID | **No** |
| `FITBIT_CLIENT_SECRET` | the Client secret | **Yes**: tick "Contains secret values" |

**E. Connect.** Each player: **Fitness → Connect Fitbit**, pick their Google account, tick every box, **Continue**. Google shows "Google hasn't verified this app": that's expected for a private app; tap **Continue**.

Good to know:

- **Only test users can connect.** Adding a new friend = add their email in step B3.
- **Reconnect weekly.** Google makes apps in Testing sign in again every 7 days. When the card says "Reconnect", tap it. (Getting out of Testing needs Google's paid security review, which isn't worth it for a friends' league.)
- If the card says **"Google turned this down"**: the player isn't a test user, or the Google Health API isn't enabled in step A2.
- Locked In only reads activity, health metrics and sleep. It never asks for exercise GPS (location) or profile (birthday, weight).

#### Apple Health Shortcut (no admin setup)

Apple doesn't let websites read Apple Health, so an iPhone **Shortcut** reads today's totals and opens a Locked In link carrying the numbers (in the part of the link after `#`, which never leaves the phone, so no server ever logs it). Locked In saves them to your private stats.

Tap **Fitness → Apple Health → Shortcut setup** for step-by-step instructions and a link template with a **Copy** button. It takes about 10 minutes to build once. After that, one person can share it with the league (in Shortcuts: press and hold it → **Share → Copy iCloud Link**) so nobody else has to build it. In Shortcuts → **Automation**, you can make it run by itself, e.g. every evening at 9 pm.

Deep and REM sleep are part of the guide too (they're worth up to 5 watch points). Anyone who built the Shortcut before those steps existed can add just them.

The Shortcut sends today's numbers only; workouts still come from Strava.

---

## 7. Running the tests

| Command              | What it checks                                                                 | Needs |
| -------------------- | ------------------------------------------------------------------------------ | ----- |
| `npm test`           | Scoring, rest days, weeks, Toronto time and daylight saving, schedule, standings, win chance, invite codes, Strava import rules and heart-rate effort, the Strava and Fitbit functions (GPS stripped, secrets never returned), Apple Health link parsing, fitness totals | Node only |
| `npm run test:rules` | The security rules, on the Firebase emulator: privacy (including another user trying to read your food), max points, locked days, admin powers, invite codes, watch stats (private daily stats, shared fitness totals with caps, one day at a time) | Java 25 or newer |
| `npm run test:e2e`   | Two players on two separate browsers, using the real app against the emulators: sign-up, create and join a league, start the season, live score updates, privacy, and Strava connect + sync (with Strava stood in for) | Java 25+, plus Playwright (`npx playwright install chromium`) |
| `npm run typecheck`  | TypeScript types                                                               | Node only |

Install Java from https://adoptium.net (pick version 25 or newer). The first `test:rules` run downloads the Firestore emulator (about 50 MB). Stop any running `npm run dev` before `npm run test:e2e`.

---

## 8. How it works

### Scoring

All scoring lives in one pure file, `src/scoring/scoring.ts`, with tests in `src/scoring/scoring.test.ts`. The **Rules** tab in the app explains it in plain English. In short:

- A day is worth up to **200**: strength 32 + cardio 34 + calories 37 + protein 20 + bonus 11 (= 134), plus watch 66. Same for every goal.
- **Levels stack:** every level you reach adds its points on top; between levels points rise evenly.
- **Strength:** 30 min +6, 45 min +11, 60 min +15. **Cardio:** 15 min +6, 30 min +12, 60 min +16. Those are Hard; Medium earns 80%, Easy 60%. Same-day sessions add their minutes.
- **Calories eaten:** each player enters the calories they want to eat a day. Reaching it = the full 37, in proportion below it. Gain weight never loses points for going over; Lose weight and Maintain keep the full 37 up to 5% over, then drop to 0 at 30% over. (Weeks before Dec 28, 2026 used ranges, and fixed levels for Gain weight.)
- **Protein:** up to 20, in proportion to your target.
- **Bonus:** walk 4, stretching or arm care 3, sauna 2, cold plunge 2. Each counts once a day.
- **Watch:** sleep 6 h +3, 7 h +4, 8 h +5; deep sleep 1 h +3; REM 1 h +2; steps 5,000 +3, 10,000 +4, 15,000 +8; total calories burned 1,000 +6, 2,000 +12, 3,500 +16. Counts only in a matchup where both players have a watch; otherwise the matchup is out of 134. Season averages leave it out. A no can become a yes during the week; a yes stays for that week, and past weeks never change.
- **Points breakdown:** tap the score ring on Today to see where every point came from and what adds more.
- **Rest days:** up to 2 a week, chosen before the week starts. Strength and cardio on a rest day = your average from that week's training days.
- **Weeks** run Monday to Sunday, Toronto time. The live score is the average of the days so far; the final score is the average of all 7 days.

### Where data lives

```
users/{uid}                      PRIVATE: only you can read or write it
  name, photo, goal + targets (with the Monday each starts), league id
  foods/{id}                     what you ate
  workouts/{id}                  what you did
  savedMeals/{id}                one-tap meals
  daily/{date}                   watch stats: steps, calories, heart, sleep…
  integrations/strava, fitbit    your watch connections (only you can read them)

inviteCodes/{CODE}               look up one exact code; can't be listed
leagues/{leagueId}               members only; can't be listed
  name, admin, members, season start, schedule
  members/{uid}                  SHARED: name, photo, goal type
  scores/{uid}_{monday}          SHARED: points per category per day, rest days
  fitness/{uid}_{monday}         SHARED: per day calories burned, active minutes, km, steps, workouts
  messages/{id}                  league chat
```

Your phone works out your points from your private logs and saves only the points to the league. Wins, records and standings are **never stored**: every phone works them out from the saved points, so nobody can write a win.

### What the security rules enforce (`firestore.rules`)

- Only you can read your food, workouts, targets, watch stats, heart rate and sleep.
- Shared fitness totals can only be your own, one day at a time, within sane caps, inside their week and never for a future day. (They don't change scores, so a late watch upload may still update an earlier day of the week.)
- Only league members can read league data. Leagues and invite codes can't be listed or searched.
- You can only write your own points, one day at a time, never above a category max, never for a future day, and never after noon the next day (Toronto time, daylight saving handled).
- Rest days are at most 2 and lock when the week starts. Goal changes can only start on a future Monday.
- Joining needs the right invite code, is capped at 12 players, and closes when the season starts. Only the admin can remove members or start the season.

**Fair play:** food is private and there is no server code on the free plan, so the rules can cap points and lock old days but can't check what someone really ate. It's an honor system between friends.

### Free plan usage

A 12-player league uses a small fraction of Firestore's free daily limits (50,000 reads and 20,000 writes a day). Each player has one points document per week, so loading a whole season is only about 130 reads.

### Project layout

```
src/scoring/scoring.ts     all scoring (pure) + tests
src/lib/time.ts            Toronto dates, weeks, noon lock, DST + tests
src/lib/league.ts          round-robin, results, standings + tests
src/data/                  Firebase provider, demo provider, shared types
src/screens/               Today, Matchup, League, Profile, Chat, sign-up
src/components/            ring, animated numbers, sheets, banner, icons
firestore.rules            security rules
tests/                     rules tests and the two-player end-to-end test
```

---

## 9. Troubleshooting

- **The sign-in button does nothing on iPhone, or I get sent back to the sign-in screen:** finish step 4. Wait 5 minutes after saving the redirect URI. Then remove the home-screen icon, open the site in Safari, and add it to the home screen again.
- **"Firebase isn't connected yet":** the environment variables are missing. Check all six in Netlify (names must match exactly), then **Trigger deploy**.
- **"Missing or insufficient permissions":** the rules weren't published. Redo step 2d.
- **A friend can't join:** the league may be full (12) or the season has already started. Joining closes when the season starts.
- **I logged food offline:** it's saved on your phone and syncs when you're back online. Your friends see the points once it syncs.
- **I can't edit yesterday:** entries lock at noon the next day, Toronto time.
