'use client';

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { CommentThread, type ThreadMessage, type CommentThreadHandle, type ReplyStream } from '@/components/affectui/comment-thread';
import { EllisOrb, OrbStateProvider, type OrbState } from './EllisOrb';
import { UnderlineTabs } from '@/components/ui/UnderlineTabs';
import { SavedRow } from '@/components/ui/SuccessCheck';
import { InlineDiff } from '@/components/affectui/inline-diff';
import { EmptyState } from '@/components/ui/empty-state-clean';
import { Button } from '@/components/ui/button-clean';
import type { BrainstormMessage, Suggestion } from '@/lib/github-store';
import { cues } from '@/lib/browser-llm';

export type EllisTab = 'ellis' | 'notes' | 'materials';

export type EllisResult =
  | { status: 'done'; message: BrainstormMessage }
  | { status: 'cut'; partial: string }
  | { status: 'unavailable' };

const CUT_NOTE = 'Cut off — not saved. — K.';

const KIN = { name: 'Kin', assistant: true, avatar: <EllisOrb /> };
const INI = { name: 'Ini' };

const STARTERS = [
  'Suggest a headline',
  'What is the argument?',
  'Tighten the opening',
  'What is missing?',
];

const OFFLINE_REPLY = "Can't answer right now. Try again in a minute. — K.";

export type SendMessageOptions = {
  quotedText?: string;
};

interface EllisSidebarProps {
  messages: BrainstormMessage[];
  suggestions: Suggestion[];
  onSendMessage: (
    message: string,
    onDelta: (text: string) => void,
    options?: SendMessageOptions,
  ) => Promise<EllisResult>;
  onSuggestionDone: (id: string, finalText: string) => void;
  onDismissSuggestion: (id: string) => void;
  tab: EllisTab;
  onTabChange: (tab: EllisTab) => void;
  materials: ReactNode;
  onClose?: () => void;
  variant?: 'panel' | 'sheet';
  pendingPassage?: string | null;
  onPendingPassageClear?: () => void;
  focusComposerKey?: number;
  queuedAsk?: { prompt: string; quote: string } | null;
  onQueuedAskConsumed?: () => void;
}

function withKinSignoff(content: string): string {
  const trimmed = content.trimEnd();
  if (/(?:—|-)\s*K\.?\s*$/u.test(trimmed)) return trimmed;
  return `${trimmed} — K.`;
}

