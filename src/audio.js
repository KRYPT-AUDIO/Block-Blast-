/**
 * audio.js — tiny synthesized sound effects (Web Audio API). No audio files.
 * Everything is wrapped so the game works with sound off or no Web Audio.
 */
export class AudioEngine {
  constructor(enabled = true) {
    this.enabled = enabled;
    this.ctx = null;
    this.master = null;
    this.failed = false;
  }

  /** Must be called from a user gesture (browsers block audio until then). */
  unlock() {
    if (this.failed) return;
    try {
      if (!this.ctx) {
        const Ctor = globalThis.AudioContext || globalThis.webkitAudioContext;
        if (!Ctor) {
          this.failed = true;
          return;
        }
        this.ctx = new Ctor();
        this.master = this.ctx.createGain();
        this.master.gain.value = 0.5;
        this.master.connect(this.ctx.destination);
      }
      if (this.ctx.state === 'suspended') this.ctx.resume();
    } catch {
      this.failed = true;
    }
  }

  setEnabled(on) {
    this.enabled = on;
  }

  _tone({ freq, end = freq, start = 0, dur = 0.12, type = 'sine', gain = 0.2 }) {
    if (!this.enabled || this.failed || !this.ctx || this.ctx.state !== 'running') return;
    try {
      const t0 = this.ctx.currentTime + start;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, t0);
      if (end !== freq) osc.frequency.exponentialRampToValueAtTime(end, t0 + dur);
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(gain, t0 + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      osc.connect(g).connect(this.master);
      osc.start(t0);
      osc.stop(t0 + dur + 0.03);
    } catch {
      /* ignore audio errors */
    }
  }

  pick() {
    this._tone({ freq: 520, end: 640, dur: 0.07, type: 'triangle', gain: 0.14 });
  }

  place() {
    this._tone({ freq: 220, end: 120, dur: 0.12, type: 'sine', gain: 0.28 });
    this._tone({ freq: 440, end: 330, dur: 0.05, type: 'triangle', gain: 0.1 });
  }

  invalid() {
    this._tone({ freq: 140, end: 90, dur: 0.18, type: 'square', gain: 0.1 });
  }

  clear(lines = 1, streak = 1) {
    const scale = [523.25, 659.25, 783.99, 1046.5, 1318.5, 1568];
    const notes = Math.min(scale.length, 2 + lines);
    const lift = Math.min(streak - 1, 4) * 1.04;
    for (let i = 0; i < notes; i++) {
      this._tone({ freq: scale[i] * (1 + lift * 0.03), start: i * 0.06, dur: 0.18, type: 'triangle', gain: 0.17 });
    }
  }

  gameOver() {
    [392, 330, 262, 196].forEach((f, i) =>
      this._tone({ freq: f, end: f * 0.97, start: i * 0.16, dur: 0.28, type: 'sawtooth', gain: 0.09 }),
    );
  }
}
