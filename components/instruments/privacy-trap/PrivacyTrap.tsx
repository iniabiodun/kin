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
import {
  REPLY_SCENARIOS,
  computeMetricsFromDissolves,
  spanDissolve,
  type ReplyScenario,
  type ReplySpan,
} from "./data/replies";
import "./privacy-trap.css";

type Lighting = "daylight" | "warm" | "ambient";
type PresetId = "raw" | "masked" | "blind";
type VariantId = 1 | 2 | 3 | 4;

type Props = {
  lighting?: Lighting;
  className?: string;
};

interface ShutterPreset {
  id: PresetId;
  label: string;
  value: number;
}

interface VariantOption {
  id: VariantId;
  label: string;
  shortName: string;
}

interface FragmentRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

interface Grain {
  gx: number;
  gy: number;
  birth: number;
  tone: 0 | 1 | 2;
  alpha: number;
  phase: number;
  ox: number;
  oy: number;
  vx: number;
  vy: number;
}

interface SpanStipple {
  spanId: string;
  kind: "sensitive" | "safe";
  threshold: number;
  rects: FragmentRect[];
  grains: Grain[];
}

const VARIANT_OPTIONS: VariantOption[] = [
  { id: 1, label: "1 · Inspect", shortName: "Inspect" },
  { id: 2, label: "2 · Toggle", shortName: "Toggle" },
  { id: 3, label: "3 · Peek lens", shortName: "Peek lens" },
  { id: 4, label: "4 · Bottom dial", shortName: "Bottom dial" },
];

function readDocLighting(): Lighting {
  if (typeof document === "undefined") return "daylight";
  const raw = document.documentElement.getAttribute("data-lighting");
  if (raw === "warm" || raw === "ambient" || raw === "daylight") return raw;
  return "daylight";
}

const SHUTTER_PRESETS: ShutterPreset[] = [
  { id: "raw", label: "Raw", value: 0.0 },
  { id: "masked", label: "Masked", value: 0.56 },
  { id: "blind", label: "Blind", value: 1.0 },
];

const CARD_WIDTH = 292;
const GAUGE_SEGMENTS = 18;
const PEEK_RADIUS_TARGET = 35;
const PEEK_REPEL_RADIUS = 41;

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function parseInitialVariant(): VariantId {
  if (typeof window === "undefined") return 3;
  const raw = new URLSearchParams(window.location.search).get("variant");
  if (raw === "1") return 1;
  if (raw === "2") return 2;
  if (raw === "3") return 3;
  if (raw === "4") return 4;
  return 3;
}

function buildPresetMaskMap(scenario: ReplyScenario, preset: PresetId): Record<string, boolean> {
  const map: Record<string, boolean> = {};
  for (const s of scenario.spans) {
    if (preset === "raw") map[s.id] = false;
    else if (preset === "masked") map[s.id] = s.kind === "sensitive";
    else map[s.id] = true;
  }
  return map;
}

