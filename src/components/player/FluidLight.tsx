import { useEffect, useRef } from 'react';
import { energy } from '../../lib/musicEnergy';

const VERT = `
attribute vec2 aPos;
void main() { gl_Position = vec4(aPos, 0.0, 1.0); }
`;

/**
 * Domain-warped fractal noise: smoke that folds into itself. Density above a
 * threshold becomes light, so it breaks into wisps with dark gaps between
 * them; `uCover` lowers the threshold (bigger Light size, louder music).
 */
const FRAG = `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
uniform vec2 uRes;
uniform float uTime;
uniform vec3 uC1;
uniform vec3 uC2;
uniform vec3 uC3;
uniform float uCover;
uniform float uGlow;
uniform float uShift;
uniform vec2 uFocus;
uniform float uWhite;
uniform float uScale;

// Sine-free hash: stays stable at any float precision.
float hash(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
}
float fbm(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  mat2 m = mat2(1.6, 1.2, -1.2, 1.6);
  for (int i = 0; i < 5; i++) {
    v += a * noise(p);
    p = m * p;
    a *= 0.5;
  }
  return v;
}
vec3 vivid(vec3 c) { return c / max(max(c.r, max(c.g, c.b)), 0.08); }

void main() {
  vec2 uv = gl_FragCoord.xy / uRes;
  vec2 p = (gl_FragCoord.xy - 0.5 * uRes) / uRes.y * (2.4 / uScale);
  float t = uTime;
  vec2 q = vec2(fbm(p + vec2(0.0, t * 0.9)), fbm(p + vec2(5.2, 1.3) - t * 0.7));
  vec2 r = vec2(fbm(p + 3.6 * q + vec2(1.7, 9.2) + t * 0.5), fbm(p + 3.6 * q + vec2(8.3, 2.8) - t * 0.4));
  float f = fbm(p + 3.2 * r);

  vec3 col = mix(vivid(uC1), vivid(uC2), clamp(length(q) * 1.1 + uShift * 0.3, 0.0, 1.0));
  col = mix(col, vivid(uC3), clamp(r.x * r.x * 1.4 - uShift * 0.2, 0.0, 1.0));

  // Only the thickest folds glow, so the smoke breaks into wisps with dark gaps.
  float threshold = 0.74 - uCover * 0.24;
  float density = smoothstep(threshold, threshold + 0.26, f + 0.1 * length(r));
  density *= density;
  // Brightest around the artwork, falling off toward the edges of the room.
  density *= mix(1.15, 0.4, smoothstep(0.0, 1.0, distance(uv, uFocus)));
  // uGlow carries brightness (up to 2x) and the music; light can overdrive past 1 before clamping.
  density = clamp(density * uGlow, 0.0, 1.6);

  vec3 light = col * density * 0.6;
  gl_FragColor = vec4(mix(light, mix(vec3(1.0), col * 0.85 + 0.15, min(1.0, density * 0.6)), uWhite), 1.0);
}
`;

function compile(gl: WebGLRenderingContext, type: number, src: string) {
  const sh = gl.createShader(type)!;
  gl.shaderSource(sh, src);
  gl.compileShader(sh);
  return sh;
}

const toRgb = (() => {
  const ctx = typeof document !== 'undefined' ? document.createElement('canvas').getContext('2d') : null;
  return (c: string): [number, number, number] => {
    if (!ctx) return [1, 1, 1];
    ctx.fillStyle = '#000';
    ctx.fillStyle = c;
    const v = ctx.fillStyle as string;
    if (v.startsWith('#')) return [1, 3, 5].map((i) => parseInt(v.slice(i, i + 2), 16) / 255) as [number, number, number];
    const m = v.match(/[\d.]+/g);
    return m ? (m.slice(0, 3).map((n) => Number(n) / 255) as [number, number, number]) : [1, 1, 1];
  };
})();

/**
 * Studio mode's fluid light: smoky, gas-like light in the song's colors that
 * flows across the whole Now Playing screen. With music reactivity it speeds
 * up, thickens and shifts color with the bass and loudness.
 */
