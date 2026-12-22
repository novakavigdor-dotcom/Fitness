/** League tab: everyone's shared fitness numbers. Bragging rights only, no effect on matchups. */
import { useState } from 'react';
import { Avatar, Segmented, Sheet } from '../components/ui';
import { IconCrown } from '../components/icons';
import { useApp } from '../data/AppContext';
import { EMPTY_DAY, fmtDuration, fmtInt, fmtKm, sumDays, type SharedDay } from '../lib/fitness';
import { addDays, DAY_SHORT, mondayOf, shortDate, weekDates } from '../lib/time';

type Metric = keyof SharedDay;
const METRICS: { value: Metric; label: string }[] = [
  { value: 'cal', label: 'Active cal' },
  { value: 'min', label: 'Active' },
  { value: 'km', label: 'Distance' },
  { value: 'steps', label: 'Steps' },
  { value: 'n', label: 'Workouts' },
];

export function fmtMetric(m: Metric, v: number): string {
  if (m === 'cal') return `${fmtInt(v)} cal`;
  if (m === 'min') return fmtDuration(v);
  if (m === 'km') return fmtKm(v);
  if (m === 'steps') return fmtInt(v);
  return String(v);
}

export function FitnessBoard({ today }: { today: string }) {
  const { state } = useApp();
  const [metric, setMetric] = useState<Metric>('cal');
  const thisMonday = mondayOf(today);
  const [week, setWeek] = useState(thisMonday);
  const [open, setOpen] = useState<string | null>(null);
  const uids = state.league?.memberUids ?? [];
  const days = weekDates(week).filter((d) => d <= today);

  const rows = uids
    .map((uid) => {
      const doc = state.fitness.find((f) => f.uid === uid && f.week === week);
      const total = sumDays(days.map((d) => doc?.days[d] ?? EMPTY_DAY));
      return { uid, total, doc };
    })
    .sort((a, b) => b.total[metric] - a.total[metric]);
  const leader = rows[0]?.total[metric] ?? 0;

  return (
    <div className="stack">
      <div className="segmented">
        <button className={week === thisMonday ? 'on' : ''} onClick={() => setWeek(thisMonday)}>
          This week
        </button>
        <button className={week !== thisMonday ? 'on' : ''} onClick={() => setWeek(addDays(thisMonday, -7))}>
          Last week
        </button>
      </div>
      <div className="chip-scroll">
        <Segmented options={METRICS} value={metric} onChange={setMetric} />
      </div>
      {rows.map((r, i) => {
        const m = state.members.find((x) => x.uid === r.uid);
        const v = r.total[metric];
        const first = i === 0 && v > 0;
        return (
          <button key={r.uid} className={`lb-row ${first ? 'first' : ''}`} onClick={() => setOpen(r.uid)}>
            <span className="lb-rank num">{i + 1}</span>
            <span style={{ position: 'relative', display: 'inline-flex' }}>
              {first && <IconCrown size={20} className="crown" />}
              <Avatar name={m?.name ?? ''} photo={m?.photoURL} size={44} seed={r.uid} />
            </span>
            <span style={{ minWidth: 0 }}>
              <div className="lb-name">
                {m?.name}
                {r.uid === state.authUser?.uid ? ' (you)' : ''}
              </div>
              <div className="fit-board-bar">
                <span style={{ width: `${leader > 0 ? (v / leader) * 100 : 0}%` }} />
              </div>
            </span>
            <span className="lb-avg">
              <b className="num" style={{ fontSize: 16 }}>
                {fmtMetric(metric, v)}
              </b>
            </span>
          </button>
        );
      })}
      <p className="hint" style={{ textAlign: 'center' }}>
        Week of {shortDate(week)}. From everyone's watch and logged workouts. Just for bragging rights: it doesn't change matchups.
      </p>
      {open && <FitnessPlayer uid={open} week={week} today={today} onClose={() => setOpen(null)} />}
    </div>
  );
}

function FitnessPlayer({ uid, week, today, onClose }: { uid: string; week: string; today: string; onClose: () => void }) {
  const { state } = useApp();
  const m = state.members.find((x) => x.uid === uid);
  const doc = state.fitness.find((f) => f.uid === uid && f.week === week);
  const dates = weekDates(week);
  const total = sumDays(dates.filter((d) => d <= today).map((d) => doc?.days[d] ?? EMPTY_DAY));
  return (
    <Sheet title={m?.name ?? 'Player'} onClose={onClose}>
      <div className="stack">
        <div className="grid-3" style={{ rowGap: 12 }}>
          {METRICS.map((x) => (
            <div key={x.value}>
              <div className="label">{x.label}</div>
              <div className="num" style={{ fontWeight: 800 }}>
                {fmtMetric(x.value, total[x.value])}
              </div>
            </div>
          ))}
        </div>
        <div className="fit-day-table">
          <div className="head">
            <span>Day</span>
            <span>Act. cal</span>
            <span>Active</span>
            <span>Km</span>
            <span>Steps</span>
          </div>
          {dates.map((d, i) => {
            const x = doc?.days[d];
            const future = d > today;
            return (
              <div key={d} className={future ? 'future' : ''}>
                <span>
                  {DAY_SHORT[i]} <small className="muted">{Number(d.slice(8))}</small>
                </span>
                <span className="num">{x ? fmtInt(x.cal) : '—'}</span>
                <span className="num">{x ? `${x.min}m` : '—'}</span>
                <span className="num">{x ? x.km.toFixed(1) : '—'}</span>
                <span className="num">{x ? fmtInt(x.steps) : '—'}</span>
              </div>
            );
          })}
        </div>
        <p className="hint" style={{ margin: 0 }}>
          Only these daily totals are shared. Heart rate, sleep and food stay private.
        </p>
      </div>
    </Sheet>
  );
}
