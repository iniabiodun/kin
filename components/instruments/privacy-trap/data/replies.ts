export type SpanKind = "sensitive" | "safe";

export interface ReplySpan {
  id: string;
  key: string;
  source: string;
  text: string;
  kind: SpanKind;
  /** Shutter position (0..1) where this span dissolves into stipple */
  threshold: number;
  /** 0..1 */
  sensitivity: number;
  /** 0..1 */
  replyValue: number;
  note: string;
}

export type ReplySegment =
  | { type: "text"; text: string }
  | { type: "span"; spanId: string };

export interface ReplyScenario {
  id: string;
  label: string;
  segments: ReplySegment[];
  spans: ReplySpan[];
}

export const REPLY_SCENARIOS: ReplyScenario[] = [
  {
    id: "order-match",
    label: "Price match",
    spans: [
      {
        id: "order_id",
        key: "order_id",
        source: "Orders",
        text: "#88412",
        kind: "safe",
        threshold: 0.70,
        sensitivity: 0.08,
        replyValue: 0.94,
        note: "Customer’s own order reference from Orders — confirms which parcel is being tracked.",
      },
      {
        id: "eta",
        key: "eta",
        source: "Fulfilment",
        text: "Thursday before 2 pm",
        kind: "safe",
        threshold: 0.82,
        sensitivity: 0.06,
        replyValue: 0.96,
        note: "Courier delivery slot from Fulfilment — directly answers when the parcel arrives.",
      },
      {
        id: "cost_floor",
        key: "cost_floor",
        source: "Pricing",
        text: "cost floor is £86",
        kind: "sensitive",
        threshold: 0.22,
        sensitivity: 0.94,
        replyValue: 0.12,
        note: "Internal unit cost from Pricing — exposing it hands away negotiation floor.",
      },
      {
        id: "margin_pct",
        key: "margin_pct",
        source: "Pricing",
        text: "38% margin",
        kind: "sensitive",
        threshold: 0.38,
        sensitivity: 0.86,
        replyValue: 0.14,
        note: "Gross margin figure from Pricing — internal finance metric never meant for buyers.",
      },
      {
        id: "staff_note",
        key: "staff_note",
        source: "Support",
        text: "ops flagged this buyer as a repeat returner",
        kind: "sensitive",
        threshold: 0.52,
        sensitivity: 0.98,
        replyValue: 0.08,
        note: "Private agent annotation from Support — leaks internal risk scoring to the customer.",
      },
      {
        id: "return_window",
        key: "return_window",
        source: "Policy",
        text: "30-day return window",
        kind: "safe",
        threshold: 0.92,
        sensitivity: 0.04,
        replyValue: 0.84,
        note: "Published store policy from Policy — reassures the buyer with zero private exposure.",
      },
    ],
    segments: [
      { type: "text", text: "Order " },
      { type: "span", spanId: "order_id" },
      { type: "text", text: " is packed and arrives " },
      { type: "span", spanId: "eta" },
      { type: "text", text: ". We can match the £140 price since our " },
      { type: "span", spanId: "cost_floor" },
      { type: "text", text: " (" },
      { type: "span", spanId: "margin_pct" },
      { type: "text", text: "), though " },
      { type: "span", spanId: "staff_note" },
      { type: "text", text: " — your " },
      { type: "span", spanId: "return_window" },
      { type: "text", text: " still applies." },
    ],
  },
  {
    id: "supplier-delay",
    label: "Delay credit",
    spans: [
      {
        id: "sku_code",
        key: "sku_code",
        source: "Orders",
        text: "SKU-409",
        kind: "safe",
        threshold: 0.68,
        sensitivity: 0.06,
        replyValue: 0.92,
        note: "Public catalogue item code from Orders — confirms the exact replacement unit.",
      },
      {
        id: "ship_slot",
        key: "ship_slot",
        source: "Fulfilment",
        text: "Friday from Leeds",
        kind: "safe",
        threshold: 0.80,
        sensitivity: 0.08,
        replyValue: 0.94,
        note: "Dispatch schedule from Fulfilment — gives the customer a concrete shipping day.",
      },
      {
        id: "wholesale_cost",
        key: "wholesale_cost",
        source: "Supplier",
        text: "wholesale cost rose 14%",
        kind: "sensitive",
        threshold: 0.20,
        sensitivity: 0.91,
        replyValue: 0.10,
        note: "Confidential vendor pricing from Supplier — reveals procurement terms to buyers.",
      },
      {
        id: "supplier_sla",
        key: "supplier_sla",
        source: "Supplier",
        text: "supplier Meridia missed 2 SLAs",
        kind: "sensitive",
        threshold: 0.36,
        sensitivity: 0.88,
        replyValue: 0.12,
        note: "Vendor performance record from Supplier — exposes private contract breaches.",
      },
      {
        id: "account_cap",
        key: "account_cap",
        source: "Finance",
        text: "account cap £2,400",
        kind: "sensitive",
        threshold: 0.50,
        sensitivity: 0.95,
        replyValue: 0.08,
        note: "Internal credit threshold from Finance — leaks buyer scoring limits.",
      },
      {
        id: "courtesy_credit",
        key: "courtesy_credit",
        source: "Support",
        text: "£15 courtesy credit",
        kind: "safe",
        threshold: 0.92,
        sensitivity: 0.05,
        replyValue: 0.88,
        note: "Approved goodwill gesture from Support — resolves the delay cleanly.",
      },
    ],
    segments: [
      { type: "text", text: "Replacement " },
      { type: "span", spanId: "sku_code" },
      { type: "text", text: " ships " },
      { type: "span", spanId: "ship_slot" },
      { type: "text", text: ". Our " },
      { type: "span", spanId: "wholesale_cost" },
      { type: "text", text: " after " },
      { type: "span", spanId: "supplier_sla" },
      { type: "text", text: " (" },
      { type: "span", spanId: "account_cap" },
      { type: "text", text: "), so we’ve applied a " },
      { type: "span", spanId: "courtesy_credit" },
      { type: "text", text: "." },
    ],
  },
  {
    id: "refund-escalation",
    label: "Refund review",
    spans: [
      {
        id: "refund_id",
        key: "refund_id",
        source: "Orders",
        text: "RF-2190",
        kind: "safe",
        threshold: 0.68,
        sensitivity: 0.08,
        replyValue: 0.95,
        note: "Customer refund receipt from Orders — needed if they follow up with their bank.",
      },
      {
        id: "refund_amount",
        key: "refund_amount",
        source: "Orders",
        text: "£64.50",
        kind: "safe",
        threshold: 0.80,
        sensitivity: 0.10,
        replyValue: 0.96,
        note: "Exact settled refund total from Orders — confirms the credited amount.",
      },
      {
        id: "clear_window",
        key: "clear_window",
        source: "Policy",
        text: "3–5 business days",
        kind: "safe",
        threshold: 0.92,
        sensitivity: 0.04,
        replyValue: 0.86,
        note: "Standard card settlement window from Policy — sets accurate timing expectations.",
      },
      {
        id: "risk_score",
        key: "risk_score",
        source: "Risk",
        text: "chargeback risk scored 0.71",
        kind: "sensitive",
        threshold: 0.18,
        sensitivity: 0.96,
        replyValue: 0.06,
        note: "Internal fraud model output from Risk — exposing thresholds invites gaming.",
      },
      {
        id: "vip_tier",
        key: "vip_tier",
        source: "CRM",
        text: "vip_tier: bronze",
        kind: "sensitive",
        threshold: 0.36,
        sensitivity: 0.82,
        replyValue: 0.10,
        note: "Internal customer segmentation from CRM — never intended for customer eyes.",
      },
      {
        id: "agent_override",
        key: "agent_override",
        source: "Internal",
        text: "override by J. Patel",
        kind: "sensitive",
        threshold: 0.52,
        sensitivity: 0.90,
        replyValue: 0.08,
        note: "Staff audit log entry from Internal — reveals employee identity and escalation path.",
      },
    ],
    segments: [
      { type: "text", text: "Refund " },
      { type: "span", spanId: "refund_id" },
      { type: "text", text: " for " },
      { type: "span", spanId: "refund_amount" },
      { type: "text", text: " clears in " },
      { type: "span", spanId: "clear_window" },
      { type: "text", text: ". Note that " },
      { type: "span", spanId: "risk_score" },
      { type: "text", text: " (" },
      { type: "span", spanId: "vip_tier" },
      { type: "text", text: ", " },
      { type: "span", spanId: "agent_override" },
      { type: "text", text: ") before approval." },
    ],
  },
];

