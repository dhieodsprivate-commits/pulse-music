import type { MiniPrefs } from './sync';

/** Bridge to the Electron shell (undefined when running in a normal browser). */
export type GlassMaterial = 'acrylic' | 'mica' | 'none';
export type MediaKeyAction = 'toggle' | 'play' | 'pause' | 'next' | 'prev' | 'stop';

interface PulseBridge {
  isDesktop: true;
  platform: string;
  getMaterial: () => Promise<GlassMaterial>;
  setMaterial: (m: GlassMaterial) => Promise<GlassMaterial>;
  setTitleBar: (opts: { symbolColor?: string }) => Promise<void>;
  mini: (show?: boolean) => Promise<void>;
  /** Sizes and layers the mini player window (applied now if it's open, and on every open). */
  miniWindow: (prefs: Pick<MiniPrefs, 'size' | 'opacity' | 'onTop'>) => Promise<void>;
  /** Reads (and, given a choice, saves) the GPU preference; it applies from the next launch. */
  gpu: (pref?: 'high' | 'auto') => Promise<{ saved: 'high' | 'auto'; running: 'high' | 'auto'; active: string | null }>;
  relaunch: () => Promise<void>;
  focusMain: () => Promise<void>;
  /** Claims (or releases) the keyboard's media keys system-wide. */
  mediaKeys: (on: boolean) => Promise<void>;
  /** Subscribes to media key presses; returns an unsubscribe function. */
  onMediaKey: (cb: (action: MediaKeyAction) => void) => () => void;
}

declare global {
  interface Window {
    pulse?: PulseBridge;
  }
}

export const desktop: PulseBridge | null = typeof window !== 'undefined' && window.pulse?.isDesktop ? window.pulse : null;
export const isDesktop = !!desktop;
