import { useEffect, useState } from 'react';
import { Logo } from './icons';

interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

let deferred: BeforeInstallPromptEvent | null = null;
if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferred = e as BeforeInstallPromptEvent;
  });
}

function isStandalone() {
  return (
    window.matchMedia?.('(display-mode: standalone)').matches ||
    (navigator as unknown as { standalone?: boolean }).standalone === true
  );
}

const isIos = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

/** Add-to-home-screen help: one tap on Android Chrome, instructions on iPhone Safari. */
export function InstallCard() {
  const [canPrompt, setCanPrompt] = useState(!!deferred);
  const [done, setDone] = useState(isStandalone());
  useEffect(() => {
    const on = () => setCanPrompt(true);
    const installed = () => setDone(true);
    window.addEventListener('beforeinstallprompt', on);
    window.addEventListener('appinstalled', installed);
    return () => {
      window.removeEventListener('beforeinstallprompt', on);
      window.removeEventListener('appinstalled', installed);
    };
  }, []);
  if (done || (!canPrompt && !isIos())) return null;
  return (
    <div className="card row" style={{ alignItems: 'flex-start' }}>
      <Logo size={40} glow={false} />
      <div style={{ flex: 1 }}>
        <div style={{ fontWeight: 800 }}>Put Locked In on your home screen</div>
        {canPrompt ? (
          <button
            className="btn btn-primary btn-sm"
            style={{ marginTop: 10 }}
            onClick={async () => {
              await deferred?.prompt();
              const choice = await deferred?.userChoice;
              if (choice?.outcome === 'accepted') setDone(true);
              deferred = null;
              setCanPrompt(false);
            }}
          >
            Install app
          </button>
        ) : (
          <div className="hint" style={{ marginTop: 4 }}>
            In Safari, tap the Share button <ShareGlyph /> then <b>Add to Home Screen</b>.
          </div>
        )}
      </div>
    </div>
  );
}

function ShareGlyph() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" style={{ verticalAlign: '-2px' }} aria-label="Share">
      <path d="M12 3v12M8 7l4-4 4 4M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7" />
    </svg>
  );
}
