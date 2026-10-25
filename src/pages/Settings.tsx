import type { ReactNode } from 'react';
import { Keyboard, PictureInPicture2 } from 'lucide-react';
import { useLibrary, type Settings as SettingsState, type StudioFx } from '../store/library';
import { useUI } from '../store/ui';
import type { MiniPrefs } from '../lib/sync';
import { desktop, isDesktop } from '../lib/desktop';
import SquishSwitch from '../components/rb/SquishSwitch';
import ElasticSlider from '../components/rb/ElasticSlider';
import { cx } from '../components/ui/primitives';

type ToggleKey = { [K in keyof SettingsState]: SettingsState[K] extends boolean ? K : never }[keyof SettingsState];

function Section({ title, hint, children, disabled, disabledHint }: { title: string; hint?: string; children: ReactNode; disabled?: boolean; disabledHint?: string }) {
  return (
    <section className="glass-panel rounded-[28px] p-5 sm:p-6">
      <h2 className="font-display text-xl font-bold tracking-tight">{title}</h2>
      {hint && <p className="mt-1 text-sm text-ink-3">{hint}</p>}
      {disabled && disabledHint && <p className="mt-2 text-xs font-medium text-accent">{disabledHint}</p>}
      <div className={cx('mt-5 space-y-5 transition-opacity', disabled && 'pointer-events-none opacity-40')}>{children}</div>
    </section>
  );
}

function Segmented<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: { id: T; label: string; hint?: string }[]; onChange: (v: T) => void }) {
  return (
    <div>
      <p className="pb-2 text-sm font-medium">{label}</p>
      <div
        className="grid gap-1.5 rounded-2xl bg-black/25 p-1"
        style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }}
        role="radiogroup"
        aria-label={label}
      >
        {options.map((o) => (
          <button
            key={o.id}
            type="button"
            role="radio"
            aria-checked={value === o.id}
            title={o.hint}
            onClick={() => onChange(o.id)}
            className={cx(
              'rounded-xl py-2.5 text-sm font-semibold transition',
              value === o.id ? 'bg-white text-black shadow' : 'text-ink-2 hover:bg-white/10 hover:text-ink',
            )}
          >
            {o.label}
          </button>
        ))}
      </div>
    </div>
  );
}

function Toggle({ label, hint, checked, onChange }: { label: string; hint?: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="flex cursor-pointer items-center gap-4">
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-medium">{label}</span>
        {hint && <span className="block text-xs text-ink-3">{hint}</span>}
      </span>
      <SquishSwitch checked={checked} onChange={onChange} width={40} height={24} trackOnColor="var(--accent)" ariaLabel={label} />
    </label>
  );
}

function Slider({ label, hint, value, min = 0, max, onChange }: { label: string; hint?: string; value: number; min?: number; max: number; onChange: (v: number) => void }) {
  return (
    <div>
      <div className="mb-1 flex items-baseline justify-between gap-4">
        <span>
          <span className="block text-sm font-medium">{label}</span>
          {hint && <span className="block text-xs text-ink-3">{hint}</span>}
        </span>
        <span className="text-xs text-ink-3 tabular-nums">{value}%</span>
      </div>
      <ElasticSlider
        value={value}
        startingValue={min}
        maxValue={max}
        onChange={onChange}
        leftIcon={null}
        rightIcon={null}
        valuePosition="none"
        thickness={6}
        activeThickness={10}
        restOpacity={1}
        trackColor="color-mix(in srgb, var(--color-white) 14%, transparent)"
        rangeColor="var(--accent)"
        ariaLabel={label}
        style={{ width: '100%' }}
      />
    </div>
  );
}

const STUDIO_MODES: { id: SettingsState['studio']; label: string; hint: string }[] = [
  { id: 'off', label: 'Off', hint: 'Glass and animated backgrounds' },
  { id: 'black', label: 'Black', hint: 'Solid black with bias lighting' },
  { id: 'white', label: 'White', hint: 'Solid white with bias lighting' },
];

