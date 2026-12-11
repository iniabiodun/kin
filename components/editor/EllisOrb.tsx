'use client';

import { createContext, useContext, useEffect, useId, useRef, useState, type CSSProperties } from 'react';
import { play } from 'cuelume';

/*
 * Ellis's orb: a charcoal disc (Cursor light ink #26251e) with a soft ground-coloured highlight, brought to life.
 * - idle: slow breathing, the gradient drifting, a soft highlight circling
 * - thinking: quicker pulse, faster swirl, a shimmer crossing the orb
 * - hover: gentle lift and brighten; send: a short ripple
 * Motion uses the affectUI ease cubic-bezier(0.22, 1, 0.36, 1) and stops under prefers-reduced-motion.
 */

export type OrbState = 'idle' | 'thinking' | 'sent';

const OrbContext = createContext<OrbState>('idle');

export function OrbStateProvider({ state, children }: { state: OrbState; children: React.ReactNode }) {
  return <OrbContext.Provider value={state}>{children}</OrbContext.Provider>;
}

export function EllisOrb({ size }: { size?: number }) {
  const id = useId().replace(/:/g, '');
  const state = useContext(OrbContext);
  const ref = useRef<HTMLSpanElement>(null);
  const [visible, setVisible] = useState(true);

  // Pause animation while hidden (e.g. the other tab is showing)
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    const io = new IntersectionObserver(([e]) => setVisible(e.isIntersecting));
    io.observe(el);
    return () => io.disconnect();
  }, []);

  return (
    <span
      ref={ref}
      className="kin-orb"
      data-state={state}
      data-paused={visible ? undefined : ''}
      style={size ? ({ '--orb-size': `${size}px` } as CSSProperties) : undefined}
      aria-hidden="true"
    >
      <svg viewBox="0 0 24 24" width="24" height="24" className="kin-orb__svg">
        <defs>
          <linearGradient id={`${id}-fill`} x1="3" y1="3" x2="21" y2="21" gradientUnits="userSpaceOnUse">
            <stop offset="0" stopColor="#3c3b34" />
            <stop offset="0.5" stopColor="#26251e" />
            <stop offset="1" stopColor="#26251e" />
          </linearGradient>
          <radialGradient id={`${id}-glow`} cx="0.5" cy="0.5" r="0.5">
            <stop offset="0" stopColor="#ffffff" stopOpacity="0.55" />
            <stop offset="0.55" stopColor="#ffffff" stopOpacity="0.12" />
            <stop offset="1" stopColor="#ffffff" stopOpacity="0" />
          </radialGradient>
          <linearGradient id={`${id}-shine`} x1="0" y1="0" x2="1" y2="0">
            <stop offset="0" stopColor="#ffffff" stopOpacity="0" />
            <stop offset="0.5" stopColor="#ffffff" stopOpacity="0.45" />
            <stop offset="1" stopColor="#ffffff" stopOpacity="0" />
          </linearGradient>
          <clipPath id={`${id}-clip`}>
            <circle cx="12" cy="12" r="12" />
          </clipPath>
        </defs>
        <circle cx="12" cy="12" r="12" fill={`url(#${id}-fill)`} />
        <g clipPath={`url(#${id}-clip)`}>
          <g className="kin-orb__drift">
            <circle cx="12" cy="12" r="12" fill={`url(#${id}-fill)`} transform="rotate(180 12 12)" opacity="0.55" />
          </g>
          <g className="kin-orb__glow-orbit">
            <circle className="kin-orb__glow" cx="8.5" cy="8" r="7.5" fill={`url(#${id}-glow)`} />
          </g>
          <rect className="kin-orb__shine" x="-14" y="-4" width="10" height="32" fill={`url(#${id}-shine)`} transform="rotate(18 12 12)" />
        </g>
        <circle className="kin-orb__rim" cx="12" cy="12" r="11.5" fill="none" stroke="#f7f7f4" strokeOpacity="0.18" strokeWidth="1" />
      </svg>
      <span className="kin-orb__ring" />
    </span>
  );
}

/** Cuelume cues for Ellis, kept quiet. */
export const cues = {
  send: () => play('tap', { emphasis: 'subtle', volume: 0.6 }),
  reply: () => play('ready', { emphasis: 'subtle', volume: 0.5 }),
  unavailable: () => play('error', { emphasis: 'subtle', volume: 0.5 }),
};
