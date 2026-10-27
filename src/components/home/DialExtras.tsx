import { useMemo, useRef, useState, type CSSProperties, type MouseEvent } from 'react';
import { AnimatePresence, animate, motion, useMotionValue, useReducedMotion } from 'motion/react';
import { Pause, Play, Shuffle } from 'lucide-react';
import type { Track } from '../../lib/types';
import { shuffle } from '../../lib/format';
import { usePlayer, useCurrentTrack } from '../../store/player';
import { Artwork, cx } from '../ui/primitives';

// ---------------------------------------------------------------------------
// Dice — rolls a random recommended song
// ---------------------------------------------------------------------------

export const DICE_TITLE = 'Dice roll';

/** Cell indices (3×3 grid) holding a pip for each face value. */
const PIPS: Record<number, number[]> = {
  1: [4],
  2: [0, 8],
  3: [0, 4, 8],
  4: [0, 2, 6, 8],
  5: [0, 2, 4, 6, 8],
  6: [0, 2, 3, 5, 6, 8],
};

// Opposite faces sum to 7, like a real die. Half the cube is 21cqw (die = 42% of the tile).
const FACES: { value: number; transform: string }[] = [
  { value: 1, transform: 'translateZ(21cqw)' },
  { value: 6, transform: 'rotateY(180deg) translateZ(21cqw)' },
  { value: 3, transform: 'rotateY(90deg) translateZ(21cqw)' },
  { value: 4, transform: 'rotateY(-90deg) translateZ(21cqw)' },
  { value: 2, transform: 'rotateX(90deg) translateZ(21cqw)' },
  { value: 5, transform: 'rotateX(-90deg) translateZ(21cqw)' },
];

/** Cube rotation [x, y] that turns each face toward the viewer. */
const SHOW: Record<number, [number, number]> = { 1: [0, 0], 6: [0, 180], 3: [0, -90], 4: [0, 90], 2: [-90, 0], 5: [90, 0] };
// Resting tilt so two more faces peek out and the cube reads as 3D.
const TILT: [number, number] = [-17, 24];

/** Spin `from` forward by `spins` full turns, ending on an angle equivalent to `to`. */
const spinTo = (from: number, to: number, spins: number, dir: 1 | -1) => {
  const delta = (((to - from) * dir) % 360 + 360) % 360;
  return from + dir * (spins * 360 + delta);
};

function DieFace({ value, transform }: { value: number; transform: string }) {
  const pips = PIPS[value];
  return (
    <div
      className="absolute inset-0 grid grid-cols-3 grid-rows-3 place-items-center rounded-[18%] p-[14%] [background:linear-gradient(145deg,#ffffff,#e4e1ee)] shadow-[inset_0_0_0_1px_rgba(0,0,0,0.06),inset_-0.6cqw_-0.8cqw_1.6cqw_rgba(40,30,70,0.18),inset_0.5cqw_0.5cqw_1cqw_rgba(255,255,255,0.9)]"
      style={{ transform }}
    >
      {Array.from({ length: 9 }, (_, i) => (
        <span
          key={i}
          className={cx(
            'rounded-full',
            pips.includes(i) &&
              (value === 1
                ? 'h-[110%] w-[110%] bg-[var(--accent)] shadow-[inset_0_0.4cqw_0.8cqw_rgba(0,0,0,0.35)]'
                : 'h-[78%] w-[78%] bg-[#1c1a26] shadow-[inset_0_0.4cqw_0.6cqw_rgba(0,0,0,0.6),0_0.2cqw_0_rgba(255,255,255,0.7)]'),
          )}
        />
      ))}
    </div>
  );
}

/** Confetti-style sparks and a shockwave ring fired when the die lands. */
function Burst() {
  const sparks = useMemo(
    () =>
      Array.from({ length: 14 }, (_, i) => {
        const a = (i / 14) * Math.PI * 2 + Math.random() * 0.4;
        const r = 34 + Math.random() * 22;
        return { x: Math.cos(a) * r, y: Math.sin(a) * r, s: 0.5 + Math.random() * 0.8, white: i % 3 === 0 };
      }),
    [],
  );
  return (
    <div className="pointer-events-none absolute top-[38%] left-1/2 z-20">
      <motion.span
        className="absolute -top-[21cqw] -left-[21cqw] h-[42cqw] w-[42cqw] rounded-[30%] border-2 border-[var(--accent)]"
        initial={{ scale: 0.9, opacity: 0.9 }}
        animate={{ scale: 2.3, opacity: 0 }}
        transition={{ duration: 0.65, ease: [0.15, 0.8, 0.3, 1] }}
      />
      {sparks.map((p, i) => (
        <motion.span
          key={i}
          className={cx('absolute -top-1 -left-1 h-2 w-2 rounded-full', p.white ? 'bg-white' : 'bg-[var(--accent)]')}
          style={{ boxShadow: '0 0 10px var(--accent)' }}
          initial={{ x: 0, y: 0, scale: p.s, opacity: 1 }}
          animate={{ x: `${p.x}cqw`, y: `${p.y}cqw`, scale: 0, opacity: 0 }}
          transition={{ duration: 0.7 + Math.random() * 0.25, ease: [0.1, 0.8, 0.3, 1] }}
        />
      ))}
    </div>
  );
}

