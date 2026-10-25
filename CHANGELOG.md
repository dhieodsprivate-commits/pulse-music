# Changelog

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
