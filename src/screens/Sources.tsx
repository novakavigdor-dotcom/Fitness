/** Watch and health connections: Strava, Fitbit, Apple Health (iPhone Shortcut) and screenshots for any other watch. */
import { useMemo, useState } from 'react';
import { useBanner } from '../components/Banner';
import { Sheet } from '../components/ui';
import { useApp } from '../data/AppContext';
import { useFitbit, type ConnectionView } from '../data/fitbitCtx';
import { ago, useStrava } from '../data/stravaCtx';
import { addDays, prettyDate, torontoDate } from '../lib/time';
import { AI_STATS_PROMPT, parseAiStats } from '../lib/aiStats';
import { fmtInt, type StatKey } from '../lib/fitness';

const ERRORS: Record<string, (name: string) => string> = {
  reconnect: (n) => `${n} stopped accepting this connection. Reconnect to keep your numbers coming in.`,
  rate_limited: (n) => `${n} is busy right now. Your numbers will come in on the next sync.`,
  network: (n) => `Couldn't reach ${n}. Check your signal and try again.`,
  server: (n) => `Couldn't sync with ${n} just now. Try again in a minute.`,
  blocked: () =>
    "Google turned this down. Ask your league admin to add your Google email as a test user in Google Cloud, then disconnect and connect again.",
};

function ConnectionCard({
  name,
  view,
  blurb,
  privacy,
  buttonClass,
  connectLabel,
  doneText,
  footer,
}: {
  name: string;
  view: ConnectionView;
  blurb: string;
  privacy: string;
  buttonClass: string;
  connectLabel: string;
  doneText: (n: number) => string;
  footer?: string;
}) {
  const { state } = useApp();
  const banner = useBanner();
  const [confirm, setConfirm] = useState(false);
  const demo = state.mode === 'demo';
  if (!view.available && !demo) return null;

  const connect = () => {
    if (demo) banner({ text: `${name} works in your real league, not the demo.` });
    else view.connect();
  };

  return (
    <div className="card">
      <div className="card-title">{name}</div>
      {view.connected ? (
        <div className="stack">
          <div>
            <div style={{ fontWeight: 800 }}>{name} connected</div>
            <div className="label">
              {view.athleteName ? `${view.athleteName} · ` : ''}
              {view.syncing ? 'Syncing…' : view.lastSync ? `Synced ${ago(view.lastSync)}` : 'Not synced yet'}
            </div>
          </div>
          {view.error && (
            <div className={view.error === 'reconnect' ? 'error' : 'hint'} style={{ margin: 0 }}>
              {ERRORS[view.error](name)}
            </div>
          )}
          {view.error === 'reconnect' ? (
            <button className={`btn ${buttonClass} btn-block`} onClick={connect}>
              Reconnect {name}
            </button>
          ) : (
            <button
              className="btn btn-ghost btn-block"
              disabled={view.syncing}
              onClick={async () => {
                try {
                  const n = await view.syncNow();
                  banner({ text: doneText(n) });
                } catch {
                  /* shown on the card */
                }
              }}
            >
              {view.syncing ? 'Syncing…' : 'Sync now'}
            </button>
          )}
          {confirm ? (
            <div className="row" style={{ gap: 8 }}>
              <button
                className="btn btn-sm btn-danger"
                onClick={async () => {
                  setConfirm(false);
                  await view.disconnect();
                  banner({ text: `${name} disconnected. What's already here stays.` });
                }}
              >
                Disconnect
              </button>
              <button className="btn btn-sm btn-ghost" onClick={() => setConfirm(false)}>
                Keep
              </button>
            </div>
          ) : (
            <button className="chip" onClick={() => setConfirm(true)}>
              Disconnect {name}
            </button>
          )}
        </div>
      ) : (
        <div className="stack">
          <p style={{ margin: 0 }}>{blurb}</p>
          <button className={`btn ${buttonClass} btn-block`} onClick={connect} disabled={view.syncing}>
            {view.syncing ? 'Connecting…' : connectLabel}
          </button>
          <p className="hint" style={{ margin: 0 }}>
            {privacy}
          </p>
        </div>
      )}
      {footer && (
        <div className="label" style={{ marginTop: 12, textAlign: 'right', fontWeight: 700, letterSpacing: 0.4 }}>
          {footer}
        </div>
      )}
    </div>
  );
}

export function StravaCard() {
  return (
    <ConnectionCard
      name="Strava"
      view={useStrava()}
      blurb="Your workouts, with every detail: time, distance, pace, heart rate, calories, climb, cadence and power. Apple Watch, Garmin, Fitbit, Samsung and most other watches can send workouts to Strava."
      privacy="Heart rate sets each workout's effort for your points. No maps, routes or locations are ever saved."
      buttonClass="btn-strava"
      connectLabel="Connect with Strava"
      doneText={(n) => (n ? `${n} workout${n === 1 ? '' : 's'} added from Strava` : 'Up to date. No new workouts.')}
      footer="Powered by Strava"
    />
  );
}