export function DiceTile({ pool }: { pool: Track[] }) {
  const reduce = useReducedMotion();
  const current = useCurrentTrack();
  const fromDice = usePlayer((s) => s.source?.title === DICE_TITLE);
  const [rolled, setRolled] = useState<Track | null>(() => (fromDice ? current : null));
  const [rolling, setRolling] = useState(false);
  const [burst, setBurst] = useState(0);
  const rx = useMotionValue(TILT[0]);
  const ry = useMotionValue(TILT[1]);
  const hop = useRef<HTMLDivElement>(null);
  const shadow = useRef<HTMLDivElement>(null);
  const tile = useRef<HTMLButtonElement>(null);

  const roll = async () => {
    if (rolling || !pool.length) return;
    const options = pool.filter((t) => t.id !== current?.id && t.id !== rolled?.id);
    const pick = (options.length ? options : pool)[Math.floor(Math.random() * (options.length || pool.length))];
    if (pick.thumbnail) new Image().src = pick.thumbnail; // warm the cache for the reveal
    setRolling(true);

    const face = 1 + Math.floor(Math.random() * 6);
    const [bx, by] = SHOW[face];
    const d = reduce ? 0.25 : 1.15;
    const spin = { duration: d * 0.94, ease: [0.18, 0.75, 0.22, 1] as const };
    const times = [0, 0.38, 0.7, 0.84, 1];
    await Promise.all([
      animate(rx, spinTo(rx.get(), bx + TILT[0], reduce ? 0 : 2, -1), spin),
      animate(ry, spinTo(ry.get(), by + TILT[1], reduce ? 0 : 3, 1), spin),
      hop.current &&
        animate(hop.current, { y: ['0%', '-62%', '0%', '-13%', '0%'], scale: [1, 1.08, 0.94, 1.02, 1] }, { duration: d, times, ease: 'easeInOut' }),
      shadow.current &&
        animate(shadow.current, { scaleX: [1, 0.5, 1.12, 0.86, 1], opacity: [0.55, 0.18, 0.7, 0.45, 0.55] }, { duration: d, times }),
    ]);
    setBurst((b) => b + 1);
    if (tile.current && !reduce) void animate(tile.current, { scale: [1, 0.95, 1.025, 1] }, { duration: 0.4 });
    setRolled(pick);
    setRolling(false);
    const rest = shuffle(pool.filter((t) => t.id !== pick.id));
    usePlayer.getState().playQueue([pick, ...rest], 0, { kind: 'mix', title: DICE_TITLE });
  };

  const label = rolling ? 'Rolling…' : rolled ? rolled.title : 'Roll the dice';
  const sub = rolling ? 'Picking something for you' : rolled ? `${rolled.artists[0]?.name ?? ''} · Roll again` : 'Random recommended song';

  return (
    <motion.button
      ref={tile}
      type="button"
      onClick={roll}
      disabled={!pool.length}
      aria-label={pool.length ? 'Roll the dice: play a random recommended song' : 'Dice: no recommendations yet'}
      className="group @container relative isolate aspect-square cursor-pointer overflow-hidden rounded-2xl border border-white/[0.08] bg-surface-2 text-left outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] disabled:cursor-default disabled:opacity-60"
    >
      {/* Backdrop: accent glow, swapped for the rolled song's artwork once it lands. */}
      <div className="absolute inset-0 -z-10 [background:radial-gradient(70%_60%_at_50%_42%,color-mix(in_srgb,var(--accent)_38%,transparent),transparent_75%),linear-gradient(160deg,#25223a,#0f0e16)]" />
      <AnimatePresence>
        {rolled && !rolling && (
          <motion.div
            key={rolled.id}
            className="absolute inset-0 -z-10"
            initial={{ opacity: 0, scale: 1.25, filter: 'blur(14px)' }}
            animate={{ opacity: 1, scale: 1, filter: 'blur(0px)' }}
            exit={{ opacity: 0, transition: { duration: 0.25 } }}
            transition={{ duration: 0.7, ease: [0.2, 0.8, 0.2, 1] }}
          >
            <Artwork src={rolled.thumbnail} className="h-full w-full brightness-[0.6]" rounded="xl" />
          </motion.div>
        )}
      </AnimatePresence>
      <motion.div
        className="absolute inset-0 -z-10 bg-[radial-gradient(circle_at_50%_40%,color-mix(in_srgb,var(--accent)_55%,transparent),transparent_55%)]"
        animate={{ opacity: rolling ? 1 : 0, scale: rolling ? 1.1 : 0.8 }}
        transition={{ duration: 0.4 }}
      />

      {/* The die. Outer layer floats when idle, middle hops, inner cube tumbles. */}
      <div className="absolute top-[38%] left-1/2 h-[42cqw] w-[42cqw] -translate-x-1/2 -translate-y-1/2">
        <div
          ref={shadow}
          className="absolute -bottom-[11cqw] left-1/2 h-[7cqw] w-[40cqw] -translate-x-1/2 rounded-[50%] bg-black opacity-55 blur-[3cqw]"
        />
        <div className={cx('h-full w-full', !rolling && 'animate-[dice-float_3.2s_ease-in-out_infinite]')}>
          <motion.div ref={hop} className="h-full w-full transition-[scale] duration-500 [perspective:160cqw] group-hover:scale-110">
            <motion.div className="relative h-full w-full [transform-style:preserve-3d]" style={{ rotateX: rx, rotateY: ry }}>
              {/* Inner planes fill the gaps the rounded corners leave. */}
              {['rotateY(90deg)', 'rotateX(90deg)', 'none'].map((t) => (
                <div key={t} className="absolute inset-[3%] bg-[#d6d2e2]" style={{ transform: t } as CSSProperties} />
              ))}
              {FACES.map((f) => (
                <DieFace key={f.value} {...f} />
              ))}
            </motion.div>
          </motion.div>
        </div>
      </div>
      {burst > 0 && <Burst key={burst} />}

      <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 to-transparent p-2.5 pt-8 sm:p-3 sm:pt-10">
        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={label}
            initial={{ opacity: 0, y: 8, filter: 'blur(4px)' }}
            animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
            exit={{ opacity: 0, y: -6, filter: 'blur(4px)' }}
            transition={{ duration: 0.25 }}
          >
            <p className={cx('line-clamp-1 text-[13px] leading-tight font-semibold sm:text-sm', rolled && !rolling && 'text-accent')}>{label}</p>
            <p className="mt-0.5 line-clamp-1 text-[11px] text-white/60 sm:text-xs">{sub}</p>
          </motion.div>
        </AnimatePresence>
      </div>
    </motion.button>
  );
}

