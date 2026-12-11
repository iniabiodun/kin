"use client";

import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type FocusEvent, type KeyboardEvent, type ReactNode } from "react";

/*
 * Collaboration Stream – what agents actually say to each other, in a single self-contained file.
 * A quiet transcript on a gray tray: the tabs and the composer sit on the tray, the messages in a white card.
 *   · every agent has its own small pixel mark in its own color – it twinkles while the agent writes, like Thinking
 *     State, and "Writing…" shimmers
 *   · a quote shows what a message answers, a gray field who it's for; a handoff or a question for you is tagged
 *   · files and tool results are chips – a click opens them in a preview window over the stream
 *   · click a message and the rest fades while a card opens under it with what's behind it; pick an agent on top and
 *     only what it says and hears stays
 *   · with onSend, a composer sits under the stream: "@" names agents – typed, or picked from the @ button –, Reply answers a question for you
 *   · live runs: the stream follows the newest message unless you've scrolled up
 * The styles are injected below, so no extra files are needed.
 */

export type StreamKind = "ask" | "reply" | "handoff" | "share" | "question" | "spawn";

export type StreamAgent = {
  id: string;
  name: string;
  /** The model – shown in the agent's tooltip */
  model?: string;
  /** A small mark instead of its pixel mark, e.g. the model maker's logo */
  avatar?: ReactNode;
};

export type StreamAttachment = {
  label: string;
  /** Picks its icon – left out, it's told from the label: "…/" is a folder, ".csv" a table, any other extension a file */
  kind?: "file" | "folder" | "table" | "tool" | "link";
  /** What its preview window shows – a table as CSV, a folder's entries one per line ("…/" for a folder), anything else as text */
  preview?: string;
  /** A short line under its name in the preview, like "4 rows" or "2 KB" */
  meta?: string;
};

export type StreamMessage = {
  id: string;
  /** Who speaks – an agent's id, or "you" */
  from: string;
  /** Who it's for – one agent, several, "all" or "you" */
  to: string | string[];
  kind: StreamKind;
  text: string;
  /** When, already formatted – e.g. "14:02" or "2m ago" */
  at?: string;
  /** The message it answers – shown as a quote, a click on it jumps there */
  replyTo?: string;
  /** Still being written – "writing" shimmers and the sender's mark twinkles */
  typing?: boolean;
  attachments?: StreamAttachment[];
  /** What opens under the message when it's clicked: a few facts, and what it used or points to */
  details?: StreamDetails;
};

export type StreamDetails = {
  /** Short facts in a row, e.g. { label: "Model", value: "Opus 5.5" }, tokens, cost, time */
  facts?: { label: string; value: ReactNode }[];
  /** What it used or points to – tools, pages, files – each with an optional logo */
  items?: { label: string; detail?: string; icon?: ReactNode }[];
};

export type CollaborationStreamProps = {
  agents: StreamAgent[];
  /** The messages in the order they were sent – a "spawn" message shows as a quiet line */
  messages: StreamMessage[];
  /** What the run is about – shown muted next to the title */
  task?: string;
  /** The run is still going – the stream follows new messages */
  live?: boolean;
  /** Controlled id of the picked message – its details open, the rest fades */
  selected?: string | null;
  onSelectedChange?: (id: string | null) => void;
  /** Controlled id of the agent whose messages are picked out */
  focusAgent?: string | null;
  onFocusAgentChange?: (id: string | null) => void;
  /** The stream scrolls past this height (px) – with a composer it is the stream's fixed height, so the composer never moves */
  maxHeight?: number;
  /** Write into the stream. With it, a composer sits under the stream – "@" names the agents it's for, and a question
   *  for you can be answered right from its message */
  onSend?: (message: { text: string; to: string[]; replyTo?: string }) => void;
  /** The composer's placeholder */
  placeholder?: string;
  /** Companies or products whose name gets its logo in the text, e.g. { Notion: <NotionLogo />, Stripe: <StripeLogo /> } */
  logos?: Record<string, ReactNode>;
  title?: string;
  className?: string;
};

/* ---------- Helpers ---------- */

const YOU = "you";
const reduced = () => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const toList = (to: string | string[]) => (Array.isArray(to) ? to : [to]);
/** Twinkle order of a pixel mark – a diagonal wave, as in Thinking State */
const WAVE = [0, 120, 240, 120, 240, 360, 240, 360, 480];
/** Each agent's own pixel mark: a 3×3 pattern, mirrored left to right, from its id – never fewer than five squares */
const pattern = (id: string) => {
  let h = 0;
  for (const c of id) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  for (let k = 0; k < 64; k++) {
    const bits = (h >> (k % 26)) & 63;
    const cells = [0, 1, 2].flatMap((r) => {
      const a = (bits >> (r * 2)) & 1;
      const b = (bits >> (r * 2 + 1)) & 1;
      return [a, b, a];
    });
    if (cells.filter(Boolean).length >= 5) return cells;
    h = (h * 1103515245 + 12345) >>> 0;
  }
  return [1, 0, 1, 0, 1, 0, 1, 0, 1];
};
const FULL = [1, 1, 1, 1, 1, 1, 1, 1, 1];
/** Recipients shown by name – more become "+N" */
const MAX_TO = 3;
/** A long file name keeps its start and its end, so its extension stays */
const middle = (label: string, max = 40) => {
  if (label.length <= max) return label;
  const tail = Math.min(16, Math.floor(max / 2.5));
  return `${label.slice(0, max - tail - 1).trimEnd()}…${label.slice(-tail)}`;
};
/** Each agent's color, in the order they're given – the clean style's accents, a step quieter */
const COLORS = ["rgba(0, 96, 226, 0.78)", "rgba(166, 81, 240, 0.85)", "rgba(20, 179, 240, 0.8)", "rgba(242, 138, 46, 0.82)", "rgba(95, 200, 138, 0.8)", "rgba(238, 62, 158, 0.78)"];

/* ---------- Attachment icons: two grays, like the folder in Agent Checkpoints – drawn for affectUI ---------- */