export function FitbitCard() {
  return (
    <ConnectionCard
      name="Fitbit"
      view={useFitbit()}
      blurb="Workouts that score points, plus all-day stats from a Fitbit or Pixel Watch: steps, calories burned, active minutes, sleep stages, resting heart rate, HRV, blood oxygen, breathing rate and VO2 max."
      privacy="You sign in with Google (Fitbit now runs through Google). Locked In only reads activity, health and sleep: never your location, weight or profile. Strava connected too? Workouts come from Strava, so nothing counts twice."
      buttonClass="btn-fitbit"
      connectLabel="Connect Fitbit"
      doneText={(n) => (n ? `Fitbit synced · ${n} workout${n === 1 ? '' : 's'} added` : 'Fitbit synced')}
    />
  );
}

/** Apple Health has no web connection: an iPhone Shortcut sends the day's numbers. */
export function AppleHealthCard() {
  const { state } = useApp();
  const [guide, setGuide] = useState(false);
  const last = [...state.daily].filter((d) => d.source === 'apple').sort((a, b) => (a.date < b.date ? 1 : -1))[0];
  return (
    <div className="card">
      <div className="card-title">Apple Health</div>
      <div className="stack">
        {last ? (
          <div>
            <div style={{ fontWeight: 800 }}>Apple Health is sending numbers</div>
            <div className="label">Last: {prettyDate(last.date)}{last.updatedAt ? ` · ${ago(last.updatedAt)}` : ''}</div>
          </div>
        ) : (
          <p style={{ margin: 0 }}>
            Apple Watch steps, calories, sleep, resting heart rate, HRV, blood oxygen and VO2 max. Apple doesn't let websites read
            Health, so a free iPhone Shortcut sends them here with one tap, or on its own every evening.
          </p>
        )}
        <button className="btn btn-ghost btn-block" onClick={() => setGuide(true)}>
          {last ? 'Shortcut setup' : 'Set up the iPhone Shortcut'}
        </button>
        <p className="hint" style={{ margin: 0 }}>
          Workouts still come from Strava. The Shortcut only sends daily totals, and only to your private page.
        </p>
      </div>
      {guide && <AppleGuide onClose={() => setGuide(false)} />}
    </div>
  );
}

