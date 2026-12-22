/**
 * Fitness: everything the watch knows, for one player (private), plus how it
 * turns into league points. Friends only ever see the five shared totals.
 */
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { AnimatedNumber, Avatar, NumberField, Ring, Sheet } from '../components/ui';
import {
  IconCardio,
  IconDrop,
  IconFlame,
  IconGauge,
  IconHeart,
  IconLungs,
  IconMoon,
  IconRoute,
  IconStairs,
  IconSteps,
  IconStrength,
  IconTrophy,
  IconWave,
  WORKOUT_ICON,
} from '../components/icons';
import { useApp } from '../data/AppContext';
import { myDayPoints, useNow } from '../data/derived';
import type { WorkoutEntry } from '../data/types';
import { fmtDuration, fmtInt, fmtKm, sharedDay, speedLabel, sumDays, workoutStreak, type DailyStats } from '../lib/fitness';
import { referenceMaxHr } from '../lib/strava';
import { addDays, DAY_SHORT, mondayOf, prettyDate, weekDates, weekdayIndex } from '../lib/time';
import { BONUS_MAX, CATEGORY_MAXES, fmtPts } from '../scoring/scoring';
import { WORKOUT_LABEL } from './LogSheets';
import { AppleHealthCard, FitbitCard, ScreenshotCard, StravaCard } from './Sources';

/** Ring goals. Simple defaults; the point is the trend, not the number. */
const GOALS = { cal: 2500, min: 30, steps: 10000 };
/** Scale for the week chart, which shows active calories (what the league compares). */
const ACTIVE_CAL_SCALE = 500;
const RING = { cal: '#ff6b4a', min: '#2f80ff', steps: '#34d399' };

