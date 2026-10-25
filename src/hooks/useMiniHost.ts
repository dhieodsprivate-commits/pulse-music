import { useEffect } from 'react';
import { openChannel, type MiniState } from '../lib/sync';
import { desktop } from '../lib/desktop';
import { usePlayer } from '../store/player';
import { useLibrary } from '../store/library';
import { useUI } from '../store/ui';
import { energy, listenToMusic } from '../lib/musicEnergy';

/** Main window side: publishes player state and obeys mini-player commands. */
export function useMiniHost() {
  useEffect(() => {
    if (!desktop) return;
    let last = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let miniOpen = false;
    let stopListening: (() => void) | null = null;
    let energyTimer: ReturnType<typeof setInterval> | undefined;

    const snapshot = (): MiniState => {
      const p = usePlayer.getState();
      const track = p.queue[p.index]?.track ?? null;
      const palette = useUI.getState().palette;
      return {
        prefs: useLibrary.getState().settings.mini,
        studio: useLibrary.getState().settings.studio,
        track,
        isPlaying: p.isPlaying,
        currentTime: p.currentTime,
        duration: p.duration,
        liked: track ? useLibrary.getState().isLiked(track.id) : false,
        volume: p.muted ? 0 : p.volume,
        accent: palette.accent,
        colors: palette.colors,
      };
    };

    const ch = openChannel((m) => {
      if (m.type !== 'command') return;
      const p = usePlayer.getState();
      const track = p.queue[p.index]?.track;
      switch (m.command.cmd) {
        case 'hello':
          miniOpen = true;
          syncEnergy();
          break;
        case 'bye':
          miniOpen = false;
          syncEnergy();
          return;
        case 'toggle':
          p.toggle();
          break;
        case 'next':
          p.next();
          break;
        case 'prev':
          p.prev();
          break;
        case 'like':
          if (track) useLibrary.getState().toggleLike(track);
          break;
        case 'seek':
          p.seek(m.command.value);
          break;
        case 'volume':
          p.setVolume(m.command.value);
          break;
        case 'open-main':
          void desktop?.focusMain();
          break;
      }
      publish(true);
    });

    // The mini player's lights react to the music analysed here, streamed ~30×/s
    // only while it's open, playing, and one of its reacting lights is on.
    function syncEnergy() {
      const { fx } = useLibrary.getState().settings.mini;
      const want = miniOpen && usePlayer.getState().isPlaying && ((fx.bloom && fx.bloomReact) || (fx.smoke && fx.smokeReact));
      if (want && !stopListening) {
        stopListening = listenToMusic();
        energyTimer = setInterval(() => ch.post({ type: 'energy', energy: { bass: energy.bass, level: energy.level, beat: energy.beat } }), 33);
      } else if (!want && stopListening) {
        stopListening();
        stopListening = null;
        clearInterval(energyTimer);
      }
    }

    function syncWindow() {
      const { size, opacity, onTop } = useLibrary.getState().settings.mini;
      void desktop?.miniWindow({ size, opacity, onTop });
    }

    // Throttled to ~4 updates/s — the mini window interpolates in between.
    function publish(now = false) {
      const send = () => {
        last = Date.now();
        ch.post({ type: 'state', state: snapshot() });
      };
      clearTimeout(timer);
      const wait = now ? 0 : Math.max(0, 250 - (Date.now() - last));
      timer = setTimeout(send, wait);
    }

    const unsubs = [
      usePlayer.subscribe((s, prev) => {
        publish();
        if (s.isPlaying !== prev.isPlaying) syncEnergy();
      }),
      useLibrary.subscribe((s, prev) => (s.likes !== prev.likes || s.settings.studio !== prev.settings.studio) && publish(true)),
      useLibrary.subscribe((s, prev) => {
        if (s.settings.mini === prev.settings.mini) return;
        syncWindow();
        syncEnergy();
        publish(true);
      }),
      useUI.subscribe((s, prev) => s.palette !== prev.palette && publish(true)),
    ];
    syncWindow();
    publish(true);
    return () => {
      clearTimeout(timer);
      clearInterval(energyTimer);
      stopListening?.();
      unsubs.forEach((u) => u());
      ch.close();
    };
  }, []);
}