function AppleGuide({ onClose }: { onClose: () => void }) {
  const origin = typeof window !== 'undefined' ? window.location.origin : 'https://your-site.netlify.app';
  const link = `${origin}/health#d=[Date]&steps=[Steps]&acal=[Active]&rcal=[Resting]&ex=[Exercise]&dist=[Distance]&fl=[Flights]&stand=[Stand]&rhr=[RestingHR]&hrv=[HRV]&spo2=[Oxygen]&resp=[Breathing]&vo2=[VO2]&sleep=[Sleep]&deep=[Deep]&rem=[REM]`;
  const [copied, setCopied] = useState(false);
  return (
    <Sheet title="Apple Health Shortcut" onClose={onClose}>
      <div className="stack guide">
        <p className="hint" style={{ margin: 0 }}>
          <b>Easiest:</b> if a friend in your league already made this Shortcut, ask them to share it (in Shortcuts, press and hold it →
          Share → Copy iCloud Link) and post the link in the league chat. Tap it, then <b>Add Shortcut</b>. Done.
        </p>
        <p className="hint" style={{ margin: 0 }}>
          <b>Already have it?</b> Add only the deep and REM step below, then type <code>&amp;deep=</code> and <code>&amp;rem=</code> at the end of
          your link, each followed by its variable.
        </p>
        <p className="hint" style={{ margin: 0 }}>
          <b>Making it yourself</b> takes about 10 minutes, once. On your iPhone:
        </p>
        <ol>
          <li>
            Open <b>Shortcuts</b> → <b>+</b> → name it <b>Locked In Sync</b>.
          </li>
          <li>
            For each stat below, add <b>Find Health Samples</b>: Type = the stat, <b>Start Date is today</b>, then add <b>Calculate
            Statistics</b> (<b>Sum</b> or <b>Average</b> as shown). Long-press its result → <b>Rename</b> it to the short name.
            <ul>
              <li>Steps → Sum → <code>Steps</code></li>
              <li>Active Energy → Sum → <code>Active</code></li>
              <li>Resting Energy → Sum → <code>Resting</code></li>
              <li>Exercise Minutes → Sum → <code>Exercise</code></li>
              <li>Walking + Running Distance → Sum → <code>Distance</code></li>
              <li>Flights Climbed → Sum → <code>Flights</code></li>
              <li>Stand Hours → Sum → <code>Stand</code></li>
              <li>Resting Heart Rate → Average → <code>RestingHR</code></li>
              <li>Heart Rate Variability → Average → <code>HRV</code></li>
              <li>Blood Oxygen → Average → <code>Oxygen</code></li>
              <li>Respiratory Rate → Average → <code>Breathing</code></li>
              <li>VO2 Max: Sort by Start Date, Latest First, Limit 1 → <code>VO2</code></li>
            </ul>
          </li>
          <li>
            <b>Sleep:</b> Find Health Samples → Type <b>Sleep Analysis</b>, Start Date <b>in the last 1 day</b>, Value <b>is not</b> In Bed
            and <b>is not</b> Awake. Add <b>Get Details of Health Samples → Duration</b>, then <b>Calculate Statistics → Sum</b> → rename{' '}
            <code>Sleep</code>.
          </li>
          <li>
            <b>Deep and REM sleep</b> (worth up to 5 points): add those same three sleep actions two more times, but with one Value filter
            each.
            <ul>
              <li>Value <b>is</b> Deep → Duration → Sum → <code>Deep</code></li>
              <li>Value <b>is</b> REM → Duration → Sum → <code>REM</code></li>
            </ul>
          </li>
          <li>
            Add <b>Date</b> (Current Date) then <b>Format Date</b>: Date Format <b>Custom</b>, <code>yyyy-MM-dd</code> → rename <code>Date</code>.
          </li>
          <li>
            Add <b>URL</b>. Paste the link below, then replace each <code>[Name]</code> with the matching variable (tap in the text →
            pick the variable). Skip any you didn't add.
          </li>
          <li>
            Add <b>Open URLs</b>. Run it once: Safari opens Locked In and shows "Apple Health synced". Sign in if asked (once).
          </li>
          <li>
            Optional, every evening: Shortcuts → <b>Automation</b> → <b>+</b> → <b>Time of Day</b> 9:30 PM, Daily → <b>Run
            Immediately</b> → pick <b>Locked In Sync</b>.
          </li>
        </ol>
        <div className="code-box" style={{ fontSize: 12, wordBreak: 'break-all', textAlign: 'left', letterSpacing: 0 }}>
          {link}
        </div>
        <button
          className="btn btn-primary btn-block"
          onClick={() => {
            void navigator.clipboard?.writeText(link).then(() => setCopied(true));
          }}
        >
          {copied ? 'Copied' : 'Copy the link'}
        </button>
        <p className="hint" style={{ margin: 0 }}>
          The numbers travel after the <code>#</code> in the link, so they never reach any server's logs. Locked In saves them to your
          private page. Friends see only your daily calories burned, active minutes, distance, steps and workout count.
        </p>
      </div>
    </Sheet>
  );
}

// ------------------------------------------------------------ any other watch

const STAT_NAMES: [StatKey, string, (n: number) => string][] = [
  ['steps', 'Steps', fmtInt],
  ['activeCal', 'Active calories', (n) => `${fmtInt(n)} cal`],
  ['restingCal', 'Resting calories', (n) => `${fmtInt(n)} cal`],
  ['totalCal', 'Total burned', (n) => `${fmtInt(n)} cal`],
  ['exerciseMin', 'Active minutes', (n) => `${n} min`],
  ['distanceKm', 'Distance', (n) => `${n.toFixed(1)} km`],
  ['floors', 'Floors', fmtInt],
  ['restingHr', 'Resting heart rate', (n) => `${n} bpm`],
  ['hrv', 'HRV', (n) => `${n} ms`],
  ['spo2', 'Blood oxygen', (n) => `${n}%`],
  ['respRate', 'Breathing', (n) => `${n}/min`],
  ['vo2max', 'VO2 max', String],
  ['sleepMin', 'Sleep', (n) => `${Math.floor(n / 60)} h ${n % 60} min`],
  ['deepMin', 'Deep sleep', (n) => `${n} min`],
  ['remMin', 'REM sleep', (n) => `${n} min`],
  ['lightMin', 'Light sleep', (n) => `${n} min`],
  ['awakeMin', 'Awake', (n) => `${n} min`],
];

