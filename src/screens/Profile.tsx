import { useEffect, useState } from 'react';
import { GOAL_LABEL, type Goal } from '../scoring/scoring';
import { Avatar, NumberField, Sheet } from '../components/ui';
import { IconLock, IconStar } from '../components/icons';
import { useBanner } from '../components/Banner';
import { useApp } from '../data/AppContext';
import { useNow } from '../data/derived';
import { pendingPlan, planFor } from '../data/plan';
import { downloadJson, formatCode, parseNum } from '../data/util';
import { canChangeRestDays, DAY_SHORT, mondayOf, nextMonday, shortDate } from '../lib/time';
import { GoalPicker, LeagueSetup, TargetsForm, parseTargets, toDraft } from './forms';
import { ShareCode } from './League';
import { InstallCard } from '../components/InstallCard';
import { ago, useStrava } from '../data/stravaCtx';

export function Profile() {
  const { state, actions } = useApp();
  const banner = useBanner();
  const { today, now } = useNow();
  const profile = state.profile!;
  const thisWeek = mondayOf(today);
  const current = planFor(profile, thisWeek);
  const pending = pendingPlan(profile, thisWeek);
  const [sheet, setSheet] = useState<null | 'plan' | 'name' | 'macros' | 'delete'>(null);

  useEffect(() => {
    if (window.location.hash === '#league') document.getElementById('league')?.scrollIntoView({ behavior: 'smooth' });
  }, []);

  const t = current?.targets;
  const league = state.league;
  const isAdmin = league?.adminUid === state.authUser?.uid;

  return (
    <div className="app fade-in">
      <div className="page-head">
        <div className="row">
          <Avatar name={profile.displayName} photo={profile.photoURL} size={56} seed={state.authUser?.uid} />
          <div>
            <h1 className="page-title" style={{ fontSize: 24 }}>
              {profile.displayName}
            </h1>
            <button className="label" style={{ color: 'var(--accent-2)' }} onClick={() => setSheet('name')}>
              Edit name
            </button>
          </div>
        </div>
      </div>

      <div className="stack">
        <InstallCard />
        {/* ------------------------------------------------ goal & targets */}
        <div className="card">
          <div className="card-title">
            Goal & targets <IconLock size={14} />
          </div>
          <div style={{ fontSize: 20, fontWeight: 800 }}>{current ? GOAL_LABEL[current.goal] : '—'}</div>
          {t && (
            <div className="grid-2" style={{ marginTop: 12 }}>
              <Stat label="Calories" value={`${t.calMin.toLocaleString()}–${t.calMax.toLocaleString()}`} />
              <Stat label="Protein" value={`${t.protein} g`} />
              <Stat label="Strength / day" value={`${t.strengthMin} min`} />
              <Stat label="Cardio / day" value={current!.goal === 'build' ? '—' : `${t.cardioMin} min`} />
            </div>
          )}
          {pending && (
            <div className="pill blue" style={{ marginTop: 12 }}>
              From {shortDate(pending.from)}: {GOAL_LABEL[pending.goal]}, {pending.targets.calMin.toLocaleString()}–{pending.targets.calMax.toLocaleString()} cal
            </div>
          )}
          <button className="btn btn-ghost btn-block" style={{ marginTop: 14 }} onClick={() => setSheet('plan')}>
            Change goal or targets
          </button>
          <p className="hint" style={{ margin: '10px 0 0' }}>
            Changes start next Monday ({shortDate(nextMonday(now))}) so this week stays fair. Targets are private.
          </p>
          <button className="chip" style={{ marginTop: 10 }} onClick={() => setSheet('macros')}>
            Carbs, fat & fiber targets (optional)
          </button>
        </div>

        {/* --------------------------------------------------- rest days */}
        <RestDays />

        {/* -------------------------------------------------- watch sync */}
        <WatchSync />

        {/* ------------------------------------------------- saved meals */}
        <div className="card">
          <div className="card-title">Saved meals</div>
          {state.savedMeals.length === 0 && <div className="hint">Tick "Save as a meal" when logging food to add one-tap meals.</div>}
          {state.savedMeals.map((m) => (
            <div key={m.id} className="list-row">
              <IconStar size={16} style={{ color: 'var(--gold)' }} />
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontWeight: 700 }}>{m.name}</div>
                <div className="label num">
                  {m.cal} cal · {m.protein} g protein
                </div>
              </div>
              <button className="btn btn-sm btn-ghost" onClick={() => actions.deleteMeal(m.id)}>
                Remove
              </button>
            </div>
          ))}
        </div>

        {/* ------------------------------------------------------ league */}
        <div className="card" id="league">
          <div className="card-title">League</div>
          {league ? (
            <div className="stack">
              <div style={{ fontWeight: 800, fontSize: 18 }}>{league.name}</div>
              <div className="code-box num">{formatCode(league.inviteCode)}</div>
              <ShareCode code={league.inviteCode} name={league.name} onCopied={() => banner({ text: 'Invite copied' })} />
              {isAdmin && <ManageMembers />}
              {!isAdmin && <p className="hint" style={{ margin: 0 }}>Only the admin can remove members or start the season.</p>}
            </div>
          ) : (
            <LeagueSetup onCreate={(n) => actions.createLeague(n)} onJoin={(c) => actions.joinLeague(c)} />
          )}
        </div>

        {/* ----------------------------------------------- your data */}
        <div className="card stack">
          <div className="card-title" style={{ margin: 0 }}>
            Your data
          </div>
          <p className="hint" style={{ margin: 0 }}>
            Locked In never collects weight, birthday or location. No ads, no analytics, no trackers.
          </p>
          <button
            className="btn btn-ghost btn-block"
            onClick={async () => {
              try {
                const data = await actions.exportData();
                downloadJson(data, `locked-in-${today}.json`);
              } catch {
                banner({ text: 'Export needs a connection. Try again online.' });
              }
            }}
          >
            Export my data
          </button>
          <button className="btn btn-ghost btn-block" onClick={() => actions.signOut()}>
            {state.mode === 'demo' ? 'Exit demo' : 'Sign out'}
          </button>
          <button className="btn btn-danger btn-block" onClick={() => setSheet('delete')}>
            Delete my account
          </button>
        </div>
      </div>

      {sheet === 'plan' && <PlanSheet onClose={() => setSheet(null)} />}
      {sheet === 'name' && <NameSheet onClose={() => setSheet(null)} />}
      {sheet === 'macros' && <MacroSheet onClose={() => setSheet(null)} />}
      {sheet === 'delete' && <DeleteSheet onClose={() => setSheet(null)} />}
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div style={{ background: 'var(--card-2)', border: '1px solid var(--border)', borderRadius: 14, padding: '10px 12px' }}>
      <div className="label">{label}</div>
      <div className="num" style={{ fontWeight: 800, fontSize: 16, marginTop: 2 }}>
        {value}
      </div>
    </div>
  );
}

