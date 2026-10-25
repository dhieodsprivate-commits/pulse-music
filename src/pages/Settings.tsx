import { useEffect, useState, type ReactNode } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Cpu, Keyboard, PictureInPicture2, RotateCcw } from 'lucide-react';
import { useLibrary, type Settings as SettingsState, type StudioFx } from '../store/library';
import { useUI } from '../store/ui';
import type { MiniFx, MiniPrefs } from '../lib/sync';
import { desktop, isDesktop } from '../lib/desktop';
import SquishSwitch from '../components/rb/SquishSwitch';
import ElasticSlider from '../components/rb/ElasticSlider';
import { cx } from '../components/ui/primitives';

type ToggleKey = { [K in keyof SettingsState]: SettingsState[K] extends boolean ? K : never }[keyof SettingsState];

function Section({ title, hint, children, disabled, disabledHint, action }: { title: string; hint?: string; children?: ReactNode; disabled?: boolean; disabledHint?: string; action?: ReactNode }) {
  return (
    <section className="glass-panel rounded-[28px] p-5 sm:p-6">
      <div className="flex items-start gap-4">
        <div className="min-w-0 flex-1">
          <h2 className="font-display text-xl font-bold tracking-tight">{title}</h2>
          {hint && <p className="mt-1 text-sm text-ink-3">{hint}</p>}
          {disabled && disabledHint && <p className="mt-2 text-xs font-medium text-accent">{disabledHint}</p>}
        </div>
        {action && <div className="shrink-0 pt-1">{action}</div>}
      </div>
      {children && <div className={cx('mt-5 space-y-5 transition-opacity', disabled && 'pointer-events-none opacity-40')}>{children}</div>}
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

function Switch({ label, checked, onChange }: { label: string; checked: boolean; onChange: (v: boolean) => void }) {
  return <SquishSwitch checked={checked} onChange={onChange} width={40} height={24} trackOnColor="var(--accent)" ariaLabel={label} />;
}

function Toggle({ label, hint, checked, onChange }: { label: string; hint?: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="flex cursor-pointer items-center gap-4">
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-medium">{label}</span>
        {hint && <span className="block text-xs text-ink-3">{hint}</span>}
      </span>
      <Switch label={label} checked={checked} onChange={onChange} />
    </label>
  );
}

/** A percentage slider over a 0–n value (shown ×100). */
function Slider({ label, hint, value, min = 0, max, onChange }: { label: string; hint?: string; value: number; min?: number; max: number; onChange: (v: number) => void }) {
  const pct = Math.round(value * 100);
  return (
    <div>
      <div className="mb-1 flex items-baseline justify-between gap-4">
        <span>
          <span className="block text-sm font-medium">{label}</span>
          {hint && <span className="block text-xs text-ink-3">{hint}</span>}
        </span>
        <span className="text-xs text-ink-3 tabular-nums">{pct}%</span>
      </div>
      <ElasticSlider
        value={pct}
        startingValue={Math.round(min * 100)}
        maxValue={Math.round(max * 100)}
        onChange={(v) => onChange(v / 100)}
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

/** Indented options that only matter while their parent switch is on. */
function Sub({ on, children }: { on: boolean; children: ReactNode }) {
  return <div className={cx('space-y-5 border-l-2 border-white/10 pl-4 transition-opacity', !on && 'pointer-events-none opacity-40')}>{children}</div>;
}

// ---------------------------------------------------------------------------
// Bloom and smoke controls, shared by Studio mode and the mini player
// ---------------------------------------------------------------------------

type BloomVals = Pick<StudioFx, 'bloomBright' | 'bloomReact' | 'bloomReactAmt'>;
type SmokeVals = Pick<StudioFx, 'smokeBright' | 'smokeAmount' | 'smokeSpeed' | 'smokeScale' | 'smokeColor' | 'smokeReact' | 'smokeReactAmt'>;

const SMOKE_COLORS: { id: StudioFx['smokeColor']; label: string; hint: string }[] = [
  { id: 'song', label: 'Song', hint: "The song's colour palette" },
  { id: 'accent', label: 'Accent', hint: "Just the song's main colour" },
  { id: 'mono', label: 'White', hint: 'White and grey smoke' },
];

function BloomControls({ fx, patch, children }: { fx: BloomVals; patch: (p: Partial<BloomVals>) => void; children?: ReactNode }) {
  return (
    <>
      <Slider label="Brightness" value={fx.bloomBright} max={2} onChange={(v) => patch({ bloomBright: v })} />
      {children}
      {isDesktop && (
        <>
          <Toggle label="React to music" hint="Swells, kicks and sways with the bass and the beat" checked={fx.bloomReact} onChange={(v) => patch({ bloomReact: v })} />
          <Sub on={fx.bloomReact}>
            <Slider label="Reaction strength" value={fx.bloomReactAmt} max={2} onChange={(v) => patch({ bloomReactAmt: v })} />
          </Sub>
        </>
      )}
    </>
  );
}

function SmokeControls({ fx, patch }: { fx: SmokeVals; patch: (p: Partial<SmokeVals>) => void }) {
  return (
    <>
      <Slider label="Brightness" value={fx.smokeBright} max={2} onChange={(v) => patch({ smokeBright: v })} />
      <Slider label="Amount" hint="How much of the screen the smoke covers" value={fx.smokeAmount} max={1} onChange={(v) => patch({ smokeAmount: v })} />
      <Slider label="Speed" hint="How fast it flows" value={fx.smokeSpeed} min={0.25} max={3} onChange={(v) => patch({ smokeSpeed: v })} />
      <Slider label="Wisp size" hint="Fine wisps ← → big soft clouds" value={fx.smokeScale} min={0.5} max={2} onChange={(v) => patch({ smokeScale: v })} />
      <Segmented label="Colour" value={fx.smokeColor} options={SMOKE_COLORS} onChange={(v) => patch({ smokeColor: v })} />
      {isDesktop && (
        <>
          <Toggle label="React to music" hint="Flows faster, thicker and shifts colour with the music" checked={fx.smokeReact} onChange={(v) => patch({ smokeReact: v })} />
          <Sub on={fx.smokeReact}>
            <Slider label="Reaction strength" value={fx.smokeReactAmt} max={2} onChange={(v) => patch({ smokeReactAmt: v })} />
          </Sub>
        </>
      )}
    </>
  );
}

// ---------------------------------------------------------------------------
// Tabs
// ---------------------------------------------------------------------------

const STUDIO_MODES: { id: SettingsState['studio']; label: string; hint: string }[] = [
  { id: 'off', label: 'Off', hint: 'Glass and animated backgrounds' },
  { id: 'black', label: 'Black', hint: 'Solid black with studio lighting' },
  { id: 'white', label: 'White', hint: 'Solid white with studio lighting' },
];

function StudioTab() {
  const studio = useLibrary((s) => s.settings.studio);
  const fx = useLibrary((s) => s.settings.studioFx);
  const setSetting = useLibrary((s) => s.setSetting);
  const set = <K extends keyof StudioFx>(k: K, v: StudioFx[K]) => setSetting('studioFx', { ...fx, [k]: v });
  const off = studio === 'off';
  const offHint = 'Turn on Studio mode to see these.';
  return (
    <>
      <Section title="Mode" hint="Solid black or white everywhere, no glass, with studio lighting behind Now playing.">
        <Segmented label="Studio mode" value={studio} options={STUDIO_MODES} onChange={(v) => setSetting('studio', v)} />
      </Section>

      <Section
        title="Bloom"
        hint="TV-style bias lighting: the cover's colours glow around it and light the room."
        disabled={off || !fx.bias}
        disabledHint={off ? offHint : undefined}
        action={<Switch label="Bloom" checked={fx.bias} onChange={(v) => set('bias', v)} />}
      >
        <BloomControls fx={fx} patch={(p) => setSetting('studioFx', { ...fx, ...p })}>
          <Slider label="Light size" hint="How far the light reaches — from 80% the side panel floats with a gap" value={fx.bloom} min={0.5} max={2} onChange={(v) => set('bloom', v)} />
          <Toggle label="Aurora motion" hint="The light drifts and swirls like an aurora" checked={fx.aurora} onChange={(v) => set('aurora', v)} />
        </BloomControls>
      </Section>

      <Section
        title="Smoke"
        hint="Gas-like light in the song's colours flowing across the screen."
        disabled={off || !fx.fluid}
        disabledHint={off ? offHint : undefined}
        action={<Switch label="Smoke" checked={fx.fluid} onChange={(v) => set('fluid', v)} />}
      >
        <SmokeControls fx={fx} patch={(p) => setSetting('studioFx', { ...fx, ...p })} />
      </Section>

      <Section title="Side panel" disabled={off} disabledHint={offHint}>
        <Slider label="Panel transparency" hint="How much light shows through the Up next / Lyrics / Related panel" value={fx.panelSee} max={1} onChange={(v) => set('panelSee', v)} />
      </Section>
    </>
  );
}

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

function MiniTab() {
  const mini = useLibrary((s) => s.settings.mini);
  const setSetting = useLibrary((s) => s.setSetting);
  const setMini = <K extends keyof MiniPrefs>(k: K, v: MiniPrefs[K]) => setSetting('mini', { ...mini, [k]: v });
  const setFx = <K extends keyof MiniFx>(k: K, v: MiniFx[K]) => setMini('fx', { ...mini.fx, [k]: v });
  if (!isDesktop) {
    return <Section title="Mini player" hint="The floating mini player is part of the Pulse desktop app." />;
  }
  return (
    <>
      <Section
        title="Layout"
        hint="A small floating player for when the main window is out of the way."
        action={
          <button
            type="button"
            onClick={() => void desktop?.mini()}
            className="flex items-center gap-2 rounded-full glass-chip px-4 py-2 text-sm font-semibold hover:bg-white/[0.12]"
          >
            <PictureInPicture2 className="h-4 w-4" /> Open
          </button>
        }
      >
        <Segmented label="Size" value={mini.size} options={MINI_SIZES} onChange={(v) => setMini('size', v)} />
        <Segmented label="Look" value={mini.look} options={MINI_LOOKS} onChange={(v) => setMini('look', v)} />
        <Slider label="Opacity" value={mini.opacity} min={0.4} max={1} onChange={(v) => setMini('opacity', v)} />
        {MINI_TOGGLES.map((t) => (
          <Toggle key={t.key} label={t.label} hint={t.hint} checked={mini[t.key]} onChange={(v) => setMini(t.key, v)} />
        ))}
      </Section>

      <Section
        title="Bloom"
        hint="The cover's colours glow behind it. Not shown in Compact — there's no room."
        disabled={!mini.fx.bloom}
        action={<Switch label="Mini player bloom" checked={mini.fx.bloom} onChange={(v) => setFx('bloom', v)} />}
      >
        <BloomControls fx={mini.fx} patch={(p) => setMini('fx', { ...mini.fx, ...p })} />
      </Section>

      <Section
        title="Smoke"
        hint="Gas-like light flowing behind the player."
        disabled={!mini.fx.smoke}
        action={<Switch label="Mini player smoke" checked={mini.fx.smoke} onChange={(v) => setFx('smoke', v)} />}
      >
        <SmokeControls fx={mini.fx} patch={(p) => setMini('fx', { ...mini.fx, ...p })} />
      </Section>
    </>
  );
}

const GLASS_STYLES: { id: SettingsState['glass']; label: string; hint: string }[] = [
  { id: 'acrylic', label: 'Acrylic', hint: 'Frosted — see your desktop through it' },
  { id: 'mica', label: 'Mica', hint: 'Soft wallpaper tint' },
  { id: 'solid', label: 'Solid', hint: 'No transparency' },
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

/** Dedicated vs integrated GPU (desktop app). Chromium picks the GPU at launch, so changes need a restart. */
function GpuSection() {
  const [gpu, setGpu] = useState<{ saved: 'high' | 'auto'; running: 'high' | 'auto'; active: string | null } | null>(null);
  useEffect(() => {
    void desktop?.gpu().then(setGpu);
  }, []);
  if (!gpu) return null;
  const pending = gpu.saved !== gpu.running;
  return (
    <Section title="Performance" hint={gpu.active ? `Rendering on ${gpu.active}.` : undefined}>
      <Toggle
        label="Use dedicated GPU"
        hint="Run Pulse's graphics on your dedicated graphics card instead of the power-saving integrated one. Smoother lights; uses more battery."
        checked={gpu.saved === 'high'}
        onChange={(v) => void desktop?.gpu(v ? 'high' : 'auto').then(setGpu)}
      />
      {pending && (
        <div className="flex flex-wrap items-center gap-3 rounded-2xl glass-chip px-4 py-3">
          <Cpu className="h-4 w-4 text-accent" />
          <span className="min-w-0 flex-1 text-sm">Restart Pulse to switch GPUs.</span>
          <button
            type="button"
            onClick={() => void desktop?.relaunch()}
            className="flex items-center gap-2 rounded-full bg-white px-4 py-2 text-sm font-semibold text-black hover:scale-[1.02]"
          >
            <RotateCcw className="h-4 w-4" /> Restart now
          </button>
        </div>
      )}
    </Section>
  );
}

function GeneralTab() {
  const settings = useLibrary((s) => s.settings);
  const setSetting = useLibrary((s) => s.setSetting);
  const setShortcuts = useUI((s) => s.setShortcuts);
  const studioOn = settings.studio !== 'off';
  return (
    <>
      {isDesktop && (
        <Section title="Window glass" hint="How the window blends with your desktop." disabled={studioOn} disabledHint="Studio mode is on — the window is solid.">
          <Segmented label="Material" value={settings.glass} options={GLASS_STYLES} onChange={(v) => setSetting('glass', v)} />
          <div className={cx('transition-opacity', settings.glass === 'solid' && 'pointer-events-none opacity-40')}>
            <Slider label="Transparency" value={settings.transparency} max={1} onChange={(v) => setSetting('transparency', v)} />
          </div>
        </Section>
      )}

      {isDesktop && <GpuSection />}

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

      <Section
        title="Keyboard"
        action={
          <button
            type="button"
            onClick={() => setShortcuts(true)}
            className="flex items-center gap-2 rounded-full glass-chip px-4 py-2 text-sm font-semibold hover:bg-white/[0.12]"
          >
            <Keyboard className="h-4 w-4" /> Shortcuts
            <kbd className="ml-1 rounded-md border border-white/10 px-1.5 text-[11px] text-ink-3">?</kbd>
          </button>
        }
      />
    </>
  );
}

const TABS = [
  { id: 'general', label: 'General' },
  { id: 'studio', label: 'Studio mode' },
  { id: 'mini', label: 'Mini player' },
] as const;
type TabId = (typeof TABS)[number]['id'];

export default function Settings() {
  const [params, setParams] = useSearchParams();
  const tab: TabId = TABS.some((t) => t.id === params.get('tab')) ? (params.get('tab') as TabId) : 'general';

  return (
    <div className="mx-auto max-w-3xl pb-16">
      <h1 className="font-display text-4xl font-bold tracking-tight sm:text-5xl">Settings</h1>
      <p className="mt-2 text-ink-2">Changes apply instantly and are remembered on this device.</p>

      <div className="mt-6 inline-flex gap-1 rounded-full bg-black/25 p-1" role="tablist" aria-label="Settings sections">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={tab === t.id}
            onClick={() => setParams(t.id === 'general' ? {} : { tab: t.id }, { replace: true })}
            className={cx(
              'rounded-full px-4 py-2 text-sm font-semibold transition',
              tab === t.id ? 'bg-white text-black shadow' : 'text-ink-2 hover:bg-white/10 hover:text-ink',
            )}
          >
            {t.label}
          </button>
        ))}
      </div>

      <div className="mt-6 space-y-5" role="tabpanel">
        {tab === 'general' && <GeneralTab />}
        {tab === 'studio' && <StudioTab />}
        {tab === 'mini' && <MiniTab />}
      </div>
    </div>
  );
}
