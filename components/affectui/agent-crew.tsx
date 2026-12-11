"use client";

import { useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type ReactNode, type Ref } from "react";

/*
 * Agent Crew – a lead and its sub-agents as one live tree of cards, in a single self-contained file.
 * The classic style: every agent a white card on a soft gray tray, its tools and last handoff on the tray below it.
 * Every agent stays on screen the whole run: the ones at work are clear, the ones resting fade back. Each card says
 * what the agent does right now, how full its context window is, what it works with and what it heard last.
 *   · the lead on top, its sub-agents side by side below, their helpers hanging under them – joined by thin blue
 *     connectors with rounded corners and a hollow dot where they leave the parent
 *   · a handoff runs as a short blue light along the connectors – through the lead when two sub-agents talk –
 *     and a soft floor of light spreads from where it enters the card it reaches, and fades
 *   · while an agent works its pixel mark twinkles and its line shimmers; its context bar fills, orange from 80%
 * Wide containers lay the sub-agents out side by side; narrow ones indent every level.
 * The styles are injected below, so no extra files are needed.
 */

export type CrewStatus = "active" | "idle" | "paused" | "waiting" | "done" | "failed";

export type CrewAgent = {
  id: string;
  name: string;
  /** active works – its mark twinkles; idle, paused and done rest; waiting needs you; failed stopped with an error */
  status: CrewStatus;
  /** The model, under the name */
  model?: string;
  /** What it is doing right now – or, resting, the last thing it did */
  activity?: string;
  /** How full its context window is, 0–1 */
  context?: number;
  /** The size of its context window in tokens – the bar then reads "136k / 200k" */
  contextLimit?: number;
  /** The tools it works with – small overlapping tiles on the card, by name in its details */
  tools?: { logo: ReactNode; name: string }[];
  /** The last thing it was handed – "Lead: Guard empty carts" */
  last?: { from: string; text: string };
  /** What it was asked to do – in its details */
  task?: string;
  /** When it started and, once it rests, when it stopped (ms) – its details count the time */
  started?: number;
  ended?: number;
  /** What it cost so far – in its details */
  cost?: number;
  /** The model maker's logo, before the model in its details */
  modelLogo?: ReactNode;
  /** A mark instead of its pixel pattern, e.g. a logo */
  logo?: ReactNode;
  /** Sub-agents of the lead, or helpers of a sub-agent */
  children?: CrewAgent[];
};

/** A project in the switcher – its counts show next to its name */
export type CrewProject = { id: string; name: string; working?: number; needsYou?: number };

/** What you can tell an agent from its details */
export type CrewSteer = "pause" | "resume" | "stop" | "retry" | "message" | "approve" | "decline";

/** Work handed from one agent to another – each new id runs a light along the connectors */
export type CrewHandoff = { id: string; from: string; to: string; label?: string };

export type AgentCrewProps = {
  /** The lead, with its sub-agents as children and their helpers as theirs */
  root: CrewAgent;
  /** Handoffs so far – each new id runs once; the ones there on mount don't */
  handoffs?: CrewHandoff[];
  title?: string;
  /** Projects to switch between – a switcher takes the title's place, top left */
  projects?: CrewProject[];
  /** The project shown – pass its crew as root */
  project?: string;
  onProjectChange?: (id: string) => void;
  /** Steering from a card's details: pause, resume, stop, retry, a message, or approve / decline when it needs you */
  onSteer?: (agent: CrewAgent, action: CrewSteer, message?: string) => void;
  /** A click or Enter on a card – it also opens the card's details */
  onSelect?: (agent: CrewAgent) => void;
  /** Formats every cost – defaults to dollars, e.g. "$0.42" */
  formatCost?: (amount: number) => string;
  className?: string;
};

/* ---------- Helpers ---------- */

