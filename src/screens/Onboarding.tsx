import { useState } from 'react';
import type { Goal } from '../scoring/scoring';
import { IconBack, Logo } from '../components/icons';
import { useApp } from '../data/AppContext';
import { GoalPicker, LeagueSetup, TargetsForm, parseTargets, toDraft } from './forms';

/** Steps 1-3: name, goal, targets. */
export function Onboarding() {
  const { state, actions } = useApp();
  const [step, setStep] = useState(0);
  const [name, setName] = useState(state.authUser?.displayName ?? '');
  const [goal, setGoal] = useState<Goal | null>(null);
  const [draft, setDraft] = useState(toDraft());
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  const next = async () => {
    setErr('');
    if (step === 0 && !name.trim()) return setErr('Enter a display name.');
    if (step === 1 && !goal) return setErr('Pick a goal.');
    if (step < 2) return setStep(step + 1);
    const { targets, error } = parseTargets(draft, goal!);
    if (!targets) return setErr(error!);
    setBusy(true);
    try {
      await actions.saveProfile({ displayName: name.trim().slice(0, 40), goal: goal!, targets });
    } catch {
      setErr("Couldn't save. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="app no-nav fade-in">
      <div className="page-head">
        {step > 0 ? (
          <button className="icon-btn" onClick={() => setStep(step - 1)} aria-label="Back">
            <IconBack size={20} />
          </button>
        ) : (
          <Logo size={40} glow={false} />
        )}
        <button className="btn btn-sm btn-ghost" onClick={() => actions.signOut()}>
          Sign out
        </button>
      </div>
      <div className="steps">
        {[0, 1, 2, 3].map((i) => (
          <i key={i} className={i <= step ? 'on' : ''} />
        ))}
      </div>

      {step === 0 && (
        <div className="stack">
          <h1 className="page-title">What should friends call you?</h1>
          <p className="hint">This name and your Google photo are what your league sees. Nothing else about you is shared.</p>
          <input className="input" value={name} maxLength={40} autoFocus onChange={(e) => setName(e.target.value)} placeholder="Display name" />
        </div>
      )}
      {step === 1 && (
        <div className="stack">
          <h1 className="page-title">Gain, lose or maintain?</h1>
          <p className="hint">Your goal decides how your 100 base points are split. You can change it later; changes start the next Monday.</p>
          <GoalPicker value={goal} onChange={setGoal} />
        </div>
      )}
      {step === 2 && goal && (
        <div className="stack">
          <h1 className="page-title">Set your targets</h1>
          <TargetsForm draft={draft} onChange={setDraft} goal={goal} />
        </div>
      )}

      {err && (
        <div className="error" style={{ marginTop: 14 }}>
          {err}
        </div>
      )}
      <button className="btn btn-primary btn-block" style={{ marginTop: 22 }} disabled={busy} onClick={next}>
        {step < 2 ? 'Continue' : busy ? 'Saving…' : 'Continue'}
      </button>
    </div>
  );
}

/** Step 4: create or join a league. Also shown if you leave or get removed. */
export function LeagueStep({ onSkip }: { onSkip: () => void }) {
  const { state, actions } = useApp();
  return (
    <div className="app no-nav fade-in">
      <div className="page-head">
        <Logo size={40} glow={false} />
        <button className="btn btn-sm btn-ghost" onClick={onSkip}>
          Skip for now
        </button>
      </div>
      <div className="steps">
        {[0, 1, 2, 3].map((i) => (
          <i key={i} className="on" />
        ))}
      </div>
      <div className="stack">
        <h1 className="page-title">Join your league</h1>
        {state.leagueLost && (
          <div className="card hint">You're no longer in your old league. Your private logs are still here.</div>
        )}
        <p className="hint">Enter the code a friend sent you, or create a new league and invite up to 11 friends.</p>
        <LeagueSetup onCreate={(n) => actions.createLeague(n)} onJoin={(c) => actions.joinLeague(c)} />
      </div>
    </div>
  );
}
