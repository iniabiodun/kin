"use client";

import { useEffect, useId, useImperativeHandle, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode, type Ref, type RefObject } from "react";
import { PassageQuote } from "@/components/editor/PassageQuote";

/*
 * Comment Thread – one comment with its replies, including an assistant that reports what it did, in a single
 * self-contained file. Assistant replies can fold open to show the details; replying shows a thinking state
 * while an async answer comes back. The styles are injected below, so no extra files are needed.
 */

export type ThreadAuthor = { name: string; avatar?: ReactNode | string; assistant?: boolean };

export type ThreadMessage = {
  id: string;
  author: ThreadAuthor;
  createdAt: Date | number;
  text: string;
  /** Assistant replies: a short status line that folds open to show these details */
  status?: string;
  details?: string[];
  /** Kin addition: the reply arrived as a stream, so its words resolve in one by one */
  streamed?: boolean;
  /** Kin addition: a quiet line under the text, e.g. "Cut off, not saved" */
  note?: string;
  /** Kin addition: keeps the same element when a streaming reply is replaced by its saved version */
  renderKey?: string;
  /** Kin addition: highlighted draft passage this message refers to */
  quote?: string;
};

/** Kin addition: handed to onReply so a reply can arrive as a stream */
export type ReplyStream = { append: (delta: string) => void };

const STREAM_ID = "kin-streaming-reply";

/** Words resolve through a soft cross-blur (transitions.dev 30). Only words that are new animate. */
function StreamText({ text, holdLast }: { text: string; holdLast?: boolean }) {
  const seen = useRef(0);
  let tokens = text.split(/(\s+)/);
  // The last word may still be arriving: show it once whitespace follows it
  if (holdLast && tokens.length && !/\s$/.test(text)) {
    const lastWord = tokens.map((t, i) => (/^\s+$/.test(t) || t === "" ? -1 : i)).reduce((a, b) => Math.max(a, b), -1);
    if (lastWord >= 0) tokens = tokens.slice(0, lastWord);
  }
  const from = seen.current;
  let w = -1;
  const out = tokens.map((t, i) => {
    if (!t || /^\s+$/.test(t)) return t;
    w += 1;
    const delay = Math.max(0, w - from) * 60;
    return (
      <span key={i} className="t-stream-w" style={w >= from ? ({ animationDelay: `${delay}ms` } as CSSProperties) : { animation: "none" }}>
        {t}
      </span>
    );
  });
  useEffect(() => {
    seen.current = w + 1;
  });
  return <>{out}</>;
}

export type CommentThreadProps = {
  title?: string;
  messages: ThreadMessage[];
  currentUser: ThreadAuthor;
  /** The assistant that answers – used for the thinking state */
  assistant?: ThreadAuthor;
  /**
   * Called with every new reply. Return a message (or a promise of one) to let the assistant answer;
   * return nothing to just post the reply.
   */
  onReply?: (
    text: string,
    stream: ReplyStream,
    meta?: { quote?: string },
  ) => ThreadMessage | Promise<ThreadMessage | void> | void;
  onClose?: () => void;
  className?: string;
  /** Kin addition: composer placeholder. Defaults to "Reply, or ask @<assistant>…" or "Add comment…" */
  placeholder?: string;
  /** Kin addition: lets the parent send a message from outside, e.g. a starter prompt */
  ref?: Ref<CommentThreadHandle>;
  /** Kin addition: pending highlighted passage shown as a dismissible chip above the composer */
  passage?: string | null;
  /** Kin addition: clear the pending passage chip */
  onPassageClear?: () => void;
};

/** Kin addition: imperative controls for CommentThread */
export type CommentThreadHandle = {
  /** Sends text as if it were typed into the composer; ignored while the assistant is thinking */
  send: (text: string, quote?: string) => void;
  /** Puts text in the composer without sending it */
  setDraft: (text: string) => void;
  /** Moves focus to the composer */
  focus: () => void;
};