// Less than a cent still cost something – "<$0.01"
const dollars = (n: number) => (n > 0 && n < 0.005 ? "<$0.01" : `$${n < 10 ? n.toFixed(2) : Math.round(n).toLocaleString("en-US")}`);
const took = (ms: number) => {
  const s = Math.max(0, Math.round(ms / 1000));
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m ${String(s % 60).padStart(2, "0")}s`;
  const h = Math.floor(m / 60);
  return h < 24 ? `${h}h ${String(m % 60).padStart(2, "0")}m` : `${Math.floor(h / 24)}d ${h % 24}h`;
};
/** Tokens read so far from the share of the window – not the rounded percent, so 80 of 200k reads "80", not "0" */
const used = (a: { context?: number; contextLimit?: number }) => Math.min(1, Math.max(0, Number.isFinite(a.context) ? (a.context as number) : 0)) * (a.contextLimit ?? 0);
/** A cost that is a real number – a broken one (NaN, Infinity) is left out instead of reading "$NaN" */
const realCost = (n?: number) => (n !== undefined && Number.isFinite(n) ? n : undefined);
const STATUS: Record<CrewStatus, string> = { active: "Working", idle: "Idle", paused: "Paused", waiting: "Needs you", done: "Done", failed: "Failed" };
const resting = (s: CrewStatus) => s === "idle" || s === "done" || s === "paused";
const walk = (a: CrewAgent): CrewAgent[] => [a, ...(a.children ?? []).flatMap(walk)];
const depthOf = (a: CrewAgent): number => Math.max(0, ...(a.children ?? []).map((k) => depthOf(k) + 1));
const pct = (v?: number) => Math.round(Math.min(1, Math.max(0, Number.isFinite(v) ? (v as number) : 0)) * 100);
const kTokens = (n: number) => (n >= 1_000_000 ? `${+(n / 1_000_000).toFixed(1)}M` : n >= 1000 ? `${Math.round(n / 1000)}k` : `${Math.round(n)}`);
const reduced = () => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Twinkle order of a pixel mark – a diagonal wave */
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
/** Each agent's color: the lead blue, the sub-agents the next of the palette, helpers their parent's */
const COLORS = ["rgba(166, 81, 240, 0.85)", "rgba(20, 179, 240, 0.85)", "rgba(95, 200, 138, 0.9)", "rgba(238, 62, 158, 0.8)", "rgba(94, 106, 210, 0.85)", "rgba(20, 160, 150, 0.85)"];

/** One light per hop, this long – a longer path runs a little longer */
const HOP = 520;

/* Status glyphs: Hugeicons Free (MIT, © Hugeicons, hugeicons.com); the loader is a plain arc */
const StatusIcon = ({ status }: { status: CrewStatus }) => {
  if (status === "active")
    return (
      <svg className="ui-acr__spin" width="12" height="12" viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <circle cx="12" cy="12" r="8.5" stroke="currentColor" strokeOpacity="0.25" strokeWidth="2.5" />
        <path d="M12 3.5A8.5 8.5 0 0 1 20.5 12" stroke="currentColor" strokeLinecap="round" strokeWidth="2.5" />
      </svg>
    );
  if (status === "done")
    return (
      <svg width="12" height="12" viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <path d="M5 14L8.5 17.5L19 6.5" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.4" />
      </svg>
    );
  if (status === "failed")
    return (
      <svg width="12" height="12" viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <path d="M13.9248 21H10.0752C5.44476 21 3.12955 21 2.27636 19.4939C1.42317 17.9879 2.60736 15.9914 4.97574 11.9985L6.90057 8.75333C9.17559 4.91778 10.3131 3 12 3C13.6869 3 14.8244 4.91777 17.0994 8.75332L19.0243 11.9985C21.3926 15.9914 22.5768 17.9879 21.7236 19.4939C20.8704 21 18.5552 21 13.9248 21Z" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" />
        <path d="M12 9V13" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.2" />
        <path d="M12 16.8V17" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.6" />
      </svg>
    );
  if (status === "paused")
    return (
      <svg width="12" height="12" viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <path d="M9 6.5V17.5M15 6.5V17.5" stroke="currentColor" strokeLinecap="round" strokeWidth="2.6" />
      </svg>
    );
  if (status === "waiting")
    return (
      <svg width="12" height="12" viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <path d="M22 12C22 17.5228 17.5228 22 12 22C6.47715 22 2 17.5228 2 12C2 6.47715 6.47715 2 12 2C17.5228 2 22 6.47715 22 12Z" stroke="currentColor" strokeWidth="2" />
        <path d="M12 7.5V12L14.5 14.5" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" />
      </svg>
    );
  return (
    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle cx="12" cy="12" r="3.5" fill="currentColor" />
    </svg>
  );
};
/* Arrow: Hugeicons Free (MIT) */
const InArrow = () => (
  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" aria-hidden="true">
    <path d="M5 5V10.5C5 12.433 6.567 14 8.5 14H19M19 14L15 10M19 14L15 18" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.8" />
  </svg>
);

/* Folder, chevron, check: Hugeicons Free (MIT, © Hugeicons, hugeicons.com) */
const FolderIcon = () => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden="true">
    <path d="M2.5 7.5C2.5 6.12 3.62 5 5 5H8.9C9.5 5 10.07 5.27 10.45 5.74L11.6 7.2C11.98 7.67 12.55 7.94 13.15 7.94H19C20.38 7.94 21.5 9.06 21.5 10.44V16.5C21.5 17.88 20.38 19 19 19H5C3.62 19 2.5 17.88 2.5 16.5V7.5Z" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" />
  </svg>
);
const Chevron = () => (
  <svg className="ui-acr__chev" width="12" height="12" viewBox="0 0 24 24" fill="none" aria-hidden="true">
    <path d="M18 9C18 9 13.58 15 12 15C10.42 15 6 9 6 9" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.8" />
  </svg>
);
const Check = () => (
  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" aria-hidden="true">
    <path d="M5 14L8.5 17.5L19 6.5" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.2" />
  </svg>
);

type Side = "top" | "bottom" | "left";
type Link = { id: string; d: string; dot: [number, number]; rest: boolean; color?: string };
type Pulse = { key: string; hops: { id: string; back: boolean }[]; to: string };

/* ---------- Component ---------- */

export function AgentCrew({ root, handoffs = [], title = "Agents", projects, project, onProjectChange, onSteer, onSelect, formatCost = dollars, className }: AgentCrewProps) {
  const boxRef = useRef<HTMLDivElement>(null);
  const all = walk(root);
  const colorOf = new Map<string, string>([[root.id, "var(--ui-acr-blue)"]]);
  (root.children ?? []).forEach((k, i) => walk(k).forEach((a) => colorOf.set(a.id, COLORS[i % COLORS.length])));
  const parentOf = new Map<string, string>();
  all.forEach((a) => (a.children ?? []).forEach((k) => parentOf.set(k.id, a.id)));

  /* ----- Wide or narrow ----- */
  const [room, setRoom] = useState<{ w: number; card: number; indent: number } | null>(null);
  const kids = root.children ?? [];
  const wide = !room || room.w >= kids.reduce((s, k) => s + room.card + room.indent * Math.max(1, depthOf(k)), 0) + Math.max(0, kids.length - 1) * 8;

  /* ----- The connectors, measured from the cards ----- */
  const nodes = useRef(new Map<string, HTMLElement>());
  const [links, setLinks] = useState<Link[]>([]);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const drawn = useRef("");
  const measure = () => {
    const box = boxRef.current;
    if (!box) return;
    const outer = box.getBoundingClientRect();
    const scale = box.offsetWidth ? outer.width / box.offsetWidth : 1;
    const at = (el: HTMLElement) => {
      const r = el.getBoundingClientRect();
      return { x: (r.left - outer.left) / scale, y: (r.top - outer.top) / scale, w: r.width / scale, h: r.height / scale };
    };
    const R = 8;
    const next: Link[] = [];
    const row = box.querySelector<HTMLElement>(":scope > .ui-acr__level");
    const rowTop = row ? at(row).y : null;
    const visit = (a: CrewAgent, depth: number) => {
      const pe = nodes.current.get(a.id);
      for (const k of a.children ?? []) {
        const ce = nodes.current.get(k.id);
        if (pe && ce) {
          const p = at(pe);
          const q = at(ce);
          const id = `${a.id}>${k.id}`;
          const rest = resting(k.status);
          if (wide && depth === 0) {
            // Down from the lead, along a bar, and into each card – both bends rounded
            const x1 = p.x + p.w / 2;
            const y1 = p.y + p.h;
            const x2 = q.x + q.w / 2;
            const y2 = q.y;
            const mid = Math.round(y1 + ((rowTop ?? y2) - y1) / 2);
            const dx = x2 - x1;
            const sg = Math.sign(dx);
            const r = Math.max(0, Math.min(R, Math.abs(dx) / 2, (y2 - mid) / 2));
            const r1 = Math.max(0, Math.min(R, Math.abs(dx) / 2 - r, (mid - y1) / 2));
            const d = Math.abs(dx) < 12 ? `M${x1} ${y1}V${y2}` : `M${x1} ${y1}V${mid - r1}Q${x1} ${mid} ${x1 + sg * r1} ${mid}H${x2 - sg * r}Q${x2} ${mid} ${x2} ${mid + r}V${y2}`;
            next.push({ id, d, dot: [x1, y1], rest, color: colorOf.get(a.id) });
          } else {
            // Hanging below: down along the parent's left edge, then into the card's side
            const x1 = p.x + 17;
            const y1 = p.y + p.h;
            const x2 = q.x;
            const y2 = q.y + 25;
            const r = Math.max(0, Math.min(R, (x2 - x1) / 2, (y2 - y1) / 2));
            const d = x2 - x1 < 2 ? `M${x1} ${y1}V${q.y}` : `M${x1} ${y1}V${y2 - r}Q${x1} ${y2} ${x1 + r} ${y2}H${x2}`;
            next.push({ id, d, dot: [x1, y1], rest, color: colorOf.get(a.id) });
          }
        }
        visit(k, depth + 1);
      }
    };
    visit(root, 0);
    const ends = [...nodes.current.values()].map(at);
    const w = Math.ceil(Math.max(box.clientWidth, ...ends.map((e) => e.x + e.w)));
    const h = Math.ceil(Math.max(box.clientHeight, ...ends.map((e) => e.y + e.h)));
    const key = JSON.stringify([next, w, h]);
    if (key === drawn.current) return;
    drawn.current = key;
    setLinks(next);
    setSize({ w, h });
  };
  const latest = useRef(measure);
  latest.current = measure;
  useLayoutEffect(() => latest.current());
  useLayoutEffect(() => {
    const box = boxRef.current;
    if (!box) return;
    const ro = new ResizeObserver(() => {
      const cs = getComputedStyle(box);
      setRoom({ w: box.offsetWidth, card: parseFloat(cs.getPropertyValue("--ui-acr-card-w")) || 208, indent: parseFloat(cs.getPropertyValue("--ui-acr-indent")) || 28 });
      latest.current();
    });
    ro.observe(box);
    document.fonts?.ready.then(() => latest.current());
    return () => ro.disconnect();
  }, []);

  /* ----- Handoffs: a light along the connectors, up to where the two meet, then down ----- */
  const seen = useRef<Set<string> | null>(null);
  const [pulses, setPulses] = useState<Pulse[]>([]);
  const [rang, setRang] = useState<Record<string, { n: number; side: Side }>>({});
  const [said, setSaid] = useState("");
  const nameOf = (id: string) => all.find((a) => a.id === id)?.name;
  // A new project starts clean: what was handed before it shows doesn't run again
  const shownProject = useRef(project);
  useEffect(() => {
    if (!seen.current || shownProject.current !== project) {
      shownProject.current = project;
      seen.current = new Set(handoffs.map((h) => h.id));
      setPulses([]);
      setRang({});
      return;
    }
    const fresh = handoffs.filter((h) => !seen.current!.has(h.id));
    if (!fresh.length) return;
    fresh.forEach((h) => seen.current!.add(h.id));
    const chain = (id: string) => {
      const list = [id];
      for (let p = parentOf.get(id); p; p = parentOf.get(p)) list.push(p);
      return list;
    };
    const add: Pulse[] = [];
    for (const h of fresh) {
      if (!nameOf(h.from) || !nameOf(h.to)) continue;
      const up = chain(h.from);
      const down = chain(h.to);
      const meet = up.find((id) => down.includes(id)) ?? root.id;
      const hops: Pulse["hops"] = [];
      for (let i = 0; up[i] !== meet; i++) hops.push({ id: `${up[i + 1]}>${up[i]}`, back: true });
      const downPath = down.slice(0, down.indexOf(meet)).reverse();
      let from = meet;
      for (const id of downPath) {
        hops.push({ id: `${from}>${id}`, back: false });
        from = id;
      }
      add.push({ key: h.id, hops, to: h.to });
    }
    const last = fresh[fresh.length - 1];
    setSaid(`${nameOf(last.from)} handed to ${nameOf(last.to)}${last.label ? `: ${last.label}` : ""}`);
    if (reduced()) setRang((r) => Object.fromEntries([...Object.entries(r), ...add.map((p) => [p.to, { n: (r[p.to]?.n ?? 0) + 1, side: "bottom" as Side }])]));
    else setPulses((list) => [...list, ...add]);
  }, [handoffs, project]); // eslint-disable-line react-hooks/exhaustive-deps
  // Where the light enters the card: from above into a sub-agent side by side, into the side of one hanging below,
  // and up into its parent where the connector leaves it
  const entry = (p: Pulse): Side => {
    const hop = p.hops[p.hops.length - 1];
    if (!hop || hop.back) return "bottom";
    const [from] = hop.id.split(">");
    return wide && from === root.id ? "top" : "left";
  };
  const arrived = (p: Pulse) => setRang((r) => ({ ...r, [p.to]: { n: (r[p.to]?.n ?? 0) + 1, side: entry(p) } }));
  const finished = (p: Pulse) => setPulses((list) => list.filter((x) => x.key !== p.key));

  /* ----- Details: a click on a card opens what else there is to know, under it ----- */
  const [openId, setOpenId] = useState<string | null>(null);
  const open = openId ? all.find((a) => a.id === openId) : undefined;
  const panelRef = useRef<HTMLDivElement>(null);
  const [panelAt, setPanelAt] = useState<{ x: number; y: number; w: number; up: boolean } | null>(null);
  const pick = (a: CrewAgent) => {
    onSelect?.(a);
    setOpenId((o) => (o === a.id ? null : a.id));
  };
  const close = () => {
    const id = openId;
    setOpenId(null);
    if (id) nodes.current.get(id)?.focus();
  };
  // The details sit in the top layer, fixed to the screen under their card (above it when the screen ends too soon) –
  // so they never push the page around or get cut off by what holds the crew, and follow the card on scroll
  const place = () => {
    const el = openId ? nodes.current.get(openId) : undefined;
    const panel = panelRef.current;
    if (!el || !panel) return;
    if (!panel.matches(":popover-open")) panel.showPopover?.();
    const r = el.getBoundingClientRect();
    const h = panel.offsetHeight;
    // It stays inside the crew where it can: under the card while there's room, else above it; if neither fits, under
    // the card (reaching a little past the crew) as long as the screen has room
    const box = boxRef.current?.closest(".ui-acr")?.getBoundingClientRect();
    const floor = Math.min(window.innerHeight - 8, box ? box.bottom : Infinity);
    const ceil = Math.max(8, box ? box.top : -Infinity);
    const fitsBelow = r.bottom + 6 + h <= floor;
    const fitsAbove = r.top - 6 - h >= ceil;
    const up = !fitsBelow && (fitsAbove || r.bottom + 6 + h > window.innerHeight - 8);
    const next = { x: Math.round(r.left), y: Math.round(up ? r.top - 6 - h : r.bottom + 6), w: Math.round(r.width), up };
    setPanelAt((p) => (p && p.x === next.x && p.y === next.y && p.w === next.w && p.up === next.up ? p : next));
  };
  useEffect(() => setOpenId(null), [project]);
  const placeRef = useRef(place);
  placeRef.current = place;
  useLayoutEffect(() => placeRef.current());
  useEffect(() => {
    if (!openId) return setPanelAt(null);
    const on = () => placeRef.current();
    window.addEventListener("scroll", on, true);
    window.addEventListener("resize", on);
    return () => {
      window.removeEventListener("scroll", on, true);
      window.removeEventListener("resize", on);
    };
  }, [openId]);
  useEffect(() => {
    if (!openId) return;
    const away = (e: PointerEvent) => {
      const t = e.target as Node;
      if (panelRef.current?.contains(t) || nodes.current.get(openId)?.contains(t)) return;
      setOpenId(null);
    };
    document.addEventListener("pointerdown", away);
    return () => document.removeEventListener("pointerdown", away);
  }, [openId]);

  /* ----- Keyboard: one tab stop, the arrows walk the cards ----- */
  const [focusId, setFocusId] = useState(root.id);
  const current = all.some((a) => a.id === focusId) ? focusId : root.id;
  const onKey = (e: KeyboardEvent<HTMLDivElement>, a: CrewAgent) => {
    if (e.target !== e.currentTarget) return;
    const i = all.findIndex((x) => x.id === a.id);
    const go = (j: number) => {
      const next = all[(j + all.length) % all.length];
      setFocusId(next.id);
      nodes.current.get(next.id)?.focus();
    };
    if (e.key === "ArrowRight" || e.key === "ArrowDown") go(i + 1);
    else if (e.key === "ArrowLeft" || e.key === "ArrowUp") go(i - 1);
    else if (e.key === "Home") go(0);
    else if (e.key === "End") go(all.length - 1);
    else if (e.key === "Enter" || e.key === " ") pick(a);
    else if (e.key === "Escape" && openId) close();
    else return;
    e.preventDefault();
  };

  /* ----- One agent ----- */
  const card = (a: CrewAgent, depth: number) => {
    const c = pct(a.context);
    const tone = c >= 95 ? "red" : c >= 80 ? "orange" : undefined;
    const small = depth >= 2;
    return (
      <div
        className="ui-acr__node"
        data-status={a.status}
        data-rest={resting(a.status) ? "" : undefined}
        data-small={small ? "" : undefined}
        data-open={openId === a.id ? "" : undefined}
        aria-expanded={openId === a.id}
        aria-haspopup="dialog"
        style={{ "--ui-acr-c": colorOf.get(a.id) } as CSSProperties}
        ref={(el) => {
          if (el) nodes.current.set(a.id, el);
          else nodes.current.delete(a.id);
        }}
        tabIndex={a.id === current ? 0 : -1}
        aria-label={`${a.name}: ${STATUS[a.status]}${a.activity ? `, ${a.activity}` : ""}${a.context !== undefined ? `, context ${c}%` : ""}`}
        onFocus={(e) => e.target === e.currentTarget && setFocusId(a.id)}
        onKeyDown={(e) => onKey(e, a)}
        onClick={() => pick(a)}
      >
        {/* The white card on the gray tray: who, what it does now and its context; tools and the last handoff sit on the tray */}
        <div className="ui-acr__card">
        {rang[a.id] ? (
          <Floor key={rang[a.id].n} side={rang[a.id].side} />
        ) : null}
        <div className="ui-acr__top">
          <span className="ui-acr__avatar" aria-hidden="true">
            {a.logo ?? (
              <span className="ui-acr__mark" data-busy={a.status === "active" ? "" : undefined}>
                {pattern(a.id).map((on, i) => (
                  <i key={i} data-on={on ? "" : undefined} style={{ animationDelay: `${WAVE[i]}ms` }} />
                ))}
              </span>
            )}
          </span>
          <span className="ui-acr__who">
            <span className="ui-acr__name" dir="auto" title={a.name}>
              {a.name}
            </span>
            {a.model && !small && (
              <span className="ui-acr__model" title={a.model}>
                {a.model}
              </span>
            )}
          </span>
          <span className="ui-acr__status" data-status={a.status} data-icon={small ? "" : undefined} title={small ? STATUS[a.status] : undefined}>
            <StatusIcon status={a.status} />
            {!small && STATUS[a.status]}
          </span>
        </div>
        <p className="ui-acr__act" dir="auto" data-live={a.status === "active" ? "" : undefined} title={a.activity}>
          {a.activity ?? " "}
        </p>
        {a.context !== undefined && (
          <div className="ui-acr__ctx" data-tone={tone}>
            <span className="ui-acr__meter" aria-hidden="true">
              <i style={{ width: `${c}%` }} />
            </span>
            <span className="ui-acr__num">{a.contextLimit ? `${kTokens(used(a))} / ${kTokens(a.contextLimit)}` : `${c}%`}</span>
          </div>
        )}
        </div>
        {!small && (a.tools?.length || a.last) ? (
          <div className="ui-acr__foot">
            {a.tools && a.tools.length > 0 && (
              <span className="ui-acr__tools" aria-hidden="true">
                {(a.tools.length > 4 ? a.tools.slice(0, 3) : a.tools).map((t, i) => (
                  <span key={i} className="ui-acr__tool">
                    {t.logo}
                  </span>
                ))}
                {a.tools.length > 4 && <span className="ui-acr__tool ui-acr__tool--more">+{a.tools.length - 3}</span>}
              </span>
            )}
            {a.last && (
              <span className="ui-acr__last" dir="auto" title={`${a.last.from}: ${a.last.text}`}>
                <InArrow />
                <b>{a.last.from}</b>
                <span>{a.last.text}</span>
              </span>
            )}
          </div>
        ) : null}
      </div>
    );
  };
  const hang = (a: CrewAgent, depth: number): ReactNode => (
    <div className="ui-acr__hang" key={a.id} role="treeitem" aria-label={a.name} style={depth === 1 ? ({ "--ui-acr-col": Math.max(1, depthOf(a)) } as CSSProperties) : undefined}>
      {card(a, depth)}
      {!!a.children?.length && (
        <div className="ui-acr__below" role="group">
          {a.children.map((k) => hang(k, depth + 1))}
        </div>
      )}
    </div>
  );

  const working = all.filter((a) => a.status === "active").length;
  const waiting = all.filter((a) => a.status === "waiting").length;
  const dots = new Map<string, { at: [number, number]; rest: boolean; color?: string }>();
  for (const l of links) {
    const k = l.dot.join(",");
    const d = dots.get(k);
    dots.set(k, { at: l.dot, rest: d ? d.rest && l.rest : l.rest, color: l.color });
  }
  const byLink = new Map(links.map((l) => [l.id, l]));

  return (
    <section className={["ui-acr", className].filter(Boolean).join(" ")} data-wide={wide ? "" : undefined} aria-label={title || "Agents"}>
      <style href="ui-agent-crew" precedence="default">
        {css}
      </style>
      <header className="ui-acr__bar">
        {projects?.length ? (
          <ProjectSwitch projects={projects} value={project ?? projects[0].id} onChange={(id) => onProjectChange?.(id)} />
        ) : (
          <span className="ui-acr__title" dir="auto" title={title}>
            {title}
          </span>
        )}
        <span className="ui-acr__sum">
          {working > 0 && <span className="ui-acr__sum-run">{working} working</span>}
          {waiting > 0 && <span className="ui-acr__sum-wait">{waiting} needs you</span>}
          <span>{all.length === 1 ? "1 agent" : `${all.length} agents`}</span>
        </span>
      </header>

      <div ref={boxRef} className="ui-acr__tree" role="tree" aria-label={title || "Agents"}>
        <svg className="ui-acr__links" width={size.w} height={size.h} aria-hidden="true">
          {links.map((l) => (
            <path key={`${project ?? ""}:${l.id}`} d={l.d} pathLength={1} className="ui-acr__link" data-rest={l.rest ? "" : undefined} style={{ "--ui-acr-lc": l.color } as CSSProperties} />
          ))}
          {pulses.map((p) => (
            <Light key={p.key} hops={p.hops.map((h) => ({ d: byLink.get(h.id)?.d, back: h.back, color: byLink.get(h.id)?.color }))} onArrive={() => arrived(p)} onDone={() => finished(p)} />
          ))}
        </svg>
        <svg className="ui-acr__links ui-acr__dots" width={size.w} height={size.h} aria-hidden="true">
          {[...dots.values()].map((d) => (
            <circle key={d.at.join(",")} cx={d.at[0]} cy={d.at[1]} r="3" className="ui-acr__dot" data-rest={d.rest ? "" : undefined} style={{ "--ui-acr-lc": d.color } as CSSProperties} />
          ))}
        </svg>

        <div className="ui-acr__root" role="treeitem" aria-label={root.name} key={`root-${project ?? ""}`}>
          {card(root, 0)}
        </div>
        {kids.length > 0 && (
          <div className="ui-acr__level" role="group" key={`level-${project ?? ""}`}>
            {kids.map((k) => hang(k, 1))}
          </div>
        )}
        {open && (
          <Details
            key={open.id}
            ref={panelRef}
            agent={open}
            onSteer={
              onSteer
                ? (action, text) => {
                    onSteer(open, action, text);
                    setSaid(`${STEER_SAID[action]} ${open.name}${text ? `: ${text}` : ""}`);
                  }
                : undefined
            }
            color={colorOf.get(open.id)}
            formatCost={formatCost}
            at={panelAt}
            onClose={close}
          />
        )}
      </div>

      <div className="ui-acr__sr" aria-live="polite">
        {said}
      </div>
    </section>
  );
}

/**
 * A handoff: a short light that runs along each connector on its way – up a branch backwards, down one forwards.
 * It is clear in the middle and fades to nothing at both ends: several centered dashes of falling length, each faint,
 * stack up where they overlap – so the light keeps bending with the connector's rounded corners
 */
const LIGHT = 44;
const LAYERS = 8;
function Light({ hops, onArrive, onDone }: { hops: { d?: string; back: boolean; color?: string }[]; onArrive: () => void; onDone: () => void }) {
  const refs = useRef<(SVGPathElement | null)[][]>([]);
  const done = useRef(onDone);
  done.current = onDone;
  const arrive = useRef(onArrive);
  arrive.current = onArrive;
  useEffect(() => {
    let delay = 0;
    const anims: Animation[] = [];
    hops.forEach((h, i) => {
      const layer = refs.current[i]?.filter(Boolean) as SVGPathElement[] | undefined;
      if (!layer?.length) return;
      const len = layer[0].getTotalLength();
      const ms = Math.max(380, Math.min(HOP * 1.4, HOP * (len / 160)));
      layer.forEach((el, k) => {
        const l = (LIGHT * (LAYERS - k)) / LAYERS;
        el.style.strokeDasharray = `${l} ${len + LIGHT * 2}`;
        // The light's middle travels from just before the start to just past the end
        const at = (c: number) => -(c - l / 2);
        const a = -LIGHT / 2;
        const b = len + LIGHT / 2;
        anims.push(
          el.animate([{ strokeDashoffset: at(h.back ? b : a), opacity: 1 }, { strokeDashoffset: at(h.back ? a : b), opacity: 1 }], {
            duration: ms,
            delay,
            easing: "cubic-bezier(0.45, 0, 0.3, 1)",
            fill: "both",
          }),
        );
      });
      delay += ms - 80;
    });
    const last = anims[anims.length - 1];
    if (!last) {
      arrive.current();
      done.current();
      return;
    }
    // The card lights up as the light's middle reaches it; the light itself runs on and out
    const t = window.setTimeout(() => arrive.current(), Math.max(0, delay + 80 - 120));
    last.onfinish = () => done.current();
    return () => {
      window.clearTimeout(t);
      anims.forEach((a) => a.cancel());
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <g className="ui-acr__light">
      {hops.map((h, i) =>
        h.d
          ? Array.from({ length: LAYERS }, (_, k) => (
              <path
                key={`${i}-${k}`}
                ref={(el) => {
                  (refs.current[i] ??= [])[k] = el;
                }}
                d={h.d}
                style={{ "--ui-acr-lc": h.color } as CSSProperties}
              />
            ))
          : null,
      )}
    </g>
  );
}

/**
 * Gradient Floor from affectUI's motion library, as a one-off: the blurred two-layer floor glows up from the edge the
 * light came in by, its peaks and valleys rising and falling while it spreads across the card and fades out
 */
const FLOOR = 950;
/** The floor is laid out this wide along whichever edge it comes in by – a card's width */
const EDGE = 208;
type Shape = {
  k: number;
  v1: [number, number]; c: [number, number]; l: [number, number]; bottom: number; r: [number, number];
  v4: [number, number]; v3: [number, number]; m2: [number, number]; m1: [number, number]; v2: [number, number];
};
const GF_COLOR: Shape = {
  k: 1, v1: [926.8, 565.8], c: [302.1, 297.3], l: [291.3, 291.3], bottom: 1222.8, r: [3155.8, 361.3],
  v4: [2493.8, 565.8], v3: [2189.3, 565.8], m2: [1898.8, 428.8], m1: [1510.8, 428.8], v2: [1230.8, 565.8],
};
const GF_LIGHT: Shape = {
  k: 0.8427, v1: [781.039, 476.815], c: [254.588, 250.543], l: [245.486, 245.486], bottom: 1030.49, r: [2659.48, 304.477],
  v4: [2101.59, 476.815], v3: [1844.98, 476.815], m2: [1600.17, 361.361], m1: [1273.19, 361.361], v2: [1037.23, 476.815],
};
const shapePath = (p: Shape, t: number) => {
  const d = { l: 110 * Math.sin(t), m: -110 * Math.sin(t + 0.5), r: 110 * Math.sin(t + 1), vL: 80 * Math.sin(t + Math.PI / 2 + 0.25), vR: 80 * Math.sin(t - Math.PI / 2 + 0.75) };
  const y = (pt: [number, number], dy: number) => (pt[1] + dy * p.k).toFixed(1);
  return (
    `M${p.v1[0]} ${y(p.v1, d.vL)}C${p.v1[0]} ${y(p.v1, d.vL)} ${p.c[0]} ${y(p.c, d.l)} ${p.l[0]} ${y(p.l, d.l)}` +
    `V${p.bottom}H${p.r[0]}V${y(p.r, d.r)}L${p.v4[0]} ${y(p.v4, d.vR)}H${p.v3[0]}V${y(p.v3, d.vR)}` +
    `L${p.m2[0]} ${y(p.m2, d.m)}H${p.m1[0]}V${y(p.m1, d.m)}L${p.v2[0]} ${y(p.v2, d.vL)}H${p.v1[0]}V${y(p.v1, d.vL)}Z`
  );
};
let floorIds = 0;
function Floor({ side }: { side: Side }) {
  const id = useRef(`ui-acr-gf${++floorIds}`).current;
  const color = useRef<SVGPathElement>(null);
  const light = useRef<SVGPathElement>(null);
  // The shapes morph only while it shows – under a second
  useEffect(() => {
    let frame = 0;
    const start = performance.now();
    const tick = (now: number) => {
      const t = ((now - start) / 1100) * Math.PI * 2;
      color.current?.setAttribute("d", shapePath(GF_COLOR, t));
      light.current?.setAttribute("d", shapePath(GF_LIGHT, t));
      if (now - start < FLOOR) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, []);
  return (
    <span className="ui-acr__got" data-side={side} aria-hidden="true">
      <span className="ui-acr__floor">
        <span className="ui-acr__floor-turn">
          <span className="ui-acr__floor-rise">
          <span className="ui-acr__gf ui-acr__gf--color">
            <span className="ui-acr__gf-bleed">
              <svg viewBox="0 0 3447.1 1514.1" preserveAspectRatio="none">
                <defs>
                  <linearGradient id={`${id}-fill`} x1="1723.8" y1="423.3" x2="1723.8" y2="894.3" gradientUnits="userSpaceOnUse">
                    <stop style={{ stopColor: "var(--ui-acr-floor-1)" }} />
                    <stop offset="0.302885" style={{ stopColor: "var(--ui-acr-floor-2)" }} />
                    <stop offset="0.673077" style={{ stopColor: "var(--ui-acr-floor-3)" }} />
                  </linearGradient>
                </defs>
                <path ref={color} d={shapePath(GF_COLOR, 0)} fill={`url(#${id}-fill)`} />
              </svg>
            </span>
          </span>
          <span className="ui-acr__gf ui-acr__gf--light">
            <span className="ui-acr__gf-bleed">
              <svg viewBox="0 0 2904.96 1275.97" preserveAspectRatio="none">
                <path ref={light} d={shapePath(GF_LIGHT, 0)} fill="#fff" fillOpacity="0.8" />
              </svg>
            </span>
          </span>
          </span>
        </span>
      </span>
    </span>
  );
}