export function Fitness() {
  const { state } = useApp();
  const { today } = useNow();
  const [date, setDate] = useState(today);
  const [hrSheet, setHrSheet] = useState(false);

  useEffect(() => {
    if (window.location.hash === '#sources') document.getElementById('sources')?.scrollIntoView({ behavior: 'smooth' });
  }, []);

  const daily = state.daily.find((d) => d.date === date);
  const workouts = useMemo(
    () => state.workouts.filter((w) => w.date === date).sort((a, b) => a.createdAt - b.createdAt),
    [state.workouts, date],
  );
  const shared = sharedDay(daily, workouts);
  const { points, goal } = myDayPoints(state, date);
  const maxes = CATEGORY_MAXES[goal];
  const last7 = Array.from({ length: 7 }, (_, i) => addDays(today, i - 6));
  const avg = (key: keyof DailyStats) => {
    const vals = state.daily
      .filter((d) => d.date !== date && d.date >= addDays(date, -7) && d.date < date)
      .map((d) => Number(d[key]))
      .filter((v) => Number.isFinite(v) && v > 0);
    return vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : undefined;
  };
  const hasAny = state.daily.length > 0 || state.workouts.some((w) => w.stats);
  const totalCal = daily?.totalCal ?? (daily?.activeCal !== undefined && daily?.restingCal !== undefined ? daily.activeCal + daily.restingCal : undefined);
  // The ring shows total calories burned, like the watch apps. Without watch data, only workouts are known.
  const ringCal = totalCal ?? shared.cal;

  return (
    <div className="app fade-in">
      <div className="page-head">
        <div>
          <h1 className="page-title">Fitness</h1>
          <div className="page-sub">
            {prettyDate(date)}
            {daily ? ` · ${daily.source === 'apple' ? 'Apple Health' : daily.source === 'fitbit' ? 'Fitbit' : 'Screenshot'}` : ''}
            {state.mode === 'demo' ? ' · Demo' : ''}
          </div>
        </div>
        <Avatar name={state.profile!.displayName} photo={state.profile!.photoURL} size={40} seed={state.authUser?.uid} />
      </div>

      {/* ------------------------------------------------ day picker */}
      <div className="day-strip">
        {last7.map((d) => (
          <button key={d} className={d === date ? 'on' : ''} onClick={() => setDate(d)}>
            <span>{DAY_SHORT[weekdayIndex(d)][0]}</span>
            <b className="num">{Number(d.slice(8))}</b>
          </button>
        ))}
      </div>

      <div className="stack">
        {/* ------------------------------------------------ rings */}
        <div className="card">
          <div className="fit-rings">
            <div className="fit-rings-art">
              <Ring size={168} stroke={16} value={ringCal} max={GOALS.cal} color={RING.cal} />
              <div className="fit-ring-inner" style={{ inset: 20 }}>
                <Ring size={128} stroke={16} value={shared.min} max={GOALS.min} color={RING.min} />
              </div>
              <div className="fit-ring-inner" style={{ inset: 40 }}>
                <Ring size={88} stroke={16} value={shared.steps} max={GOALS.steps} color={RING.steps} />
              </div>
            </div>
            <div className="stack" style={{ gap: 10, flex: 1, minWidth: 0 }}>
              <RingLegend
                color={RING.cal}
                label={totalCal ? 'Calories burned' : 'Calories burned (workouts)'}
                value={ringCal}
                unit="cal"
                goal={GOALS.cal}
                note={shared.cal ? `${fmtInt(shared.cal)} active` : undefined}
              />
              <RingLegend color={RING.min} label="Active" value={shared.min} unit="min" goal={GOALS.min} />
              <RingLegend color={RING.steps} label="Steps" value={shared.steps} unit="" goal={GOALS.steps} />
            </div>
          </div>
          <p className="hint" style={{ margin: '12px 0 0' }}>
            Calories burned is your full day, same as your watch. The league compares active calories (from moving), so bigger
            bodies don't win by default, plus active minutes, steps, distance and workouts. Heart rate and sleep stay private.
          </p>
        </div>

        {!hasAny && (
          <div className="card hint" style={{ margin: 0 }}>
            Connect your watch below. Workouts come from Strava; steps, sleep and heart health come from Fitbit or the Apple Health
            Shortcut.
          </div>
        )}

        {/* ------------------------------------------------ points */}
        <div className="card">
          <div className="card-title">Training points</div>
          <div className="grid-3 fit-points">
            <PointTile icon={<IconStrength size={18} />} label="Strength" v={points.str} max={maxes.str} />
            <PointTile icon={<IconCardio size={18} />} label="Cardio" v={points.car} max={maxes.car} />
            <PointTile icon={<IconTrophy size={18} />} label="Bonus" v={points.bon} max={BONUS_MAX} />
          </div>
          <p className="hint" style={{ margin: '10px 0 0' }}>
            Watch workouts score exactly like logged ones. Effort comes from your heart rate (max{' '}
            <button className="link" onClick={() => setHrSheet(true)}>
              {maxHrLabel(state.profile?.maxHr)}
            </button>
            ), unless you rated it on Strava.
          </p>
        </div>

        {/* ------------------------------------------------ all-day stats */}
        <div className="card">
          <div className="card-title">{date === today ? "Today's body" : 'Body'}</div>
          <div className="grid-2 fit-stats">
            <Stat icon={<IconFlame size={18} />} label="Total burned" partial={date === today} value={totalCal} unit="cal" avg={avg('totalCal')} />
            <Stat icon={<IconRoute size={18} />} label="Distance" partial={date === today} value={shared.km || undefined} unit="km" digits={2} avg={avg('distanceKm')} />
            <Stat icon={<IconHeart size={18} />} label="Resting heart rate" value={daily?.restingHr} unit="bpm" avg={avg('restingHr')} lowerIsBetter />
            <Stat icon={<IconWave size={18} />} label="HRV" value={daily?.hrv} unit="ms" avg={avg('hrv')} />
            <Stat icon={<IconDrop size={18} />} label="Blood oxygen" value={daily?.spo2} unit="%" digits={1} avg={avg('spo2')} />
            <Stat icon={<IconLungs size={18} />} label="Breathing" value={daily?.respRate} unit="/min" digits={1} avg={avg('respRate')} />
            <Stat icon={<IconGauge size={18} />} label="VO2 max" value={daily?.vo2max} unit="" digits={1} avg={avg('vo2max')} />
            <Stat icon={<IconStairs size={18} />} label="Floors" partial={date === today} value={daily?.floors} unit="" avg={avg('floors')} />
            <Stat icon={<IconSteps size={18} />} label="Stand hours" partial={date === today} value={daily?.standHours} unit="h" avg={avg('standHours')} />
            <Stat icon={<IconFlame size={18} />} label="Resting burn" partial={date === today} value={daily?.restingCal} unit="cal" avg={avg('restingCal')} />
          </div>
        </div>

        {/* ------------------------------------------------ sleep */}
        <SleepCard d={daily} avg={avg('sleepMin')} />

        {/* ------------------------------------------------ workouts */}
        <div className="card">
          <div className="card-title">Workouts</div>
          {workouts.length === 0 && <div className="hint">No workouts on {date === today ? 'today' : prettyDate(date)} yet.</div>}
          <div className="stack">
            {workouts.map((w) => (
              <WorkoutDetail key={w.id} w={w} />
            ))}
          </div>
        </div>

        {/* ------------------------------------------------ week */}
        <WeekCard today={today} />

        {/* ------------------------------------------------ sources */}
        <div id="sources" className="section-label">
          Connections
        </div>
        <StravaCard />
        <FitbitCard />
        <AppleHealthCard />
        <ScreenshotCard />
      </div>

      {hrSheet && <MaxHrSheet onClose={() => setHrSheet(false)} />}
    </div>
  );
}