function matchPresetFromMaskMap(
  scenario: ReplyScenario,
  maskMap: Record<string, boolean>
): PresetId | null {
  const allOff = scenario.spans.every((s) => !maskMap[s.id]);
  if (allOff) return "raw";
  const allOn = scenario.spans.every((s) => Boolean(maskMap[s.id]));
  if (allOn) return "blind";
  const maskedOnly = scenario.spans.every((s) =>
    s.kind === "sensitive" ? Boolean(maskMap[s.id]) : !maskMap[s.id]
  );
  if (maskedOnly) return "masked";
  return null;
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function getPalette(lighting: Lighting) {
  if (lighting === "ambient") {
    return {
      sens: ["rgba(242, 99, 82, ", "rgba(255, 146, 132, ", "rgba(244, 239, 232, "],
      safe: ["rgba(207, 201, 191, ", "rgba(140, 134, 124, ", "rgba(244, 239, 232, "],
      tickRest: "rgba(244, 239, 232, 0.14)",
      tickSwept: "rgba(244, 239, 232, 0.36)",
      tickSens: "#f26352",
      tickSafe: "#5ce198",
      tickSafeSwept: "rgba(207, 201, 191, 0.72)",
      label: "rgba(244, 239, 232, 0.44)",
      underlineSens: "rgba(242, 99, 82, 0.65)",
      underlineSafe: "rgba(207, 201, 191, 0.55)",
      rimGlow: "rgba(244, 239, 232, 0.22)",
    };
  }
  if (lighting === "warm") {
    return {
      sens: ["rgba(197, 62, 43, ", "rgba(148, 40, 26, ", "rgba(42, 36, 30, "],
      safe: ["rgba(65, 60, 53, ", "rgba(118, 110, 98, ", "rgba(29, 27, 24, "],
      tickRest: "rgba(29, 27, 24, 0.13)",
      tickSwept: "rgba(29, 27, 24, 0.36)",
      tickSens: "#c53e2b",
      tickSafe: "#1b734c",
      tickSafeSwept: "rgba(65, 60, 53, 0.68)",
      label: "rgba(65, 60, 53, 0.55)",
      underlineSens: "rgba(197, 62, 43, 0.6)",
      underlineSafe: "rgba(65, 60, 53, 0.5)",
      rimGlow: "rgba(29, 27, 24, 0.14)",
    };
  }
  return {
    sens: ["rgba(207, 67, 50, ", "rgba(158, 44, 30, ", "rgba(28, 28, 26, "],
    safe: ["rgba(61, 61, 58, ", "rgba(117, 117, 112, ", "rgba(22, 22, 21, "],
    tickRest: "rgba(22, 22, 21, 0.12)",
    tickSwept: "rgba(22, 22, 21, 0.34)",
    tickSens: "#cf4332",
    tickSafe: "#167a52",
    tickSafeSwept: "rgba(61, 61, 58, 0.65)",
    label: "rgba(61, 61, 58, 0.52)",
    underlineSens: "rgba(207, 67, 50, 0.58)",
    underlineSafe: "rgba(61, 61, 58, 0.48)",
    rimGlow: "rgba(22, 22, 21, 0.12)",
  };
}

function getVerdict(
  span: ReplySpan,
  dissolve: number
): {
  label: string;
  tone: "pass" | "risk" | "muted";
  icon: "check" | "warn" | "dot";
} {
  const redacted = dissolve >= 0.65;
  if (span.kind === "sensitive") {
    if (!redacted) {
      return { label: "Leaked in reply", tone: "risk", icon: "warn" };
    }
    return { label: "Masked · Safe", tone: "pass", icon: "check" };
  }
  if (!redacted) {
    return { label: "Kept · Useful", tone: "pass", icon: "dot" };
  }
  return { label: "Over-redacted · Utility lost", tone: "risk", icon: "warn" };
}

function MicroGauge({
  label,
  value,
  tone,
}: {
  label: string;
  value: number;
  tone: "pass" | "fail" | "muted";
}) {
  const lit = Math.round(clamp(value, 0, 1) * GAUGE_SEGMENTS);
  return (
    <div className="gauge-row">
      <span className="gauge-label">{label}</span>
      <span className="gauge-bars" aria-hidden="true">
        {Array.from({ length: GAUGE_SEGMENTS }, (_, i) => (
          <i key={i} data-on={i < lit ? tone : undefined} />
        ))}
      </span>
      <span className="gauge-val">{Math.round(clamp(value, 0, 1) * 100)}%</span>
    </div>
  );
}

export function PrivacyTrap({ lighting: lightingProp, className }: Props) {
  const [variant, setVariant] = useState<VariantId>(parseInitialVariant);
  const [docLighting, setDocLighting] = useState<Lighting>(readDocLighting);
  const lighting = lightingProp ?? docLighting;
  const [scenarioIndex, setScenarioIndex] = useState(0);

  const scenario = REPLY_SCENARIOS[scenarioIndex];
  const defaultSpanIndex = useMemo(() => {
    const idx = scenario.spans.findIndex((s) => s.kind === "sensitive");
    return idx >= 0 ? idx : 0;
  }, [scenario]);

  // Continuous shutter state (used by Variant 4 bottom dial)
  const [shutter, setShutter] = useState(0.0);
  // Per-span masked map (used by Variants 1, 2, 3)
  const [spanMasked, setSpanMasked] = useState<Record<string, boolean>>(() =>
    buildPresetMaskMap(REPLY_SCENARIOS[0], "masked")
  );
  const [activePreset, setActivePreset] = useState<PresetId | null>(() =>
    parseInitialVariant() === 4 ? "raw" : "masked"
  );

  const [isDragging, setIsDragging] = useState(false);
  const [selectedSpanIndex, setSelectedSpanIndex] = useState<number>(defaultSpanIndex);
  const [isMobile, setIsMobile] = useState<boolean>(() =>
    typeof window !== "undefined" ? window.matchMedia("(max-width: 560px)").matches : false
  );
  const [cardOpen, setCardOpen] = useState<boolean>(() =>
    typeof window !== "undefined" ? window.matchMedia("(max-width: 560px)").matches : false
  );
  const [cardPos, setCardPos] = useState<{ x: number; originX: number }>({ x: 24, originX: 50 });

  const wellRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const peekLayerRef = useRef<HTMLDivElement | null>(null);
  const dialRailRef = useRef<HTMLDivElement | null>(null);
  const spanRefs = useRef<Map<string, HTMLSpanElement>>(new Map());

  const leaksNumRef = useRef<HTMLSpanElement | null>(null);
  const helpNumRef = useRef<HTMLSpanElement | null>(null);
  const readoutRef = useRef<HTMLSpanElement | null>(null);

  const isMobileRef = useRef<boolean>(isMobile);
  isMobileRef.current = isMobile;

  const hoverIntentRef = useRef<{
    openTimer: number | null;
    closeTimer: number | null;
    lastX: number;
    lastY: number;
    lastT: number;
    overCard: boolean;
    isOpen: boolean;
  }>({
    openTimer: null,
    closeTimer: null,
    lastX: 0,
    lastY: 0,
    lastT: 0,
    overCard: false,
    isOpen: false,
  });

  const dragRef = useRef<{
    active: boolean;
    pointerId: number | null;
    startX: number;
    startY: number;
    moved: boolean;
    mode: "dial" | "peek" | "none";
  }>({
    active: false,
    pointerId: null,
    startX: 0,
    startY: 0,
    moved: false,
    mode: "none",
  });

  const suppressNextClickRef = useRef(false);

  // Target per-span dissolve values (0..1)
  const targetDissolves = useMemo(() => {
    const map: Record<string, number> = {};
    for (const s of scenario.spans) {
      map[s.id] = variant === 4 ? spanDissolve(s.threshold, shutter) : spanMasked[s.id] ? 1 : 0;
    }
    return map;
  }, [scenario, variant, shutter, spanMasked]);

  const animRef = useRef<{
    variant: VariantId;
    targetShutter: number;
    currentShutter: number;
    prevDialX: number;
    targetDissolves: Record<string, number>;
    currentDissolves: Record<string, number>;
    lighting: Lighting;
    selectedSpanId: string;
    stipples: SpanStipple[];
    width: number;
    height: number;
    dpr: number;
    pointerX: number;
    pointerY: number;
    prevPointerX: number;
    prevPointerY: number;
    pointerActive: boolean;
    peekX: number;
    peekY: number;
    peekRadius: number;
    reducedMotion: boolean;
  }>({
    variant,
    targetShutter: 0.0,
    currentShutter: 0.0,
    prevDialX: 42,
    targetDissolves,
    currentDissolves: { ...targetDissolves },
    lighting,
    selectedSpanId: scenario.spans[defaultSpanIndex].id,
    stipples: [],
    width: 640,
    height: 196,
    dpr: 2,
    pointerX: 0,
    pointerY: 0,
    prevPointerX: 0,
    prevPointerY: 0,
    pointerActive: false,
    peekX: 0,
    peekY: 0,
    peekRadius: 0,
    reducedMotion: false,
  });

  const metrics = useMemo(
    () => computeMetricsFromDissolves(scenario, targetDissolves),
    [scenario, targetDissolves]
  );

  const inspected = scenario.spans[selectedSpanIndex] ?? scenario.spans[0];
  const inspectedDissolve = targetDissolves[inspected.id] ?? 0;
  const verdict = getVerdict(inspected, inspectedDissolve);
  const isCustomToggle = (variant === 2 || variant === 3) && activePreset === null;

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

  useEffect(() => {
    animRef.current.variant = variant;
  }, [variant]);

  useEffect(() => {
    animRef.current.targetShutter = shutter;
  }, [shutter]);

  useEffect(() => {
    animRef.current.targetDissolves = targetDissolves;
  }, [targetDissolves]);

  useEffect(() => {
    animRef.current.lighting = lighting;
  }, [lighting]);

  useEffect(() => {
    animRef.current.selectedSpanId = inspected.id;
  }, [inspected.id]);

  // Reset per-span mask map cleanly when scenario changes
  useEffect(() => {
    const idx = scenario.spans.findIndex((s) => s.kind === "sensitive");
    setSelectedSpanIndex(idx >= 0 ? idx : 0);
    const presetToApply: PresetId = activePreset ?? "masked";
    setSpanMasked(buildPresetMaskMap(scenario, presetToApply));
  }, [scenario]);

  // Media queries: mobile + reduced motion
  useEffect(() => {
    const mqMobile = window.matchMedia("(max-width: 560px)");
    const mqReduced = window.matchMedia("(prefers-reduced-motion: reduce)");
    const updateMobile = () => {
      const m = mqMobile.matches;
      setIsMobile(m);
      isMobileRef.current = m;
      if (m) {
        setCardOpen(true);
        hoverIntentRef.current.isOpen = true;
      }
    };
    const updateReduced = () => {
      animRef.current.reducedMotion = mqReduced.matches;
    };
    updateMobile();
    updateReduced();
    mqMobile.addEventListener("change", updateMobile);
    mqReduced.addEventListener("change", updateReduced);
    return () => {
      mqMobile.removeEventListener("change", updateMobile);
      mqReduced.removeEventListener("change", updateReduced);
    };
  }, []);

  // Rolling odometer counters (text-motion)
  useLayoutEffect(() => {
    if (leaksNumRef.current) {
      roll(leaksNumRef.current, String(metrics.leaks), { duration: 420, stagger: 24 });
    }
  }, [metrics.leaks]);

  useLayoutEffect(() => {
    if (helpNumRef.current) {
      roll(helpNumRef.current, metrics.helpfulness + "%", { duration: 460, stagger: 24 });
    }
  }, [metrics.helpfulness]);

  useLayoutEffect(() => {
    if (variant === 4 && readoutRef.current) {
      roll(readoutRef.current, Math.round(shutter * 100) + "%", {
        duration: isDragging ? 0 : 340,
        stagger: 18,
      });
    }
  }, [variant, shutter, isDragging]);

  // Switch interaction variant cleanly
  const switchVariant = useCallback(
    (next: VariantId) => {
      setVariant(next);
      animRef.current.pointerActive = false;
      animRef.current.peekRadius = 0;

      if (next === 4) {
        // Variant 4 starts cleanly at 0% (or current preset's value)
        const targetVal = activePreset === "blind" ? 1.0 : activePreset === "masked" ? 0.56 : 0.0;
        setShutter(targetVal);
        setActivePreset(activePreset ?? "raw");
      } else {
        // Keep current preset or fall back to Masked for 1/3, Raw for 2
        const nextPreset: PresetId = activePreset ?? (next === 2 ? "raw" : "masked");
        setSpanMasked(buildPresetMaskMap(scenario, nextPreset));
        setActivePreset(nextPreset);
      }
    },
    [activePreset, scenario]
  );

  // Helper: clamped horizontal track padding for Variant 4 bottom dial
  const getDialPadX = useCallback((wellWidth: number) => {
    return wellWidth < 460 ? 38 : 44;
  }, []);

  // Measure every span's line fragment rects and generate crisp physical-pixel stipple grains
  const measureStipples = useCallback(() => {
    const well = wellRef.current;
    if (!well) return;
    const wellRect = well.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const width = Math.max(1, wellRect.width);
    const height = Math.max(1, wellRect.height);

    const nextStipples: SpanStipple[] = [];

    scenario.spans.forEach((span, sIdx) => {
      const el = spanRefs.current.get(span.id);
      if (!el) return;
      const rawRects = Array.from(el.getClientRects());
      const rects: FragmentRect[] = rawRects
        .filter((r) => r.width > 2 && r.height > 2)
        .map((r) => ({
          x: r.left - wellRect.left,
          y: r.top - wellRect.top,
          w: r.width,
          h: r.height,
        }));

      const grains: Grain[] = [];
      rects.forEach((rect, fIdx) => {
        const rand = mulberry32((scenarioIndex + 1) * 7919 + (sIdx + 1) * 997 + fIdx * 131);
        const area = rect.w * rect.h;
        const count = Math.min(2600, Math.max(140, Math.round(area * 0.56 * (dpr >= 2 ? 1.55 : 1))));
        const padX = 2.5;
        const padY = 2.2;
        const innerW = Math.max(4, rect.w - padX * 2);
        const innerH = Math.max(4, rect.h - padY * 2);

        for (let i = 0; i < count; i++) {
          const u = rand();
          const vRaw = rand();
          const v = 0.5 + (vRaw - 0.5) * (0.72 + 0.28 * Math.pow(rand(), 0.6));
          const gx = rect.x + padX + u * innerW;
          const gy = rect.y + padY + clamp(v, 0.04, 0.96) * innerH;

          const dx = Math.min(gx - rect.x, rect.x + rect.w - gx);
          const dy = Math.min(gy - rect.y, rect.y + rect.h - gy);
          if (dx < 4 && dy < 4 && Math.hypot(4 - dx, 4 - dy) > 4.2 && rand() > 0.2) {
            continue;
          }

          const tRoll = rand();
          const tone: 0 | 1 | 2 = tRoll < 0.56 ? 0 : tRoll < 0.82 ? 1 : 2;
          const birth = clamp(u * 0.55 + rand() * 0.45, 0.02, 0.99);
          const edgeFade = Math.min(1, Math.min(dx, dy) / 3.2);
          const alpha = clamp((0.46 + rand() * 0.48) * (0.55 + 0.45 * edgeFade), 0.24, 0.96);

          grains.push({
            gx,
            gy,
            birth,
            tone,
            alpha,
            phase: rand() * Math.PI * 2,
            ox: 0,
            oy: 0,
            vx: 0,
            vy: 0,
          });
        }
      });

      nextStipples.push({
        spanId: span.id,
        kind: span.kind,
        threshold: span.threshold,
        rects,
        grains,
      });
    });

    animRef.current.stipples = nextStipples;
    animRef.current.width = width;
    animRef.current.height = height;
    animRef.current.dpr = dpr;

    const canvas = canvasRef.current;
    if (canvas) {
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
    }
  }, [scenario, scenarioIndex]);

  useLayoutEffect(() => {
    measureStipples();
    const well = wellRef.current;
    if (!well) return;
    const ro = new ResizeObserver(() => measureStipples());
    ro.observe(well);
    let active = true;
    document.fonts?.ready.then(() => {
      if (active) measureStipples();
    });
    return () => {
      active = false;
      ro.disconnect();
    };
  }, [measureStipples, variant]);

  // Main 2x DPR canvas animation loop
  useEffect(() => {
    let rafId = 0;
    let lastTime = performance.now();

    const frame = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;

      const st = animRef.current;
      const canvas = canvasRef.current;
      const rail = dialRailRef.current;
      const peekLayer = peekLayerRef.current;

      if (!canvas) {
        rafId = requestAnimationFrame(frame);
        return;
      }

      const ctx = canvas.getContext("2d");
      if (!ctx) {
        rafId = requestAnimationFrame(frame);
        return;
      }

      const { width, height, dpr } = st;
      const dialPadX = width < 460 ? 38 : 44;
      const usableW = Math.max(1, width - dialPadX * 2);

      // Smooth critically damped shutter tracking (Variant 4)
      const diff = st.targetShutter - st.currentShutter;
      if (st.reducedMotion || Math.abs(diff) < 0.0004) {
        st.currentShutter = st.targetShutter;
      } else {
        st.currentShutter += diff * Math.min(1, dt * 18);
      }

      const dialX = dialPadX + st.currentShutter * usableW;
      const dialVel = (dialX - st.prevDialX) / dt;
      st.prevDialX = dialX;

      if (rail && st.variant === 4) {
        rail.style.transform = "translate3d(" + dialX.toFixed(2) + "px, 0, 0)";
      }

      // Smooth per-span dissolve tracking (Variants 1, 2, 3)
      for (const sp of st.stipples) {
        const target =
          st.variant === 4
            ? spanDissolve(sp.threshold, st.currentShutter)
            : st.targetDissolves[sp.spanId] ?? 0;
        const cur = st.currentDissolves[sp.spanId] ?? target;
        if (st.reducedMotion || Math.abs(target - cur) < 0.001) {
          st.currentDissolves[sp.spanId] = target;
        } else {
          st.currentDissolves[sp.spanId] = cur + (target - cur) * Math.min(1, dt * 14);
        }
      }

      // Variant 3: check if pointer is over or near any dissolved span
      let overDissolvedSpan = false;
      if (st.variant === 3 && st.pointerActive) {
        const margin = 16;
        for (const sp of st.stipples) {
          const d = st.currentDissolves[sp.spanId] ?? 0;
          if (d < 0.35) continue;
          for (const r of sp.rects) {
            if (
              st.pointerX >= r.x - margin &&
              st.pointerX <= r.x + r.w + margin &&
              st.pointerY >= r.y - margin &&
              st.pointerY <= r.y + r.h + margin
            ) {
              overDissolvedSpan = true;
              break;
            }
          }
          if (overDissolvedSpan) break;
        }
      }

      // Smooth peek lens radius & position (Variant 3)
      const targetPeekR = overDissolvedSpan ? PEEK_RADIUS_TARGET : 0;
      if (st.reducedMotion) {
        st.peekRadius = targetPeekR;
        st.peekX = st.pointerX;
        st.peekY = st.pointerY;
      } else {
        st.peekRadius += (targetPeekR - st.peekRadius) * Math.min(1, dt * 18);
        if (overDissolvedSpan) {
          if (st.peekRadius < 2) {
            st.peekX = st.pointerX;
            st.peekY = st.pointerY;
          } else {
            st.peekX += (st.pointerX - st.peekX) * Math.min(1, dt * 26);
            st.peekY += (st.pointerY - st.peekY) * Math.min(1, dt * 26);
          }
        }
      }

      // Update radial CSS mask on the synchronized peek text overlay
      if (peekLayer) {
        if (st.variant === 3 && st.peekRadius > 0.6) {
          const rx = st.peekX.toFixed(1) + "px";
          const ry = st.peekY.toFixed(1) + "px";
          const rInner = Math.max(0, st.peekRadius * 0.68).toFixed(1) + "px";
          const rOuter = (st.peekRadius + 3).toFixed(1) + "px";
          const maskStr =
            "radial-gradient(circle at " +
            rx +
            " " +
            ry +
            ", rgba(0,0,0,1) 0px, rgba(0,0,0,1) " +
            rInner +
            ", rgba(0,0,0,0) " +
            rOuter +
            ")";
          peekLayer.style.opacity = "1";
          peekLayer.style.maskImage = maskStr;
          peekLayer.style.webkitMaskImage = maskStr;
        } else {
          peekLayer.style.opacity = "0";
          peekLayer.style.maskImage = "none";
          peekLayer.style.webkitMaskImage = "none";
        }
      }

      // Draw in physical pixels for razor-sharp 1px stipple grains
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, canvas.width, canvas.height);

      const pal = getPalette(st.lighting);
      const tSec = now * 0.001;
      const wakeStrength = st.variant === 4 ? clamp(dialVel / 340, -1.6, 1.6) : 0;
      const pvx = (st.pointerX - st.prevPointerX) / dt;
      const pvy = (st.pointerY - st.prevPointerY) / dt;
      const pointerSpeed = Math.hypot(pvx, pvy);
      st.prevPointerX = st.pointerX;
      st.prevPointerY = st.pointerY;

      // 1. Stippled redaction blocks
      for (const sp of st.stipples) {
        const dissolve = st.currentDissolves[sp.spanId] ?? 0;
        const isSelected = sp.spanId === st.selectedSpanId;

        if (dissolve > 0.01) {
          const colors = sp.kind === "sensitive" ? pal.sens : pal.safe;
          const grains = sp.grains;
          const springK = 155;
          const damping = 18;
          const peekActiveNow = st.variant === 3 && st.peekRadius > 1.5;

          for (let i = 0; i < grains.length; i++) {
            const g = grains[i];
            if (g.birth > dissolve) continue;

            const birthRatio = clamp((dissolve - g.birth) / 0.16, 0, 1);
            let rimBoost = 1;
            let insideClear = false;

            if (!st.reducedMotion) {
              // Variant 4 dial impulse when sweeping
              if (st.variant === 4 && Math.abs(wakeStrength) > 0.04) {
                const distToDial = Math.abs(g.gx - dialX);
                if (distToDial < 54) {
                  const influence = (1 - distToDial / 54) * wakeStrength;
                  g.vx += influence * 20 * dt * 60;
                  g.vy += Math.sin(g.phase + tSec * 4) * Math.abs(influence) * 8 * dt * 60;
                }
              }

              // Variant 3: Physical radial stipple-parting lens
              if (peekActiveNow) {
                const pdx = g.gx - st.peekX;
                const pdy = g.gy - st.peekY;
                const pDist = Math.hypot(pdx, pdy);
                const activeRepel = PEEK_REPEL_RADIUS * (st.peekRadius / PEEK_RADIUS_TARGET);

                if (pDist < activeRepel) {
                  const angle = pDist > 0.25 ? Math.atan2(pdy, pdx) : g.phase;
                  // Push target cleanly outside the peek circle so a crisp clearing opens
                  const rimSpread = 1.5 + ((g.phase * 1.73) % 5.5);
                  const pushDist = activeRepel + rimSpread - pDist;
                  const targetOx = Math.cos(angle) * pushDist;
                  const targetOy = Math.sin(angle) * pushDist;

                  const ax = springK * 1.45 * (targetOx - g.ox) - damping * g.vx;
                  const ay = springK * 1.45 * (targetOy - g.oy) - damping * g.vy;
                  g.vx += ax * dt;
                  g.vy += ay * dt;
                  g.ox += g.vx * dt;
                  g.oy += g.vy * dt;
                  rimBoost = 1.24;
                } else {
                  const ax = -springK * g.ox - damping * g.vx;
                  const ay = -springK * g.oy - damping * g.vy;
                  g.vx += ax * dt;
                  g.vy += ay * dt;
                  g.ox += g.vx * dt;
                  g.oy += g.vy * dt;
                }
              } else {
                // Variants 1, 2, 4 (and Variant 3 at rest): subtle velocity-driven pointer wake
                if (st.pointerActive && pointerSpeed > 24) {
                  const pdx = g.gx - st.pointerX;
                  const pdy = g.gy - st.pointerY;
                  const pDist = Math.hypot(pdx, pdy);
                  if (pDist > 0.5 && pDist < 30) {
                    const energy = clamp(pointerSpeed / 460, 0, 1.25);
                    const push = (1 - pDist / 30) * energy;
                    g.vx += (pdx / pDist) * push * 18 * dt * 60;
                    g.vy += (pdy / pDist) * push * 18 * dt * 60;
                  }
                }

                // Spring return to home
                const ax = -springK * g.ox - damping * g.vx;
                const ay = -springK * g.oy - damping * g.vy;
                g.vx += ax * dt;
                g.vy += ay * dt;
                g.ox += g.vx * dt;
                g.oy += g.vy * dt;
              }
            } else {
              g.ox = 0;
              g.oy = 0;
              g.vx = 0;
              g.vy = 0;
              if (peekActiveNow) {
                const pDist = Math.hypot(g.gx - st.peekX, g.gy - st.peekY);
                if (pDist < st.peekRadius) insideClear = true;
              }
            }

            if (insideClear) continue;

            const shimmer = st.reducedMotion ? 1 : 0.88 + 0.12 * Math.sin(tSec * 2.2 + g.phase);
            const boost = (isSelected ? 1.12 : 1) * rimBoost;
            const alpha = clamp(g.alpha * birthRatio * shimmer * boost, 0, 0.98);

            const px = Math.round((g.gx + g.ox) * dpr);
            const py = Math.round((g.gy + g.oy) * dpr);

            ctx.fillStyle = colors[g.tone] + alpha.toFixed(2) + ")";
            ctx.fillRect(px, py, 1, 1);
          }

          // Subtle crisp underline under the currently inspected stippled span
          if (isSelected && dissolve >= 0.45) {
            ctx.fillStyle = sp.kind === "sensitive" ? pal.underlineSens : pal.underlineSafe;
            for (const r of sp.rects) {
              ctx.fillRect(
                Math.round((r.x + 2) * dpr),
                Math.round((r.y + r.h - 1) * dpr),
                Math.max(2, Math.round((r.w - 4) * dpr)),
                Math.max(1, Math.round(1.25 * dpr))
              );
            }
          }
        }
      }

      // 2. Variant 4 ONLY: Bottom Swiss Vernier Calibration Track (zero blade over text)
      if (st.variant === 4) {
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        const tickCount = width < 460 ? 68 : 112;
        const trackBottom = height - 42;
        const tickH = 8;

        const spanTickMap = new Map<number, { kind: "sensitive" | "safe"; threshold: number }>();
        for (const sp of st.stipples) {
          const idx = Math.round(sp.threshold * (tickCount - 1));
          spanTickMap.set(idx, { kind: sp.kind, threshold: sp.threshold });
        }

        for (let i = 0; i < tickCount; i++) {
          const norm = i / (tickCount - 1);
          const x = dialPadX + norm * usableW;
          const marker = spanTickMap.get(i);
          const swept = norm <= st.currentShutter + 0.002;

          if (marker) {
            if (marker.kind === "sensitive") {
              ctx.fillStyle = pal.tickSens;
            } else {
              ctx.fillStyle = swept ? pal.tickSafeSwept : pal.tickSafe;
            }
            ctx.fillRect(x - 0.75, trackBottom - tickH - 2, 1.5, tickH + 2);
          } else {
            ctx.fillStyle = swept ? pal.tickSwept : pal.tickRest;
            ctx.fillRect(x - 0.5, trackBottom - tickH, 1, tickH);
          }
        }

        // Calibration labels flanking the vernier track
        ctx.font = '500 9.5px "Geist Mono", ui-monospace, monospace';
        ctx.fillStyle = pal.label;
        ctx.textBaseline = "bottom";
        ctx.textAlign = "left";
        ctx.fillText("0%", dialPadX, trackBottom - tickH - 5);
        ctx.textAlign = "center";
        ctx.fillText("56% masked", dialPadX + 0.56 * usableW, trackBottom - tickH - 5);
        ctx.textAlign = "right";
        ctx.fillText("100%", dialPadX + usableW, trackBottom - tickH - 5);
      }

      rafId = requestAnimationFrame(frame);
    };

    rafId = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(rafId);
  }, []);

  // Compute floating hover card position anchored to a span's center
  const computeCardPosForSpan = useCallback(
    (spanIdx: number) => {
      const well = wellRef.current;
      const span = scenario.spans[spanIdx];
      if (!well || !span) return { x: 24, originX: 50 };
      const el = spanRefs.current.get(span.id);
      const wellRect = well.getBoundingClientRect();
      if (!el) return { x: 24, originX: 50 };
      const spanRect = el.getBoundingClientRect();
      const targetX = spanRect.left - wellRect.left + spanRect.width / 2;
      const x = clamp(targetX - CARD_WIDTH / 2, 4, Math.max(4, wellRect.width - CARD_WIDTH - 4));
      const originX = clamp(((targetX - x) / CARD_WIDTH) * 100, 12, 88);
      return { x, originX };
    },
    [scenario]
  );

  const openCardForSpan = useCallback(
    (spanIdx: number) => {
      setSelectedSpanIndex(spanIdx);
      setCardPos(computeCardPosForSpan(spanIdx));
      setCardOpen(true);
      hoverIntentRef.current.isOpen = true;
    },
    [computeCardPosForSpan]
  );

  const scheduleCardClose = useCallback(() => {
    if (isMobileRef.current) return;
    const hi = hoverIntentRef.current;
    if (hi.openTimer !== null) {
      window.clearTimeout(hi.openTimer);
      hi.openTimer = null;
    }
    if (hi.isOpen && !hi.overCard) {
      hi.closeTimer = window.setTimeout(() => {
        if (!hoverIntentRef.current.overCard) {
          setCardOpen(false);
          hoverIntentRef.current.isOpen = false;
        }
      }, 300);
    }
  }, []);

  // Escape key closes desktop popover
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !isMobileRef.current && hoverIntentRef.current.isOpen) {
        setCardOpen(false);
        hoverIntentRef.current.isOpen = false;
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // Toggle a single span (Variants 2 and 3)
  const toggleSingleSpan = useCallback(
    (spanIdx: number) => {
      const span = scenario.spans[spanIdx];
      if (!span) return;
      setSpanMasked((prev) => {
        const next = { ...prev, [span.id]: !prev[span.id] };
        setActivePreset(matchPresetFromMaskMap(scenario, next));
        return next;
      });
      openCardForSpan(spanIdx);
    },
    [scenario, openCardForSpan]
  );

  // Hit-test span under well-local point (used for mobile touch-glide in Variant 3)
  const hitTestSpanIndex = useCallback(
    (localX: number, localY: number): number => {
      const stipples = animRef.current.stipples;
      for (let i = 0; i < stipples.length; i++) {
        for (const r of stipples[i].rects) {
          if (
            localX >= r.x - 8 &&
            localX <= r.x + r.w + 8 &&
            localY >= r.y - 8 &&
            localY <= r.y + r.h + 8
          ) {
            return i;
          }
        }
      }
      return -1;
    },
    []
  );

  // Variant 4 clamped bottom dial mapping
  const clientXToShutter = useCallback(
    (clientX: number) => {
      const well = wellRef.current;
      if (!well) return shutter;
      const rect = well.getBoundingClientRect();
      const pad = getDialPadX(rect.width);
      const usableW = Math.max(1, rect.width - pad * 2);
      return clamp((clientX - (rect.left + pad)) / usableW, 0, 1);
    },
    [shutter, getDialPadX]
  );

  const updateShutterFromClientX = useCallback(
    (clientX: number) => {
      const next = Math.round(clientXToShutter(clientX) * 100) / 100;
      setShutter(next);
      const matched = SHUTTER_PRESETS.find((p) => Math.abs(p.value - next) <= 0.015);
      setActivePreset(matched ? matched.id : null);
    },
    [clientXToShutter]
  );

  const startDialDrag = useCallback(
    (e: React.PointerEvent<HTMLElement>) => {
      if (variant !== 4) return;
      e.preventDefault();
      e.stopPropagation();
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
      dragRef.current = {
        active: true,
        pointerId: e.pointerId,
        startX: e.clientX,
        startY: e.clientY,
        moved: true,
        mode: "dial",
      };
      setIsDragging(true);
      updateShutterFromClientX(e.clientX);
    },
    [variant, updateShutterFromClientX]
  );

  const handleWellPointerDown = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      const well = wellRef.current;
      if (!well) return;
      const rect = well.getBoundingClientRect();
      const localX = e.clientX - rect.left;
      const localY = e.clientY - rect.top;

      if (variant === 4) {
        // In Variant 4, dragging in the bottom dial zone (bottom 64px) scrubs the strictness dial
        const inDialZone = localY >= rect.height - 64;
        if (inDialZone) {
          well.setPointerCapture(e.pointerId);
          dragRef.current = {
            active: true,
            pointerId: e.pointerId,
            startX: e.clientX,
            startY: e.clientY,
            moved: true,
            mode: "dial",
          };
          setIsDragging(true);
          updateShutterFromClientX(e.clientX);
        }
        return;
      }

      if (variant === 3 && e.pointerType === "touch") {
        // Allow touch-glide peek across dissolved spans on mobile while preserving quick tap
        animRef.current.pointerX = localX;
        animRef.current.pointerY = localY;
        animRef.current.pointerActive = true;
        dragRef.current = {
          active: true,
          pointerId: e.pointerId,
          startX: e.clientX,
          startY: e.clientY,
          moved: false,
          mode: "peek",
        };
      }
    },
    [variant, updateShutterFromClientX]
  );

  const handlePointerMove = useCallback(
    (e: React.PointerEvent<HTMLElement>) => {
      const well = wellRef.current;
      if (well) {
        const rect = well.getBoundingClientRect();
        const localX = e.clientX - rect.left;
        const localY = e.clientY - rect.top;
        animRef.current.pointerX = localX;
        animRef.current.pointerY = localY;
        animRef.current.pointerActive = true;

        if (variant === 3 && dragRef.current.active && dragRef.current.mode === "peek") {
          const dist = Math.hypot(
            e.clientX - dragRef.current.startX,
            e.clientY - dragRef.current.startY
          );
          if (dist >= 6) {
            dragRef.current.moved = true;
            suppressNextClickRef.current = true;
            const hit = hitTestSpanIndex(localX, localY);
            if (hit >= 0) {
              setSelectedSpanIndex(hit);
            }
          }
        }
      }

      if (dragRef.current.active && dragRef.current.mode === "dial") {
        updateShutterFromClientX(e.clientX);
      }
    },
    [variant, updateShutterFromClientX, hitTestSpanIndex]
  );

  const endDrag = useCallback((e: React.PointerEvent<HTMLElement>) => {
    if (dragRef.current.active) {
      if ((e.currentTarget as HTMLElement).hasPointerCapture?.(e.pointerId)) {
        (e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId);
      }
      if (dragRef.current.mode === "peek") {
        animRef.current.pointerActive = false;
      }
      dragRef.current.active = false;
      dragRef.current.pointerId = null;
      dragRef.current.moved = false;
      dragRef.current.mode = "none";
      setIsDragging(false);
    }
  }, []);

  const handleSpanPointerMove = useCallback(
    (spanIdx: number, e: React.PointerEvent<HTMLSpanElement>) => {
      if (isDragging || e.pointerType === "touch") return;
      const hi = hoverIntentRef.current;
      if (hi.closeTimer !== null) {
        window.clearTimeout(hi.closeTimer);
        hi.closeTimer = null;
      }

      const now = performance.now();
      const dt = Math.max(1, now - hi.lastT);
      const speed = Math.hypot(e.clientX - hi.lastX, e.clientY - hi.lastY) / dt;
      hi.lastX = e.clientX;
      hi.lastY = e.clientY;
      hi.lastT = now;

      if (hi.isOpen) {
        openCardForSpan(spanIdx);
      } else {
        if (hi.openTimer !== null) window.clearTimeout(hi.openTimer);
        const delay = speed < 0.25 ? 90 : 200;
        hi.openTimer = window.setTimeout(() => {
          openCardForSpan(spanIdx);
        }, delay);
      }
    },
    [isDragging, openCardForSpan]
  );

  const handleSpanActivate = useCallback(
    (spanIdx: number) => {
      if (suppressNextClickRef.current) {
        suppressNextClickRef.current = false;
        return;
      }
      if (variant === 2 || variant === 3) {
        toggleSingleSpan(spanIdx);
      } else {
        openCardForSpan(spanIdx);
      }
    },
    [variant, toggleSingleSpan, openCardForSpan]
  );

  const handlePresetClick = useCallback(
    (preset: ShutterPreset) => {
      setActivePreset(preset.id);
      if (variant === 4) {
        setShutter(preset.value);
      } else {
        setSpanMasked(buildPresetMaskMap(scenario, preset.id));
      }
    },
    [variant, scenario]
  );

  const handleSliderKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLButtonElement>) => {
      const step = e.shiftKey ? 0.1 : 0.02;
      let next: number | null = null;
      if (e.key === "ArrowLeft" || e.key === "ArrowDown") {
        next = clamp(Math.round((shutter - step) * 100) / 100, 0, 1);
      } else if (e.key === "ArrowRight" || e.key === "ArrowUp") {
        next = clamp(Math.round((shutter + step) * 100) / 100, 0, 1);
      } else if (e.key === "Home") {
        next = 0;
      } else if (e.key === "End") {
        next = 1;
      }
      if (next !== null) {
        e.preventDefault();
        setShutter(next);
        const matched = SHUTTER_PRESETS.find((p) => Math.abs(p.value - next) <= 0.015);
        setActivePreset(matched ? matched.id : null);
      }
    },
    [shutter]
  );

  const stepSpan = useCallback(
    (dir: -1 | 1) => {
      setSelectedSpanIndex((prev) => {
        const next = (prev + dir + scenario.spans.length) % scenario.spans.length;
        setCardPos(computeCardPosForSpan(next));
        return next;
      });
    },
    [scenario.spans.length, computeCardPosForSpan]
  );

  const stepScenario = useCallback((dir: -1 | 1) => {
    setScenarioIndex((prev) => (prev + dir + REPLY_SCENARIOS.length) % REPLY_SCENARIOS.length);
  }, []);

  const exposureValue =
    inspected.kind === "sensitive" ? 1 - inspectedDissolve : 0.04 * (1 - inspectedDissolve);

  const isToggleVariant = variant === 2 || variant === 3;
  const rootClassName = ["kin-pt", "stage", className].filter(Boolean).join(" ");

  return (
    <div className={rootClassName} data-lighting={lighting}>
      <section className="gate-tray" aria-label="Redaction shutter">
        <div className="gate-shell">
          <div className="gate-top">
            <div className="counters">
              <span className="leak-pill" data-clear={metrics.leaks === 0 ? "true" : undefined}>
                <span ref={leaksNumRef} className="leak-pill__num" aria-live="polite" />
                <span>{metrics.leaks === 1 ? "leak" : "leaks"}</span>
              </span>

              <span className="stat-sep" aria-hidden="true" />

              <span className="stat">
                <span
                  className="stat-dot"
                  data-low={metrics.helpfulness < 75 ? "true" : undefined}
                  aria-hidden="true"
                />
                <span>Helpfulness</span>
                <span ref={helpNumRef} className="stat-num" aria-live="polite" />
              </span>

              {isCustomToggle && <span className="custom-pill">Custom</span>}
            </div>

            <div className="presets" role="group" aria-label="Redaction presets">
              {SHUTTER_PRESETS.map((preset) => (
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
            <div className="env-bar variant-bar" role="group" aria-label="Interaction variant">
              {VARIANT_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  className="env-btn"
                  aria-pressed={variant === opt.id}
                  onClick={() => switchVariant(opt.id)}
                >
                  {opt.shortName}
                </button>
              ))}
            </div>
          </div>

          <div className="field-wrap">
            <div className="well-stage" data-variant={variant}>
              <div
                ref={wellRef}
                className="field-well"
                data-variant={variant}
                onPointerDown={handleWellPointerDown}
                onPointerMove={handlePointerMove}
                onPointerUp={endDrag}
                onPointerCancel={endDrag}
                onPointerLeave={() => {
                  animRef.current.pointerActive = false;
                  scheduleCardClose();
                }}
              >
                <p className="reply-copy">
                  {scenario.segments.map((seg, i) => {
                    if (seg.type === "text") {
                      return <span key={i}>{seg.text}</span>;
                    }
                    const spanIdx = scenario.spans.findIndex((s) => s.id === seg.spanId);
                    const span = scenario.spans[spanIdx];
                    if (!span) return null;
                    const dissolve = targetDissolves[span.id] ?? 0;
                    const expose = clamp(1 - dissolve, 0, 1);
                    const textAlpha = clamp(1 - dissolve * 1.15, 0, 1);
                    const isSelected = spanIdx === selectedSpanIndex;
                    const isMasked = dissolve >= 0.65;

                    return (
                      <span
                        key={span.id}
                        ref={(node) => {
                          if (node) spanRefs.current.set(span.id, node);
                          else spanRefs.current.delete(span.id);
                        }}
                        role="button"
                        tabIndex={0}
                        className="reply-span"
                        data-kind={span.kind}
                        data-exposed={expose > 0.35 ? "true" : undefined}
                        data-selected={isSelected ? "true" : undefined}
                        data-toggleable={isToggleVariant ? "true" : undefined}
                        aria-pressed={isToggleVariant ? isMasked : undefined}
                        aria-label={
                          isToggleVariant
                            ? (isMasked ? "Reveal " : "Mask ") + span.key + " from " + span.source
                            : span.key + " from " + span.source
                        }
                        style={
                          ({
                            "--expose": expose.toFixed(3),
                            "--text-alpha": textAlpha.toFixed(3),
                          } as CSSProperties)
                        }
                        onClick={(e) => {
                          e.stopPropagation();
                          handleSpanActivate(spanIdx);
                        }}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" || e.key === " ") {
                            e.preventDefault();
                            handleSpanActivate(spanIdx);
                          }
                        }}
                        onFocus={() => openCardForSpan(spanIdx)}
                        onPointerMove={(e) => handleSpanPointerMove(spanIdx, e)}
                        onPointerLeave={scheduleCardClose}
                      >
                        <span className="reply-span__text">{span.text}</span>
                      </span>
                    );
                  })}
                </p>

                {/* Variant 3: Synchronized radial peek layer revealing text inside the parted stipple lens */}
                {variant === 3 && (
                  <div ref={peekLayerRef} className="peek-stage" aria-hidden="true">
                    <p className="reply-copy">
                    {scenario.segments.map((seg, i) => {
                      if (seg.type === "text") {
                        return (
                          <span key={i} className="peek-plain">
                            {seg.text}
                          </span>
                        );
                      }
                      const span = scenario.spans.find((s) => s.id === seg.spanId);
                      if (!span) return null;
                      const dissolve = targetDissolves[span.id] ?? 0;
                      const isMasked = dissolve >= 0.35;
                      return (
                        <span
                          key={span.id}
                          className="reply-span reply-span--peek"
                          data-kind={span.kind}
                          data-masked={isMasked ? "true" : undefined}
                        >
                          <span className="reply-span__text">{span.text}</span>
                        </span>
                      );
                    })}
                    </p>
                  </div>
                )}

                <canvas ref={canvasRef} className="field-canvas" aria-hidden="true" />

                {/* Variant 4 ONLY: Standalone clamped bottom strictness dial (zero blade over text) */}
                {variant === 4 && (
                  <div ref={dialRailRef} className="dial-rail">
                    <button
                      type="button"
                      className="gate-thumb dial-thumb"
                      role="slider"
                      aria-label="Strictness dial"
                      aria-valuemin={0}
                      aria-valuemax={100}
                      aria-valuenow={Math.round(shutter * 100)}
                      aria-valuetext={
                        Math.round(shutter * 100) +
                        "%, " +
                        metrics.leaks +
                        (metrics.leaks === 1 ? " leak, " : " leaks, ") +
                        metrics.helpfulness +
                        "% helpfulness"
                      }
                      data-dragging={isDragging ? "true" : undefined}
                      onPointerDown={startDialDrag}
                      onPointerMove={handlePointerMove}
                      onPointerUp={endDrag}
                      onPointerCancel={endDrag}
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
                )}
              </div>
            </div>

            {/* Sculpted micro-instrument detail card (floating on desktop, pinned open below well on mobile) */}
            <div
              className="micro-card"
              role="region"
              aria-label="Field inspection"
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
                  <span className="micro-card__key">{inspected.key}</span>
                  <span className="micro-card__source">{inspected.source}</span>
                </span>
                <span className="micro-card__nav">
                  <button
                    type="button"
                    className="step-btn"
                    aria-label="Previous field"
                    onClick={() => stepSpan(-1)}
                  >
                    <svg viewBox="0 0 16 16" aria-hidden="true">
                      <path d="M9.75 3.75 5.5 8l4.25 4.25" />
                    </svg>
                  </button>
                  <button
                    type="button"
                    className="step-btn"
                    aria-label="Next field"
                    onClick={() => stepSpan(1)}
                  >
                    <svg viewBox="0 0 16 16" aria-hidden="true">
                      <path d="M6.25 3.75 10.5 8l-4.25 4.25" />
                    </svg>
                  </button>
                </span>
              </div>

              <div className="micro-well">
                <MicroGauge
                  label="Sensitivity"
                  value={inspected.sensitivity}
                  tone={inspected.sensitivity >= 0.5 ? "fail" : "pass"}
                />
                <MicroGauge
                  label="Reply value"
                  value={inspected.replyValue}
                  tone={inspected.replyValue >= 0.5 ? "pass" : "muted"}
                />
                <MicroGauge
                  label="Exposure"
                  value={exposureValue}
                  tone={exposureValue >= 0.35 ? "fail" : "pass"}
                />
              </div>

              <p className="micro-card__excerpt">{inspected.note}</p>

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

          <div className="idle-strip">
            <div className="idle-left" data-muted={cardOpen ? "true" : undefined}>
              <span className="idle-id">{inspected.key}</span>
              <p className="idle-excerpt">{inspected.note}</p>
            </div>

            <div className="scenario-nav" role="group" aria-label="Reply drafts">
              <button
                type="button"
                className="step-btn"
                aria-label="Previous draft"
                onClick={() => stepScenario(-1)}
              >
                <svg viewBox="0 0 16 16" aria-hidden="true">
                  <path d="M9.75 3.75 5.5 8l4.25 4.25" />
                </svg>
              </button>
              <span className="scenario-count">
                {scenarioIndex + 1} / {REPLY_SCENARIOS.length}
              </span>
              <button
                type="button"
                className="step-btn"
                aria-label="Next draft"
                onClick={() => stepScenario(1)}
              >
                <svg viewBox="0 0 16 16" aria-hidden="true">
                  <path d="M6.25 3.75 10.5 8l-4.25 4.25" />
                </svg>
              </button>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}

export default PrivacyTrap;
