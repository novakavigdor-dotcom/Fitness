import type { SVGProps } from 'react';

type P = SVGProps<SVGSVGElement> & { size?: number };

function Base({ size = 22, children, ...rest }: P & { children: React.ReactNode }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...rest}
    >
      {children}
    </svg>
  );
}

/** Locked In logo: a padlock whose shackle is a score ring, with an upward chevron. */
export function Logo({ size = 64, glow = true }: { size?: number; glow?: boolean }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-label="Locked In">
      <defs>
        <linearGradient id="li-g" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#5aa0ff" />
          <stop offset="1" stopColor="#1f6bff" />
        </linearGradient>
        {glow && (
          <filter id="li-glow" x="-50%" y="-50%" width="200%" height="200%">
            <feGaussianBlur stdDeviation="2.4" result="b" />
            <feMerge>
              <feMergeNode in="b" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        )}
      </defs>
      <g filter={glow ? 'url(#li-glow)' : undefined}>
        <path d="M20 28 V21 a12 12 0 0 1 24 0 V28" fill="none" stroke="url(#li-g)" strokeWidth="6" strokeLinecap="round" />
        <rect x="12" y="27" width="40" height="30" rx="10" fill="url(#li-g)" />
        <path d="M24 46 L32 38 L40 46" fill="none" stroke="#07080a" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />
      </g>
    </svg>
  );
}

export const IconToday = (p: P) => (
  <Base {...p}>
    <circle cx="12" cy="12" r="9" />
    <path d="M12 3a9 9 0 0 1 9 9" strokeWidth={3} />
    <circle cx="12" cy="12" r="2.5" fill="currentColor" stroke="none" />
  </Base>
);

export const IconMatchup = (p: P) => (
  <Base {...p}>
    <path d="M4 5h6v6H4zM14 13h6v6h-6z" />
    <path d="M14 5l6 6M20 5l-6 6M4 13l6 6M10 13l-6 6" strokeWidth={1.6} />
  </Base>
);

export const IconLeague = (p: P) => (
  <Base {...p}>
    <path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0V4z" />
    <path d="M7 6H4a3 3 0 0 0 3 4M17 6h3a3 3 0 0 1-3 4" />
  </Base>
);

export const IconProfile = (p: P) => (
  <Base {...p}>
    <circle cx="12" cy="8" r="4" />
    <path d="M4 21a8 8 0 0 1 16 0" />
  </Base>
);

/** Fitness tab: a watch face with a pulse line. */
export const IconFitness = (p: P) => (
  <Base {...p}>
    <rect x="5" y="5" width="14" height="14" rx="4" />
    <path d="M9 2h6M9 22h6" />
    <path d="M7.5 12h2l1.2-2.5 2 5 1.3-2.5h2.5" />
  </Base>
);
export const IconHeart = (p: P) => (
  <Base {...p}>
    <path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z" />
  </Base>
);
export const IconSteps = (p: P) => (
  <Base {...p}>
    <path d="M8 3c1.7 0 2.5 1.8 2.5 4S9.6 11 8 11 5.5 9.2 5.5 7 6.3 3 8 3zM6 13.5h4l-.4 2.5a2 2 0 0 1-3.2 0z" />
    <path d="M16 8c1.7 0 2.5 1.8 2.5 4s-.9 4-2.5 4-2.5-1.8-2.5-4S14.3 8 16 8zM14 18.5h4l-.4 2a2 2 0 0 1-3.2 0z" />
  </Base>
);
export const IconRoute = (p: P) => (
  <Base {...p}>
    <circle cx="6" cy="18" r="2" />
    <circle cx="18" cy="6" r="2" />
    <path d="M8 18h6a3 3 0 0 0 0-6h-4a3 3 0 0 1 0-6h6" />
  </Base>
);
export const IconLungs = (p: P) => (
  <Base {...p}>
    <path d="M12 4v8M12 10c-1 1-2 1.5-3 1.5M12 10c1 1 2 1.5 3 1.5" />
    <path d="M8.5 7C6 7 4 11 4 15.5 4 18 5 19 6.5 19 8.5 19 9 17 9 15V8.2A1.4 1.4 0 0 0 8.5 7zM15.5 7C18 7 20 11 20 15.5 20 18 19 19 17.5 19 15.5 19 15 17 15 15V8.2c0-.7.3-1.2.5-1.2z" />
  </Base>
);
export const IconStairs = (p: P) => (
  <Base {...p}>
    <path d="M4 20h5v-5h5v-5h5V5" />
  </Base>
);
export const IconDrop = (p: P) => (
  <Base {...p}>
    <path d="M12 3s6 6.5 6 11a6 6 0 0 1-12 0c0-4.5 6-11 6-11z" />
  </Base>
);
export const IconWave = (p: P) => (
  <Base {...p}>
    <path d="M3 12h3l2-5 3 10 3-8 2 3h5" />
  </Base>
);
export const IconGauge = (p: P) => (
  <Base {...p}>
    <path d="M4 16a8 8 0 1 1 16 0" />
    <path d="M12 16l4-5" />
  </Base>
);
export const IconTrophy = (p: P) => (
  <Base {...p}>
    <path d="M8 4h8v5a4 4 0 0 1-8 0zM8 6H5a3 3 0 0 0 3 4M16 6h3a3 3 0 0 1-3 4M12 13v4M9 20h6" />
  </Base>
);

