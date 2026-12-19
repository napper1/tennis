// Tiny Web Audio synth. No audio files.
import { clamp } from './utils.js';
export class Sfx {
  constructor() {
    this.ctx = null;
    this.muted = false;
  }

  unlock() {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.muted ? 0 : 0.6;
      this.master.connect(this.ctx.destination);
      this.noise = this.makeNoise();
    }
    if (this.ctx.state === 'suspended') this.ctx.resume();
  }

  setMuted(muted) {
    this.muted = muted;
    if (this.master) this.master.gain.value = muted ? 0 : 0.6;
  }

  makeNoise() {
    const buffer = this.ctx.createBuffer(1, this.ctx.sampleRate * 0.3, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    return buffer;
  }

  tone(freq, duration, { type = 'sine', gain = 0.4, endFreq = freq, delay = 0 } = {}) {
    const t = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const amp = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    osc.frequency.exponentialRampToValueAtTime(Math.max(endFreq, 1), t + duration);
    amp.gain.setValueAtTime(gain, t);
    amp.gain.exponentialRampToValueAtTime(0.001, t + duration);
    osc.connect(amp).connect(this.master);
    osc.start(t);
    osc.stop(t + duration + 0.02);
  }

  burst(duration, { gain = 0.3, filter = 2000, q = 1, delay = 0 } = {}) {
    const t = this.ctx.currentTime + delay;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noise;
    src.loop = true;
    const band = this.ctx.createBiquadFilter();
    band.type = 'bandpass';
    band.frequency.value = filter;
    band.Q.value = q;
    const amp = this.ctx.createGain();
    amp.gain.setValueAtTime(gain, t);
    amp.gain.exponentialRampToValueAtTime(0.001, t + duration);
    src.connect(band).connect(amp).connect(this.master);
    src.start(t);
    src.stop(t + duration + 0.02);
  }

  play(name, strength = 1) {
    if (!this.ctx || this.muted) return;
    const s = clamp(strength, 0.2, 1);
    switch (name) {
      case 'hit':
        this.burst(0.06, { gain: 0.5 * s, filter: 2600, q: 0.8 });
        this.tone(520, 0.08, { type: 'triangle', gain: 0.35 * s, endFreq: 260 });
        break;
      case 'perfect':
        this.burst(0.08, { gain: 0.6, filter: 3200, q: 0.7 });
        this.tone(880, 0.12, { type: 'square', gain: 0.12, endFreq: 1320 });
        this.tone(1320, 0.18, { type: 'sine', gain: 0.18, delay: 0.05 });
        break;
      case 'smash':
        this.burst(0.14, { gain: 0.85, filter: 1600, q: 0.6 });
        this.tone(150, 0.3, { type: 'sine', gain: 0.55, endFreq: 45 });
        this.tone(1760, 0.1, { type: 'square', gain: 0.08, endFreq: 880 });
        break;
      case 'cheer':
        // Layered crowd noise that swells and fades.
        [0, 0.08, 0.18, 0.3, 0.45].forEach((delay, i) => {
          this.burst(1.1 - i * 0.12, { gain: 0.16, filter: 900 + i * 260, q: 0.5, delay });
        });
        break;
      case 'bounce':
        this.tone(190, 0.07, { type: 'sine', gain: 0.3 * s, endFreq: 90 });
        break;
      case 'net':
        this.burst(0.18, { gain: 0.4, filter: 400, q: 0.6 });
        break;
      case 'fault':
        this.tone(220, 0.22, { type: 'sawtooth', gain: 0.12, endFreq: 160 });
        break;
      case 'point':
        this.tone(660, 0.12, { type: 'triangle', gain: 0.25 });
        this.tone(990, 0.2, { type: 'triangle', gain: 0.25, delay: 0.1 });
        break;
      case 'lose':
        this.tone(440, 0.16, { type: 'triangle', gain: 0.22 });
        this.tone(330, 0.26, { type: 'triangle', gain: 0.22, delay: 0.12 });
        break;
      case 'win':
        [523, 659, 784, 1047].forEach((f, i) => this.tone(f, 0.22, { type: 'triangle', gain: 0.25, delay: i * 0.11 }));
        break;
      case 'click':
        this.tone(700, 0.05, { type: 'sine', gain: 0.15 });
        break;
      case 'toss':
        this.tone(300, 0.08, { type: 'sine', gain: 0.08, endFreq: 500 });
        break;
      default:
        break;
    }
  }
}