/** A length in the Gradient Floor's 2200 wide design frame, scaled to the card's edge */
const u = (n: number) => `calc(${n} * 100cqw / 2200)`;

/** The details of one agent, as wide as its card: what it was asked, its model, how long and how much, and its tools */
type DetailsProps = {
  agent: CrewAgent;
  color?: string;
  formatCost: (n: number) => string;
  at: { x: number; y: number; w: number; up: boolean } | null;
  onClose: () => void;
  onSteer?: (action: CrewSteer, message?: string) => void;
  ref: Ref<HTMLDivElement>;
};
/** The live region's words for each steering action */
const STEER_SAID: Record<CrewSteer, string> = { pause: "Paused", resume: "Resumed", stop: "Stopped", retry: "Retrying", message: "Sent to", approve: "Approved for", decline: "Declined for" };
function Details({ agent: a, color, formatCost, at, onClose, onSteer, ref }: DetailsProps) {
  const [composing, setComposing] = useState(false);
  const [text, setText] = useState("");
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (composing) input.current?.focus();
  }, [composing]);
  // What fits the agent's state: approve or decline when it waits, pause or resume, stop, retry, and always a message
  const acts: { action: CrewSteer; label: string; primary?: boolean }[] =
    a.status === "waiting"
      ? [
          { action: "decline", label: "Decline" },
          { action: "approve", label: "Approve", primary: true },
        ]
      : a.status === "active"
        ? [
            { action: "pause", label: "Pause" },
            { action: "stop", label: "Stop" },
          ]
        : a.status === "paused"
          ? [
              { action: "stop", label: "Stop" },
              { action: "resume", label: "Resume", primary: true },
            ]
          : a.status === "failed"
            ? [{ action: "retry", label: "Retry", primary: true }]
            : [];
  const running = a.started !== undefined && a.ended === undefined && !resting(a.status);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!running) return;
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [running]);
  const cost = realCost(a.cost);
  const time = a.started !== undefined ? took((a.ended ?? (running ? now : a.started)) - a.started) : undefined;
  return (
    <div
      ref={ref}
      className="ui-acr__panel"
      popover="manual"
      role="dialog"
      aria-label={`${a.name} – details`}
      data-up={at?.up ? "" : undefined}
      style={{ left: at?.x ?? 0, top: at?.y ?? 0, width: at?.w, visibility: at ? undefined : "hidden", "--ui-acr-c": color } as CSSProperties}
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          e.stopPropagation();
          onClose();
        }
      }}
    >
      <div className="ui-acr__panel-head">
        <span className="ui-acr__panel-name" dir="auto">
          {a.name}
        </span>
        <button type="button" className="ui-acr__panel-close" aria-label="Close" onClick={onClose}>
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <path d="M18 6L6 18M6 6L18 18" stroke="currentColor" strokeLinecap="round" strokeWidth="2" />
          </svg>
        </button>
      </div>
      {a.task && (
        <p className="ui-acr__panel-task" dir="auto" title={a.task}>
          {a.task}
        </p>
      )}
      {a.model && (
        <div className="ui-acr__panel-tools">
          <span className="ui-acr__chip" title={a.model}>
            {a.modelLogo && (
              <span className="ui-acr__chip-logo" aria-hidden="true">
                {a.modelLogo}
              </span>
            )}
            <span dir="auto">{a.model}</span>
          </span>
        </div>
      )}
      {(time || cost !== undefined || a.context !== undefined) && (
        <dl className="ui-acr__usage">
          {time && (
            <div>
              <dt>{running ? "Running" : "Time"}</dt>
              <dd>{time}</dd>
            </div>
          )}
          {cost !== undefined && (
            <div>
              <dt>Cost</dt>
              <dd>{formatCost(cost)}</dd>
            </div>
          )}
          {a.context !== undefined && (
            <div>
              <dt>Tokens</dt>
              <dd>{a.contextLimit ? kTokens(used(a)) : `${pct(a.context)}%`}</dd>
            </div>
          )}
        </dl>
      )}
      {!!a.tools?.length && (
        <div className="ui-acr__panel-tools">
          {a.tools.map((t) => (
            <span key={t.name} className="ui-acr__chip">
              <span className="ui-acr__chip-logo" aria-hidden="true">
                {t.logo}
              </span>
              <span dir="auto">{t.name}</span>
            </span>
          ))}
        </div>
      )}
      {a.last && (
        <p className="ui-acr__panel-last" dir="auto">
          <InArrow />
          <span>
            <b>{a.last.from}</b> {a.last.text}
          </span>
        </p>
      )}
      {onSteer &&
        (composing ? (
          <form
            className="ui-acr__say"
            onSubmit={(e) => {
              e.preventDefault();
              if (!text.trim()) return;
              onSteer("message", text.trim());
              setText("");
              setComposing(false);
            }}
          >
            <input
              ref={input}
              className="ui-acr__say-input"
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder={`Tell ${a.name}…`}
              aria-label={`Message to ${a.name}`}
              onKeyDown={(e) => {
                if (e.key === "Escape") {
                  e.stopPropagation();
                  setComposing(false);
                }
              }}
            />
            <button type="submit" className="ui-acr__btn" data-primary="" data-icon="" aria-label="Send" disabled={!text.trim()}>
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <path d="M12 19V5M12 5L6 11M12 5L18 11" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.2" />
              </svg>
            </button>
          </form>
        ) : (
          <div className="ui-acr__acts">
            <button type="button" className="ui-acr__btn" onClick={() => setComposing(true)}>
              Message
            </button>
            {acts.map((x) => (
              <button key={x.action} type="button" className="ui-acr__btn" data-primary={x.primary ? "" : undefined} onClick={() => onSteer(x.action)}>
                {x.label}
              </button>
            ))}
          </div>
        ))}
    </div>
  );
}