function RestDays() {
  const { state, actions } = useApp();
  const banner = useBanner();
  const { today, now } = useNow();
  const uid = state.authUser?.uid;
  const thisWeek = mondayOf(today);
  const next = nextMonday(now);
  const doc = (w: string) => state.scores.find((s) => s.uid === uid && s.week === w);
  const current = doc(thisWeek)?.restDays ?? [];
  const planned = doc(next)?.restDays ?? [];
  const [sel, setSel] = useState<number[]>(planned);
  useEffect(() => setSel(planned), [planned.join()]);
  const dirty = sel.slice().sort().join() !== planned.slice().sort().join();

  if (!state.league) {
    return (
      <div className="card">
        <div className="card-title">Rest days</div>
        <div className="hint">Join a league to plan rest days.</div>
      </div>
    );
  }

  return (
    <div className="card stack">
      <div className="card-title" style={{ margin: 0 }}>
        Rest days
      </div>
      <div>
        <div className="label" style={{ marginBottom: 8 }}>
          This week <IconLock size={12} />
        </div>
        <div className="week7">
          {DAY_SHORT.map((d, i) => (
            <span key={d} className={`chip ${current.includes(i) ? 'on' : ''}`} style={{ opacity: current.includes(i) ? 1 : 0.4 }}>
              {d}
            </span>
          ))}
        </div>
      </div>
      <div>
        <div className="label" style={{ marginBottom: 8 }}>
          Next week, from {shortDate(next)} (up to 3)
        </div>
        <div className="week7">
          {DAY_SHORT.map((d, i) => {
            const on = sel.includes(i);
            return (
              <button
                key={d}
                className={`chip ${on ? 'on' : ''}`}
                disabled={!on && sel.length >= 3}
                onClick={() => setSel(on ? sel.filter((x) => x !== i) : [...sel, i].sort())}
              >
                {d}
              </button>
            );
          })}
        </div>
      </div>
      {dirty && canChangeRestDays(next, now) && (
        <button
          className="btn btn-primary btn-block"
          onClick={() => {
            actions.setRestDays(next, sel);
            banner({ text: sel.length ? `Rest days set: ${sel.map((i) => DAY_SHORT[i]).join(', ')}` : 'No rest days next week' });
          }}
        >
          Save rest days
        </button>
      )}
      <p className="hint" style={{ margin: 0 }}>
        Rest days lock when the week starts. On a rest day your strength and cardio points equal your average from that week's training days.
      </p>
    </div>
  );
}

