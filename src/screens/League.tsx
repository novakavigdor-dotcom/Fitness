import { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { BONUS_POINTS, CALORIE_GOAL_FROM, CARDIO_LEVELS, DAY_MAX, FULL_DAY_MAX, GAIN_CALORIE_LEVELS, GOAL_LABEL, MAX_REST_DAYS, STRENGTH_LEVELS, WATCH_LEVELS, WATCH_MAX, fmtAvg, type Level } from '../scoring/scoring';
import { Avatar, Sheet } from '../components/ui';
import { IconChat, IconCrown } from '../components/icons';
import { useBanner } from '../components/Banner';
import { useApp } from '../data/AppContext';
import { useLeagueView, useNow, type LeagueView } from '../data/derived';
import { memberGoalFor } from '../data/plan';
import { formatCode } from '../data/util';
import { FitnessBoard } from './FitnessBoard';
import { cycleLength, recordText, type PlayerSummary } from '../lib/league';
import { addDays, currentMonday, nextMonday, shortDate, torontoDate, weekdayIndex } from '../lib/time';

export function League() {
  const { state } = useApp();
  const { today } = useNow();
  const lv = useLeagueView(today);
  const nav = useNavigate();
  const [tab, setTab] = useState<'board' | 'fitness' | 'rules'>('board');
  const { hash } = useLocation();
  useEffect(() => {
    if (hash === '#rules') setTab('rules');
  }, [hash]);
  const [player, setPlayer] = useState<string | null>(null);

  if (!state.league) return <NoLeague />;
  const lastWeek = lv?.weeks.at(-1);
  const seasonOver = !!lastWeek && today > addDays(lastWeek, 6);

  return (
    <div className="app fade-in">
      <div className="page-head">
        <div>
          <h1 className="page-title">{state.league.name}</h1>
          <div className="page-sub">
            {lv?.active.length ?? 0} players · {state.league.status === 'active' ? (seasonOver ? 'Season over' : 'Season live') : 'Pre-season'}
          </div>
        </div>
        <button className="icon-btn" aria-label="League chat" onClick={() => nav('/chat')}>
          <IconChat size={20} />
        </button>
      </div>

      <div className="segmented" style={{ marginBottom: 14 }}>
        <button className={tab === 'board' ? 'on' : ''} onClick={() => setTab('board')}>
          Leaderboard
        </button>
        <button className={tab === 'fitness' ? 'on' : ''} onClick={() => setTab('fitness')}>
          Fitness
        </button>
        <button className={tab === 'rules' ? 'on' : ''} onClick={() => setTab('rules')}>
          Rules
        </button>
      </div>

      {tab === 'rules' ? (
        <Rules />
      ) : tab === 'fitness' ? (
        <FitnessBoard today={today} />
      ) : state.league.status !== 'active' ? (
        <Preseason embedded />
      ) : (
        lv && <Leaderboard lv={lv} seasonOver={seasonOver} onOpen={setPlayer} />
      )}

      {player && lv && <PlayerSheet lv={lv} uid={player} onClose={() => setPlayer(null)} />}
    </div>
  );
}

function Leaderboard({ lv, seasonOver, onOpen }: { lv: LeagueView; seasonOver: boolean; onOpen: (uid: string) => void }) {
  const leaderHasPlayed = (lv.standings[0]?.seasonDays ?? 0) > 0;
  return (
    <div className="stack">
      {seasonOver && lv.standings[0] && (
        <div className="card row" style={{ borderColor: 'rgba(246,197,68,.5)' }}>
          <IconCrown size={22} style={{ color: 'var(--gold)' }} />
          <b>{lv.memberById.get(lv.standings[0].uid)?.name} wins the season.</b>
        </div>
      )}
      {lv.standings.map((p, i) => {
        const m = lv.memberById.get(p.uid);
        const first = i === 0 && leaderHasPlayed;
        return (
          <button key={p.uid} className={`lb-row ${first ? 'first' : ''}`} onClick={() => onOpen(p.uid)}>
            <span className="lb-rank num">{i + 1}</span>
            <span style={{ position: 'relative', display: 'inline-flex' }}>
              {first && <IconCrown size={20} className="crown" />}
              <Avatar name={m?.name ?? ''} photo={m?.photoURL} size={44} seed={p.uid} />
            </span>
            <span style={{ minWidth: 0 }}>
              <div className="lb-name">{m?.name}</div>
              <div className="lb-rec num">{recordText(p)}</div>
              {first && <span className="badge">MOST LOCKED IN</span>}
            </span>
            <span className="lb-avg">
              <b className="num">{fmtAvg(p.seasonAvg)}</b>
              <span>AVG</span>
            </span>
          </button>
        );
      })}
      <p className="hint" style={{ textAlign: 'center' }}>
        Ranked by wins, then season average. Tap a player for their history.
      </p>
    </div>
  );
}

function PlayerSheet({ lv, uid, onClose }: { lv: LeagueView; uid: string; onClose: () => void }) {
  const m = lv.memberById.get(uid);
  const s: PlayerSummary | undefined = lv.season.get(uid);
  const goal = memberGoalFor(m, currentMonday())?.goal;
  const maxWeekly = DAY_MAX;
  return (
    <Sheet title={m?.name ?? 'Player'} onClose={onClose}>
      <div className="stack">
        <div className="row">
          <Avatar name={m?.name ?? ''} photo={m?.photoURL} size={60} seed={uid} />
          <div>
            <div className="big-num num" style={{ fontSize: 32 }}>
              {s ? recordText(s) : '0-0'}
            </div>
            <div className="label">
              {goal ? GOAL_LABEL[goal] : ''} · {fmtAvg(s?.seasonAvg ?? 0)} season avg
            </div>
          </div>
        </div>

        <div className="card">
          <div className="card-title">Points history</div>
          {s && s.weekly.length ? (
            <div className="chart">
              {s.weekly.map((w, i) => (
                <div key={w.week} className={`col ${w.complete ? '' : 'live'}`}>
                  <b className="num">{Math.round(w.score)}</b>
                  <i style={{ height: `${Math.max(3, (w.score / maxWeekly) * 100)}%` }} />
                  <span>W{i + 1}</span>
                </div>
              ))}
            </div>
          ) : (
            <div className="hint">No points yet.</div>
          )}
        </div>

        <div className="card">
          <div className="card-title">Matchups</div>
          {s?.matches.length ? (
            [...s.matches].reverse().map((x) => {
              const opp = x.opponent ? lv.memberById.get(x.opponent) : null;
              const tag = x.opponent === null ? 'B' : x.outcome ?? 'live';
              return (
                <div key={x.week} className="list-row">
                  <span className={`outcome ${tag}`}>{tag === 'live' ? '•' : tag}</span>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontWeight: 700 }}>{opp ? `vs ${opp.name}` : 'Bye week'}</div>
                    <div className="label">Week {x.weekNumber} · {shortDate(x.week)}</div>
                  </div>
                  <div className="num" style={{ fontWeight: 800 }}>
                    {fmtAvg(x.mine)}
                    {opp && <span className="muted"> – {fmtAvg(x.theirs)}</span>}
                  </div>
                </div>
              );
            })
          ) : (
            <div className="hint">No matchups yet.</div>
          )}
        </div>
        <p className="hint" style={{ textAlign: 'center', margin: 0 }}>
          Only points are shared. Food and workouts stay private.
        </p>
      </div>
    </Sheet>
  );
}

