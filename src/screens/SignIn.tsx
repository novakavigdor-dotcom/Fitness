import { useState } from 'react';
import { Logo } from '../components/icons';
import { firebaseConfigured, missingFirebaseKeys } from '../data/config';

export function SignIn({ onDemo, onSignIn }: { onDemo: () => void; onSignIn?: () => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  return (
    <div className="hero fade-in">
      <Logo size={76} />
      <h1>Locked In</h1>
      <p>Fantasy football, but the players are you and your friends. Earn points from food and workouts. Win your week.</p>
      <div className="stack">
        {firebaseConfigured && onSignIn ? (
          <button
            className="btn btn-primary btn-block"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              setErr('');
              try {
                await onSignIn();
              } catch (e) {
                setErr((e as Error).message || 'Sign-in failed. Try again.');
              } finally {
                setBusy(false);
              }
            }}
          >
            <GoogleG /> Continue with Google
          </button>
        ) : (
          <div className="card hint">
            Firebase isn't connected yet, so sign-in is off. Follow the README to add your Firebase keys. Until then you can explore the demo.
            {missingFirebaseKeys.length > 0 && (
              <div style={{ marginTop: 8, fontSize: 12, opacity: 0.8 }}>
                Missing from this build: {missingFirebaseKeys.join(', ')}
              </div>
            )}
          </div>
        )}
        <button className="btn btn-ghost btn-block" onClick={onDemo}>
          Try the demo league
        </button>
        {err && <div className="error">{err}</div>}
        <p className="hint" style={{ textAlign: 'center', marginTop: 8 }}>
          No ads. No trackers. Your food and workouts stay private. Friends only see your points.
        </p>
      </div>
    </div>
  );
}

function GoogleG() {
  return (
    <svg width="20" height="20" viewBox="0 0 48 48" aria-hidden="true">
      <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" />
      <path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
      <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-7.9l-6.5 5C9.5 39.6 16.2 44 24 44z" />
      <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
    </svg>
  );
}
