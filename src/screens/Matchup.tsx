import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { BONUS_MAX, WATCH_MAX, dayMax, fmtAvg, fmtPts, type Category, type DayPoints, type WeekResult } from '../scoring/scoring';
import { AnimatedNumber, Avatar } from '../components/ui';
import { CATEGORY_ICON, IconChat } from '../components/icons';
import { useApp } from '../data/AppContext';
import { maxesFor, useLeagueView, useNow, type LeagueView } from '../data/derived';
import { matchupOdds, recordText, weekPairings, type Pairing } from '../lib/league';
import { DAY_SHORT, mondayOf, shortDate, weekDates } from '../lib/time';
import type { Member } from '../data/types';
import { NoLeague, Preseason } from './League';

const CATS: { key: Category | 'bon' | 'wat'; label: string }[] = [
  { key: 'cal', label: 'Calories' },
  { key: 'pro', label: 'Protein' },
  { key: 'str', label: 'Strength' },
  { key: 'car', label: 'Cardio' },
  { key: 'bon', label: 'Bonus' },
  { key: 'wat', label: 'Watch' },
];

export function Matchup() {
  const { state } = useApp();
  const { today } = useNow();
  const lv = useLeagueView(today);
  const nav = useNavigate();
  const weeks = lv?.weeks ?? [];
  const thisWeek = mondayOf(today);
  const defaultIdx = Math.max(0, weeks.includes(thisWeek) ? weeks.indexOf(thisWeek) : today > (weeks.at(-1) ?? '') ? weeks.length - 1 : 0);
  const [picked, setIdx] = useState<number | null>(null);
  const idx = picked ?? defaultIdx;
  const [view, setView] = useState<'mine' | 'league'>('mine');
  const [focus, setFocus] = useState<Pairing | null>(null);
  const [day, setDay] = useState<string | null>(null);

  if (!state.league) return <NoLeague />;
  if (state.league.status !== 'active' || !lv || !weeks.length) return <Preseason />;

  const week = weeks[Math.min(idx, weeks.length - 1)];
  const uid = state.authUser!.uid;
  const pairs = weekPairings(state.league.schedule ?? {}, week, state.members);
  const mine = pairs.find((p) => p.a === uid || p.b === uid) ?? null;
  const shown = view === 'league' && focus ? focus : view === 'mine' ? mine : null;
  const started = week <= today;

  return (
    <div className="app fade-in">
      <div className="page-head">
        <div>
          <h1 className="page-title">Matchup</h1>
          <div className="page-sub">
            Week {weeks.indexOf(week) + 1} · {shortDate(week)} – {shortDate(weekDates(week)[6])}
          </div>
        </div>
        <button className="icon-btn" aria-label="League chat" onClick={() => nav('/chat')}>
          <IconChat size={20} />
        </button>
      </div>

      <div className="chips" style={{ marginBottom: 10 }}>
        {weeks.map((w, i) => (
          <button
            key={w}
            className={`chip ${w === week ? 'on' : ''}`}
            onClick={() => {
              setIdx(i);
              setDay(null);
              setFocus(null);
            }}
          >
            Week {i + 1}
            {w === thisWeek && <span style={{ width: 6, height: 6, borderRadius: 9, background: 'var(--accent)' }} />}
          </button>
        ))}
      </div>

      <div className="segmented" style={{ marginBottom: 14 }}>
        <button className={view === 'mine' ? 'on' : ''} onClick={() => { setView('mine'); setFocus(null); }}>
          My matchup
        </button>
        <button className={view === 'league' ? 'on' : ''} onClick={() => { setView('league'); setFocus(null); }}>
          All matchups
        </button>
      </div>

      {!started && (
        <div className="card hint" style={{ marginBottom: 12 }}>
          This week hasn't started yet. Scores show from Monday.
        </div>
      )}

      {view === 'league' && !focus ? (
        <LeagueMatchups lv={lv} pairs={pairs} week={week} today={today} uid={uid} onOpen={(p) => { setFocus(p); setDay(null); }} />
      ) : shown ? (
        shown.b === null ? (
          <Bye lv={lv} uid={shown.a} week={week} today={today} />
        ) : (
          <MatchDetail lv={lv} a={shown.a} b={shown.b} week={week} today={today} day={day} setDay={setDay} onBack={focus ? () => setFocus(null) : undefined} />
        )
      ) : (
        <div className="card hint">You're not in a matchup this week.</div>
      )}

      <button className="btn btn-ghost btn-block" style={{ marginTop: 14 }} onClick={() => nav('/chat')}>
        <IconChat size={18} /> Message the league
      </button>
    </div>
  );
}

