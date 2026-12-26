// Mixer: synth worklet -> compressor, with a room send through an impulse response computed from the map's dimensions.
export class Audio {
  constructor() {
    this.ready = false;
    this.vol = 0.8;
    this.persp = 'onboard';
    this.lastHit = 0;
    this.beepT = 0;
    this.rooms = {}; // impulse responses, computed once
  }
  start() {
    if (this.ready) {
      this.resume();
      return Promise.resolve();
    }
    if (!this.starting)
      this.starting = this.setup().catch((e) => {
        this.starting = null; // the next flight tries again
        this.ctx?.close();
        this.ctx = null;
        throw e;
      });
    return this.starting;
  }
  async setup() {
    const c = (this.ctx = new AudioContext({ latencyHint: 'interactive' }));
    await c.audioWorklet.addModule(new URL('./synth-worklet.js', import.meta.url));
    this.node = new AudioWorkletNode(c, 'fpv-synth', { numberOfInputs: 0, outputChannelCount: [2] });
    this.master = c.createGain();
    this.master.gain.value = this.vol;
    this.comp = c.createDynamicsCompressor();
    this.comp.threshold.value = -16;
    this.comp.ratio.value = 3.2;
    this.comp.attack.value = 0.004;
    this.comp.release.value = 0.16;
    this.conv = c.createConvolver();
    this.conv.normalize = true;
    this.send = c.createGain();
    this.send.gain.value = 0.2;
    this.an = c.createAnalyser();
    this.an.fftSize = 8192;
    this.node.connect(this.comp);
    this.node.connect(this.send);
    this.send.connect(this.conv);
    this.conv.connect(this.comp);
    this.comp.connect(this.master);
    this.master.connect(this.an);
    this.an.connect(c.destination);
    this.ready = true;
    this.setRoom(this.room || 'hall');
  }
  setRoom(k) {
    this.room = k;
    if (!this.ready) return;
    if (!this.rooms[k]) this.rooms[k] = this.ir(k);
    if (this.conv.buffer !== this.rooms[k]) this.conv.buffer = this.rooms[k];
    this.hall = k === 'hall';
  }
  ir(k) {
    // image-source early reflections + frequency-dependent diffuse tail
    const c = this.ctx,
      sr = c.sampleRate,
      T = k === 'hall' ? 2.9 : 1.5,
      b = c.createBuffer(2, (sr * T) | 0, sr),
      dim = k === 'hall' ? [42, 7, 72] : null;
    for (let ch = 0; ch < 2; ch++) {
      const d = b.getChannelData(ch);
      if (dim) {
        for (let x = -3; x <= 3; x++)
          for (let y = -4; y <= 4; y++)
            for (let z = -2; z <= 2; z++) {
              if (!x && !y && !z) continue;
              const s = [21 + (ch ? 0.1 : -0.1), 1.7, 30],
                q = [25, 2.2, 38],
                p = [x, y, z].map((n, i) => (n % 2 ? dim[i] - q[i] : q[i]) + n * dim[i] - s[i]),
                r = Math.hypot(...p),
                i = ((r / 343) * sr) | 0;
              if (i < d.length) d[i] += (Math.pow(0.86, Math.abs(x) + Math.abs(y) + Math.abs(z)) / r) * 7;
            }
        let lp = 0;
        for (let i = (sr * 0.03) | 0; i < d.length; i++) {
          const t = i / sr,
            k2 = Math.exp(-t * 1.9),
            a = Math.min(1, 0.16 + 0.75 * Math.exp(-t * 2.6));
          lp += (Math.random() * 2 - 1 - lp) * a;
          d[i] += lp * k2 * 0.16 * Math.min(1, (t - 0.03) * 20);
        }
      } else {
        for (const [t, g] of [
          [0.045, 0.5],
          [0.082, 0.33],
          [0.13, 0.42],
          [0.21, 0.25],
          [0.33, 0.2],
          [0.47, 0.12],
          [0.66, 0.08],
        ]) {
          let lp = 0;
          const o = ((t + ch * 0.0017) * sr) | 0;
          for (let i = 0; i < 900; i++) {
            lp += (Math.random() * 2 - 1 - lp) * 0.35;
            d[o + i] += lp * g * Math.exp(-i / 190);
          }
        }
        let lp = 0;
        for (let i = 0; i < d.length; i++) {
          const t = i / sr;
          lp += (Math.random() * 2 - 1 - lp) * 0.2;
          d[i] += lp * 0.05 * Math.exp(-t * 5);
        }
      }
    }
    return b;
  }
  setVol(v) {
    this.vol = v;
    if (this.ready) this.master.gain.setTargetAtTime(v, this.ctx.currentTime, 0.05);
  }
  frame(q, samples, dt, o) {
    if (!this.ready) return;
    const fpv = this.persp === 'onboard' && o.fpv ? 1 : 0,
      send = this.hall ? (fpv ? 0.16 : 0.42) : fpv ? 0.1 : 0.22;
    if (send !== this.sendGain) {
      this.sendGain = send;
      this.send.gain.setTargetAtTime(send, this.ctx.currentTime, 0.1);
    }
    const w = Float32Array.from(samples);
    this.node.port.postMessage(
      {
        t: 'f',
        w,
        d: Math.max(0.002, Math.min(0.05, dt)),
        v: {
          speed: Math.hypot(...q.v),
          turb: q.turb,
          load: q.T.map((t) => Math.max(0, Math.min(1.4, t / 9))),
          ok: q.propOk.slice(),
          fpv,
          dist: o.dist,
          dop: fpv ? 1 : o.dop,
          lq: o.lq,
          radio: o.analog ? 1 : 0.25,
          wind: this.hall ? 0.1 : 0.6,
          hall: this.hall ? 1 : 0,
          scrape: o.scrape,
        },
      },
      [w.buffer],
    );
  }
  hit(e) {
    if (!this.ready) return;
    const t = this.ctx.currentTime;
    if (t - this.lastHit < 0.03) return;
    this.lastHit = t;
    this.node.port.postMessage({ t: 'hit', e: Math.min(1.8, 0.12 + e * 0.13), f: 0.8 + Math.random() * 0.5 });
  }
  tone(s) {
    this.ready && this.node.port.postMessage({ t: 'tone', s });
  }
  boot() {
    this.tone(
      [
        [523, 0],
        [659, 0.16],
        [784, 0.32],
      ]
        .map(([f, at]) => ({ f: f * 2, at, d: 0.13, g: 0.11 }))
        .concat([
          { f: 1047, at: 0.75, d: 0.1, g: 0.1 },
          { f: 1568, at: 0.9, d: 0.2, g: 0.1 },
        ]),
    );
  }
  arm() {
    this.tone([{ f: 2850, at: 0, d: 0.09, g: 0.06 }]);
  }
  disarm() {
    this.tone([
      { f: 2850, at: 0, d: 0.05, g: 0.05 },
      { f: 2850, at: 0.09, d: 0.05, g: 0.05 },
    ]);
  }
  gate() {
    this.tone([
      { f: 1180, at: 0, d: 0.06, g: 0.075 },
      { f: 1760, at: 0.06, d: 0.1, g: 0.075 },
    ]);
  }
  fail() {
    this.tone([
      { f: 330, at: 0, d: 0.14, g: 0.08 },
      { f: 262, at: 0.15, d: 0.2, g: 0.08 },
    ]);
  }
  win() {
    this.tone([784, 988, 1175, 1568].map((f, i) => ({ f, at: i * 0.11, d: i === 3 ? 0.35 : 0.1, g: 0.08 })));
  }
  lowbat(t) {
    if (t - this.beepT > 1.1) {
      this.beepT = t;
      this.tone([{ f: 2900, at: 0, d: 0.16, g: 0.05 }]);
    }
  }
  suspend() {
    this.ctx?.suspend();
  }
  resume() {
    this.ctx?.resume();
  }
}
