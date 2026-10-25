# Changelog

## 1.3.0 — 2026-10-25

### New

- **Settings tabs**: General, Studio mode and Mini player each have their own tab.
- **Bloom options** (Studio mode → Bloom): brightness (0–200%), its own **React to music** switch and a **Reaction strength** slider.
- **Smoke options** (Studio mode → Smoke): brightness, amount, speed, wisp size (fine wisps to big soft clouds), colour (song / accent / white), and its own **React to music** switch with a **Reaction strength** slider. Bloom and smoke can now react to the music separately.
- **Mini player lights** (Mini player tab): its own bloom (glow behind the cover; not in Compact) and smoke (flowing behind the player, the whole body on iPod), with the same options as Studio mode, independent of Now playing. The main window streams the music analysis to it, so there's no second audio capture.
- **Use dedicated GPU** (General → Performance, desktop app, on by default): on laptops with two GPUs, Pulse now renders on the dedicated graphics card instead of the power-saving integrated one. The card shows which GPU is in use, and changing it offers a one-click restart.

### Changed

- The single Studio "React to music" switch is split into separate bloom and smoke switches (an "off" choice carries over to both).

## 1.2.0 — 2026-10-25

### New

- **Settings page**: all settings now live on their own page (sidebar → Settings, or the ⚙ button), grouped into Studio mode, Window glass, Mini player, Playback, Effects and Keyboard.
- **Mini player button** in the top bar, next to Settings (desktop app).
- **Studio mode light options**, each separate:
  - **Bias lighting**: the TV-style glow around the artwork and the room light it throws. Turn it off for just the fluid light, or for plain solid black/white.
  - **Aurora motion**: the bias light drifts, swirls and stretches like an aurora, with a mirrored curtain so the cover's colours flow into each other. It pauses with the music.
  - **Fluid light**: smoky, gas-like light in the song's colours that flows across the whole screen, breaking into wisps with dark gaps between them.
  - **React to music** (desktop app): the light swells with the bass, kicks on the beat and sways around the artwork, and the aurora and gas flow faster, thicker and with shifting colours in loud parts, calming in quiet ones. The YouTube player can't be listened to directly, so Pulse analyses your PC's sound output (Windows loopback). This only runs while a song is playing in Now playing, is granted to Pulse's own pages only, and nothing is recorded or sent.
  - **Light size** (50–200%): how much of the screen the light covers. A room light now carries the colour into every corner, and bigger sizes fill more of the screen with gas.
  - **Panel transparency** (0–100%): how much light shows through the Up next / Lyrics / Related panel.
- **Floating side panel** in Studio mode: from 80% Light size up, the Up next panel becomes a rounded card with a 12–28px gap around it that the light spills into.

### Changed

- The settings dropdown in the top bar is replaced by the Settings page.

## 1.1.0 — 2026-10-25

### New

- **Studio mode** (⚙ Settings → Studio mode: Off / Black / White). One switch that:
  - turns the whole app solid black or solid white, with no window glass, no see-through, and no animated backgrounds, film grain or colour tints;
  - flips every colour for White, including text, icons, menus, scrollbars and the window's minimise/maximise/close buttons;
  - adds heavy **bias lighting** in Now playing: like LED strips behind a TV, each edge of the artwork (or video) throws its own colour onto the "wall", in three layers (room wash, halo, edge glow). On black it adds light, on white it tints the wall, and it fades between songs and dims when paused;
  - also makes the mini player solid black or white.
- **Customisable mini player** (⚙ Settings → Open mini player → ⌄):
  - **Size**: Compact strip, Standard, Large, or **iPod**, a portrait player with a screen and click wheel (MENU opens Pulse, ⏮ ⏭ ▶❚❚ around the wheel, the centre button likes the song, and spinning the wheel changes the volume);
  - **Look**: tinted by the artwork, clear glass, or solid;
  - **Opacity** (40–100%), **Always on top**, and show/hide the progress bar, like button and elapsed time;
  - the window resizes in place, growing away from the screen corner it sits in.

### Fixed

- **Glass colour stuck on pink and purple**: when Google's image server rate-limits the app (`429 Too Many Requests`), the colours read from the cover failed and every song fell back to the default palette. The app's local server now fetches artwork for colour reading (`/api/art`), so colours follow the music again.
- **Mini player border**: the player no longer draws its own rounded border over the one Windows draws, so there's one clean border with no grey corners.