function MatchDetail({
  lv,
  a,
  b,
  week,
  today,
  day,
  setDay,
  onBack,
}: {
  lv: LeagueView;
  a: string;
  b: string;
  week: string;
  today: string;
  day: string | null;
  setDay: (d: string | null) => void;
  onBack?: () => void;
}) {
  const ma = lv.memberById.get(a);
  const mb = lv.memberById.get(b);
  const watch = lv.book.watchCounts(ma, mb, week, today);
  const wa = lv.book.week(a, week, today, watch);
  const wb = lv.book.week(b, week, today, watch);
  const sa = lv.season.get(a);
  const sb = lv.season.get(b);
  const live = !wa.complete && week <= today;
  const odds = live ? matchupOdds({ week: wa, summary: sa }, { week: wb, summary: sb }) : null;
  const scoreA = day ? wa.totals[day] ?? 0 : wa.score;
  const scoreB = day ? wb.totals[day] ?? 0 : wb.score;
  const final = wa.complete && wb.complete;
  const res = final ? (Math.round(scoreA * 1e6) > Math.round(scoreB * 1e6) ? 'a' : Math.round(scoreA * 1e6) < Math.round(scoreB * 1e6) ? 'b' : 'tie') : null;

  return (
    <div className="stack">
      {onBack && (
        <button className="chip" style={{ alignSelf: 'flex-start' }} onClick={onBack}>
          ← All matchups
        </button>
      )}
      <div className="card vs-card">
        <div className="vs-grid">
          <Side max={dayMax(watch)} m={ma} avg={sa?.seasonAvg ?? 0} score={scoreA} lead={scoreA > scoreB + 1e-9} decimals={day ? 0 : 1} />
          <div className="vs-mid">
            <span className="vs">VS</span>
            <span className="label-caps" style={{ marginTop: 6 }}>Record</span>
            <span className="vs-rec num">
              {sa ? recordText(sa) : '0-0'} <span className="muted">·</span> {sb ? recordText(sb) : '0-0'}
            </span>
            {final && (
              <span className="pill blue" style={{ marginTop: 6 }}>
                {res === 'tie' ? 'Tie' : 'Final'}
              </span>
            )}
          </div>
          <Side max={dayMax(watch)} m={mb} avg={sb?.seasonAvg ?? 0} score={scoreB} lead={scoreB > scoreA + 1e-9} right decimals={day ? 0 : 1} />
        </div>
        {live &&
          (odds !== null ? (
            <div className="odds">
              <div className="odds-bar">
                <i style={{ width: `${odds * 100}%` }} />
                <i style={{ width: `${(1 - odds) * 100}%` }} />
              </div>
              <div className="odds-labels">
                <span>
                  <b className="num">{Math.round(odds * 100)}%</b> win chance
                </span>
                <span>
                  <b className="num">{100 - Math.round(odds * 100)}%</b>
                </span>
              </div>
            </div>
          ) : (
            <div className="odds-labels" style={{ justifyContent: 'center', marginTop: 14 }}>
              Win chance shows once you both have 3 logged days
            </div>
          ))}
        <WatchRule a={ma} b={mb} aWears={lv.book.wears(ma, week, today)} bWears={lv.book.wears(mb, week, today)} />
      </div>

      <div className="card" style={{ padding: '8px 10px' }}>
        <div className="days">
          <button className={day === null ? 'on' : ''} onClick={() => setDay(null)}>
            Week
          </button>
          {weekDates(week).map((d, i) => (
            <button key={d} className={`${day === d ? 'on' : ''} ${d === today ? 'today' : ''}`} disabled={d > today} onClick={() => setDay(d)}>
              {DAY_SHORT[i]}
            </button>
          ))}
        </div>
      </div>

      <div className="card" style={{ padding: '6px 16px' }}>
        {CATS.filter((c) => c.key !== 'wat' || watch).map(({ key, label }) => (
          <CatRow
            key={key}
            label={label}
            k={key}
            pa={pointsFor(wa, day)}
            pb={pointsFor(wb, day)}
            maxA={key === 'wat' ? WATCH_MAX : key === 'bon' ? BONUS_MAX : maxesFor(ma, week).maxes[key]}
            maxB={key === 'wat' ? WATCH_MAX : key === 'bon' ? BONUS_MAX : maxesFor(mb, week).maxes[key]}
          />
        ))}
      </div>
      <p className="hint" style={{ textAlign: 'center', margin: 0 }}>
        {day ? `Points on ${shortDate(day)}.` : 'Daily average so far this week.'} Highlight = filled more of their own max.
      </p>
    </div>
  );
}

function pointsFor(w: WeekResult, day: string | null): DayPoints | null {
  if (day) return w.effective[day] ?? null;
  return w.elapsed.length ? w.category : null;
}

