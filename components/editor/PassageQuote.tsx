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
  /** Quiet eyebrow above the quote — defaults to "From draft" on slips */
  eyebrow?: string | null;
}

/**
 * Shared quoted-passage treatment for Ask Kin card, sidebar composer chip, and thread messages.
 * Recessed cotton paper + typographic Quote mark — never a vertical side stripe.
 */
export function PassageQuote({
  children,
  variant = 'slip',
  className,
  onClear,
  clearLabel = 'Remove passage reference',
  dir = 'auto',
  eyebrow,
}: PassageQuoteProps) {
  const showEyebrow = variant === 'slip' && eyebrow !== null;
  const eyebrowText = eyebrow === undefined ? 'From draft' : eyebrow;

  const classes = [
    'kin-passage',
    variant === 'chip' ? 'kin-passage--chip' : 'kin-passage--slip',
    className,
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <div className={classes} role={variant === 'chip' ? 'note' : undefined}>
      <span className="kin-passage__mark" aria-hidden="true">
        <Quote className="kin-passage__icon" strokeWidth={1.75} />
      </span>
      <div className="kin-passage__body">
        {showEyebrow && eyebrowText ? (
          <span className="kin-passage__eyebrow">{eyebrowText}</span>
        ) : null}
        <blockquote className="kin-passage__text" dir={dir}>
          {children}
        </blockquote>
      </div>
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