function maxHrLabel(set: number | null | undefined) {
  return set ? `${set} bpm` : 'auto';
}

function RingLegend({
  color,
  label,
  value,
  unit,
  goal,
  note,
}: {
  color: string;
  label: string;
  value: number;
  unit: string;
  goal: number;
  note?: string;
}) {
  return (
    <div>
      <div className="label" style={{ color }}>
        {label}
      </div>
      <div className="num" style={{ fontSize: 20, fontWeight: 800 }}>
        {value >= 1000 ? fmtInt(value) : <AnimatedNumber value={value} />}
        {unit && <small className="muted"> {unit}</small>}
      </div>
      <div className="label num">
        of {fmtInt(goal)}
        {note ? ` · ${note}` : ''}
      </div>
    </div>
  );
}

function PointTile({ icon, label, v, max }: { icon: ReactNode; label: string; v: number; max: number }) {
  return (
    <div className="fit-point">
      <span className="metric-icon">{icon}</span>
      <div className="label">{label}</div>
      <div className="num" style={{ fontWeight: 800, fontSize: 18 }}>
        {max ? fmtPts(v) : '—'}
        <small className="muted">/{fmtPts(max)}</small>
      </div>
    </div>
  );
}

function Stat({
  icon,
  label,
  value,
  unit,
  avg,
  digits = 0,
  lowerIsBetter = false,
  partial = false,
}: {
  icon: ReactNode;
  label: string;
  value: number | undefined;
  unit: string;
  avg?: number;
  digits?: number;
  lowerIsBetter?: boolean;
  /** A running total for a day that isn't over yet: comparing it with full days would mislead. */
  partial?: boolean;
}) {
  const fmt = (n: number) => (digits ? n.toFixed(digits) : fmtInt(n));
  let trend: ReactNode = null;
  if (partial && value !== undefined) trend = <span className="trend">so far today</span>;
  else if (value !== undefined && avg !== undefined && avg > 0) {
    const diff = (value - avg) / avg;
    if (Math.abs(diff) >= 0.03) {
      const good = lowerIsBetter ? diff < 0 : diff > 0;
      trend = (
        <span className={good ? 'trend up' : 'trend down'}>
          {diff > 0 ? '▲' : '▼'} vs avg {fmt(avg)}
        </span>
      );
    } else trend = <span className="trend">≈ avg</span>;
  }
  return (
    <div className="fit-stat">
      <div className="row" style={{ gap: 6, color: 'var(--label)' }}>
        {icon}
        <span className="label">{label}</span>
      </div>
      <div className="num fit-stat-value">
        {value === undefined ? <span className="muted">—</span> : fmt(value)}
        {value !== undefined && unit && <small className="muted"> {unit}</small>}
      </div>
      {trend}
    </div>
  );
}

