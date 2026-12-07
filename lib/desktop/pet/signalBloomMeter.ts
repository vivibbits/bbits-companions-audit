import { createBackgroundMusicMeter } from '../desktopAudio';
import type { SignalBloomLevels } from './workshop/signalBloomBeat';

const silent: SignalBloomLevels = { bass: 0, treble: 0 };
let meter: ReturnType<typeof createBackgroundMusicMeter> = null;
let refs = 0;
let sampledAt = -Infinity;
let retryAt = 0;
let sample: SignalBloomLevels = silent;
function close() { meter?.close(); meter = null; sample = silent; }

export function acquireSignalBloomMeter() {
  refs++;
  let active = true;
  return {
    read(now: number, playing: boolean): SignalBloomLevels {
      if (!active || !playing) {
        close();
        return silent;
      }
      if (meter && !meter.current()) close();
      if (!meter && now >= retryAt) {
        retryAt = now + 300;
        try { meter = createBackgroundMusicMeter(); } catch { close(); }
      }
      if (meter && now - sampledAt >= 45) {
        sampledAt = now;
        try { sample = meter.sample(); } catch { close(); }
      }
      return sample;
    },
    close() {
      if (!active) return;
      active = false;
      if (--refs === 0) close();
    },
  };
}
