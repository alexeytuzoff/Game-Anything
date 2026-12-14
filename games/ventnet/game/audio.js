// Synthesized Web Audio cues for games/ventnet (zero external audio files, offline-safe).
(() => {
  let ctx = null;
  function ensure() {
    if (ctx) return ctx;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    try { ctx = new AC(); } catch { return null; }
    return ctx;
  }
  function tone(freq, dur, type = 'sine', gain = 0.08, endFreq = null) {
    const c = ensure();
    if (!c) return;
    if (c.state === 'suspended') c.resume().catch(() => {});
    const now = c.currentTime;
    const osc = c.createOscillator();
    const g = c.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (endFreq) osc.frequency.exponentialRampToValueAtTime(endFreq, now + dur);
    g.gain.setValueAtTime(0.0001, now);
    g.gain.exponentialRampToValueAtTime(gain, now + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    osc.connect(g);
    g.connect(c.destination);
    osc.start(now);
    osc.stop(now + dur + 0.02);
  }
  window.VentAudio = {
    unlock() { const c = ensure(); if (c && c.state === 'suspended') c.resume().catch(() => {}); },
    reg(closed) { tone(closed ? 320 : 440, 0.09, 'triangle', 0.07, closed ? 210 : 520); },
    seal() { tone(160, 0.16, 'square', 0.06, 95); setTimeout(() => tone(520, 0.12, 'sine', 0.06), 70); },
    fan(step) { tone(140 + step * 55, 0.18, 'sawtooth', 0.045, 165 + step * 65); },
    stable() { tone(523, 0.11, 'sine', 0.07); setTimeout(() => tone(659, 0.15, 'sine', 0.07), 85); },
    alert() { tone(260, 0.18, 'sawtooth', 0.07, 190); setTimeout(() => tone(220, 0.2, 'sawtooth', 0.07, 160), 170); },
    win() { [523, 659, 784, 1046].forEach((f, i) => setTimeout(() => tone(f, 0.22, 'sine', 0.07), i * 90)); },
    lose() { [330, 262, 196].forEach((f, i) => setTimeout(() => tone(f, 0.24, 'triangle', 0.07), i * 130)); },
  };
})();
