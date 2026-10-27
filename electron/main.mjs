/**
 * Pulse desktop shell.
 *
 * Runs the music server (Vite + /api plugin) inside the Electron main process
 * and shows the UI in a frameless window whose background is real Windows 11
 * glass (Acrylic / Mica), so the desktop shows through the translucent UI.
 */
import { app, BrowserWindow, desktopCapturer, globalShortcut, ipcMain, nativeTheme, screen, session, shell } from 'electron';
import { existsSync, readFileSync, statSync, readdirSync, writeFileSync, mkdirSync, rmSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
// Fixed port: the renderer's localStorage (your library) is scoped to this origin.
const PORT = 47823;
const ORIGIN = `http://localhost:${PORT}`;
const DEV = process.argv.includes('--dev');
const MATERIALS = new Set(['acrylic', 'mica', 'none']);

if (!app.requestSingleInstanceLock()) {
  app.quit();
  process.exit(0);
}

// YouTube's embedded player is happiest with a plain Chrome user agent.
app.userAgentFallback = app.userAgentFallback.replace(/\s(Electron|pulse-music)\/[\w.-]+/g, '');
app.setAppUserModelId('Pulse.Music');
nativeTheme.themeSource = 'dark';

// ---------------------------------------------------------------------------
// Small persisted state (window bounds + glass material)
// ---------------------------------------------------------------------------

const statePath = path.join(app.getPath('userData'), 'window-state.json');
function readState() {
  try {
    return JSON.parse(readFileSync(statePath, 'utf8'));
  } catch {
    return {};
  }
}
function writeState(patch) {
  try {
    mkdirSync(path.dirname(statePath), { recursive: true });
    writeFileSync(statePath, JSON.stringify({ ...readState(), ...patch }, null, 2));
  } catch {
    /* non-fatal */
  }
}

// Laptops with two GPUs hand Chromium the power-saving one (e.g. Intel Iris)
// unless told otherwise. Pulse's lights are GPU-heavy, so prefer the dedicated
// GPU unless the user switched it to Automatic (applies from the next launch).
if (readState().gpu !== 'auto') app.commandLine.appendSwitch('force_high_performance_gpu');

// ---------------------------------------------------------------------------
// Server
// ---------------------------------------------------------------------------

async function isPulseRunning() {
  try {
    const res = await fetch(`${ORIGIN}/api/health`, { signal: AbortSignal.timeout(1500) });
    const body = await res.json();
    return body?.app === 'pulse';
  } catch {
    return false;
  }
}

function newestMtime(dir) {
  let newest = 0;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, entry.name);
    newest = Math.max(newest, entry.isDirectory() ? newestMtime(p) : statSync(p).mtimeMs);
  }
  return newest;
}

function needsBuild() {
  const dist = path.join(root, 'dist', 'index.html');
  if (!existsSync(dist)) return true;
  const built = statSync(dist).mtimeMs;
  const sources = ['src', 'server', 'public'].map((d) => newestMtime(path.join(root, d)));
  sources.push(statSync(path.join(root, 'index.html')).mtimeMs);
  return Math.max(...sources) > built;
}

let server = null;

async function startServer(onStatus) {
  if (await isPulseRunning()) return; // e.g. a dev server you already started
  const vite = await import('vite');
  if (DEV) {
    server = await vite.createServer({ root, configFile: path.join(root, 'vite.config.ts'), server: { port: PORT, strictPort: true } });
    await server.listen();
    return;
  }
  if (needsBuild()) {
    onStatus('Polishing the glass… (first launch after an update takes a few seconds)');
    await vite.build({ root, configFile: path.join(root, 'vite.config.ts'), logLevel: 'error' });
  }
  server = await vite.preview({ root, configFile: path.join(root, 'vite.config.ts'), preview: { port: PORT, strictPort: true } });
}

// ---------------------------------------------------------------------------
// Windows
// ---------------------------------------------------------------------------

let win = null;
let mini = null;

const splash = (msg) =>
  'data:text/html;charset=utf-8,' +
  encodeURIComponent(`<!doctype html><html><head><style>
    html,body{margin:0;height:100%;background:transparent;font-family:'Segoe UI Variable','Segoe UI',sans-serif;color:#f4f3f8}
    body{display:grid;place-items:center}
    .c{text-align:center}
    .logo{width:72px;height:72px;margin:0 auto 18px;border-radius:20px;background:linear-gradient(135deg,#ff3d6e,#7c5cff);
      display:grid;place-items:center;box-shadow:0 20px 60px -10px #ff3d6e;animation:p 1.6s ease-in-out infinite}
    .logo:after{content:'';margin-left:6px;border-left:22px solid #fff;border-top:14px solid transparent;border-bottom:14px solid transparent}
    p{opacity:.7;font-size:14px}
    @keyframes p{50%{transform:scale(1.06)}}
  </style></head><body><div class="c"><div class="logo"></div><div style="font-size:22px;font-weight:700">Pulse</div><p>${msg}</p></div></body></html>`);