function ManageMembers() {
  const { state, actions } = useApp();
  const banner = useBanner();
  const [confirm, setConfirm] = useState<string | null>(null);
  const league = state.league!;
  const members = state.members.filter((m) => league.memberUids.includes(m.uid));
  return (
    <div>
      <div className="label-caps" style={{ margin: '6px 0 4px' }}>
        Members · admin
      </div>
      {members.map((m) => (
        <div key={m.uid} className="list-row">
          <Avatar name={m.name} photo={m.photoURL} size={34} seed={m.uid} />
          <div style={{ flex: 1, fontWeight: 700 }}>{m.name}</div>
          {m.uid === league.adminUid ? (
            <span className="pill">Admin</span>
          ) : confirm === m.uid ? (
            <button
              className="btn btn-sm btn-danger"
              onClick={async () => {
                setConfirm(null);
                try {
                  await actions.removeMember(m.uid);
                  banner({ text: `${m.name} removed` });
                } catch {
                  banner({ text: "Couldn't remove. Check your connection." });
                }
              }}
            >
              Confirm
            </button>
          ) : (
            <button className="btn btn-sm btn-ghost" onClick={() => setConfirm(m.uid)}>
              Remove
            </button>
          )}
        </div>
      ))}
      {league.status === 'active' && (
        <p className="hint" style={{ margin: '8px 0 0' }}>
          Removing someone mid-season turns their remaining games into byes. Past results stay.
        </p>
      )}
    </div>
  );
}

function PlanSheet({ onClose }: { onClose: () => void }) {
  const { state, actions } = useApp();
  const banner = useBanner();
  const { today } = useNow();
  const base = pendingPlan(state.profile, mondayOf(today)) ?? planFor(state.profile, mondayOf(today));
  const [goal, setGoal] = useState<Goal>(base?.goal ?? 'balanced');
  const [draft, setDraft] = useState(toDraft(base?.targets));
  const [err, setErr] = useState('');
  return (
    <Sheet title="Goal & targets" onClose={onClose}>
      <div className="stack">
        <div className="pill blue" style={{ alignSelf: 'flex-start' }}>
          Starts Monday {shortDate(nextMonday())}
        </div>
        <GoalPicker value={goal} onChange={setGoal} />
        <TargetsForm draft={draft} onChange={setDraft} goal={goal} />
        {err && <div className="error">{err}</div>}
        <button
          className="btn btn-primary btn-block"
          onClick={() => {
            const { targets, error } = parseTargets(draft, goal);
            if (!targets) return setErr(error!);
            actions.changePlan(goal, targets);
            banner({ text: `Saved. Starts ${shortDate(nextMonday())}` });
            onClose();
          }}
        >
          Save for next week
        </button>
      </div>
    </Sheet>
  );
}

function NameSheet({ onClose }: { onClose: () => void }) {
  const { state, actions } = useApp();
  const [name, setName] = useState(state.profile?.displayName ?? '');
  return (
    <Sheet title="Display name" onClose={onClose}>
      <div className="stack">
        <input className="input" value={name} maxLength={40} autoFocus onChange={(e) => setName(e.target.value)} />
        <button
          className="btn btn-primary btn-block"
          disabled={!name.trim()}
          onClick={() => {
            actions.setDisplayName(name);
            onClose();
          }}
        >
          Save
        </button>
      </div>
    </Sheet>
  );
}

function MacroSheet({ onClose }: { onClose: () => void }) {
  const { state, actions } = useApp();
  const m = state.profile?.macroTargets ?? {};
  const [carbs, setCarbs] = useState(m.carbs ? String(m.carbs) : '');
  const [fat, setFat] = useState(m.fat ? String(m.fat) : '');
  const [fiber, setFiber] = useState(m.fiber ? String(m.fiber) : '');
  return (
    <Sheet title="Carbs, fat & fiber" onClose={onClose}>
      <div className="stack">
        <p className="hint" style={{ margin: 0 }}>
          Tracking only, no points. Leave blank to just see grams.
        </p>
        <div className="grid-3">
          <NumberField label="CARBS" value={carbs} onChange={setCarbs} suffix="g" />
          <NumberField label="FAT" value={fat} onChange={setFat} suffix="g" />
          <NumberField label="FIBER" value={fiber} onChange={setFiber} suffix="g" />
        </div>
        <button
          className="btn btn-primary btn-block"
          onClick={() => {
            actions.setMacroTargets({ carbs: parseNum(carbs), fat: parseNum(fat), fiber: parseNum(fiber) });
            onClose();
          }}
        >
          Save
        </button>
      </div>
    </Sheet>
  );
}