/** Samsung, Garmin, Whoop…: screenshot the watch app, let your own AI read it. */
export function ScreenshotCard() {
  const { state } = useApp();
  const [open, setOpen] = useState(false);
  const last = [...state.daily].filter((d) => d.source === 'screenshot').sort((a, b) => (a.date < b.date ? 1 : -1))[0];
  return (
    <div className="card">
      <div className="card-title">Samsung, Garmin or another watch</div>
      <div className="stack">
        {last ? (
          <div>
            <div style={{ fontWeight: 800 }}>Last screenshot added</div>
            <div className="label">
              {prettyDate(last.date)}
              {last.updatedAt ? ` · ${ago(last.updatedAt)}` : ''}
            </div>
          </div>
        ) : (
          <p style={{ margin: 0 }}>
            No direct connection? Screenshot your watch app (steps, calories, sleep, heart), let Claude or ChatGPT read it, and paste
            the reply here. Takes 30 seconds.
          </p>
        )}
        <button className="btn btn-ghost btn-block" onClick={() => setOpen(true)}>
          📷 Add stats from a screenshot
        </button>
        <p className="hint" style={{ margin: 0 }}>
          For workout points, connect your watch app to Strava (Samsung Health: Settings → Connected services → Strava), then connect
          Strava above. Or log workouts by hand.
        </p>
      </div>
      {open && <ScreenshotSheet onClose={() => setOpen(false)} />}
    </div>
  );
}

function ScreenshotSheet({ onClose }: { onClose: () => void }) {
  const { actions } = useApp();
  const banner = useBanner();
  const today = torontoDate();
  const [date, setDate] = useState(today);
  const [copied, setCopied] = useState(false);
  const [reply, setReply] = useState('');
  const [saving, setSaving] = useState(false);
  const parsed = useMemo(() => parseAiStats(reply, date), [reply, date]);
  const rows = parsed ? STAT_NAMES.filter(([k]) => parsed.stats[k] !== undefined) : [];

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(AI_STATS_PROMPT);
      setCopied(true);
    } catch {
      (document.getElementById('ai-stats-prompt') as HTMLTextAreaElement | null)?.select();
    }
  };

  const save = () => {
    if (!parsed) return;
    setSaving(true);
    actions
      .saveDaily(date, 'screenshot', parsed.stats)
      .then(() => {
        banner({ text: `Stats saved for ${date === today ? 'today' : prettyDate(date)}` });
        onClose();
      })
      .catch(() => {
        setSaving(false);
        banner({ text: "Couldn't save those stats. Try again." });
      });
  };

  return (
    <Sheet title="Stats from a screenshot" onClose={onClose}>
      <div className="stack">
        <div className="chips">
          {[today, addDays(today, -1)].map((d) => (
            <button key={d} className={`chip ${date === d ? 'on' : ''}`} onClick={() => setDate(d)}>
              {d === today ? 'Today' : 'Yesterday'}
            </button>
          ))}
        </div>
        <ol className="ai-steps">
          <li>
            <b>Screenshot your watch app</b> (Samsung Health, Garmin Connect…). Scroll and take 2–3 if steps, sleep and heart are on
            different screens.
          </li>
          <li>
            <b>Copy the prompt.</b>
            <button className="btn btn-primary btn-block" style={{ marginTop: 8 }} onClick={() => void copy()}>
              {copied ? '✓ Copied' : 'Copy AI prompt'}
            </button>
          </li>
          <li>
            <b>Open Claude or ChatGPT</b>, add the screenshots, paste the prompt and send.
          </li>
          <li>
            <b>Copy its whole reply</b> and paste it here:
          </li>
        </ol>
        <textarea
          className="input ai-reply"
          rows={3}
          value={reply}
          placeholder="LOCKEDIN steps=8432&acal=512&sleep=7h20m…"
          onChange={(e) => setReply(e.target.value)}
        />
        {reply.trim() && !parsed && (
          <div className="error">Couldn't read that. Paste the AI's whole reply (the line starting with LOCKEDIN).</div>
        )}
        {rows.length > 0 && (
          <div className="ai-preview">
            {rows.map(([k, label, fmt]) => (
              <div key={k} className="ai-row">
                <span className="ai-name">{label}</span>
                <span className="num muted">{fmt(parsed!.stats[k]!)}</span>
              </div>
            ))}
          </div>
        )}
        <button className="btn btn-primary btn-block" disabled={!parsed || saving} onClick={save}>
          {saving ? 'Saving…' : `Save ${date === today ? "today's" : "yesterday's"} stats`}
        </button>
        <p className="hint" style={{ margin: 0 }}>
          Sleep, steps and calories burned also earn watch points when you and your opponent both have a watch. Check the numbers: AI can misread a screenshot. Your
          screenshots only go to your own AI app, never to Locked In. Heart and sleep stay private.
        </p>
        <textarea id="ai-stats-prompt" className="sr-only" readOnly value={AI_STATS_PROMPT} tabIndex={-1} aria-hidden="true" />
      </div>
    </Sheet>
  );
}
