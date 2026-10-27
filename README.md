# Pulse

A glassy YouTube Music desktop app for Windows 11: React Bits UI, live recommendations, synced lyrics, and a see-through Acrylic window.

## Install

You need **Windows 10 or 11** (the see-through glass needs Windows 11), **[Node.js](https://nodejs.org) 22 or newer** and **[Git](https://git-scm.com)**.

Open a terminal (PowerShell) and run:

```
git clone https://github.com/dhieodsprivate-commits/pulse-music.git
cd pulse-music
npm install
npm run app
```

The first launch takes a few seconds while it builds itself. After that it opens straight away.

**Optional: Desktop and Start menu shortcuts** (so you don't need the terminal again):

```
powershell -ExecutionPolicy Bypass -File scripts/install-shortcut.ps1
```

Then just open **Pulse Music** like any other app.

## Use

- **Play music:** search at the top, or pick something on Home. Click the player bar at the bottom to open Now playing (lyrics, queue, related).
- **Import a playlist:** Library → **Import playlist**, then paste a YouTube, YouTube Music or Spotify playlist link. It's copied into your Pulse library. Spotify songs are looked up on YouTube Music one by one (edits like slowed + reverb or sped up are matched to uploads of that edit), and Spotify links import at most the first 100 songs.
- **Settings (⚙ gear icon):** window glass (Acrylic, Mica or Solid), transparency, film grain, animated backgrounds, showing the app behind Now playing, and the mini player.
- **Keyboard:** press `?` for all shortcuts. Space plays/pauses, N/P skip, ←/→ seek, `/` searches. Your keyboard's media keys (⏮ ⏯ ⏭) work too, even when Pulse is in the background.

**Update to the latest version:** `git pull`, then `npm install`, then open the app as usual.

## Other ways to run

| What | Command |
| --- | --- |
| Desktop app | `npm run app` |
| Desktop app with hot reload (for development) | `npm run app:dev` |
| In a normal browser | `npm run dev` → http://localhost:5173 |

## Features

- **Speed dial, Quick picks, Mixed for you, Listen again, Because you listened to…**: built from your listening. There is no sign-in: everything stays on your PC.
- **Lyrics that follow the song**: time-synced (LRCLIB), with a word-by-word highlight. Click any line to jump there, and nudge the sync ±0.25s per song.
- **Glass that reacts**: the window takes on the colours of the current song and of each album, artist or playlist you open.
- **Mini player**: a floating player in four sizes (Compact, Standard, Large, and an iPod with a click wheel you spin for volume), with a look, opacity, always-on-top, and its own bloom and smoke lights (top-bar mini player button; options in Settings → Mini player).
- **Studio mode**: the whole app goes solid black or white, with bloom (bias lighting), aurora motion and gas-like smoke behind Now playing — each with brightness, size and its own music reaction (Settings → Studio mode).
- **Settings page**: everything in one place, in General / Studio mode / Mini player tabs (sidebar → Settings, or the ⚙ button). On laptops with two GPUs, Pulse uses the dedicated one by default (General → Performance).

## Privacy

- Pulse has no sign-in and no account: it only uses YouTube Music's public data.
- Your library, playlists and history stay in the app's local storage.

## Project layout

- `server/`: YouTube Music data (youtubei.js), lyrics and playlist import, served as `/api` by a Vite plugin
- `src/`: the React app (`components/rb` holds the React Bits components)
- `electron/`: the desktop shell (window glass, mini player, media keys)