function ago(time: number, now: number) {
  const s = Math.max(0, Math.round((now - time) / 1000));
  if (s < 45) return "just now";
  const m = Math.round(s / 60);
  if (m < 60) return `${m}min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h}h ago`;
  const d = Math.round(h / 24);
  if (d < 30) return `${d}d ago`;
  return d < 365 ? `${Math.round(d / 30)}mo ago` : `${Math.round(d / 365)}y ago`;
}

// 1284 → "1,284"
const count = new Intl.NumberFormat("en");

/** Two initials from whole letters – skips emoji and stray spaces, so "🦊 Fox" gives "F" */
const initials = (name: string) =>
  name
    .split(/\s+/)
    .map((w) => Array.from(w).find((c) => /[\p{L}\p{N}]/u.test(c)))
    .filter(Boolean)
    .slice(0, 2)
    .join("")
    .toUpperCase();

export function CommentThread({
  title = "Comment",
  messages: initial,
  currentUser,
  assistant,
  onReply,
  onClose,
  className,
  placeholder,
  ref,
  passage = null,
  onPassageClear,
}: CommentThreadProps) {
  const [messages, setMessages] = useState(initial);
  // Assistant replies that are there from the start come in a beat after the comment above them
  const [firstIds] = useState(() => new Set(initial.filter((m) => m.author.assistant).map((m) => m.id)));
  // Kin change: messages present when the thread opens stay still; only messages that arrive later animate in
  const settledIdsRef = useRef(new Set(initial.map((m) => m.id)));
  const [, forceUpdate] = useState(0);
  const [open, setOpen] = useState<Set<string>>(new Set());
  const [draft, setDraft] = useState("");
  const [thinking, setThinking] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const listRef = useRef<HTMLDivElement>(null);
  const morphRef = useSmoothHeight(listRef);
  const passageRef = useRef(passage);
  passageRef.current = passage;

  // Track whether we've ever been populated to detect hydration from empty
  const wasEmptyRef = useRef(initial.length === 0);

  // Sync internal messages state when the `initial` prop changes (e.g. async hydration)
  useEffect(() => {
    if (initial.length === 0) return;

    setMessages((prev) => {
      const incomingIds = new Set(initial.map((m) => m.id));
      const wasEmpty = wasEmptyRef.current;

      // Filter local messages: keep streaming replies and optimistic sends not yet in incoming
      const localToKeep = prev.filter((m) => {
        // Always keep the streaming reply if present
        if (m.id === STREAM_ID) return true;
        // Keep local optimistic messages (m-...) not yet in incoming
        if (m.id.startsWith("m-") && !incomingIds.has(m.id)) {
          // But check for duplicates by text/author similarity around the same time
          const isDuplicate = initial.some(
            (inc) =>
              inc.text === m.text &&
              inc.author.name === m.author.name &&
              Math.abs(+inc.createdAt - +m.createdAt) < 60_000,
          );
          return !isDuplicate;
        }
        // Don't keep anything else that's already in incoming
        return false;
      });

      // Merge incoming with local-to-keep
      const merged = [...initial, ...localToKeep];
      merged.sort((a, b) => +a.createdAt - +b.createdAt);

      // If hydrating from empty to populated, mark all incoming as settled (no stagger animation)
      if (wasEmpty) {
        for (const m of initial) {
          settledIdsRef.current.add(m.id);
        }
        wasEmptyRef.current = false;
        forceUpdate((n) => n + 1);
      }

      return merged;
    });

    // Scroll to bottom instantly when hydrating
    if (wasEmptyRef.current === false && listRef.current) {
      // Use requestAnimationFrame to ensure DOM has updated
      requestAnimationFrame(() => {
        listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: "instant" });
      });
    }
  }, [initial]);

  // For backward compatibility, expose settledIds as a set for rendering
  const settledIds = settledIdsRef.current;

  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(t);
  }, []);

  // Follow the conversation as it grows. Kin change: not on first render, so a thread opens at its
  // start with the first message's name row fully visible instead of scrolled under the top edge.
  const followedOnce = useRef(false);
  useEffect(() => {
    if (!followedOnce.current) {
      followedOnce.current = true;
      return;
    }
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: "smooth" });
  }, [messages.length, thinking]);
  // While a reply streams in, keep following it unless the reader scrolled up
  const streamingText = messages.find((m) => m.id === STREAM_ID)?.text;
  useEffect(() => {
    const list = listRef.current;
    if (!list || streamingText === undefined) return;
    if (list.scrollHeight - list.scrollTop - list.clientHeight < 120) list.scrollTo({ top: list.scrollHeight });
  }, [streamingText]);

  const send = async (override?: string, quoteOverride?: string) => {
    const text = (override ?? draft).trim();
    if (!text || thinking) return;
    const quote = (quoteOverride ?? passageRef.current)?.trim() || undefined;
    setDraft("");
    if (quote) onPassageClear?.();
    setNow(Date.now());
    lockHeight(true);
    setMessages((m) => [...m, { id: `m-${Date.now()}`, author: currentUser, createdAt: Date.now(), text, quote }]);
    // Streamed replies: the first words replace the thinking state, later words add to the same message
    const stream: ReplyStream = {
      append: (delta) => {
        if (!delta) return;
        setThinking(false);
        setMessages((m) => {
          const at = m.findIndex((x) => x.id === STREAM_ID);
          if (at === -1 && assistant) {
            return [...m, { id: STREAM_ID, author: assistant, createdAt: Date.now(), text: delta, streamed: true }];
          }
          if (at === -1) return m;
          const next = m.slice();
          next[at] = { ...next[at], text: next[at].text + delta };
          return next;
        });
      },
    };
    const answer = onReply?.(text, stream, quote ? { quote } : undefined);
    if (!answer) return;
    setThinking(true);
    try {
      const reply = await answer;
      if (reply) {
        setMessages((m) => {
          const at = m.findIndex((x) => x.id === STREAM_ID);
          if (at === -1) return [...m, { ...reply, createdAt: Date.now() }];
          const next = m.slice();
          next[at] = { ...reply, createdAt: Date.now(), streamed: true, renderKey: STREAM_ID };
          return next;
        });
      } else {
        // No final reply: a half-built streaming message would otherwise stay marked as live
        setMessages((m) => m.map((x) => (x.id === STREAM_ID ? { ...x, id: `${STREAM_ID}-${Date.now()}` } : x)));
      }
    } finally {
      setThinking(false);
      setNow(Date.now());
    }
  };

  // Always call the latest send, so the handle sees the current thinking state and callbacks
  const sendRef = useRef(send);
  sendRef.current = send;
  useImperativeHandle(ref, () => ({
    send: (text: string, quote?: string) => {
      void sendRef.current(text, quote);
    },
    setDraft: (text: string) => setDraft(text),
    focus: () => listRef.current?.closest(".ui-ct")?.querySelector<HTMLInputElement>(".ui-ct__input")?.focus(),
  }));

  // New messages keep the card at its height and the conversation scrolls up; folding details lets it grow again
  const lockHeight = (on: boolean) => {
    const list = listRef.current;
    if (list) list.style.maxHeight = on ? `${list.offsetHeight}px` : "";
  };

  const toggle = (id: string) => {
    lockHeight(false);
    setOpen((o) => {
      const next = new Set(o);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  return (
    <>
      <style href="ui-comment-thread" precedence="default">
        {css}
      </style>
      <section className={["ui-ct", className].filter(Boolean).join(" ")} aria-label={title}>
        <header className="ui-ct__head">
          <h3 className="ui-ct__title" title={title} dir="auto">
            {title}
          </h3>
          <span className="ui-ct__count">
            {count.format(messages.length)} {messages.length === 1 ? "message" : "messages"}
          </span>
          {onClose && (
            <button type="button" className="ui-ct__icon-btn" aria-label="Close comment" onClick={onClose}>
              <Icon d="m4 4 8 8M12 4l-8 8" />
            </button>
          )}
        </header>

        <div className="ui-ct__card ui-ct__morph" ref={morphRef}>
        <div className="ui-ct__scroll" ref={listRef} aria-live="polite">
          {messages.map((m) => {
            const isOpen = open.has(m.id);
            const command = /^\/edit\b/i.test(m.text.trim());
            return (
              <article key={m.renderKey ?? m.id} className="ui-ct__msg" data-delayed={firstIds.has(m.id) || undefined} data-settled={settledIds.has(m.id) || undefined}>
                <div className="ui-ct__meta">
                  <Avatar author={m.author} />
                  <span className="ui-ct__name" title={m.author.name} dir="auto">
                    {m.author.name}
                  </span>
                  <time className="ui-ct__time" dateTime={new Date(m.createdAt).toISOString()}>
                    {ago(+m.createdAt, now)}
                  </time>
                </div>
                {m.quote && (
                  <PassageQuote className="ui-ct__quote" dir="auto">
                    {m.quote}
                  </PassageQuote>
                )}
                {m.text && (
                  <p className="ui-ct__text" dir="auto">
                    {command ? (
                      <>
                        <span className="ui-ct__command">/Edit</span> {m.text.trim().replace(/^\/edit\s*/i, "")}
                      </>
                    ) : m.streamed ? (
                      <StreamText text={m.text} holdLast={m.id === STREAM_ID} />
                    ) : (
                      m.text
                    )}
                  </p>
                )}
                {m.note && <p className="ui-ct__note">{m.note}</p>}
                {m.status && (
                  <div className="ui-ct__status">
                    <button
                      type="button"
                      className="ui-ct__status-btn"
                      aria-expanded={isOpen}
                      disabled={!m.details?.length}
                      onClick={() => toggle(m.id)}
                    >
                      <span className="ui-ct__check">
                        <Icon d="m4 8.3 2.6 2.6L12 5.4" size={12} />
                      </span>
                      <span className="ui-ct__status-text" title={m.status} dir="auto">
                        {m.status}
                      </span>
                      {!!m.details?.length && (
                        <span className="ui-ct__chevron">
                          <Icon d="m4.5 6.25 3.5 3.5 3.5-3.5" size={14} />
                        </span>
                      )}
                    </button>
                    {!!m.details?.length && (
                      <div className="ui-ct__details" data-open={isOpen || undefined} inert={!isOpen}>
                        <ul>
                          {m.details.map((d, i) => (
                            <li key={i} dir="auto" style={{ "--i": i } as CSSProperties}>
                              {d}
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>
                )}
              </article>
            );
          })}
          {thinking && assistant && (
            <article className="ui-ct__msg" aria-label={`${assistant.name} is thinking`}>
              <div className="ui-ct__meta">
                <Avatar author={assistant} />
                <span className="ui-ct__name">{assistant.name}</span>
              </div>
              <p className="ui-ct__thinking"><span className="t-shimmer" data-text="Thinking…">Thinking…</span></p>
            </article>
          )}
        </div>
        </div>

        {passage && (
          <PassageQuote
            variant="chip"
            className="ui-ct__passage"
            onClear={onPassageClear}
          >
            {passage}
          </PassageQuote>
        )}
        <form
          className="ui-ct__composer"
          onSubmit={(e) => {
            e.preventDefault();
            send();
          }}
        >
          <input
            className="ui-ct__input"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder={placeholder ?? (assistant ? `Reply, or ask @${assistant.name}…` : "Add comment…")}
            aria-label="Reply"
          />
          <button type="submit" className="ui-ct__send" aria-label="Send reply" disabled={!draft.trim() || thinking}>
            <Icon d="M8 13V3M3.5 7.5 8 3l4.5 4.5" size={14} />
          </button>
        </form>
      </section>
    </>
  );
}

function Avatar({ author }: { author: ThreadAuthor }) {
  // A picture that fails to load falls back to the initials
  const [failed, setFailed] = useState(false);
  if (author.avatar && typeof author.avatar !== "string") return <span className="ui-ct__avatar">{author.avatar}</span>;
  if (typeof author.avatar === "string" && !failed) {
    return <img className="ui-ct__avatar" src={author.avatar} alt="" width={24} height={24} loading="lazy" onError={() => setFailed(true)} />;
  }
  return (
    <span className="ui-ct__avatar ui-ct__avatar--initials" aria-hidden="true">
      {initials(author.name)}
    </span>
  );
}

/** A simple assistant mark: a full circle with a blue-to-violet gradient – pass your own logo as `avatar` instead */
export function AssistantMark() {
  const id = useId();
  return (
    <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true">
      <defs>
        <linearGradient id={`${id}-fill`} x1="3" y1="3" x2="21" y2="21" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#5b9dff" />
          <stop offset="0.5" stopColor="#2f6bff" />
          <stop offset="1" stopColor="#8b5cf6" />
        </linearGradient>
      </defs>
      <circle cx="12" cy="12" r="12" fill={`url(#${id}-fill)`} />
    </svg>
  );
}

const Icon = ({ d, size = 16 }: { d: string; size?: number }) => (
  <svg viewBox="0 0 16 16" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d={d} />
  </svg>
);

/**
 * Lets a box glide to the height of its content instead of jumping: the outer box follows the inner one
 * with a height transition whenever the content grows or shrinks.
 */
function useSmoothHeight(inner: RefObject<HTMLElement | null>) {
  const outer = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const o = outer.current;
    const i = inner.current;
    if (!o || !i) return;
    const sync = () => {
      o.style.height = `${i.offsetHeight}px`;
    };
    sync();
    const ro = new ResizeObserver(sync);
    ro.observe(i);
    // Transitions switch on after the first measurement, so the first render doesn't animate
    const frame = requestAnimationFrame(() => o.setAttribute("data-smooth", ""));
    return () => {
      ro.disconnect();
      cancelAnimationFrame(frame);
    };
  }, [inner]);
  return outer;
}

/* ---------- Styles ---------- */

const css = /* css */ `
.ui-ct {
  --ui-ct-tray: var(--aui-subtle, #f0f0f0);
  --ui-ct-card: var(--aui-surface, #ffffff);
  --ui-ct-ink: var(--aui-ink, #171717);
  --ui-ct-text: var(--aui-ink, #404040);
  --ui-ct-muted: var(--aui-muted, #8f8f8f);
  --ui-ct-accent: var(--aui-blue, #4fb0fe);
  --ui-ct-focus: var(--aui-focus, rgba(0, 96, 226, 0.7));
  --ui-ct-ok: var(--aui-success, #1e8a4f);
  --ui-ct-accent-text: var(--aui-blue, #4fb0fe);
  --ui-ct-border: var(--aui-border, #e5e5e5);
  --ui-ct-shadow: 0 1px 2px rgba(0, 0, 0, 0.06);
  --ui-ct-hover: var(--aui-subtle, rgba(0, 0, 0, 0.05));
  --ui-ct-row-hover: var(--aui-subtle, #f5f5f5);
  --ui-ct-initials: #eef7ff;
  --ui-ct-dot: #d4d4d4;
  --ui-ct-subtle: var(--aui-placeholder, #a3a3a3);
  --ui-ct-avatar-ring: rgba(0, 0, 0, 0.06);
  --ui-ct-ease: var(--aui-ease, cubic-bezier(0.22, 1, 0.36, 1));
  box-sizing: border-box;
  width: 100%;
  max-width: 420px;
  /* Like the Chat Composer: a gray tray with heading and reply field, the white card sits on top of it */
  background: var(--ui-ct-tray);
  /* The gray tray frames the white card on every side */
  padding: 6px;
  border-radius: calc(var(--aui-radius-lg, 16px) + 6px);
  font-family: var(--aui-font, "Inter", ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif);
  color: var(--ui-ct-ink);
  -webkit-font-smoothing: antialiased;
}
.ui-ct *, .ui-ct *::before, .ui-ct *::after { box-sizing: border-box; }
.ui-ct button { margin: 0; font: inherit; color: inherit; cursor: pointer; }
.ui-ct button:focus-visible { outline: 2px solid var(--ui-ct-focus); outline-offset: 2px; }

.ui-ct__head {
  display: flex;
  align-items: center;
  gap: 10px;
  min-height: 46px;
  padding: 6px 10px 6px 18px;
}
/* A long title takes two lines at most – the count and close stay in place */
.ui-ct__title { display: -webkit-box; min-width: 0; overflow: hidden; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow-wrap: anywhere; margin: 0; font-size: 15px; font-weight: 500; line-height: 22px; }
.ui-ct__count { flex: none; margin-right: auto; white-space: nowrap; font-size: 12.5px; color: var(--ui-ct-muted); }
.ui-ct__icon-btn {
  display: grid;
  place-items: center;
  width: 28px;
  height: 28px;
  padding: 0;
  border: 0;
  border-radius: calc(var(--aui-radius-sm, 7px) + 1px);
  background: transparent;
  color: var(--ui-ct-muted) !important;
  transition: background-color 140ms ease, color 140ms ease;
}
.ui-ct__icon-btn:hover { background: var(--ui-ct-hover); color: var(--ui-ct-ink) !important; }

.ui-ct__card {
  background: var(--ui-ct-card);
  border: 1px solid var(--ui-ct-border);
  border-radius: var(--aui-radius-lg, 16px);
  box-shadow: var(--ui-ct-shadow);
}
.ui-ct__scroll {
  display: grid;
  gap: 18px;
  align-content: start;
  min-height: var(--ui-ct-min-height, 0px);
  max-height: var(--ui-ct-max-height, 340px);
  padding: 16px 18px 18px;
  overflow-y: auto;
  scrollbar-width: thin;
}
/* Each message builds up piece by piece: name row, text, status – the assistant's first reply a beat later */
.ui-ct__msg { --ui-ct-d: 0ms; min-width: 0; }
.ui-ct__msg[data-delayed] { --ui-ct-d: 700ms; }
.ui-ct__msg > * { animation: ui-ct-in 420ms var(--ui-ct-ease) both; animation-delay: var(--ui-ct-d); }
.ui-ct__msg > :nth-child(2) { animation-delay: calc(var(--ui-ct-d) + 80ms); }
.ui-ct__msg > :nth-child(3) { animation-delay: calc(var(--ui-ct-d) + 160ms); }
.ui-ct__meta { display: flex; align-items: center; gap: 9px; min-width: 0; }
.ui-ct__avatar {
  display: grid;
  place-items: center;
  flex: none;
  width: 24px;
  height: 24px;
  border-radius: 50%;
  object-fit: cover;
  overflow: hidden;
}
img.ui-ct__avatar { box-shadow: 0 0 0 1px var(--ui-ct-avatar-ring); }
.ui-ct__avatar svg { width: 100%; height: 100%; }
.ui-ct__avatar--initials { background: var(--ui-ct-initials); font-size: 9px; font-weight: 600; color: var(--ui-ct-accent-text); }
.ui-ct__name { min-width: 0; overflow: hidden; font-size: 14px; font-weight: 500; line-height: 20px; white-space: nowrap; text-overflow: ellipsis; }
.ui-ct__time { flex: none; margin-left: auto; white-space: nowrap; font-size: 12.5px; color: var(--ui-ct-muted); font-variant-numeric: tabular-nums; }
.ui-ct__text { margin: 8px 0 0; font-size: 14px; line-height: 21px; overflow-wrap: anywhere; white-space: pre-line; text-align: start; color: var(--ui-ct-text); }
.ui-ct__quote { margin: 8px 0 0; }
.ui-ct__quote .kin-passage__text {
  display: -webkit-box;
  -webkit-line-clamp: 4;
  -webkit-box-orient: vertical;
  overflow: hidden;
}
.ui-ct__passage { margin: 0 6px 2px; }
.ui-ct__passage .kin-passage__text {
  display: -webkit-box;
  -webkit-line-clamp: 3;
  -webkit-box-orient: vertical;
  overflow: hidden;
}
.ui-ct__command { color: var(--ui-ct-muted); }

.ui-ct__status { margin-top: 8px; }
.ui-ct__status-btn {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  max-width: 100%;
  height: 26px;
  padding: 0 6px 0 8px;
  border: 0;
  border-radius: calc(var(--aui-radius-sm, 7px) + 1px);
  background: transparent;
  font-size: 14px !important;
  transition: background-color 140ms ease;
}
/* The global button reset sets margin: 0 – shift the row so the check icon sits centered under the avatars */
.ui-ct .ui-ct__status-btn { margin-left: -4px; }
.ui-ct__status-btn:hover:not(:disabled) { background: var(--ui-ct-row-hover); }
.ui-ct__status-btn:disabled { cursor: default; }
.ui-ct__status-text { min-width: 0; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
.ui-ct__check, .ui-ct__chevron { flex: none; }
.ui-ct__check {
  display: grid;
  place-items: center;
  width: 16px;
  height: 16px;
  border-radius: 50%;
  background: var(--ui-ct-ok);
  color: #fff;
}
.ui-ct__chevron { display: grid; color: var(--ui-ct-muted); transition: transform 260ms var(--ui-ct-ease); }
.ui-ct__status-btn[aria-expanded="true"] .ui-ct__chevron { transform: rotate(180deg); }
.ui-ct__details {
  display: grid;
  grid-template-rows: 0fr;
  transition: grid-template-rows 320ms var(--ui-ct-ease);
}
.ui-ct__details[data-open] { grid-template-rows: 1fr; }
.ui-ct__details ul {
  min-height: 0;
  overflow: hidden;
  margin: 0;
  padding: 0 0 0 28px;
  list-style: none;
}
.ui-ct__details li {
  position: relative;
  margin-top: 6px;
  font-size: 13px;
  line-height: 19px;
  overflow-wrap: anywhere;
  text-align: start;
  color: var(--ui-ct-muted);
  /* Closing: lines fade out quickly while the box folds */
  opacity: 0;
  transform: translateY(-4px);
  transition: opacity 160ms ease, transform 220ms var(--ui-ct-ease);
}
/* Opening: lines come in one after another */
.ui-ct__details[data-open] li {
  opacity: 1;
  transform: none;
  transition-duration: 320ms, 420ms;
  transition-delay: calc(60ms + var(--i, 0) * 60ms);
}
/* Tree lines instead of dots: each line gets its own corner – down on the axis of the check icon, then a rounded turn right */
.ui-ct__details li:first-child { margin-top: 5px; }
.ui-ct__details li::before {
  content: "";
  position: absolute;
  left: -16.625px;
  top: -3px;
  width: 10.5px;
  height: 13px;
  border-left: 1.25px solid var(--ui-ct-dot);
  border-bottom: 1.25px solid var(--ui-ct-dot);
  border-bottom-left-radius: 5px;
}
/* The first branch starts with a small gap under the check icon */
.ui-ct__details li:first-child::before {
  top: -5px;
  height: 15px;
}

.ui-ct__thinking {
  display: inline-block;
  margin: 8px 0 0;
  font-size: 14px;
  background: linear-gradient(90deg, var(--ui-ct-subtle) 0%, var(--ui-ct-subtle) 35%, rgba(255, 255, 255, 0.9) 50%, var(--ui-ct-subtle) 65%, var(--ui-ct-subtle) 100%);
  background-size: 300% 100%;
  -webkit-background-clip: text;
  background-clip: text;
  -webkit-text-fill-color: transparent;
  animation: ui-ct-shine 1.6s linear infinite;
}

.ui-ct__composer {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 9px 9px 9px 18px;
}
.ui-ct__input {
  flex: 1;
  min-width: 0;
  height: 32px;
  border: 0;
  outline: none;
  background: transparent;
  font: inherit;
  font-size: 14px;
  color: var(--ui-ct-ink);
}
.ui-ct__input::placeholder { color: var(--ui-ct-subtle); }
.ui-ct__send {
  display: grid;
  place-items: center;
  flex: none;
  width: 30px;
  height: 30px;
  padding: 0;
  border: 0;
  border-radius: 50%;
  background: linear-gradient(#323137, #201e25);
  box-shadow: 0 0 0 1px #0d0d0d, 0 2px 4px rgba(0, 0, 0, 0.1);
  color: #fff !important;
  transition: opacity 160ms ease, transform 160ms ease;
}
.ui-ct__send:disabled { opacity: 0.3; cursor: default; }
.ui-ct__send:not(:disabled):active { transform: scale(0.94); }

@keyframes ui-ct-in { from { opacity: 0; transform: translateY(4px); } }
@keyframes ui-ct-shine { from { background-position: 100% 0; } to { background-position: 0% 0; } }
@media (prefers-reduced-motion: reduce) {
  .ui-ct__msg > *, .ui-ct__thinking { animation: none; }
  .ui-ct__details, .ui-ct__details li, .ui-ct__chevron { transition: none; }
}

/* Height changes glide instead of jumping */
.ui-ct__morph { overflow: hidden; }
.ui-ct__morph[data-smooth] { transition: height 380ms var(--aui-ease, cubic-bezier(0.22, 1, 0.36, 1)); }
@media (prefers-reduced-motion: reduce) { .ui-ct__morph[data-smooth] { transition: none; } }


/* Text fields: no focus box while typing – also against global :focus-visible rules of the host page */
.ui-ct input:not([type="checkbox"]):not([type="radio"]):focus-visible,
.ui-ct textarea:focus-visible,
.ui-ct [contenteditable]:focus-visible { outline: none; }
/* Dark mode: follows a .dark class or data-theme="dark" on any ancestor, e.g. <html> */
:where(.dark, [data-theme="dark"]) .ui-ct {
  --ui-ct-focus: var(--aui-focus, rgba(77, 141, 255, 0.8));
  --ui-ct-tray: var(--aui-subtle, #161618);
  --ui-ct-card: var(--aui-surface, #232326);
  --ui-ct-ink: var(--aui-ink, #ededed);
  --ui-ct-text: var(--aui-ink, #c4c4c4);
  --ui-ct-muted: var(--aui-muted, #8f8f8f);
  --ui-ct-ok: #1e8a4f;
  --ui-ct-accent-text: var(--aui-info, #4fb0fe);
  --ui-ct-border: var(--aui-border, rgba(255, 255, 255, 0.08));
  --ui-ct-shadow: 0 1px 2px rgba(0, 0, 0, 0.4);
  --ui-ct-hover: var(--aui-subtle, rgba(255, 255, 255, 0.06));
  --ui-ct-row-hover: var(--aui-subtle, rgba(255, 255, 255, 0.06));
  --ui-ct-initials: color-mix(in srgb, var(--aui-blue, #4fb0fe) 16%, transparent);
  --ui-ct-dot: rgba(255, 255, 255, 0.14);
  --ui-ct-subtle: var(--aui-placeholder, #6b6b70);
  --ui-ct-avatar-ring: rgba(255, 255, 255, 0.08);
}
:where(.dark, [data-theme="dark"]) .ui-ct__send {
  background: linear-gradient(#f4f4f5, #e4e4e7);
  box-shadow: 0 0 0 1px rgba(0, 0, 0, 0.6), 0 2px 4px rgba(0, 0, 0, 0.35), inset 0 1px 0 #ffffff;
  color: #121213 !important;
}
`;
