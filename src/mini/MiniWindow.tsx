import { useEffect, useRef, useState } from 'react';
import { Heart, Maximize2, Pause, Play, SkipBack, SkipForward, Volume1, Volume2, X } from 'lucide-react';
import { DEFAULT_MINI, openChannel, type MiniCommand, type MiniPrefs, type MiniState } from '../lib/sync';
import { desktop } from '../lib/desktop';
import { artistNames, formatTime } from '../lib/format';
import { Artwork, cx } from '../components/ui/primitives';
import FluidLight from '../components/player/FluidLight';
import { energy } from '../lib/musicEnergy';
import { MiniBloom } from './MiniLights';

/** Per-size dimensions; the window itself is sized to match by the desktop shell. */
const LAYOUT = {
  standard: { art: 'h-[100px] w-[100px]', title: 'text-[15px]', artist: 'text-xs', play: 'h-10 w-10', skip: 'h-9 w-9', icon: 'h-4 w-4' },
  large: { art: 'h-[152px] w-[152px]', title: 'text-lg', artist: 'text-sm', play: 'h-12 w-12', skip: 'h-10 w-10', icon: 'h-5 w-5' },
} as const;

/**
 * iPod-style click wheel: buttons at the compass points, a center button, and
 * dragging around the ring turns the volume (one full turn = 0 → 100%).
 */
function ClickWheel({
  volume,
  onVolume,
  children,
}: {
  volume: number;
  onVolume: (v: number) => void;
  children: React.ReactNode;
}) {
  const turned = useRef(false);

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    const r = e.currentTarget.getBoundingClientRect();
    const cx = r.left + r.width / 2;
    const cy = r.top + r.height / 2;
    // The center button is for pressing, not turning.
    if (Math.hypot(e.clientX - cx, e.clientY - cy) < r.width * 0.22) return;
    const angle = (x: number, y: number) => (Math.atan2(y - cy, x - cx) * 180) / Math.PI;
    let last = angle(e.clientX, e.clientY);
    let travel = 0;
    let level = volume;
    turned.current = false;
    const move = (ev: PointerEvent) => {
      const a = angle(ev.clientX, ev.clientY);
      let d = a - last;
      if (d > 180) d -= 360;
      if (d < -180) d += 360;
      last = a;
      travel += Math.abs(d);
      // A little slack so a slightly wobbly click still counts as a click.
      if (travel < 10) return;
      turned.current = true;
      const next = Math.max(0, Math.min(100, level + d / 3.6));
      if (Math.round(next) !== Math.round(level)) onVolume(Math.round(next));
      level = next;
    };
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
  };

  return (
    <div
      className="no-drag relative aspect-square w-full touch-none rounded-full bg-white/[0.08] shadow-[inset_0_1px_0_rgb(255_255_255/0.12),inset_0_-8px_20px_rgb(0_0_0/0.25),0_8px_24px_-8px_rgb(0_0_0/0.6)] ring-1 ring-white/10"
      onPointerDown={onPointerDown}
      onWheel={(e) => onVolume(Math.max(0, Math.min(100, volume - Math.sign(e.deltaY) * 5)))}
      // A turn that started on a button shouldn't also press it.
      onClickCapture={(e) => {
        if (!turned.current) return;
        turned.current = false;
        e.stopPropagation();
        e.preventDefault();
      }}
    >
      {children}
    </div>
  );
}

function background(look: MiniPrefs['look'], state: MiniState | null) {
  if (state && state.studio !== 'off') return 'var(--studio-bg)';
  if (look === 'solid') return 'rgb(16 15 22)';
  if (look === 'clear' || !state) return 'rgb(10 10 16 / 0.4)';
  return `linear-gradient(120deg, color-mix(in srgb, ${state.colors[0]} 38%, rgb(10 10 16 / 0.45)), rgb(10 10 16 / 0.35))`;
}

