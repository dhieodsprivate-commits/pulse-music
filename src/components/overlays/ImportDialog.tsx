import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { useNavigate } from 'react-router-dom';
import { Check, ClipboardPaste, Loader2, RotateCcw, Search, Sparkles, X } from 'lucide-react';
import { api, ApiError, q } from '../../lib/api';
import type { Track } from '../../lib/types';
import { useUI, toast } from '../../store/ui';
import { useLibrary } from '../../store/library';
import { Artwork, cx } from '../ui/primitives';
import { Modal } from './Dialogs';

// ---------------------------------------------------------------------------
// Sources
// ---------------------------------------------------------------------------

type Source = 'youtube' | 'ytmusic' | 'spotify';

const SOURCES: { id: Source; label: string; color: string }[] = [
  { id: 'youtube', label: 'YouTube', color: '#ff0033' },
  { id: 'ytmusic', label: 'YouTube Music', color: '#ff4e45' },
  { id: 'spotify', label: 'Spotify', color: '#1ed760' },
];

type Detected = { source: 'youtube' | 'ytmusic'; listId: string } | { source: 'spotify'; url: string } | null;

function detect(raw: string): Detected {
  const s = raw.trim();
  if (!s) return null;
  if (/(open\.spotify\.com\/.*(playlist|album)\/|spotify:(playlist|album):)/.test(s)) return { source: 'spotify', url: s };
  try {
    const u = new URL(/^https?:\/\//.test(s) ? s : `https://${s}`);
    const list = u.searchParams.get('list');
    if (/(^|\.)(youtube\.com|youtu\.be)$/.test(u.hostname) && list) {
      return { source: u.hostname.startsWith('music.') ? 'ytmusic' : 'youtube', listId: list };
    }
  } catch {
    /* not a URL */
  }
  // A bare playlist id (PL…, OLAK5uy_…).
  if (/^(PL|OLAK5uy_|FL|UU)[\w-]{10,}$/.test(s)) return { source: 'youtube', listId: s };
  return null;
}

// ---------------------------------------------------------------------------
// Data
// ---------------------------------------------------------------------------

interface SourceTrack {
  title: string;
  artists: string[];
  duration?: number;
}

interface Preview {
  source: Source;
  title: string;
  owner?: string;
  cover?: string;
  /** Ready-to-save tracks (YouTube) … */
  tracks?: Track[];
  /** … or tracks still to be found on YouTube Music (Spotify). */
  pending?: SourceTrack[];
  capped?: boolean;
}

type MatchKind = 'exact' | 'version' | 'original';
interface Row {
  track: Track | null;
  kind: MatchKind | null;
}

const KIND_META: Record<MatchKind | 'none', { label: string; className: string }> = {
  exact: { label: 'Matched', className: 'text-emerald-300' },
  version: { label: 'Edit found', className: 'text-[var(--accent)]' },
  original: { label: 'Original version', className: 'text-amber-300' },
  none: { label: 'Not found', className: 'text-rose-300' },
};

const CONCURRENCY = 4;

// ---------------------------------------------------------------------------
// Dialog
// ---------------------------------------------------------------------------

type Phase = 'input' | 'loading' | 'preview' | 'matching' | 'done';

export function ImportPlaylistDialog() {
  const open = useUI((s) => s.importPlaylist);
  const setOpen = useUI((s) => s.setImportPlaylist);
  const createPlaylist = useLibrary((s) => s.createPlaylist);
  const renamePlaylist = useLibrary((s) => s.renamePlaylist);
  const navigate = useNavigate();

  const [link, setLink] = useState('');
  const [phase, setPhase] = useState<Phase>('input');
  const [error, setError] = useState<string | null>(null);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [rows, setRows] = useState<(Row | undefined)[]>([]);
  const [active, setActive] = useState<Set<number>>(new Set());
  const [savedId, setSavedId] = useState<string | null>(null);
  const run = useRef(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const detected = detect(link);

  // Fresh dialog every time it opens.
  useEffect(() => {
    if (!open) return;
    run.current++;
    setLink('');
    setPhase('input');
    setError(null);
    setPreview(null);
    setRows([]);
    setActive(new Set());
    setSavedId(null);
    setTimeout(() => inputRef.current?.focus(), 60);
  }, [open]);

  const close = () => {
    run.current++; // stops any matching in flight
    setOpen(false);
  };

  const paste = async () => {
    try {
      setLink((await navigator.clipboard.readText()).trim());
      setError(null);
    } catch {
      inputRef.current?.focus();
    }
  };

  const load = async () => {
    if (!detected) {
      setError('Paste a playlist link from YouTube, YouTube Music or Spotify.');
      return;
    }
    const id = ++run.current;
    setError(null);
    setPhase('loading');
    try {
      let p: Preview;
      if (detected.source === 'spotify') {
        const d = await api<{ title: string; owner?: string; cover?: string; tracks: SourceTrack[]; capped: boolean }>(
          `/import/spotify${q({ url: detected.url })}`,
          { fresh: true },
        );
        p = { source: 'spotify', title: d.title, owner: d.owner, cover: d.cover, pending: d.tracks, capped: d.capped };
      } else {
        const d = await api<{ title: string; author?: string; thumbnail?: string; tracks: Track[] }>(
          `/playlist/${encodeURIComponent(detected.listId)}?full=1`,
        );
        p = { source: detected.source, title: d.title || 'Imported playlist', owner: d.author, cover: d.thumbnail, tracks: d.tracks };
      }
      if (id !== run.current) return;
      if (!(p.tracks?.length || p.pending?.length)) throw new Error('That playlist is empty.');
      setPreview(p);
      setPhase('preview');
    } catch (err) {
      if (id !== run.current) return;
      setError(err instanceof ApiError || err instanceof Error ? err.message : 'Couldn’t load that playlist.');
      setPhase('input');
    }
  };

  const save = (p: Preview, tracks: Track[]) => {
    const seen = new Set<string>();
    const unique = tracks.filter((t) => !seen.has(t.id) && (seen.add(t.id), true));
    const pl = createPlaylist(p.title, unique);
    const from = SOURCES.find((s) => s.id === p.source)!.label;
    const by = p.owner && p.owner.toLowerCase() !== from.toLowerCase() ? ` · ${p.owner}` : '';
    renamePlaylist(pl.id, pl.name, `Imported from ${from}${by}`);
    setSavedId(pl.id);
    setPhase('done');
    toast({
      title: `Imported “${pl.name}”`,
      description: `${unique.length} song${unique.length === 1 ? '' : 's'}`,
      actionLabel: 'Open',
      onAction: () => navigate(`/library/playlist/${pl.id}`),
    });
  };

  const start = async () => {
    if (!preview) return;
    if (preview.tracks) return save(preview, preview.tracks);
    const list = preview.pending ?? [];
    const id = ++run.current;
    const results: (Row | undefined)[] = new Array(list.length).fill(undefined);
    setRows([...results]);
    setPhase('matching');
    let next = 0;
    const worker = async () => {
      while (next < list.length && id === run.current) {
        const i = next++;
        setActive((s) => new Set(s).add(i));
        const t = list[i];
        let row: Row = { track: null, kind: null };
        try {
          row = await api<Row>(
            `/import/match${q({ title: t.title, duration: t.duration })}${t.artists.map((a) => `&artist=${encodeURIComponent(a)}`).join('')}`,
          );
        } catch {
          /* counts as not found */
        }
        if (id !== run.current) return;
        results[i] = row;
        setRows([...results]);
        setActive((s) => {
          const n = new Set(s);
          n.delete(i);
          return n;
        });
      }
    };
    await Promise.all(Array.from({ length: CONCURRENCY }, worker));
    if (id !== run.current) return;
    save(preview, results.flatMap((r) => (r?.track ? [r.track] : [])));
  };

  const doneCount = rows.filter(Boolean).length;
  const counts = { exact: 0, version: 0, original: 0, none: 0 };
  for (const r of rows) if (r) counts[r.kind ?? 'none']++;
  const total = preview?.pending?.length ?? preview?.tracks?.length ?? 0;

  return (
    <Modal open={open} onClose={close} title="Import playlist" wide>
      <div className="px-6 pt-1 pb-6">
        <AnimatePresence mode="wait" initial={false}>
          {(phase === 'input' || phase === 'loading') && (
            <motion.form
              key="input"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              transition={{ duration: 0.2 }}
              onSubmit={(e) => {
                e.preventDefault();
                void load();
              }}
            >
              <p className="mb-4 text-sm text-ink-3">Paste a link to a playlist. It’s copied into your library here in Pulse.</p>
              <div className="mb-4 flex flex-wrap gap-2">
                {SOURCES.map((s) => {
                  const on = detected?.source === s.id;
                  return (
                    <motion.span
                      key={s.id}
                      animate={{ scale: on ? 1.06 : 1, opacity: detected && !on ? 0.4 : 1 }}
                      transition={{ type: 'spring', stiffness: 400, damping: 22 }}
                      className="flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold"
                      style={{
                        borderColor: on ? s.color : 'rgb(255 255 255 / 0.1)',
                        background: on ? `color-mix(in srgb, ${s.color} 18%, transparent)` : 'rgb(255 255 255 / 0.04)',
                      }}
                    >
                      <span className="h-2 w-2 rounded-full" style={{ background: s.color, boxShadow: on ? `0 0 10px ${s.color}` : undefined }} />
                      {s.label}
                    </motion.span>
                  );
                })}
              </div>
              <div className="flex gap-2">
                <input
                  ref={inputRef}
                  value={link}
                  onChange={(e) => {
                    setLink(e.target.value);
                    setError(null);
                  }}
                  disabled={phase === 'loading'}
                  placeholder="https://open.spotify.com/playlist/…"
                  spellCheck={false}
                  className="min-w-0 flex-1 rounded-xl border border-white/10 bg-black/30 px-4 py-3 text-sm outline-none transition focus:border-[var(--accent)] focus:ring-2 focus:ring-[color-mix(in_srgb,var(--accent)_35%,transparent)]"
                />
                <button
                  type="button"
                  onClick={paste}
                  title="Paste"
                  aria-label="Paste link"
                  className="grid w-12 shrink-0 place-items-center rounded-xl border border-white/10 bg-white/[0.04] transition hover:bg-white/10"
                >
                  <ClipboardPaste className="h-4 w-4" />
                </button>
              </div>
              <AnimatePresence>
                {error && (
                  <motion.p
                    initial={{ opacity: 0, height: 0 }}
                    animate={{ opacity: 1, height: 'auto' }}
                    exit={{ opacity: 0, height: 0 }}
                    className="mt-3 text-sm text-rose-300"
                  >
                    {error}
                  </motion.p>
                )}
              </AnimatePresence>
              <div className="mt-5 flex justify-end gap-2">
                <button type="button" onClick={close} className="rounded-full px-5 py-2.5 text-sm font-semibold text-ink-2 hover:bg-white/10">
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={phase === 'loading' || !link.trim()}
                  className="flex items-center gap-2 rounded-full bg-white px-5 py-2.5 text-sm font-semibold text-black transition hover:scale-105 active:scale-95 disabled:opacity-50 disabled:hover:scale-100"
                >
                  {phase === 'loading' && <Loader2 className="h-4 w-4 animate-spin" />}
                  {phase === 'loading' ? 'Loading…' : 'Continue'}
                </button>
              </div>
            </motion.form>
          )}

          {preview && phase !== 'input' && phase !== 'loading' && (
            <motion.div key="run" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.25 }}>
              <div className="flex items-center gap-4">
                <div className="relative shrink-0">
                  <Artwork src={preview.cover} className="h-20 w-20 shadow-xl" rounded="lg" />
                  {phase === 'done' && (
                    <motion.span
                      initial={{ scale: 0, rotate: -40 }}
                      animate={{ scale: 1, rotate: 0 }}
                      transition={{ type: 'spring', stiffness: 380, damping: 16 }}
                      className="absolute -right-2 -bottom-2 grid h-8 w-8 place-items-center rounded-full bg-emerald-400 text-black shadow-lg"
                    >
                      <Check className="h-4.5 w-4.5" strokeWidth={3} />
                    </motion.span>
                  )}
                </div>
                <div className="min-w-0">
                  <p className="text-xs font-semibold tracking-[0.14em] uppercase" style={{ color: SOURCES.find((s) => s.id === preview.source)!.color }}>
                    {SOURCES.find((s) => s.id === preview.source)!.label}
                  </p>
                  <p className="truncate font-display text-lg font-bold">{preview.title}</p>
                  <p className="truncate text-sm text-ink-3">
                    {[preview.owner, `${total} song${total === 1 ? '' : 's'}`].filter(Boolean).join(' · ')}
                  </p>
                </div>
              </div>

              {phase === 'preview' && (
                <>
                  {preview.pending && (
                    <div className="mt-5 space-y-2 rounded-2xl border border-white/[0.07] bg-white/[0.03] p-4 text-sm text-ink-2">
                      <p className="flex gap-2">
                        <Search className="mt-0.5 h-4 w-4 shrink-0 text-ink-3" />
                        Each song is looked up on YouTube Music.
                      </p>
                      <p className="flex gap-2">
                        <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-[var(--accent)]" />
                        Edits like slowed + reverb or sped up are matched to uploads of that edit. If none exists, the original song is used.
                      </p>
                      {preview.capped && (
                        <p className="flex gap-2 text-amber-200/90">
                          <span className="mt-0.5 h-4 w-4 shrink-0 text-center">!</span>
                          Spotify only shares the first 100 songs of a playlist link.
                        </p>
                      )}
                    </div>
                  )}
                  <div className="mt-5 flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setPhase('input')}
                      className="rounded-full px-5 py-2.5 text-sm font-semibold text-ink-2 hover:bg-white/10"
                    >
                      Back
                    </button>
                    <button
                      type="button"
                      onClick={() => void start()}
                      className="rounded-full bg-white px-5 py-2.5 text-sm font-semibold text-black transition hover:scale-105 active:scale-95"
                    >
                      Import {total} song{total === 1 ? '' : 's'}
                    </button>
                  </div>
                </>
              )}

              {(phase === 'matching' || (phase === 'done' && preview.pending)) && (
                <>
                  <div className="mt-5">
                    <div className="mb-2 flex items-baseline justify-between text-sm">
                      <span className="font-semibold">{phase === 'done' ? 'Done' : 'Finding songs…'}</span>
                      <span className="font-mono text-xs text-ink-3 tabular-nums">
                        {doneCount} / {total}
                      </span>
                    </div>
                    <div className="h-1.5 overflow-hidden rounded-full bg-white/10">
                      <motion.div
                        className="h-full rounded-full bg-[var(--accent)] shadow-[0_0_12px_var(--accent)]"
                        animate={{ width: `${total ? (doneCount / total) * 100 : 0}%` }}
                        transition={{ type: 'spring', stiffness: 120, damping: 24 }}
                      />
                    </div>
                    <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs">
                      {(['exact', 'version', 'original', 'none'] as const).map((k) => (
                        <span key={k} className={cx('tabular-nums', KIND_META[k].className, !counts[k] && 'opacity-40')}>
                          {KIND_META[k].label} {counts[k]}
                        </span>
                      ))}
                    </div>
                  </div>
                  <ul className="no-scrollbar mt-4 max-h-64 space-y-0.5 overflow-y-auto rounded-2xl border border-white/[0.07] bg-black/20 p-1.5">
                    {preview.pending!.map((t, i) => (
                      <MatchRow key={i} src={t} row={rows[i]} busy={active.has(i)} onSearch={() => {
                        close();
                        navigate(`/search${q({ q: `${t.title} ${t.artists[0] ?? ''}`.trim() })}`);
                      }} />
                    ))}
                  </ul>
                </>
              )}

              {phase === 'matching' && (
                <div className="mt-5 flex justify-end">
                  <button type="button" onClick={close} className="rounded-full px-5 py-2.5 text-sm font-semibold text-ink-2 hover:bg-white/10">
                    Cancel import
                  </button>
                </div>
              )}

              {phase === 'done' && (
                <div className="mt-5 flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setPhase('input')}
                    className="flex items-center gap-2 rounded-full px-5 py-2.5 text-sm font-semibold text-ink-2 hover:bg-white/10"
                  >
                    <RotateCcw className="h-4 w-4" /> Import another
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      close();
                      if (savedId) navigate(`/library/playlist/${savedId}`);
                    }}
                    className="rounded-full bg-white px-5 py-2.5 text-sm font-semibold text-black transition hover:scale-105 active:scale-95"
                  >
                    Open playlist
                  </button>
                </div>
              )}
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </Modal>
  );
}