function material() {
  const m = readState().material;
  return MATERIALS.has(m) ? m : 'acrylic';
}

function createWindow() {
  const state = readState();
  const area = screen.getPrimaryDisplay().workAreaSize;
  let bounds = state.bounds ?? { width: Math.min(1440, area.width - 80), height: Math.min(920, area.height - 60) };
  // Saved bounds can point off-screen (monitor unplugged, resolution changed): pull them back in.
  if (Number.isFinite(bounds.x) && Number.isFinite(bounds.y)) {
    const work = screen.getDisplayMatching(bounds).workArea;
    const width = Math.min(bounds.width, work.width);
    const height = Math.min(bounds.height, work.height);
    bounds = {
      width,
      height,
      x: Math.min(Math.max(bounds.x, work.x), work.x + work.width - width),
      y: Math.min(Math.max(bounds.y, work.y), work.y + work.height - height),
    };
  }

  win = new BrowserWindow({
    ...bounds,
    minWidth: 960,
    minHeight: 620,
    show: false,
    title: 'Pulse',
    icon: path.join(root, 'public', 'pulse.ico'),
    backgroundColor: '#00000000',
    backgroundMaterial: material(),
    titleBarStyle: 'hidden',
    titleBarOverlay: { color: '#00000000', symbolColor: '#f4f3f8', height: 44 },
    webPreferences: {
      preload: path.join(here, 'preload.cjs'),
      contextIsolation: true,
      sandbox: true,
      // Keep the player's timers alive when minimized so tracks keep advancing.
      backgroundThrottling: false,
    },
  });
  if (state.maximized) win.maximize();

  win.once('ready-to-show', () => win.show());
  const save = () => {
    if (!win || win.isDestroyed()) return;
    writeState({ maximized: win.isMaximized(), ...(win.isMaximized() || win.isMinimized() ? {} : { bounds: win.getBounds() }) });
  };
  win.on('resize', save);
  win.on('move', save);
  win.on('close', save);
  win.on('closed', () => {
    win = null;
    if (mini && !mini.isDestroyed()) mini.close();
  });

  // Anything outside the app opens in the user's real browser.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (e, url) => {
    if (!url.startsWith(ORIGIN)) {
      e.preventDefault();
      shell.openExternal(url);
    }
  });
  return win;
}

const MINI_SIZES = { compact: [360, 72], standard: [380, 132], large: [460, 184], ipod: [240, 412] };

function miniPrefs() {
  const p = readState().miniWindow ?? {};
  const opacity = Number(p.opacity);
  return {
    size: Object.hasOwn(MINI_SIZES, p.size) ? p.size : 'standard',
    opacity: Number.isFinite(opacity) ? Math.min(1, Math.max(0.4, opacity)) : 1,
    onTop: p.onTop !== false,
  };
}

/** Applies size / opacity / stacking to the open mini window, growing away from the nearest screen corner. */
function applyMiniPrefs() {
  if (!mini || mini.isDestroyed()) return;
  const { size, opacity, onTop } = miniPrefs();
  const [width, height] = MINI_SIZES[size];
  const b = mini.getBounds();
  const work = screen.getDisplayMatching(b).workArea;
  const right = b.x + b.width / 2 > work.x + work.width / 2;
  const bottom = b.y + b.height / 2 > work.y + work.height / 2;
  const x = right ? b.x + b.width - width : b.x;
  const y = bottom ? b.y + b.height - height : b.y;
  mini.setBounds({
    width,
    height,
    x: Math.min(Math.max(x, work.x), work.x + work.width - width),
    y: Math.min(Math.max(y, work.y), work.y + work.height - height),
  });
  mini.setOpacity(opacity);
  mini.setAlwaysOnTop(onTop, 'floating');
  // Not pinned on top, it can hide behind other windows: give it a taskbar button.
  mini.setSkipTaskbar(onTop);
}

function openMini() {
  if (mini && !mini.isDestroyed()) {
    mini.show();
    mini.focus();
    return;
  }
  const area = screen.getPrimaryDisplay().workArea;
  const saved = readState().miniBounds;
  const { size, onTop } = miniPrefs();
  const [width, height] = MINI_SIZES[size];
  mini = new BrowserWindow({
    width,
    height,
    x: saved?.x ?? area.x + area.width - width - 20,
    y: saved?.y ?? area.y + area.height - height - 20,
    resizable: false,
    maximizable: false,
    minimizable: false,
    fullscreenable: false,
    skipTaskbar: onTop,
    alwaysOnTop: onTop,
    frame: false,
    show: false,
    backgroundColor: '#00000000',
    backgroundMaterial: 'acrylic',
    roundedCorners: true,
    webPreferences: { preload: path.join(here, 'preload.cjs'), contextIsolation: true, sandbox: true },
  });
  applyMiniPrefs();
  mini.loadURL(`${ORIGIN}/mini`);
  mini.once('ready-to-show', () => mini.show());
  mini.on('moved', () => writeState({ miniBounds: mini.getBounds() }));
  mini.on('closed', () => (mini = null));
}

