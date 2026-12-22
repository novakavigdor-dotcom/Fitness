import { useMemo, useState } from 'react';
import { BONUS_POINTS, dayMax, dayTotal, isPerfectDay, type Effort, type WorkoutType } from '../scoring/scoring';
import { useBanner } from '../components/Banner';
import { IconCheck, IconStar, WORKOUT_ICON } from '../components/icons';
import { NumberField, Sheet } from '../components/ui';
import { useApp } from '../data/AppContext';
import { logsFor, myDayPoints, myWatchWeek } from '../data/derived';
import { mondayOf, torontoDate } from '../lib/time';
import type { AppState, FoodEntry, NewFood, NewWorkout, WorkoutEntry } from '../data/types';
import { parseNum } from '../data/util';
import { AI_FOOD_PROMPT, parseAiFood, type AiFood } from '../lib/aiFood';

export const WORKOUT_LABEL: Record<WorkoutType, string> = {
  strength: 'Strength',
  cardio: 'Cardio',
  walk: 'Walk',
  stretch: 'Stretch / arm care',
  sauna: 'Sauna',
  cold: 'Cold plunge',
};

const EFFORT_LABEL: Record<Effort, string> = { easy: 'Easy', medium: 'Medium', hard: 'Hard' };
const MUSCLES = ['Chest', 'Back', 'Shoulders', 'Arms', 'Legs', 'Core', 'Full body'];
const isBonus = (t: WorkoutType) => t in BONUS_POINTS;

/** Points gained by a change, plus a gold banner if it completes a perfect day. */
function useCelebrate() {
  const { state } = useApp();
  const banner = useBanner();
  return (date: string, change: (s: AppState) => AppState, text: string, undo: () => void) => {
    const watch = myWatchWeek(state, mondayOf(date), torontoDate()).counts;
    const before = dayTotal(myDayPoints(state, date).points, watch);
    const after = dayTotal(myDayPoints(change(state), date).points, watch);
    const delta = after - before;
    if (isPerfectDay(after, watch) && !isPerfectDay(before, watch)) {
      banner({ text: `Perfect day. ${dayMax(watch)} locked in`, tone: 'gold', undo, icon: <IconStar size={18} /> });
      return;
    }
    const sign = delta >= 0 ? '+' : '−';
    banner({ text, pts: `${sign}${Math.round(Math.abs(delta))} pts`, undo });
  };
}

// --------------------------------------------------------------------- food

