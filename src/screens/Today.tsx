import { useCallback, useEffect, useState } from 'react';
import { BONUS_MAX, BONUS_POINTS, CARDIO_LEVELS, CALORIE_GOAL_FROM, CALORIE_GOAL_SLACK, CATEGORY_MAXES, STRENGTH_LEVELS, WATCH_LEVELS, WATCH_MAX, calorieGoal, dayMax, levelsMax, fmtPts, isPerfectDay, watchParts, type BonusType, type Level, type WatchPart } from '../scoring/scoring';
import { AnimatedNumber, Avatar, Bar, Ring } from '../components/ui';
import {
  IconBonus,
  IconCardio,
  IconFlame,
  IconMoon,
  IconPlus,
  IconProtein,
  IconStrength,
  IconWifiOff,
  WORKOUT_ICON,
} from '../components/icons';
import { useApp } from '../data/AppContext';
import { logsFor, myDayPoints, useMyWeek, useNow } from '../data/derived';
import { planFor } from '../data/plan';
import { editableDates, mondayOf, prettyDate, weekdayIndex } from '../lib/time';
import type { FoodEntry, WorkoutEntry } from '../data/types';
import { FoodSheet, WORKOUT_LABEL, WorkoutSheet } from './LogSheets';
import { PointsSheet } from './PointsSheet';

const n = (x: number) => Math.round(x).toLocaleString('en-US');