const STUDIO_TOGGLES: { key: 'bias' | 'aurora' | 'fluid' | 'reactive'; label: string; hint: string; desktopOnly?: true }[] = [
  { key: 'bias', label: 'Bias lighting', hint: 'TV-style glow around the artwork, lighting the room in its colours' },
  { key: 'aurora', label: 'Aurora motion', hint: 'The light drifts and swirls like an aurora' },
  { key: 'fluid', label: 'Fluid light', hint: 'Smoky light that flows like gas across the screen' },
  { key: 'reactive', label: 'React to music', hint: "Moves with the bass and the beat (listens to your PC's sound output)", desktopOnly: true },
];

const GLASS_STYLES: { id: SettingsState['glass']; label: string; hint: string }[] = [
  { id: 'acrylic', label: 'Acrylic', hint: 'Frosted — see your desktop through it' },
  { id: 'mica', label: 'Mica', hint: 'Soft wallpaper tint' },
  { id: 'solid', label: 'Solid', hint: 'No transparency' },
];

const MINI_SIZES: { id: MiniPrefs['size']; label: string; hint: string }[] = [
  { id: 'compact', label: 'Compact', hint: 'A slim strip with just the essentials' },
  { id: 'standard', label: 'Standard', hint: 'Artwork, controls and seek bar' },
  { id: 'large', label: 'Large', hint: 'Big artwork and controls' },
  { id: 'ipod', label: 'iPod', hint: 'Portrait player with a click wheel — spin it for volume' },
];

const MINI_LOOKS: { id: MiniPrefs['look']; label: string; hint: string }[] = [
  { id: 'tinted', label: 'Tinted', hint: 'Glass tinted by the artwork' },
  { id: 'clear', label: 'Clear', hint: 'Neutral glass' },
  { id: 'solid', label: 'Solid', hint: 'Opaque panel' },
];

const MINI_TOGGLES: { key: 'onTop' | 'showProgress' | 'showLike' | 'showTime'; label: string; hint?: string }[] = [
  { key: 'onTop', label: 'Always on top', hint: 'Stay above other windows' },
  { key: 'showProgress', label: 'Progress bar' },
  { key: 'showLike', label: 'Like button' },
  { key: 'showTime', label: 'Elapsed time', hint: 'Standard, Large and iPod sizes' },
];

const PLAYBACK: { key: ToggleKey; label: string; hint: string }[] = [
  { key: 'autoplay', label: 'Autoplay', hint: 'Keep playing similar music when the queue ends' },
  { key: 'videoMode', label: 'Prefer video', hint: 'Show the music video in Now playing' },
];

const EFFECTS: { key: ToggleKey; label: string; hint: string; desktopOnly?: true }[] = [
  { key: 'motionBackgrounds', label: 'Animated backgrounds', hint: 'WebGL effects on Home and Now playing' },
  { key: 'sparks', label: 'Click sparks', hint: 'Little bursts when you click' },
  { key: 'grain', label: 'Film grain', hint: 'Subtle texture over the UI' },
  { key: 'appBehindNowPlaying', label: 'App behind Now playing', hint: 'See Home through Now playing instead of just your desktop', desktopOnly: true },
];