export const IconFlame = (p: P) => (
  <Base {...p}>
    <path d="M12 22c4 0 7-3 7-7 0-4-3-6-4-10-2 2-3 4-3 6-1-1-2-2-2-4-3 2-5 5-5 8 0 4 3 7 7 7z" />
    <path d="M12 22c-1.7 0-3-1.3-3-3 0-2 1.5-3 3-5 1.5 2 3 3 3 5 0 1.7-1.3 3-3 3z" />
  </Base>
);

export const IconProtein = (p: P) => (
  <Base {...p}>
    <path d="M15.5 4.5a5 5 0 0 1 0 7.1l-3.9 3.9-4.1-4.1 3.9-3.9a5 5 0 0 1 4.1-3z" />
    <path d="M7.5 11.4L5 14l1.2 1.2-2 2a1.5 1.5 0 1 0 2 2l.1-.1.1.1a1.5 1.5 0 1 0 2-2l2-2L11.6 15.5" />
  </Base>
);

export const IconStrength = (p: P) => (
  <Base {...p}>
    <path d="M6.5 6.5v11M17.5 6.5v11M3.5 9v6M20.5 9v6M6.5 12h11" strokeWidth={2.4} />
  </Base>
);

export const IconCardio = (p: P) => (
  <Base {...p}>
    <path d="M3 12h4l2-5 4 10 2-5h6" />
  </Base>
);

export const IconBonus = (p: P) => (
  <Base {...p}>
    <path d="M13 2L4 14h7l-1 8 9-12h-7l1-8z" />
  </Base>
);

export const IconWalk = (p: P) => (
  <Base {...p}>
    <circle cx="13" cy="4" r="2" />
    <path d="M9 21l2-6 3 3v3M7 12l3-4 4 1 2 4 3 1M11 15l-1-5" />
  </Base>
);

export const IconStretch = (p: P) => (
  <Base {...p}>
    <circle cx="12" cy="4" r="2" />
    <path d="M4 9l8 1 8-1M12 10v5l-4 6M12 15l4 6" />
  </Base>
);

export const IconSauna = (p: P) => (
  <Base {...p}>
    <path d="M8 4c-1 1.5 1 2.5 0 4M12 3c-1 1.5 1 2.5 0 4M16 4c-1 1.5 1 2.5 0 4" />
    <rect x="3" y="11" width="18" height="10" rx="3" />
    <path d="M3 16h18" />
  </Base>
);

export const IconCold = (p: P) => (
  <Base {...p}>
    <path d="M12 2v20M4.5 6.5l15 11M19.5 6.5l-15 11M9 4l3 2 3-2M9 20l3-2 3 2" />
  </Base>
);

export const IconPlus = (p: P) => (
  <Base {...p}>
    <path d="M12 5v14M5 12h14" strokeWidth={2.6} />
  </Base>
);

export const IconClose = (p: P) => (
  <Base {...p}>
    <path d="M6 6l12 12M18 6L6 18" />
  </Base>
);

export const IconChat = (p: P) => (
  <Base {...p}>
    <path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.4A8 8 0 1 1 21 12z" />
  </Base>
);

export const IconCrown = (p: P) => (
  <Base {...p} fill="currentColor" stroke="none">
    <path d="M3 8l4.5 4L12 5l4.5 7L21 8l-2 11H5L3 8z" />
  </Base>
);

export const IconBack = (p: P) => (
  <Base {...p}>
    <path d="M15 5l-7 7 7 7" />
  </Base>
);

export const IconChevron = (p: P) => (
  <Base {...p}>
    <path d="M9 5l7 7-7 7" />
  </Base>
);

export const IconSend = (p: P) => (
  <Base {...p}>
    <path d="M4 12l16-8-6 16-3-7-7-1z" />
  </Base>
);

export const IconCheck = (p: P) => (
  <Base {...p}>
    <path d="M5 12l5 5 9-10" strokeWidth={2.6} />
  </Base>
);

export const IconMoon = (p: P) => (
  <Base {...p}>
    <path d="M20 14A8 8 0 1 1 10 4a6 6 0 0 0 10 10z" />
  </Base>
);

export const IconLock = (p: P) => (
  <Base {...p}>
    <rect x="5" y="11" width="14" height="10" rx="3" />
    <path d="M8 11V8a4 4 0 0 1 8 0v3" />
  </Base>
);

export const IconStar = (p: P) => (
  <Base {...p} fill="currentColor" stroke="none">
    <path d="M12 2l2.9 6.6 7.1.6-5.4 4.7 1.6 7L12 17.3 5.8 21l1.6-7L2 9.2l7.1-.6L12 2z" />
  </Base>
);

export const IconWifiOff = (p: P) => (
  <Base {...p}>
    <path d="M3 3l18 18M8.5 16.5a5 5 0 0 1 7 0M5 13a10 10 0 0 1 5-2.8M19 13a10 10 0 0 0-2.3-1.6M2 9a15 15 0 0 1 4-2.4M22 9a15 15 0 0 0-10-4" />
    <circle cx="12" cy="20" r="1" fill="currentColor" />
  </Base>
);

export const CATEGORY_ICON = {
  cal: IconFlame,
  pro: IconProtein,
  str: IconStrength,
  car: IconCardio,
  bon: IconBonus,
  wat: IconFitness,
} as const;

export const WORKOUT_ICON = {
  strength: IconStrength,
  cardio: IconCardio,
  walk: IconWalk,
  stretch: IconStretch,
  sauna: IconSauna,
  cold: IconCold,
} as const;
