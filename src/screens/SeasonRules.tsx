import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Sheet } from '../components/ui';
import { useApp } from '../data/AppContext';
import { myWatchWeek, useNow } from '../data/derived';
import { mondayOf, shortDate } from '../lib/time';
import { BONUS_MAX, CATEGORY_MAXES, DAY_MAX, FULL_DAY_MAX, MAX_REST_DAYS, WATCH_MAX } from '../scoring/scoring';

const SEEN_KEY = 'lockedin-season-rules-seen';

function lastSeen(): string | null {
  try {
    return localStorage.getItem(SEEN_KEY);
  } catch {
    return null;
  }
}

/** Pops up once per season, for every player, when the season has been started. */
export function SeasonRules() {
  const { state } = useApp();
  const { today } = useNow();
  const nav = useNavigate();
  const [seen, setSeen] = useState(lastSeen);
  const league = state.league;
  if (!league || league.status !== 'active' || !league.seasonStart) return null;
  const season = `${league.id}:${league.seasonStart}`;
  if (seen === season) return null;

  const close = () => {
    try {
      localStorage.setItem(SEEN_KEY, season);
    } catch {
      /* Private browsing: it just shows again next time. */
    }
    setSeen(season);
  };

  const upcoming = league.seasonStart > today;
  const { opponent } = myWatchWeek(state, upcoming ? league.seasonStart : mondayOf(today), today);
  const m = CATEGORY_MAXES.balanced;

  return (
    <Sheet title={upcoming ? `Season starts ${shortDate(league.seasonStart)}` : 'The season is on'} onClose={close}>
      <div className="stack rules">
        {opponent && (
          <p>
            {upcoming ? 'Your first opponent' : "This week's opponent"}: <b>{opponent.name}</b>
          </p>
        )}
        <div>
          <h3>How you win</h3>
          <p>One opponent a week, Monday to Sunday. The higher daily average wins. A day with nothing logged counts as 0. Most wins tops the
            standings; season average breaks ties.</p>
        </div>
        <div>
          <h3>Points per day</h3>
          <ul>
            <li>Calories eaten: up to {m.cal}</li>
            <li>Cardio: up to {m.car}</li>
            <li>Strength: up to {m.str}</li>
            <li>Protein: up to {m.pro}</li>
            <li>Bonus (walk, stretch, sauna, cold plunge): up to {BONUS_MAX}</li>
            <li>Watch (sleep, steps, calories burned): up to {WATCH_MAX}</li>
          </ul>
        </div>
        <div>
          <h3>Watch or no watch</h3>
          <p>
            Both have a watch: days are out of <b>{FULL_DAY_MAX}</b>. If one of you doesn't, watch points come off and days are out of{' '}
            <b>{DAY_MAX}</b>. Set yours in Profile before you log anything this week.
          </p>
        </div>
        <div>
          <h3>Deadlines</h3>
          <ul>
            <li>Each day locks at noon the next day, Toronto time.</li>
            <li>Pick up to {MAX_REST_DAYS} rest days in Profile before the week starts.</li>
          </ul>
        </div>
        <button className="btn btn-primary btn-block" onClick={close}>
          Got it
        </button>
        <button
          className="btn btn-ghost btn-block"
          onClick={() => {
            close();
            nav('/league#rules');
          }}
        >
          See the full rules
        </button>
      </div>
    </Sheet>
  );
}