export function FoodSheet({ date, edit, onClose }: { date: string; edit?: FoodEntry; onClose: () => void }) {
  const { state, actions } = useApp();
  const celebrate = useCelebrate();
  const [name, setName] = useState(edit?.name ?? '');
  const [cal, setCal] = useState(edit ? String(edit.cal) : '');
  const [protein, setProtein] = useState(edit ? String(edit.protein) : '');
  const [carbs, setCarbs] = useState(edit?.carbs !== undefined ? String(edit.carbs) : '');
  const [fat, setFat] = useState(edit?.fat !== undefined ? String(edit.fat) : '');
  const [fiber, setFiber] = useState(edit?.fiber !== undefined ? String(edit.fiber) : '');
  const [more, setMore] = useState(Boolean(edit?.carbs || edit?.fat || edit?.fiber));
  const [saveMeal, setSaveMeal] = useState(false);
  const [ai, setAi] = useState(false);

  const recents = useMemo(() => {
    const saved = new Set(state.savedMeals.map((m) => m.name.toLowerCase()));
    const seen = new Set<string>();
    return [...state.foods]
      .sort((a, b) => b.createdAt - a.createdAt)
      .filter((f) => {
        const k = f.name.toLowerCase();
        if (!f.name || seen.has(k) || saved.has(k)) return false;
        seen.add(k);
        return true;
      })
      .slice(0, 8);
  }, [state.foods, state.savedMeals]);

  const quickLog = (f: Omit<NewFood, 'date'>) => {
    const entry: NewFood = { date, name: f.name, cal: f.cal, protein: f.protein, carbs: f.carbs, fat: f.fat, fiber: f.fiber };
    const temp: FoodEntry = { ...entry, id: '__new', createdAt: Date.now() };
    const id = actions.addFood(entry);
    celebrate(date, (s) => ({ ...s, foods: [...s.foods, temp] }), `${f.name || 'Food'} logged`, () => actions.deleteFood(id));
    onClose();
  };

  const logAll = (items: AiFood[]) => {
    if (!items.length) return;
    const now = Date.now();
    const entries: NewFood[] = items.map((f) => ({ date, ...f }));
    const ids = entries.map((e) => actions.addFood(e));
    const temps: FoodEntry[] = entries.map((e, i) => ({ ...e, id: `__new${i}`, createdAt: now + i }));
    const text = items.length === 1 ? `${items[0].name} logged` : `${items.length} foods logged`;
    celebrate(date, (st) => ({ ...st, foods: [...st.foods, ...temps] }), text, () => ids.forEach((id) => actions.deleteFood(id)));
    onClose();
  };

  if (ai) return <AiFoodSheet onBack={() => setAi(false)} onClose={onClose} onLog={logAll} />;

  const calories = parseNum(cal);
  const prot = parseNum(protein);
  const valid = (calories ?? 0) > 0 || (prot ?? 0) > 0;

  const submit = () => {
    if (!valid) return;
    const entry: NewFood = {
      date,
      name: name.trim().slice(0, 80) || 'Food',
      cal: calories ?? 0,
      protein: prot ?? 0,
      carbs: parseNum(carbs),
      fat: parseNum(fat),
      fiber: parseNum(fiber),
    };
    if (edit) {
      const updated: FoodEntry = { ...edit, ...entry };
      actions.updateFood(updated);
      celebrate(date, (s) => ({ ...s, foods: s.foods.map((x) => (x.id === edit.id ? updated : x)) }), `${entry.name} updated`, () => actions.updateFood(edit));
    } else {
      const id = actions.addFood(entry);
      const temp: FoodEntry = { ...entry, id: '__new', createdAt: Date.now() };
      celebrate(date, (s) => ({ ...s, foods: [...s.foods, temp] }), `${entry.name} logged`, () => actions.deleteFood(id));
      if (saveMeal) actions.saveMeal({ name: entry.name, cal: entry.cal, protein: entry.protein, carbs: entry.carbs, fat: entry.fat, fiber: entry.fiber });
    }
    onClose();
  };

  const remove = () => {
    if (!edit) return;
    actions.deleteFood(edit.id);
    celebrate(date, (s) => ({ ...s, foods: s.foods.filter((x) => x.id !== edit.id) }), `${edit.name} deleted`, () => actions.restoreFood(edit));
    onClose();
  };

  return (
    <Sheet title={edit ? 'Edit food' : 'Log food'} onClose={onClose}>
      <div className="stack">
        {!edit && (
          <button className="btn btn-ghost btn-block ai-food-btn" onClick={() => setAi(true)}>
            📷 Log a photo with AI
          </button>
        )}
        {!edit && (state.savedMeals.length > 0 || recents.length > 0) && (
          <div>
            <div className="label-caps" style={{ marginBottom: 8 }}>
              One tap
            </div>
            <div className="chips">
              {state.savedMeals.map((m) => (
                <button key={m.id} className="chip" onClick={() => quickLog(m)}>
                  <IconStar size={13} style={{ color: 'var(--gold)' }} /> {m.name} <span className="muted num">{m.cal}</span>
                </button>
              ))}
              {recents.map((f) => (
                <button key={f.id} className="chip" onClick={() => quickLog(f)}>
                  {f.name} <span className="muted num">{f.cal}</span>
                </button>
              ))}
            </div>
          </div>
        )}
        <label className="field">
          <span>FOOD</span>
          <input className="input" value={name} maxLength={80} placeholder="What did you eat?" onChange={(e) => setName(e.target.value)} />
        </label>
        <div className="grid-2">
          <NumberField label="CALORIES" value={cal} onChange={setCal} suffix="cal" />
          <NumberField label="PROTEIN" value={protein} onChange={setProtein} suffix="g" />
        </div>
        {more ? (
          <div className="grid-3">
            <NumberField label="CARBS" value={carbs} onChange={setCarbs} suffix="g" />
            <NumberField label="FAT" value={fat} onChange={setFat} suffix="g" />
            <NumberField label="FIBER" value={fiber} onChange={setFiber} suffix="g" />
          </div>
        ) : (
          <button className="chip" style={{ alignSelf: 'flex-start' }} onClick={() => setMore(true)}>
            + Carbs, fat, fiber
          </button>
        )}
        {!edit && (
          <button className={`chip ${saveMeal ? 'on' : ''}`} style={{ alignSelf: 'flex-start' }} onClick={() => setSaveMeal(!saveMeal)}>
            {saveMeal ? <IconCheck size={14} /> : <IconStar size={13} />} Save as a meal
          </button>
        )}
        <button className="btn btn-primary btn-block" disabled={!valid} onClick={submit}>
          {edit ? 'Save changes' : 'Log food'}
        </button>
        {edit && (
          <button className="btn btn-danger btn-block" onClick={remove}>
            Delete
          </button>
        )}
      </div>
    </Sheet>
  );
}