function CatRow({ label, k, pa, pb, maxA, maxB }: { label: string; k: keyof DayPoints; pa: DayPoints | null; pb: DayPoints | null; maxA: number; maxB: number }) {
  const Icon = CATEGORY_ICON[k];
  const va = pa?.[k] ?? 0;
  const vb = pb?.[k] ?? 0;
  const ra = maxA ? va / maxA : -1;
  const rb = maxB ? vb / maxB : -1;
  const aWins = maxA > 0 && ra > rb + 1e-9 && va > 0;
  const bWins = maxB > 0 && rb > ra + 1e-9 && vb > 0;
  const cell = (v: number, max: number, win: boolean, right = false) =>
    max === 0 ? (
      <span className={`val muted ${right ? 'right' : ''}`}>–</span>
    ) : (
      <span className={`val num ${win ? 'win' : ''} ${right ? 'right' : ''}`}>
        <AnimatedNumber value={v} />
        <small>/{fmtPts(max)}</small>
      </span>
    );
  return (
    <div className="cat-row">
      {cell(va, maxA, aWins)}
      <div className="cat-mid">
        <Icon size={18} />
        {label}
      </div>
      {cell(vb, maxB, bWins, true)}
    </div>
  );
}

function Side({ max, m, avg, score, lead, right, decimals }: { max: number; m?: Member; avg: number; score: number; lead: boolean; right?: boolean; decimals: number }) {
  const name = m?.name ?? 'Player';
  return (
    <div className={`vs-side ${right ? 'right' : ''}`}>
      <Avatar name={name} photo={m?.photoURL} size={52} seed={m?.uid} />
      <div className="vs-name">{name}</div>
      <div className="vs-avg num">{fmtAvg(avg)} avg</div>
      <div className={`vs-score ${lead ? 'lead' : ''}`}>
        <AnimatedNumber value={score} decimals={decimals} />
      </div>
      <div className="vs-of num">/ {max} pts</div>
    </div>
  );
}

function Bye({ lv, uid, week, today }: { lv: LeagueView; uid: string; week: string; today: string }) {
  const m = lv.memberById.get(uid);
  const watch = lv.book.wears(m, week, today);
  const w = lv.book.week(uid, week, today, watch);
  return (
    <div className="card vs-card" style={{ textAlign: 'center' }}>
      <Avatar name={m?.name ?? ''} photo={m?.photoURL} size={60} seed={uid} />
      <h2 style={{ margin: '12px 0 4px' }}>Bye week</h2>
      <p className="hint" style={{ margin: 0 }}>
        {m?.name ?? 'This player'} has no opponent this week. A bye is not a win or a loss, but food, workout and bonus points still count toward the season average.
      </p>
      <div className="big-num num" style={{ marginTop: 14 }}>
        <AnimatedNumber value={w.score} decimals={1} />
      </div>
      <div className="vs-of">/ {dayMax(watch)} pts</div>
    </div>
  );
}

function LeagueMatchups({ lv, pairs, week, today, uid, onOpen }: { lv: LeagueView; pairs: Pairing[]; week: string; today: string; uid: string; onOpen: (p: Pairing) => void }) {
  const sorted = useMemo(() => [...pairs].sort((x, y) => Number(y.a === uid || y.b === uid) - Number(x.a === uid || x.b === uid)), [pairs, uid]);
  return (
    <div className="stack">
      {sorted.map((p) => {
        const a = lv.memberById.get(p.a);
        const b = p.b ? lv.memberById.get(p.b) : undefined;
        const watch = p.b ? lv.book.watchCounts(a, b, week, today) : lv.book.wears(a, week, today);
        const sa = lv.book.week(p.a, week, today, watch).score;
        const sb = p.b ? lv.book.week(p.b, week, today, watch).score : 0;
        return (
          <button key={p.a + (p.b ?? 'bye')} className="card mini-match" onClick={() => onOpen(p)}>
            <span className="p">
              <Avatar name={a?.name ?? ''} photo={a?.photoURL} size={32} seed={p.a} />
              <span>{a?.name.split(' ')[0]}</span>
            </span>
            {p.b ? (
              <span className="s num">
                <span className={sa > sb + 1e-9 ? 'lead' : ''}>{fmtAvg(sa)}</span>
                <span className="muted">–</span>
                <span className={sb > sa + 1e-9 ? 'lead' : ''}>{fmtAvg(sb)}</span>
              </span>
            ) : (
              <span className="pill">Bye</span>
            )}
            <span className="p right">
              {b && <Avatar name={b.name} photo={b.photoURL} size={32} seed={b.uid} />}
              <span>{b?.name.split(' ')[0] ?? ''}</span>
            </span>
          </button>
        );
      })}
    </div>
  );
}

/** Says whether this matchup is out of 200 or 134, and why. */
function WatchRule({ a, b, aWears, bWears }: { a?: Member; b?: Member; aWears: boolean; bWears: boolean }) {
  if (!a || !b) return null;
  const missing = [...(aWears ? [] : [a]), ...(bWears ? [] : [b])].map((m) => m.name.split(' ')[0]);
  return (
    <div className="label" style={{ textAlign: 'center', marginTop: 12 }}>
      {missing.length === 0
        ? `⌚ Both have a watch: ${WATCH_MAX} watch points count, so days are out of ${dayMax(true)}.`
        : `⌚ ${missing.join(' and ')} ${missing.length > 1 ? "don't" : "doesn't"} have a watch: the ${WATCH_MAX} watch points are off, so days are out of ${dayMax(false)}.`}
    </div>
  );
}
