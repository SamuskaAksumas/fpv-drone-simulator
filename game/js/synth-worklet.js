// Per-blade granular propeller synthesis. Every blade passage emits a pressure grain whose size and level vary; motors, ESC, broadband and wash are layered.
const SR = sampleRate,
  TAU = 6.283185307,
  N = 2048, // samples in one rotor revolution table
  CTRL = 16; // slow values are updated every 16 samples
const rnd = () => Math.random() * 2 - 1;
// loudness of the hiss while a blade passes, over one blade passage
const PASS = Float32Array.from({ length: 257 }, (_, i) => Math.exp(-Math.pow((i / 256 - 0.5) * 3.2, 2)));
class SVF {
  // band-pass of a state variable filter; tune() before run()
  constructor(f, q) {
    this.a = 0;
    this.b = 0;
    this.q = q;
    this.tune(f);
  }
  tune(f) {
    this.g = Math.min(0.95, 2 * Math.sin((Math.PI * Math.min(f, SR * 0.23)) / SR));
  }
  run(x) {
    this.a += this.g * this.b;
    this.b += this.g * (x - this.a - this.q * this.b);
    return this.b;
  }
}
class Rotor {
  constructor() {
    this.tabs = [10, 20, 40].map((mx) => {
      const t = new Float32Array(N + 1);
      const off = [0, 0.0035 * rnd(), 0.0035 * rnd()],
        g = [1, 0.965 + 0.05 * Math.random(), 0.97 + 0.05 * Math.random()];
      for (let h = 1; h <= mx * 3; h++) {
        let re = 0,
          im = 0;
        for (let b = 0; b < 3; b++) {
          const p = TAU * h * (b / 3 + off[b]);
          re += g[b] * Math.cos(p);
          im += g[b] * Math.sin(p);
        }
        const f = h / 3,
          a = Math.exp(-Math.pow(f, 0.72) * 0.78) * (h < 3 ? 0.34 : 1);
        const s = (h * 2.4) % TAU;
        for (let n = 0; n < N; n++)
          t[n] += (a / 3) * (re * Math.cos((TAU * h * n) / N + s) + im * Math.sin((TAU * h * n) / N + s));
      }
      t[N] = t[0];
      return t;
    });
    this.reset();
  }
  reset() {
    this.ph = Math.random();
    this.w = 0; // rad/s now
    this.tw = 0; // and from the flight model
    this.e1 = 0;
    this.e2 = 0;
    this.amp = [1, 1, 1];
    this.k = -1;
    this.n1 = new SVF(1500, 0.9);
    this.n2 = new SVF(260, 0.7);
    this.lv = 0;
    this.control();
  }
  control() {
    const u = this.w / 3300,
      rev = this.w / TAU,
      top = SR * 0.45;
    this.rev = rev / SR;
    this.lev = Math.pow(u, 2.1);
    this.sq = Math.sqrt(u);
    this.n1.tune(1500 + 4600 * u);
    this.n2.tune(260 + 520 * u);
    this.t = this.tabs[rev * 120 < top ? 2 : rev * 60 < top ? 1 : 0]; // fewer harmonics at high speed, no aliasing
    this.e2on = rev * 42 < top ? 1 : 0;
  }
  run(load, turb, ok) {
    this.ph += this.rev;
    if (this.ph >= 1) this.ph -= 1;
    const b3 = this.ph * 3,
      kb = b3 | 0;
    if (kb !== this.k) {
      this.k = kb;
      this.amp[kb] = 1 + rnd() * (0.05 + turb * 0.55);
    }
    const x = this.ph * N,
      xi = x | 0,
      fr = x - xi,
      t = this.t,
      s = t[xi] * (1 - fr) + t[xi + 1] * fr;
    this.lv += (this.amp[kb] - this.lv) * 0.004;
    const wh = rnd(),
      hiss = this.n1.run(wh) * (0.5 + 0.8 * PASS[((b3 - kb) * 256) | 0]),
      low = this.n2.run(wh) * turb;
    this.e1 += this.rev * 14;
    this.e2 += this.rev * 42;
    if (this.e1 > 1) this.e1 -= 1;
    if (this.e2 > 1) this.e2 -= 1;
    const e = Math.sin(TAU * this.e1),
      whine =
        e * 0.022 * (0.35 + load) +
        (this.e2on ? Math.sin(TAU * this.e2 + 0.8 * e) * 0.013 * (0.3 + load) : 0),
      im = ok < 1 ? (1 - ok) * Math.sin(TAU * this.ph) * 0.9 : 0;
    return (
      (s * 1.05 * this.lv * (0.75 + load * 0.55) +
        im +
        hiss * (0.13 + 0.15 * load + turb * 0.22) +
        low * 1.5) *
        this.lev +
      whine * this.sq
    );
  }
}
const sum = (a) => a.reduce((x, y) => x + y, 0),
  usable = ({ w, d, v }) =>
    Number.isFinite(sum(w) + sum(v.load) + sum(v.ok) + SMOOTH.reduce((x, k) => x + v[k], 0) + 1 / d);