// ---------------------------------------------------------------------------
// IPC
// ---------------------------------------------------------------------------

ipcMain.handle('pulse:get-material', () => material());
ipcMain.handle('pulse:set-material', (_e, m) => {
  if (!MATERIALS.has(m)) return material();
  writeState({ material: m });
  win?.setBackgroundMaterial(m);
  return m;
});
ipcMain.handle('pulse:title-bar', (_e, opts) => {
  if (!win || process.platform !== 'win32') return;
  win.setTitleBarOverlay({
    color: '#00000000',
    symbolColor: typeof opts?.symbolColor === 'string' ? opts.symbolColor : '#f4f3f8',
    height: 44,
  });
});
ipcMain.handle('pulse:mini', (_e, show) => {
  if (show === false) mini?.close();
  else openMini();
});
ipcMain.handle('pulse:gpu', async (_e, pref) => {
  if (pref === 'auto' || pref === 'high') writeState({ gpu: pref });
  let active = null;
  try {
    const info = await app.getGPUInfo('complete');
    active = info.gpuDevice?.find((d) => d.active)?.deviceString ?? null;
  } catch {
    /* GPU info unavailable */
  }
  // What this running instance launched with, and the saved choice for next time.
  return { saved: readState().gpu === 'auto' ? 'auto' : 'high', running: app.commandLine.hasSwitch('force_high_performance_gpu') ? 'high' : 'auto', active };
});
ipcMain.handle('pulse:relaunch', () => {
  app.relaunch();
  app.exit(0);
});
ipcMain.handle('pulse:mini-window', (_e, prefs) => {
  const { size, opacity, onTop } = prefs ?? {};
  writeState({ miniWindow: { size, opacity, onTop } });
  applyMiniPrefs();
});
// Keyboard media keys (play/pause, next, previous). The YouTube player is an
// iframe, so Windows can route these to it instead of to Pulse; claiming them
// as hotkeys makes them reliable. Held only while Pulse has a song loaded, so
// other players keep their keys otherwise.
const MEDIA_KEYS = { MediaPlayPause: 'toggle', MediaNextTrack: 'next', MediaPreviousTrack: 'prev', MediaStop: 'stop' };
let mediaKeysOn = false;
ipcMain.handle('pulse:media-keys', (_e, on) => {
  if (!!on === mediaKeysOn) return;
  mediaKeysOn = !!on;
  for (const [accel, action] of Object.entries(MEDIA_KEYS)) {
    try {
      if (!mediaKeysOn) globalShortcut.unregister(accel);
      else if (!globalShortcut.register(accel, () => win?.webContents.send('pulse:media', action))) {
        console.warn(`Media key ${accel} is held by another app`);
      }
    } catch {
      /* key unsupported on this platform */
    }
  }
});

ipcMain.handle('pulse:focus-main', () => {
  if (!win) return;
  if (win.isMinimized()) win.restore();
  win.show();
  win.focus();
});

app.on('second-instance', () => {
  if (!win) return;
  if (win.isMinimized()) win.restore();
  win.show();
  win.focus();
});

app.on('window-all-closed', () => app.quit());
app.on('before-quit', () => {
  void server?.close?.();
});
app.on('will-quit', () => globalShortcut.unregisterAll());

app.whenReady().then(async () => {
  // Studio mode's music-reactive light analyses the PC's sound output (the
  // YouTube player is a cross-origin iframe, so its audio can't be tapped).
  // Only Pulse's own pages get it, as Windows loopback audio; the screen
  // video that the API requires is dropped by the page straight away.
  session.defaultSession.setDisplayMediaRequestHandler((request, callback) => {
    const deny = () => {
      try {
        callback({});
      } catch {
        /* Electron throws while refusing, but the page's request is still denied. */
      }
    };
    let origin = '';
    try {
      origin = new URL(request.securityOrigin).origin;
    } catch {
      /* not a URL: deny below */
    }
    if (origin !== ORIGIN || !request.audioRequested) return deny();
    desktopCapturer
      .getSources({ types: ['screen'], thumbnailSize: { width: 0, height: 0 } })
      .then((sources) => (sources[0] ? callback({ video: sources[0], audio: 'loopback' }) : deny()))
      .catch(deny);
  });
  // Sign-in was removed: drop any Google session and cookie file an older version left behind.
  void session.fromPartition('persist:pulse-google').clearStorageData().catch(() => {});
  rmSync(path.join(root, '.auth'), { recursive: true, force: true });
  const w = createWindow();
  await w.loadURL(splash('Starting up…'));
  try {
    await startServer((msg) => w.loadURL(splash(msg)));
    await w.loadURL(ORIGIN);
  } catch (err) {
    console.error(err);
    await w.loadURL(splash(`Couldn't start: ${String(err?.message ?? err).replace(/[<>]/g, '')}`));
  }
});