export default function FluidLight(props: {
  colors: string[];
  target: HTMLElement | null;
  playing: boolean;
  /** Follow the music (and how strongly, 0–2). */
  reacting: boolean;
  reactAmt: number;
  mode: 'black' | 'white';
  /** Brightness 0–2, screen coverage 0–1, flow speed 0.25–3, wisp size 0.5–2. */
  brightness: number;
  amount: number;
  speed: number;
  scale: number;
}) {
  const { mode } = props;
  const canvas = useRef<HTMLCanvasElement>(null);
  const live = useRef(props);
  live.current = props;

  useEffect(() => {
    const el = canvas.current;
    const gl = el?.getContext('webgl', { antialias: false, alpha: false, premultipliedAlpha: false });
    if (!el || !gl) return;
    const prog = gl.createProgram()!;
    const vs = compile(gl, gl.VERTEX_SHADER, VERT);
    const fs = compile(gl, gl.FRAGMENT_SHADER, FRAG);
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      // Never let a blank (white) canvas cover the screen.
      el.style.display = 'none';
      console.warn('[fluid light] shader failed:', gl.getShaderInfoLog(vs), gl.getShaderInfoLog(fs), gl.getProgramInfoLog(prog));
      return;
    }
    gl.useProgram(prog);
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const aPos = gl.getAttribLocation(prog, 'aPos');
    gl.enableVertexAttribArray(aPos);
    gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);
    const u = (n: string) => gl.getUniformLocation(prog, n);
    const U = {
      res: u('uRes'), time: u('uTime'), c1: u('uC1'), c2: u('uC2'), c3: u('uC3'),
      cover: u('uCover'), glow: u('uGlow'), shift: u('uShift'), focus: u('uFocus'), white: u('uWhite'), scale: u('uScale'),
    };

    const resize = () => {
      // Smoke is soft, so a big screen renders at half resolution (a quarter of the cost);
      // a small canvas like the mini player's renders at device resolution so it doesn't look blocky.
      const area = el.clientWidth * el.clientHeight;
      const scale = area > 600_000 ? 0.5 : Math.min(2, window.devicePixelRatio || 1);
      const w = Math.max(1, Math.round(el.clientWidth * scale));
      const h = Math.max(1, Math.round(el.clientHeight * scale));
      if (el.width !== w || el.height !== h) {
        el.width = w;
        el.height = h;
        gl.viewport(0, 0, w, h);
      }
    };
    const ro = new ResizeObserver(resize);
    ro.observe(el);
    resize();

    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let time = Math.random() * 100;
    let last = performance.now();
    let glow = 0.9;
    let cover = 0.5;
    let shift = 0;
    let colorsKey = '';
    let rgb: [number, number, number][] = [];
    let raf = 0;

    const frame = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const s = live.current;
      // Music influence, scaled by the reaction strength (0 when not reacting).
      const k = s.reacting ? s.reactAmt : 0;
      const bass = energy.bass * k;
      const level = energy.level * k;
      const beat = energy.beat * k;

      // Flow speed, density and color drift follow the music when reacting.
      const base = 0.07 * s.speed;
      const speed = !s.playing ? 0.015 * s.speed : base * (k ? 0.7 + level * 1.7 + bass * 2.3 : 1);
      time += dt * (reduce ? speed * 0.15 : speed);
      const targetGlow = (!s.playing ? 0.7 : 1 + (k ? level * 0.45 + beat * 0.35 - 0.25 * k : 0)) * s.brightness;
      glow += (targetGlow - glow) * Math.min(1, dt * 8);
      const targetCover = s.amount + bass * 0.18;
      cover += (targetCover - cover) * Math.min(1, dt * 4);
      shift += ((k ? energy.bass - 0.5 : 0) * Math.min(1, k) - shift) * Math.min(1, dt * 2);

      const key = s.colors.join('|');
      if (key !== colorsKey) {
        colorsKey = key;
        rgb = [0, 1, 2].map((i) => toRgb(s.colors[i] ?? s.colors[0] ?? '#ffffff'));
      }

      let fx = 0.32;
      let fy = 0.55;
      if (s.target) {
        const r = s.target.getBoundingClientRect();
        const p = el.getBoundingClientRect();
        if (p.width && p.height) {
          fx = (r.left + r.width / 2 - p.left) / p.width;
          fy = 1 - (r.top + r.height / 2 - p.top) / p.height;
        }
      }

      gl.uniform2f(U.res, el.width, el.height);
      gl.uniform1f(U.time, time);
      gl.uniform3fv(U.c1, rgb[0]);
      gl.uniform3fv(U.c2, rgb[1]);
      gl.uniform3fv(U.c3, rgb[2]);
      gl.uniform1f(U.cover, cover);
      gl.uniform1f(U.glow, glow);
      gl.uniform1f(U.shift, shift);
      gl.uniform2f(U.focus, fx, fy);
      gl.uniform1f(U.white, s.mode === 'white' ? 1 : 0);
      gl.uniform1f(U.scale, s.scale);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      // Free our objects but keep the context: a remount reuses this same canvas's context.
      gl.deleteProgram(prog);
      gl.deleteShader(vs);
      gl.deleteShader(fs);
      gl.deleteBuffer(buf);
    };
  }, []);

  return (
    <canvas
      ref={canvas}
      aria-hidden
      className="absolute inset-0 h-full w-full"
      style={{ mixBlendMode: mode === 'black' ? 'screen' : 'multiply' }}
    />
  );
}
