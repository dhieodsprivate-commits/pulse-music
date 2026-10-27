/**
 * Playlist import helpers.
 *
 * Spotify: reads the public embed page of a playlist or album (no account or
 * API key needed; Spotify serves at most the first 100 tracks there), then
 * each track is matched to a YouTube Music song or video.
 *
 * Matching understands edited versions — "slowed + reverb", "sped up",
 * nightcore, remixes… These often exist only as fan uploads on YouTube, so
 * videos are searched too, and when no edit exists the original song is used
 * and flagged.
 */
import * as ytm from './ytm.ts';
import type { Item, Track } from './ytm.ts';

export interface SourceTrack {
  title: string;
  artists: string[];
  /** Seconds. */
  duration?: number;
}

export interface SourcePlaylist {
  source: 'spotify';
  title: string;
  owner?: string;
  cover?: string;
  tracks: SourceTrack[];
  /** Spotify's embed stops at 100 tracks; true when the list may be cut off. */
  capped: boolean;
}

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36';

/** `open.spotify.com/playlist/<id>` (also albums, `/intl-xx/` links and `spotify:` URIs). */
export function parseSpotify(url: string): { kind: 'playlist' | 'album'; id: string } | null {
  const m = /(?:open\.spotify\.com\/(?:intl-[\w-]+\/)?(?:embed\/)?|spotify:)(playlist|album)[/:]([A-Za-z0-9]{10,40})/.exec(url);
  return m ? { kind: m[1] as 'playlist' | 'album', id: m[2] } : null;
}

export async function spotify(url: string): Promise<SourcePlaylist> {
  const ref = parseSpotify(url);
  if (!ref) throw new Error('That doesn’t look like a Spotify playlist or album link.');
  const res = await fetch(`https://open.spotify.com/embed/${ref.kind}/${ref.id}`, {
    headers: { 'user-agent': UA, 'accept-language': 'en' },
    signal: AbortSignal.timeout(15_000),
  });
  if (res.status === 404) throw new Error('Spotify couldn’t find that playlist. Is it public?');
  if (!res.ok) throw new Error(`Spotify answered ${res.status}.`);
  const html = await res.text();
  const json = /<script id="__NEXT_DATA__" type="application\/json">([\s\S]*?)<\/script>/.exec(html)?.[1];
  const entity = json ? JSON.parse(json)?.props?.pageProps?.state?.data?.entity : null;
  if (!entity?.trackList) throw new Error('Couldn’t read that Spotify page. Is the playlist public?');
  const tracks: SourceTrack[] = (entity.trackList as { title?: string; subtitle?: string; duration?: number; entityType?: string }[])
    .filter((t) => t.title && t.entityType !== 'episode')
    .map((t) => ({
      title: t.title!,
      artists: (t.subtitle ?? '').split(/,\s*/).map((a) => a.trim()).filter(Boolean),
      duration: t.duration ? Math.round(t.duration / 1000) : undefined,
    }));
  const sources: { url: string; width?: number | null }[] = entity.coverArt?.sources ?? [];
  return {
    source: 'spotify',
    title: entity.name ?? entity.title ?? 'Spotify playlist',
    owner: entity.subtitle || undefined,
    cover: [...sources].sort((a, b) => (b.width ?? 0) - (a.width ?? 0))[0]?.url,
    tracks,
    capped: tracks.length >= 100,
  };
}

// ---------------------------------------------------------------------------
// Matching
// ---------------------------------------------------------------------------

/** Edits that make a different-sounding version of a song. Order matters: specific first. */
const MODS: [RegExp, string][] = [
  [/super\s*slowed/, 'super slowed'],
  [/slowed/, 'slowed'],
  [/reverb/, 'reverb'],
  [/sped\s*up|speed\s*up|spedup/, 'sped up'],
  [/nightcore/, 'nightcore'],
  [/daycore/, 'daycore'],
  [/\blo\s*-?\s*fi\b/, 'lofi'],
  [/\b8d\b/, '8d'],
  [/bass\s*boost/, 'bass boosted'],
  [/\b(remix|rmx|bootleg|flip)\b/, 'remix'],
  [/\bphonk\b/, 'phonk'],
  [/\bacoustic\b/, 'acoustic'],
  [/\blive\b/, 'live'],
  [/\binstrumental\b/, 'instrumental'],
  [/\bkaraoke\b/, 'karaoke'],
  [/\bcover\b/, 'cover'],
  [/\bmash\s*-?\s*up\b/, 'mashup'],
  [/\bextended\b/, 'extended'],
  [/chopped|screwed/, 'chopped'],
];

const FAMILY: Record<string, string> = {
  'super slowed': 'slow',
  slowed: 'slow',
  reverb: 'slow',
  daycore: 'slow',
  chopped: 'slow',
  'sped up': 'fast',
  nightcore: 'fast',
  lofi: 'lofi',
  remix: 'remix',
  phonk: 'remix',
};

/** Words uploads add that say nothing about the song itself. */
const NOISE = new Set(
  'official video audio music lyric lyrics lyrical visualizer visualiser hd hq 4k mv full song version feat ft with prod by from the remastered remaster edit radio original mix explicit clean topic'.split(' '),
);