const FolderIcon = () => (
  <svg width="12" height="12" viewBox="0 0 12 12" fill="none" aria-hidden="true">
    <path d="M1.4 3.1c0-.72.58-1.3 1.3-1.3h1.72c.38 0 .73.19.94.5l.6.9h3.34c.72 0 1.3.58 1.3 1.3V6H1.4Z" fill="currentColor" />
    <path d="M1 6.95C.86 6.3 1.36 5.7 2.02 5.7h7.96c.66 0 1.16.6 1.02 1.25l-.5 2.4a1.3 1.3 0 0 1-1.27 1.05H2.77A1.3 1.3 0 0 1 1.5 9.35Z" fill="currentColor" opacity="0.45" />
  </svg>
);
/** A page in the lighter gray, its folded corner and two lines in the darker one */
const FileIcon = () => (
  <svg width="12" height="12" viewBox="0 0 12 12" fill="none" aria-hidden="true">
    <path d="M3.3 1h3.9L10 3.8v6.4c0 .72-.58 1.3-1.3 1.3H3.3c-.72 0-1.3-.58-1.3-1.3V2.3C2 1.58 2.58 1 3.3 1Z" fill="currentColor" opacity="0.45" />
    <path d="M7.2 1v1.8c0 .55.45 1 1 1H10Z" fill="currentColor" />
    <path d="M4 6.6h4M4 8.6h2.6" stroke="currentColor" strokeWidth="1.1" strokeLinecap="round" />
  </svg>
);
/** A page with a small table on it: four cells in the darker gray */
const TableIcon = () => (
  <svg width="12" height="12" viewBox="0 0 12 12" fill="none" aria-hidden="true">
    <path d="M3.3 1h3.9L10 3.8v6.4c0 .72-.58 1.3-1.3 1.3H3.3c-.72 0-1.3-.58-1.3-1.3V2.3C2 1.58 2.58 1 3.3 1Z" fill="currentColor" opacity="0.45" />
    <path d="M7.2 1v1.8c0 .55.45 1 1 1H10Z" fill="currentColor" />
    <rect x="3.4" y="5.6" width="2.3" height="1.6" rx="0.4" fill="currentColor" />
    <rect x="6.3" y="5.6" width="2.3" height="1.6" rx="0.4" fill="currentColor" />
    <rect x="3.4" y="7.8" width="2.3" height="1.6" rx="0.4" fill="currentColor" />
    <rect x="6.3" y="7.8" width="2.3" height="1.6" rx="0.4" fill="currentColor" />
  </svg>
);
/** Two links of a chain, the back one lighter */
const LinkIcon = () => (
  <svg width="12" height="12" viewBox="0 0 12 12" fill="none" aria-hidden="true">
    <path d="M5.2 7.6 4.4 8.4a1.9 1.9 0 0 1-2.7-2.7l1.6-1.6a1.9 1.9 0 0 1 2.7 0" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" opacity="0.5" />
    <path d="M6.8 4.4l.8-.8a1.9 1.9 0 0 1 2.7 2.7L8.7 7.9a1.9 1.9 0 0 1-2.7 0" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
  </svg>
);
/** A tool: two angle brackets, the slash between them lighter */
const ToolIcon = () => (
  <svg width="12" height="12" viewBox="0 0 12 12" fill="none" aria-hidden="true">
    <path d="M3.8 3.6 1.6 6l2.2 2.4M8.2 3.6 10.4 6 8.2 8.4" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" />
    <path d="M6.9 2.8 5.1 9.2" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" opacity="0.5" />
  </svg>
);
/** What an attachment's window shows: a table, a folder's entries, or its text */
function Preview({ a }: { a: StreamAttachment }) {
  const kind = kindOf(a);
  if (!a.preview) return <p className="ui-crs__window-empty">No preview for {a.label}</p>;
  if (kind === "table") {
    const [head, ...rows] = a.preview
      .trim()
      .split("\n")
      .map((r) => r.split(","));
    return (
      <table className="ui-crs__sheet">
        <thead>
          <tr>
            {head.map((c, i) => (
              <th key={i}>{c}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i}>
              {r.map((c, k) => (
                <td key={k}>{c}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    );
  }
  if (kind === "folder")
    return (
      <ul className="ui-crs__tree">
        {a.preview
          .trim()
          .split("\n")
          .map((line, i) => {
            const Icon = /\/$/.test(line) ? FolderIcon : FileIcon;
            return (
              <li key={i}>
                <Icon />
                {line}
              </li>
            );
          })}
      </ul>
    );
  // Markdown: its headings read as headings, not as "#"
  if (/\.md$/i.test(a.label))
    return (
      <div className="ui-crs__doc">
        {a.preview
          .trim()
          .split("\n")
          .filter((line, i, all) => line || !/^#/.test(all[i - 1] ?? ""))
          .map((line, i) => {
            const h = /^#{1,3}\s+(.*)$/.exec(line);
            return h ? (
              <p key={i} className="ui-crs__doc-h">
                {h[1]}
              </p>
            ) : (
              <p key={i}>{line || "\u00a0"}</p>
            );
          })}
      </div>
    );
  return (
    <pre className="ui-crs__doc" data-code={/\.(tsx?|jsx?|json|css|py)$/i.test(a.label) || kind === "tool" ? "" : undefined}>
      {a.preview.trim()}
    </pre>
  );
}

const kindOf = (a: StreamAttachment) => a.kind ?? (/\/$/.test(a.label) ? "folder" : /\.(csv|tsv|xlsx?)$/i.test(a.label) ? "table" : "file");
const ATTACH = { file: FileIcon, folder: FolderIcon, table: TableIcon, tool: ToolIcon, link: LinkIcon } as const;

/* ---------- The component ---------- */

export function CollaborationStream({
  agents,
  messages,
  task,
  live = false,
  selected: selectedProp,
  onSelectedChange,
  focusAgent: focusProp,
  onFocusAgentChange,
  maxHeight = 520,
  logos,
  onSend,
  placeholder = "Message the agents – @ to name one",
  title = "Agent chat",
  className,
}: CollaborationStreamProps) {
  const byId = new Map<string, StreamAgent>([...agents.map((a) => [a.id, a] as const), [YOU, { id: YOU, name: "You" }]]);
  const nameOf = (id: string) => (id === "all" ? "everyone" : (byId.get(id)?.name ?? id));
  // An agent's mark: its logo if it has one, else its own pixel pattern – you are a full square
  const Mark = ({ id, busy }: { id: string; busy?: boolean }) => {
    const a = byId.get(id);
    if (a?.avatar)
      return (
        <span className="ui-crs__logo" data-busy={busy ? "" : undefined} aria-hidden="true">
          {a.avatar}
        </span>
      );
    const cells = id === YOU ? FULL : pattern(id);
    const index = agents.findIndex((x) => x.id === id);
    return (
      <span
        className="ui-crs__mark"
        data-busy={busy ? "" : undefined}
        data-you={id === YOU ? "" : undefined}
        style={{ "--ui-crs-c": index < 0 ? undefined : COLORS[index % COLORS.length] } as CSSProperties}
        aria-hidden="true"
      >
        {cells.map((on, i) => (
          <i key={i} data-on={on ? "" : undefined} style={{ animationDelay: `${WAVE[i]}ms` }} />
        ))}
      </span>
    );
  };

  // A company named in a message gets its logo, on a small white square, right before its name
  const names = Object.keys(logos ?? {}).sort((a, b) => b.length - a.length);
  const escape = (n: string) => n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const nameRe = names.length ? new RegExp(`\\b(${names.map(escape).join("|")})\\b`, "g") : null;
  const withLogos = (text: string): ReactNode => {
    if (!nameRe || !logos) return text;
    const parts = text.split(nameRe);
    return parts.map((part, k) =>
      k % 2 ? (
        <span key={k} className="ui-crs__co">
          <span className="ui-crs__co-logo" aria-hidden="true">
            {logos[part]}
          </span>
          {part}
        </span>
      ) : (
        part
      ),
    );
  };

  /* ---------- Picking a message or an agent – controlled or not ---------- */

  const [innerSel, setInnerSel] = useState<string | null>(null);
  const selected = selectedProp === undefined ? innerSel : selectedProp;
  const setSelected = (id: string | null) => {
    setInnerSel(id);
    onSelectedChange?.(id);
  };
  const [innerFocus, setInnerFocus] = useState<string | null>(null);
  const focusAgent = focusProp === undefined ? innerFocus : focusProp;
  const setFocusAgent = (id: string | null) => {
    setInnerFocus(id);
    onFocusAgentChange?.(id);
  };

  // A picked message stands alone – everything else fades back, its details open under it
  const byMsg = new Map(messages.map((m) => [m.id, m]));
  const picked = selected && byMsg.has(selected) ? selected : null;
  const involves = (m: StreamMessage, id: string) => m.from === id || toList(m.to).includes(id) || (toList(m.to).includes("all") && m.from !== id);
  const keeps = (m: StreamMessage) => (picked ? m.id === picked : focusAgent ? involves(m, focusAgent) : true);
  const picking = !!picked || !!focusAgent;

  /* ---------- Following the newest message ---------- */

  const scrollRef = useRef<HTMLDivElement>(null);
  const [atEnd, setAtEnd] = useState(true);
  const [missed, setMissed] = useState(0);
  const lastCount = useRef(messages.length);
  useLayoutEffect(() => {
    const el = scrollRef.current;
    const added = messages.length - lastCount.current;
    lastCount.current = messages.length;
    if (!el) return;
    if (atEnd) el.scrollTo({ top: el.scrollHeight, behavior: reduced() || added <= 0 ? "auto" : "smooth" });
    else if (added > 0) setMissed((n) => n + added);
  }, [messages.length, messages.at(-1)?.typing]); // eslint-disable-line react-hooks/exhaustive-deps
  const onScroll = () => {
    const el = scrollRef.current;
    if (!el) return;
    const end = el.scrollHeight - el.scrollTop - el.clientHeight < 24;
    setAtEnd(end);
    if (end) setMissed(0);
  };
  const toEnd = () => {
    const el = scrollRef.current;
    el?.scrollTo({ top: el.scrollHeight, behavior: reduced() ? "auto" : "smooth" });
    setMissed(0);
  };

  /* ---------- Keyboard: the stream is one tab stop, arrows move between messages ---------- */

  const rowEls = useRef(new Map<string, HTMLDivElement>());
  const [active, setActive] = useState<string | null>(null);
  const activeId = active && byMsg.has(active) ? active : messages.at(-1)?.id;
  const onRowKey = (e: KeyboardEvent<HTMLDivElement>, i: number) => {
    const to = e.key === "ArrowDown" ? i + 1 : e.key === "ArrowUp" ? i - 1 : e.key === "Home" ? 0 : e.key === "End" ? messages.length - 1 : -2;
    if (to !== -2) {
      e.preventDefault();
      const m = messages[Math.max(0, Math.min(messages.length - 1, to))];
      setActive(m.id);
      rowEls.current.get(m.id)?.focus();
      return;
    }
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      const id = messages[i].id;
      setFocusAgent(null);
      setSelected(selected === id ? null : id);
    }
    if (e.key === "Escape" && picking) {
      e.preventDefault();
      setSelected(null);
      setFocusAgent(null);
    }
  };

  // A quoted message: scroll to it and let it light up for a moment
  const [flash, setFlash] = useState<string | null>(null);
  const jumpTo = (id: string) => {
    const el = rowEls.current.get(id);
    if (!el) return;
    el.scrollIntoView({ block: "nearest", behavior: reduced() ? "auto" : "smooth" });
    setActive(id);
    setFlash(id);
    window.setTimeout(() => setFlash((f) => (f === id ? null : f)), 1400);
  };

  // Messages that come in while you watch fade up; the first picture comes in at once
  const seen = useRef(new Set<string>());
  const mounted = useRef(false);
  const fresh = new Set(mounted.current ? messages.filter((m) => !seen.current.has(m.id)).map((m) => m.id) : []);
  useLayoutEffect(() => {
    mounted.current = true;
    for (const m of messages) seen.current.add(m.id);
  });
  // A click anywhere but the picked message and its card lets it go; a click outside the stream also lets go of the agent
  const rootRef = useRef<HTMLDivElement>(null);

  /* ---------- An attachment opens in a preview window over the stream; Esc or × hands focus back ---------- */
  const previewRef = useRef<HTMLDivElement>(null);
  const opener = useRef<HTMLElement | null>(null);
  const [preview, setPreview] = useState<{ a: StreamAttachment; m: StreamMessage } | null>(null);
  const openPreview = (a: StreamAttachment, m: StreamMessage, el: HTMLElement) => {
    opener.current = el;
    setPreview({ a, m });
  };
  const closePreview = () => {
    setPreview(null);
    opener.current?.focus({ preventScroll: true });
  };
  useEffect(() => {
    if (preview) previewRef.current?.querySelector<HTMLElement>(".ui-crs__preview-close")?.focus({ preventScroll: true });
  }, [preview]);
  useEffect(() => {
    if (!picking) return;
    const away = (e: PointerEvent) => {
      const t = e.target as Node;
      if (previewRef.current?.contains(t)) return;
      if (picked && !rowEls.current.get(picked)?.contains(t)) setSelected(null);
      if (rootRef.current && !rootRef.current.contains(t)) setFocusAgent(null);
    };
    document.addEventListener("pointerdown", away);
    return () => document.removeEventListener("pointerdown", away);
  });

  /* ---------- Tabs: a single stop – arrows move between them; a fade at an edge says there are more ---------- */
  const tabsRef = useRef<HTMLDivElement>(null);
  const [tabStop, setTabStop] = useState<string | null>(null);
  const [tabsMore, setTabsMore] = useState("");
  const readTabs = () => {
    const el = tabsRef.current;
    if (!el) return;
    const start = el.scrollLeft > 1;
    const end = el.scrollLeft + el.clientWidth < el.scrollWidth - 1;
    setTabsMore(start && end ? "both" : start ? "start" : end ? "end" : "");
  };
  useEffect(() => {
    const el = tabsRef.current;
    if (!el) return;
    readTabs();
    const ro = new ResizeObserver(readTabs);
    ro.observe(el);
    return () => ro.disconnect();
  });
  const onTabsKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const tabs = [...(tabsRef.current?.querySelectorAll<HTMLButtonElement>(".ui-crs__tab") ?? [])];
    const i = tabs.indexOf(document.activeElement as HTMLButtonElement);
    const rtl = tabsRef.current && getComputedStyle(tabsRef.current).direction === "rtl";
    const next =
      e.key === "Home" ? 0 : e.key === "End" ? tabs.length - 1 : e.key === (rtl ? "ArrowLeft" : "ArrowRight") ? i + 1 : e.key === (rtl ? "ArrowRight" : "ArrowLeft") ? i - 1 : null;
    if (next === null || i < 0) return;
    e.preventDefault();
    const t = tabs[Math.max(0, Math.min(tabs.length - 1, next))];
    t.focus();
    t.scrollIntoView({ block: "nearest", inline: "nearest" });
  };

  // A question for you stays open until you answer it
  const answered = new Set(messages.filter((m) => m.from === YOU && m.replyTo).map((m) => m.replyTo));
  const needsYou = (m: StreamMessage) => m.kind === "question" && !m.typing && toList(m.to).includes(YOU) && !answered.has(m.id);

  /* ---------- The composer: "@" names agents, a reply answers one message ---------- */

  const fieldRef = useRef<HTMLTextAreaElement>(null);
  const [draft, setDraft] = useState("");
  const [reply, setReply] = useState<StreamMessage | null>(null);
  const [query, setQuery] = useState<string | null>(null);
  // The @ button opens the agents without typing anything – an @ only lands in the text once one is picked
  const [pick, setPick] = useState(false);
  const [hit, setHit] = useState(0);
  const replyTo = (m: StreamMessage) => {
    setReply(m);
    setSelected(null);
    requestAnimationFrame(() => fieldRef.current?.focus());
  };
  // The word being typed after "@", if any – it filters the agents in the menu
  const readQuery = (el: HTMLTextAreaElement) => {
    const before = el.value.slice(0, el.selectionStart ?? el.value.length);
    const q = /(?:^|\s)@([^\s@]*)$/.exec(before);
    setQuery(q ? q[1] : null);
    setHit(0);
  };
  const hits = pick ? agents.slice(0, 6) : query === null ? [] : agents.filter((a) => a.name.toLowerCase().includes(query.toLowerCase())).slice(0, 6);
  const menu = (pick || query !== null) && hits.length > 0;
  const mention = (a: StreamAgent) => {
    const el = fieldRef.current;
    if (!el) return;
    const at = el.selectionStart ?? draft.length;
    const typed = draft.slice(0, at);
    // From the button: the name goes in at the caret; typed: it completes the word after "@"
    const before = pick ? `${typed}${typed && !/\s$/.test(typed) ? " " : ""}@${a.name} ` : typed.replace(/@([^\s@]*)$/, `@${a.name} `);
    const next = before + draft.slice(at);
    setDraft(next);
    setQuery(null);
    setPick(false);
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(before.length, before.length);
    });
  };
  // Who it goes to: every agent named with @ – longest names first, so "Code" doesn't steal "Coder" – or the one answered
  const named = [...agents].sort((a, b) => b.name.length - a.name.length).filter((a) => draft.toLowerCase().includes(`@${a.name.toLowerCase()}`));
  const targets = [...new Set([...(reply ? [reply.from] : []), ...agents.filter((a) => named.includes(a)).map((a) => a.id)])].filter((id) => id !== YOU);
  const send = () => {
    const text = draft.trim();
    if (!text || !onSend) return;
    onSend({ text, to: targets.length ? targets : ["all"], replyTo: reply?.id });
    setDraft("");
    setReply(null);
    setQuery(null);
    setPick(false);
  };
  const onFieldKey = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (menu) {
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault();
        setHit((h) => (h + (e.key === "ArrowDown" ? 1 : hits.length - 1)) % hits.length);
        return;
      }
      if (e.key === "Enter" || e.key === "Tab") {
        e.preventDefault();
        mention(hits[hit]);
        return;
      }
      if (e.key === "Escape") {
        e.preventDefault();
        setQuery(null);
        setPick(false);
        return;
      }
    }
    if (e.key === "Escape" && reply) {
      e.preventDefault();
      setReply(null);
      return;
    }
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      send();
    }
  };

  // Who's in the stream, in the order they first speak – for the tabs on top
  const order: string[] = [];
  for (const m of messages) if (m.kind !== "spawn" && byId.has(m.from) && !order.includes(m.from)) order.push(m.from);

  return (
    <div ref={rootRef} className={["ui-crs", className].filter(Boolean).join(" ")} data-picking={picking ? "" : undefined}>
      <style href="ui-collaboration-stream" precedence="default">
        {css}
      </style>

      {/* On top only the agents, as quiet tabs – one picks out what it says and hears – and a small "Live" */}
      <div className="ui-crs__top">
        <div
          ref={tabsRef}
          className="ui-crs__tabs"
          role="toolbar"
          aria-label={task ? `${title}: ${task} – show messages of` : `${title} – show messages of`}
          data-more={tabsMore || undefined}
          onScroll={readTabs}
          onKeyDown={onTabsKey}
        >
          <button
            type="button"
            className="ui-crs__tab"
            aria-pressed={!focusAgent}
            tabIndex={tabStop === null ? 0 : -1}
            onFocus={() => setTabStop(null)}
            onClick={() => (setFocusAgent(null), setSelected(null))}
          >
            Everyone
          </button>
          {order.map((id) => (
            <button
              key={id}
              type="button"
              className="ui-crs__tab"
              aria-pressed={focusAgent === id}
              tabIndex={tabStop === id ? 0 : -1}
              onFocus={() => setTabStop(id)}
              title={byId.get(id)?.model ? `${nameOf(id)} · ${byId.get(id)?.model}` : nameOf(id)}
              onClick={() => {
                setSelected(null);
                setFocusAgent(focusAgent === id ? null : id);
              }}
            >
              <Mark id={id} />
              <span className="ui-crs__tab-name" dir="auto">
                {nameOf(id)}
              </span>
            </button>
          ))}
        </div>
        {live && (
          <span className="ui-crs__live">
            <span className="ui-crs__pulse" aria-hidden="true" />
            Live
          </span>
        )}
      </div>

      {/* The stream sits in a white card on the gray tray */}
      <div className="ui-crs__panel">
        <div ref={scrollRef} className="ui-crs__scroll" style={onSend ? { height: maxHeight } : { maxHeight }} onScroll={onScroll}>
          {messages.length === 0 ? (
            <p className="ui-crs__empty">{live ? "Waiting for the first message…" : "No messages in this run"}</p>
          ) : (
            <div className="ui-crs__stream" role="log" aria-label={title} aria-live={live ? "polite" : undefined}>
              {messages.map((m, i) => {
                const to = toList(m.to);
                const toText = to.includes("all") ? "everyone" : to.map(nameOf).join(", ");
                const prev = messages[i - 1];
                // A run of messages from the same sender to the same receiver shares one name line
                const same = !!prev && prev.kind !== "spawn" && m.kind !== "spawn" && prev.from === m.from && toList(prev.to).join() === to.join() && !prev.typing;
                const common = {
                  ref: (el: HTMLDivElement | null) => {
                    if (el) rowEls.current.set(m.id, el);
                    else rowEls.current.delete(m.id);
                  },
                  tabIndex: activeId === m.id ? 0 : -1,
                  "data-fresh": fresh.has(m.id) ? "" : undefined,
                  "data-kept": picking ? (keeps(m) ? "" : undefined) : undefined,
                  onFocus: (e: FocusEvent<HTMLDivElement>) => e.target === e.currentTarget && setActive(m.id),
                  onKeyDown: (e: KeyboardEvent<HTMLDivElement>) => onRowKey(e, i),
                  onClick: () => {
                    setActive(m.id);
                    setFocusAgent(null);
                    const opening = selected !== m.id;
                    setSelected(opening ? m.id : null);
                    // Its details card opens below – once it has grown, the stream scrolls just enough to show all of it
                    if (opening && m.details)
                      window.setTimeout(
                        () =>
                          rowEls.current
                            .get(m.id)
                            ?.querySelector(".ui-crs__more")
                            ?.scrollIntoView({ block: "nearest", behavior: reduced() ? "auto" : "smooth" }),
                        340,
                      );
                  },
                };
                if (m.kind === "spawn")
                  return (
                    <div key={m.id} {...common} className="ui-crs__system" aria-label={`${nameOf(m.from)} started ${toText}: ${m.text}`}>
                      <span className="ui-crs__system-text" dir="auto" title={m.text}>
                        {nameOf(m.from)} started <span className="ui-crs__system-name">{toText}</span>
                      </span>
                    </div>
                  );
                // The quote shows when what it answers isn't right above it – an answer to the last message needs none
                const quoted = m.replyTo && m.replyTo !== prev?.id ? byMsg.get(m.replyTo) : undefined;
                return (
                  <div
                    key={m.id}
                    {...common}
                    className="ui-crs__msg"
                    data-you={m.from === YOU ? "" : undefined}
                    data-flash={flash === m.id ? "" : undefined}
                    data-same={same ? "" : undefined}
                    data-typing={m.typing ? "" : undefined}
                    data-selected={selected === m.id ? "" : undefined}
                    aria-current={selected === m.id ? "true" : undefined}
                    aria-label={`${nameOf(m.from)} to ${toText}${m.at ? `, ${m.at}` : ""}: ${m.typing ? "writing…" : m.text}`}
                  >
                    <span className="ui-crs__side">{!same && <Mark id={m.from} busy={m.typing} />}</span>
                    <div className="ui-crs__body">
                      {!same && (
                        <div className="ui-crs__head">
                          <span className="ui-crs__from" dir="auto">
                            {nameOf(m.from)}
                          </span>
                          {/* Who it's for stays out of the bubble – the quote shows what it answers; a handoff says so */}
                          {m.kind === "handoff" && <span className="ui-crs__tag">Handoff</span>}
                          {needsYou(m) && <span className="ui-crs__needs">Needs you</span>}
                          {needsYou(m) && onSend && (
                            <button
                              type="button"
                              className="ui-crs__reply"
                              tabIndex={activeId === m.id ? 0 : -1}
                              aria-label={`Reply to ${nameOf(m.from)}`}
                              onPointerDown={(e) => e.stopPropagation()}
                              onClick={(e) => {
                                e.stopPropagation();
                                replyTo(m);
                              }}
                            >
                              Reply
                            </button>
                          )}
                          {m.at && !m.typing && <span className="ui-crs__at">{m.at}</span>}
                        </div>
                      )}
                      {/* What it answers, like a quoted reply: who said it and how it began – a click jumps there */}
                      {quoted && (
                        <button
                          type="button"
                          className="ui-crs__quote"
                          tabIndex={-1}
                          aria-label={`Replying to ${nameOf(quoted.from)}: ${quoted.text} – show it`}
                          onClick={(e) => {
                            e.stopPropagation();
                            jumpTo(quoted.id);
                          }}
                        >
                          <span className="ui-crs__quote-name" dir="auto">
                            {/* "to" when it answers the one it's for – the usual case */}
                            {to.includes(quoted.from) && <span className="ui-crs__quote-to">to</span>}
                            <Mark id={quoted.from} />
                            {nameOf(quoted.from)}
                          </span>
                          <span className="ui-crs__quote-text" dir="auto">
                            {quoted.text}
                          </span>
                        </button>
                      )}
                      {/* Nothing quoted: the same gray field says who it's for – just the name */}
                      {!quoted && !same && (
                        <span className="ui-crs__quote" data-only="">
                          <span className="ui-crs__quote-name" dir="auto">
                            <span className="ui-crs__quote-to">to</span>
                            {to.includes("all")
                              ? "Everyone"
                              : to.slice(0, to.length > MAX_TO ? MAX_TO - 1 : MAX_TO).map((t) => (
                                  <span key={t} className="ui-crs__quote-who">
                                    <Mark id={t} />
                                    {nameOf(t)}
                                  </span>
                                ))}
                            {/* More than fit: the rest as a count, every name in its tooltip */}
                            {!to.includes("all") && to.length > MAX_TO && (
                              <span className="ui-crs__quote-more" title={to.map(nameOf).join(", ")}>
                                +{to.length - MAX_TO + 1}
                              </span>
                            )}
                          </span>
                        </span>
                      )}
                      {m.typing ? (
                        <span className="ui-crs__shimmer" data-text="Writing…">
                          Writing…
                        </span>
                      ) : (
                        m.text && (
                          <p className="ui-crs__text" dir="auto">
                            {withLogos(m.text)}
                          </p>
                        )
                      )}
                      {!m.typing && m.attachments && m.attachments.length > 0 && (
                        <div className="ui-crs__files" dir="auto">
                          {m.attachments.map((a, k) => {
                            const Icon = ATTACH[kindOf(a)];
                            return (
                              <button
                                key={k}
                                type="button"
                                className="ui-crs__file"
                                title={a.label}
                                aria-label={`Open ${a.label}`}
                                aria-haspopup="dialog"
                                tabIndex={activeId === m.id ? 0 : -1}
                                onKeyDown={(e) => e.stopPropagation()}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  openPreview(a, m, e.currentTarget);
                                }}
                              >
                                <Icon />
                                <span className="ui-crs__file-name" dir="auto">
                                  {kindOf(a) === "link" || kindOf(a) === "tool" ? a.label : middle(a.label)}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>
                    {/* Picked: a card opens under the message, over the ones below it, with what's behind it */}
                    {m.details && (
                      <div className="ui-crs__more" data-open={selected === m.id ? "" : undefined} inert={selected === m.id ? undefined : true}>
                        <div className="ui-crs__card" onClick={(e) => e.stopPropagation()}>
                          {m.details.facts && m.details.facts.length > 0 && (
                            <dl className="ui-crs__facts">
                              {m.details.facts.map((f, k) => (
                                <div key={k}>
                                  <dt>{f.label}</dt>
                                  <dd>{f.value}</dd>
                                </div>
                              ))}
                            </dl>
                          )}
                          {m.details.items && m.details.items.length > 0 && (
                            <ul className="ui-crs__items">
                              {m.details.items.map((it, k) => (
                                <li key={k} className="ui-crs__item">
                                  <span className="ui-crs__tile" aria-hidden="true">
                                    {it.icon ?? <span className="ui-crs__tile-dot" />}
                                  </span>
                                  <span className="ui-crs__item-label" dir="auto" title={it.label}>
                                    {it.label}
                                  </span>
                                  {it.detail && (
                                    <span className="ui-crs__item-detail" dir="auto" title={it.detail}>
                                      {it.detail}
                                    </span>
                                  )}
                                </li>
                              ))}
                            </ul>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
        {missed > 0 && (
          <button type="button" className="ui-crs__new" onClick={toEnd}>
            {missed} new ↓
          </button>
        )}
      </div>

      {onSend && (
        <div className="ui-crs__composer">
          {/* "@" opens the agents to name, right above the field */}
          {menu && (
            <ul className="ui-crs__menu" role="listbox" aria-label="Agents">
              {hits.map((a, k) => (
                <li
                  key={a.id}
                  role="option"
                  aria-selected={k === hit}
                  className="ui-crs__option"
                  onPointerDown={(e) => {
                    e.preventDefault();
                    mention(a);
                  }}
                  onPointerEnter={() => setHit(k)}
                >
                  <Mark id={a.id} />
                  <span dir="auto">{a.name}</span>
                  {a.model && <span className="ui-crs__option-model">{a.model}</span>}
                </li>
              ))}
            </ul>
          )}
          <div className="ui-crs__write" onClick={() => fieldRef.current?.focus()}>
            {/* Answering a message: it shows as a quote, like in the stream – × lets it go */}
            {reply && (
              <div className="ui-crs__quote ui-crs__quote--draft">
                <span className="ui-crs__quote-name" dir="auto">
                  <span className="ui-crs__quote-to">to</span>
                  <Mark id={reply.from} />
                  {nameOf(reply.from)}
                  <button type="button" className="ui-crs__unreply" aria-label="Don't reply to this message" onClick={() => setReply(null)}>
                    ×
                  </button>
                </span>
                <span className="ui-crs__quote-text" dir="auto">
                  {reply.text}
                </span>
              </div>
            )}
            <textarea
              ref={fieldRef}
              className="ui-crs__field"
              rows={1}
              value={draft}
              placeholder={reply ? `Answer ${nameOf(reply.from)}…` : placeholder}
              aria-label="Message the agents"
              aria-autocomplete="list"
              aria-expanded={menu}
              onChange={(e) => {
                setDraft(e.target.value);
                setPick(false);
                readQuery(e.target);
              }}
              onBlur={() => setPick(false)}
              onSelect={(e) => readQuery(e.currentTarget)}
              onKeyDown={onFieldKey}
            />
            <div className="ui-crs__tools">
              <button
                type="button"
                className="ui-crs__at-btn"
                aria-label="Name an agent"
                aria-expanded={pick}
                // Keeps the caret in the field, so a second click finds the list open and closes it
                onPointerDown={(e) => e.preventDefault()}
                onClick={() => {
                  fieldRef.current?.focus();
                  setQuery(null);
                  setHit(0);
                  setPick((p) => !p);
                }}
              >
                @
              </button>
              {/* Who it goes to: the agents named with @, or the one you answer */}
              <span className="ui-crs__for">
                {targets.length ? (
                  <>
                    to{" "}
                    {targets.slice(0, targets.length > MAX_TO ? MAX_TO - 1 : MAX_TO).map((id) => (
                      <span key={id} className="ui-crs__for-who">
                        <Mark id={id} />
                        {nameOf(id)}
                      </span>
                    ))}
                    {targets.length > MAX_TO && (
                      <span className="ui-crs__for-more" title={targets.map(nameOf).join(", ")}>
                        +{targets.length - MAX_TO + 1}
                      </span>
                    )}
                  </>
                ) : (
                  "to everyone"
                )}
              </span>
              <button type="button" className="ui-crs__send" aria-label="Send" disabled={!draft.trim()} onClick={send}>
                <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
                  <path d="M12 5.5V19" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
                  <path d="M18 11C18 11 13.5811 5.00001 12 5C10.4188 4.99999 6 11 6 11" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </button>
            </div>
          </div>
        </div>
      )}

      {preview && (
        <div
          className="ui-crs__preview"
          onPointerDown={(e) => {
            if (e.target === e.currentTarget) closePreview();
          }}
        >
          <div
            ref={previewRef}
            className="ui-crs__window"
            role="dialog"
            aria-modal="true"
            aria-label={preview.a.label}
            onKeyDown={(e) => {
              if (e.key === "Escape") {
                e.preventDefault();
                e.stopPropagation();
                closePreview();
              } else if (e.key === "Tab") {
                // Focus stays in the window while it's open
                const els = [...(previewRef.current?.querySelectorAll<HTMLElement>("button, [tabindex='0']") ?? [])];
                const i = els.indexOf(document.activeElement as HTMLElement);
                if (e.shiftKey ? i <= 0 : i === els.length - 1) {
                  e.preventDefault();
                  els[e.shiftKey ? els.length - 1 : 0]?.focus();
                }
              }
            }}
          >
            <div className="ui-crs__window-head">
              <span className="ui-crs__window-icon">
                {(() => {
                  const Icon = ATTACH[kindOf(preview.a)];
                  return <Icon />;
                })()}
              </span>
              <span className="ui-crs__window-title">
                <span className="ui-crs__window-name" dir="auto">
                  {preview.a.label}
                </span>
                <span className="ui-crs__window-meta">
                  <Mark id={preview.m.from} />
                  {nameOf(preview.m.from)}
                  {preview.m.at && <> · {preview.m.at}</>}
                  {preview.a.meta && <> · {preview.a.meta}</>}
                </span>
              </span>
              <button type="button" className="ui-crs__preview-close" aria-label="Close preview" onClick={closePreview}>
                <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
                  <path d="M18 6L6 18M6 6L18 18" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
                </svg>
              </button>
            </div>
            <div className="ui-crs__window-body" tabIndex={0}>
              <Preview a={preview.a} />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

const css = /* css */ `
/* Colors and motion as variables – override them on .ui-crs */
.ui-crs {
  --ui-crs-tray: var(--aui-subtle, #f0f0f0);
  --ui-crs-card: var(--aui-surface, #ffffff);
  --ui-crs-bubble: #f5f5f5;
  --ui-crs-bubble-hover: #efefef;
  --ui-crs-strong: var(--aui-ink, #171717);
  --ui-crs-ink: var(--aui-ink, #171717);
  --ui-crs-text: var(--aui-muted, #5f5f5f);
  --ui-crs-muted: var(--aui-muted, #8a8a8a);
  --ui-crs-faint: var(--aui-placeholder, #b8b8b8);
  --ui-crs-pixel: #a8a8a8;
  --ui-crs-fill: var(--aui-subtle, #ebebeb);
  --ui-crs-well: rgba(0, 0, 0, 0.045);
  /* Your own messages: on the right, as light as the gray of a quote, with a hairline – they read apart from the agents' */
  --ui-crs-you: var(--aui-surface, #ffffff);
  --ui-crs-you-line: var(--aui-border, #e6e6e6);
  --ui-crs-line: var(--aui-border, #ececec);
  --ui-crs-scrim: rgba(240, 240, 240, 0.72);
  --ui-crs-accent: var(--aui-blue, #4fb0fe);
  --ui-crs-shadow: 0 0 0 1px var(--aui-border, #ececec), 0 1px 2px rgba(0, 0, 0, 0.04);
  --ui-crs-shadow-hover: 0 0 0 1px var(--aui-border-strong, #e2e2e2), 0 2px 6px -2px rgba(0, 0, 0, 0.1);
  /* A floating card: the same 1px line, a deeper soft shadow under it */
  --ui-crs-pop: 0 0 0 1px var(--aui-border, #e8e8e8), 0 12px 28px -10px rgba(0, 0, 0, 0.18), 0 1px 2px rgba(0, 0, 0, 0.05);
  --ui-crs-shine: rgba(255, 255, 255, 0.82);
  --ui-crs-solid: var(--aui-primary, #171717);
  --ui-crs-on-solid: var(--aui-on-primary, #ffffff);
  --ui-crs-wait-bg: #fff1e0;
  --ui-crs-wait-fg: var(--aui-warning, #b25e00);
  --ui-crs-focus: var(--aui-focus, rgba(0, 96, 226, 0.7));
  --ui-crs-ease: var(--aui-ease, cubic-bezier(0.22, 1, 0.36, 1));
  position: relative;
  box-sizing: border-box;
  width: 100%;
  padding: 4px;
  border-radius: calc(var(--aui-radius-lg, 16px) + 4px);
  background: var(--ui-crs-tray);
  container-type: inline-size;
  /* The gray tray: the tabs and the composer sit on it, the stream in a white card */
  font-family: var(--aui-font, "Inter", "InterVariable", ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif);
  font-size: 13.5px;
  letter-spacing: -0.006em;
  font-weight: 400;
  line-height: 20px;
  color: var(--ui-crs-ink);
  text-align: left;
  -webkit-font-smoothing: antialiased;
}
.ui-crs *, .ui-crs *::before, .ui-crs *::after { box-sizing: border-box; }
:where(.ui-crs) button { margin: 0; padding: 0; border: 0; background: none; font: inherit; color: inherit; text-align: inherit; cursor: pointer; -webkit-tap-highlight-color: transparent; }
.ui-crs button:focus-visible { outline: 2px solid var(--ui-crs-focus); outline-offset: 2px; }
.ui-crs p { margin: 0; }
.ui-crs svg { display: block; flex: none; }

/* ----- A quiet "Live" next to the tabs ----- */
.ui-crs__live { display: inline-flex; flex: none; align-items: center; gap: 6px; font-size: 12px; line-height: 16px; color: var(--ui-crs-muted); }
.ui-crs__pulse { width: 6px; height: 6px; border-radius: 50%; background: var(--ui-crs-accent); animation: ui-crs-pulse 1400ms ease-in-out infinite; }

/* ----- The agents as tabs: just words, the picked one darker ----- */
/* On the tray, above the card: the picked tab is a small white card of its own */
.ui-crs__top { display: flex; align-items: center; gap: 12px; min-width: 0; padding: 2px 12px 6px 2px; }
.ui-crs__tabs { display: flex; flex: 1; gap: 2px; min-width: 0; padding: 2px; overflow-x: auto; scrollbar-width: none; }
.ui-crs__tabs::-webkit-scrollbar { display: none; }
.ui-crs__tabs[data-more="end"] { -webkit-mask: linear-gradient(to right, #000 calc(100% - 32px), transparent); mask: linear-gradient(to right, #000 calc(100% - 32px), transparent); }
.ui-crs__tabs[data-more="start"] { -webkit-mask: linear-gradient(to right, transparent, #000 32px); mask: linear-gradient(to right, transparent, #000 32px); }
.ui-crs__tabs[data-more="both"] { -webkit-mask: linear-gradient(to right, transparent, #000 32px, #000 calc(100% - 32px), transparent); mask: linear-gradient(to right, transparent, #000 32px, #000 calc(100% - 32px), transparent); }
.ui-crs__tab-name { max-width: 160px; overflow: hidden; text-overflow: ellipsis; }
.ui-crs__tab { display: inline-flex; flex: none; align-items: center; gap: 7px; height: 28px; padding: 0 8px; border-radius: var(--aui-radius-sm, 7px); font-size: 12.5px; line-height: 16px; color: var(--ui-crs-muted); white-space: nowrap; transition: color 160ms ease, background-color 160ms ease; }
.ui-crs__tab:hover { color: var(--ui-crs-text); }
.ui-crs__tab[aria-pressed="true"] { background: var(--ui-crs-card); color: var(--ui-crs-ink); box-shadow: var(--ui-crs-shadow); }
.ui-crs .ui-crs__tab:focus-visible { outline-offset: -2px; }

/* ----- Marks: a 3×3 pixel pattern per agent, gray – blue and twinkling while it writes ----- */
.ui-crs__mark { display: grid; flex: none; grid-template-columns: repeat(3, 3px); grid-auto-rows: 3px; gap: 1.5px; place-content: center; width: 16px; height: 16px; }
/* Every agent in its own color; while it writes, a wave twinkles across its squares like Thinking State's mark */
.ui-crs__mark i { border-radius: 0.75px; background: var(--ui-crs-c, var(--ui-crs-pixel)); opacity: 0; transition: opacity 240ms ease; }
.ui-crs__mark i[data-on] { opacity: 1; }
.ui-crs__mark[data-you] i { background: var(--ui-crs-ink); }
.ui-crs__mark[data-busy] i { animation: ui-crs-pixel 1.2s ease-in-out infinite both; }
.ui-crs__mark[data-busy] i:not([data-on]) { opacity: 0.16; }
.ui-crs__logo { display: grid; flex: none; place-items: center; width: 16px; height: 16px; }
.ui-crs__logo > svg { width: 14px; height: 14px; }
.ui-crs__logo[data-busy] { animation: ui-crs-pulse 1200ms ease-in-out infinite; }

/* ----- The stream ----- */
/* The stream fades out at both ends – under the tabs and above what's below – instead of being cut; the first and
   last message sit clear of the fades */
.ui-crs__panel { position: relative; border-radius: var(--aui-radius-lg, 16px); background: var(--ui-crs-card); box-shadow: var(--aui-shadow-card, var(--ui-crs-shadow)); }
.ui-crs__scroll { padding: 0 12px; overflow-y: auto; overscroll-behavior: contain; scrollbar-width: thin; -webkit-mask: linear-gradient(transparent, #000 24px, #000 calc(100% - 24px), transparent); mask: linear-gradient(transparent, #000 24px, #000 calc(100% - 24px), transparent); }
.ui-crs__stream { display: grid; padding: 18px 0 20px; }
/* Picking a message or an agent: everything else fades back */
.ui-crs[data-picking] :is(.ui-crs__msg, .ui-crs__system):not([data-kept]) { opacity: 0.3; }

.ui-crs__msg { display: grid; grid-template-columns: 16px minmax(0, 1fr); column-gap: 10px; align-items: start; margin: 0 -8px; padding: 4px 8px; border-radius: 14px; outline: none; cursor: pointer; transition: opacity 240ms ease; }
/* Several from the same sender to the same receiver read as one: the next bubble sits close under the last */
/* Yours sit on the right in gray, without the mark – the agents' stay on the left */
.ui-crs__msg[data-you] { grid-template-columns: minmax(0, 1fr); }
.ui-crs__msg[data-you] > .ui-crs__side { display: none; }
.ui-crs__msg[data-you] .ui-crs__body { justify-self: end; background: var(--ui-crs-you); box-shadow: inset 0 0 0 1px var(--ui-crs-you-line); }
.ui-crs__msg[data-you]:hover .ui-crs__body, .ui-crs__msg[data-you][data-selected] .ui-crs__body { box-shadow: inset 0 0 0 1px var(--ui-crs-you-line); filter: brightness(0.985); }
.ui-crs__msg[data-same] { margin-top: -2px; }
/* Keyboard focus on a message: the ring sits around its bubble; on a quiet line, just inside the row */
.ui-crs .ui-crs__msg:focus-visible { outline: none; }
.ui-crs__msg:focus-visible .ui-crs__body { outline: 2px solid var(--ui-crs-focus); outline-offset: 2px; }
.ui-crs .ui-crs__system:focus-visible { outline: 2px solid var(--ui-crs-focus); outline-offset: -2px; }
/* Controls inside a bubble or a field: the ring sits just inside, so it isn't cut */
.ui-crs .ui-crs__quote:focus-visible { outline-offset: -2px; }
.ui-crs__window-body:focus-visible { outline: 2px solid var(--ui-crs-focus); outline-offset: -2px; }
.ui-crs__side { display: grid; height: 38px; place-items: center; }
/* The bubble: white with a hairline, so it reads as a message on any page */
.ui-crs__body { display: grid; grid-template-columns: minmax(0, 1fr); gap: 7px; justify-self: start; min-width: 0; max-width: min(100%, 560px); padding: 10px 12px 11px; border-radius: 12px; background: var(--ui-crs-bubble); transition: background-color 200ms ease, box-shadow 200ms ease; }
/* Gray bubbles on the white card, a shade darker under the pointer */
.ui-crs__msg:hover .ui-crs__body, .ui-crs__msg[data-selected] .ui-crs__body { background: var(--ui-crs-bubble-hover); }
/* Jumped to from a quote: it lights up for a moment */
.ui-crs__msg[data-flash] .ui-crs__body { animation: ui-crs-flash 1400ms ease both; }
/* A quoted reply: a gray bar, who said it, how it began */
.ui-crs__quote { display: grid; gap: 1px; min-width: 0; margin: 0; padding: 5px 10px 6px 8px; border-radius: 8px; background: var(--ui-crs-well); text-align: left; transition: background-color 140ms ease; }
.ui-crs__quote:not([data-only]):hover { background: var(--ui-crs-fill); }
.ui-crs__quote[data-only] { justify-self: start; padding: 4px 10px 4px 8px; }
.ui-crs__quote-to { margin-right: -1px; font-weight: 400; color: var(--ui-crs-muted); }
.ui-crs__quote-who { display: inline-flex; align-items: center; gap: 6px; }
.ui-crs__quote-who + .ui-crs__quote-to { margin-right: -1px; font-weight: 400; color: var(--ui-crs-muted); }
.ui-crs__quote-who { margin-left: 8px; }
.ui-crs__quote-who { min-width: 0; }
.ui-crs__quote-more, .ui-crs__for-more { flex: none; margin-left: 8px; color: var(--ui-crs-muted); font-variant-numeric: tabular-nums; }
.ui-crs__quote-name { display: flex; align-items: center; gap: 6px; min-width: 0; overflow: hidden; font-size: 11.5px; font-weight: 500; line-height: 16px; color: var(--ui-crs-text); white-space: nowrap; }
.ui-crs__quote-name .ui-crs__mark { transform: scale(0.8); margin: 0 -1px 0 -3.5px; }
.ui-crs__quote-text { overflow: hidden; font-size: 12px; line-height: 17px; color: var(--ui-crs-muted); white-space: nowrap; text-overflow: ellipsis; }
.ui-crs__head { display: flex; align-items: baseline; gap: 6px; min-width: 0; }
.ui-crs__from { flex: 0 1 auto; min-width: 0; overflow: hidden; font-weight: 500; color: var(--ui-crs-ink); white-space: nowrap; text-overflow: ellipsis; transition: color 160ms ease; }
.ui-crs__tag { flex: none; align-self: center; height: 18px; padding: 0 6px; border-radius: calc(var(--aui-radius-sm, 7px) - 2px); background: var(--ui-crs-fill); font-size: 11px; font-weight: 500; line-height: 18px; color: var(--ui-crs-text); }
.ui-crs__needs { flex: none; align-self: center; height: 18px; padding: 0 6px; border-radius: calc(var(--aui-radius-sm, 7px) - 2px); background: var(--ui-crs-wait-bg); font-size: 11px; font-weight: 500; line-height: 18px; color: var(--ui-crs-wait-fg); }
.ui-crs__at { flex: none; margin-left: auto; padding-left: 12px; font-size: 12px; line-height: 16px; color: var(--ui-crs-faint); font-variant-numeric: tabular-nums; }
.ui-crs__text { display: -webkit-box; overflow: hidden; overflow-wrap: anywhere; color: var(--ui-crs-text); -webkit-line-clamp: 3; -webkit-box-orient: vertical; transition: color 160ms ease; }
/* Hover: nothing fills – the words just darken a little */
.ui-crs__msg:hover .ui-crs__text, .ui-crs__msg[data-selected] .ui-crs__text { color: var(--ui-crs-ink); }
.ui-crs__msg[data-selected] .ui-crs__text { -webkit-line-clamp: unset; }
.ui-crs__files { display: flex; flex-wrap: wrap; gap: 6px; padding-top: 1px; font-size: 12px; line-height: 18px; color: var(--ui-crs-text); }
/* Attachments: soft gray chips – a click opens them */
.ui-crs__file { display: inline-flex; align-items: center; gap: 5px; min-width: 0; max-width: 100%; height: 24px; padding: 0 8px 0 7px; border-radius: var(--aui-radius-sm, 7px); background: var(--ui-crs-card); box-shadow: var(--ui-crs-shadow); transition: box-shadow 140ms ease, color 140ms ease; }
.ui-crs__file:hover { box-shadow: var(--ui-crs-shadow-hover); color: var(--ui-crs-ink); }
.ui-crs__file:active { transform: scale(0.98); }
.ui-crs__file > svg { flex: none; color: var(--ui-crs-muted); }

/* ----- The preview window: over the stream, with the stream dimmed behind it ----- */
.ui-crs__preview { position: absolute; inset: 0; z-index: 10; border-radius: inherit; display: grid; place-items: center; padding: 24px 16px; background: var(--ui-crs-scrim); animation: ui-crs-fade 180ms ease both; }
.ui-crs__window { display: grid; grid-template-rows: auto minmax(0, 1fr); width: min(100%, 560px); max-height: min(100%, 440px); overflow: hidden; border-radius: calc(var(--aui-radius-lg, 16px) - 2px); background: var(--ui-crs-card); box-shadow: var(--aui-shadow-popover, var(--ui-crs-pop)); animation: ui-crs-pop 260ms var(--ui-crs-ease) both; }
.ui-crs__window-head { display: flex; align-items: center; gap: 10px; padding: 12px 12px 12px 14px; box-shadow: 0 0.5px 0 var(--ui-crs-line); }
.ui-crs__window-icon { display: grid; flex: none; place-items: center; width: 28px; height: 28px; border-radius: 8px; background: var(--ui-crs-well); color: var(--ui-crs-muted); }
.ui-crs__window-icon svg { width: 14px; height: 14px; }
.ui-crs__window-title { display: grid; flex: 1; min-width: 0; }
.ui-crs__window-name { display: -webkit-box; overflow: hidden; font-weight: 500; color: var(--ui-crs-ink); overflow-wrap: anywhere; -webkit-line-clamp: 2; -webkit-box-orient: vertical; }
.ui-crs__window-meta { display: flex; align-items: center; gap: 5px; overflow: hidden; font-size: 12px; line-height: 16px; color: var(--ui-crs-muted); white-space: pre; }
.ui-crs__window-meta .ui-crs__mark { transform: scale(0.8); margin: 0 -1px 0 -2px; }
.ui-crs__preview-close { display: grid; flex: none; place-items: center; width: 28px; height: 28px; border-radius: calc(var(--aui-radius-sm, 7px) + 1px); color: var(--ui-crs-muted); transition: background-color 140ms ease, color 140ms ease; }
.ui-crs__preview-close:hover { background: var(--ui-crs-fill); color: var(--ui-crs-ink); }
.ui-crs__preview-close svg { width: 16px; height: 16px; }
.ui-crs__window-body { min-height: 0; overflow: auto; padding: 12px 14px 14px; outline: none; overscroll-behavior: contain; }
.ui-crs__window-empty { margin: 0; padding: 20px 0; color: var(--ui-crs-muted); text-align: center; }
.ui-crs__doc { margin: 0; font: inherit; color: var(--ui-crs-text); white-space: pre-wrap; overflow-wrap: anywhere; }
.ui-crs__doc p { margin: 0; }
.ui-crs__doc-h { margin-bottom: 4px !important; font-size: 14px; font-weight: 600; color: var(--ui-crs-ink); }
.ui-crs__doc[data-code] { font-family: var(--aui-font-mono, ui-monospace, "SF Mono", Menlo, monospace); font-size: 12px; line-height: 19px; }
.ui-crs__sheet { min-width: 100%; border-collapse: collapse; font-size: 12.5px; font-variant-numeric: tabular-nums; }
.ui-crs__sheet th { padding: 0 10px 6px 0; font-size: 11.5px; font-weight: 500; color: var(--ui-crs-muted); text-align: left; white-space: nowrap; }
.ui-crs__sheet td { padding: 7px 10px 7px 0; white-space: nowrap; color: var(--ui-crs-text); box-shadow: inset 0 0.5px 0 var(--ui-crs-line); }
.ui-crs__sheet td:first-child { font-weight: 500; color: var(--ui-crs-ink); }
.ui-crs__tree { display: grid; gap: 2px; margin: 0; padding: 0; list-style: none; font-family: var(--aui-font-mono, ui-monospace, "SF Mono", Menlo, monospace); font-size: 12px; }
.ui-crs__tree li { display: flex; align-items: center; gap: 8px; height: 26px; color: var(--ui-crs-text); }
.ui-crs__tree svg { flex: none; color: var(--ui-crs-muted); }
.ui-crs__file-name { min-width: 0; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }

/* A company in the text: its logo on a small white square, the name right after it */
.ui-crs__co { display: inline-flex; align-items: baseline; gap: 4px; white-space: nowrap; }
.ui-crs__co-logo { display: inline-grid; place-items: center; width: 16px; height: 16px; border-radius: 4px; background: var(--ui-crs-card); box-shadow: var(--ui-crs-shadow); align-self: center; transform: translateY(1px); }
.ui-crs__co-logo > svg { width: 10px; height: 10px; }

/* The details: a card that opens under the picked message */
/* It floats over the messages below instead of pushing them down – the picked row lifts above its neighbours */
.ui-crs__msg[data-selected] { position: relative; z-index: 4; }
.ui-crs__more { position: absolute; top: calc(100% - 2px); left: 34px; z-index: 5; width: min(calc(100% - 42px), 560px); pointer-events: none; }
.ui-crs__more[data-open] { pointer-events: auto; }
.ui-crs__card { display: grid; gap: 10px; padding: 10px 12px 12px; border-radius: calc(var(--aui-radius-lg, 16px) - 4px); background: var(--ui-crs-card); box-shadow: var(--aui-shadow-popover, var(--ui-crs-pop)); cursor: default; scroll-margin-bottom: 28px; opacity: 0; transform: translateY(-4px) scale(0.98); transform-origin: 24px top; transition: opacity 180ms ease, transform 260ms var(--ui-crs-ease); }
.ui-crs__more[data-open] .ui-crs__card { opacity: 1; transform: none; }
.ui-crs__facts { display: flex; flex-wrap: wrap; gap: 6px 20px; margin: 0; }
.ui-crs__facts > div { display: grid; gap: 0; }
.ui-crs__facts dt { font-size: 10px; font-weight: 500; line-height: 16px; letter-spacing: 0.5px; text-transform: uppercase; color: var(--ui-crs-muted); }
.ui-crs__facts dd { margin: 0; font-size: 12.5px; font-weight: 500; line-height: 18px; color: var(--ui-crs-ink); font-variant-numeric: tabular-nums; }
.ui-crs__items { display: grid; gap: 2px; margin: 0; padding: 8px 0 0; list-style: none; border-top: 0.5px solid var(--aui-border, rgba(0, 0, 0, 0.06)); }
.ui-crs__facts:only-child, .ui-crs__items:first-child { border-top: 0; padding-top: 0; }
.ui-crs__item { display: flex; align-items: center; gap: 8px; min-width: 0; height: 26px; }
.ui-crs__tile { display: grid; flex: none; place-items: center; width: 20px; height: 20px; border-radius: 5px; background: var(--ui-crs-card); box-shadow: var(--ui-crs-shadow); }
.ui-crs__tile > svg { width: 12px; height: 12px; }
.ui-crs__tile-dot { width: 6px; height: 6px; border-radius: 2px; background: var(--ui-crs-faint); }
.ui-crs__item-label { flex: 0 1 auto; min-width: 0; overflow: hidden; font-size: 12.5px; color: var(--ui-crs-ink); white-space: nowrap; text-overflow: ellipsis; }
.ui-crs__item-detail { flex: 1 1 auto; min-width: 0; overflow: hidden; font-size: 12px; color: var(--ui-crs-muted); white-space: nowrap; text-overflow: ellipsis; }

/* Being written: a lighter band runs through the gray word, as in Thinking State */
.ui-crs__shimmer { position: relative; justify-self: start; color: var(--ui-crs-muted); }
.ui-crs__shimmer::after { content: attr(data-text); content: attr(data-text) / ""; position: absolute; inset: 0; color: transparent; background: linear-gradient(90deg, transparent 38%, var(--ui-crs-shine) 50%, transparent 62%) 100% 0 / 300% 100% no-repeat; -webkit-background-clip: text; background-clip: text; animation: ui-crs-sweep 1.6s linear infinite; pointer-events: none; }

/* An agent starts another: one muted line */
.ui-crs__system { display: flex; align-items: center; min-width: 0; height: 30px; margin: 0 -8px; padding: 0 8px 0 34px; border-radius: calc(var(--aui-radius-sm, 7px) + 1px); outline: none; cursor: pointer; transition: opacity 240ms ease; }
.ui-crs__system-text { min-width: 0; overflow: hidden; font-size: 12px; line-height: 16px; color: var(--ui-crs-faint); white-space: nowrap; text-overflow: ellipsis; }
.ui-crs__system-name { color: var(--ui-crs-muted); }

/* A question for you: a quiet Reply right next to its tag */
.ui-crs__reply { flex: none; align-self: center; height: 18px; padding: 0 6px; border-radius: calc(var(--aui-radius-sm, 7px) - 2px); font-size: 11px; font-weight: 500; line-height: 18px; color: var(--ui-crs-text); transition: background-color 140ms ease, color 140ms ease; }
.ui-crs__reply:hover { background: var(--ui-crs-fill); color: var(--ui-crs-ink); }

/* ----- The composer: Chat Composer's white writing area, without its gray layer ----- */
.ui-crs__composer { position: relative; padding-top: 4px; }
.ui-crs__write { position: relative; display: grid; gap: 8px; padding: 12px 10px 10px; border-radius: var(--aui-radius-lg, 16px); background: var(--ui-crs-card); box-shadow: var(--aui-shadow-card, var(--ui-crs-shadow)); cursor: text; transition: box-shadow 200ms ease; }
.ui-crs__field { display: block; width: 100%; min-height: 40px; max-height: 120px; margin: 0; padding: 0 4px; border: 0; background: transparent; font: inherit; color: var(--ui-crs-strong); resize: none; outline: none; field-sizing: content; caret-color: var(--ui-crs-accent); }
.ui-crs__field::placeholder { color: var(--ui-crs-faint); }
.ui-crs__tools { display: flex; align-items: center; gap: 8px; min-width: 0; }
.ui-crs__at-btn { display: grid; flex: none; place-items: center; width: 28px; height: 28px; border-radius: 999px; font-size: 14px; font-weight: 500; color: var(--ui-crs-muted); transition: background-color 160ms ease, color 160ms ease; }
.ui-crs__at-btn:hover { background: var(--ui-crs-fill); color: var(--ui-crs-ink); }
.ui-crs__for { display: flex; flex: 1; align-items: center; gap: 4px 8px; min-width: 0; overflow: hidden; font-size: 12px; line-height: 16px; color: var(--ui-crs-muted); white-space: nowrap; }
.ui-crs__for-who { display: inline-flex; align-items: center; gap: 5px; color: var(--ui-crs-text); }
.ui-crs__for-who .ui-crs__mark { transform: scale(0.8); margin: 0 -2px; }
.ui-crs__send { display: grid; flex: none; place-items: center; width: 28px; height: 28px; margin-left: auto; border-radius: 999px; background: var(--ui-crs-solid); color: var(--ui-crs-on-solid); transition: background-color 200ms ease, transform 160ms var(--ui-crs-ease); }
.ui-crs__send svg { width: 16px; height: 16px; }
.ui-crs__send:disabled { background: var(--ui-crs-fill); color: var(--ui-crs-faint); cursor: default; }
.ui-crs__send:not(:disabled):active { transform: scale(0.94); }
.ui-crs__quote--draft { margin: 0; }
.ui-crs__unreply { display: grid; place-items: center; width: 18px; height: 18px; margin-left: auto; border-radius: calc(var(--aui-radius-sm, 7px) - 2px); font-size: 14px; line-height: 1; color: var(--ui-crs-muted); }
.ui-crs__unreply:hover { background: var(--ui-crs-fill); color: var(--ui-crs-ink); }
/* The agents to name, in a small card right above the field */
.ui-crs__menu { position: absolute; bottom: calc(100% - 2px); left: 8px; z-index: 6; display: grid; gap: 1px; min-width: 220px; margin: 0; padding: 4px; list-style: none; border-radius: calc(var(--aui-radius-lg, 16px) - 6px); background: var(--ui-crs-card); box-shadow: var(--aui-shadow-popover, var(--ui-crs-pop)); animation: ui-crs-fade 160ms ease both; }
.ui-crs__option { display: flex; align-items: center; gap: 8px; height: 30px; padding: 0 8px; border-radius: calc(var(--aui-radius-sm, 7px) - 1px); font-size: 12.5px; color: var(--ui-crs-ink); cursor: pointer; }
.ui-crs__option[aria-selected="true"] { background: var(--ui-crs-fill); }
.ui-crs__option-model { margin-left: auto; font-size: 11.5px; color: var(--ui-crs-faint); }

/* A new message comes up softly, like a step in Thinking State */
.ui-crs :is(.ui-crs__msg, .ui-crs__system)[data-fresh] { animation: ui-crs-in 420ms var(--ui-crs-ease) both; }

.ui-crs__empty { padding: 20px 0; font-size: 12px; line-height: 16px; color: var(--ui-crs-muted); }
/* Scrolled up while new messages came in: a small way down to them */
.ui-crs__new { position: absolute; bottom: 8px; left: 50%; z-index: 3; height: 26px; padding: 0 10px; border-radius: 13px; background: var(--ui-crs-card); box-shadow: var(--ui-crs-pop); font-size: 12px; font-weight: 500; color: var(--ui-crs-ink); transform: translateX(-50%); animation: ui-crs-fade 260ms ease both; }

/* ----- Narrow ----- */
@container (max-width: 480px) {
  .ui-crs__at { padding-left: 8px; }
  .ui-crs__body { max-width: 100%; }
}
/* Touch: bigger targets for the tabs, the chips, Reply and the composer's buttons */
@media (pointer: coarse) {
  .ui-crs__tab { height: 34px; }
  .ui-crs__file { height: 30px; padding-inline: 10px 11px; }
  .ui-crs__reply { position: relative; }
  .ui-crs__reply::after { content: ""; position: absolute; inset: -8px -4px; }
  .ui-crs :is(.ui-crs__at-btn, .ui-crs__send, .ui-crs__preview-close) { width: 34px; height: 34px; }
  .ui-crs__option { height: 40px; }
}

@keyframes ui-crs-in { from { opacity: 0; transform: translateY(6px); filter: blur(3px); } to { opacity: 1; transform: none; filter: none; } }
@keyframes ui-crs-fade { from { opacity: 0; } }
@keyframes ui-crs-pop { from { opacity: 0; transform: translateY(6px) scale(0.98); } }
@keyframes ui-crs-flash { 0%, 100% { box-shadow: 0 0 0 0 transparent; } 20%, 60% { box-shadow: 0 0 0 2px var(--ui-crs-focus); } }
@keyframes ui-crs-pixel { 0%, 100% { opacity: 1; } 50% { opacity: 0.2; } }
@keyframes ui-crs-sweep { from { background-position: 100% 0; } to { background-position: 0 0; } }
@keyframes ui-crs-pulse { 50% { opacity: 0.35; } }

@media (prefers-reduced-motion: reduce) {
  .ui-crs *, .ui-crs *::before, .ui-crs *::after { animation: none !important; transition: none !important; }
}

/* Dark mode: follows a .dark class or data-theme="dark" on any ancestor, e.g. <html> */
:where(.dark, [data-theme="dark"]) .ui-crs {
  --ui-crs-tray: var(--aui-subtle, #19191c);
  --ui-crs-card: var(--aui-surface, #232326);
  --ui-crs-bubble: #2c2c30;
  --ui-crs-bubble-hover: #313136;
  --ui-crs-strong: var(--aui-ink, #ededed);
  --ui-crs-ink: var(--aui-ink, #ededed);
  --ui-crs-text: var(--aui-muted, #a1a1a6);
  --ui-crs-muted: var(--aui-muted, #7c7c82);
  --ui-crs-faint: var(--aui-placeholder, #4a4a50);
  --ui-crs-pixel: #5c5c63;
  --ui-crs-fill: var(--aui-subtle, #34343a);
  --ui-crs-well: rgba(255, 255, 255, 0.05);
  --ui-crs-you: var(--aui-surface, #232326);
  --ui-crs-you-line: var(--aui-border, #34343a);
  --ui-crs-line: var(--aui-border, #2e2e33);
  --ui-crs-scrim: rgba(25, 25, 28, 0.7);
  --ui-crs-accent: var(--aui-blue, #4fb0fe);
  --ui-crs-shadow: 0 0 0 1px var(--aui-border, #2e2e33), 0 1px 2px rgba(0, 0, 0, 0.3);
  --ui-crs-shadow-hover: 0 0 0 1px var(--aui-border-strong, #3a3a40), 0 2px 6px -2px rgba(0, 0, 0, 0.5);
  --ui-crs-pop: 0 0 0 1px var(--aui-border, #34343a), 0 12px 28px -10px rgba(0, 0, 0, 0.6);
  --ui-crs-shine: rgba(255, 255, 255, 0.95);
  --ui-crs-solid: var(--aui-primary, #ededed);
  --ui-crs-on-solid: var(--aui-on-primary, #171717);
  --ui-crs-wait-bg: #3a2814;
  --ui-crs-wait-fg: var(--aui-warning, #ffb35c);
  --ui-crs-focus: var(--aui-focus, rgba(77, 141, 255, 0.8));
}
`;
