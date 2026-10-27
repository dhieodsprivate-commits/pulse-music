/**
 * Vite plugin that mounts the music API under /api on both the dev server
 * and `vite preview`, so the whole app runs from a single command.
 */
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Connect, Plugin } from 'vite';
import * as ytm from './ytm.ts';
import { cleanTitle, getLyrics } from './lyrics.ts';
import * as importer from './importer.ts';
import type { Item, Section, Track } from './ytm.ts';

type Handler = (params: Record<string, string>, query: URLSearchParams) => Promise<unknown>;

const isTrack = (i: Item): i is Track => i.kind === 'song' || i.kind === 'video';
const ID = /^[\w-]{3,80}$/;

const routes: [RegExp, Handler][] = [
  [/^\/health$/, async () => ({ ok: true, app: 'pulse' })],
  [/^\/home$/, (_p, q) => ytm.home(q.get('mood') || undefined)],
  [/^\/explore$/, () => ytm.explore()],
  [
    /^\/search$/,
    (_p, q) => {
      const type = (q.get('type') ?? 'all') as ytm.SearchFilter;
      const allowed: ytm.SearchFilter[] = ['all', 'song', 'video', 'album', 'artist', 'playlist'];
      return ytm.search(q.get('q') ?? '', allowed.includes(type) ? type : 'all');
    },
  ],
  [/^\/suggest$/, (_p, q) => ytm.suggest(q.get('q') ?? '')],
  [/^\/album\/(?<id>[^/]+)$/, (p) => ytm.album(p.id)],
  // `full=1` (imports) pages in up to 5000 tracks instead of the first few hundred.
  [/^\/playlist\/(?<id>[^/]+)$/, (p, q) => ytm.playlist(p.id, q.get('full') ? 5000 : undefined)],
  [/^\/import\/spotify$/, (_p, q) => importer.spotify(q.get('url') ?? '')],
  [
    /^\/import\/match$/,
    (_p, q) =>
      importer.match({
        title: (q.get('title') ?? '').slice(0, 300),
        artists: q.getAll('artist').slice(0, 8),
        duration: Number(q.get('duration')) || undefined,
      }),
  ],
  [/^\/artist\/(?<id>[^/]+)$/, (p) => ytm.artist(p.id)],
  [/^\/upnext\/(?<id>[^/]+)$/, (p, q) => ytm.upNext(p.id, q.get('list') || undefined)],
  [/^\/related\/(?<id>[^/]+)$/, (p) => ytm.related(p.id)],
  [
    /^\/lyrics\/(?<id>[^/]+)$/,
    (p, q) =>
      getLyrics({
        id: p.id,
        title: q.get('title') ?? undefined,
        artist: q.get('artist') ?? undefined,
        album: q.get('album') ?? undefined,
        duration: Number(q.get('duration')) || undefined,
      }),
  ],
  [
    // Finds another upload of the same song when the original refuses embedding.
    /^\/alt$/,
    async (_p, q) => {
      const title = q.get('title') ?? '';
      const artist = q.get('artist') ?? '';
      const exclude = new Set((q.get('exclude') ?? '').split(',').filter(Boolean));
      const query = `${title} ${artist}`.trim();
      if (!query) return { track: null };
      const [songs, videos] = await Promise.all([
        ytm.search(query, 'song').catch(() => ({ top: null, items: [] as Item[] })),
        ytm.search(`${query} audio`, 'video').catch(() => ({ top: null, items: [] as Item[] })),
      ]);
      // Only accept uploads of the *same* song: matching title and a shared artist.
      const norm = (s: string) =>
        cleanTitle(s)
          .toLowerCase()
          .normalize('NFKD')
          .replace(/[^\p{L}\p{N}]+/gu, ' ')
          .trim();
      const want = norm(title);
      const wantArtist = artist.toLowerCase();
      const artistPrefix = `${norm(artist)} `;
      const pool = [...songs.items, ...videos.items]
        .filter(isTrack)
        .filter((t) => !exclude.has(t.id))
        .filter((t) => {
          // "Artist - Song (Official Audio)" → "song"
          const raw = norm(t.title);
          const got = artistPrefix.trim() && raw.startsWith(artistPrefix) ? raw.slice(artistPrefix.length) : raw;
          const titleOk = !!want && (got === want || got.startsWith(`${want} `) || want.startsWith(`${got} `));
          const artistOk =
            !wantArtist ||
            t.artists.some((a) => a.name.toLowerCase().includes(wantArtist) || wantArtist.includes(a.name.toLowerCase())) ||
            t.title.toLowerCase().includes(wantArtist);
          return titleOk && artistOk;
        });
      return { track: pool[0] ?? null, candidates: pool.slice(0, 5) };
    },
  ],
  [
    /^\/recommend$/,
    async (_p, q) => {
      const seeds = (q.get('seeds') ?? '').split(',').filter((s) => ID.test(s)).slice(0, 4);
      const results = await Promise.all(seeds.map((s) => ytm.related(s).catch(() => ({ sections: [] as Section[], about: null }))));
      const bySeed = results.map((r, i) => ({ seed: seeds[i], sections: r.sections }));
      const pick = (sections: Section[], re: RegExp) => sections.find((s) => re.test(s.title))?.items ?? [];

      // Interleave each seed's "You might also like" so no single seed dominates.
      const lists = bySeed.map((b) => pick(b.sections, /might also like/i).filter(isTrack));
      const quick: Track[] = [];
      const seen = new Set(seeds);
      for (let i = 0; quick.length < 24 && lists.some((l) => i < l.length); i++) {
        for (const l of lists) {
          const t = l[i];
          if (t && !seen.has(t.id)) {
            seen.add(t.id);
            quick.push(t);
          }
        }
      }
      const merge = (re: RegExp) => {
        const out: Item[] = [];
        const ids = new Set<string>();
        for (const b of bySeed) for (const it of pick(b.sections, re)) if (!ids.has(it.id)) (ids.add(it.id), out.push(it));
        return out;
      };
      return {
        quickPicks: quick,
        artists: merge(/similar artists|fans might also like/i),
        playlists: merge(/recommended playlists|playlists/i),
        because: bySeed.map((b) => ({ seed: b.seed, items: pick(b.sections, /might also like/i).slice(0, 12) })),
      };
    },
  ],
];