export default function Settings() {
  const settings = useLibrary((s) => s.settings);
  const setSetting = useLibrary((s) => s.setSetting);
  const setShortcuts = useUI((s) => s.setShortcuts);
  const { studio, studioFx: fx, mini } = settings;
  const setFx = <K extends keyof StudioFx>(k: K, v: StudioFx[K]) => setSetting('studioFx', { ...fx, [k]: v });
  const setMini = <K extends keyof MiniPrefs>(k: K, v: MiniPrefs[K]) => setSetting('mini', { ...mini, [k]: v });
  const studioOn = studio !== 'off';

  return (
    <div className="mx-auto max-w-3xl pb-16">
      <h1 className="font-display text-4xl font-bold tracking-tight sm:text-5xl">Settings</h1>
      <p className="mt-2 text-ink-2">Changes apply instantly and are remembered on this device.</p>

      <div className="mt-8 space-y-5">
        <Section title="Studio mode" hint="Solid black or white everywhere, no glass, with heavy bias lighting behind Now playing.">
          <Segmented label="Mode" value={studio} options={STUDIO_MODES} onChange={(v) => setSetting('studio', v)} />
          <div className={cx('space-y-5 transition-opacity', !studioOn && 'pointer-events-none opacity-40')}>
            {STUDIO_TOGGLES.filter((t) => isDesktop || !t.desktopOnly).map((t) => (
              // Aurora motion moves the bias light, so it has nothing to move while that's off.
              <div key={t.key} className={cx('transition-opacity', t.key === 'aurora' && !fx.bias && 'pointer-events-none opacity-40')}>
                <Toggle label={t.label} hint={t.hint} checked={fx[t.key]} onChange={(v) => setFx(t.key, v)} />
              </div>
            ))}
            <Slider
              label="Light size"
              hint="How much of the screen the light covers — bigger opens gaps around the side panel"
              value={Math.round(fx.bloom * 100)}
              min={50}
              max={200}
              onChange={(v) => setFx('bloom', v / 100)}
            />
            <Slider
              label="Panel transparency"
              hint="How much light shows through the Up next / Lyrics / Related panel"
              value={Math.round(fx.panelSee * 100)}
              max={100}
              onChange={(v) => setFx('panelSee', v / 100)}
            />
          </div>
        </Section>

        {isDesktop && (
          <Section title="Window glass" hint="How the window blends with your desktop." disabled={studioOn} disabledHint="Studio mode is on — the window is solid.">
            <Segmented label="Material" value={settings.glass} options={GLASS_STYLES} onChange={(v) => setSetting('glass', v)} />
            <div className={cx('transition-opacity', settings.glass === 'solid' && 'pointer-events-none opacity-40')}>
              <Slider label="Transparency" value={Math.round(settings.transparency * 100)} max={100} onChange={(v) => setSetting('transparency', v / 100)} />
            </div>
          </Section>
        )}

        {isDesktop && (
          <Section title="Mini player" hint="A small floating player for when the main window is out of the way.">
            <button
              type="button"
              onClick={() => void desktop?.mini()}
              className="flex items-center gap-2 rounded-full glass-chip px-4 py-2.5 text-sm font-semibold hover:bg-white/[0.12]"
            >
              <PictureInPicture2 className="h-4 w-4" /> Open mini player
            </button>
            <Segmented label="Size" value={mini.size} options={MINI_SIZES} onChange={(v) => setMini('size', v)} />
            <Segmented label="Look" value={mini.look} options={MINI_LOOKS} onChange={(v) => setMini('look', v)} />
            <Slider label="Opacity" value={Math.round(mini.opacity * 100)} min={40} max={100} onChange={(v) => setMini('opacity', v / 100)} />
            {MINI_TOGGLES.map((t) => (
              <Toggle key={t.key} label={t.label} hint={t.hint} checked={mini[t.key]} onChange={(v) => setMini(t.key, v)} />
            ))}
          </Section>
        )}

        <Section title="Playback">
          {PLAYBACK.map((t) => (
            <Toggle key={t.key} label={t.label} hint={t.hint} checked={settings[t.key]} onChange={(v) => setSetting(t.key, v)} />
          ))}
        </Section>

        <Section title="Effects" hint={studioOn ? 'Studio mode turns animated backgrounds and film grain off.' : undefined}>
          {EFFECTS.filter((t) => isDesktop || !t.desktopOnly).map((t) => (
            <Toggle key={t.key} label={t.label} hint={t.hint} checked={settings[t.key]} onChange={(v) => setSetting(t.key, v)} />
          ))}
        </Section>

        <Section title="Keyboard">
          <button
            type="button"
            onClick={() => setShortcuts(true)}
            className="flex items-center gap-2 rounded-full glass-chip px-4 py-2.5 text-sm font-semibold hover:bg-white/[0.12]"
          >
            <Keyboard className="h-4 w-4" /> Keyboard shortcuts
            <kbd className="ml-1 rounded-md border border-white/10 px-1.5 text-[11px] text-ink-3">?</kbd>
          </button>
        </Section>
      </div>
    </div>
  );
}
