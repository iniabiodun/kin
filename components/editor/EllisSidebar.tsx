'use client';

import { useCallback, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { BrainstormMessage, Suggestion } from '@prisma/client';
import { CommentThread, type ThreadMessage, type CommentThreadHandle, type ReplyStream } from '@/components/affectui/comment-thread';
import { EllisOrb, OrbStateProvider, cues, type OrbState } from './EllisOrb';
import { SlidingTabs } from '@/components/ui/SlidingTabs';
import { SavedRow } from '@/components/ui/SuccessCheck';
import { InlineDiff } from '@/components/affectui/inline-diff';

/*
 * Ellis panel, built on affectUI:
 * - CommentThread carries the conversation (messages, thinking state, composer)
 * - InlineDiff carries Ellis's suggested edits; deciding every change applies the result to the draft
 * Spacing comes from one scale (--kin-s1..s4 = 6/12/18/24px), set in globals.css under "Ellis panel".
 */

export type EllisTab = 'ellis' | 'materials';

export type EllisResult =
  | { status: 'done'; message: BrainstormMessage }
  | { status: 'cut'; partial: string }
  | { status: 'unavailable' };

const CUT_NOTE = 'Ellis was cut off here. This reply was not saved.';

const ELLIS = { name: 'Ellis', assistant: true, avatar: <EllisOrb /> };
const INI = { name: 'Ini' };

const STARTERS = [
  'Suggest a headline',
  'What is the argument here?',
  'Tighten the opening',
  'What is missing?',
];

const OFFLINE_REPLY =
  "I can't answer right now, so nothing was saved from me. Your message is kept. Try again in a minute.";

interface EllisSidebarProps {
  messages: BrainstormMessage[];
  suggestions: Suggestion[];
  /** Sends a message and streams Ellis's reply through onDelta; resolves once the reply is saved, cut off, or unavailable */
  onSendMessage: (message: string, onDelta: (text: string) => void) => Promise<EllisResult>;
  /** Every change in a suggestion was decided; finalText is the selected text after those decisions */
  onSuggestionDone: (id: string, finalText: string) => void;
  onDismissSuggestion: (id: string) => void;
  tab: EllisTab;
  onTabChange: (tab: EllisTab) => void;
  /** The Materials view, shown when that tab is picked */
  materials: ReactNode;
  /** Shows a close button (mobile sheet) */
  onClose?: () => void;
  variant?: 'panel' | 'sheet';
}

function toThread(m: BrainstormMessage): ThreadMessage {
  const fromEllis = m.role === 'assistant' || m.role === 'ellis-bot';
  return {
    id: m.id,
    author: fromEllis ? ELLIS : INI,
    createdAt: new Date(m.createdAt),
    text: m.content,
  };
}

export function EllisSidebar({
  messages,
  suggestions,
  onSendMessage,
  onSuggestionDone,
  onDismissSuggestion,
  tab,
  onTabChange,
  materials,
  onClose,
  variant = 'panel',
}: EllisSidebarProps) {
  // CommentThread keeps its own list after mount, so it only needs the saved messages once
  const [initial] = useState(() => messages.map(toThread));
  const [started, setStarted] = useState(messages.length > 0);
  const [count, setCount] = useState(messages.length);
  const [orbState, setOrbState] = useState<OrbState>('idle');
  const sentTimer = useRef<number | null>(null);
  const threadRef = useRef<HTMLDivElement>(null);
  const thread = useRef<CommentThreadHandle>(null);
  const [cardBox, setCardBox] = useState<{ top: number; height: number } | null>(null);

  // Success check: a row confirms an accepted edit for a moment, after the diff itself has gone
  const [applied, setApplied] = useState<{ id: string; label: string }[]>([]);
  const markApplied = (id: string, label: string, original: string, finalText: string) => {
    onSuggestionDone(id, finalText);
    if (finalText === original) return;
    setApplied(a => [...a, { id, label }]);
    window.setTimeout(() => setApplied(a => a.filter(x => x.id !== id)), 3200);
  };

  const pending = useMemo(() => suggestions.filter(s => s.status === 'pending'), [suggestions]);
  const edits = pending.filter(s => s.type === 'edit' && s.selectedText && s.suggestedText);
  const notes = pending.filter(s => !(s.type === 'edit' && s.selectedText && s.suggestedText));

  const reply = useCallback(
    async (text: string, stream: ReplyStream): Promise<ThreadMessage> => {
      setStarted(true);
      setCount(c => c + 1);
      // The orb thinks until the first words arrive
      setOrbState('thinking');
      cues.send();
      let firstWords = true;
      const result = await onSendMessage(text, delta => {
        if (firstWords) {
          firstWords = false;
          setOrbState('idle');
        }
        stream.append(delta);
      });
      if (result.status === 'done') {
        setCount(c => c + 1);
        // The ready cue plays when the reply has finished
        cues.reply();
        // A short ripple as the reply lands, then back to idle breathing
        setOrbState('sent');
        if (sentTimer.current) window.clearTimeout(sentTimer.current);
        sentTimer.current = window.setTimeout(() => setOrbState('idle'), 900);
        return toThread(result.message);
      }
      cues.unavailable();
      setOrbState('idle');
      if (result.status === 'cut') {
        // Keep the partial text on screen, clearly marked, and don't count it as a saved message
        return { id: `cut-${Date.now()}`, author: ELLIS, createdAt: Date.now(), text: result.partial, note: CUT_NOTE };
      }
      return { id: `offline-${Date.now()}`, author: ELLIS, createdAt: Date.now(), text: OFFLINE_REPLY };
    },
    [onSendMessage],
  );

  // The empty state sits over CommentThread's card, so track where that card is
  useLayoutEffect(() => {
    const root = threadRef.current;
    const card = root?.querySelector<HTMLElement>('.ui-ct__card');
    if (!root || !card) return;
    const place = () => setCardBox({ top: card.offsetTop, height: card.offsetHeight });
    place();
    const ro = new ResizeObserver(place);
    ro.observe(card);
    ro.observe(root);
    return () => ro.disconnect();
  }, [tab]);

  // Starters go through CommentThread's imperative handle, so the thread posts them and shows its thinking state
  const sendStarter = (text: string) => thread.current?.send(text);

  return (
    <OrbStateProvider state={orbState}>
    <div className="kin-ellis" data-variant={variant} data-orb={orbState}>
      <div className="kin-ellis__head">
        <SlidingTabs
          label="Side panel"
          value={tab}
          onChange={onTabChange}
          items={[{ value: 'ellis', label: 'Ellis' }, { value: 'materials', label: 'Materials' }]}
        />
        {tab === 'ellis' && count > 0 && (
          <span className="kin-ellis__count">
            {count} {count === 1 ? 'message' : 'messages'}
          </span>
        )}
        {onClose && (
          <button type="button" className="kin-ellis__close" aria-label="Close" onClick={onClose}>
            <svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" aria-hidden="true">
              <path d="m4 4 8 8M12 4l-8 8" />
            </svg>
          </button>
        )}
      </div>

      {/* Both stay mounted so the conversation survives a tab switch */}
      <div className="kin-ellis__materials" hidden={tab !== 'materials'}>
        {materials}
      </div>
      <div className="kin-ellis__body" hidden={tab !== 'ellis'}>
          {(edits.length > 0 || notes.length > 0 || applied.length > 0) && (
            <div className="kin-ellis__suggestions">
              {edits.map(s => (
                <InlineDiff
                  key={s.id}
                  className="kin-ellis__diff"
                  label={s.content ? `Ellis · ${s.content}` : 'Suggested by Ellis'}
                  original={s.selectedText ?? ''}
                  suggested={s.suggestedText ?? ''}
                  onDone={finalText => markApplied(s.id, s.content || 'Suggested edit', s.selectedText ?? '', finalText)}
                />
              ))}
              {applied.map(a => (
                <SavedRow key={a.id} title="Edit applied to your draft" detail={a.label} />
              ))}
              {notes.map(s => (
                <div key={s.id} className="kin-note">
                  <p className="kin-note__text">{s.content}</p>
                  <button type="button" className="kin-note__dismiss" onClick={() => onDismissSuggestion(s.id)}>
                    Dismiss
                  </button>
                </div>
              ))}
            </div>
          )}

          <div className="kin-ellis__thread" ref={threadRef}>
            <CommentThread
              ref={thread}
              placeholder="Ask Ellis…"
              title="Ellis"
              messages={initial}
              currentUser={INI}
              assistant={ELLIS}
              onReply={reply}
            />
            {!started && cardBox && (
              <div className="kin-ellis__empty" style={{ top: cardBox.top, height: cardBox.height }}>
                <span className="kin-ellis__empty-mark">
                  <EllisOrb size={32} />
                </span>
                <p className="kin-ellis__empty-title">Think it through with Ellis</p>
                <p className="kin-ellis__empty-text">Ellis reads this draft and asks good questions. Start with one of these, or write your own below.</p>
                <div className="kin-ellis__starters">
                  {STARTERS.map(s => (
                    <button key={s} type="button" className="kin-chip" onClick={() => sendStarter(s)}>
                      {s}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
      </div>
    </div>
    </OrbStateProvider>
  );
}
