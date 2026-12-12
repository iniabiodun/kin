'use client';

import { useState } from 'react';
import {
  STRUCTURE_VARIANT_META,
  STRUCTURE_VARIANTS,
  type StructureVariant,
} from '@/lib/editor-structure-variants';

/**
 * Out-of-system review control — intentionally NOT cotton-paper Kin chrome,
 * so Ini can flip Structure variants without mistaking this for product UI.
 * Delete this file + CSS hooks once a winner is promoted.
 */

interface VariantSwitcherProps {
  value: StructureVariant;
  onChange: (value: StructureVariant) => void;
}

export function VariantSwitcher({ value, onChange }: VariantSwitcherProps) {
  const [open, setOpen] = useState(true);

  return (
    <div className="vs-switcher" data-open={open || undefined}>
      <button
        type="button"
        className="vs-switcher__toggle"
        aria-expanded={open}
        onClick={() => setOpen(o => !o)}
      >
        <span className="vs-switcher__mark" aria-hidden="true" />
        Variants
        <span className="vs-switcher__chev" aria-hidden="true">{open ? '−' : '+'}</span>
      </button>

      {open && (
        <div className="vs-switcher__panel">
          <p className="vs-switcher__heading">Structure</p>
          <ul className="vs-switcher__list">
            {STRUCTURE_VARIANTS.map(id => {
              const meta = STRUCTURE_VARIANT_META[id];
              const selected = value === id;
              return (
                <li key={id}>
                  <button
                    type="button"
                    className="vs-switcher__option"
                    aria-pressed={selected}
                    onClick={() => onChange(id)}
                  >
                    <span className="vs-switcher__name">{meta.name}</span>
                    <span className="vs-switcher__tag">{meta.tagline}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </div>
  );
}