// ---------------------------------------------------------------------------
// My Mix — endless radio from a random favourite, re-rollable
// ---------------------------------------------------------------------------

export const MY_MIX_TITLE = 'My Mix';

interface MixRoll {
  n: number;
  seed: Track;
  art: string[];
  hue: number;
}

// Survives navigating away from Home so the tile matches what's playing.
let savedRoll: MixRoll | null = null;

function makeRoll(pool: Track[], prev: MixRoll | null, seedId?: string): MixRoll {
  const others = pool.filter((t) => t.id !== prev?.seed.id);
  const seed = pool.find((t) => t.id === seedId) ?? (others.length ? others : pool)[Math.floor(Math.random() * (others.length || pool.length))];
  const extra = shuffle(pool.filter((t) => t.id !== seed.id && t.thumbnail && t.thumbnail !== seed.thumbnail))
    .map((t) => t.thumbnail!)
    .filter((a, i, xs) => xs.indexOf(a) === i)
    .slice(0, 2);
  // Seed artwork sits in the middle of the fan.
  const art = [extra[0], seed.thumbnail, extra[1]].filter(Boolean) as string[];
  const hue = prev ? (prev.hue + 70 + Math.floor(Math.random() * 150)) % 360 : Math.floor(Math.random() * 360);
  return { n: (prev?.n ?? 0) + 1, seed, art, hue };
}