function send(res: ServerResponse, status: number, body: unknown) {
  const json = JSON.stringify(body);
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(json);
}

const ART_HOSTS = /(^|\.)(googleusercontent\.com|ggpht\.com|ytimg\.com)$/;
const ART_MAX_BYTES = 2_000_000;
const artCache = new Map<string, { type: string; body: Buffer }>();

/**
 * Relays artwork through this server so the UI can read its pixels (for the
 * dynamic theme) same-origin. Google's image CDN rate-limits browsers' CORS
 * image requests with an HTML 429 page, which would otherwise leave every
 * track on the default palette.
 */
async function art(u: string | null, res: ServerResponse) {
  let src: URL;
  try {
    src = new URL(u ?? '');
  } catch {
    return send(res, 400, { error: 'Invalid url' });
  }
  if (src.protocol !== 'https:' || !ART_HOSTS.test(src.hostname)) return send(res, 400, { error: 'Unsupported host' });
  let hit = artCache.get(src.href);
  if (!hit) {
    const upstream = await fetch(src, { signal: AbortSignal.timeout(10_000) }).catch(() => null);
    const type = upstream?.headers.get('content-type') ?? '';
    if (!upstream?.ok || !type.startsWith('image/')) return send(res, 502, { error: `Artwork unavailable (${upstream?.status ?? 'network'})` });
    const body = Buffer.from(await upstream.arrayBuffer());
    if (body.length > ART_MAX_BYTES) return send(res, 502, { error: 'Artwork too large' });
    hit = { type, body };
    artCache.set(src.href, hit);
    if (artCache.size > 300) artCache.delete(artCache.keys().next().value!);
  }
  res.statusCode = 200;
  res.setHeader('Content-Type', hit.type);
  res.setHeader('Cache-Control', 'public, max-age=86400');
  res.end(hit.body);
}

async function handle(req: IncomingMessage, res: ServerResponse, next: () => void) {
  const url = new URL(req.url ?? '/', 'http://localhost');
  if (!url.pathname.startsWith('/api/')) return next();
  const path = url.pathname.slice(4);
  if (req.method === 'GET' && path === '/art') return art(url.searchParams.get('u'), res);

  if (req.method !== 'GET') return send(res, 405, { error: 'Method not allowed' });

  for (const [re, fn] of routes) {
    const m = re.exec(path);
    if (!m) continue;
    const params = Object.fromEntries(
      Object.entries(m.groups ?? {}).map(([k, v]) => [k, decodeURIComponent(v)]),
    );
    if (params.id !== undefined && !ID.test(params.id)) return send(res, 400, { error: 'Invalid id' });
    try {
      return send(res, 200, await fn(params, url.searchParams));
    } catch (first) {
      // Sessions occasionally go stale; one fresh retry fixes nearly all of these.
      ytm.resetSession();
      try {
        return send(res, 200, await fn(params, url.searchParams));
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err ?? first);
        console.error(`[api] ${path} failed:`, message);
        return send(res, 502, { error: message });
      }
    }
  }
  return send(res, 404, { error: 'Not found' });
}

export function musicApi(): Plugin {
  const mount = (server: { middlewares: Connect.Server }) => {
    server.middlewares.use((req: IncomingMessage, res: ServerResponse, next: () => void) => {
      handle(req, res, next).catch((err) => send(res, 500, { error: String(err) }));
    });
  };
  return {
    name: 'pulse-music-api',
    configureServer: mount,
    configurePreviewServer: mount,
  };
}