const SMOOTH = ['speed', 'turb', 'fpv', 'dist', 'dop', 'lq', 'radio', 'wind', 'scrape'];
class Synth extends AudioWorkletProcessor {
  constructor() {
    super();
    this.v = {
      speed: 0,
      turb: 0,
      load: [0, 0, 0, 0],
      ok: [1, 1, 1, 1],
      fpv: 1,
      dist: 1,
      dop: 1,
      lq: 1,
      radio: 0,
      wind: 0,
      hall: 1,
      scrape: 0,
    };
    this.r = [0, 1, 2, 3].map(() => new Rotor());
    this.clear();
    this.port.onmessage = ({ data: d }) => {
      if (d.t === 'f') {
        // w: motor speeds, four per sub-step; d: seconds they cover
        if (!usable(d)) return;
        this.q.push({ w: d.w, rate: d.w.length / 4 / (d.d * SR) });
        if (this.q.length > 5) this.q.splice(0, this.q.length - 3);
        this.v = d.v;
      } else if (d.t === 'hit') {
        if (this.hits.length < 8)
          this.hits.push({
            e: Math.min(2, d.e),
            n: 0,
            a: new SVF(2350 * d.f, 0.12),
            b: new SVF(820 * d.f, 0.16),
            c: new SVF(175 * d.f, 0.35),
          });
      } else if (d.t === 'tone') this.tones.push(...d.s.map((x) => ({ ...x, n: -x.at * SR })));
    };
  }
  clear() {
    for (const r of this.r) r.reset();
    this.q = [];
    this.cur = null;
    this.t = 0;
    this.s = { ...this.v };
    this.buff = new SVF(90, 0.5);
    this.rush = new SVF(480, 0.8);
    this.wash = new SVF(150, 0.35);
    this.leaves = new SVF(320, 0.4);
    this.scratch = new SVF(3300, 0.25);
    this.hits = [];
    this.tones = [];
    this.lpL = 0;
    this.lpR = 0;
    this.b1 = 0;
    this.bird = null;
    this.scr = 0;
    this.dc = 0;
    this.dcR = 0;
    this.gust = 0;
  }
  process(_, [out]) {
    const L = out[0],
      R = out[1] || L,
      v = this.v,
      s = this.s,
      nS = L.length;
    for (const k of SMOOTH) s[k] += (v[k] - s[k]) * 0.06;
    const tb = Math.min(1, s.turb * 1.3),
      sp = Math.min(1.3, s.speed / 38),
      near = 1 / Math.max(1, s.dist * 0.42),
      gain = s.fpv * 0.52 + (1 - s.fpv) * near * 1.05,
      pan = 0.22 * s.fpv,
      cut = s.fpv > 0.5 ? 9500 : 14000 / (1 + s.dist * 0.055), // distance: air absorption
      a = 1 - Math.exp((-TAU * cut) / SR),
      bad = 1 - s.lq,
      noise = s.radio > 0.01 ? (0.0035 + bad * bad * 0.13) * s.radio : 0;
    this.buff.tune(90 + 230 * sp);
    this.rush.tune(480 + 1300 * sp);
    this.wash.tune(150 + 90 * tb);
    for (let n = 0; n < nS; n++) {
      if ((!this.cur || this.t >= this.cur.w.length / 4) && this.q.length) {
        this.cur = this.q.shift();
        this.t = 0;
      }
      if (this.cur && this.t < this.cur.w.length / 4) {
        const k = (this.t | 0) * 4;
        for (let i = 0; i < 4; i++) this.r[i].tw = this.cur.w[k + i];
        this.t += this.cur.rate * (this.q.length > 2 ? 1.25 : 1); // catch up when the queue grows
      }
      let l = 0,
        r = 0;
      for (let i = 0; i < 4; i++) {
        const m = this.r[i];
        m.w += (m.tw * s.dop - m.w) * 0.012;
        if (m.w < 12) continue;
        if (n % CTRL === 0) m.control();
        const x = m.run(v.load[i], tb, v.ok[i]),
          p = i < 2 ? pan : -pan;
        l += x * (1 - p);
        r += x * (1 + p);
      }
      this.lpL += (l * gain - this.lpL) * a;
      this.lpR += (r * gain - this.lpR) * a;
      l = this.lpL;
      r = this.lpR;
      const wn = rnd();
      this.gust += (rnd() - this.gust) * 0.0006;
      const buff = this.buff.run(wn) * (1 + this.gust * 26),
        rush = this.rush.run(wn),
        wi = (buff + rush * 0.42) * sp * sp * 0.55 * s.fpv,
        pw = this.wash.run(rnd()) * tb * tb * 0.55 * s.fpv;
      l += wi + pw;
      r += wi * 0.86 + pw * 0.9;
      if (s.scrape > 0.01) {
        const z =
          this.scratch.run(rnd()) *
          s.scrape *
          (0.5 + 0.5 * Math.sin(TAU * (this.scr = (this.scr + 430 / SR) % 1))) *
          0.5;
        l += z;
        r += z;
      }
      for (const h of this.hits) {
        const e = h.n / SR,
          x = rnd();
        const y =
          h.a.run(x) * Math.exp(-e * 70) +
          h.b.run(x) * Math.exp(-e * 42) * 1.3 +
          h.c.run(x) * Math.exp(-e * 26) * 2.0 +
          rnd() * Math.exp(-e * 420);
        l += y * h.e * 0.55;
        r += y * h.e * 0.55;
        h.n++;
      }
      for (const t of this.tones) {
        if (t.n >= 0 && t.n < t.d * SR) {
          const e = Math.min(1, t.n / 90, (t.d * SR - t.n) / 160),
            p = (TAU * t.f * t.n) / SR,
            y = (Math.sin(p) + 0.45 * Math.sin(p * 3) + 0.22 * Math.sin(p * 5)) * e * t.g;
          l += y;
          r += y;
        }
        t.n++;
      }
      if (n % CTRL === 0) this.leaves.tune(320 + 1440 * this.gust);
      const am = rnd();
      this.b1 += (am - this.b1) * 0.004;
      const amb =
        this.b1 * (0.42 + 0.3 * this.gust * 12) * (0.35 + s.wind) + this.leaves.run(am) * 0.03 * s.wind;
      l += amb * 0.8;
      r += amb * 0.74;
      if (noise) {
        const z = rnd() * noise;
        l += z;
        r += z;
      }
      if (!v.hall && !this.bird && Math.random() < 0.35 / SR)
        this.bird = {
          n: 0,
          f: 2700 + Math.random() * 2600,
          c: 2 + ((Math.random() * 6) | 0),
          p: Math.random(),
          g: 0.006 + Math.random() * 0.014,
          ph: 0,
        };
      if (this.bird) {
        const b = this.bird,
          e = b.n / SR,
          k = Math.floor(e / 0.13),
          u = (e % 0.13) / 0.13;
        if (k >= b.c) this.bird = null;
        else {
          b.ph += (TAU * (b.f * (1 + 0.22 * Math.sin(u * 5 + k)))) / SR;
          const y = u < 0.7 ? Math.sin(b.ph) * Math.sin((Math.PI * u) / 0.7) * b.g * (1 - s.speed / 60) : 0;
          l += y * b.p;
          r += y * (1 - b.p);
          b.n++;
        }
      }
      this.dc += (l - this.dc) * 0.0018;
      this.dcR += (r - this.dcR) * 0.0018;
      l -= this.dc;
      r -= this.dcR;
      L[n] = Math.tanh(l * 0.95);
      R[n] = Math.tanh(r * 0.95);
    }
    if (this.hits.length) this.hits = this.hits.filter((h) => h.n < SR * 0.3);
    if (this.tones.length) this.tones = this.tones.filter((t) => t.n < t.d * SR);
    if (!(Math.abs(L[nS - 1]) <= 1)) {
      // a broken number would stay in the filters for good and mute the game
      L.fill(0);
      R.fill(0);
      this.clear();
    }
    return true;
  }
}
registerProcessor('fpv-synth', Synth);
