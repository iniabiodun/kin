/**
 * Structure & surface craft variants for the editor desk.
 * Isolated so a winning variant can be promoted and the rest deleted cleanly.
 *
 * URL: ?__variant=editorial | folio | atelier
 */

export const STRUCTURE_VARIANTS = ['editorial', 'folio', 'atelier'] as const;

export type StructureVariant = (typeof STRUCTURE_VARIANTS)[number];

export const STRUCTURE_VARIANT_META: Record<
  StructureVariant,
  { id: StructureVariant; name: string; tagline: string }
> = {
  editorial: {
    id: 'editorial',
    name: 'Open Paper',
    tagline: 'Full-bleed paper desk · hairline dividers only',
  },
  folio: {
    id: 'folio',
    name: 'Recessed Folio',
    tagline: 'One framed studio on warm recessed shell',
  },
  atelier: {
    id: 'atelier',
    name: 'Floating Studio',
    tagline: 'Floating Kin panel with soft shadow',
  },
};

export const DEFAULT_STRUCTURE_VARIANT: StructureVariant = 'editorial';

export function parseStructureVariant(raw: string | null | undefined): StructureVariant {
  if (raw && (STRUCTURE_VARIANTS as readonly string[]).includes(raw)) {
    return raw as StructureVariant;
  }
  return DEFAULT_STRUCTURE_VARIANT;
}
