// Mixer: synth worklet -> compressor, with a room send through an impulse response computed from the map's dimensions.
export class Audio {
  constructor() { this.ready = false; this.vol = .8; this.persp = 'onboard'; this.lastHit = 0; this.beepT = 0; }
  async start() {
    if (this.ctx) { this.ctx.resume(); return; } const c = this.ctx = new AudioContext({ latencyHint: 'interactive' }); await c.audioWorklet.addModule(new URL('./synth-worklet.js', import.meta.url)); this.node = new AudioWorkletNode(c, 'fpv-synth', { numberOfInputs: 0, outputChannelCount: [2] }); this.master = c.createGain(); this.master.gain.value = this.vol; this.comp = c.createDynamicsCompressor(); this.comp.threshold.value = -16; this.comp.ratio.value = 3.2; this.comp.attack.value = .004; this.comp.release.value = .16;
    this.conv = c.createConvolver(); this.conv.normalize = true; this.send = c.createGain(); this.send.gain.value = .2; this.an = c.createAnalyser(); this.an.fftSize = 8192; this.node.connect(this.comp); this.node.connect(this.send); this.send.connect(this.conv); this.conv.connect(this.comp); this.comp.connect(this.master); this.master.connect(this.an); this.an.connect(c.destination); this.ready = true; this.setRoom(this.room || 'hall');
  }
  setRoom(k) { this.room = k; if (!this.ready) return; this.conv.buffer = this.ir(k); this.hall = k === 'hall'; }
  ir(k) { // image-source early reflections + frequency-dependent diffuse tail
    const c = this.ctx, sr = c.sampleRate, T = k === 'hall' ? 2.9 : 1.5, b = c.createBuffer(2, sr * T | 0, sr), dim = k === 'hall' ? [42, 7, 72] : null;
    for (let ch = 0; ch < 2; ch++) { const d = b.getChannelData(ch); if (dim) { for (let x = -3; x <= 3; x++) for (let y = -4; y <= 4; y++) for (let z = -2; z <= 2; z++) { if (!x && !y && !z) continue; const s = [21 + (ch ? .1 : -.1), 1.7, 30], q = [25, 2.2, 38], p = [x, y, z].map((n, i) => (n % 2 ? dim[i] - q[i] : q[i]) + n * dim[i] - s[i]), r = Math.hypot(...p), i = r / 343 * sr | 0; if (i < d.length) d[i] += Math.pow(.86, Math.abs(x) + Math.abs(y) + Math.abs(z)) / r * 7; }
      let lp = 0; for (let i = sr * .03 | 0; i < d.length; i++) { const t = i / sr, k2 = Math.exp(-t * 1.9), a = Math.min(1, .16 + .75 * Math.exp(-t * 2.6)); lp += ((Math.random() * 2 - 1) - lp) * a; d[i] += lp * k2 * .16 * Math.min(1, (t - .03) * 20); } }
      else { for (const [t, g] of [[.045, .5], [.082, .33], [.13, .42], [.21, .25], [.33, .2], [.47, .12], [.66, .08]]) { let lp = 0; const o = (t + ch * .0017) * sr | 0; for (let i = 0; i < 900; i++) { lp += ((Math.random() * 2 - 1) - lp) * .35; d[o + i] += lp * g * Math.exp(-i / 190); } } let lp = 0; for (let i = 0; i < d.length; i++) { const t = i / sr; lp += ((Math.random() * 2 - 1) - lp) * .2; d[i] += lp * .05 * Math.exp(-t * 5); } } } return b;
  }
  setVol(v) { this.vol = v; if (this.master) this.master.gain.setTargetAtTime(v, this.ctx.currentTime, .05); }
  frame(q, samples, o) { if (!this.ready) return; const fpv = this.persp === 'onboard' && o.fpv ? 1 : 0; this.send.gain.setTargetAtTime(this.hall ? (fpv ? .16 : .42) : (fpv ? .10 : .22), this.ctx.currentTime, .1); this.node.port.postMessage({ t: 'f', w: samples, v: { speed: Math.hypot(...q.v), turb: q.turb, load: q.T.map(t => Math.max(0, Math.min(1.4, t / 9))), ok: q.propOk.slice(), fpv, dist: o.dist, dop: fpv ? 1 : o.dop, lq: o.lq, radio: o.analog ? 1 : .25, wind: this.hall ? .10 : .6, hall: this.hall ? 1 : 0, scrape: o.scrape, amp: 0 } }); }
  hit(e) { if (!this.ready) return; const t = this.ctx.currentTime; if (t - this.lastHit < .03) return; this.lastHit = t; this.node.port.postMessage({ t: 'hit', e: Math.min(1.8, .12 + e * .13), f: .8 + Math.random() * .5 }); }
  tone(s) { this.ready && this.node.port.postMessage({ t: 'tone', s }); }
  boot() { this.tone([[523, 0], [659, .16], [784, .32]].map(([f, at]) => ({ f: f * 2, at, d: .13, g: .11 })).concat([{ f: 1047, at: .75, d: .1, g: .1 }, { f: 1568, at: .9, d: .2, g: .1 }])); }
  arm() { this.tone([{ f: 2850, at: 0, d: .09, g: .06 }]); } disarm() { this.tone([{ f: 2850, at: 0, d: .05, g: .05 }, { f: 2850, at: .09, d: .05, g: .05 }]); }
  gate() { this.tone([{ f: 1180, at: 0, d: .06, g: .075 }, { f: 1760, at: .06, d: .10, g: .075 }]); } fail() { this.tone([{ f: 330, at: 0, d: .14, g: .08 }, { f: 262, at: .15, d: .2, g: .08 }]); }
  win() { this.tone([784, 988, 1175, 1568].map((f, i) => ({ f, at: i * .11, d: i === 3 ? .35 : .1, g: .08 }))); } lowbat(t) { if (t - this.beepT > 1.1) { this.beepT = t; this.tone([{ f: 2900, at: 0, d: .16, g: .05 }]); } } count(go) { this.tone([{ f: go ? 1320 : 660, at: 0, d: go ? .45 : .14, g: .08 }]); }
  suspend() { this.ctx?.suspend(); } resume() { this.ctx?.resume(); }
}
