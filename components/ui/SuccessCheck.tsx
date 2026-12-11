'use client';

import { useEffect, useState } from 'react';

/*
 * Success check (transitions.dev 10): fade, rotate, blur and Y-bob together while the stroke draws.
 * Task row (Cursor light, GROK.md): panel surface, 1px line, 4px radius, 14px padding, 13px text.
 */

export function SuccessCheck({ size = 16 }: { size?: number }) {
  // Mount in the "out" state, then flip to "in" so the keyframes play once the row is on screen
  const [state, setState] = useState<'out' | 'in'>('out');
  useEffect(() => {
    const raf = requestAnimationFrame(() => setState('in'));
    return () => cancelAnimationFrame(raf);
  }, []);
  return (
    <span className="t-success-check" data-state={state} aria-hidden="true">
      <svg viewBox="0 0 16 16" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
        <path d="m3.5 8.4 3 3 6-6.4" />
      </svg>
    </span>
  );
}

/** A confirmation row that holds for a moment, then goes. */
export function SavedRow({ title, detail, meta }: { title: string; detail?: string; meta?: string }) {
  return (
    <div className="kin-task" role="status">
      <SuccessCheck />
      <div className="kin-task__text">
        {title}
        {detail && <p>{detail}</p>}
      </div>
      {meta && <small>{meta}</small>}
    </div>
  );
}
