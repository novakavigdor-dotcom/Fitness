/**
 * Pull down from the top of a page to refresh: syncs connected watches and
 * loads a new app version if there is one. League data is always live.
 */
import { useEffect, useRef, useState } from 'react';
import { useFitbit } from '../data/fitbitCtx';
import { useStrava } from '../data/stravaCtx';
import { useBanner } from './Banner';

/** How far (px) the spinner must be pulled before letting go refreshes. */
const TRIGGER = 64;
const MAX_PULL = 96;
/** Repeated pulls inside this window don't call Strava or Fitbit again. */
const COOLDOWN_MS = 30 * 1000;

// A new version can take over in the background while an old page is still open.
let newVersion = false;
if ('serviceWorker' in navigator && navigator.serviceWorker.controller) {
  navigator.serviceWorker.addEventListener('controllerchange', () => (newVersion = true));
}

const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/** True when a newer version of the app is ready to load. */
async function updateReady(): Promise<boolean> {
  if (newVersion) return true;
  const reg = await navigator.serviceWorker?.getRegistration();
  if (!reg?.active) return false;
  await reg.update();
  const next = reg.installing ?? reg.waiting;
  if (!next) return newVersion;
  await Promise.race([
    new Promise<void>((done) => {
      const check = () => (next.state === 'activated' || next.state === 'redundant') && done();
      next.addEventListener('statechange', check);
      check();
    }),
    wait(10000),
  ]);
  return next.state === 'activated';
}

export function PullToRefresh() {
  const strava = useStrava();
  const fitbit = useFitbit();
  const banner = useBanner();
  const [pull, setPull] = useState(0);
  const [dragging, setDragging] = useState(false);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const lastSync = useRef(0);

  const refresh = async () => {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    try {
      if (!navigator.onLine) {
        banner({ text: "You're offline. Try again when you're connected." });
        return;
      }
      const names: string[] = [];
      const jobs: Promise<number>[] = [];
      if (Date.now() - lastSync.current > COOLDOWN_MS) {
        for (const [name, view] of [['Strava', strava], ['Fitbit', fitbit]] as const) {
          if (!view.connected || view.syncing) continue;
          names.push(name);
          jobs.push(view.syncNow());
        }
        lastSync.current = Date.now();
      }
      const [results, update] = await Promise.all([Promise.allSettled(jobs), updateReady().catch(() => false), wait(500)]);
      if (update) {
        window.location.reload();
        return;
      }
      const failed = names.filter((_, i) => results[i].status === 'rejected');
      const added = results.reduce((n, r) => n + (r.status === 'fulfilled' ? r.value : 0), 0);
      if (failed.length) {
        lastSync.current = 0;
        banner({ text: `Couldn't sync ${failed.join(' or ')}. See Fitness → Connections.` });
      } else {
        banner({ text: added ? `Refreshed · ${added} workout${added === 1 ? '' : 's'} added` : 'Up to date' });
      }
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };
  const refreshRef = useRef(refresh);
  refreshRef.current = refresh;

  useEffect(() => {
    let start: { x: number; y: number } | null = null;
    let active = false;
    let dist = 0;
    const reset = () => {
      start = null;
      active = false;
      dist = 0;
      setPull(0);
      setDragging(false);
    };
    const onStart = (e: TouchEvent) => {
      const ok = e.touches.length === 1 && window.scrollY <= 0 && !busyRef.current && !document.querySelector('.sheet');
      if (!ok) return reset();
      start = { x: e.touches[0].clientX, y: e.touches[0].clientY };
    };
    const onMove = (e: TouchEvent) => {
      if (!start) return;
      const dx = e.touches[0].clientX - start.x;
      const dy = e.touches[0].clientY - start.y;
      if (!active) {
        if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
        // Sideways swipes and normal scrolling keep working as usual.
        if (dy <= 0 || Math.abs(dx) > dy || window.scrollY > 0) {
          start = null;
          return;
        }
        active = true;
        setDragging(true);
      }
      if (e.cancelable) e.preventDefault();
      dist = Math.max(0, Math.min(MAX_PULL, dy * 0.5));
      setPull(dist);
    };
    const onEnd = () => {
      const go = active && dist >= TRIGGER;
      reset();
      if (go) void refreshRef.current();
    };
    window.addEventListener('touchstart', onStart, { passive: true });
    window.addEventListener('touchmove', onMove, { passive: false });
    window.addEventListener('touchend', onEnd);
    window.addEventListener('touchcancel', reset);
    return () => {
      window.removeEventListener('touchstart', onStart);
      window.removeEventListener('touchmove', onMove);
      window.removeEventListener('touchend', onEnd);
      window.removeEventListener('touchcancel', reset);
    };
  }, []);

  const y = busy ? TRIGGER : pull;
  return (
    <div
      className={`ptr ${busy ? 'busy' : ''} ${pull >= TRIGGER ? 'ready' : ''}`}
      role="status"
      aria-label={busy ? 'Refreshing' : undefined}
      style={{ transform: `translate(-50%, ${y - 48}px)`, opacity: Math.min(1, y / 40), transition: dragging ? 'none' : undefined }}
    >
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" style={busy ? undefined : { transform: `rotate(${y * 3}deg)` }}>
        <path d="M20 12a8 8 0 1 1-2.3-5.7M20 3v4h-4" />
      </svg>
    </div>
  );
}
