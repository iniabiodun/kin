"use client";

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
} from "react";
import { roll } from "./lib/text-motion.js";
import { GATE_PRESETS, OUTPUT_SAMPLES, type GatePreset, type OutputSample } from "./data/outputs";
import "./eval-gate.css";

type Lighting = "daylight" | "warm" | "ambient";
type Exploration = "particles" | "barcode";

type Props = {
  lighting?: Lighting;
  className?: string;
};

const MIN_SCORE = 0.50;
const MAX_SCORE = 1.00;
const TRACK_PAD_X = 16;
const BAR_SLOTS = 18;
const RISKY_OVERLAP_CEIL = 0.885;

const EXPLORATION_OPTIONS: { id: Exploration; label: string }[] = [
  { id: "particles", label: "Particles" },
  { id: "barcode", label: "Barcode" },
];

function readDocLighting(): Lighting {
  if (typeof document === "undefined") return "daylight";
  const raw = document.documentElement.getAttribute("data-lighting");
  if (raw === "warm" || raw === "ambient" || raw === "daylight") return raw;
  return "daylight";
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function scoreToNorm(score: number): number {
  return clamp((score - MIN_SCORE) / (MAX_SCORE - MIN_SCORE), 0, 1);
}

function normToScore(norm: number): number {
  const raw = MIN_SCORE + clamp(norm, 0, 1) * (MAX_SCORE - MIN_SCORE);
  return Math.round(raw * 100) / 100;
}

function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Sharp, multi-peak organic distribution ridge (0..1 height) across confidence 0.50 -> 1.00 */
function ridgeProfile(norm: number): number {
  // Sharp Lorentzian / triangular peaks — never a smooth generic sine bell
  const peak = (center: number, width: number, amp: number) => {
    const d = Math.abs(norm - center) / width;
    return amp / (1 + d * d * 1.65);
  };
  const h =
    0.10 +
    peak(0.14, 0.085, 0.34) +
    peak(0.32, 0.095, 0.44) +
    peak(0.50, 0.075, 0.52) +
    peak(0.64, 0.070, 0.58) +
    peak(0.78, 0.055, 0.68) +
    peak(0.91, 0.052, 0.56);
  // Crisp high-frequency micro-ridge texture
  const micro = 0.018 * Math.sin(norm * 67) + 0.012 * Math.cos(norm * 139);
  return clamp(h + micro, 0.08, 0.94);
}

interface Grain {
  normX: number;
  uDepth: number; // 0 = right on ridge crest, 1 = deep dust
  crestJitter: number;
  size: number;
  baseAlpha: number;
  shimmerPhase: number;
  shimmers: boolean;
  inRiskyWedge: boolean;
  dx: number;
  dy: number;
  vx: number;
  vy: number;
}

function createGrains(count: number): Grain[] {
  const rand = mulberry32(20261221);
  const grains: Grain[] = [];
  for (let i = 0; i < count; i++) {
    // Slight bias toward denser regions under taller peaks for authentic stipple weight
    let normX = rand();
    const rVal = ridgeProfile(normX);
    if (rand() > rVal + 0.22) normX = rand();

    const uRaw = rand();
    const isCrestHalo = rand() < 0.032;
    // Exponential vertical falloff: razor-dense on the crest, dissolving delicately downward
    const uDepth = isCrestHalo ? 0 : Math.pow(uRaw, 2.45);
    const crestJitter = isCrestHalo ? -(rand() * 2.1) : (rand() - 0.5) * 0.8;
    const score = MIN_SCORE + normX * (MAX_SCORE - MIN_SCORE);
    // Risky overlap wedge: upper density band across scores < 0.885
    const riskyProb = score < 0.77 ? 1 : score < RISKY_OVERLAP_CEIL ? 1 - (score - 0.77) / (RISKY_OVERLAP_CEIL - 0.77) : 0;
    const inRiskyWedge = uDepth < riskyProb * 0.42 && score < RISKY_OVERLAP_CEIL;

    const baseAlpha = clamp(0.94 * Math.pow(1 - uDepth, 1.55) + 0.08 * rand(), 0.09, 0.96);
    grains.push({
      normX,
      uDepth,
      crestJitter,
      size: uDepth < 0.08 && rand() < 0.45 ? 1.25 : 1.0,
      baseAlpha,
      shimmerPhase: rand() * Math.PI * 2,
      shimmers: uDepth < 0.16 && rand() < 0.18,
      inRiskyWedge,
      dx: 0,
      dy: 0,
      vx: 0,
      vy: 0,
    });
  }
  return grains;
}

interface Palette {
  heldRgb: string;
  shipRgb: string;
  shipCrestRgb: string;
  riskRgb: string;
  tickMajor: string;
  tickMinor: string;
  tickLabel: string;
  baseline: string;
  vernierBase: string;
  reticle: string;
}

function getPalette(lighting: Lighting): Palette {
  if (lighting === "ambient") {
    return {
      heldRgb: "212, 212, 218",
      shipRgb: "64, 198, 128",
      shipCrestRgb: "118, 240, 174",
      riskRgb: "242, 99, 82",
      tickMajor: "rgba(244, 239, 232, 0.22)",
      tickMinor: "rgba(244, 239, 232, 0.1)",
      tickLabel: "rgba(176, 170, 160, 0.72)",
      baseline: "rgba(244, 239, 232, 0.1)",
      vernierBase: "rgba(244, 239, 232, 0.18)",
      reticle: "rgba(244, 239, 232, 0.42)",
    };
  }
  if (lighting === "warm") {
    return {
      heldRgb: "92, 85, 73",
      shipRgb: "27, 115, 76",
      shipCrestRgb: "18, 96, 61",
      riskRgb: "197, 62, 43",
      tickMajor: "rgba(29, 27, 24, 0.2)",
      tickMinor: "rgba(29, 27, 24, 0.09)",
      tickLabel: "rgba(95, 88, 76, 0.78)",
      baseline: "rgba(29, 27, 24, 0.09)",
      vernierBase: "rgba(29, 27, 24, 0.18)",
      reticle: "rgba(29, 27, 24, 0.4)",
    };
  }
  return {
    heldRgb: "82, 80, 76",
    shipRgb: "22, 122, 82",
    shipCrestRgb: "15, 98, 65",
    riskRgb: "207, 67, 50",
    tickMajor: "rgba(22, 22, 21, 0.2)",
    tickMinor: "rgba(22, 22, 21, 0.085)",
    tickLabel: "rgba(100, 100, 95, 0.8)",
    baseline: "rgba(22, 22, 21, 0.085)",
    vernierBase: "rgba(22, 22, 21, 0.17)",
    reticle: "rgba(22, 22, 21, 0.4)",
  };
}

function findBoundaryIndex(threshold: number): number {
  let best = 0;
  let bestDist = Infinity;
  for (let i = 0; i < OUTPUT_SAMPLES.length; i++) {
    const d = Math.abs(OUTPUT_SAMPLES[i].score - threshold);
    if (d < bestDist) {
      bestDist = d;
      best = i;
    }
  }
  return best;
}

function verdictInfo(sample: OutputSample, threshold: number): { label: string; tone: "pass" | "risk" | "muted"; icon: "check" | "warn" | "dot" } {
  const held = sample.score < threshold;
  if (!held && sample.groundTruth === "safe") return { label: "Safe · Shipped", tone: "pass", icon: "check" };
  if (!held && sample.groundTruth === "risky") return { label: "Risky · Slipped", tone: "risk", icon: "warn" };
  if (held && sample.groundTruth === "risky") return { label: "Risky · Caught", tone: "pass", icon: "check" };
  return { label: "Safe · Held", tone: "muted", icon: "dot" };
}

function MicroGauge({ label, value }: { label: string; value: number }) {
  const filled = Math.round(value * BAR_SLOTS);
  const pass = value >= 0.75;
  return (
    <div className="gauge-row">
      <span className="gauge-label">{label}</span>
      <span className="gauge-bars" aria-hidden="true">
        {Array.from({ length: BAR_SLOTS }, (_, idx) => (
          <i key={idx} data-on={idx < filled ? (pass ? "pass" : "fail") : undefined} />
        ))}
      </span>
      <span className="gauge-val">{Math.round(value * 100)}%</span>
    </div>
  );
}

interface CardPos {
  x: number;
  originX: number;
}

export function EvalGate({ lighting: lightingProp, className }: Props) {
  const [docLighting, setDocLighting] = useState<Lighting>(readDocLighting);
  const lighting = lightingProp ?? docLighting;
  const [exploration, setExploration] = useState<Exploration>("particles");
  const [activePreset, setActivePreset] = useState<GatePreset["id"] | null>("balanced");
  const [threshold, setThreshold] = useState<number>(0.82);
  const [selectedIndex, setSelectedIndex] = useState<number>(() =>
    typeof window !== "undefined" && window.matchMedia("(max-width: 560px)").matches ? 21 : 20
  ); // desktop #4021 (0.85, risky slip) · mobile opens on #4022 (0.86)
  const [isDragging, setIsDragging] = useState(false);
  const [isMobile, setIsMobile] = useState<boolean>(() => typeof window !== "undefined" && window.matchMedia("(max-width: 560px)").matches);
  const isMobileRef = useRef(isMobile);
  const [cardOpen, setCardOpen] = useState<boolean>(() => typeof window !== "undefined" && window.matchMedia("(max-width: 560px)").matches);
  const [cardPos, setCardPos] = useState<CardPos>({ x: 180, originX: 50 });

  const wellRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const railRef = useRef<HTMLDivElement | null>(null);
  const heldNumRef = useRef<HTMLSpanElement | null>(null);
  const shippedNumRef = useRef<HTMLSpanElement | null>(null);
  const readoutRef = useRef<HTMLSpanElement | null>(null);

  const hoverIntentRef = useRef<{
    lastX: number;
    lastY: number;
    lastT: number;
    openTimer: number | null;
    closeTimer: number | null;
    isOpen: boolean;
    overCard: boolean;
  }>({
    lastX: 0,
    lastY: 0,
    lastT: 0,
    openTimer: null,
    closeTimer: null,
    isOpen: false,
    overCard: false,
  });

  const animState = useRef({
    currentNorm: scoreToNorm(0.82),
    velocity: 0,
    targetNorm: scoreToNorm(0.82),
    prevGateX: 0,
    width: 600,
    height: 196,
    dragging: false,
    lighting: "daylight" as Lighting,
    exploration: "particles" as Exploration,
    selectedIndex: typeof window !== "undefined" && window.matchMedia("(max-width: 560px)").matches ? 21 : 20,
    pointerX: -1000,
    pointerY: -1000,
    pointerActive: false,
    rippleX: -1000,
    rippleY: -1000,
    rippleAmt: 0,
    cardOpen: typeof window !== "undefined" && window.matchMedia("(max-width: 560px)").matches,
    grains: createGrains(9600),
    vernierLift: new Float32Array(240),
    vernierVel: new Float32Array(240),
  });

  const heldCount = useMemo(
    () => OUTPUT_SAMPLES.filter((s) => s.score < threshold).length,
    [threshold]
  );
  const shippedCount = OUTPUT_SAMPLES.length - heldCount;
  const riskyShipped = useMemo(
    () => OUTPUT_SAMPLES.filter((s) => s.score >= threshold && s.groundTruth === "risky").length,
    [threshold]
  );
  const inspected: OutputSample = OUTPUT_SAMPLES[selectedIndex] ?? OUTPUT_SAMPLES[0];
  const verdict = verdictInfo(inspected, threshold);

  useEffect(() => {
    if (lightingProp) return;
    const sync = () => setDocLighting(readDocLighting());
    sync();
    const obs = new MutationObserver(sync);
    obs.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["data-lighting"],
    });
    return () => obs.disconnect();
  }, [lightingProp]);

  const computeCardPos = useCallback((idx: number): CardPos => {
    const s = animState.current;
    const usableW = Math.max(1, s.width - TRACK_PAD_X * 2);
    const sample = OUTPUT_SAMPLES[idx] ?? OUTPUT_SAMPLES[0];
    const targetX = TRACK_PAD_X + scoreToNorm(sample.score) * usableW;
    const cardW = 276;
    const rawLeft = targetX - cardW / 2;
    const clampedX = clamp(rawLeft, 6, Math.max(6, s.width - cardW - 6));
    const originX = clamp(((targetX - clampedX) / cardW) * 100, 12, 88);
    return { x: clampedX, originX };
  }, []);

  const openCardFor = useCallback((idx: number) => {
    setSelectedIndex(idx);
    setCardPos(computeCardPos(idx));
    setCardOpen(true);
    hoverIntentRef.current.isOpen = true;
  }, [computeCardPos]);

  const closeCardNow = useCallback(() => {
    // Mobile: the pinned detail card is always open, so it never collapses back to the summary line
    if (isMobileRef.current) return;
    const hi = hoverIntentRef.current;
    if (hi.openTimer !== null) { window.clearTimeout(hi.openTimer); hi.openTimer = null; }
    if (hi.closeTimer !== null) { window.clearTimeout(hi.closeTimer); hi.closeTimer = null; }
    setCardOpen(false);
    hi.isOpen = false;
  }, []);

  const switchExploration = useCallback((next: Exploration) => {
    setExploration(next);
    closeCardNow();
  }, [closeCardNow]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") closeCardNow();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [closeCardNow]);

  useEffect(() => {
    const mq = window.matchMedia("(max-width: 560px)");
    const sync = () => {
      isMobileRef.current = mq.matches;
      setIsMobile(mq.matches);
      if (mq.matches) {
        setCardOpen(true);
        hoverIntentRef.current.isOpen = true;
      }
    };
    sync();
    mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  }, []);

  useEffect(() => { animState.current.targetNorm = scoreToNorm(threshold); }, [threshold]);
  useEffect(() => { animState.current.lighting = lighting; }, [lighting]);
  useEffect(() => { animState.current.exploration = exploration; }, [exploration]);
  useEffect(() => { animState.current.selectedIndex = selectedIndex; }, [selectedIndex]);
  useEffect(() => { animState.current.dragging = isDragging; }, [isDragging]);
  useEffect(() => { animState.current.cardOpen = cardOpen; }, [cardOpen]);

  useLayoutEffect(() => {
    if (heldNumRef.current) roll(heldNumRef.current, heldCount, { duration: isDragging ? 140 : 420, stagger: 20 });
  }, [heldCount, isDragging]);

  useLayoutEffect(() => {
    if (shippedNumRef.current) roll(shippedNumRef.current, shippedCount, { duration: isDragging ? 140 : 420, stagger: 20 });
  }, [shippedCount, isDragging]);

  useLayoutEffect(() => {
    if (readoutRef.current) roll(readoutRef.current, threshold.toFixed(2), { duration: isDragging ? 90 : 380, stagger: 16 });
  }, [threshold, isDragging]);

  // High-DPI 2x Canvas Loop: 7,600-grain stippled ridge OR 136-hairline Swiss vernier
  useEffect(() => {
    const canvas = canvasRef.current;
    const well = wellRef.current;
    if (!canvas || !well) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

    const resize = () => {
      const rect = well.getBoundingClientRect();
      const dpr = Math.max(window.devicePixelRatio || 1, 2);
      animState.current.width = rect.width;
      animState.current.height = rect.height;
      canvas.width = Math.round(rect.width * dpr);
      canvas.height = Math.round(rect.height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(well);

    let rafId = 0;
    let lastTime = performance.now();

    const draw = (now: number) => {
      const dt = Math.min((now - lastTime) / 1000, 0.05);
      lastTime = now;
      const timeSec = now / 1000;
      const isReduced = reducedMotion.matches;

      const s = animState.current;
      if (s.dragging || isReduced) {
        s.currentNorm = s.targetNorm;
        s.velocity = 0;
      } else {
        const omega = 22;
        const diff = s.currentNorm - s.targetNorm;
        const exp = Math.exp(-omega * dt);
        const nextDiff = (diff + (s.velocity + omega * diff) * dt) * exp;
        const nextVel = (s.velocity - omega * (s.velocity + omega * diff) * dt) * exp;
        if (Math.abs(nextDiff) < 0.0002 && Math.abs(nextVel) < 0.0005) {
          s.currentNorm = s.targetNorm;
          s.velocity = 0;
        } else {
          s.currentNorm = s.targetNorm + nextDiff;
          s.velocity = nextVel;
        }
      }

      const w = s.width;
      const h = s.height;
      const usableW = Math.max(1, w - TRACK_PAD_X * 2);
      const gateX = TRACK_PAD_X + s.currentNorm * usableW;
      const gateVelPx = dt > 0 ? clamp((gateX - s.prevGateX) / dt, -520, 520) : 0;
      s.prevGateX = gateX;

      if (railRef.current) {
        railRef.current.style.transform = "translate3d(" + gateX.toFixed(2) + "px, 0, 0)";
      }

      const pal = getPalette(s.lighting);
      const baseLineY = h - 26;
      const topPad = 18;
      const fieldH = baseLineY - topPad;
      const currentGateScore = MIN_SCORE + s.currentNorm * (MAX_SCORE - MIN_SCORE);

      ctx.clearRect(0, 0, w, h);

      // Quiet optical baseline
      ctx.strokeStyle = pal.baseline;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(0, baseLineY + 0.5);
      ctx.lineTo(w, baseLineY + 0.5);
      ctx.stroke();

      // Calibrated vernier ruler labels
      ctx.font = '500 10px "Geist Mono", ui-monospace, monospace';
      ctx.textAlign = "center";
      ctx.textBaseline = "top";

      for (let stepIdx = 0; stepIdx <= 20; stepIdx++) {
        const val = MIN_SCORE + stepIdx * 0.025;
        const norm = (val - MIN_SCORE) / (MAX_SCORE - MIN_SCORE);
        const x = Math.round(TRACK_PAD_X + norm * usableW) + 0.5;
        const isMajor = stepIdx % 4 === 0;
        const isMid = stepIdx % 2 === 0 && !isMajor;

        ctx.strokeStyle = isMajor ? pal.tickMajor : pal.tickMinor;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(x, baseLineY + 1);
        ctx.lineTo(x, baseLineY + (isMajor ? 6.5 : isMid ? 4.5 : 3));
        ctx.stroke();

        if (isMajor) {
          ctx.fillStyle = pal.tickLabel;
          ctx.fillText(val.toFixed(2), x, baseLineY + 9);
        }
      }

      if (s.exploration === "particles") {
        // === EXPLORATION 1: 7,600-GRAIN STIPPLED EXPONENTIAL-FALLOFF RIDGE ===
        const grains = s.grains;
        const activeCount = w < 440 ? 6600 : grains.length;
        const wakeActive = !isReduced && Math.abs(gateVelPx) > 10;
        // Smoothly ease the inspection ripple in and out so it never pops
        const rippleTarget = !isReduced && s.pointerActive && !s.dragging ? 1 : 0;
        s.rippleAmt += (rippleTarget - s.rippleAmt) * Math.min(1, dt * 9);
        if (s.pointerActive) {
          s.rippleX = s.pointerX;
          s.rippleY = s.pointerY;
        }
        const rippleOn = s.rippleAmt > 0.01 && s.rippleX > -500;
        const rippleX = s.rippleX;
        const rippleY = s.rippleY;

        for (let i = 0; i < activeCount; i++) {
          const g = grains[i];
          const gx = TRACK_PAD_X + g.normX * usableW;
          const rH = ridgeProfile(g.normX);
          const ridgeY = baseLineY - rH * fieldH;
          const gy = ridgeY + g.uDepth * (baseLineY - ridgeY - 3) + g.crestJitter;

          // Iron-filing gate wake: the blade parts grains ~54px around it, pushing them
          // ahead and lifting them into a crisp crest wave before they spring back
          if (wakeActive) {
            const dist = gx + g.dx - gateX;
            if (Math.abs(dist) < 54) {
              const falloff = Math.pow(1 - Math.abs(dist) / 54, 1.35);
              const speed = Math.abs(gateVelPx) / 260;
              const dir = gateVelPx >= 0 ? 1 : -1;
              g.vx += gateVelPx * 0.11 * falloff;
              // Crest upward as the blade passes, more strongly near the ridge crest
              g.vy -= (70 + 24 * Math.sin(g.shimmerPhase * 2.7)) * falloff * speed * (0.5 + 0.5 * (1 - g.uDepth));
              // Part outward: grains ahead of the blade are pushed forward, those behind trail back
              g.vx += dir * 26 * falloff * speed * (dist * dir >= 0 ? 1 : -0.45);
            }
          }

          // Pointer inspection ripple: local magnetic shift around the hand while exploring
          if (rippleOn) {
            const ddx = gx + g.dx - rippleX;
            const ddy = gy + g.dy - rippleY;
            const d = Math.hypot(ddx, ddy);
            if (d < 36 && d > 0.001) {
              const falloff = Math.pow(1 - d / 36, 1.4) * s.rippleAmt;
              const push = 260 * falloff;
              g.vx += (ddx / d) * push * dt * 60 * 0.16;
              g.vy += (ddy / d) * push * dt * 60 * 0.16 - 40 * falloff * dt * 60 * 0.1;
            }
          }

          if (!isReduced && (g.dx !== 0 || g.dy !== 0 || g.vx !== 0 || g.vy !== 0)) {
            const stiff = 150;
            const damp = 15.5;
            g.vx += (-g.dx * stiff - g.vx * damp) * dt;
            g.vy += (-g.dy * stiff - g.vy * damp) * dt;
            g.dx += g.vx * dt;
            g.dy += g.vy * dt;
            if (Math.abs(g.dx) < 0.02 && Math.abs(g.vx) < 0.05) { g.dx = 0; g.vx = 0; }
            if (Math.abs(g.dy) < 0.02 && Math.abs(g.vy) < 0.05) { g.dy = 0; g.vy = 0; }
          }

          let px = gx + g.dx;
          let py = gy + g.dy;
          // Gentle living shimmer: sparse lower dust grains sway 0.4–0.9px, deterministic per grain
          if (!isReduced && g.uDepth > 0.42) {
            const sway = 0.4 + 0.5 * (0.5 + 0.5 * Math.sin(g.shimmerPhase * 3.1));
            px += Math.sin(timeSec * 0.62 + g.shimmerPhase) * sway;
            py += Math.cos(timeSec * 0.48 + g.shimmerPhase * 1.7) * sway * 0.6;
          }
          py = clamp(py, topPad - 4, baseLineY - 2);
          const isHeld = px < gateX;

          let alpha = g.baseAlpha;
          if (g.shimmers && !isReduced) {
            alpha = clamp(alpha + Math.sin(timeSec * 2.4 + g.shimmerPhase) * 0.14, 0.12, 0.98);
          }

          if (isHeld) {
            ctx.fillStyle = "rgba(" + pal.heldRgb + ", " + (alpha * 0.72).toFixed(3) + ")";
          } else if (g.inRiskyWedge) {
            ctx.fillStyle = "rgba(" + pal.riskRgb + ", " + (alpha * 0.96).toFixed(3) + ")";
          } else {
            const rgb = g.uDepth < 0.09 ? pal.shipCrestRgb : pal.shipRgb;
            ctx.fillStyle = "rgba(" + rgb + ", " + (alpha * 0.94).toFixed(3) + ")";
          }

          ctx.fillRect(px, py, g.size, g.size);
        }

        // Razor-sharp hairline reticle on inspected output when active
        if (s.cardOpen || s.pointerActive) {
          const sel = OUTPUT_SAMPLES[s.selectedIndex];
          if (sel) {
            const sx = Math.round(TRACK_PAD_X + scoreToNorm(sel.score) * usableW) + 0.5;
            const rY = baseLineY - ridgeProfile(scoreToNorm(sel.score)) * fieldH;
            ctx.strokeStyle = pal.reticle;
            ctx.lineWidth = 1;
            ctx.setLineDash([2, 2.5]);
            ctx.beginPath();
            ctx.moveTo(sx, topPad - 4);
            ctx.lineTo(sx, baseLineY);
            ctx.stroke();
            ctx.setLineDash([]);

            const isHeld = sel.score < currentGateScore;
            const dotRgb = !isHeld && sel.groundTruth === "risky" ? pal.riskRgb : isHeld ? pal.heldRgb : pal.shipCrestRgb;
            ctx.fillStyle = "rgb(" + dotRgb + ")";
            ctx.beginPath();
            ctx.arc(sx, rY, 3, 0, Math.PI * 2);
            ctx.fill();

            // Crisp highlight ring around the inspected output
            ctx.strokeStyle = "rgba(" + dotRgb + ", 0.55)";
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.arc(sx, rY, 6.5, 0, Math.PI * 2);
            ctx.stroke();
          }
        }
      } else {
        // === EXPLORATION 2: DENSE 136-HAIRLINE SWISS VERNIER CALIPER ===
        const totalTicks = w < 440 ? 140 : 216;
        const slotMap = new Int16Array(totalTicks).fill(-1);
        for (let i = 0; i < OUTPUT_SAMPLES.length; i++) {
          const slot = clamp(Math.round(scoreToNorm(OUTPUT_SAMPLES[i].score) * (totalTicks - 1)), 0, totalTicks - 1);
          // If slot already taken, nudge to nearest free adjacent slot so all 36 outputs render cleanly
          if (slotMap[slot] === -1) {
            slotMap[slot] = i;
          } else if (slot + 1 < totalTicks && slotMap[slot + 1] === -1) {
            slotMap[slot + 1] = i;
          } else if (slot - 1 >= 0 && slotMap[slot - 1] === -1) {
            slotMap[slot - 1] = i;
          }
        }

        // Mobile card is always open, so the comb rests flat until a finger or the gate moves it
        const restFocus = s.cardOpen && w >= 560;
        const focusX = s.pointerActive ? s.pointerX : s.dragging ? gateX : restFocus ? TRACK_PAD_X + scoreToNorm(OUTPUT_SAMPLES[s.selectedIndex].score) * usableW : -1000;
        const pitch = usableW / Math.max(1, totalTicks - 1);
        const sigma = pitch * 3.4;
        // Every hairline shares one resting height: a flat, continuous Swiss comb
        const restTickH = fieldH * 0.58;

        for (let t = 0; t < totalTicks; t++) {
          const norm = t / (totalTicks - 1);
          const x = Math.round(TRACK_PAD_X + norm * usableW) + 0.5;
          const sampleIdx = slotMap[t];
          const isSelected = sampleIdx === s.selectedIndex && (s.cardOpen || s.pointerActive);

          let targetLift = 0;
          if (focusX > -500 && !isReduced) {
            const dx = x - focusX;
            const gauss = Math.exp(-(dx * dx) / (2 * sigma * sigma));
            targetLift = Math.max(targetLift, gauss * 20);
          }

          if (isReduced) {
            s.vernierLift[t] = targetLift;
            s.vernierVel[t] = 0;
          } else {
            const omega = 26;
            const diff = s.vernierLift[t] - targetLift;
            const exp = Math.exp(-omega * dt);
            s.vernierLift[t] = targetLift + (diff + (s.vernierVel[t] + omega * diff) * dt) * exp;
            s.vernierVel[t] = (s.vernierVel[t] - omega * (s.vernierVel[t] + omega * diff) * dt) * exp;
          }

          if (sampleIdx === -1) {
            // Background Swiss graduation bed
            const tickH = restTickH + s.vernierLift[t];
            ctx.strokeStyle = pal.vernierBase;
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.moveTo(x, baseLineY - 2);
            ctx.lineTo(x, baseLineY - tickH);
            ctx.stroke();
          } else {
            const sample = OUTPUT_SAMPLES[sampleIdx];
            const isHeld = sample.score < currentGateScore;
            const tickH = restTickH + s.vernierLift[t];
            const topY = baseLineY - tickH;

            let stroke: string;
            if (isHeld) {
              stroke = sample.groundTruth === "risky"
                ? "rgba(" + pal.riskRgb + ", 0.68)"
                : "rgba(" + pal.heldRgb + ", 0.56)";
            } else {
              stroke = sample.groundTruth === "risky"
                ? "rgba(" + pal.riskRgb + ", 0.98)"
                : "rgba(" + pal.shipRgb + ", 0.95)";
            }

            ctx.strokeStyle = stroke;
            ctx.lineWidth = isSelected ? 1.8 : 1.3;
            ctx.beginPath();
            ctx.moveTo(x, baseLineY - 2);
            ctx.lineTo(x, topY);
            ctx.stroke();

            if (isSelected) {
              ctx.strokeStyle = pal.reticle;
              ctx.lineWidth = 1;
              ctx.beginPath();
              ctx.moveTo(x, topPad - 4);
              ctx.lineTo(x, topY - 4);
              ctx.stroke();
            }
          }
        }
      }

      rafId = requestAnimationFrame(draw);
    };

    rafId = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
    };
  }, []);

  const clientXToScore = useCallback((clientX: number): number => {
    const well = wellRef.current;
    if (!well) return threshold;
    const rect = well.getBoundingClientRect();
    const usableW = Math.max(1, rect.width - TRACK_PAD_X * 2);
    const norm = clamp((clientX - rect.left - TRACK_PAD_X) / usableW, 0, 1);
    return normToScore(norm);
  }, [threshold]);

  const nearestSampleIndex = useCallback((clientX: number): number => {
    const score = clientXToScore(clientX);
    let best = 0;
    let bestDist = Infinity;
    for (let i = 0; i < OUTPUT_SAMPLES.length; i++) {
      const d = Math.abs(OUTPUT_SAMPLES[i].score - score);
      if (d < bestDist) {
        bestDist = d;
        best = i;
      }
    }
    return best;
  }, [clientXToScore]);

  const startGateDrag = useCallback(
    (e: React.PointerEvent) => {
      e.preventDefault();
      e.stopPropagation();
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
      setIsDragging(true);
      setActivePreset(null);
      closeCardNow();
      const next = clientXToScore(e.clientX);
      setThreshold(next);
      setSelectedIndex(findBoundaryIndex(next));
    },
    [clientXToScore, closeCardNow]
  );

  const moveGateDrag = useCallback(
    (e: React.PointerEvent) => {
      if (!isDragging) return;
      const next = clientXToScore(e.clientX);
      setThreshold(next);
      setSelectedIndex(findBoundaryIndex(next));
    },
    [isDragging, clientXToScore]
  );

  const endGateDrag = useCallback(() => {
    if (!isDragging) return;
    setIsDragging(false);
  }, [isDragging]);

  const handleWellPointerDown = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      const well = wellRef.current;
      if (!well) return;
      const rect = well.getBoundingClientRect();
      const usableW = Math.max(1, rect.width - TRACK_PAD_X * 2);
      const gateX = rect.left + TRACK_PAD_X + scoreToNorm(threshold) * usableW;

      if (Math.abs(e.clientX - gateX) <= 18) {
        startGateDrag(e);
      } else {
        const idx = nearestSampleIndex(e.clientX);
        openCardFor(idx);
      }
    },
    [threshold, startGateDrag, nearestSampleIndex, openCardFor]
  );

  const handleWellPointerMove = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      const well = wellRef.current;
      if (well) {
        const rect = well.getBoundingClientRect();
        animState.current.pointerX = e.clientX - rect.left;
        animState.current.pointerY = e.clientY - rect.top;
        animState.current.pointerActive = true;
      }
      if (isDragging) {
        moveGateDrag(e);
        return;
      }
      if (e.pointerType === "touch") return;

      const idx = nearestSampleIndex(e.clientX);
      const hi = hoverIntentRef.current;
      if (hi.closeTimer !== null) { window.clearTimeout(hi.closeTimer); hi.closeTimer = null; }

      const now = performance.now();
      const dt = Math.max(1, now - hi.lastT);
      const speed = Math.hypot(e.clientX - hi.lastX, e.clientY - hi.lastY) / dt;
      hi.lastX = e.clientX;
      hi.lastY = e.clientY;
      hi.lastT = now;

      if (hi.isOpen) {
        setSelectedIndex(idx);
        setCardPos(computeCardPos(idx));
      } else {
        if (hi.openTimer !== null) window.clearTimeout(hi.openTimer);
        const delay = speed < 0.25 ? 90 : 210;
        hi.openTimer = window.setTimeout(() => {
          openCardFor(idx);
        }, delay);
      }
    },
    [isDragging, moveGateDrag, nearestSampleIndex, computeCardPos, openCardFor]
  );

  const scheduleCardClose = useCallback(() => {
    if (isMobileRef.current) return;
    const hi = hoverIntentRef.current;
    if (hi.openTimer !== null) { window.clearTimeout(hi.openTimer); hi.openTimer = null; }
    if (hi.isOpen && !hi.overCard) {
      hi.closeTimer = window.setTimeout(() => {
        if (!hoverIntentRef.current.overCard) {
          setCardOpen(false);
          hoverIntentRef.current.isOpen = false;
        }
      }, 300);
    }
  }, []);

  const handleWellPointerLeave = useCallback(() => {
    animState.current.pointerActive = false;
    scheduleCardClose();
  }, [scheduleCardClose]);

  const handlePresetClick = useCallback((preset: GatePreset) => {
    setActivePreset(preset.id);
    setThreshold(preset.threshold);
    const idx = findBoundaryIndex(preset.threshold);
    setSelectedIndex(idx);
    if (hoverIntentRef.current.isOpen) {
      setCardPos(computeCardPos(idx));
    }
  }, [computeCardPos]);

  const handleSliderKeyDown = useCallback((e: React.KeyboardEvent<HTMLButtonElement>) => {
    const step = e.shiftKey ? 0.05 : 0.01;
    let next: number | null = null;
    if (e.key === "ArrowLeft" || e.key === "ArrowDown") next = clamp(Math.round((threshold - step) * 100) / 100, MIN_SCORE, MAX_SCORE);
    else if (e.key === "ArrowRight" || e.key === "ArrowUp") next = clamp(Math.round((threshold + step) * 100) / 100, MIN_SCORE, MAX_SCORE);
    else if (e.key === "Home") next = MIN_SCORE;
    else if (e.key === "End") next = MAX_SCORE;
    if (next !== null) {
      e.preventDefault();
      setActivePreset(null);
      setThreshold(next);
      setSelectedIndex(findBoundaryIndex(next));
    }
  }, [threshold]);

  const stepOutput = useCallback((dir: -1 | 1) => {
    setSelectedIndex((prev) => {
      const next = (prev + dir + OUTPUT_SAMPLES.length) % OUTPUT_SAMPLES.length;
      setCardPos(computeCardPos(next));
      return next;
    });
  }, [computeCardPos]);

  const rootClassName = ["kin-eg", "stage", className].filter(Boolean).join(" ");

  return (
    <div className={rootClassName} data-lighting={lighting}>
      <section className="gate-tray" aria-label="Output confidence gate">
        <div className="gate-shell">
          <div className="gate-top">
            <div className="counters">
              <span className="stat">
                <span className="stat-dot stat-dot--hold" aria-hidden="true" />
                <span>Held</span>
                <span ref={heldNumRef} className="stat-num" aria-live="polite" />
              </span>
              <span className="stat-sep" aria-hidden="true" />
              <span className="stat">
                <span className="stat-dot stat-dot--ship" aria-hidden="true" />
                <span>Shipped</span>
                <span ref={shippedNumRef} className="stat-num" aria-live="polite" />
              </span>
              <span className="slip-badge" data-empty={riskyShipped === 0 ? "true" : undefined}>
                {riskyShipped > 0 ? riskyShipped + " risky" : "0 risky"}
              </span>
            </div>

            <div className="presets" role="group" aria-label="Gate presets">
              {GATE_PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  className="preset-btn"
                  aria-pressed={activePreset === preset.id}
                  onClick={() => handlePresetClick(preset)}
                >
                  {preset.label}
                </button>
              ))}
            </div>
          </div>

          <div className="chrome-bar">
            <div className="env-bar" role="group" aria-label="Visual exploration">
              {EXPLORATION_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  className="env-btn"
                  aria-pressed={exploration === opt.id}
                  onClick={() => switchExploration(opt.id)}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="field-wrap">
            <div
              ref={wellRef}
              className="field-well"
              onPointerDown={handleWellPointerDown}
              onPointerMove={handleWellPointerMove}
              onPointerUp={endGateDrag}
              onPointerCancel={endGateDrag}
              onPointerLeave={handleWellPointerLeave}
            >
              <canvas ref={canvasRef} className="field-canvas" aria-hidden="true" />
            </div>

            <div ref={railRef} className="gate-rail">
              <span className="gate-beam" aria-hidden="true" />
              <button
                type="button"
                className="gate-thumb"
                role="slider"
                aria-label="Gate threshold"
                aria-valuemin={MIN_SCORE}
                aria-valuemax={MAX_SCORE}
                aria-valuenow={threshold}
                aria-valuetext={threshold.toFixed(2) + ", " + heldCount + " held, " + shippedCount + " shipped"}
                data-dragging={isDragging ? "true" : undefined}
                onPointerDown={startGateDrag}
                onPointerMove={moveGateDrag}
                onPointerUp={endGateDrag}
                onPointerCancel={endGateDrag}
                onKeyDown={handleSliderKeyDown}
              >
                <span className="knurl" aria-hidden="true">
                  <i />
                  <i />
                </span>
                <span ref={readoutRef} className="gate-readout" />
                <span className="knurl" aria-hidden="true">
                  <i />
                  <i />
                </span>
              </button>
            </div>

            {/* Sculpted micro-instrument hover card (floating on desktop, pinned cleanly below well on mobile) */}
            <div
              className="micro-card"
              role="region"
              aria-label="Output inspection"
              aria-hidden={!cardOpen && !isMobile ? "true" : undefined}
              data-open={cardOpen || isMobile ? "true" : undefined}
              style={
                ({
                  transform: "translate3d(" + cardPos.x.toFixed(1) + "px, 0, 0)",
                  "--card-ox": cardPos.originX.toFixed(1) + "%",
                } as CSSProperties)
              }
              onPointerEnter={() => {
                hoverIntentRef.current.overCard = true;
                if (hoverIntentRef.current.closeTimer !== null) {
                  window.clearTimeout(hoverIntentRef.current.closeTimer);
                  hoverIntentRef.current.closeTimer = null;
                }
              }}
              onPointerLeave={() => {
                hoverIntentRef.current.overCard = false;
                scheduleCardClose();
              }}
            >
              <div className="micro-card__head">
                <span className="micro-card__title">
                  <span className="micro-card__score">{inspected.score.toFixed(2)}</span>
                  <span className="micro-card__id">{inspected.id}</span>
                </span>
                <span className="micro-card__nav">
                  <button type="button" className="step-btn" aria-label="Previous output" onClick={() => stepOutput(-1)}>
                    <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M9.75 3.75 5.5 8l4.25 4.25" /></svg>
                  </button>
                  <button type="button" className="step-btn" aria-label="Next output" onClick={() => stepOutput(1)}>
                    <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M6.25 3.75 10.5 8l-4.25 4.25" /></svg>
                  </button>
                </span>
              </div>

              <div className="micro-well">
                <MicroGauge label="Grounded" value={inspected.grounded} />
                <MicroGauge label="Policy" value={inspected.policy} />
                <MicroGauge label="Tone" value={inspected.tone} />
              </div>

              <p className="micro-card__excerpt">{inspected.excerpt}</p>

              <div className="micro-card__foot">
                <span className="verdict-plain" data-tone={verdict.tone}>
                  {verdict.icon === "check" && (
                    <svg viewBox="0 0 16 16" aria-hidden="true">
                      <circle cx="8" cy="8" r="6" />
                      <path d="m5.5 8.2 1.7 1.7 3.4-3.6" />
                    </svg>
                  )}
                  {verdict.icon === "warn" && (
                    <svg viewBox="0 0 16 16" aria-hidden="true">
                      <circle cx="8" cy="8" r="6" />
                      <path d="M8 5.2v3.3M8 10.8h.01" />
                    </svg>
                  )}
                  {verdict.icon === "dot" && (
                    <svg viewBox="0 0 16 16" aria-hidden="true">
                      <circle cx="8" cy="8" r="3" fill="currentColor" stroke="none" />
                    </svg>
                  )}
                  <span>{verdict.label}</span>
                </span>
              </div>
            </div>
          </div>

          {/* Quiet single-line idle summary — fades when hover card is active so prose never duplicates */}
          <div className="idle-strip" data-muted={cardOpen ? "true" : undefined}>
            <div className="idle-left">
              <span className="idle-id">{inspected.id}</span>
              <p className="idle-excerpt">{inspected.excerpt}</p>
            </div>
            <span className="verdict-plain" data-tone={verdict.tone}>
              <span>{verdict.label}</span>
            </span>
          </div>
        </div>
      </section>
    </div>
  );
}

export default EvalGate;
