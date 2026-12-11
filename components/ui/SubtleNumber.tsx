'use client';

import { useEffect, useRef, useState } from 'react';

/*
 * Number subtle change (transitions.dev 36): only the digits that changed cross-fade in place,
 * rising when the value goes up and falling when it goes down.
 */

const fmt = (n: number) => n.toLocaleString('en-GB');

export function SubtleNumber({ value }: { value: number }) {
  const prev = useRef(value);
  const [anim, setAnim] = useState<{ from: number; dir: 1 | -1; run: number } | null>(null);

  useEffect(() => {
    if (value === prev.current) return;
    setAnim(a => ({ from: prev.current, dir: value >= prev.current ? 1 : -1, run: (a?.run ?? 0) + 1 }));
    prev.current = value;
    const t = window.setTimeout(() => setAnim(null), 520);
    return () => window.clearTimeout(t);
  }, [value]);

  const str = fmt(value);
  if (!anim) {
    return (
      <span className="t-subtle-number" aria-label={str}>
        {str}
      </span>
    );
  }
  const before = fmt(anim.from);
  const sameLength = before.length === str.length;
  return (
    <span
      key={anim.run}
      className="t-subtle-number is-animating"
      style={{ ['--subtle-dir' as string]: String(anim.dir) }}
      aria-label={str}
    >
      {[...str].map((ch, i) => {
        if (sameLength && before[i] === ch) return ch;
        return (
          <span key={i} className="t-subtle-slot" aria-hidden="true">
            {sameLength && <span className="t-subtle-old">{before[i]}</span>}
            <span className="t-subtle-new">{ch}</span>
          </span>
        );
      })}
    </span>
  );
}
