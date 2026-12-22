import { useState } from 'react';
import { CATEGORY_MAXES, GOAL_LABEL, type Goal, type Targets } from '../scoring/scoring';
import { IconCardio, IconProtein, IconStrength } from '../components/icons';
import { NumberField } from '../components/ui';
import { parseNum } from '../data/util';

export const GOAL_INFO: Record<Goal, { blurb: string; Icon: typeof IconStrength }> = {
  build: { blurb: 'Bulk up: eat in a surplus, lift heavy, lots of protein. No cardio category.', Icon: IconStrength },
  lose: { blurb: 'Cut: eat in a deficit. Calories count most, plus cardio and strength.', Icon: IconCardio },
  balanced: { blurb: 'Stay where you are: a bit of everything, food, protein, lifting and cardio.', Icon: IconProtein },
};

export function GoalPicker({ value, onChange }: { value: Goal | null; onChange: (g: Goal) => void }) {
  return (
    <div className="stack">
      {(['build', 'lose', 'balanced'] as Goal[]).map((g) => {
        const { blurb, Icon } = GOAL_INFO[g];
        const m = CATEGORY_MAXES[g];
        return (
          <button key={g} className={`goal-card ${value === g ? 'on' : ''}`} onClick={() => onChange(g)}>
            <span className="metric-icon" style={{ width: 48, height: 48 }}>
              <Icon size={24} />
            </span>
            <span>
              <b>{GOAL_LABEL[g]}</b>
              <small>{blurb}</small>
              <small className="num">
                Calories {m.cal} · Protein {m.pro} · Strength {m.str} · Cardio {m.car || '–'}
              </small>
            </span>
          </button>
        );
      })}
    </div>
  );
}

export interface TargetDraft {
  calMin: string;
  calMax: string;
  protein: string;
  strengthMin: string;
  cardioMin: string;
}

export const toDraft = (t?: Targets | null): TargetDraft => ({
  calMin: t?.calMin ? String(t.calMin) : '',
  calMax: t?.calMax ? String(t.calMax) : '',
  protein: t?.protein ? String(t.protein) : '',
  strengthMin: t?.strengthMin ? String(t.strengthMin) : '',
  cardioMin: t?.cardioMin ? String(t.cardioMin) : '',
});

export function parseTargets(d: TargetDraft, goal: Goal): { targets?: Targets; error?: string } {
  const calMin = parseNum(d.calMin);
  const calMax = parseNum(d.calMax);
  const protein = parseNum(d.protein);
  const strengthMin = parseNum(d.strengthMin);
  const cardioMin = parseNum(d.cardioMin) ?? 0;
  if (!calMin || !calMax) return { error: 'Enter the bottom and top of your calorie range.' };
  if (calMax < calMin) return { error: 'The top of the calorie range must be at least the bottom.' };
  if (!protein) return { error: 'Enter your protein target.' };
  if (!strengthMin) return { error: 'Enter your strength minutes per training day.' };
  if (goal !== 'build' && !cardioMin) return { error: 'Enter your cardio minutes per training day.' };
  return { targets: { calMin, calMax, protein, strengthMin, cardioMin } };
}

export function TargetsForm({ draft, onChange, goal }: { draft: TargetDraft; onChange: (d: TargetDraft) => void; goal: Goal }) {
  const set = (k: keyof TargetDraft) => (v: string) => onChange({ ...draft, [k]: v });
  return (
    <div className="stack">
      <p className="hint" style={{ margin: 0 }}>
        Use your own numbers, from your plan, coach or dietitian. Locked In never suggests targets.
      </p>
      <div className="grid-2">
        <NumberField label="CALORIES FROM" value={draft.calMin} onChange={set('calMin')} suffix="cal" />
        <NumberField label="CALORIES TO" value={draft.calMax} onChange={set('calMax')} suffix="cal" />
      </div>
      <NumberField label="PROTEIN" value={draft.protein} onChange={set('protein')} suffix="g" />
      <div className="grid-2">
        <NumberField label="STRENGTH / DAY" value={draft.strengthMin} onChange={set('strengthMin')} suffix="min" />
        {goal !== 'build' ? (
          <NumberField label="CARDIO / DAY" value={draft.cardioMin} onChange={set('cardioMin')} suffix="min" />
        ) : (
          <div className="field">
            <span>CARDIO</span>
            <div className="input" style={{ display: 'flex', alignItems: 'center', color: 'var(--label)' }}>
              Not in this goal
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export function LeagueSetup({ onCreate, onJoin }: { onCreate: (name: string) => Promise<void>; onJoin: (code: string) => Promise<void> }) {
  const [mode, setMode] = useState<'join' | 'create'>('join');
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setErr('');
    try {
      await fn();
    } catch (e) {
      setErr((e as Error).message || 'Something went wrong. Check your connection and try again.');
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="stack">
      <div className="segmented">
        <button className={mode === 'join' ? 'on' : ''} onClick={() => setMode('join')}>
          I have a code
        </button>
        <button className={mode === 'create' ? 'on' : ''} onClick={() => setMode('create')}>
          Create a league
        </button>
      </div>
      {mode === 'join' ? (
        <>
          <label className="field">
            <span>INVITE CODE</span>
            <input
              className="input num"
              style={{ letterSpacing: '0.15em', fontWeight: 800, textTransform: 'uppercase' }}
              value={code}
              autoCapitalize="characters"
              autoCorrect="off"
              spellCheck={false}
              placeholder="XXXXX-XXXXX"
              onChange={(e) => setCode(e.target.value.toUpperCase())}
            />
          </label>
          <button className="btn btn-primary btn-block" disabled={busy || code.replace(/[^A-Z0-9]/g, '').length !== 10} onClick={() => run(() => onJoin(code))}>
            {busy ? 'Joining…' : 'Join league'}
          </button>
        </>
      ) : (
        <>
          <label className="field">
            <span>LEAGUE NAME</span>
            <input className="input" value={name} maxLength={40} placeholder="e.g. The Grind House" onChange={(e) => setName(e.target.value)} />
          </label>
          <p className="hint" style={{ margin: 0 }}>
            You'll be the admin. You get an invite code to share, and you start the season when everyone has joined (2 to 12 players).
          </p>
          <button className="btn btn-primary btn-block" disabled={busy || !name.trim()} onClick={() => run(() => onCreate(name))}>
            {busy ? 'Creating…' : 'Create league'}
          </button>
        </>
      )}
      {err && <div className="error">{err}</div>}
    </div>
  );
}
