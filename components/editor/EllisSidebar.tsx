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
  | { status: 'unavailable'; reason?: string; isKeyError?: boolean }
  | { status: 'waiting' }
  | { status: 'timeout' };

const CUT_NOTE = 'Kin was cut off here. This reply was not saved. — K.';

const KIN = { name: 'Kin', assistant: true, avatar: <EllisOrb /> };
const INI = { name: 'Ini' };

const STARTERS = [
  'Suggest a headline',
  'What is the argument here?',
  'Tighten the opening',
  'What is missing?',
];

function formatErrorReply(reason: string): string {
  return `${reason} Your message is saved. — K.`;
}

const WAITING_FOR_KIN = 'Waiting for Kin…';
const TIMEOUT_REPLY = 'Your message is saved. Kin will reply when ready—refresh to check. — K.';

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
  const fromBot = m.role === 'assistant' || m.role === 'ellis-bot';
  const authorName = fromBot ? (m.author || 'Kin') : 'Ini';
  const isKin = fromBot && (!m.author || m.author === 'Kin');
  
  return {
    id: m.id,
    author: fromBot 
      ? (isKin ? KIN : { name: authorName, assistant: true, avatar: <EllisOrb /> })
      : INI,
    createdAt: new Date(m.createdAt),
    // Only add "— K." signoff for Kin messages, not other bots like Claude or Kit
    text: fromBot && isKin ? withKinSignoff(m.content) : m.content,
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
  const [threadMessages, setThreadMessages] = useState<ThreadMessage[]>(() => messages.map(toThread));
  const [started, setStarted] = useState(messages.length > 0);
  const [count, setCount] = useState(messages.length);
  const [orbState, setOrbState] = useState<OrbState>('idle');
  const sentTimer = useRef<number | null>(null);
  const threadRef = useRef<HTMLDivElement>(null);
  const thread = useRef<CommentThreadHandle>(null);
  const [cardBox, setCardBox] = useState<{ top: number; height: number } | null>(null);
  
  const prevMessagesLength = useRef(messages.length);
  const hasScrolledInitially = useRef(false);
  const userScrolledUp = useRef(false);
  const wasEmptyRef = useRef(messages.length === 0);
  
  useEffect(() => {
    setThreadMessages(prev => {
      const incoming = messages.map(toThread);
      if (incoming.length === 0) return prev;
      
      const incomingIds = new Set(incoming.map(m => m.id));
      const localToKeep = prev.filter(m => !incomingIds.has(m.id) && !m.id.startsWith('error-') && !m.id.startsWith('cut-') && !m.id.startsWith('timeout-') && !m.id.startsWith('waiting-'));
      const merged = [...incoming, ...localToKeep];
      merged.sort((a, b) => {
        const aTime = a.createdAt instanceof Date ? a.createdAt.getTime() : Number(a.createdAt);
        const bTime = b.createdAt instanceof Date ? b.createdAt.getTime() : Number(b.createdAt);
        return aTime - bTime;
      });
      
      return merged;
    });
    
    if (messages.length > 0) {
      setStarted(true);
      setCount(messages.length);
    }
  }, [messages]);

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
      setCount(c => c + 1);
      setOrbState('thinking');
      userScrolledUp.current = false;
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
        setCount(c => c + 1);
        cues.reply();
        setOrbState('sent');
        if (sentTimer.current) window.clearTimeout(sentTimer.current);
        sentTimer.current = window.setTimeout(() => setOrbState('idle'), 900);
        return toThread(result.message);
      }
      if (result.status === 'waiting') {
        // The UI shows "Waiting for Kin…" while polling; no final message yet
        return { id: `waiting-${Date.now()}`, author: KIN, createdAt: Date.now(), text: WAITING_FOR_KIN };
      }
      if (result.status === 'timeout') {
        setOrbState('idle');
        return { id: `timeout-${Date.now()}`, author: KIN, createdAt: Date.now(), text: TIMEOUT_REPLY };
      }
      cues.unavailable();
      setOrbState('idle');
      if (result.status === 'cut') {
        return { id: `cut-${Date.now()}`, author: KIN, createdAt: Date.now(), text: result.partial, note: CUT_NOTE };
      }
      // Show actual error reason
      const errorText = formatErrorReply(result.reason || 'Something went wrong.');
      return { id: `error-${Date.now()}`, author: KIN, createdAt: Date.now(), text: errorText };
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

  const scrollToBottom = useCallback((behavior: ScrollBehavior = 'smooth') => {
    const scrollEl = threadRef.current?.querySelector<HTMLElement>('.ui-ct__scroll');
    if (scrollEl) {
      scrollEl.scrollTo({ top: scrollEl.scrollHeight, behavior });
    }
  }, []);

  const isNearBottom = useCallback(() => {
    const scrollEl = threadRef.current?.querySelector<HTMLElement>('.ui-ct__scroll');
    if (!scrollEl) return true;
    return scrollEl.scrollHeight - scrollEl.scrollTop - scrollEl.clientHeight < 100;
  }, []);

  useEffect(() => {
    const scrollEl = threadRef.current?.querySelector<HTMLElement>('.ui-ct__scroll');
    if (!scrollEl) return;
    
    const handleScroll = () => {
      userScrolledUp.current = !isNearBottom();
    };
    
    scrollEl.addEventListener('scroll', handleScroll, { passive: true });
    return () => scrollEl.removeEventListener('scroll', handleScroll);
  }, [isNearBottom]);

  useEffect(() => {
    if (tab !== 'ellis') return;
    
    const wasEmpty = wasEmptyRef.current;
    const isNowPopulated = messages.length > 0;
    
    if (wasEmpty && isNowPopulated) {
      wasEmptyRef.current = false;
      hasScrolledInitially.current = false;
    }
    
    if (!hasScrolledInitially.current) {
      const t = window.setTimeout(() => {
        scrollToBottom('instant');
        hasScrolledInitially.current = true;
      }, 50);
      return () => window.clearTimeout(t);
    }
    
    userScrolledUp.current = false;
    scrollToBottom('smooth');
  }, [tab, scrollToBottom, messages.length]);

  useEffect(() => {
    if (tab !== 'ellis') return;
    
    const newLength = messages.length;
    const prevLength = prevMessagesLength.current;
    
    if (newLength > prevLength) {
      if (!userScrolledUp.current) {
        const t = window.setTimeout(() => scrollToBottom('smooth'), 100);
        prevMessagesLength.current = newLength;
        return () => window.clearTimeout(t);
      }
    }
    
    prevMessagesLength.current = newLength;
  }, [messages.length, tab, scrollToBottom]);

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

      <div className="kin-ellis__materials" hidden={tab !== 'materials'}>
        {materials}
      </div>

      <div className="kin-ellis__notes" hidden={tab !== 'notes'}>
        {(edits.length > 0 || notes.length > 0 || applied.length > 0) ? (
          <div className="kin-ellis__suggestions kin-ellis__suggestions--page">
            {edits.map(s => {
              const authorName = s.author || 'Kin';
              const label = s.content 
                ? `${authorName} · ${s.content}` 
                : `Suggested by ${authorName} — ${authorName.charAt(0)}.`;
              return (
                <InlineDiff
                  key={s.id}
                  className="kin-ellis__diff"
                  label={label}
                  original={s.selectedText ?? ''}
                  suggested={s.suggestedText ?? ''}
                  onDone={finalText => markApplied(s.id, s.content || 'Suggested edit', s.selectedText ?? '', finalText)}
                />
              );
            })}
            {applied.map(a => (
              <SavedRow key={a.id} title="Edit applied to your draft" detail={a.label} />
            ))}
            {notes.map(s => {
              const authorName = s.author || 'Kin';
              const isOtherBot = authorName !== 'Kin';
              return (
                <article key={s.id} className="kin-note">
                  {isOtherBot && (
                    <div className="kin-note__author">
                      <span className="kin-note__author-name">{authorName}</span>
                      <span className="kin-note__author-badge">Bot</span>
                    </div>
                  )}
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
              );
            })}
          </div>
        ) : (
          <EmptyState
            className="kin-ellis__notes-empty"
            bare
            tall
            title="No open notes"
            text="When Kin leaves margin notes or suggested edits, they land here — leaving the chat free to think."
          />
        )}
      </div>

      <div className="kin-ellis__body" hidden={tab !== 'ellis'}>
          <div className="kin-ellis__thread" ref={threadRef}>
            <CommentThread
              ref={thread}
              placeholder="Ask Kin…"
              title="Kin"
              messages={threadMessages}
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
                <p className="kin-ellis__empty-title">Think it through with Kin</p>
                <p className="kin-ellis__empty-text">Kin reads this draft and asks good questions. Start with one of these, or ask your own.</p>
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
