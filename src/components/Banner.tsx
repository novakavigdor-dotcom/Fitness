import { createContext, useCallback, useContext, useRef, useState, type ReactNode } from 'react';
import { IconBonus, IconStar } from './icons';

export interface BannerMsg {
  text: ReactNode;
  pts?: string;
  tone?: 'blue' | 'gold';
  icon?: ReactNode;
  undo?: () => void;
}

const BannerCtx = createContext<(m: BannerMsg) => void>(() => {});

export function useBanner() {
  return useContext(BannerCtx);
}

export function BannerProvider({ children }: { children: ReactNode }) {
  const [msg, setMsg] = useState<(BannerMsg & { key: number }) | null>(null);
  const [leaving, setLeaving] = useState(false);
  const timers = useRef<number[]>([]);

  const clear = () => {
    timers.current.forEach((t) => clearTimeout(t));
    timers.current = [];
  };

  const hide = useCallback(() => {
    clear();
    setLeaving(true);
    timers.current.push(window.setTimeout(() => setMsg(null), 300));
  }, []);

  const show = useCallback(
    (m: BannerMsg) => {
      clear();
      setLeaving(false);
      setMsg({ ...m, key: Date.now() });
      timers.current.push(window.setTimeout(hide, m.undo ? 5000 : 3500));
    },
    [hide],
  );

  return (
    <BannerCtx.Provider value={show}>
      {children}
      {msg && (
        <div className="banner-wrap" aria-live="polite">
          <div key={msg.key} className={`banner ${msg.tone === 'gold' ? 'gold' : ''} ${leaving ? 'leaving' : ''}`} onClick={() => !msg.undo && hide()}>
            <span className="dot">{msg.icon ?? (msg.tone === 'gold' ? <IconStar size={18} /> : <IconBonus size={18} />)}</span>
            <span>
              {msg.text}
              {msg.pts && <span className="pts">, {msg.pts}</span>}
            </span>
            {msg.undo && (
              <button
                className="undo"
                onClick={(e) => {
                  e.stopPropagation();
                  msg.undo?.();
                  hide();
                }}
              >
                Undo
              </button>
            )}
          </div>
        </div>
      )}
    </BannerCtx.Provider>
  );
}
