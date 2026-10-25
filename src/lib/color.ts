/**
 * Extracts a small, display-ready palette from artwork. Pixels are read from
 * the local server's same-origin artwork relay: Google's CDN answers browser
 * CORS image requests with a 429 page when it rate-limits, which would leave
 * every track on the default palette.
 */
import { sized } from './format';

export interface Palette {
  /** Vivid accent, lightened enough to read on a dark UI. */
  accent: string;
  /** Up to four colors for animated gradients. */
  colors: string[];
  /** Very dark tone for page backgrounds. */
  deep: string;
}

export const DEFAULT_PALETTE: Palette = {
  accent: '#ff4f7b',
  colors: ['#ff3d6e', '#7c5cff', '#1fb6ff', '#2a0f3d'],
  deep: '#0d0a14',
};

const cache = new Map<string, Palette>();

type RGB = [number, number, number];

function rgbToHsl([r, g, b]: RGB): RGB {
  r /= 255;
  g /= 255;
  b /= 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h = 0;
  if (max === r) h = (g - b) / d + (g < b ? 6 : 0);
  else if (max === g) h = (b - r) / d + 2;
  else h = (r - g) / d + 4;
  return [h * 60, s, l];
}

const hsl = (h: number, s: number, l: number) =>
  `hsl(${Math.round(h)}, ${Math.round(Math.min(1, s) * 100)}%, ${Math.round(Math.min(1, l) * 100)}%)`;

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('image failed'));
    img.src = src;
  });
}

function hslToRgb(h: number, s: number, l: number): RGB {
  const k = (n: number) => (n + h / 30) % 12;
  const a = s * Math.min(l, 1 - l);
  const f = (n: number) => l - a * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1));
  return [f(0) * 255, f(8) * 255, f(4) * 255];
}

const tintCache = new Map<string, string>();

/**
 * Turns artwork into colored "light" for bias lighting. Colorful pixels are
 * pushed to a vivid mid lightness so even a dark cover throws its colors hard.
 * - black wall (screened on): neutral pixels keep their own lightness, so
 *   white areas glow white and black areas stay dark.
 * - white wall (multiplied on): neutral pixels fade to near-white, so the
 *   result tints without the muddy gray a dark cover would otherwise leave.
 */
export async function lightTint(src: string, wall: 'black' | 'white'): Promise<string | undefined> {
  const key = `${wall}|${src}`;
  const hit = tintCache.get(key);
  if (hit) return hit;
  try {
    const img = await loadImage(src);
    const size = 64;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return undefined;
    ctx.drawImage(img, 0, 0, size, size);
    const frame = ctx.getImageData(0, 0, size, size);
    const { data } = frame;
    for (let i = 0; i < data.length; i += 4) {
      const r = data[i];
      const g = data[i + 1];
      const b = data[i + 2];
      const chroma = (Math.max(r, g, b) - Math.min(r, g, b)) / 255;
      const vivid = Math.min(1, chroma * 3);
      const [h, s, l] = rgbToHsl([r, g, b]);
      const light = wall === 'white' ? 0.97 - 0.47 * vivid : l * (1 - vivid) + 0.58 * vivid;
      const [nr, ng, nb] = hslToRgb(h, Math.min(1, s * 1.3 + 0.2) * vivid, light);
      data[i] = nr;
      data[i + 1] = ng;
      data[i + 2] = nb;
    }
    ctx.putImageData(frame, 0, 0);
    const url = canvas.toDataURL('image/png');
    tintCache.set(key, url);
    return url;
  } catch {
    return undefined;
  }
}

export async function extractPalette(src: string | undefined): Promise<Palette> {
  if (!src) return DEFAULT_PALETTE;
  const hit = cache.get(src);
  if (hit) return hit;
  try {
    // A small, CDN-cached variant is plenty for a 40×40 color sample.
    const small = sized(src, 120) ?? src;
    const img = await loadImage(/^https:/.test(small) ? `/api/art?u=${encodeURIComponent(small)}` : small);
    const size = 40;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return DEFAULT_PALETTE;
    // Center-crop so 16:9 video thumbnails don't sample their letterbox bars.
    const side = Math.min(img.naturalWidth, img.naturalHeight);
    ctx.drawImage(img, (img.naturalWidth - side) / 2, (img.naturalHeight - side) / 2, side, side, 0, 0, size, size);
    const { data } = ctx.getImageData(0, 0, size, size);

    // Bucket pixels by hue (12 buckets) and keep weighted averages.
    const buckets = Array.from({ length: 12 }, () => ({ w: 0, h: 0, s: 0, l: 0 }));
    let grayW = 0;
    let grayL = 0;
    for (let i = 0; i < data.length; i += 4) {
      const [h, s, l] = rgbToHsl([data[i], data[i + 1], data[i + 2]]);
      if (s < 0.14 || l < 0.07 || l > 0.95) {
        grayW += 1;
        grayL += l;
        continue;
      }
      // Favor saturated, mid-light pixels — the "colorful" parts of the art.
      const w = s * (1 - Math.abs(l - 0.5) * 1.4);
      const b = buckets[Math.floor(h / 30) % 12];
      b.w += w;
      b.h += h * w;
      b.s += s * w;
      b.l += l * w;
    }
    const ranked = buckets
      .filter((b) => b.w > 0.6)
      .map((b) => ({ h: b.h / b.w, s: b.s / b.w, l: b.l / b.w, w: b.w }))
      .sort((a, b) => b.w - a.w);

    let palette: Palette;
    if (!ranked.length) {
      // Monochrome art: keep it tasteful with a cool neutral gradient.
      const l = grayW ? grayL / grayW : 0.3;
      palette = {
        accent: hsl(220, 0.12, 0.78),
        colors: [hsl(220, 0.08, Math.max(0.18, l * 0.6)), hsl(230, 0.1, 0.34), hsl(210, 0.06, 0.12), hsl(240, 0.08, 0.5)],
        deep: hsl(230, 0.12, 0.06),
      };
    } else {
      const main = ranked[0];
      const others = ranked.slice(1, 4);
      while (others.length < 3) {
        const base = others[others.length - 1] ?? main;
        others.push({ ...base, h: (base.h + 40) % 360, l: base.l * 0.7, w: 0 });
      }
      palette = {
        accent: hsl(main.h, Math.max(0.55, main.s), Math.max(0.6, Math.min(0.72, main.l + 0.15))),
        colors: [main, ...others].map((c, i) =>
          hsl(c.h, Math.min(0.9, c.s * 1.05), Math.max(0.16, Math.min(0.58, c.l * (i === 3 ? 0.55 : 1)))),
        ),
        deep: hsl(main.h, Math.min(0.5, main.s * 0.6), 0.07),
      };
    }
    cache.set(src, palette);
    return palette;
  } catch {
    return DEFAULT_PALETTE;
  }
}
