/**
 * Saves the numbers the iPhone Shortcut sends (see captureFitnessReturns).
 * Works in the real app and the demo; the numbers go to the player's private
 * daily stats only.
 */
import { useEffect } from 'react';
import { useBanner } from '../components/Banner';
import { fmtInt, parseHealthLink } from '../lib/fitness';
import { torontoDate } from '../lib/time';
import { useApp } from './AppContext';
import { HEALTH_PENDING_KEY } from './fitbitCtx';

export function AppleHealthImport() {
  const { state, actions } = useApp();
  const banner = useBanner();
  const ready = !!state.authUser && !!state.profile;

  useEffect(() => {
    if (!ready) return;
    let pending: { fragment: string; at: number } | null = null;
    try {
      pending = JSON.parse(localStorage.getItem(HEALTH_PENDING_KEY) ?? 'null');
      localStorage.removeItem(HEALTH_PENDING_KEY);
    } catch {
      pending = null;
    }
    if (!pending || Date.now() - pending.at > 30 * 60 * 1000) return;
    const parsed = parseHealthLink(pending.fragment, torontoDate());
    if (!parsed) {
      banner({ text: "The Shortcut's link had no numbers in it. Check the Shortcut's steps." });
      return;
    }
    actions
      .saveDaily(parsed.date, 'apple', parsed.stats)
      .then(() => {
        const s = parsed.stats;
        const bits = [
          s.steps !== undefined && `${fmtInt(s.steps)} steps`,
          s.activeCal !== undefined && `${fmtInt(s.activeCal)} cal`,
          s.sleepMin !== undefined && `${Math.floor(s.sleepMin / 60)} h ${s.sleepMin % 60} min sleep`,
        ].filter(Boolean);
        banner({ text: `Apple Health synced${bits.length ? ` · ${bits.join(' · ')}` : ''}` });
      })
      .catch(() => banner({ text: "Couldn't save the Apple Health numbers. Try the Shortcut again." }));
  }, [ready, actions, banner]);

  return null;
}
