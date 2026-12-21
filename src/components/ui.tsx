import { useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { avatarHue, initials } from '../data/util';
import { IconClose } from './icons';

/** Counts smoothly from the previous value to the new one. */
export function AnimatedNumber({ value, decimals = 0, duration = 900 }: { value: number; decimals?: number; duration?: number }) {
  const [shown, setShown] = useState(value);
  const from = useRef(value);
  const raf = useRef(0);
  useEffect(() => {
    const start = performance.now();
    const a = from.current;
    const b = value;
    if (Math.abs(a - b) < 1e-9) return;
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const tick = (t: number) => {
      const k = reduce ? 1 : Math.min(1, (t - start) / duration);
      const eased = 1 - Math.pow(1 - k, 3);
      const v = a + (b - a) * eased;
      setShown(v);
      from.current = v;
      if (k < 1) raf.current = requestAnimationFrame(tick);
    };
    cancelAnimationFrame(raf.current);
    raf.current = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf.current);
  }, [value, duration]);
  const factor = Math.pow(10, decimals);
  return <span className="num">{(Math.round(shown * factor) / factor).toFixed(decimals)}</span>;
}

export function Ring({
  size,
  stroke,
  value,
  max,
  gold = false,
  color,
  track = '#1c1f26',
  children,
}: {
  size: number;
  stroke: number;
  value: number;
  max: number;
  gold?: boolean;
  color?: string;
  track?: string;
  children?: ReactNode;
}) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const frac = max > 0 ? Math.max(0, Math.min(1, value / max)) : 0;
  const [drawn, setDrawn] = useState(0);
  useEffect(() => {
    const id = requestAnimationFrame(() => setDrawn(frac));
    return () => cancelAnimationFrame(id);
  }, [frac]);
  const gid = useRef(`rg${Math.random().toString(36).slice(2, 8)}`).current;
  return (
    <svg className="ring-svg" width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
      <defs>
        <linearGradient id={gid} x1="0" y1="0" x2="1" y2="1">
          {gold ? (
            <>
              <stop offset="0" stopColor="#ffe38a" />
              <stop offset="1" stopColor="#f2b01e" />
            </>
          ) : (
            <>
              <stop offset="0" stopColor={color ?? '#6fb0ff'} />
              <stop offset="1" stopColor={color ?? '#1f6bff'} />
            </>
          )}
        </linearGradient>
      </defs>
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={track} strokeWidth={stroke} />
      <circle
        cx={size / 2}
        cy={size / 2}
        r={r}
        fill="none"
        stroke={`url(#${gid})`}
        strokeWidth={stroke}
        strokeLinecap="round"
        strokeDasharray={c}
        strokeDashoffset={c * (1 - drawn)}
        transform={`rotate(-90 ${size / 2} ${size / 2})`}
        style={{ opacity: drawn > 0 ? 1 : 0 }}
      />
      {children}
    </svg>
  );
}

export function Bar({ value, max, over = false }: { value: number; max: number; over?: boolean }) {
  const frac = max > 0 ? Math.max(0, Math.min(1, value / max)) : 0;
  const [w, setW] = useState(0);
  useEffect(() => {
    const id = requestAnimationFrame(() => setW(frac));
    return () => cancelAnimationFrame(id);
  }, [frac]);
  return (
    <div className={`bar ${over ? 'over' : frac >= 0.999 ? 'full' : ''}`}>
      <i style={{ width: `${w * 100}%` }} />
    </div>
  );
}

export function Avatar({ name, photo, size = 40, seed }: { name: string; photo?: string | null; size?: number; seed?: string }) {
  const [broken, setBroken] = useState(false);
  const hue = avatarHue(seed ?? name);
  return (
    <span
      className="avatar"
      style={{
        width: size,
        height: size,
        fontSize: size * 0.38,
        background: `linear-gradient(135deg, hsl(${hue} 70% 45%), hsl(${(hue + 40) % 360} 70% 30%))`,
      }}
    >
      {photo && !broken ? (
        <img src={photo} alt="" referrerPolicy="no-referrer" onError={() => setBroken(true)} />
      ) : (
        initials(name)
      )}
    </span>
  );
}

export function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener('keydown', onKey);
    };
  }, [onClose]);
  return createPortal(
    <>
      <div className="sheet-backdrop" onClick={onClose} />
      <div className="sheet" role="dialog" aria-modal="true" aria-label={title}>
        <div className="sheet-grip" />
        <div className="sheet-head">
          <h2>{title}</h2>
          <button className="icon-btn" onClick={onClose} aria-label="Close">
            <IconClose size={20} />
          </button>
        </div>
        {children}
      </div>
    </>,
    document.body,
  );
}

export function Segmented<T extends string>({
  options,
  value,
  onChange,
}: {
  options: { value: T; label: string }[];
  value: T;
  onChange: (v: T) => void;
}) {
  return (
    <div className="segmented" role="tablist">
      {options.map((o) => (
        <button key={o.value} role="tab" aria-selected={o.value === value} className={o.value === value ? 'on' : ''} onClick={() => onChange(o.value)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function NumberField({
  label,
  value,
  onChange,
  suffix,
  placeholder,
  autoFocus,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  suffix?: string;
  placeholder?: string;
  autoFocus?: boolean;
}) {
  return (
    <label className="field">
      <span>{label}</span>
      <div className="input-suffix">
        <input
          className="input num"
          inputMode="decimal"
          type="text"
          pattern="[0-9]*[.,]?[0-9]*"
          value={value}
          placeholder={placeholder}
          autoFocus={autoFocus}
          onChange={(e) => onChange(e.target.value.replace(/[^0-9.,]/g, ''))}
        />
        {suffix && <em>{suffix}</em>}
      </div>
    </label>
  );
}