function MatchRow({ src, row, busy, onSearch }: { src: SourceTrack; row: Row | undefined; busy: boolean; onSearch: () => void }) {
  const kind = row ? (row.kind ?? 'none') : null;
  return (
    <li className={cx('flex items-center gap-3 rounded-xl px-2 py-1.5 transition-opacity', !row && !busy && 'opacity-40')}>
      <span className="grid h-9 w-9 shrink-0 place-items-center">
        <AnimatePresence mode="wait" initial={false}>
          {row?.track ? (
            <motion.span key="art" initial={{ scale: 0.4, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ type: 'spring', stiffness: 420, damping: 22 }}>
              <Artwork src={row.track.thumbnail} className="h-9 w-9" rounded="md" />
            </motion.span>
          ) : row ? (
            <motion.span key="x" initial={{ scale: 0.4 }} animate={{ scale: 1 }} className="grid h-9 w-9 place-items-center rounded-md bg-rose-400/10 text-rose-300">
              <X className="h-4 w-4" />
            </motion.span>
          ) : busy ? (
            <motion.span key="busy" initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
              <Loader2 className="h-4 w-4 animate-spin text-ink-3" />
            </motion.span>
          ) : (
            <span key="idle" className="h-1.5 w-1.5 rounded-full bg-white/30" />
          )}
        </AnimatePresence>
      </span>
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm">{src.title}</p>
        <p className="truncate text-xs text-ink-3">
          {row?.track && row.kind !== 'exact' ? `→ ${row.track.title}` : src.artists.join(', ')}
        </p>
      </div>
      {kind && (
        <motion.span initial={{ opacity: 0, x: 6 }} animate={{ opacity: 1, x: 0 }} className={cx('shrink-0 text-[11px] font-semibold', KIND_META[kind].className)}>
          {KIND_META[kind].label}
        </motion.span>
      )}
      {kind === 'none' && (
        <button type="button" onClick={onSearch} title="Search for it" aria-label={`Search for ${src.title}`} className="grid h-7 w-7 shrink-0 place-items-center rounded-full text-ink-3 hover:bg-white/10 hover:text-ink">
          <Search className="h-3.5 w-3.5" />
        </button>
      )}
    </li>
  );
}
