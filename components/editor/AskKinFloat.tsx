'use client';

import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import { createPortal } from 'react-dom';
import { Sparkles } from 'lucide-react';
import { askKinCues } from '@/lib/sounds';

export type SelectionAnchor = {
  text: string;
  rect: DOMRect;
  from: number;
  to: number;
};

const NUDGES = [
  'Tighten this',
  'Check my voice',
  'Push this further',
] as const;

const MAX_PREVIEW = 180;

function truncatePassage(text: string, max = MAX_PREVIEW): string {
  const cleaned = text.replace(/\s+/g, ' ').trim();
  if (cleaned.length <= max) return cleaned;
  return `${cleaned.slice(0, max - 1).trimEnd()}…`;
}

function placeFloat(rect: DOMRect, cardH: number, cardW: number) {
  const pad = 12;
  const gap = 10;
  const vw = window.innerWidth;
  const vh = window.innerHeight;

  let top = rect.top - cardH - gap;
  let place: 'above' | 'below' = 'above';
  if (top < pad) {
    top = rect.bottom + gap;
    place = 'below';
  }
  if (top + cardH > vh - pad) {
    top = Math.max(pad, Math.min(top, vh - cardH - pad));
  }

  let left = rect.left + rect.width / 2 - cardW / 2;
  left = Math.max(pad, Math.min(left, vw - cardW - pad));

  return { top, left, place };
}

interface AskKinFloatProps {
  selection: SelectionAnchor | null;
  open: boolean;
  onOpen: () => void;
  onClose: () => void;
  onAsk: (prompt: string) => void;
  onReferenceInSidebar: () => void;
}

export function AskKinFloat({
  selection,
  open,
  onOpen,
  onClose,
  onAsk,
  onReferenceInSidebar,
}: AskKinFloatProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const [prompt, setPrompt] = useState('');
  const [pos, setPos] = useState<{ top: number; left: number; place: 'above' | 'below' } | null>(null);
  const [mounted, setMounted] = useState(false);

  useEffect(() => setMounted(true), []);

  useEffect(() => {
    if (!open) setPrompt('');
  }, [open, selection?.from, selection?.to]);

  useEffect(() => {
    if (open) {
      const t = window.setTimeout(() => inputRef.current?.focus(), 40);
      return () => window.clearTimeout(t);
    }
  }, [open]);

  const measure = useCallback(() => {
    if (!selection || !rootRef.current) {
      setPos(null);
      return;
    }
    const box = rootRef.current.getBoundingClientRect();
    setPos(placeFloat(selection.rect, box.height || (open ? 280 : 44), box.width || (open ? 340 : 120)));
  }, [selection, open]);

  useLayoutEffect(() => {
    measure();
  }, [measure, open, selection?.text, selection?.rect.top, selection?.rect.left]);

  useEffect(() => {
    if (!selection) return;
    const onScroll = () => measure();
    window.addEventListener('scroll', onScroll, true);
    window.addEventListener('resize', onScroll);
    return () => {
      window.removeEventListener('scroll', onScroll, true);
      window.removeEventListener('resize', onScroll);
    };
  }, [selection, measure]);

  useEffect(() => {
    if (!open && !selection) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        askKinCues.close();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, selection, onClose]);

  useEffect(() => {
    if (!open) return;
    const onPointer = (e: MouseEvent) => {
      const el = rootRef.current;
      if (!el) return;
      if (el.contains(e.target as Node)) return;
      // Keep selection; only dismiss the expanded card
      askKinCues.close();
      onClose();
    };
    // Delay so the opening click doesn't immediately close
    const t = window.setTimeout(() => document.addEventListener('mousedown', onPointer), 0);
    return () => {
      window.clearTimeout(t);
      document.removeEventListener('mousedown', onPointer);
    };
  }, [open, onClose]);

  if (!mounted || !selection) return null;

  const send = (text: string) => {
    const trimmed = text.trim();
    if (!trimmed) return;
    askKinCues.tap();
    onAsk(trimmed);
    setPrompt('');
  };

  const handleOpen = () => {
    askKinCues.select();
    onOpen();
  };

  const fallback = placeFloat(selection.rect, open ? 280 : 44, open ? 340 : 128);
  const style: CSSProperties = {
    top: pos?.top ?? fallback.top,
    left: pos?.left ?? fallback.left,
  };

  return createPortal(
    <div
      ref={rootRef}
      className={`kin-ask-float${open ? ' is-open' : ''}`}
      data-place={pos?.place ?? 'above'}
      style={style}
      role="dialog"
      aria-label={open ? 'Ask Kin about this passage' : 'Ask Kin'}
    >
      {!open ? (
        <div className="kin-ask-float__bar">
          <button type="button" className="kin-ask-float__ask" onClick={handleOpen}>
            <Sparkles className="kin-ask-float__spark" aria-hidden="true" />
            <span className="kin-ask-float__ask-label">Ask Kin</span>
          </button>
        </div>
      ) : (
        <div className="kin-ask-float__card">
          <div className="kin-ask-float__card-head">
            <span className="kin-ask-float__kicker">Ask Kin</span>
            <button
              type="button"
              className="kin-ask-float__dismiss"
              aria-label="Close"
              onClick={() => {
                askKinCues.close();
                onClose();
              }}
            >
              <svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" aria-hidden="true">
                <path d="m4 4 8 8M12 4l-8 8" />
              </svg>
            </button>
          </div>

          <blockquote className="kin-ask-float__quote">
            {truncatePassage(selection.text)}
          </blockquote>

          <form
            className="kin-ask-float__form"
            onSubmit={(e) => {
              e.preventDefault();
              send(prompt);
            }}
          >
            <input
              ref={inputRef}
              className="kin-ask-float__input"
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder="Ask Kin about this passage…"
              aria-label="Ask Kin about this passage"
            />
            <button type="submit" className="kin-ask-float__send" disabled={!prompt.trim()} aria-label="Send">
              <svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M8 13V3M3.5 7.5 8 3l4.5 4.5" />
              </svg>
            </button>
          </form>

          <div className="kin-ask-float__nudges">
            {NUDGES.map((nudge) => (
              <button key={nudge} type="button" className="kin-ask-float__nudge" onClick={() => send(nudge)}>
                {nudge}
              </button>
            ))}
          </div>

          <button
            type="button"
            className="kin-ask-float__sidebar"
            onClick={() => {
              askKinCues.select();
              onReferenceInSidebar();
            }}
          >
            Reference in sidebar
          </button>
        </div>
      )}
    </div>,
    document.body,
  );
}
