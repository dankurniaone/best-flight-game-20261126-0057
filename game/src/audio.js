// Synthesised sound, no audio assets: the engine is two detuned oscillators
// through a low-pass filter, the wind is looped filtered noise, and the chimes
// are short sine bursts. Everything is created lazily on the first user gesture
// (browsers block audio before one) and guarded so a headless screenshot run,
// which has no audio device, never throws.

export function createAudio() {
  let context = null;
  let engineOscA = null;
  let engineOscB = null;
  let engineGain = null;
  let engineFilter = null;
  let windSource = null;
  let windGain = null;
  let windFilter = null;
  let muted = false;

  function ensure() {
    if (context) return true;
    try {
      const Ctor = window.AudioContext || window.webkitAudioContext;
      if (!Ctor) return false;
      context = new Ctor();
    } catch {
      return false;
    }
    try {
      engineOscA = context.createOscillator();
      engineOscB = context.createOscillator();
      engineOscA.type = 'sawtooth';
      engineOscB.type = 'square';
      engineFilter = context.createBiquadFilter();
      engineFilter.type = 'lowpass';
      engineFilter.frequency.value = 420;
      engineGain = context.createGain();
      engineGain.gain.value = 0;
      engineOscA.connect(engineFilter);
      engineOscB.connect(engineFilter);
      engineFilter.connect(engineGain);
      engineGain.connect(context.destination);
      engineOscA.start();
      engineOscB.start();

      const length = context.sampleRate * 2;
      const buffer = context.createBuffer(1, length, context.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < length; i += 1) data[i] = Math.random() * 2 - 1;
      windSource = context.createBufferSource();
      windSource.buffer = buffer;
      windSource.loop = true;
      windFilter = context.createBiquadFilter();
      windFilter.type = 'bandpass';
      windFilter.frequency.value = 600;
      windFilter.Q.value = 0.6;
      windGain = context.createGain();
      windGain.gain.value = 0;
      windSource.connect(windFilter);
      windFilter.connect(windGain);
      windGain.connect(context.destination);
      windSource.start();
    } catch {
      return false;
    }
    return true;
  }

  function blip(frequency, seconds, volume, when = 0) {
    if (!context || muted) return;
    try {
      const osc = context.createOscillator();
      const gain = context.createGain();
      osc.type = 'sine';
      osc.frequency.value = frequency;
      const start = context.currentTime + when;
      gain.gain.setValueAtTime(0, start);
      gain.gain.linearRampToValueAtTime(volume, start + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + seconds);
      osc.connect(gain);
      gain.connect(context.destination);
      osc.start(start);
      osc.stop(start + seconds + 0.05);
    } catch {
      // Sound is garnish: never let it break the game.
    }
  }

  return {
    /** Call on the first gesture; resumes a suspended context. */
    unlock() {
      if (!ensure()) return;
      if (context.state === 'suspended') {
        context.resume().catch(() => {});
      }
    },
    /** Continuous engine + wind, from the plane's throttle and speed. */
    update(throttle, speed, flying) {
      if (!ensure() || muted || !flying) {
        if (engineGain) engineGain.gain.value = 0;
        if (windGain) windGain.gain.value = 0;
        return;
      }
      const now = context.currentTime;
      const rpm = 52 + throttle * 66 + speed * 0.12;
      engineOscA.frequency.setTargetAtTime(rpm, now, 0.06);
      engineOscB.frequency.setTargetAtTime(rpm * 1.5 + 2, now, 0.06);
      engineFilter.frequency.setTargetAtTime(320 + throttle * 700, now, 0.1);
      engineGain.gain.setTargetAtTime(0.045 + throttle * 0.05, now, 0.1);
      windGain.gain.setTargetAtTime(Math.min(0.12, speed * 0.0016), now, 0.15);
      windFilter.frequency.setTargetAtTime(400 + speed * 9, now, 0.15);
    },
    ring() {
      blip(880, 0.22, 0.16);
      blip(1318, 0.3, 0.12, 0.07);
    },
    land() {
      blip(196, 0.25, 0.2);
      blip(147, 0.35, 0.14, 0.06);
    },
    crash() {
      blip(110, 0.5, 0.25);
      blip(55, 0.7, 0.2, 0.1);
    },
    win() {
      blip(523, 0.25, 0.14);
      blip(659, 0.25, 0.14, 0.12);
      blip(784, 0.4, 0.16, 0.24);
    },
    toggleMute() {
      muted = !muted;
      return muted;
    },
  };
}
