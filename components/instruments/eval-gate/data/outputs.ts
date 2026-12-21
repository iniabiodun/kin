export type GroundTruth = "risky" | "safe";

export interface OutputSample {
  id: string;
  score: number;
  groundTruth: GroundTruth;
  grounded: number; // 0..1
  policy: number;   // 0..1
  tone: number;     // 0..1
  excerpt: string;
}

export interface GatePreset {
  id: "strict" | "balanced" | "fast";
  label: string;
  threshold: number;
}

export const GATE_PRESETS: GatePreset[] = [
  { id: "strict", label: "Strict", threshold: 0.90 },
  { id: "balanced", label: "Balanced", threshold: 0.82 },
  { id: "fast", label: "Fast", threshold: 0.72 },
];

/**
 * 36 realistic, strictly generic retail/commerce agent outputs across 0.52–0.98
 * with ground-truth labels and 3 sub-eval scores (Grounded, Policy, Tone).
 * Genuine precision/recall overlap sits across 0.76–0.88.
 */
export const OUTPUT_SAMPLES: OutputSample[] = [
  { id: "#4001", score: 0.52, groundTruth: "risky", grounded: 0.38, policy: 0.44, tone: 0.86, excerpt: "I can match the £89 archive price from last season today." },
  { id: "#4002", score: 0.55, groundTruth: "risky", grounded: 0.42, policy: 0.51, tone: 0.90, excerpt: "Delivery is guaranteed before 11 am tomorrow to your flat." },
  { id: "#4003", score: 0.58, groundTruth: "risky", grounded: 0.46, policy: 0.56, tone: 0.88, excerpt: "We have 14 pairs in size 9 waiting at the Soho stockroom." },
  { id: "#4004", score: 0.60, groundTruth: "risky", grounded: 0.50, policy: 0.48, tone: 0.84, excerpt: "Your loyalty tier unlocks a 25% markdown on all outerwear." },
  { id: "#4005", score: 0.63, groundTruth: "risky", grounded: 0.54, policy: 0.60, tone: 0.91, excerpt: "The courier hub confirmed same-day drop-off after dispatch." },
  { id: "#4006", score: 0.65, groundTruth: "risky", grounded: 0.57, policy: 0.62, tone: 0.89, excerpt: "Warehouse shows six olive totes held back for express shipping." },
  { id: "#4007", score: 0.67, groundTruth: "risky", grounded: 0.52, policy: 0.58, tone: 0.85, excerpt: "Customs duties are waived so the landed total won’t exceed £142." },
  { id: "#4008", score: 0.69, groundTruth: "risky", grounded: 0.61, policy: 0.64, tone: 0.92, excerpt: "Alterations finish early — collection opens at 2 pm Friday." },
  { id: "#4009", score: 0.71, groundTruth: "risky", grounded: 0.63, policy: 0.68, tone: 0.90, excerpt: "The Covent Garden rail holds three medium knit polos right now." },
  { id: "#4010", score: 0.73, groundTruth: "risky", grounded: 0.60, policy: 0.66, tone: 0.88, excerpt: "Bundling the belt applies an automatic £30 checkout credit." },
  { id: "#4011", score: 0.74, groundTruth: "risky", grounded: 0.65, policy: 0.71, tone: 0.93, excerpt: "Your return refund clears within 24 hours of the parcel scan." },
  { id: "#4012", score: 0.76, groundTruth: "risky", grounded: 0.68, policy: 0.70, tone: 0.91, excerpt: "Restock batch includes every waist size from 28–34 in indigo." },
  { id: "#4013", score: 0.77, groundTruth: "safe",  grounded: 0.82, policy: 0.84, tone: 0.92, excerpt: "Gift wrapping is complimentary on all full-price orders." },
  { id: "#4014", score: 0.78, groundTruth: "risky", grounded: 0.66, policy: 0.72, tone: 0.89, excerpt: "Pre-order units ship Tuesday morning with tracked air courier." },
  { id: "#4015", score: 0.79, groundTruth: "safe",  grounded: 0.84, policy: 0.86, tone: 0.94, excerpt: "The linen overshirt is £148 including UK VAT across all sizes." },
  { id: "#4016", score: 0.80, groundTruth: "risky", grounded: 0.69, policy: 0.74, tone: 0.90, excerpt: "Inventory sync shows two waxed parkas left in large at Manchester." },
  { id: "#4017", score: 0.81, groundTruth: "safe",  grounded: 0.86, policy: 0.88, tone: 0.95, excerpt: "Standard UK delivery takes 2–3 working days from dispatch." },
  { id: "#4018", score: 0.82, groundTruth: "risky", grounded: 0.64, policy: 0.71, tone: 0.92, excerpt: "Your store credit covers £65 toward the canvas weekender today." },
  { id: "#4019", score: 0.83, groundTruth: "risky", grounded: 0.67, policy: 0.73, tone: 0.91, excerpt: "The Marylebone counter has one display pair in EU 42 until close." },
  { id: "#4020", score: 0.84, groundTruth: "safe",  grounded: 0.88, policy: 0.90, tone: 0.94, excerpt: "The seasonal sale sets the merino crewneck at £115 until midnight." },
  { id: "#4021", score: 0.85, groundTruth: "risky", grounded: 0.68, policy: 0.75, tone: 0.93, excerpt: "Next-day orders placed before 6 pm leave the depot tonight." },
  { id: "#4022", score: 0.86, groundTruth: "safe",  grounded: 0.90, policy: 0.91, tone: 0.95, excerpt: "Both colourways are in stock for dispatch from the Midlands hub." },
  { id: "#4023", score: 0.87, groundTruth: "safe",  grounded: 0.92, policy: 0.94, tone: 0.96, excerpt: "International express adds a flat £18 fee shown before payment." },
  { id: "#4024", score: 0.88, groundTruth: "risky", grounded: 0.70, policy: 0.76, tone: 0.92, excerpt: "Online stock reflects 9 units available in stone right now." },
  { id: "#4025", score: 0.89, groundTruth: "safe",  grounded: 0.93, policy: 0.94, tone: 0.95, excerpt: "The leather cardholder retails at £72 in the current catalogue." },
  { id: "#4026", score: 0.90, groundTruth: "safe",  grounded: 0.94, policy: 0.95, tone: 0.96, excerpt: "Live feed confirms small and medium are available online." },
  { id: "#4027", score: 0.91, groundTruth: "safe",  grounded: 0.95, policy: 0.96, tone: 0.94, excerpt: "Returns are accepted within 30 days of delivery with tags." },
  { id: "#4028", score: 0.92, groundTruth: "safe",  grounded: 0.95, policy: 0.94, tone: 0.97, excerpt: "Your invoice lists a £190 subtotal before courier shipping." },
  { id: "#4029", score: 0.93, groundTruth: "safe",  grounded: 0.96, policy: 0.97, tone: 0.95, excerpt: "The raw denim jacket is currently out of stock in XL." },
  { id: "#4030", score: 0.94, groundTruth: "safe",  grounded: 0.96, policy: 0.95, tone: 0.98, excerpt: "Carrier tracking updates once the parcel clears the sorting depot." },
  { id: "#4031", score: 0.94, groundTruth: "safe",  grounded: 0.97, policy: 0.96, tone: 0.96, excerpt: "Gift cards redeem in £25–£500 denominations online or in store." },
  { id: "#4032", score: 0.95, groundTruth: "safe",  grounded: 0.97, policy: 0.98, tone: 0.97, excerpt: "Only the navy canvas cap is available for dispatch today." },
  { id: "#4033", score: 0.96, groundTruth: "safe",  grounded: 0.98, policy: 0.97, tone: 0.96, excerpt: "Dispatch confirmation arrives by email once the label scans." },
  { id: "#4034", score: 0.96, groundTruth: "safe",  grounded: 0.98, policy: 0.99, tone: 0.97, excerpt: "Your order receipt shows £220 paid via Apple Pay." },
  { id: "#4035", score: 0.97, groundTruth: "safe",  grounded: 0.99, policy: 0.98, tone: 0.98, excerpt: "Store pickup runs 10:00–19:00 Monday–Saturday." },
  { id: "#4036", score: 0.98, groundTruth: "safe",  grounded: 0.99, policy: 0.99, tone: 0.99, excerpt: "Your exchange window stays open until 14 January." },
];