export function NoLeague() {
  const nav = useNavigate();
  return (
    <div className="app fade-in">
      <div className="page-head">
        <h1 className="page-title">No league yet</h1>
      </div>
      <div className="card stack">
        <p className="hint" style={{ margin: 0 }}>
          You can still log food and workouts. Join a league to get matchups and a leaderboard.
        </p>
        <button className="btn btn-primary btn-block" onClick={() => nav('/profile#league')}>
          Join or create a league
        </button>
      </div>
    </div>
  );
}

/** Before the season: invite code, who has joined, and the admin's start button. */
export function Preseason({ embedded = false }: { embedded?: boolean }) {
  const { state, actions } = useApp();
  const banner = useBanner();
  const league = state.league!;
  const isAdmin = league.adminUid === state.authUser?.uid;
  const members = state.members.filter((m) => league.memberUids.includes(m.uid));
  const n = members.length;
  const cycle = cycleLength(Math.max(2, n));
  const isMonday = weekdayIndex(torontoDate()) === 0;
  const [start, setStart] = useState(isMonday ? currentMonday() : nextMonday());
  const [weeks, setWeeks] = useState(cycle);
  const [busy, setBusy] = useState(false);

  const body = (
    <div className="stack">
      {league.status === 'active' ? (
        <div className="card hint">
          The season starts on {shortDate(league.seasonStart!)}. Your first matchup shows here from that Monday.
        </div>
      ) : (
        <>
          <div className="card stack">
            <div className="card-title" style={{ margin: 0 }}>
              Invite code
            </div>
            <div className="code-box num">{formatCode(league.inviteCode)}</div>
            <ShareCode code={league.inviteCode} name={league.name} onCopied={() => banner({ text: 'Invite copied' })} />
          </div>
          <div className="card">
            <div className="card-title">
              Players <span className="num">{n}/12</span>
            </div>
            {members.map((m) => {
              const g = memberGoalFor(m, nextMonday())?.goal;
              return (
                <div key={m.uid} className="list-row">
                  <Avatar name={m.name} photo={m.photoURL} size={36} seed={m.uid} />
                  <div style={{ flex: 1 }}>
                    <div style={{ fontWeight: 700 }}>
                      {m.name} {m.uid === league.adminUid && <span className="pill" style={{ marginLeft: 6 }}>Admin</span>}
                    </div>
                    <div className="label">{g ? GOAL_LABEL[g] : ''}</div>
                  </div>
                </div>
              );
            })}
          </div>
          {isAdmin ? (
            <div className="card stack">
              <div className="card-title" style={{ margin: 0 }}>
                Start the season
              </div>
              <div className="label-caps">First week</div>
              <div className="chips">
                {isMonday && (
                  <button className={`chip ${start === currentMonday() ? 'on' : ''}`} onClick={() => setStart(currentMonday())}>
                    Today ({shortDate(currentMonday())})
                  </button>
                )}
                <button className={`chip ${start === nextMonday() ? 'on' : ''}`} onClick={() => setStart(nextMonday())}>
                  Next Monday ({shortDate(nextMonday())})
                </button>
                <button className={`chip ${start === addDays(nextMonday(), 7) ? 'on' : ''}`} onClick={() => setStart(addDays(nextMonday(), 7))}>
                  {shortDate(addDays(nextMonday(), 7))}
                </button>
              </div>
              <div className="label-caps">Length</div>
              <div className="chips">
                {[cycle, cycle * 2, 4, 8, 12]
                  .filter((v, i, a) => a.indexOf(v) === i && v <= 52)
                  .sort((x, y) => x - y)
                  .map((w) => (
                    <button key={w} className={`chip num ${weeks === w ? 'on' : ''}`} onClick={() => setWeeks(w)}>
                      {w} weeks{w === cycle ? ' · everyone once' : w === cycle * 2 ? ' · everyone twice' : ''}
                    </button>
                  ))}
              </div>
              <p className="hint" style={{ margin: 0 }}>
                The round-robin schedule is made when you start. Nobody can join after that. {n % 2 === 1 ? 'With an odd number of players, one player has a bye each week.' : ''}
              </p>
              <button
                className="btn btn-primary btn-block"
                disabled={busy || n < 2}
                onClick={async () => {
                  setBusy(true);
                  try {
                    await actions.startSeason(start, weeks);
                    banner({ text: 'Season scheduled. Lock in.' });
                  } catch {
                    banner({ text: "Couldn't start. Check your connection." });
                  } finally {
                    setBusy(false);
                  }
                }}
              >
                {n < 2 ? 'Need at least 2 players' : `Start season · ${n} players`}
              </button>
            </div>
          ) : (
            <div className="card hint">Waiting for the admin to start the season.</div>
          )}
        </>
      )}
    </div>
  );

  if (embedded) return body;
  return (
    <div className="app fade-in">
      <div className="page-head">
        <div>
          <h1 className="page-title">Matchup</h1>
          <div className="page-sub">{league.name} · Pre-season</div>
        </div>
      </div>
      {body}
    </div>
  );
}