export function Today() {
  const { state } = useApp();
  const { today, now } = useNow();
  const editable = editableDates(now);
  const [date, setDate] = useState(today);
  const [sheet, setSheet] = useState<null | { kind: 'food' | 'workout' | 'points'; food?: FoodEntry; workout?: WorkoutEntry }>(null);

  const closeSheet = useCallback(() => setSheet(null), []);

  // Midnight / noon roll-over: fall back to today if the chosen day locks.
  useEffect(() => {
    if (!editable.includes(date)) setDate(today);
  }, [editable.join(), date, today]);

  const week = useMyWeek(mondayOf(date), today);
  const { goal, targets, byGoal } = myDayPoints(state, date);
  const effective = week.result.effective[date] ?? { cal: 0, pro: 0, str: 0, car: 0, bon: 0 };
  const total = week.result.totals[date] ?? 0;
  const max = dayMax(week.watch.counts);
  const perfect = isPerfectDay(total, week.watch.counts);
  const watchStats = state.daily.find((d) => d.date === date);
  const parts = watchParts(watchStats);
  const isRest = week.restDays.includes(weekdayIndex(date));
  const maxes = CATEGORY_MAXES[goal];
  const { foods, workouts } = logsFor(state, date);

  const cal = foods.reduce((s, f) => s + f.cal, 0);
  const protein = foods.reduce((s, f) => s + f.protein, 0);
  const carbs = foods.reduce((s, f) => s + (f.carbs ?? 0), 0);
  const fat = foods.reduce((s, f) => s + (f.fat ?? 0), 0);
  const fiber = foods.reduce((s, f) => s + (f.fiber ?? 0), 0);
  const strengthMin = workouts.filter((w) => w.type === 'strength').reduce((s, w) => s + w.minutes, 0);
  const cardioMin = workouts.filter((w) => w.type === 'cardio').reduce((s, w) => s + w.minutes, 0);
  const bonusDone = new Set(workouts.map((w) => w.type).filter((t): t is BonusType => t in BONUS_POINTS));

  /** "40 min · 45 min = 22 pts" : the next level to reach (at Hard). */
  const nextLevel = (mins: number, levels: Level[]) => {
    let sum = 0;
    for (const l of levels) {
      sum += l.pts;
      if (mins < l.at) return `${n(mins)} min · ${l.at} min = ${sum} pts`;
    }
    return `${n(mins)} min · all levels hit`;
  };

  // One goal, or (weeks before Dec 28, 2026) the old range.
  const calFrom = byGoal ? calorieGoal(targets) : targets.calMin;
  const calTo = !byGoal ? targets.calMax : goal === 'build' ? Infinity : calFrom * (1 + CALORIE_GOAL_SLACK);
  const calLine =
    cal < calFrom
      ? `${n(calFrom - cal)} cals to go`
      : cal <= calTo
        ? byGoal
          ? 'Calorie goal hit'
          : 'In your calorie range'
        : `${n(cal - (byGoal ? calFrom : calTo))} cals over`;
  const nextTargets = today < CALORIE_GOAL_FROM ? planFor(state.profile, CALORIE_GOAL_FROM)?.targets : undefined;

  const me = state.profile!;
  const macro = me.macroTargets ?? {};

  return (
    <div className="app fade-in">
      <div className="page-head">
        <div>
          <h1 className="page-title">{date === today ? 'Today' : 'Yesterday'}</h1>
          <div className="page-sub">{prettyDate(date)}{state.mode === 'demo' ? ' · Demo' : ''}</div>
        </div>
        <div className="row" style={{ gap: 8 }}>
          {!state.online && (
            <span className="pill warn">
              <IconWifiOff size={14} /> Offline
            </span>
          )}
          <Avatar name={me.displayName} photo={me.photoURL} size={40} seed={state.authUser?.uid} />
        </div>
      </div>

      {editable.length > 1 && (
        <div className="segmented" style={{ marginBottom: 12 }}>
          <button className={date === today ? 'on' : ''} onClick={() => setDate(today)}>
            Today
          </button>
          <button className={date !== today ? 'on' : ''} onClick={() => setDate(editable[1])}>
            Yesterday · until noon
          </button>
        </div>
      )}

      <div className={`hero-ring ${perfect ? 'perfect' : ''}`} onClick={() => setSheet({ kind: 'points' })}>
        <Ring size={264} stroke={20} value={total} max={max} gold={perfect} />
        <div className="ring-center">
          <div className="label-caps" style={perfect ? { color: 'var(--gold)' } : undefined}>
            {perfect ? 'Perfect day' : 'Daily score'}
          </div>
          <div className="ring-score">
            <AnimatedNumber value={total} />
          </div>
          <div className="ring-sub">{targets.calMax ? calLine : 'Set your targets in Profile'}</div>
          <div className="ring-max num">/ {max} pts</div>
        </div>
      </div>
      <button className="chip points-open" onClick={() => setSheet({ kind: 'points' })}>
        See your points and how to get more
      </button>
      {week.watch.mine && !week.watch.counts && (
        <p className="hint" style={{ textAlign: 'center', margin: '-6px 0 16px' }}>
          ⌚ Watch points are off this week: {week.watch.opponent?.name.split(' ')[0] ?? 'your opponent'} has no watch.
        </p>
      )}

      {isRest && (
        <div className="card row" style={{ marginBottom: 12, padding: '12px 14px' }}>
          <IconMoon size={20} style={{ color: 'var(--accent-2)' }} />
          <div className="hint" style={{ color: 'var(--text-2)' }}>
            <b>Planned rest day.</b> Strength and cardio count as your average from this week's training days.
          </div>
        </div>
      )}

      <div className="stack">
        <div className="card">
          <div className="card-title">Nutrition</div>
          <div className="metric">
            <span className="metric-icon">
              <IconFlame size={20} />
            </span>
            <div>
              <div className="metric-name">Calories</div>
              <div className="metric-detail num">
                {n(cal)} of {byGoal ? n(calFrom) : `${n(targets.calMin)}–${n(targets.calMax)}`}
              </div>
              <Bar value={cal} max={calFrom || 1} over={calFrom > 0 && cal > calTo} />
            </div>
            <Pts v={effective.cal} max={maxes.cal} />
          </div>
          {!byGoal && nextTargets && (
            <p className="hint" style={{ margin: '0 0 10px' }}>
              From Monday you get all 37 at your own goal: <b>{n(calorieGoal(nextTargets))} cal</b>. Not right? Change it in Profile before then.
            </p>
          )}
          <div className="metric">
            <span className="metric-icon">
              <IconProtein size={20} />
            </span>
            <div>
              <div className="metric-name">Protein</div>
              <div className="metric-detail num">
                {n(protein)} of {n(targets.protein)} g
              </div>
              <Bar value={protein} max={targets.protein || 1} />
            </div>
            <Pts v={effective.pro} max={maxes.pro} />
          </div>
          <div className="mini-rings">
            <Mini label="Carbs" value={carbs} target={macro.carbs} color="#a78bfa" />
            <Mini label="Fat" value={fat} target={macro.fat} color="#f59e0b" />
            <Mini label="Fiber" value={fiber} target={macro.fiber} color="#34d399" />
          </div>
          <button className="btn btn-outline btn-block" style={{ marginTop: 12 }} onClick={() => setSheet({ kind: 'food' })}>
            <IconPlus size={18} /> Log food
          </button>
        </div>

        <div className="card">
          <div className="card-title">Activity</div>
          <div className="metric">
            <span className="metric-icon">
              <IconStrength size={20} />
            </span>
            <div>
              <div className="metric-name">Strength</div>
              <div className="metric-detail num">
                {isRest ? 'Rest day · weekly average' : nextLevel(strengthMin, STRENGTH_LEVELS)}
              </div>
              <Bar value={effective.str} max={maxes.str} />
            </div>
            <Pts v={effective.str} max={maxes.str} />
          </div>
          <div className={`metric ${maxes.car === 0 ? 'disabled' : ''}`}>
            <span className="metric-icon">
              <IconCardio size={20} />
            </span>
            <div>
              <div className="metric-name">Cardio</div>
              <div className="metric-detail num">
                {maxes.car === 0
                  ? 'Not part of your goal'
                  : isRest
                    ? 'Rest day · weekly average'
                    : nextLevel(cardioMin, CARDIO_LEVELS)}
              </div>
              <Bar value={effective.car} max={maxes.car || 1} />
            </div>
            {maxes.car === 0 ? <div className="metric-pts muted">–</div> : <Pts v={effective.car} max={maxes.car} />}
          </div>
          <div className="metric">
            <span className="metric-icon">
              <IconBonus size={20} />
            </span>
            <div>
              <div className="metric-name">Bonus</div>
              <div className="metric-detail row" style={{ gap: 6, flexWrap: 'wrap' }}>
                {(Object.keys(BONUS_POINTS) as BonusType[]).map((b) => {
                  const Icon = WORKOUT_ICON[b];
                  const done = bonusDone.has(b);
                  return (
                    <span key={b} title={WORKOUT_LABEL[b]} style={{ color: done ? 'var(--accent-2)' : '#3a3f4a', display: 'inline-flex' }}>
                      <Icon size={18} />
                    </span>
                  );
                })}
              </div>
              <Bar value={effective.bon} max={BONUS_MAX} />
            </div>
            <Pts v={effective.bon} max={BONUS_MAX} />
          </div>
          <button className="btn btn-outline btn-block" style={{ marginTop: 12 }} onClick={() => setSheet({ kind: 'workout' })}>
            <IconPlus size={18} /> Log workout
          </button>
        </div>

        {week.watch.mine && (
          <div className="card">
            <div className="card-title">
              Watch{' '}
              <span className="muted num" style={{ letterSpacing: 0, textTransform: 'none' }}>
                {week.watch.counts ? `${fmtPts(effective.wat ?? 0)}/${WATCH_MAX} pts` : 'Off this week'}
              </span>
            </div>
            {(Object.keys(WATCH_LEVELS) as WatchPart[]).map((k) => {
              const { label, unit, levels } = WATCH_LEVELS[k];
              return (
                <div key={k} className={`watch-row ${week.watch.counts ? '' : 'off'}`}>
                  <div>
                    <div className="metric-name">{label}</div>
                    <div className="metric-detail num">{levels.map((l) => `${n(l.at)} +${l.pts}`).join(' · ')} {unit === 'steps' ? '' : `(${unit})`}</div>
                  </div>
                  <Pts v={week.watch.counts ? parts[k] : 0} max={levelsMax(levels)} />
                </div>
              );
            })}
            <p className="hint" style={{ margin: '8px 0 0' }}>
              {!week.watch.counts
                ? `${week.watch.opponent?.name.split(' ')[0] ?? 'Your opponent'} has no watch, so this week is out of ${max}.`
                : watchStats
                  ? 'Friends only see the combined watch points, never your sleep.'
                  : 'No watch stats for this day yet. Sync your watch on the Fitness tab.'}
            </p>
          </div>
        )}

        {(foods.length > 0 || workouts.length > 0) && (
          <div className="card">
            <div className="card-title">
              Logged <span className="muted" style={{ letterSpacing: 0, textTransform: 'none' }}>Tap to edit</span>
            </div>
            {[...foods.map((f) => ({ t: f.createdAt, f })), ...workouts.map((w) => ({ t: w.createdAt, w }))]
              .sort((a, b) => b.t - a.t)
              .map((e) =>
                'f' in e && e.f ? (
                  <button key={e.f.id} className="entry" onClick={() => setSheet({ kind: 'food', food: e.f })}>
                    <span className="metric-icon">
                      <IconFlame size={18} />
                    </span>
                    <div className="main">
                      <div className="name">{e.f.name}</div>
                      <div className="sub num">{n(e.f.protein)} g protein</div>
                    </div>
                    <span className="right num">{n(e.f.cal)} cal</span>
                  </button>
                ) : (
                  <WorkoutRow key={(e as { w: WorkoutEntry }).w.id} w={(e as { w: WorkoutEntry }).w} onClick={(w) => setSheet({ kind: 'workout', workout: w })} />
                ),
              )}
          </div>
        )}
        <p className="hint" style={{ textAlign: 'center' }}>
          Entries lock at noon the next day. Only your points are shared with the league.
        </p>
      </div>

      {sheet?.kind === 'points' && (
        <PointsSheet
          input={{ foods, workouts, goal, targets, byGoal, effective, isRest, isToday: date === today, watchCounts: week.watch.counts, watchStats }}
          watchOff={
            week.watch.mine
              ? `Watch points are off this week: ${week.watch.opponent?.name.split(' ')[0] ?? 'your opponent'} has no watch.`
              : 'Got a watch? Turn it on in Profile to earn points for sleep, steps and calories burned.'
          }
          onClose={closeSheet}
        />
      )}
      {sheet?.kind === 'food' && <FoodSheet date={date} edit={sheet.food} onClose={() => setSheet(null)} />}
      {sheet?.kind === 'workout' && <WorkoutSheet date={date} edit={sheet.workout} onClose={() => setSheet(null)} />}
    </div>
  );
}