export function MyMixTile({ pool }: { pool: Track[] }) {
  const reduce = useReducedMotion();
  const source = usePlayer((s) => s.source);
  const isPlaying = usePlayer((s) => s.isPlaying);
  const isCurrent = source?.kind === 'radio' && source.title === MY_MIX_TITLE;
  const [roll, setRoll] = useState<MixRoll>(() => {
    if (savedRoll && (!isCurrent || savedRoll.seed.id === source?.id)) return savedRoll;
    return (savedRoll = makeRoll(pool, null, isCurrent ? source?.id : undefined));
  });
  const [spins, setSpins] = useState(0);

  const start = (r: MixRoll) => usePlayer.getState().startRadio(r.seed, MY_MIX_TITLE);
  const play = (e?: MouseEvent) => {
    e?.stopPropagation();
    if (isCurrent) usePlayer.getState().toggle();
    else start(roll);
  };
  const reroll = (e: MouseEvent) => {
    e.stopPropagation();
    const next = makeRoll(pool, roll);
    savedRoll = next;
    setRoll(next);
    setSpins((s) => s + 1);
    start(next);
  };

  const mid = (roll.art.length - 1) / 2;
  return (
    <div
      role="button"
      tabIndex={0}
      onClick={() => play()}
      onKeyDown={(e) => e.key === 'Enter' && play()}
      aria-label={`${MY_MIX_TITLE}, based on ${roll.seed.title}`}
      className="group relative isolate aspect-square cursor-pointer overflow-hidden rounded-2xl outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
    >
      <AnimatePresence initial={false}>
        <motion.div
          key={roll.n}
          className="absolute inset-0 -z-10"
          style={{ background: `linear-gradient(145deg, hsl(${roll.hue}, 80%, 56%), hsl(${(roll.hue + 50) % 360}, 70%, 20%))` }}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0, transition: { duration: 0.6, delay: 0.1 } }}
          transition={{ duration: 0.6 }}
        />
      </AnimatePresence>

      {/* Fanned artwork; cards scatter and re-deal on every re-roll. */}
      <AnimatePresence initial={false}>
        {roll.art.map((a, i) => {
          const off = i - mid;
          return (
            <motion.div
              key={`${roll.n}-${a}`}
              className="absolute top-[15%] left-1/2 -ml-[25%] w-1/2"
              style={{ zIndex: off === 0 ? 3 : 1 }}
              initial={reduce ? { opacity: 0 } : { opacity: 0, y: '70%', x: `${off * 10}%`, rotate: off * 40 - 20, scale: 0.6 }}
              animate={{ opacity: 1, y: '0%', x: `${off * 26}%`, rotate: off * 9, scale: 1 }}
              exit={reduce ? { opacity: 0 } : { opacity: 0, y: '-60%', x: `${off * 70}%`, rotate: off * 35 + 15, scale: 0.7, transition: { duration: 0.35, ease: 'easeIn' } }}
              transition={{ type: 'spring', stiffness: 260, damping: 22, delay: 0.15 + Math.abs(off) * 0.08 }}
            >
              <Artwork src={a} className="aspect-square w-full shadow-xl ring-1 ring-black/20" rounded="lg" />
            </motion.div>
          );
        })}
      </AnimatePresence>

      <div className="absolute inset-x-0 bottom-0 z-10 bg-gradient-to-t from-black/80 to-transparent p-2.5 pt-8 sm:p-3 sm:pt-10">
        <p className={cx('font-display text-[15px] leading-tight font-bold sm:text-[16px]', isCurrent && 'text-accent')}>{MY_MIX_TITLE}</p>
        <AnimatePresence mode="wait" initial={false}>
          <motion.p
            key={roll.n}
            className="mt-0.5 line-clamp-1 text-[11px] text-white/65 sm:text-xs"
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.2 }}
          >
            From {roll.seed.title}
          </motion.p>
        </AnimatePresence>
      </div>

      <button
        type="button"
        onClick={reroll}
        aria-label="Randomize My Mix"
        title="Randomize"
        className="absolute top-2 left-2 z-10 grid h-8 w-8 place-items-center rounded-full bg-black/45 backdrop-blur transition hover:scale-110 hover:bg-black/65 active:scale-90"
      >
        <motion.span
          className="grid place-items-center"
          animate={{ rotate: spins * 360 }}
          transition={{ type: 'spring', stiffness: 180, damping: 14 }}
        >
          <Shuffle className="h-3.5 w-3.5" />
        </motion.span>
      </button>
      <button
        type="button"
        onClick={play}
        aria-label={isCurrent && isPlaying ? 'Pause' : `Play ${MY_MIX_TITLE}`}
        className={cx(
          'absolute top-2 right-2 z-10 grid h-9 w-9 place-items-center rounded-full bg-white text-black shadow-lg transition-all duration-300 hover:scale-110',
          isCurrent ? 'opacity-100' : 'scale-75 opacity-0 group-hover:scale-100 group-hover:opacity-100 focus-visible:opacity-100',
        )}
      >
        {isCurrent && isPlaying ? <Pause className="h-4 w-4 fill-current" /> : <Play className="ml-0.5 h-4 w-4 fill-current" />}
      </button>
    </div>
  );
}
