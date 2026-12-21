// Procedural WebAudio: engine hum tied to throttle, ring chime, warning and thud.
// Everything is synthesised, so the game ships no sound files and loads nothing.

export function createAudio() {
  let ctx = null;
  let engine = null;
  let engineGain = null;
  let muted = false;

  function ensure() {
    if (ctx || muted) return;
    try {
      ctx = new (window.AudioContext || window.webkitAudioContext)();
      engine = ctx.createOscillator();
      engine.type = 'sawtooth';
      engine.frequency.value = 55;
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 420;
      engineGain = ctx.createGain();
      engineGain.gain.value = 0;
      engine.connect(filter).connect(engineGain).connect(ctx.destination);
      engine.start();
    } catch {
      ctx = null;
    }
  }

  function tone(freq, seconds, type, volume, slideTo) {
    if (!ctx || muted) return;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, ctx.currentTime);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, ctx.currentTime + seconds);
    gain.gain.setValueAtTime(volume, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + seconds);
    osc.connect(gain).connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + seconds);
  }

  return {
    unlock() {
      ensure();
      if (ctx && ctx.state === 'suspended') ctx.resume();
    },
    setEngine(throttle, flying) {
      if (!ctx || !engine) return;
      const target = muted ? 0 : flying ? 0.018 + throttle * 0.05 : 0;
      engineGain.gain.setTargetAtTime(target, ctx.currentTime, 0.12);
      engine.frequency.setTargetAtTime(48 + throttle * 74, ctx.currentTime, 0.12);
    },
    ring(combo) {
      tone(660 + combo * 60, 0.28, 'sine', 0.16);
      tone(990 + combo * 60, 0.4, 'sine', 0.1);
    },
    warn() {
      tone(880, 0.16, 'square', 0.05);
    },
    thud() {
      tone(120, 0.5, 'sine', 0.3, 38);
    },
    fanfare() {
      [523, 659, 784, 1046].forEach((f, i) => setTimeout(() => tone(f, 0.45, 'triangle', 0.16), i * 130));
    },
    toggleMute() {
      muted = !muted;
      if (muted && engineGain && ctx) engineGain.gain.setTargetAtTime(0, ctx.currentTime, 0.05);
      return muted;
    },
    get muted() {
      return muted;
    },
  };
}