const norm = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFKD')
    .replace(/\p{M}+/gu, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();

const words = (s: string) => norm(s).split(' ').filter(Boolean);

export function modsOf(title: string): string[] {
  const t = title.toLowerCase();
  const out: string[] = [];
  for (const [re, name] of MODS) {
    if (!re.test(t)) continue;
    if (name === 'slowed' && out.includes('super slowed')) continue;
    out.push(name);
  }
  return out;
}

/** The song's own name: no brackets, no " - Slowed + Reverb" tail, no featured artists. */
export function baseTitle(title: string): string {
  const base = title
    .replace(/\s*[([{【][^)\]}】]*[)\]}】]/g, ' ')
    .replace(/\s+[-–—|]\s+.*$/, '')
    .replace(/\s(feat|ft)\.?\s.*$/i, '')
    .trim();
  return base || title;
}

/** How well a search result fits the track we want (higher is better). */
function score(want: SourceTrack, wantMods: string[], t: Track): { score: number; titleFit: number; mods: number } {
  const base = words(baseTitle(want.title));
  const artistWords = new Set(want.artists.flatMap(words));
  const got = words(t.title);
  const gotSet = new Set(got);
  // Share of the song's name present in the result's title.
  const titleFit = base.length ? base.filter((w) => gotSet.has(w)).length / base.length : 0;
  // Words in the result that belong to neither the song, its artists, edits nor upload boilerplate.
  const modWords = new Set(MODS.flatMap(([, m]) => m.split(' ')).concat('reverbed', 'reverb', 'up'));
  const extra = got.filter((w) => !base.includes(w) && !artistWords.has(w) && !modWords.has(w) && !NOISE.has(w) && !/^\d+$/.test(w));
  const extraPenalty = Math.min(0.6, extra.length * 0.12);

  const resultArtists = norm(t.artists.map((a) => a.name).join(' '));
  const titleNorm = norm(t.title);
  const artistHit = want.artists.some((a) => {
    const n = norm(a);
    return !!n && (resultArtists.includes(n) || titleNorm.includes(n) || (resultArtists && n.includes(resultArtists)));
  });

  const gotMods = modsOf(t.title);
  let modScore: number;
  let mods = 1;
  if (wantMods.length) {
    mods = wantMods.filter((m) => gotMods.includes(m)).length / wantMods.length;
    // Edits from the same family (slowed / reverb / daycore…) don't count against a result.
    const family = (m: string) => FAMILY[m] ?? m;
    const wanted = new Set(wantMods.map(family));
    modScore = mods * 1.2 - gotMods.filter((m) => !wanted.has(family(m))).length * 0.3;
  } else {
    modScore = gotMods.length ? -1.5 : 0;
  }

  let dur = 0;
  if (want.duration && t.duration) {
    const diff = Math.abs(want.duration - t.duration);
    if (diff <= 4) dur = 0.35;
    else if (diff <= 12) dur = 0.15;
    else if (!wantMods.length && diff > 40) dur = -0.4;
  }
  const kindBonus = t.kind === 'song' ? 0.12 : 0;
  return {
    score: titleFit * 1.4 - extraPenalty + (artistHit ? 0.6 : 0) + modScore + dur + kindBonus,
    titleFit,
    mods,
  };
}

export type MatchKind = 'exact' | 'version' | 'original';

export interface MatchResult {
  track: Track | null;
  /**
   * exact: the same recording · version: the right edit (e.g. a slowed + reverb
   * upload) from another uploader · original: no edit exists, the original song instead.
   */
  kind: MatchKind | null;
}

const tracksOf = (r: { items: Item[] }) => r.items.filter((i): i is Track => i.kind === 'song' || i.kind === 'video');
const safeSearch = (q: string, f: ytm.SearchFilter) => ytm.search(q, f).then(tracksOf).catch(() => [] as Track[]);

export async function match(want: SourceTrack, fallback = true): Promise<MatchResult> {
  const base = baseTitle(want.title);
  const artist = want.artists[0] ?? '';
  const wantMods = modsOf(want.title);

  const queries: Promise<Track[]>[] = [safeSearch(`${want.title} ${artist}`, 'song')];
  if (wantMods.length) {
    // Edits are mostly fan uploads: look for them as videos, with and without the artist.
    queries.push(safeSearch(`${base} ${artist} ${wantMods.join(' ')}`, 'video'));
    queries.push(safeSearch(`${base} ${wantMods.join(' ')}`, 'video'));
  } else {
    queries.push(safeSearch(`${base} ${artist}`, 'video'));
  }
  const seen = new Set<string>();
  const pool = (await Promise.all(queries)).flat().filter((t) => !seen.has(t.id) && (seen.add(t.id), true));

  const ranked = pool
    .map((t) => ({ t, ...score(want, wantMods, t) }))
    .filter((r) => r.titleFit >= 0.6)
    .sort((a, b) => b.score - a.score);
  const best = ranked[0];

  if (best && (!wantMods.length || best.mods >= 0.5) && best.score >= 1.2) {
    const close = want.duration && best.t.duration ? Math.abs(want.duration - best.t.duration) <= 4 : false;
    return { track: best.t, kind: wantMods.length && !close ? 'version' : 'exact' };
  }

  if (wantMods.length && fallback) {
    // No edit anywhere: fall back to the original recording.
    const original = await match({ title: base, artists: want.artists }, false);
    if (original.track) return { track: original.track, kind: 'original' };
  }
  return { track: null, kind: null };
}