/** Photo → any AI chat app → paste the reply → foods logged. */
function AiFoodSheet({ onBack, onClose, onLog }: { onBack: () => void; onClose: () => void; onLog: (items: AiFood[]) => void }) {
  const [copied, setCopied] = useState(false);
  const [reply, setReply] = useState('');
  const items = useMemo(() => parseAiFood(reply), [reply]);
  const total = items.reduce((t, f) => ({ cal: t.cal + f.cal, protein: t.protein + f.protein }), { cal: 0, protein: 0 });

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(AI_FOOD_PROMPT);
      setCopied(true);
    } catch {
      // Older browsers: show the prompt selected so it can be copied by hand.
      const el = document.getElementById('ai-prompt') as HTMLTextAreaElement | null;
      el?.select();
    }
  };

  return (
    <Sheet title="Log a photo with AI" onClose={onClose}>
      <div className="stack">
        <ol className="ai-steps">
          <li>
            <b>Copy the prompt.</b>
            <button className="btn btn-primary btn-block" style={{ marginTop: 8 }} onClick={() => void copy()}>
              {copied ? <><IconCheck size={16} /> Copied</> : 'Copy AI prompt'}
            </button>
          </li>
          <li>
            <b>Open your AI app</b> (Claude, ChatGPT, Gemini…), add a <b>photo of your meal</b>, paste the prompt and send. Add a note
            if it helps, like "I ate half" or "cooked in butter".
          </li>
          <li>
            <b>Copy its whole reply</b> and paste it here:
          </li>
        </ol>
        <textarea
          className="input ai-reply"
          rows={5}
          value={reply}
          placeholder={'LOCKEDIN\nGrilled chicken breast 6 oz | 280 | 52 | 0 | 6 | 0'}
          onChange={(e) => setReply(e.target.value)}
        />
        {reply.trim() && items.length === 0 && (
          <div className="error">Couldn't read that. Make sure you pasted the AI's whole reply (the lines with | between numbers).</div>
        )}
        {items.length > 0 && (
          <div className="ai-preview">
            {items.map((f, i) => (
              <div key={i} className="ai-row">
                <span className="ai-name">{f.name}</span>
                <span className="num muted">
                  {f.cal} cal · {f.protein} g
                </span>
              </div>
            ))}
            <div className="ai-row ai-total">
              <span>Total</span>
              <span className="num">
                {total.cal} cal · {total.protein} g protein
              </span>
            </div>
          </div>
        )}
        <button className="btn btn-primary btn-block" disabled={!items.length} onClick={() => onLog(items)}>
          {items.length ? `Log ${items.length} food${items.length === 1 ? '' : 's'}` : 'Log foods'}
        </button>
        <button className="btn btn-ghost btn-block" onClick={onBack}>
          Back to typing it in
        </button>
        <p className="hint" style={{ margin: 0 }}>
          AI estimates can be off, especially for oils and portions. Tap any food on Today to fix it. Your photo only goes to your own
          AI app, never to Locked In.
        </p>
        <textarea id="ai-prompt" className="sr-only" readOnly value={AI_FOOD_PROMPT} tabIndex={-1} aria-hidden="true" />
      </div>
    </Sheet>
  );
}

// ------------------------------------------------------------------ workout

const LAST_KEY = 'lockedin-last-workout';