/** Always-on-top glass mini player (desktop app only). */
export default function MiniWindow() {
  const [state, setState] = useState<MiniState | null>(null);
  const [time, setTime] = useState(0);
  const send = useRef<(c: MiniCommand) => void>(() => {});
  const anchor = useRef({ t: 0, at: 0, playing: false });
  // While the click wheel turns, show our own volume rather than the main window's lagging echo.
  const [turning, setTurning] = useState<number | null>(null);
  const turnTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const lastEnergy = useRef(0);
  // The cover the smoke centres on.
  const [artEl, setArtEl] = useState<HTMLElement | null>(null);

  useEffect(() => {
    document.documentElement.classList.add('desktop');
    const ch = openChannel((m) => {
      if (m.type === 'energy') {
        Object.assign(energy, m.energy);
        lastEnergy.current = performance.now();
        return;
      }
      if (m.type !== 'state') return;
      setState(m.state);
      anchor.current = { t: m.state.currentTime, at: performance.now(), playing: m.state.isPlaying };
    });
    send.current = (command) => ch.post({ type: 'command', command });
    send.current({ cmd: 'hello' });
    // Tell the main window to stop streaming music energy once we're gone.
    const bye = () => ch.post({ type: 'command', command: { cmd: 'bye' } });
    window.addEventListener('pagehide', bye);
    return () => {
      window.removeEventListener('pagehide', bye);
      bye();
      ch.close();
    };
  }, []);

  // Smooth progress between the main window's ~4 Hz updates.
  useEffect(() => {
    let raf = 0;
    const frame = () => {
      // If the energy stream stops (paused, lights off), let the lights settle.
      if (performance.now() - lastEnergy.current > 250) {
        energy.bass *= 0.9;
        energy.level *= 0.9;
        energy.beat *= 0.9;
      }
      const a = anchor.current;
      setTime(a.playing ? a.t + (performance.now() - a.at) / 1000 : a.t);
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, []);

  const prefs = state?.prefs ?? DEFAULT_MINI;
  const studio = state?.studio ?? 'off';
  useEffect(() => {
    const root = document.documentElement;
    if (studio === 'off') delete root.dataset.studio;
    else root.dataset.studio = studio;
  }, [studio]);
  const track = state?.track ?? null;
  const duration = state?.duration || track?.duration || 0;
  const progress = duration ? Math.min(1, time / duration) : 0;
  const cmd = (c: MiniCommand) => send.current(c);
  const volume = turning ?? state?.volume ?? 80;
  const setVolume = (v: number) => {
    cmd({ cmd: 'volume', value: v });
    setTurning(v);
    clearTimeout(turnTimer.current);
    turnTimer.current = setTimeout(() => setTurning(null), 1200);
  };

  const seekBar = (
    <div
      role="slider"
      aria-label="Seek"
      aria-valuemin={0}
      aria-valuemax={Math.round(duration)}
      aria-valuenow={Math.round(time)}
      tabIndex={0}
      className="group relative h-3 cursor-pointer"
      onPointerDown={(e) => {
        if (!duration) return;
        const r = e.currentTarget.getBoundingClientRect();
        cmd({ cmd: 'seek', value: ((e.clientX - r.left) / r.width) * duration });
      }}
    >
      <div className="absolute top-1/2 h-1 w-full -translate-y-1/2 overflow-hidden rounded-full bg-white/15 transition-[height] group-hover:h-1.5">
        <div className="h-full rounded-full" style={{ width: `${progress * 100}%`, background: state?.accent ?? '#fff' }} />
      </div>
    </div>
  );

  const likeButton = (size: string) => (
    <button
      type="button"
      aria-label={state?.liked ? 'Unlike' : 'Like'}
      disabled={!track}
      onClick={() => cmd({ cmd: 'like' })}
      className={cx('grid shrink-0 place-items-center rounded-full hover:bg-white/10', size, state?.liked ? 'text-[var(--mini-accent)]' : 'text-white/70')}
      style={{ ['--mini-accent' as string]: state?.accent ?? '#ff4f7b' }}
    >
      <Heart className={cx('h-4 w-4', state?.liked && 'fill-current')} />
    </button>
  );

  const closeButton = (
    <button
      type="button"
      aria-label="Close mini player"
      onClick={() => void desktop?.mini(false)}
      className="grid h-7 w-7 shrink-0 place-items-center rounded-full text-white/60 hover:bg-white/10 hover:text-white"
    >
      <X className="h-4 w-4" />
    </button>
  );

  const transport = (play: string, skip: string, icon: string) => (
    <div className="flex items-center gap-1">
      <button type="button" aria-label="Previous" disabled={!track} onClick={() => cmd({ cmd: 'prev' })} className={cx('grid place-items-center rounded-full hover:bg-white/10 active:scale-90', skip)}>
        <SkipBack className={cx(icon, 'fill-current')} />
      </button>
      <button
        type="button"
        aria-label={state?.isPlaying ? 'Pause' : 'Play'}
        disabled={!track}
        onClick={() => cmd({ cmd: 'toggle' })}
        className={cx('grid place-items-center rounded-full bg-white text-black transition hover:scale-105 active:scale-95 disabled:opacity-40', play)}
      >
        {state?.isPlaying ? <Pause className={cx(icon, 'fill-current')} /> : <Play className={cx(icon, 'ml-0.5 fill-current')} />}
      </button>
      <button type="button" aria-label="Next" disabled={!track} onClick={() => cmd({ cmd: 'next' })} className={cx('grid place-items-center rounded-full hover:bg-white/10 active:scale-90', skip)}>
        <SkipForward className={cx(icon, 'fill-current')} />
      </button>
    </div>
  );

  // Light effects: smoke in every size, bloom where there's room for it (not Compact).
  const fx = prefs.fx;
  const lightMode = studio === 'white' ? 'white' : 'black';
  const smokeColors =
    fx.smokeColor === 'song' ? (state?.colors ?? []) : fx.smokeColor === 'accent' ? Array(3).fill(state?.accent ?? '#ff4f7b') : ['#ffffff', '#c9ccd6', '#9aa0ad'];
  const bloom = fx.bloom && prefs.size !== 'compact' && (
    <MiniBloom
      src={track?.thumbnail}
      mode={lightMode}
      playing={!!state?.isPlaying}
      brightness={fx.bloomBright}
      reacting={fx.bloomReact && !!state?.isPlaying}
      reactAmt={fx.bloomReactAmt}
    />
  );

  const title = track?.title ?? 'Nothing playing';
  const artist = track ? artistNames(track) : 'Play something in Pulse';

  return (
    <div
      className={cx(
        'app-drag relative isolate flex h-screen w-screen items-center overflow-hidden text-ink select-none',
        prefs.size === 'compact' ? 'gap-2.5 px-3' : prefs.size === 'ipod' ? 'flex-col justify-between p-3.5' : 'gap-3 p-3',
      )}
      style={{ background: background(prefs.look, state) }}
    >
      {fx.smoke && (
        <div className="pointer-events-none absolute inset-0 -z-10">
          <FluidLight
            colors={smokeColors}
            target={artEl}
            playing={!!state?.isPlaying}
            reacting={fx.smokeReact && !!state?.isPlaying}
            reactAmt={fx.smokeReactAmt}
            mode={lightMode}
            brightness={fx.smokeBright}
            amount={fx.smokeAmount}
            speed={fx.smokeSpeed}
            scale={fx.smokeScale * 0.85}
          />
        </div>
      )}
      {prefs.size === 'compact' ? (
        <>
          <button ref={setArtEl} type="button" onClick={() => cmd({ cmd: 'open-main' })} className="relative shrink-0" title="Open Pulse">
            <Artwork src={track?.thumbnail} className="h-12 w-12 shadow-lg" rounded="lg" eager />
          </button>
          <div className="relative min-w-0 flex-1">
            <p className="truncate text-sm font-semibold">{title}</p>
            <p className="truncate text-[11px] text-white/65">{artist}</p>
          </div>
          {prefs.showLike && likeButton('h-8 w-8')}
          <div className="relative">{transport('h-9 w-9', 'h-8 w-8', 'h-3.5 w-3.5')}</div>
          {closeButton}
          {prefs.showProgress && (
            <div className="absolute inset-x-0 bottom-0 h-[3px] bg-white/10">
              <div className="h-full" style={{ width: `${progress * 100}%`, background: state?.accent ?? '#fff' }} />
            </div>
          )}
        </>
      ) : prefs.size === 'ipod' ? (
        <>
          {/* The "screen". */}
          <div className="relative w-full rounded-xl bg-black/45 p-2.5 shadow-[inset_0_1px_3px_rgb(0_0_0/0.6)] ring-1 ring-white/10">
            <div className="flex items-center gap-1.5 border-b border-white/10 pb-1.5 text-[10px] font-semibold text-white/70">
              {state?.isPlaying ? <Play className="h-2.5 w-2.5 fill-current" /> : <Pause className="h-2.5 w-2.5 fill-current" />}
              <span className="flex-1 text-center tracking-wide">Now Playing</span>
              <button
                type="button"
                aria-label="Close mini player"
                onClick={() => void desktop?.mini(false)}
                className="grid h-5 w-5 place-items-center rounded-full text-white/60 hover:bg-white/10 hover:text-white"
              >
                <X className="h-3 w-3" />
              </button>
            </div>
            <div className="mt-2.5 flex gap-2.5">
              <button ref={setArtEl} type="button" onClick={() => cmd({ cmd: 'open-main' })} className="relative shrink-0" title="Open Pulse">
                {bloom}
                <Artwork src={track?.thumbnail} className="h-[84px] w-[84px] shadow-lg" rounded="md" eager />
              </button>
              <div className="min-w-0 flex-1 pt-0.5">
                <p className="line-clamp-2 text-[13px] leading-tight font-semibold">{title}</p>
                <p className="mt-1 truncate text-[11px] text-white/65">{artist}</p>
                {track?.album?.name && <p className="truncate text-[11px] text-white/45">{track.album.name}</p>}
              </div>
            </div>
            <div className="mt-2 h-[30px]">
              {turning !== null ? (
                <div className="flex h-full items-center gap-2 text-white/70">
                  <Volume1 className="h-3.5 w-3.5 shrink-0" />
                  <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-white/15">
                    <div className="h-full rounded-full bg-white" style={{ width: `${volume}%` }} />
                  </div>
                  <Volume2 className="h-3.5 w-3.5 shrink-0" />
                </div>
              ) : (
                prefs.showProgress && (
                  <>
                    {seekBar}
                    {prefs.showTime && (
                      <div className="flex justify-between text-[10px] text-white/55 tabular-nums">
                        <span>{formatTime(time)}</span>
                        <span>-{formatTime(Math.max(0, duration - time))}</span>
                      </div>
                    )}
                  </>
                )
              )}
            </div>
          </div>

          <div className="w-[184px]">
            <ClickWheel volume={volume} onVolume={setVolume}>
              <button
                type="button"
                onClick={() => cmd({ cmd: 'open-main' })}
                className="absolute top-2 left-1/2 -translate-x-1/2 px-3 py-1.5 text-[11px] font-bold tracking-[0.15em] text-white/80 hover:text-white"
              >
                MENU
              </button>
              <button
                type="button"
                aria-label="Previous"
                disabled={!track}
                onClick={() => cmd({ cmd: 'prev' })}
                className="absolute top-1/2 left-2 grid h-10 w-10 -translate-y-1/2 place-items-center text-white/80 hover:text-white active:scale-90"
              >
                <SkipBack className="h-4 w-4 fill-current" />
              </button>
              <button
                type="button"
                aria-label="Next"
                disabled={!track}
                onClick={() => cmd({ cmd: 'next' })}
                className="absolute top-1/2 right-2 grid h-10 w-10 -translate-y-1/2 place-items-center text-white/80 hover:text-white active:scale-90"
              >
                <SkipForward className="h-4 w-4 fill-current" />
              </button>
              <button
                type="button"
                aria-label={state?.isPlaying ? 'Pause' : 'Play'}
                disabled={!track}
                onClick={() => cmd({ cmd: 'toggle' })}
                className="absolute bottom-2 left-1/2 flex -translate-x-1/2 items-center gap-0.5 px-3 py-2 text-white/80 hover:text-white active:scale-90"
              >
                <Play className="h-3 w-3 fill-current" />
                <Pause className="h-3 w-3 fill-current" />
              </button>
              {/* Center button: like (or play/pause when the like button is hidden). */}
              <button
                type="button"
                aria-label={prefs.showLike ? (state?.liked ? 'Unlike' : 'Like') : state?.isPlaying ? 'Pause' : 'Play'}
                disabled={!track}
                onClick={() => cmd(prefs.showLike ? { cmd: 'like' } : { cmd: 'toggle' })}
                className={cx(
                  'absolute inset-[31%] grid place-items-center rounded-full bg-black/30 shadow-[0_2px_6px_rgb(0_0_0/0.5),inset_0_1px_0_rgb(255_255_255/0.1)] ring-1 ring-white/10 transition active:scale-95',
                  state?.liked ? 'text-[var(--mini-accent)]' : 'text-white/70',
                )}
                style={{ ['--mini-accent' as string]: state?.accent ?? '#ff4f7b' }}
              >
                {prefs.showLike && <Heart className={cx('h-5 w-5', state?.liked && 'fill-current')} />}
              </button>
            </ClickWheel>
          </div>
        </>
      ) : (
        <>
          <button ref={setArtEl} type="button" onClick={() => cmd({ cmd: 'open-main' })} className="relative shrink-0" title="Open Pulse">
            {bloom}
            <Artwork src={track?.thumbnail} className={cx(LAYOUT[prefs.size].art, 'shadow-xl')} rounded="xl" eager />
          </button>

          <div className="relative flex min-w-0 flex-1 flex-col justify-between self-stretch py-0.5">
            <div className="flex items-start gap-1">
              <div className="min-w-0 flex-1">
                <p className={cx('truncate font-semibold', LAYOUT[prefs.size].title)}>{title}</p>
                <p className={cx('truncate text-white/65', LAYOUT[prefs.size].artist)}>{artist}</p>
              </div>
              <button
                type="button"
                aria-label="Open Pulse"
                onClick={() => cmd({ cmd: 'open-main' })}
                className="grid h-7 w-7 place-items-center rounded-full text-white/60 hover:bg-white/10 hover:text-white"
              >
                <Maximize2 className="h-3.5 w-3.5" />
              </button>
              {closeButton}
            </div>

            <div className="flex items-center justify-between">
              {prefs.showLike ? likeButton('h-8 w-8') : <span className="w-8" />}
              {transport(LAYOUT[prefs.size].play, LAYOUT[prefs.size].skip, LAYOUT[prefs.size].icon)}
              <span className="w-8 text-right text-[10px] text-white/55 tabular-nums">{prefs.showTime ? formatTime(time) : ''}</span>
            </div>

            {prefs.showProgress ? seekBar : <span className="h-3" />}
          </div>
        </>
      )}
    </div>
  );
}
