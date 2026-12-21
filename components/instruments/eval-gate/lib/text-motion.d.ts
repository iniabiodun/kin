export interface RollOptions {
  format?: Intl.NumberFormatOptions;
  locale?: string;
  duration?: number;
  stagger?: number;
  easing?: string;
  trend?: 1 | -1;
  cue?: boolean;
}

export function roll(el: HTMLElement | null, value: number | string, opts?: RollOptions): Animation[];
