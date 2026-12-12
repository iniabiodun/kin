/**
 * Centralized sound utility for Kin
 *
 * Configures cuelume with the `press` theme (trackpad-like clicks with deep,
 * calming tones) and subtle emphasis by default—fitting Kin's editorial
 * letterpress / cotton-paper aesthetic. Nothing arcade-y or loud.
 *
 * Persists a soundsEnabled preference in localStorage (default true),
 * and all cue helpers respect that setting before playing.
 */

import {
  play,
  setTheme,
  setEnabled,
  unlock,
  type PlayOptions,
  type SoundName,
  type Emphasis,
} from 'cuelume';

const SOUNDS_ENABLED_KEY = 'kin-sounds-enabled';

let initialized = false;

/**
 * Initialize cuelume with the press theme.
 * Called lazily on first sound-related call.
 */
function ensureInitialized(): void {
  if (initialized) return;
  if (typeof window === 'undefined') return;
  initialized = true;
  setTheme('press');
  setEnabled(isSoundsEnabled());
}

/**
 * Check whether sounds are enabled. Safe for SSR.
 */
export function isSoundsEnabled(): boolean {
  if (typeof window === 'undefined') return false;
  const stored = localStorage.getItem(SOUNDS_ENABLED_KEY);
  if (stored === null) return true; // default on
  return stored === 'true';
}

/**
 * Enable or disable sounds and persist the preference.
 * When turning on, also unlocks Web Audio so the first cue plays immediately.
 */
export function setSoundsEnabled(enabled: boolean): void {
  if (typeof window === 'undefined') return;
  localStorage.setItem(SOUNDS_ENABLED_KEY, String(enabled));
  ensureInitialized();
  setEnabled(enabled);
  if (enabled) {
    unlock().catch(() => {
      // Browser blocked audio; it will unlock on next interaction
    });
  }
}

/**
 * Play a cue if sounds are enabled and in a browser environment.
 * Wraps cuelume's play() with the enabled check and SSR guard.
 */
function safePlay(sound: SoundName, options?: PlayOptions): void {
  if (typeof window === 'undefined') return;
  ensureInitialized();
  if (!isSoundsEnabled()) return;
  try {
    play(sound, options);
  } catch {
    // Web Audio not available or blocked; fail silently
  }
}

// ---------------------------------------------------------------------------
// Curated cue helpers for Kin's surfaces
// All use subtle emphasis by default to stay calm and unobtrusive.
// ---------------------------------------------------------------------------

/**
 * Chat / editor cues (Ellis conversation)
 */
export const cues = {
  /** User sends a message to Ellis */
  send: () => safePlay('tap', { emphasis: 'subtle', volume: 0.6 }),
  /** Ellis reply finished streaming */
  reply: () => safePlay('ready', { emphasis: 'subtle', volume: 0.5 }),
  /** Ellis unavailable or error */
  unavailable: () => safePlay('error', { emphasis: 'subtle', volume: 0.5 }),
};

/**
 * Envelope tear cues
 */
export const envelopeCues = {
  /** Tear completes and envelope opens */
  tearComplete: () => safePlay('open', { emphasis: 'normal', volume: 0.6 }),
  /** Tear released early, snaps back */
  tearSnapBack: () => safePlay('close', { emphasis: 'subtle', volume: 0.4 }),
};

/**
 * Read it back magazine spread cues
 */
export const spreadCues = {
  /** Open the magazine spread view */
  open: () => safePlay('open', { emphasis: 'subtle', volume: 0.5 }),
  /** Close the magazine spread view */
  close: () => safePlay('close', { emphasis: 'subtle', volume: 0.4 }),
};

/**
 * Shelf cover cues
 */
export const shelfCues = {
  /** Click a cover to open it */
  selectCover: () => safePlay('select', { emphasis: 'subtle', volume: 0.5 }),
};

/**
 * Writing desk action row cues
 */
export const deskCues = {
  /** Click an action row */
  tapAction: () => safePlay('tap', { emphasis: 'subtle', volume: 0.5 }),
};

/**
 * Kin margin note cues
 */
export const marginNoteCues = {
  /** A margin note appears */
  appear: () => safePlay('ready', { emphasis: 'subtle', volume: 0.4 }),
  /** User clicks "Keep this" */
  keep: () => safePlay('select', { emphasis: 'subtle', volume: 0.5 }),
  /** User clicks "Let it go" */
  dismiss: () => safePlay('close', { emphasis: 'subtle', volume: 0.4 }),
};

/**
 * Settings toggle cue
 */
export const settingsCues = {
  /** Confirm sounds are on with a subtle tap */
  confirmSoundsOn: () => safePlay('toggle', { emphasis: 'subtle', volume: 0.5 }),
};

/**
 * Highlight → Ask Kin floating UI cues
 */
export const askKinCues = {
  /** Open Ask Kin from a text selection */
  select: () => safePlay('select', { emphasis: 'subtle', volume: 0.5 }),
  /** Send a quick prompt or one-tap nudge */
  tap: () => safePlay('tap', { emphasis: 'subtle', volume: 0.55 }),
  /** Dismiss the floating Ask Kin card */
  close: () => safePlay('close', { emphasis: 'subtle', volume: 0.4 }),
};