function DeleteSheet({ onClose }: { onClose: () => void }) {
  const { actions } = useApp();
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  return (
    <Sheet title="Delete account" onClose={onClose}>
      <div className="stack">
        <p className="hint" style={{ margin: 0, color: 'var(--text-2)' }}>
          This permanently deletes your food, workouts, saved meals, targets and sign-in. You leave your league. Your past daily points stay as
          numbers under "Former player" so your friends' records don't change.
        </p>
        <label className="field">
          <span>TYPE DELETE TO CONFIRM</span>
          <input className="input" value={typed} autoCapitalize="characters" onChange={(e) => setTyped(e.target.value)} />
        </label>
        {err && <div className="error">{err}</div>}
        <button
          className="btn btn-danger btn-block"
          disabled={typed.trim().toUpperCase() !== 'DELETE' || busy}
          onClick={async () => {
            setBusy(true);
            setErr('');
            try {
              await actions.deleteAccount();
            } catch {
              setErr("Couldn't finish. Check your connection, sign in again if asked, and retry.");
              setBusy(false);
            }
          }}
        >
          {busy ? 'Deleting…' : 'Delete everything'}
        </button>
      </div>
    </Sheet>
  );
}

const STRAVA_ERRORS: Record<string, string> = {
  reconnect: 'Strava stopped accepting this connection. Reconnect to keep your workouts coming in.',
  rate_limited: 'Strava is busy right now. Your workouts will come in on the next sync.',
  network: "Couldn't reach Strava. Check your signal and try again.",
  server: "Couldn't sync with Strava just now. Try again in a minute.",
};

function WatchSync() {
  const { state } = useApp();
  const strava = useStrava();
  const banner = useBanner();
  const [confirm, setConfirm] = useState(false);
  const demo = state.mode === 'demo';
  if (!strava.available && !demo) return null;

  const connect = () => {
    if (demo) banner({ text: 'Watch sync works in your real league, not the demo.' });
    else strava.connect();
  };

  return (
    <div className="card">
      <div className="card-title">Watch sync</div>
      {strava.connected ? (
        <div className="stack">
          <div>
            <div style={{ fontWeight: 800 }}>Strava connected</div>
            <div className="label">
              {strava.athleteName ? `${strava.athleteName} · ` : ''}
              {strava.syncing ? 'Syncing…' : strava.lastSync ? `Synced ${ago(strava.lastSync)}` : 'Not synced yet'}
            </div>
          </div>
          {strava.error && (
            <div className={strava.error === 'reconnect' ? 'error' : 'hint'} style={{ margin: 0 }}>
              {STRAVA_ERRORS[strava.error]}
            </div>
          )}
          {strava.error === 'reconnect' ? (
            <button className="btn btn-strava btn-block" onClick={connect}>
              Reconnect Strava
            </button>
          ) : (
            <button
              className="btn btn-ghost btn-block"
              disabled={strava.syncing}
              onClick={async () => {
                try {
                  const n = await strava.syncNow();
                  banner({ text: n ? `${n} workout${n === 1 ? '' : 's'} added from Strava` : 'Up to date. No new workouts.' });
                } catch {
                  /* shown on the card */
                }
              }}
            >
              {strava.syncing ? 'Syncing…' : 'Sync now'}
            </button>
          )}
          <p className="hint" style={{ margin: 0 }}>
            New workouts show up on Today when you open the app. Like anything you log, they count for today, or yesterday until
            noon. Tap one on Today to set how hard it was.
          </p>
          {confirm ? (
            <div className="row" style={{ gap: 8 }}>
              <button
                className="btn btn-sm btn-danger"
                onClick={async () => {
                  setConfirm(false);
                  await strava.disconnect();
                  banner({ text: 'Strava disconnected. Workouts already added stay.' });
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
              Disconnect Strava
            </button>
          )}
        </div>
      ) : (
        <div className="stack">
          <p style={{ margin: 0 }}>
            Most watches can send workouts to Strava: Apple Watch, Garmin, Fitbit, Samsung, Coros and more. Connect Strava and your
            workouts show up here on their own.
          </p>
          <button className="btn btn-strava btn-block" onClick={connect} disabled={strava.syncing}>
            {strava.syncing ? 'Connecting…' : 'Connect with Strava'}
          </button>
          <p className="hint" style={{ margin: 0 }}>
            Only the workout type, date and length are used. No maps, routes, locations or heart rate. Friends still only see your
            points.
          </p>
        </div>
      )}
      <div className="label" style={{ marginTop: 12, textAlign: 'right', fontWeight: 700, letterSpacing: 0.4 }}>
        Powered by Strava
      </div>
    </div>
  );
}