/** The project switcher, top left: the project's name with a chevron, and a list of the others with what's going on in them */
function ProjectSwitch({ projects, value, onChange }: { projects: CrewProject[]; value: string; onChange: (id: string) => void }) {
  const [open, setOpen] = useState(false);
  const [hi, setHi] = useState(0);
  const btn = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const uid = useId();
  const byKey = useRef(false);
  const cur = projects.find((p) => p.id === value) ?? projects[0];
  useEffect(() => {
    if (!open) return;
    setHi(Math.max(0, projects.findIndex((p) => p.id === cur.id)));
    // Opened by a click, the list takes the focus without a ring; by the keyboard, with one
    list.current?.focus({ focusVisible: byKey.current } as FocusOptions);
    const away = (e: PointerEvent) => {
      const t = e.target as Node;
      if (!list.current?.contains(t) && !btn.current?.contains(t)) setOpen(false);
    };
    document.addEventListener("pointerdown", away);
    return () => document.removeEventListener("pointerdown", away);
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  const choose = (p: CrewProject, key = false) => {
    setOpen(false);
    btn.current?.focus({ focusVisible: key } as FocusOptions);
    if (p.id !== value) onChange(p.id);
  };
  return (
    <div className="ui-acr__proj">
      <button
        ref={btn}
        type="button"
        className="ui-acr__proj-btn"
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={(e) => {
          byKey.current = e.detail === 0;
          setOpen((o) => !o);
        }}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown" || e.key === "ArrowUp") {
            e.preventDefault();
            byKey.current = true;
            setOpen(true);
          }
        }}
      >
        <FolderIcon />
        <span className="ui-acr__proj-name" dir="auto">
          {cur.name}
        </span>
        <Chevron />
      </button>
      {open && (
        <div
          ref={list}
          className="ui-acr__proj-menu"
          role="listbox"
          tabIndex={-1}
          aria-label="Projects"
          aria-activedescendant={`${uid}-${hi}`}
          onKeyDown={(e) => {
            const n = projects.length;
            if (e.key === "ArrowDown") setHi((h) => (h + 1) % n);
            else if (e.key === "ArrowUp") setHi((h) => (h - 1 + n) % n);
            else if (e.key === "Home") setHi(0);
            else if (e.key === "End") setHi(n - 1);
            else if (e.key === "Enter" || e.key === " ") choose(projects[hi], true);
            else if (e.key === "Escape") {
              setOpen(false);
              btn.current?.focus();
            } else if (e.key === "Tab") setOpen(false);
            else return;
            if (e.key !== "Tab") e.preventDefault();
          }}
        >
          {projects.map((p, i) => (
            <div
              key={p.id}
              id={`${uid}-${i}`}
              role="option"
              aria-selected={p.id === cur.id}
              className="ui-acr__proj-item"
              data-hi={i === hi ? "" : undefined}
              onPointerMove={() => setHi(i)}
              onClick={() => choose(p)}
            >
              <FolderIcon />
              <span className="ui-acr__proj-label" dir="auto" title={p.name}>
                {p.name}
              </span>
              {p.needsYou ? (
                <span className="ui-acr__proj-meta" data-wait="">
                  {p.needsYou} needs you
                </span>
              ) : p.working ? (
                <span className="ui-acr__proj-meta">{p.working} working</span>
              ) : null}
              <span className="ui-acr__proj-check">{p.id === cur.id && <Check />}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/* ---------- Styles ---------- */

const css = /* css */ `
/* Colors and motion as variables – override them on .ui-acr */
.ui-acr {
  --ui-acr-tray: var(--aui-subtle, #f0f0f0);
  --ui-acr-card: var(--aui-surface, #ffffff);
  --ui-acr-strong: var(--aui-ink, #171717);
  --ui-acr-ink: var(--aui-ink, #171717);
  --ui-acr-text: var(--aui-muted, #6b6b6b);
  --ui-acr-muted: var(--aui-muted, #8a8a8a);
  --ui-acr-line: var(--aui-border, #ececec);
  --ui-acr-fill: var(--aui-subtle, #f5f5f5);
  --ui-acr-tag: #f7f7f7;
  --ui-acr-dot: #ffffff;
  --ui-acr-blue: rgba(0, 96, 226, 0.78);
  /* The connectors: Agent Tree's soft blue with hollow dots; the handoff light a deeper blue */
  --ui-acr-link: #83c7fe;
  --ui-acr-light: var(--aui-blue, #0190fe);
  --ui-acr-brand-bg: #eaf1ff;
  --ui-acr-brand-fg: #2456d6;
  --ui-acr-ok-bg: #e6f6ed;
  --ui-acr-ok-fg: var(--aui-success, #1e8a4f);
  --ui-acr-warn-bg: #fff1e0;
  --ui-acr-warn-fg: var(--aui-warning, #b25e00);
  --ui-acr-danger-bg: #fdecea;
  --ui-acr-danger-fg: var(--aui-danger, #c4320a);
  --ui-acr-orange: var(--aui-orange, #f28a2e);
  --ui-acr-red: var(--aui-red, #f04438);
  --ui-acr-focus: rgba(0, 96, 226, 0.7);
  --ui-acr-floor-veil: rgba(255, 255, 255, 0.4);
  --ui-acr-shadow: 0 0 0 1px var(--ui-acr-line), 0 1px 2px rgba(0, 0, 0, 0.04);
  --ui-acr-card-w: 222px;
  --ui-acr-indent: 24px;
  --ui-acr-ease: var(--aui-ease, cubic-bezier(0.22, 1, 0.36, 1));
  position: relative;
  box-sizing: border-box;
  width: 100%;
  font-family: var(--aui-font, "Inter", ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif);
  font-size: 14px;
  line-height: 20px;
  letter-spacing: -0.006em;
  color: var(--ui-acr-text);
  text-align: left;
  -webkit-font-smoothing: antialiased;
}
.ui-acr *, .ui-acr *::before, .ui-acr *::after { box-sizing: border-box; }
.ui-acr p { margin: 0; }
.ui-acr svg { display: block; flex: none; }

.ui-acr__bar { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; min-width: 0; margin: 0 4px 18px; }
.ui-acr__title { flex: 1 1 0; min-width: min(160px, 100%); overflow: hidden; white-space: nowrap; text-overflow: ellipsis; font-weight: 600; color: var(--ui-acr-ink); }
.ui-acr__sum { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 4px 12px; margin-left: auto; font-size: 12.5px; line-height: 18px; color: var(--ui-acr-muted); font-variant-numeric: tabular-nums; }
.ui-acr__sum-run { color: var(--ui-acr-brand-fg); }
.ui-acr__sum-wait { color: var(--ui-acr-warn-fg); }

/* ----- The tree ----- */
.ui-acr__tree { position: relative; display: grid; justify-items: center; }
.ui-acr__links { position: absolute; top: 0; left: 0; overflow: visible; pointer-events: none; }
/* Each connector in its parent agent's color, lightened like Agent Tree's soft blue */
.ui-acr__link { fill: none; stroke: color-mix(in srgb, var(--ui-acr-lc, var(--ui-acr-light)) 50%, var(--ui-acr-card)); stroke-width: 1.75; stroke-linecap: round; transition: opacity 500ms ease; }
.ui-acr__link[data-rest] { opacity: 0.55; }
.ui-acr__dots { z-index: 2; }
.ui-acr__dot { fill: var(--ui-acr-dot); stroke: color-mix(in srgb, var(--ui-acr-lc, var(--ui-acr-light)) 50%, var(--ui-acr-card)); stroke-width: 1.75; }
/* A handoff: a short, deeper blue light with a soft glow, running along the connector */
/* Each of the stacked dashes is faint – together they run from 0% at the ends to full in the middle */
.ui-acr__light path { fill: none; stroke: var(--ui-acr-lc, var(--ui-acr-light)); filter: drop-shadow(0 0 1.5px color-mix(in srgb, var(--ui-acr-lc, var(--ui-acr-light)) 30%, transparent)); stroke-width: 1.5; stroke-linecap: butt; stroke-opacity: 0.2; opacity: 0; }

.ui-acr__root { position: relative; z-index: 1; }
.ui-acr__level { position: relative; z-index: 1; display: flex; align-items: flex-start; justify-content: center; gap: 8px; width: 100%; margin-top: 40px; }
.ui-acr__level > .ui-acr__hang { flex: none; width: calc(var(--ui-acr-card-w) + var(--ui-acr-indent) * var(--ui-acr-col, 1)); }
.ui-acr[data-wide] .ui-acr__root { margin-right: var(--ui-acr-indent); }
.ui-acr__hang { display: grid; align-content: start; gap: 10px; }
.ui-acr__below { display: grid; gap: 10px; padding-left: var(--ui-acr-indent); }
.ui-acr__node { width: var(--ui-acr-card-w); }
/* Narrow: every level indented under its parent, the cards as wide as there is room */
.ui-acr:not([data-wide]) .ui-acr__tree { justify-items: stretch; container-type: inline-size; }
.ui-acr:not([data-wide]) .ui-acr__level { display: grid; justify-content: stretch; gap: 10px; margin-top: 10px; padding-left: var(--ui-acr-indent); }
.ui-acr:not([data-wide]) .ui-acr__level > .ui-acr__hang { width: auto; }
.ui-acr:not([data-wide]) .ui-acr__node { width: auto; }

/* ----- One agent: the gray tray with a white card on it, like every component of the library ----- */
.ui-acr__node { position: relative; display: grid; padding: 4px; border-radius: var(--aui-radius-lg, 16px); background: var(--ui-acr-tray); outline: none; }
.ui-acr__card { position: relative; display: grid; gap: 6px; min-width: 0; padding: 9px 10px 10px; border-radius: calc(var(--aui-radius-lg, 16px) - 4px); background: var(--aui-surface, var(--ui-acr-card)); box-shadow: var(--aui-shadow-card, var(--ui-acr-shadow)); transition: box-shadow 200ms ease; }
.ui-acr__node:focus-visible { outline: 2px solid var(--ui-acr-focus); outline-offset: 2px; }
.ui-acr__node { cursor: pointer; }
.ui-acr__node:hover .ui-acr__card, .ui-acr__node[data-open] .ui-acr__card { box-shadow: 0 0 0 1px var(--aui-border-strong, #e0e0e0), 0 4px 12px -4px rgba(0, 0, 0, 0.1); }
/* A handoff arrives: a soft blue floor of light starts full where the connector enters, spreads across the card and fades */
/* Affectui's Gradient Floor, turned toward the edge the light came in by: it arrives full, rises across the card and fades */
/* Its colors come from the agent it reaches: a light tint at the crest, the color itself, a deeper shade below */
.ui-acr__got {
  --ui-acr-floor-1: color-mix(in srgb, color-mix(in srgb, var(--ui-acr-c) 55%, #fff) 55%, transparent);
  --ui-acr-floor-2: color-mix(in srgb, var(--ui-acr-c) 50%, transparent);
  --ui-acr-floor-3: color-mix(in srgb, color-mix(in srgb, var(--ui-acr-c) 85%, #000) 45%, transparent);
}
.ui-acr__got { position: absolute; inset: 0; z-index: 0; overflow: hidden; border-radius: inherit; pointer-events: none; container-type: size; isolation: isolate; }
.ui-acr__floor { position: absolute; top: 0; left: 0; width: 100cqw; height: 100cqh; container-type: inline-size; animation: ui-acr-got ${FLOOR}ms cubic-bezier(0.22, 1, 0.36, 1) both; }
.ui-acr__floor-turn { position: absolute; inset: 0; container-type: inline-size; }
.ui-acr__got[data-side="top"] .ui-acr__floor-turn { transform: rotate(180deg); }
.ui-acr__got[data-side="left"] .ui-acr__floor-turn { inset: auto; top: 0; left: 0; width: 100cqh; height: 100cqw; transform-origin: 0 0; transform: translateX(100cqw) rotate(90deg); }
/* One size whichever edge it comes in by – the same width along the edge, the same rise – so it looks alike from the top, the side or below */
.ui-acr__floor-rise { position: absolute; top: 0; bottom: 0; left: 50%; width: ${EDGE}px; margin-left: -${EDGE / 2}px; container-type: inline-size; }
.ui-acr__gf { position: absolute; pointer-events: none; }
/* A white veil over the floor – the blues come out lighter, as if seen through frosted white */
.ui-acr__floor::after { content: ""; position: absolute; inset: 0; background: var(--ui-acr-floor-veil); }
.ui-acr__gf--color { left: ${u(-290)}; bottom: ${u(-484.5)}; width: ${u(2864.5)}; height: ${u(931.5)}; }
.ui-acr__gf--light { left: ${u(-65)}; bottom: ${u(-507)}; width: ${u(2414)}; height: ${u(785)}; mix-blend-mode: plus-lighter; }
.ui-acr__gf-bleed { position: absolute; inset: -31.27% -10.17%; transform-origin: 50% 70%; }
.ui-acr__gf-bleed svg { position: absolute; inset: 0; display: block; width: 100%; height: 100%; overflow: visible; }
.ui-acr__gf--color svg { filter: blur(${u(145.65)}); }
.ui-acr__gf--light svg { filter: blur(${u(122.74)}); }
.ui-acr__gf--color .ui-acr__gf-bleed { animation: ui-acr-gf-color ${FLOOR}ms ease-in-out both; }
.ui-acr__gf--light .ui-acr__gf-bleed { animation: ui-acr-gf-light ${FLOOR}ms ease-in-out both; }
.ui-acr__card > :not(.ui-acr__got) { position: relative; z-index: 1; }

.ui-acr__top { display: flex; align-items: center; gap: 8px; min-width: 0; }
.ui-acr__avatar { display: grid; flex: none; place-items: center; width: 24px; height: 24px; border-radius: 8px; background: var(--ui-acr-card); box-shadow: 0 0 0 1px var(--ui-acr-line), 0 1px 2px rgba(0, 0, 0, 0.06); }
.ui-acr__avatar > svg { width: 14px; height: 14px; }
.ui-acr__mark { display: grid; grid-template-columns: repeat(3, 3px); grid-auto-rows: 3px; gap: 1.5px; place-content: center; width: 16px; height: 16px; }
.ui-acr__mark i { border-radius: 0.75px; background: var(--ui-acr-c); opacity: 0; }
.ui-acr__mark i[data-on] { opacity: 1; }
.ui-acr__mark[data-busy] i { animation: ui-acr-pixel 1.2s ease-in-out infinite both; }
.ui-acr__mark[data-busy] i:not([data-on]) { opacity: 0.16; }
.ui-acr__who { display: grid; flex: 1; min-width: 0; }
.ui-acr__name { overflow: hidden; font-size: 13px; font-weight: 600; line-height: 17px; color: var(--ui-acr-ink); white-space: nowrap; text-overflow: ellipsis; }
.ui-acr__model { overflow: hidden; font-size: 11.5px; line-height: 15px; color: var(--ui-acr-muted); white-space: nowrap; text-overflow: ellipsis; }
.ui-acr__status { display: inline-flex; flex: none; align-self: start; align-items: center; gap: 3px; height: 20px; padding: 0 7px 0 5px; border-radius: 999px; background: var(--ui-acr-fill); font-size: 11px; font-weight: 500; line-height: 16px; color: var(--ui-acr-text); white-space: nowrap; }
.ui-acr__status[data-icon] { width: 20px; padding: 0; justify-content: center; align-self: center; }
.ui-acr__status[data-status="active"] { background: var(--ui-acr-brand-bg); color: var(--ui-acr-brand-fg); }
.ui-acr__status[data-status="waiting"] { background: var(--ui-acr-warn-bg); color: var(--ui-acr-warn-fg); }
.ui-acr__status[data-status="done"] { background: var(--ui-acr-ok-bg); color: var(--ui-acr-ok-fg); }
.ui-acr__status[data-status="failed"] { background: var(--ui-acr-danger-bg); color: var(--ui-acr-danger-fg); }
.ui-acr__status[data-status="paused"] { background: var(--ui-acr-fill); color: var(--ui-acr-text); }
.ui-acr__spin { animation: ui-acr-spin 900ms linear infinite; }

/* What it does: one line; while it works it shimmers */
.ui-acr__act { overflow: hidden; font-size: 12.5px; line-height: 17px; color: var(--ui-acr-text); white-space: nowrap; text-overflow: ellipsis; }
.ui-acr__node[data-status="waiting"] .ui-acr__act { color: var(--ui-acr-warn-fg); }
.ui-acr__node[data-status="failed"] .ui-acr__act { color: var(--ui-acr-danger-fg); }
.ui-acr__act[data-live] { background: linear-gradient(90deg, var(--ui-acr-text) 0 35%, var(--ui-acr-strong) 50%, var(--ui-acr-text) 65% 100%) 100% 0 / 260% 100%; -webkit-background-clip: text; background-clip: text; -webkit-text-fill-color: transparent; animation: ui-acr-shine 2s linear infinite; }

/* Context: a thin bar in the agent's color – orange from 80%, red from 95% */
.ui-acr__ctx { display: grid; grid-template-columns: minmax(0, 1fr) auto; align-items: center; gap: 8px; height: 14px; }
.ui-acr__meter { overflow: hidden; height: 3px; border-radius: 2px; background: var(--ui-acr-fill); }
.ui-acr__meter i { display: block; height: 100%; border-radius: inherit; background: var(--ui-acr-c); transition: width 700ms var(--ui-acr-ease), background-color 400ms ease; }
.ui-acr__ctx[data-tone="orange"] .ui-acr__meter i { background: var(--ui-acr-orange); }
.ui-acr__ctx[data-tone="red"] .ui-acr__meter i { background: var(--ui-acr-red); }
.ui-acr__num { font-size: 11.5px; line-height: 15px; color: var(--ui-acr-muted); font-variant-numeric: tabular-nums; }
.ui-acr__ctx[data-tone] .ui-acr__num { color: var(--ui-acr-warn-fg); }

/* Tools and the last handoff it got */
.ui-acr__foot { display: flex; align-items: center; gap: 8px; min-width: 0; height: 28px; padding: 2px 6px 0 6px; }
.ui-acr__tools { display: inline-flex; flex: none; }
.ui-acr__tool { display: grid; flex: none; place-items: center; width: 17px; height: 17px; border-radius: 5px; background: var(--ui-acr-card); box-shadow: 0 0 0 1px var(--ui-acr-line), 0 1px 2px rgba(0, 0, 0, 0.06); }
.ui-acr__tool + .ui-acr__tool { margin-left: -5px; }
.ui-acr__tool > svg { width: 10px; height: 10px; }
.ui-acr__tool--more { width: auto; min-width: 16px; padding: 0 3px; font-size: 9px; font-weight: 600; line-height: 16px; color: var(--ui-acr-muted); font-variant-numeric: tabular-nums; }
.ui-acr__last { display: flex; flex: 1; align-items: center; gap: 4px; min-width: 0; font-size: 11.5px; line-height: 15px; color: var(--ui-acr-muted); }
.ui-acr__last > svg { width: 11px; height: 11px; color: var(--ui-acr-muted); }
/* A long sender gives way too – it keeps at most 60% of the line, so the message still shows */
.ui-acr__last b { flex: 0 0 auto; min-width: 0; max-width: 60%; overflow: hidden; font-weight: 500; color: var(--ui-acr-text); white-space: nowrap; text-overflow: ellipsis; }
.ui-acr__last span { overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }

/* ----- Details under a card, as wide as the card ----- */
.ui-acr__panel { position: fixed; inset: auto; margin: 0; border: 0; color: var(--ui-acr-text); font-family: var(--aui-font, "Inter", "InterVariable", ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif); -webkit-font-smoothing: antialiased; overflow: visible; display: grid; gap: 8px; padding: 12px; border-radius: var(--aui-radius-lg, 16px); background: var(--aui-overlay, var(--ui-acr-card)); box-shadow: var(--aui-shadow-popover, 0 0 0 1px var(--ui-acr-line), 0 16px 32px -12px rgba(0, 0, 0, 0.2)); font-size: 12.5px; line-height: 17px; letter-spacing: -0.006em; animation: ui-acr-pop 200ms var(--ui-acr-ease) both; }
.ui-acr__panel[data-up] { animation-name: ui-acr-pop-up; }
.ui-acr__panel:not(:popover-open) { display: none; }
.ui-acr__panel *, .ui-acr__panel *::before, .ui-acr__panel *::after { box-sizing: border-box; }
.ui-acr__panel p { margin: 0; }
.ui-acr__panel-head { display: flex; align-items: center; gap: 8px; min-width: 0; }
.ui-acr__panel-name { flex: 1; min-width: 0; overflow: hidden; font-size: 13px; font-weight: 600; color: var(--ui-acr-ink); white-space: nowrap; text-overflow: ellipsis; }
.ui-acr__panel-close { display: grid; flex: none; place-items: center; width: 20px; height: 20px; margin: -2px -3px -2px 0; padding: 0; border: 0; border-radius: 5px; background: none; color: var(--ui-acr-muted); cursor: pointer; transition: background-color 140ms ease, color 140ms ease; }
.ui-acr__panel-close:hover { background: var(--ui-acr-fill); color: var(--ui-acr-ink); }
.ui-acr__panel-close:focus-visible { outline: 2px solid var(--ui-acr-focus); outline-offset: 2px; }
.ui-acr__panel-task { display: -webkit-box; overflow: hidden; color: var(--ui-acr-text); overflow-wrap: anywhere; -webkit-box-orient: vertical; -webkit-line-clamp: 3; }
/* Usage: time, cost and tokens side by side, a small label over each number */
.ui-acr__usage { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; margin: 0; padding: 8px 0; border-block: 1px solid var(--ui-acr-line); }
.ui-acr__usage > div { display: grid; gap: 1px; min-width: 0; }
.ui-acr__usage dt { font-size: 11px; line-height: 14px; color: var(--ui-acr-muted); }
.ui-acr__usage dd { margin: 0; overflow: hidden; font-weight: 600; color: var(--ui-acr-ink); font-variant-numeric: tabular-nums; white-space: nowrap; text-overflow: ellipsis; }
.ui-acr__panel-last { display: flex; gap: 5px; color: var(--ui-acr-muted); overflow-wrap: anywhere; }
.ui-acr__panel-last > svg { flex: none; width: 11px; height: 11px; margin-top: 2px; }
.ui-acr__panel-last b { font-weight: 500; color: var(--ui-acr-text); }
.ui-acr__panel-tools { display: flex; flex-wrap: wrap; gap: 4px; }
/* Tags on a lighter gray than the status */
.ui-acr__chip { display: inline-flex; align-items: center; gap: 5px; max-width: 100%; height: 24px; padding: 0 9px 0 7px; border-radius: 999px; background: var(--ui-acr-tag); color: var(--ui-acr-text); }
.ui-acr__chip > span:last-child { overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
.ui-acr__chip-logo { display: grid; flex: none; place-items: center; width: 12px; height: 12px; }
.ui-acr__chip-logo > svg { width: 12px; height: 12px; }

/* Steering, at the foot of the details */
.ui-acr__acts { display: flex; gap: 6px; padding-top: 2px; }
.ui-acr__btn { display: inline-flex; flex: 1 1 0; align-items: center; justify-content: center; gap: 5px; min-width: 0; height: 30px; margin: 0; padding: 0 10px; border: 0; border-radius: var(--aui-radius, 10px); background: var(--aui-surface, var(--ui-acr-card)); box-shadow: 0 0 0 1px var(--ui-acr-line), 0 1px 2px rgba(0, 0, 0, 0.04); font: inherit; font-size: 12.5px; font-weight: 500; color: var(--ui-acr-ink); white-space: nowrap; cursor: pointer; transition: background-color 140ms ease, opacity 140ms ease; }
.ui-acr__btn:hover { background: var(--ui-acr-fill); }
.ui-acr__btn[data-primary] { background: var(--aui-primary, var(--ui-acr-ink)); box-shadow: none; color: var(--aui-on-primary, #fcfcfc); }
.ui-acr__btn[data-primary]:hover { opacity: 0.88; }
.ui-acr__btn:disabled { opacity: 0.4; cursor: default; }
.ui-acr__btn:focus-visible { outline: 2px solid var(--ui-acr-focus); outline-offset: 2px; }
.ui-acr__btn[data-icon] { flex: none; width: 30px; padding: 0; }
.ui-acr__say { display: flex; gap: 6px; margin: 0; padding-top: 2px; }
.ui-acr__say-input { flex: 1; min-width: 0; height: 30px; margin: 0; padding: 0 10px; border: 0; border-radius: var(--aui-radius, 10px); background: var(--ui-acr-card); box-shadow: inset 0 0 0 1px var(--ui-acr-line); font: inherit; font-size: 12px; color: var(--ui-acr-ink); outline: none; transition: box-shadow 140ms ease; }
.ui-acr__say-input::placeholder { color: var(--ui-acr-muted); }
.ui-acr__say-input:focus { box-shadow: inset 0 0 0 1px var(--aui-border-strong, #cfcfcf); }

/* ----- The project switcher ----- */
.ui-acr__proj { position: relative; flex: 0 1 auto; min-width: 0; margin: 0 auto 0 -8px; }
.ui-acr__proj-btn { display: inline-flex; align-items: center; gap: 6px; max-width: 100%; height: 30px; margin: 0; padding: 0 8px 0 9px; border: 0; border-radius: 999px; background: none; font: inherit; font-weight: 600; color: var(--ui-acr-ink); cursor: pointer; transition: background-color 140ms ease; }
.ui-acr__proj-btn:hover, .ui-acr__proj-btn[aria-expanded="true"] { background: var(--ui-acr-fill); }
.ui-acr__proj-btn:focus-visible { outline: 2px solid var(--ui-acr-focus); outline-offset: 2px; }
.ui-acr__proj-btn > svg:first-child { color: var(--ui-acr-muted); }
.ui-acr__proj-name { min-width: 0; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
.ui-acr__chev { color: var(--ui-acr-muted); transition: transform 200ms var(--ui-acr-ease); }
.ui-acr__proj-btn[aria-expanded="true"] .ui-acr__chev { transform: rotate(180deg); }
.ui-acr__proj-menu { position: absolute; top: calc(100% + 6px); left: 0; z-index: 8; display: grid; gap: 1px; width: 310px; max-width: calc(100vw - 32px); padding: 6px; border-radius: var(--aui-radius-lg, 16px); background: var(--aui-overlay, var(--ui-acr-card)); box-shadow: var(--aui-shadow-popover, 0 0 0 1px var(--ui-acr-line), 0 16px 32px -12px rgba(0, 0, 0, 0.2)); outline: none; animation: ui-acr-pop 180ms var(--ui-acr-ease) both; }
.ui-acr__proj-menu:focus-visible { outline: 2px solid var(--ui-acr-focus); outline-offset: 2px; }
.ui-acr__proj-item { display: flex; align-items: center; gap: 8px; min-width: 0; height: 34px; padding: 0 10px; border-radius: 10px; font-size: 13.5px; color: var(--ui-acr-ink); cursor: pointer; }
.ui-acr__proj-item[data-hi] { background: var(--ui-acr-fill); }
.ui-acr__proj-item > svg:first-child { flex: none; color: var(--ui-acr-muted); }
.ui-acr__proj-label { flex: 1; min-width: 0; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
.ui-acr__proj-meta { flex: none; font-size: 11px; color: var(--ui-acr-muted); font-variant-numeric: tabular-nums; }
.ui-acr__proj-meta[data-wait] { color: var(--ui-acr-warn-fg); }
.ui-acr__proj-check { display: grid; flex: none; place-items: center; width: 12px; color: var(--ui-acr-ink); }

/* A project's crew comes in: cards rise in, the connectors draw themselves */
.ui-acr__node { animation: ui-acr-in 380ms var(--ui-acr-ease) both; }
.ui-acr__link { stroke-dasharray: 1 1; animation: ui-acr-draw 520ms var(--ui-acr-ease) 120ms both; }

.ui-acr__sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }

@keyframes ui-acr-in { from { opacity: 0; transform: translateY(6px) scale(0.98); } }
@keyframes ui-acr-draw { from { stroke-dashoffset: 1; } to { stroke-dashoffset: 0; } }
@keyframes ui-acr-pop { from { opacity: 0; transform: translateY(-4px) scale(0.98); } }
@keyframes ui-acr-pop-up { from { opacity: 0; transform: translateY(4px) scale(0.98); } }
@keyframes ui-acr-pixel { 0%, 100% { opacity: 1; } 50% { opacity: 0.2; } }
@keyframes ui-acr-shine { from { background-position: 100% 0; } to { background-position: 0 0; } }
@keyframes ui-acr-spin { to { transform: rotate(360deg); } }
/* Arrives at full strength at the edge, rises across the card while it fades */
@keyframes ui-acr-got { 0%, 30% { opacity: 1; } 100% { opacity: 0; } }
@keyframes ui-acr-gf-color { 0% { transform: translate(0, 0) scale(1, 1); } 100% { transform: translate(${u(-120)}, ${u(-860)}) scale(1.08, 2); } }
@keyframes ui-acr-gf-light { 0% { transform: translate(0, 0) scale(1, 1); } 100% { transform: translate(${u(-100)}, ${u(-760)}) scale(1.04, 1.8); } }

/* Touch screens: buttons, the close button and the projects big enough to tap */
@media (hover: none) and (pointer: coarse) {
  .ui-acr__btn, .ui-acr__say-input { height: 36px; }
  .ui-acr__btn[data-icon] { width: 36px; }
  .ui-acr__panel-close { width: 32px; height: 32px; margin: -8px -8px -8px 0; }
  .ui-acr__proj-btn { height: 36px; }
  .ui-acr__proj-item { height: 44px; }
}
/* Phones: the switcher's list may use the whole width */
@media (max-width: 480px) {
  .ui-acr__proj-menu { width: min(320px, calc(100vw - 24px)); }
}

@media (prefers-reduced-motion: reduce) {
  .ui-acr *, .ui-acr *::before, .ui-acr *::after { animation: none !important; transition: none !important; }
  .ui-acr__act[data-live] { background: none; -webkit-text-fill-color: currentColor; }
  .ui-acr__got { display: none; }
}

/* Dark mode: follows a .dark class or data-theme="dark" on any ancestor, e.g. <html> */
:where(.dark, [data-theme="dark"]) .ui-acr {
  --ui-acr-tray: var(--aui-subtle, #19191c);
  --ui-acr-card: var(--aui-surface, #232326);
  --ui-acr-dot: #111113;
  --ui-acr-strong: var(--aui-ink, #ededed);
  --ui-acr-ink: var(--aui-ink, #ededed);
  --ui-acr-text: var(--aui-muted, #a1a1a6);
  --ui-acr-muted: var(--aui-muted, #7c7c82);
  --ui-acr-line: var(--aui-border, #2a2a2e);
  --ui-acr-fill: var(--aui-subtle, #26262a);
  --ui-acr-tag: #2a2a2e;
  --ui-acr-blue: rgba(77, 141, 255, 0.85);
  --ui-acr-link: rgba(79, 176, 254, 0.55);
  --ui-acr-light: #4fb0fe;
  --ui-acr-brand-bg: #16243f;
  --ui-acr-brand-fg: #8ab4ff;
  --ui-acr-ok-bg: #123020;
  --ui-acr-ok-fg: #6fd398;
  --ui-acr-warn-bg: #3a2610;
  --ui-acr-warn-fg: #ffb35c;
  --ui-acr-danger-bg: #3b1c14;
  --ui-acr-danger-fg: #ff7a6b;
  --ui-acr-orange: #f2a15c;
  --ui-acr-red: #ff6b61;
  --ui-acr-focus: rgba(77, 141, 255, 0.8);
  --ui-acr-shadow: 0 0 0 1px var(--ui-acr-line), 0 1px 2px rgba(0, 0, 0, 0.3);
}
:where(.dark, [data-theme="dark"]) .ui-acr__node:hover .ui-acr__card, :where(.dark, [data-theme="dark"]) .ui-acr__node[data-open] .ui-acr__card { box-shadow: 0 0 0 1px var(--aui-border-strong, #34343a), 0 4px 12px -4px rgba(0, 0, 0, 0.5); }
/* On a dark card the white layer would wash the floor out – it only lifts it a little */
:where(.dark, [data-theme="dark"]) .ui-acr__gf--light { opacity: 0.2; }
:where(.dark, [data-theme="dark"]) .ui-acr { --ui-acr-floor-veil: transparent; }
`;
