'use strict';
// ---------------------------------------------------------------------------
// Procedural audio (WebAudio). Every sound is synthesized at runtime.
// ---------------------------------------------------------------------------
const SFX = {
  ctx: null, master: null, muffle: null, dry: null, reverbSend: null, noise: null,
  voices: 0, volume: 0.8, lastImpact: 0, impactCount: 0,

  init() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = this.ctx = new AC();
    this.master = ctx.createGain(); this.master.gain.value = this.volume;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14; comp.knee.value = 12; comp.ratio.value = 6; comp.attack.value = 0.003; comp.release.value = 0.25;
    this.muffle = ctx.createBiquadFilter(); this.muffle.type = 'lowpass'; this.muffle.frequency.value = 20000;
    this.master.connect(this.muffle); this.muffle.connect(comp); comp.connect(ctx.destination);
    // reverb (lab hall)
    const conv = ctx.createConvolver();
    const len = Math.floor(ctx.sampleRate * 2.4);
    const ir = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = ir.getChannelData(ch);
      for (let i = 0; i < len; i++) { const t = i / len; d[i] = (Math.random() * 2 - 1) * Math.pow(1 - t, 3.2) * (i < 200 ? i / 200 : 1); }
    }
    conv.buffer = ir;
    this.reverbSend = ctx.createGain(); this.reverbSend.gain.value = 0.22;
    this.reverbSend.connect(conv); conv.connect(this.master);
    // noise buffer
    const nlen = ctx.sampleRate * 2;
    this.noise = ctx.createBuffer(1, nlen, ctx.sampleRate);
    const nd = this.noise.getChannelData(0);
    for (let i = 0; i < nlen; i++) nd[i] = Math.random() * 2 - 1;
  },
  setVolume(v) { this.volume = v; if (this.master) this.master.gain.value = v; },

  updateListener(cam) {
    if (!this.ctx) return;
    const L = this.ctx.listener, p = cam.getWorldPosition(new V3()), f = cam.getWorldDirection(new V3());
    const t = this.ctx.currentTime;
    if (L.positionX) {
      L.positionX.setValueAtTime(p.x, t); L.positionY.setValueAtTime(p.y, t); L.positionZ.setValueAtTime(p.z, t);
      L.forwardX.setValueAtTime(f.x, t); L.forwardY.setValueAtTime(f.y, t); L.forwardZ.setValueAtTime(f.z, t);
      L.upX.setValueAtTime(0, t); L.upY.setValueAtTime(1, t); L.upZ.setValueAtTime(0, t);
    } else { L.setPosition(p.x, p.y, p.z); L.setOrientation(f.x, f.y, f.z, 0, 1, 0); }
  },

  // output node for a sound: optional 3D panner, with reverb send
  out(pos, gain, reverb) {
    const ctx = this.ctx;
    const g = ctx.createGain(); g.gain.value = gain;
    let head = g;
    if (pos) {
      const p = ctx.createPanner();
      p.panningModel = 'equalpower'; p.distanceModel = 'inverse'; p.refDistance = 3; p.rolloffFactor = 1.1; p.maxDistance = 300;
      if (p.positionX) { p.positionX.value = pos.x; p.positionY.value = pos.y; p.positionZ.value = pos.z; } else p.setPosition(pos.x, pos.y, pos.z);
      g.connect(p); head = p;
    }
    head.connect(this.master);
    if (reverb !== 0) { const s = ctx.createGain(); s.gain.value = reverb === undefined ? 1 : reverb; head.connect(s); s.connect(this.reverbSend); }
    return g;
  },
  ok(priority) {
    if (!this.ctx || this.ctx.state !== 'running') return false;
    if (this.voices > 40 && !priority) return false;
    return true;
  },
  track(node, dur) { this.voices++; setTimeout(() => { this.voices--; }, (dur + 0.1) * 1000); },

  noiseSrc(rate) { const s = this.ctx.createBufferSource(); s.buffer = this.noise; s.loop = true; s.playbackRate.value = rate || 1; s.loopStart = Math.random(); return s; },

  // generic filtered noise burst
  burst(o) {
    const ctx = this.ctx, t = ctx.currentTime + (o.delay || 0);
    const src = this.noiseSrc(o.rate);
    const f = ctx.createBiquadFilter(); f.type = o.type || 'lowpass'; f.frequency.setValueAtTime(o.freq || 1000, t); f.Q.value = o.Q || 0.7;
    if (o.freqEnd) f.frequency.exponentialRampToValueAtTime(o.freqEnd, t + o.dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(o.gain || 0.5, t + (o.attack || 0.003));
    g.gain.exponentialRampToValueAtTime(0.0001, t + o.dur);
    src.connect(f); f.connect(g); g.connect(o.dest);
    src.start(t, Math.random() * 1.5); src.stop(t + o.dur + 0.05);
  },
  tone(o) {
    const ctx = this.ctx, t = ctx.currentTime + (o.delay || 0);
    const osc = ctx.createOscillator(); osc.type = o.wave || 'sine';
    osc.frequency.setValueAtTime(o.freq, t);
    if (o.freqEnd) osc.frequency.exponentialRampToValueAtTime(o.freqEnd, t + o.dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(o.gain || 0.3, t + (o.attack || 0.004));
    g.gain.exponentialRampToValueAtTime(0.0001, t + o.dur);
    osc.connect(g); g.connect(o.dest);
    osc.start(t); osc.stop(t + o.dur + 0.05);
  },

  // ---------------------------------------------------------------- sounds
  shot(kind, pos) {
    if (!this.ok(true)) return;
    const d = this.out(pos, kind === 'shotgun' ? 1.0 : kind === 'rifle' ? 0.85 : 0.75, 1.4);
    const k = kind === 'pistol' ? 1 : kind === 'rifle' ? 1.25 : 0.8;
    this.burst({ dest: d, type: 'highpass', freq: 2500, dur: 0.06, gain: 0.9 });
    this.burst({ dest: d, type: 'bandpass', freq: 1400 * k, freqEnd: 300, Q: 0.6, dur: kind === 'shotgun' ? 0.45 : 0.3, gain: 1.0 });
    this.tone({ dest: d, freq: kind === 'shotgun' ? 110 : 150, freqEnd: 40, dur: 0.18, gain: 0.9 });
    this.track(d, 0.5);
  },
  // head destroyed: wet burst, bone crack, fragments landing
  gore(pos) {
    if (!this.ok(true)) return;
    const d = this.out(pos, 1.0, 0.9);
    this.burst({ dest: d, type: 'lowpass', freq: 950, freqEnd: 170, dur: 0.38, gain: 0.95 });
    this.burst({ dest: d, type: 'bandpass', freq: 2600, Q: 1.4, dur: 0.06, gain: 0.55 });
    this.tone({ dest: d, freq: 82, freqEnd: 30, dur: 0.24, gain: 0.85 });
    for (let i = 0; i < 6; i++) this.burst({ dest: d, type: 'lowpass', freq: rand(350, 900), dur: rand(0.04, 0.08), gain: rand(0.12, 0.28), delay: rand(0.28, 1.0) });
    this.track(d, 1.2);
  },
  // a wet piece lands
  splat(pos, v) {
    if (!this.ok()) return; const now = performance.now(); if (now - (this.lastSplat || 0) < 28) return; this.lastSplat = now;
    const d = this.out(pos, 0.2 + v * 0.6, 0.35);
    this.burst({ dest: d, type: 'lowpass', freq: rand(500, 1100), freqEnd: rand(140, 260), dur: rand(0.07, 0.13), gain: 0.75 });
    this.burst({ dest: d, type: 'bandpass', freq: rand(1500, 2800), Q: 1.1, dur: 0.035, gain: 0.3 });
    this.track(d, 0.2);
  },
  // the sword through the air
  blade(pos, heavy) {
    if (!this.ok(true)) return; const d = this.out(pos, heavy ? 0.6 : 0.42, 0.3), l = heavy ? 0.3 : 0.2;
    this.burst({ dest: d, type: 'bandpass', freq: 500, freqEnd: heavy ? 2300 : 3200, Q: 2.4, dur: l, gain: 0.7, attack: l * 0.45 });
    this.tone({ dest: d, wave: 'sine', freq: 3900, freqEnd: 3300, dur: l * 2.2, gain: 0.018, attack: 0.03 });
    this.track(d, 0.5);
  },
  // the sword through a body: a short hiss, wet tissue and, for anything thicker than a finger, bone
  slice(pos, big) {
    if (!this.ok(true)) return; const d = this.out(pos, 0.9, 0.6);
    this.burst({ dest: d, type: 'highpass', freq: 3800, dur: 0.05, gain: 0.45 });
    this.burst({ dest: d, type: 'lowpass', freq: 1500, freqEnd: 260, dur: big ? 0.26 : 0.13, gain: 0.8, delay: 0.012 });
    if (big) { this.burst({ dest: d, type: 'bandpass', freq: 1900, Q: 2.5, dur: 0.045, gain: 0.6, delay: 0.02 }); this.tone({ dest: d, freq: 130, freqEnd: 48, dur: 0.15, gain: 0.6, delay: 0.015 }); }
    this.track(d, 0.4);
  },
  clang(pos, surface) {
    if (!this.ok(true)) return; const d = this.out(pos, 0.55, 1), m = surface === 'metal';
    for (const f of [2350, 3720, 5480]) this.tone({ dest: d, wave: 'sine', freq: f * rand(0.97, 1.03), dur: m ? 0.8 : 0.35, gain: 0.11 });
    this.burst({ dest: d, type: 'highpass', freq: 3000, dur: 0.06, gain: 0.6 }); this.track(d, 0.9);
  },
  scream(pos, pitch, strong) {
    if (!this.ok(true)) return;
    const ctx = this.ctx, t = ctx.currentTime, L = strong ? rand(0.9, 1.3) : 0.45, d = this.out(pos, strong ? 0.6 : 0.4, 0.8), p = pitch * (strong ? 2.6 : 1.8) * rand(0.93, 1.07);
    const osc = ctx.createOscillator(); osc.type = 'sawtooth'; osc.frequency.setValueAtTime(p * 0.75, t); osc.frequency.linearRampToValueAtTime(p * 1.12, t + L * 0.18); osc.frequency.linearRampToValueAtTime(p, t + L * 0.6); osc.frequency.exponentialRampToValueAtTime(p * 0.55, t + L);
    const lfo = ctx.createOscillator(), lg = ctx.createGain(); lfo.frequency.value = rand(22, 31); lg.gain.value = p * 0.035; lfo.connect(lg); lg.connect(osc.frequency);
    const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.8, t + 0.05); g.gain.setValueAtTime(0.75, t + L * 0.6); g.gain.exponentialRampToValueAtTime(0.0001, t + L);
    for (const [f, q, a] of [[950, 4, 1], [1500, 6, 0.7], [2900, 8, 0.35]]) { const b = ctx.createBiquadFilter(), bg = ctx.createGain(); b.type = 'bandpass'; b.frequency.value = f * rand(0.94, 1.06); b.Q.value = q; bg.gain.value = a; osc.connect(b); b.connect(bg); bg.connect(g); }
    const br = this.noiseSrc(1), bf = ctx.createBiquadFilter(), bgn = ctx.createGain(); bf.type = 'bandpass'; bf.frequency.value = 2400; bf.Q.value = 0.8; bgn.gain.value = 0.09; br.connect(bf); bf.connect(bgn); bgn.connect(g); g.connect(d);
    osc.start(t); lfo.start(t); br.start(t); osc.stop(t + L + 0.05); lfo.stop(t + L + 0.05); br.stop(t + L + 0.05); this.track(d, L);
  },
  dryFire() { if (!this.ok()) return; const d = this.out(null, 0.25, 0); this.tone({ dest: d, wave: 'square', freq: 1800, dur: 0.03, gain: 0.2 }); },
  explosion(pos, power) {
    if (!this.ok(true)) return;
    const d = this.out(pos, 1.4 * (power || 1), 1.6);
    this.burst({ dest: d, type: 'lowpass', freq: 3000, freqEnd: 120, dur: 1.9, gain: 1.0, attack: 0.002 });
    this.burst({ dest: d, type: 'highpass', freq: 1800, dur: 0.12, gain: 0.8 });
    this.tone({ dest: d, freq: 75, freqEnd: 24, dur: 1.4, gain: 1.0 });
    for (let i = 0; i < 6; i++) this.burst({ dest: d, type: 'bandpass', freq: rand(800, 3000), Q: 4, dur: 0.05, gain: 0.25, delay: rand(0.05, 0.6) });
    this.track(d, 2);
  },
  muffleEar(amount) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const f = this.muffle.frequency;
    f.cancelScheduledValues(t); f.setValueAtTime(lerp(20000, 450, amount), t); f.exponentialRampToValueAtTime(20000, t + 1.2 + amount * 2.5);
    if (amount > 0.5) { const d = this.out(null, 0.05 * amount, 0); this.tone({ dest: d, freq: 3700, dur: 2.5 * amount, gain: 0.08, attack: 0.05 }); }
  },
  impact(pos, intensity, material) {
    if (!this.ok()) return;
    const now = performance.now();
    if (now - this.lastImpact < 12) return;
    this.lastImpact = now;
    const v = clamp(intensity, 0.05, 1);
    const d = this.out(pos, 0.25 + v * 0.75, 0.8);
    switch (material) {
      case 'metal':
        this.burst({ dest: d, type: 'bandpass', freq: rand(1800, 3200), Q: 10, dur: 0.35, gain: 0.5 * v });
        this.tone({ dest: d, wave: 'triangle', freq: rand(380, 900), dur: 0.5, gain: 0.22 * v });
        this.tone({ dest: d, freq: 110, freqEnd: 60, dur: 0.12, gain: 0.5 * v });
        break;
      case 'wood':
        this.burst({ dest: d, type: 'bandpass', freq: rand(500, 900), Q: 2.5, dur: 0.12, gain: 0.7 * v });
        this.tone({ dest: d, freq: rand(150, 220), freqEnd: 90, dur: 0.1, gain: 0.5 * v });
        break;
      case 'body':
        this.burst({ dest: d, type: 'lowpass', freq: 380, dur: 0.14, gain: 0.8 * v });
        this.tone({ dest: d, freq: 95, freqEnd: 55, dur: 0.14, gain: 0.7 * v });
        break;
      case 'rubber':
        this.tone({ dest: d, freq: rand(200, 260), freqEnd: 110, dur: 0.16, gain: 0.45 * v });
        this.burst({ dest: d, type: 'lowpass', freq: 600, dur: 0.05, gain: 0.3 * v });
        break;
      case 'cardboard':
        this.burst({ dest: d, type: 'bandpass', freq: 400, Q: 1.2, dur: 0.1, gain: 0.6 * v });
        break;
      case 'glass':
        this.burst({ dest: d, type: 'highpass', freq: 4000, dur: 0.2, gain: 0.5 * v });
        this.tone({ dest: d, freq: rand(2000, 3000), dur: 0.3, gain: 0.1 * v });
        break;
      default:
        this.burst({ dest: d, type: 'lowpass', freq: 1300, dur: 0.1, gain: 0.6 * v });
        this.tone({ dest: d, freq: 85, freqEnd: 45, dur: 0.12, gain: 0.5 * v });
    }
    this.track(d, 0.5);
  },
  punch(pos, strong) {
    if (!this.ok(true)) return;
    const d = this.out(pos, strong ? 1 : 0.8, 0.6);
    this.burst({ dest: d, type: 'lowpass', freq: 700, dur: 0.12, gain: 0.9 });
    this.burst({ dest: d, type: 'highpass', freq: 2500, dur: 0.03, gain: 0.4 });
    this.tone({ dest: d, freq: strong ? 90 : 120, freqEnd: 45, dur: 0.16, gain: 0.9 });
    this.track(d, 0.3);
  },
  whoosh(pos, dur, gain) {
    if (!this.ok()) return;
    const d = this.out(pos, gain || 0.4, 0.3);
    this.burst({ dest: d, type: 'bandpass', freq: 300, freqEnd: 1600, Q: 1.5, dur: dur || 0.2, gain: 0.6, attack: (dur || 0.2) * 0.5 });
    this.track(d, dur || 0.2);
  },
  footstep(pos, run) {
    if (!this.ok()) return;
    const d = this.out(pos, run ? 0.22 : 0.14, 0.3);
    this.burst({ dest: d, type: 'lowpass', freq: rand(350, 600), dur: 0.08, gain: 0.7 });
    this.burst({ dest: d, type: 'highpass', freq: 3000, dur: 0.02, gain: 0.15 });
    this.track(d, 0.1);
  },
  grunt(pos, pitch, intensity) {
    if (!this.ok()) return;
    const ctx = this.ctx, t = ctx.currentTime;
    const d = this.out(pos, 0.35 * (intensity || 1), 0.5);
    const osc = ctx.createOscillator(); osc.type = 'sawtooth';
    const p = pitch * rand(0.9, 1.1);
    osc.frequency.setValueAtTime(p * 1.15, t); osc.frequency.exponentialRampToValueAtTime(p * 0.8, t + 0.28);
    const f1 = ctx.createBiquadFilter(); f1.type = 'bandpass'; f1.frequency.value = rand(550, 700); f1.Q.value = 5;
    const f2 = ctx.createBiquadFilter(); f2.type = 'bandpass'; f2.frequency.value = rand(1000, 1250); f2.Q.value = 7;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.9, t + 0.03); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.3);
    osc.connect(f1); osc.connect(f2); f1.connect(g); f2.connect(g); g.connect(d);
    osc.start(t); osc.stop(t + 0.35);
    this.track(d, 0.35);
  },
  zap(pos) {
    if (!this.ok(true)) return;
    const d = this.out(pos, 0.6, 0.5);
    this.tone({ dest: d, wave: 'sawtooth', freq: 900, freqEnd: 120, dur: 0.22, gain: 0.35 });
    this.burst({ dest: d, type: 'highpass', freq: 3500, dur: 0.15, gain: 0.5 });
    this.track(d, 0.3);
  },
  click(freq) {
    if (!this.ok()) return;
    const d = this.out(null, 0.18, 0);
    this.tone({ dest: d, wave: 'square', freq: freq || 1200, dur: 0.04, gain: 0.25 });
    this.track(d, 0.05);
  },
  beep(pos, freq, dur) {
    if (!this.ok()) return;
    const d = this.out(pos, 0.3, 0.2);
    this.tone({ dest: d, wave: 'square', freq: freq || 1600, dur: dur || 0.07, gain: 0.25 });
    this.track(d, dur || 0.07);
  },
  pop(pos) {
    if (!this.ok()) return;
    const d = this.out(pos, 0.7, 0.6);
    this.burst({ dest: d, type: 'highpass', freq: 1200, dur: 0.07, gain: 1 });
    this.tone({ dest: d, freq: 300, freqEnd: 80, dur: 0.06, gain: 0.4 });
    this.track(d, 0.1);
  },
  machine(pos) {
    if (!this.ok()) return;
    const d = this.out(pos, 0.6, 0.6);
    this.burst({ dest: d, type: 'lowpass', freq: 400, dur: 0.5, gain: 0.8, attack: 0.05 });
    this.tone({ dest: d, wave: 'sawtooth', freq: 60, freqEnd: 120, dur: 0.5, gain: 0.25 });
    this.track(d, 0.5);
  },
  thunk(pos) {
    if (!this.ok()) return;
    const d = this.out(pos, 0.5, 0.4);
    this.tone({ dest: d, wave: 'square', freq: 220, freqEnd: 90, dur: 0.08, gain: 0.3 });
    this.burst({ dest: d, type: 'bandpass', freq: 900, Q: 3, dur: 0.06, gain: 0.5 });
    this.track(d, 0.1);
  },
};
