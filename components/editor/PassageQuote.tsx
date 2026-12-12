'use client';

import type { ReactNode } from 'react';
import { Quote, X } from 'lucide-react';
import { IconButton } from '@/components/ui/icon-button-clean';

type PassageQuoteVariant = 'slip' | 'chip';

interface PassageQuoteProps {
  children: ReactNode;
  /** slip = generous quote in card/thread; chip = compact composer reference */
  variant?: PassageQuoteVariant;
  className?: string;
  /** Optional dismiss control (composer chip) */
  onClear?: () => void;
  clearLabel?: string;
  dir?: 'auto' | 'ltr' | 'rtl';
}

/**
 * Shared quoted-passage slip for Ask Kin card, sidebar composer chip, and thread messages.
 * Uniform rounded corners + warm recess; red-pencil accent is inset (never a border-l).
 * Built to sit cleanly inside affectUI Card / Comment Thread surfaces.
 */
export function PassageQuote({
  children,
  variant = 'slip',
  className,
  onClear,
  clearLabel = 'Remove passage reference',
  dir = 'auto',
}: PassageQuoteProps) {
  const classes = [
    'kin-passage',
    variant === 'chip' ? 'kin-passage--chip' : 'kin-passage--slip',
    className,
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <div className={classes} role={variant === 'chip' ? 'note' : undefined}>
      {variant === 'chip' ? (
        <span className="kin-passage__mark" aria-hidden="true">
          <Quote className="kin-passage__icon" strokeWidth={1.75} />
        </span>
      ) : (
        <span className="kin-passage__rule" aria-hidden="true" />
      )}
      <blockquote className="kin-passage__text" dir={dir}>
        {children}
      </blockquote>
      {onClear && (
        <IconButton
          icon={<X strokeWidth={1.5} />}
          label={clearLabel}
          variant="ghost"
          size="sm"
          className="kin-passage__clear"
          onClick={onClear}
        />
      )}
    </div>
  );
}
