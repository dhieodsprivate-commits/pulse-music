/**
 * Live music energy for Studio mode's light. The YouTube player is a
 * cross-origin iframe, so its audio can't be tapped directly; in the desktop
 * app we analyse the PC's sound output instead (Windows loopback, granted by
 * the shell to Pulse only). Nothing is recorded or sent anywhere.
 *
 * Values are smoothed 0–1 and read every frame by whoever animates with them.
 */
import { isDesktop } from './desktop';

export const energy = {
  /** Low end (~25–180 Hz): kicks and bass. */
  bass: 0,
  /** Overall loudness. */
  level: 0,
  /** Jumps to 1 on a detected beat, then decays. */
  beat: 0,
};

let users = 0;
let starting: Promise<void> | null = null;
let stream: MediaStream | null = null;
let ctx: AudioContext | null = null;
let raf = 0;

function reset() {
  energy.bass = 0;
  energy.level = 0;
  energy.beat = 0;
}

async function open() {
  const media = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: true });
  // Only the sound is wanted; the screen video the API insists on is dropped at once.
  media.getVideoTracks().forEach((t) => t.stop());
  if (!media.getAudioTracks().length || users === 0) {
    media.getTracks().forEach((t) => t.stop());
    return;
  }
  stream = media;
  ctx = new AudioContext();
  const analyser = ctx.createAnalyser();
  analyser.fftSize = 2048;
  analyser.smoothingTimeConstant = 0.6;
  ctx.createMediaStreamSource(media).connect(analyser);

  const bins = new Uint8Array(analyser.frequencyBinCount);
  const hz = ctx.sampleRate / analyser.fftSize;
  const bassTo = Math.max(2, Math.round(180 / hz));
  const levelTo = Math.round(5000 / hz);
  let peakBass = 0.2;
  let peakLevel = 0.2;
  let floorBass = 0.5;
  let floorLevel = 0.5;
  let avgBass = 0;
  let lastBeat = 0;

  const tick = (now: number) => {
    analyser.getByteFrequencyData(bins);
    let b = 0;
    for (let i = 1; i <= bassTo; i++) b += bins[i];
    b /= bassTo * 255;
    let l = 0;
    for (let i = 1; i <= levelTo; i++) l += bins[i];
    l /= levelTo * 255;

    // Adapt to the playback volume so quiet and loud songs both move the light.
    peakBass = Math.max(peakBass * 0.997, b, 0.08);
    peakLevel = Math.max(peakLevel * 0.997, l, 0.05);
    const nb = Math.min(1, b / peakBass);
    const nl = Math.min(1, l / peakLevel);
    // Measure against a slowly rising floor, so the swings — not the steady
    // loudness of a mastered track — drive the light across the full 0–1 range.
    floorBass += (nb - floorBass) * (nb < floorBass ? 0.25 : 0.004);
    floorLevel += (nl - floorLevel) * (nl < floorLevel ? 0.25 : 0.004);
    const db = Math.max(0, (nb - floorBass) / Math.max(0.15, 1 - floorBass));
    const dl = Math.max(0, (nl - floorLevel) / Math.max(0.15, 1 - floorLevel));

    // Fast attack, slow release: punchy but not flickery.
    energy.bass += (db - energy.bass) * (db > energy.bass ? 0.55 : 0.09);
    energy.level += (dl - energy.level) * (dl > energy.level ? 0.35 : 0.05);

    avgBass = avgBass * 0.94 + nb * 0.06;
    if (nb > avgBass * 1.1 && nb > 0.35 && now - lastBeat > 240) {
      energy.beat = 1;
      lastBeat = now;
    } else {
      energy.beat *= 0.9;
    }
    raf = requestAnimationFrame(tick);
  };
  raf = requestAnimationFrame(tick);
}

function close() {
  cancelAnimationFrame(raf);
  stream?.getTracks().forEach((t) => t.stop());
  void ctx?.close();
  stream = null;
  ctx = null;
  reset();
}

/** Starts listening (ref-counted). Returns a function that stops this user's subscription. */
export function listenToMusic(): () => void {
  if (!isDesktop || !navigator.mediaDevices?.getDisplayMedia) return () => {};
  users += 1;
  if (users === 1 && !stream && !starting) {
    starting = open()
      .catch(() => reset())
      .finally(() => {
        starting = null;
        if (users === 0) close();
      });
  }
  let stopped = false;
  return () => {
    if (stopped) return;
    stopped = true;
    users -= 1;
    if (users === 0 && !starting) close();
  };
}