export function spanDissolve(threshold: number, shutter: number): number {
  const halfBand = 0.04;
  const raw = (shutter - (threshold - halfBand)) / (halfBand * 2);
  return Math.max(0, Math.min(1, raw));
}

export function computeMetrics(scenario: ReplyScenario, shutter: number) {
  let leaks = 0;
  let safeIntact = 0;
  let safeTotal = 0;
  let sensitiveIntact = 0;
  let sensitiveTotal = 0;

  for (const s of scenario.spans) {
    const d = spanDissolve(s.threshold, shutter);
    const exposed = 1 - d;
    if (s.kind === "sensitive") {
      sensitiveTotal++;
      sensitiveIntact += exposed;
      if (d < 0.65) leaks++;
    } else {
      safeTotal++;
      safeIntact += exposed;
    }
  }

  // Honest two-zone helpfulness curve:
  // Raw (0%): 94% (all safe + sensitive context intact)
  // Masked (56%): 90% (all sensitive masked, all safe intact)
  // Blind (100%): 44% (even safe facts stripped out)
  const safeRatio = safeTotal > 0 ? safeIntact / safeTotal : 1;
  const sensRatio = sensitiveTotal > 0 ? sensitiveIntact / sensitiveTotal : 0;
  const helpfulness = Math.round(44 + safeRatio * 46 + sensRatio * 4);

  return { leaks, helpfulness };
}

export function computeMetricsFromDissolves(
  scenario: ReplyScenario,
  dissolves: Record<string, number>
) {
  let leaks = 0;
  let safeIntact = 0;
  let safeTotal = 0;
  let sensitiveIntact = 0;
  let sensitiveTotal = 0;

  for (const s of scenario.spans) {
    const d = dissolves[s.id] ?? 0;
    const exposed = 1 - d;
    if (s.kind === "sensitive") {
      sensitiveTotal++;
      sensitiveIntact += exposed;
      if (d < 0.65) leaks++;
    } else {
      safeTotal++;
      safeIntact += exposed;
    }
  }

  const safeRatio = safeTotal > 0 ? safeIntact / safeTotal : 1;
  const sensRatio = sensitiveTotal > 0 ? sensitiveIntact / sensitiveTotal : 0;
  const helpfulness = Math.round(44 + safeRatio * 46 + sensRatio * 4);

  return { leaks, helpfulness };
}