export function WorkoutSheet({ date, edit, onClose }: { date: string; edit?: WorkoutEntry; onClose: () => void }) {
  const { state, actions } = useApp();
  const celebrate = useCelebrate();
  const last = (() => {
    try {
      return JSON.parse(localStorage.getItem(LAST_KEY) ?? '{}') as Partial<NewWorkout>;
    } catch {
      return {};
    }
  })();
  const [type, setType] = useState<WorkoutType>(edit?.type ?? last.type ?? 'strength');
  const [minutes, setMinutes] = useState(edit ? String(edit.minutes) : last.minutes ? String(last.minutes) : '');
  const [effort, setEffort] = useState<Effort>(edit?.effort ?? last.effort ?? 'medium');
  const [muscles, setMuscles] = useState<string[]>(edit?.muscles ?? []);

  const today = logsFor(state, date).workouts;
  const bonusDone = isBonus(type) && today.some((w) => w.type === type && w.id !== edit?.id);
  const mins = parseNum(minutes);
  const needsMinutes = !isBonus(type);
  const valid = !needsMinutes || (mins ?? 0) > 0;

  const describe = (w: NewWorkout) =>
    isBonus(w.type)
      ? `${WORKOUT_LABEL[w.type]} logged`
      : `${WORKOUT_LABEL[w.type]} logged, ${w.minutes} min, ${EFFORT_LABEL[w.effort]}`;

  const submit = () => {
    if (!valid) return;
    const entry: NewWorkout = {
      date,
      type,
      minutes: mins ?? 0,
      effort: isBonus(type) ? 'easy' : effort,
      ...(type === 'strength' && muscles.length ? { muscles } : {}),
    };
    if (!isBonus(type)) localStorage.setItem(LAST_KEY, JSON.stringify({ type, minutes: entry.minutes, effort }));
    if (edit) {
      const updated: WorkoutEntry = { ...edit, ...entry, muscles: type === 'strength' ? muscles : undefined };
      actions.updateWorkout(updated);
      celebrate(date, (s) => ({ ...s, workouts: s.workouts.map((x) => (x.id === edit.id ? updated : x)) }), `${WORKOUT_LABEL[type]} updated`, () => actions.updateWorkout(edit));
    } else {
      const id = actions.addWorkout(entry);
      const temp: WorkoutEntry = { ...entry, id: '__new', createdAt: Date.now() };
      celebrate(date, (s) => ({ ...s, workouts: [...s.workouts, temp] }), describe(entry), () => actions.deleteWorkout(id));
    }
    onClose();
  };

  const remove = () => {
    if (!edit) return;
    actions.deleteWorkout(edit.id);
    celebrate(date, (s) => ({ ...s, workouts: s.workouts.filter((x) => x.id !== edit.id) }), `${WORKOUT_LABEL[edit.type]} deleted`, () => actions.restoreWorkout(edit));
    onClose();
  };

  return (
    <Sheet title={edit ? 'Edit workout' : 'Log workout'} onClose={onClose}>
      <div className="stack">
        {edit?.source === 'fitbit' && (
          <span className="label">From Fitbit{edit.title ? ` · ${edit.title}` : ''}</span>
        )}
        {edit?.source === 'strava' && (
          <div className="row" style={{ justifyContent: 'space-between', gap: 8 }}>
            <span className="label" style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              From Strava{edit.title ? ` · ${edit.title}` : ''}
            </span>
            {edit.extId && (
              <a
                className="strava-link"
                href={`https://www.strava.com/activities/${encodeURIComponent(edit.extId)}`}
                target="_blank"
                rel="noopener noreferrer"
              >
                View on Strava
              </a>
            )}
          </div>
        )}
        <div className="grid-3">
          {(Object.keys(WORKOUT_LABEL) as WorkoutType[]).map((t) => {
            const Icon = WORKOUT_ICON[t];
            return (
              <button
                key={t}
                className={`chip ${type === t ? 'on' : ''}`}
                style={{ flexDirection: 'column', minHeight: 72, borderRadius: 16, justifyContent: 'center', whiteSpace: 'normal', textAlign: 'center', fontSize: 13, lineHeight: 1.2 }}
                onClick={() => setType(t)}
              >
                <Icon size={22} />
                {t === 'stretch' ? 'Stretch / arm' : WORKOUT_LABEL[t]}
                {isBonus(t) && <span className="muted" style={{ fontSize: 11 }}>+{BONUS_POINTS[t as keyof typeof BONUS_POINTS]} bonus</span>}
              </button>
            );
          })}
        </div>

        {bonusDone && <div className="pill warn">Already counted today. Bonuses count once a day.</div>}

        <div>
          <div className="label-caps" style={{ marginBottom: 8 }}>
            Minutes{isBonus(type) ? ' (optional)' : ''}
          </div>
          <div className="chips">
            {[10, 20, 30, 45, 60, 90].map((m) => (
              <button key={m} className={`chip num ${mins === m ? 'on' : ''}`} onClick={() => setMinutes(String(m))}>
                {m}
              </button>
            ))}
          </div>
          <div style={{ marginTop: 8 }}>
            <NumberField label="" value={minutes} onChange={setMinutes} suffix="min" placeholder="Other" />
          </div>
        </div>

        {!isBonus(type) && (
          <div>
            <div className="label-caps" style={{ marginBottom: 8 }}>
              Effort
            </div>
            <div className="segmented">
              {(['easy', 'medium', 'hard'] as Effort[]).map((e) => (
                <button key={e} className={effort === e ? 'on' : ''} onClick={() => setEffort(e)}>
                  {EFFORT_LABEL[e]}
                </button>
              ))}
            </div>
          </div>
        )}

        {type === 'strength' && (
          <div>
            <div className="label-caps" style={{ marginBottom: 8 }}>
              Muscle groups (optional)
            </div>
            <div className="chips wrap">
              {MUSCLES.map((m) => (
                <button
                  key={m}
                  className={`chip ${muscles.includes(m) ? 'on' : ''}`}
                  onClick={() => setMuscles(muscles.includes(m) ? muscles.filter((x) => x !== m) : [...muscles, m])}
                >
                  {m}
                </button>
              ))}
            </div>
          </div>
        )}

        <button className="btn btn-primary btn-block" disabled={!valid} onClick={submit}>
          {edit ? 'Save changes' : 'Log workout'}
        </button>
        {edit && (
          <button className="btn btn-danger btn-block" onClick={remove}>
            Delete
          </button>
        )}
      </div>
    </Sheet>
  );
}
