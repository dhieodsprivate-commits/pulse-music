/**
 * Cross-window player sync for the desktop mini player. Both windows share
 * the app origin, so a BroadcastChannel is all we need: the main window owns
 * playback and publishes state; the mini window renders it and sends commands.
 */
import type { Track } from './types';

/** The mini player's own light effects (independent of Now Playing's Studio settings). */
export interface MiniFx {
  /** Glow around the cover. */
  bloom: boolean;
  bloomBright: number;
  bloomReact: boolean;
  bloomReactAmt: number;
  /** Gas-like smoke behind the player. */
  smoke: boolean;
  smokeBright: number;
  smokeAmount: number;
  smokeSpeed: number;
  smokeScale: number;
  smokeColor: 'song' | 'accent' | 'mono';
  smokeReact: boolean;
  smokeReactAmt: number;
}

export const DEFAULT_MINI_FX: MiniFx = {
  bloom: false,
  bloomBright: 1,
  bloomReact: true,
  bloomReactAmt: 1,
  smoke: false,
  smokeBright: 1,
  smokeAmount: 0.45,
  smokeSpeed: 1,
  smokeScale: 1,
  smokeColor: 'song',
  smokeReact: true,
  smokeReactAmt: 1,
};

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
  fx: MiniFx;
}

export const DEFAULT_MINI: MiniPrefs = {
  size: 'standard',
  look: 'tinted',
  opacity: 1,
  onTop: true,
  showProgress: true,
  showLike: true,
  showTime: true,
  fx: DEFAULT_MINI_FX,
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
  | { cmd: 'open-main' }
  /** The mini window is closing (stop streaming music energy to it). */
  | { cmd: 'bye' };

/** Live music energy (0–1), streamed from the main window while the mini player's lights react. */
export interface MiniEnergy {
  bass: number;
  level: number;
  beat: number;
}

type Message = { type: 'state'; state: MiniState } | { type: 'command'; command: MiniCommand } | { type: 'energy'; energy: MiniEnergy };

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
