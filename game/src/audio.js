// Jakarta Night Cup — all sound is synthesized with WebAudio, no audio files.
// One job: whistle, kick, crowd roar and UI clicks.

export class SoundBank {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.roarGain = null;
  }

  ensure() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return false;
      this.ctx = new AC();
    }
    if (this.ctx.state === 'suspended') {
      try { const p = this.ctx.resume(); if (p && p.catch) p.catch(() => {}); } catch { /* suspended until a gesture */ }
    }
    return true;
  }

  tone(freq, dur, type, vol, when = 0, slideTo = null) {
    if (this.muted || !this.ensure()) return;
    const t0 = this.ctx.currentTime + when;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
    gain.gain.setValueAtTime(vol, t0);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(gain).connect(this.ctx.destination);
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
  }

  // Two-blast referee whistle.
  whistle(long = false) {
    this.tone(2350, 0.16, 'square', 0.10);
    this.tone(2350, long ? 0.55 : 0.16, 'square', 0.10, 0.22);
    this.tone(2450, 0.1, 'square', 0.05, 0.02);
  }

  // Ball kick: low thump, harder when the power is higher.
  kick(power = 0.5) {
    this.tone(150 + power * 60, 0.09, 'sine', 0.22 + power * 0.18, 0, 55);
    this.tone(320, 0.05, 'triangle', 0.10);
  }

  // Crowd roar: filtered noise swelling up and fading over ~2.5 s.
  roar() {
    if (this.muted || !this.ensure()) return;
    const dur = 2.6;
    const len = Math.floor(this.ctx.sampleRate * dur);
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 900;
    filter.Q.value = 0.6;
    const gain = this.ctx.createGain();
    const t0 = this.ctx.currentTime;
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.exponentialRampToValueAtTime(0.30, t0 + 0.25);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(filter).connect(gain).connect(this.ctx.destination);
    src.start(t0);
  }

  // Short save "ooh": the crowd gasps when the keeper parries.
  gasp() {
    this.tone(620, 0.35, 'sine', 0.07, 0, 420);
    this.tone(930, 0.3, 'sine', 0.04, 0.05, 620);
  }

  click() {
    this.tone(880, 0.06, 'triangle', 0.12);
  }

  // Low murmur bed that loops quietly during play (started once, kept low).
  startMurmur() {
    if (this.muted || !this.ensure() || this.roarGain) return;
    const len = this.ctx.sampleRate * 2;
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * 0.5;
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 420;
    this.roarGain = this.ctx.createGain();
    this.roarGain.gain.value = 0.028;
    src.connect(filter).connect(this.roarGain).connect(this.ctx.destination);
    src.start();
  }

  setMuted(m) {
    this.muted = m;
    if (this.roarGain) this.roarGain.gain.value = m ? 0 : 0.028;
  }
}
