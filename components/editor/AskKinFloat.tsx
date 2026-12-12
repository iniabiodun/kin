'use client';

import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Sparkles, ArrowUp, X } from 'lucide-react';
import { askKinCues } from '@/lib/sounds';
import { PassageQuote } from './PassageQuote';
import { Card, CardContent, CardFooter, CardHeader } from '@/components/ui/card-clean';
import { Button } from '@/components/ui/button-clean';
import { IconButton } from '@/components/ui/icon-button-clean';
import { Popover } from '@/components/ui/popover-clean';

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

interface AskKinFloatProps {
  selection: SelectionAnchor | null;
  open: boolean;
  onOpen: () => void;
  onClose: () => void;
  onAsk: (prompt: string) => void;
  onReferenceInSidebar: () => void;
}

/**
 * Highlight → Ask Kin float, built on affectUI Card + Popover + Button + IconButton,
 * themed into Kin's cotton-paper world.
 */
export function AskKinFloat({
  selection,
  open,
  onOpen,
  onClose,
  onAsk,
  onReferenceInSidebar,
}: AskKinFloatProps) {
  const anchorRef = useRef<HTMLSpanElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const [prompt, setPrompt] = useState('');
  const [mounted, setMounted] = useState(false);

  useEffect(() => setMounted(true), []);

  useEffect(() => {
    if (!open) setPrompt('');
  }, [open, selection?.from, selection?.to]);

  useEffect(() => {
    if (!open) return;
    const t = window.setTimeout(() => inputRef.current?.focus(), 50);
    return () => window.clearTimeout(t);
  }, [open]);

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

  const handleClose = () => {
    askKinCues.close();
    onClose();
  };

  const rect = selection.rect;

  return createPortal(
    <>
      {/* Invisible selection anchor for affectUI Popover placement */}
      <span
        ref={anchorRef}
        className="kin-ask-anchor"
        aria-hidden="true"
        style={{
          position: 'fixed',
          top: rect.top,
          left: rect.left,
          width: Math.max(rect.width, 1),
          height: Math.max(rect.height, 1),
          pointerEvents: 'none',
        }}
      />

      {/* Compact Ask Kin bar (affectUI Button) while selection is active and card closed */}
      {!open && (
        <div
          className="kin-ask-float kin-ask-float--bar"
          style={{
            position: 'fixed',
            top: Math.max(12, rect.top - 48),
            left: Math.min(
              Math.max(12, rect.left + rect.width / 2 - 64),
              window.innerWidth - 140,
            ),
            zIndex: 60,
          }}
        >
          <Button
            type="button"
            variant="secondary"
            size="sm"
            className="kin-ask-float__ask-btn"
            icon={<Sparkles className="kin-ask-float__spark" aria-hidden="true" />}
            onClick={handleOpen}
          >
            Ask Kin
          </Button>
        </div>
      )}

      {/* Expanded Ask Kin card via affectUI Popover + Card */}
      <Popover
        open={open}
        onClose={handleClose}
        anchor={anchorRef}
        side="top"
        align="center"
        offset={12}
        width={340}
        focusOnOpen={false}
        unstyled
        className="kin-ask-float kin-ask-float--card"
        aria-label="Ask Kin about this passage"
      >
        <Card className="kin-ask-card">
          <CardHeader
            titleAs="p"
            title={<span className="kin-ask-card__kicker font-hand">Ask Kin</span>}
            action={
              <IconButton
                icon={<X strokeWidth={1.5} />}
                label="Close"
                variant="ghost"
                size="sm"
                onClick={handleClose}
              />
            }
          />
          <CardContent className="kin-ask-card__body">
            <PassageQuote className="kin-ask-float__quote">
              {truncatePassage(selection.text)}
            </PassageQuote>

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
              <IconButton
                type="submit"
                icon={<ArrowUp strokeWidth={1.75} />}
                label="Send"
                variant="primary"
                size="sm"
                disabled={!prompt.trim()}
              />
            </form>

            <div className="kin-ask-float__nudges">
              {NUDGES.map((nudge) => (
                <Button
                  key={nudge}
                  type="button"
                  variant="secondary"
                  size="sm"
                  className="kin-ask-float__nudge-btn"
                  onClick={() => send(nudge)}
                >
                  {nudge}
                </Button>
              ))}
            </div>
          </CardContent>
          <CardFooter className="kin-ask-card__foot">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="kin-ask-float__sidebar-btn"
              onClick={() => {
                askKinCues.select();
                onReferenceInSidebar();
              }}
            >
              Reference in sidebar
            </Button>
          </CardFooter>
        </Card>
      </Popover>
    </>,
    document.body,
  );
}
