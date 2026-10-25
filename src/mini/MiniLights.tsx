import { useEffect, useRef, useState } from 'react';
import { lightTint } from '../lib/color';
import { sized } from '../lib/format';
import { energy } from '../lib/musicEnergy';

/**
 * The mini player's bloom: a glow behind the cover in the cover's own colors,
 * swelling and kicking with the music when reacting. Sits at -z-10 inside the
 * (isolated) mini window, so it lights the player's background, not its controls.
 */
export function MiniBloom({
  src,
  mode,
  playing,
  brightness,
  reacting,
  reactAmt,
}: {
  src?: string;
  mode: 'black' | 'white';
  playing: boolean;
  brightness: number;
  reacting: boolean;
  reactAmt: number;
}) {
  const pulse = useRef<HTMLDivElement>(null);
  const live = useRef({ reacting, reactAmt });
  live.current = { reacting, reactAmt };

  // Same-origin relay so lightTint can read the pixels.
  const relay = src ? `/api/art?u=${encodeURIComponent(sized(src, 226) ?? src)}` : undefined;
  const [art, setArt] = useState<{ from: string; url: string }>();
  useEffect(() => {
    if (!relay) return;
    let alive = true;
    void lightTint(relay, mode).then((url) => alive && setArt({ from: `${mode}|${relay}`, url: url ?? relay }));
    return () => {
      alive = false;
    };
  }, [mode, relay]);

  useEffect(() => {
    let raf = 0;
    const frame = () => {
      const el = pulse.current;
      if (el) {
        const { reacting: on, reactAmt: amt } = live.current;
        if (on) {
          el.style.transform = `scale(${1 + energy.bass * 0.2 * amt + energy.beat * 0.14 * amt})`;
          el.style.opacity = String(Math.min(1, 1 - 0.45 * Math.min(1, amt) + Math.max(energy.level, energy.bass) * 0.5 * amt));
        } else if (el.style.transform) {
          el.style.transform = '';
          el.style.opacity = '';
        }
      }
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, []);

  const url = art && art.from === `${mode}|${relay}` ? art.url : undefined;
  if (!url) return null;
  const blend = mode === 'black' ? 'screen' : 'multiply';
  return (
    <div
      aria-hidden
      className="pointer-events-none absolute -inset-[55%] -z-10 transition-opacity duration-700"
      style={{
        opacity: Math.min(1, brightness) * (playing ? 1 : 0.7),
        filter: brightness > 1 ? `brightness(${brightness})` : undefined,
      }}
    >
      <div ref={pulse} className="absolute inset-0 will-change-transform">
        <img src={url} alt="" draggable={false} className="absolute inset-0 h-full w-full object-cover" style={{ filter: 'blur(26px) saturate(1.6) brightness(1.3)', mixBlendMode: blend }} />
        <img
          src={url}
          alt=""
          draggable={false}
          className="absolute inset-[22%] h-[56%] w-[56%] object-cover"
          style={{ filter: 'blur(12px) saturate(1.6) brightness(1.4)', mixBlendMode: blend }}
        />
      </div>
    </div>
  );
}
