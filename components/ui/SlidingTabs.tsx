'use client';

import { useLayoutEffect, useRef, type ReactNode } from 'react';

/*
 * Tabs sliding (transitions.dev 16) on Kin's segmented control (.kin-seg).
 * The active pill glides to the selected tab; on first paint, resize, or when the bar
 * becomes visible again (e.g. a hidden tab or a sheet opening) it snaps into place without a transition.
 */

interface SlidingTabsProps<T extends string> {
  items: { value: T; label: ReactNode }[];
  value: T;
  onChange: (value: T) => void;
  label: string;
  className?: string;
}

export function SlidingTabs<T extends string>({ items, value, onChange, label, className }: SlidingTabsProps<T>) {
  const barRef = useRef<HTMLDivElement>(null);
  const pillRef = useRef<HTMLSpanElement>(null);
  const placed = useRef(false);

  const place = (animate: boolean) => {
    const bar = barRef.current;
    const pill = pillRef.current;
    if (!bar || !pill) return;
    const tab = bar.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]');
    // Hidden bars measure 0; wait until visible, then snap
    if (!tab || tab.offsetWidth === 0) {
      placed.current = false;
      return;
    }
    const x = `translateX(${tab.offsetLeft}px)`;
    const w = `${tab.offsetWidth}px`;
    if (animate && placed.current) {
      pill.style.transform = x;
      pill.style.width = w;
    } else {
      const prev = pill.style.transition;
      pill.style.transition = 'none';
      pill.style.transform = x;
      pill.style.width = w;
      void pill.offsetWidth;
      pill.style.transition = prev;
    }
    pill.style.opacity = '1';
    placed.current = true;
  };

  useLayoutEffect(() => {
    place(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);

  useLayoutEffect(() => {
    const bar = barRef.current;
    if (!bar || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => place(false));
    ro.observe(bar);
    bar.querySelectorAll('[role="tab"]').forEach(t => ro.observe(t));
    const onResize = () => place(false);
    window.addEventListener('resize', onResize);
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', onResize);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div ref={barRef} className={['kin-seg', 't-tabs', className].filter(Boolean).join(' ')} role="tablist" aria-label={label}>
      <span ref={pillRef} className="t-tabs-pill" aria-hidden="true" style={{ opacity: 0 }} />
      {items.map(item => (
        <button
          key={item.value}
          type="button"
          role="tab"
          aria-selected={value === item.value}
          className="kin-seg__item t-tab"
          onClick={() => onChange(item.value)}
        >
          {item.label}
        </button>
      ))}
    </div>
  );
}
