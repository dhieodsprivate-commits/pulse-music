/**
 * Cross-window player sync for the desktop mini player. Both windows share
 * the app origin, so a BroadcastChannel is all we need: the main window owns
 * playback and publishes state; the mini window renders it and sends commands.
 */
import type { Track } from './types';

/** How the desktop mini player looks and behaves (edited in Settings). */
export interface MiniPrefs {
  /** A slim strip, the default card, a card with big artwork, or a portrait iPod with a click wheel. */
  size: 'compact' | 'standard' | 'large' | 'ipod';
  /** Glass tinted by the artwork, neutral glass, or an opaque panel. */
  look: 'tinted' | 'clear' | 'solid';
  /** Whole-window opacity, 0.4–1. */
  opacity: number;
  onTop: boolean;
  showProgress: boolean;
  showLike: boolean;
  showTime: boolean;
}

export const DEFAULT_MINI: MiniPrefs = {
  size: 'standard',
  look: 'tinted',
  opacity: 1,
  onTop: true,
  showProgress: true,
  showLike: true,
  showTime: true,
};

export interface MiniState {
  prefs: MiniPrefs;
  /** Studio mode: the mini player goes solid black / white too. */
  studio: 'off' | 'black' | 'white';
  track: Track | null;
  isPlaying: boolean;
  currentTime: number;
  duration: number;
  liked: boolean;
  /** Effective volume, 0–100 (0 while muted). */
  volume: number;
  accent: string;
  colors: string[];
}

export type MiniCommand =
  | { cmd: 'hello' }
  | { cmd: 'toggle' }
  | { cmd: 'next' }
  | { cmd: 'prev' }
  | { cmd: 'like' }
  | { cmd: 'seek'; value: number }
  | { cmd: 'volume'; value: number }
  | { cmd: 'open-main' };

type Message = { type: 'state'; state: MiniState } | { type: 'command'; command: MiniCommand };

const CHANNEL = 'pulse-player';

export function openChannel(onMessage: (m: Message) => void) {
  if (typeof BroadcastChannel === 'undefined') return { post: () => {}, close: () => {} };
  const ch = new BroadcastChannel(CHANNEL);
  ch.onmessage = (e: MessageEvent<Message>) => onMessage(e.data);
  return {
    post: (m: Message) => ch.postMessage(m),
    close: () => ch.close(),
  };
}