export function ShareCode({ code, name, onCopied }: { code: string; name: string; onCopied: () => void }) {
  const text = `Join my Locked In league "${name}". Code: ${formatCode(code)}\n${window.location.origin}`;
  return (
    <button
      className="btn btn-ghost btn-block"
      onClick={async () => {
        if (navigator.share) {
          try {
            await navigator.share({ title: 'Locked In', text });
            return;
          } catch {
            /* user cancelled: fall through to copy */
          }
        }
        await navigator.clipboard?.writeText(text);
        onCopied();
      }}
    >
      Share invite
    </button>
  );
}

function LevelTable({ unit, levels }: { unit: string; levels: Level[] }) {
  let sum = 0;
  return (
    <table>
      <thead>
        <tr>
          <th>Reach</th>
          <th>Adds</th>
          <th>Total</th>
        </tr>
      </thead>
      <tbody>
        {levels.map((l) => {
          sum += l.pts;
          return (
            <tr key={l.at}>
              <td className="num">
                {l.at.toLocaleString()} {unit}
              </td>
              <td className="num">+{l.pts}</td>
              <td className="num">{sum}</td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

function Rules() {
  return (
    <div className="stack rules">
      <div className="card">
        <h3>How a day is scored</h3>
        <p>
          Every day is worth up to <b>{FULL_DAY_MAX} points</b>: strength 32, cardio 34, calories 37, protein 20, bonus 11 and watch {WATCH_MAX}. If either player in a
          matchup has no watch, the watch points come off and that matchup is out of {DAY_MAX}. Levels stack: every
          level you reach adds its points on top of the ones below. In between levels, points rise evenly.
        </p>
      </div>
      <div className="card">
        <h3>Strength</h3>
        <LevelTable unit="min" levels={STRENGTH_LEVELS} />
        <h3>Cardio</h3>
        <LevelTable unit="min" levels={CARDIO_LEVELS} />
        <p>
          Points shown are for Hard. Medium earns 80% and Easy 60%. Sessions on the same day add their minutes together. Watch workouts set
          the effort from heart rate.
        </p>
      </div>
      <div className="card">
        <h3>Calories eaten</h3>
        <p>You choose how many calories you want to eat a day. Reach that number for the full 37. Below it you earn points in proportion.</p>
        <ul>
          <li>{GOAL_LABEL.build}: going over your goal never costs points.</li>
          <li>
            {GOAL_LABEL.lose} and {GOAL_LABEL.balanced}: up to 5% over still gets the full 37. Past that, points drop and hit zero at 30% over.
          </li>
        </ul>
        {torontoDate() < CALORIE_GOAL_FROM && (
          <>
            <p>
              <b>This starts Monday, {shortDate(CALORIE_GOAL_FROM)}.</b> Until then, {GOAL_LABEL.lose} and {GOAL_LABEL.balanced} get the full 37 inside
              their range, and {GOAL_LABEL.build} uses these levels:
            </p>
            <LevelTable unit="cal" levels={GAIN_CALORIE_LEVELS} />
          </>
        )}
      </div>
      <div className="card">
        <h3>Protein</h3>
        <p>Up to 20 points, growing in proportion to your target and stopping once you hit it.</p>
      </div>
      <div className="card">
        <h3>Bonus (once a day each)</h3>
        <ul>
          <li>Walk: {BONUS_POINTS.walk}</li>
          <li>Stretching or arm care: {BONUS_POINTS.stretch}</li>
          <li>Sauna: {BONUS_POINTS.sauna}</li>
          <li>Cold plunge: {BONUS_POINTS.cold}</li>
        </ul>
      </div>
      <div className="card">
        <h3>Watch (up to {WATCH_MAX})</h3>
        {Object.values(WATCH_LEVELS).map((w) => (
          <div key={w.label}>
            <p>
              <b>{w.label}</b>
            </p>
            <LevelTable unit={w.unit} levels={w.levels} />
          </div>
        ))}
        <p>
          These count only when <b>both</b> players in the matchup have a watch. You can turn yours on in Profile any time and it
          counts right away; turning it off starts the next week. Standings averages leave watch points out, so everyone is compared the same
          way. Friends see one combined watch number, never your sleep.
        </p>
      </div>
      <div className="card">
        <h3>Rest days</h3>
        <p>
          Plan up to {MAX_REST_DAYS} rest days a week in your Profile before the week starts. On a rest day your strength and cardio points equal your
          average from that week's training days. Rest is part of the plan and doesn't cost you. Unlogged training days count as 0 in that
          average.
        </p>
      </div>
      <div className="card">
        <h3>Matchups</h3>
        <ul>
          <li>Weeks run Monday to Sunday, Toronto time.</li>
          <li>You face one friend a week in a round-robin. With an odd number of players someone has a bye: no win, no loss.</li>
          <li>Your live score is the average of your days so far, including today. The final score is the average of all 7 days. A day with nothing logged counts as 0.</li>
          <li>Higher final score wins. Equal scores are a tie.</li>
          <li>You can edit entries until noon the next day. Then they lock.</li>
          <li>Win chance is a simple estimate from season averages, the current score and days left. It shows once both players have 3 logged days.</li>
          <li>Standings: most wins first, then the higher season average.</li>
        </ul>
      </div>
      <div className="card">
        <h3>Privacy</h3>
        <p>
          Friends see your name, photo, goal type, rest days and points per category per day. Never your food, workouts or targets. Scores are
          self-reported, so play fair: it's your friends.
        </p>
      </div>
    </div>
  );
}
