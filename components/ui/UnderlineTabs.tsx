'use client';

import { useId, type ReactNode } from 'react';
import { motion, useReducedMotion } from 'framer-motion';

/**
 * Primary sidebar navigation — animated underline indicator (layoutId),
 * distinct from secondary filter chips. Themed into Kin cotton-paper tokens.
 */

interface UnderlineTabsProps<T extends string> {
  items: { value: T; label: ReactNode }[];
  value: T;
  onChange: (value: T) => void;
  label: string;
  className?: string;
}

export function UnderlineTabs<T extends string>({
  items,
  value,
  onChange,
  label,
  className,
}: UnderlineTabsProps<T>) {
  const reactId = useId();
  const layoutId = `kin-underline-tabs-${reactId}`;
  const reduce = useReducedMotion();

  return (
    <div
      className={['kin-utabs', className].filter(Boolean).join(' ')}
      role="tablist"
      aria-label={label}
    >
      {items.map(item => {
        const selected = value === item.value;
        return (
          <button
            key={item.value}
            type="button"
            role="tab"
            aria-selected={selected}
            className="kin-utabs__tab"
            onClick={() => onChange(item.value)}
          >
            <span className="kin-utabs__label">{item.label}</span>
            {selected && (
              <motion.span
                className="kin-utabs__line"
                layoutId={layoutId}
                transition={
                  reduce
                    ? { duration: 0 }
                    : { type: 'spring', stiffness: 420, damping: 34, mass: 0.7 }
                }
              />
            )}
          </button>
        );
      })}
    </div>
  );
}