function WorkoutRow({ w, onClick }: { w: WorkoutEntry; onClick: (w: WorkoutEntry) => void }) {
  const Icon = WORKOUT_ICON[w.type];
  return (
    <button className="entry" onClick={() => onClick(w)}>
      <span className="metric-icon">
        <Icon size={18} />
      </span>
      <div className="main">
        <div className="name">
          {WORKOUT_LABEL[w.type]}
          {w.source === 'strava' && <span className="tag-strava">Strava</span>}
          {w.source === 'fitbit' && <span className="tag-fitbit">Fitbit</span>}
        </div>
        <div className="sub">
          {w.type === 'strength' || w.type === 'cardio' ? `${w.effort[0].toUpperCase()}${w.effort.slice(1)}` : 'Bonus'}
          {w.muscles?.length ? ` · ${w.muscles.join(', ')}` : ''}
          {w.source && w.source !== 'manual' && w.title ? ` · ${w.title}` : ''}
        </div>
      </div>
      <span className="right num">{w.minutes ? `${w.minutes} min` : '✓'}</span>
    </button>
  );
}

function Pts({ v, max }: { v: number; max: number }) {
  return (
    <div className="metric-pts num">
      <AnimatedNumber value={v} />
      <small>/{fmtPts(max)} pts</small>
    </div>
  );
}

function Mini({ label, value, target, color }: { label: string; value: number; target?: number; color: string }) {
  return (
    <div className="mini-ring">
      <Ring size={58} stroke={6} value={value} max={target || 0} color={color} />
      <span className="val num">{Math.round(value)}</span>
      <span className="label num">
        {label}
        {target ? ` /${target}g` : ' g'}
      </span>
    </div>
  );
}