function SleepCard({ d, avg }: { d: DailyStats | undefined; avg?: number }) {
  const total = d?.sleepMin;
  const stages = [
    { key: 'deep', label: 'Deep', v: d?.deepMin ?? 0, color: '#4e5cff' },
    { key: 'rem', label: 'REM', v: d?.remMin ?? 0, color: '#9b6bff' },
    { key: 'light', label: 'Light', v: d?.lightMin ?? 0, color: '#5aa0ff' },
    { key: 'awake', label: 'Awake', v: d?.awakeMin ?? 0, color: '#f6c544' },
  ];
  const sum = stages.reduce((s, x) => s + x.v, 0);
  return (
    <div className="card">
      <div className="card-title">
        Sleep <IconMoon size={14} />
      </div>
      {total === undefined ? (
        <div className="hint">No sleep data for this night.</div>
      ) : (
        <>
          <div className="num" style={{ fontSize: 28, fontWeight: 800 }}>
            {Math.floor(total / 60)}
            <small className="muted"> h </small>
            {total % 60}
            <small className="muted"> min</small>
          </div>
          {avg !== undefined && <div className="label">7-day average {fmtDuration(avg)}</div>}
          {sum > 0 && (
            <>
              <div className="sleep-bar">
                {stages.map((s) => (
                  <span key={s.key} style={{ width: `${(s.v / sum) * 100}%`, background: s.color }} />
                ))}
              </div>
              <div className="grid-4 sleep-legend">
                {stages.map((s) => (
                  <div key={s.key}>
                    <span className="dot" style={{ background: s.color }} />
                    <div className="label">{s.label}</div>
                    <div className="num" style={{ fontWeight: 700 }}>
                      {s.v >= 60 ? `${Math.floor(s.v / 60)}h ${s.v % 60}m` : `${s.v}m`}
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}
        </>
      )}
    </div>
  );
}

function WorkoutDetail({ w }: { w: WorkoutEntry }) {
  const Icon = WORKOUT_ICON[w.type];
  const s = w.stats ?? {};
  const speed = s.avgKmh ? speedLabel(s.sport, s.avgKmh) : null;
  const cells: [string, string][] = [['Time', fmtDuration(w.minutes)]];
  if (s.distanceKm) cells.push(['Distance', fmtKm(s.distanceKm)]);
  if (speed) cells.push([speed.label, speed.value]);
  if (s.calories) cells.push(['Calories', `${fmtInt(s.calories)} cal`]);
  if (s.avgHr) cells.push(['Avg heart rate', `${s.avgHr} bpm`]);
  if (s.maxHr) cells.push(['Max heart rate', `${s.maxHr} bpm`]);
  if (s.elevM) cells.push(['Climb', `${fmtInt(s.elevM)} m`]);
  if (s.cadence) cells.push(['Cadence', `${s.cadence} spm`]);
  if (s.watts) cells.push(['Power', `${s.watts} W`]);
  if (s.maxKmh && speed?.label === 'Speed') cells.push(['Top speed', `${s.maxKmh.toFixed(1)} km/h`]);
  const effortText = w.effort[0].toUpperCase() + w.effort.slice(1);
  return (
    <div className="fit-workout">
      <div className="row" style={{ gap: 10 }}>
        <span className="metric-icon">
          <Icon size={18} />
        </span>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontWeight: 800 }}>
            {w.title || WORKOUT_LABEL[w.type]}
            {w.source === 'strava' && <span className="tag-strava">Strava</span>}
            {w.source === 'fitbit' && <span className="tag-fitbit">Fitbit</span>}
          </div>
          <div className="label">
            {WORKOUT_LABEL[w.type]}
            {w.type === 'strength' || w.type === 'cardio' ? ` · ${effortText}${s.avgHr ? ' (heart rate)' : ''}` : ' · Bonus'}
          </div>
        </div>
      </div>
      <div className="grid-3 fit-cells">
        {cells.map(([k, v]) => (
          <div key={k}>
            <div className="label">{k}</div>
            <div className="num" style={{ fontWeight: 700 }}>
              {v}
            </div>
          </div>
        ))}
      </div>
      {w.source === 'strava' && w.extId && (
        <a className="strava-link" href={`https://www.strava.com/activities/${encodeURIComponent(w.extId)}`} target="_blank" rel="noopener noreferrer">
          View on Strava
        </a>
      )}
    </div>
  );
}

function WeekCard({ today }: { today: string }) {
  const { state } = useApp();
  const monday = mondayOf(today);
  const days = weekDates(monday);
  const dayStats = days.map((d) =>
    d > today ? null : sharedDay(state.daily.find((x) => x.date === d), state.workouts.filter((w) => w.date === d)),
  );
  const week = sumDays(dayStats.filter((x): x is NonNullable<typeof x> => !!x));
  // Compare with the same days of last week (Monday up to today's weekday).
  const lastWeek = sumDays(
    weekDates(addDays(monday, -7))
      .slice(0, weekdayIndex(today) + 1)
      .map((d) => sharedDay(state.daily.find((x) => x.date === d), state.workouts.filter((w) => w.date === d))),
  );
  const top = Math.max(ACTIVE_CAL_SCALE, ...dayStats.map((d) => d?.cal ?? 0));
  const streak = workoutStreak(new Set(state.workouts.map((w) => w.date)), today);
  const bestSteps = Math.max(0, ...state.daily.map((d) => d.steps ?? 0));
  const longest = state.workouts.reduce<WorkoutEntry | null>((b, w) => ((w.stats?.distanceKm ?? 0) > (b?.stats?.distanceKm ?? 0) ? w : b), null);
  const biggest = state.workouts.reduce<WorkoutEntry | null>((b, w) => ((w.stats?.calories ?? 0) > (b?.stats?.calories ?? 0) ? w : b), null);
  const change = (now: number, before: number) => (before > 0 ? Math.round(((now - before) / before) * 100) : null);
  const pct = change(week.cal, lastWeek.cal);

  return (
    <div className="card">
      <div className="card-title">This week</div>
      <div className="week-bars">
        {days.map((d, i) => {
          const v = dayStats[i]?.cal ?? 0;
          return (
            <div key={d} className={d === today ? 'today' : ''}>
              <div className="bar-col">
                <span style={{ height: `${Math.max(2, (v / top) * 100)}%`, opacity: d > today ? 0.2 : 1 }} />
              </div>
              <div className="label">{DAY_SHORT[i][0]}</div>
            </div>
          );
        })}
      </div>
      <div className="grid-3" style={{ marginTop: 14, rowGap: 12 }}>
        <Mini label="Active cal" value={fmtInt(week.cal)} />
        <Mini label="Active" value={fmtDuration(week.min)} />
        <Mini label="Distance" value={fmtKm(week.km)} />
        <Mini label="Steps" value={fmtInt(week.steps)} />
        <Mini label="Workouts" value={String(week.n)} />
        <Mini label={`Active cal vs last ${DAY_SHORT[weekdayIndex(today)]}`} value={pct === null ? '—' : `${pct > 0 ? '+' : ''}${pct}%`} />
      </div>
      <div className="card-title" style={{ marginTop: 18 }}>
        Streaks & bests <span className="muted" style={{ letterSpacing: 0, textTransform: 'none' }}>last 2 weeks</span>
      </div>
      <div className="grid-2" style={{ rowGap: 12 }}>
        <Mini label="Workout streak" value={`${streak} day${streak === 1 ? '' : 's'}`} />
        <Mini label="Most steps" value={bestSteps ? fmtInt(bestSteps) : '—'} />
        <Mini label="Longest distance" value={longest?.stats?.distanceKm ? fmtKm(longest.stats.distanceKm) : '—'} />
        <Mini label="Biggest burn" value={biggest?.stats?.calories ? `${fmtInt(biggest.stats.calories)} cal` : '—'} />
      </div>
    </div>
  );
}

function Mini({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <div className="label">{label}</div>
      <div className="num" style={{ fontWeight: 800, fontSize: 17 }}>
        {value}
      </div>
    </div>
  );
}

function MaxHrSheet({ onClose }: { onClose: () => void }) {
  const { state, actions } = useApp();
  const [v, setV] = useState(state.profile?.maxHr ? String(state.profile.maxHr) : '');
  const highest = Math.max(0, ...state.workouts.map((w) => w.stats?.maxHr ?? 0));
  const used = referenceMaxHr(state.profile?.maxHr ?? undefined, highest || undefined);
  const n = Number(v);
  const valid = v === '' || (Number.isFinite(n) && n >= 120 && n <= 230);
  return (
    <Sheet title="Max heart rate" onClose={onClose}>
      <div className="stack">
        <p className="hint" style={{ margin: 0 }}>
          Each watch workout's effort comes from its average heart rate compared with your max. Right now Locked In uses{' '}
          <b>{used} bpm</b>
          {state.profile?.maxHr ? ' (set by you)' : highest ? ' (the highest it has seen in your workouts)' : ' (a starting value)'}.
        </p>
        <p className="hint" style={{ margin: 0 }}>
          Cardio counts as hard from 78% of max, medium from 65%. Strength: hard from 72%, medium from 60%.
        </p>
        <NumberField label="Your max heart rate (optional)" value={v} onChange={setV} suffix="bpm" placeholder="Auto" />
        {!valid && <div className="error">Enter a number from 120 to 230, or leave it empty for auto.</div>}
        <button
          className="btn btn-primary btn-block"
          disabled={!valid}
          onClick={() => {
            actions.setMaxHr(v === '' ? null : n);
            onClose();
          }}
        >
          Save
        </button>
        <p className="hint" style={{ margin: 0 }}>Changes apply to workouts that come in from now on.</p>
      </div>
    </Sheet>
  );
}