function toThread(m: BrainstormMessage): ThreadMessage {
  const fromKin = m.role === 'assistant' || m.role === 'ellis-bot';
  return {
    id: m.id,
    author: fromKin ? KIN : INI,
    createdAt: new Date(m.createdAt),
    text: fromKin ? withKinSignoff(m.content) : m.content,
    quote: m.quotedText,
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
  pendingPassage = null,
  onPendingPassageClear,
  focusComposerKey = 0,
  queuedAsk = null,
  onQueuedAskConsumed,
}: EllisSidebarProps) {
  const [initial] = useState(() => messages.map(toThread));
  const [started, setStarted] = useState(messages.length > 0);
  const [orbState, setOrbState] = useState<OrbState>('idle');
  const sentTimer = useRef<number | null>(null);
  const threadRef = useRef<HTMLDivElement>(null);
  const thread = useRef<CommentThreadHandle>(null);
  const [cardBox, setCardBox] = useState<{ top: number; height: number } | null>(null);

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
  const openNotesCount = edits.length + notes.length;

  const reply = useCallback(
    async (text: string, stream: ReplyStream, meta?: { quote?: string }): Promise<ThreadMessage> => {
      setStarted(true);
      setOrbState('thinking');
      cues.send();
      let firstWords = true;
      const result = await onSendMessage(
        text,
        delta => {
          if (firstWords) {
            firstWords = false;
            setOrbState('idle');
          }
          stream.append(delta);
        },
        meta?.quote ? { quotedText: meta.quote } : undefined,
      );
      if (result.status === 'done') {
        cues.reply();
        setOrbState('sent');
        if (sentTimer.current) window.clearTimeout(sentTimer.current);
        sentTimer.current = window.setTimeout(() => setOrbState('idle'), 900);
        return toThread(result.message);
      }
      cues.unavailable();
      setOrbState('idle');
      if (result.status === 'cut') {
        return { id: `cut-${Date.now()}`, author: KIN, createdAt: Date.now(), text: result.partial, note: CUT_NOTE };
      }
      return { id: `offline-${Date.now()}`, author: KIN, createdAt: Date.now(), text: OFFLINE_REPLY };
    },
    [onSendMessage],
  );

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

  useEffect(() => {
    if (!focusComposerKey) return;
    const t = window.setTimeout(() => thread.current?.focus(), 80);
    return () => window.clearTimeout(t);
  }, [focusComposerKey, pendingPassage]);

  useEffect(() => {
    if (!queuedAsk) return;
    const t = window.setTimeout(() => {
      thread.current?.send(queuedAsk.prompt, queuedAsk.quote);
      onQueuedAskConsumed?.();
    }, 60);
    return () => window.clearTimeout(t);
  }, [queuedAsk, onQueuedAskConsumed]);

  const sendStarter = (text: string) => thread.current?.send(text);

  const tabItems = [
    { value: 'ellis' as const, label: 'Kin' },
    {
      value: 'notes' as const,
      label: openNotesCount > 0 ? (
        <span className="kin-ellis__tab-label">
          Notes<span className="kin-ellis__tab-count"> · {openNotesCount}</span>
        </span>
      ) : (
        'Notes'
      ),
    },
    { value: 'materials' as const, label: 'Materials' },
  ];

  return (
    <OrbStateProvider state={orbState}>
    <div className="kin-ellis" data-variant={variant} data-orb={orbState}>
      <div className="kin-ellis__head">
        <UnderlineTabs
          label="Side panel"
          value={tab}
          onChange={onTabChange}
          items={tabItems}
        />
        {onClose && (
          <button type="button" className="kin-ellis__close" aria-label="Close" onClick={onClose}>
            <svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" aria-hidden="true">
              <path d="m4 4 8 8M12 4l-8 8" />
            </svg>
          </button>
        )}
      </div>

      <div className="kin-ellis__materials" hidden={tab !== 'materials'}>
        {materials}
      </div>

      <div className="kin-ellis__notes" hidden={tab !== 'notes'}>
        {(edits.length > 0 || notes.length > 0 || applied.length > 0) ? (
          <div className="kin-ellis__suggestions kin-ellis__suggestions--page">
            {edits.map(s => (
              <InlineDiff
                key={s.id}
                className="kin-ellis__diff"
                label={s.content ? s.content : 'Suggested'}
                original={s.selectedText ?? ''}
                suggested={s.suggestedText ?? ''}
                onDone={finalText => markApplied(s.id, s.content || 'Suggested edit', s.selectedText ?? '', finalText)}
              />
            ))}
            {applied.map(a => (
              <SavedRow key={a.id} title="Applied" detail={a.label} />
            ))}
            {notes.map(s => (
              <article key={s.id} className="kin-note">
                <p className="kin-note__text">{s.content}</p>
                <div className="kin-note__foot">
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="kin-note__dismiss"
                    onClick={() => onDismissSuggestion(s.id)}
                  >
                    Dismiss
                  </Button>
                </div>
              </article>
            ))}
          </div>
        ) : (
          <EmptyState
            className="kin-ellis__notes-empty"
            bare
            tall
            title="No notes"
          />
        )}
      </div>

      <div className="kin-ellis__body" hidden={tab !== 'ellis'}>
          <div className="kin-ellis__thread" ref={threadRef}>
            <CommentThread
              ref={thread}
              placeholder="Ask Kin…"
              title="Kin"
              messages={initial}
              currentUser={INI}
              assistant={KIN}
              onReply={reply}
              passage={pendingPassage}
              onPassageClear={onPendingPassageClear}
            />
            {!started && cardBox && (
              <div className="kin-ellis__empty" style={{ top: cardBox.top, height: cardBox.height }}>
                <span className="kin-ellis__empty-mark">
                  <EllisOrb size={32} />
                </span>
                <p className="kin-ellis__empty-title">Ask Kin</p>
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
