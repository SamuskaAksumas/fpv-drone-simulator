// Per-blade granular propeller synthesis. Every blade passage emits a pressure grain whose size and level vary; motors, ESC, broadband and wash are layered.
const SR = sampleRate,
  TAU = 6.283185307,
  N = 2048;
const rnd = () => Math.random() * 2 - 1;
class SVF {
  constructor() {
    this.a = 0;
    this.b = 0;
  }
  run(x, f, q) {
    const g = Math.min(0.95, 2 * Math.sin((Math.PI * Math.min(f, SR * 0.23)) / SR));
    this.a += g * this.b;
    const h = x - this.a - q * this.b;
    this.b += g * h;
    this.h = h;
    return this.b;
  }
  get lp() {
    return this.a;
  }
}
class Rotor {
  constructor(i) {
    this.ph = Math.random();
    this.w = 0;
    this.tw = 0;
    this.e1 = 0;
    this.e2 = 0;
    this.amp = [1, 1, 1];
    this.k = -1;
    this.load = 0;
    this.n1 = new SVF();
    this.n2 = new SVF();
    this.lv = 0;
    this.mp = Math.random() * 9;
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
    this.d = [0, 1.3, 2.1, 3.7][i];
  }
  run(dt, load, turb, ok) {
    const w = this.w;
    const rev = w / TAU;
    this.ph += rev / SR;
    if (this.ph >= 1) this.ph -= 1;
    const kb = (this.ph * 3) | 0;
    if (kb !== this.k) {
      this.k = kb;
      this.amp[kb] = 1 + rnd() * (0.05 + turb * 0.55);
    }
    const f0 = rev * 3,
      tb = f0 * 40 < SR * 0.45 ? 2 : f0 * 20 < SR * 0.45 ? 1 : 0,
      x = this.ph * N,
      xi = x | 0,
      fr = x - xi,
      t = this.tabs[tb],
      s = t[xi] * (1 - fr) + t[xi + 1] * fr;
    const u = w / 3300,
      lev = Math.pow(u, 2.1);
    this.lv += (this.amp[kb] - this.lv) * 0.004;
    const blade = Math.exp(-Math.pow((((this.ph * 3) % 1) - 0.5) * 3.2, 2));
    const wh = rnd();
    const hiss = this.n1.run(wh, 1500 + 4600 * u, 0.9) * (0.5 + 0.8 * blade);
    const low = this.n2.run(wh, 260 + 520 * u, 0.7) * turb;
    this.e1 += (rev * 14) / SR;
    this.e2 += (rev * 42) / SR;
    if (this.e1 > 1) this.e1 -= 1;
    if (this.e2 > 1) this.e2 -= 1;
    this.mp += 24000 / SR;
    const whine =
      Math.sin(TAU * this.e1) * 0.022 * (0.35 + load) +
      Math.sin(TAU * this.e2 + 0.8 * Math.sin(TAU * this.e1)) *
        0.013 *
        (0.3 + load) *
        (rev * 42 < SR * 0.45 ? 1 : 0);
    const im = (1 - ok) * Math.sin(TAU * this.ph) * 0.9;
    return (
      (s * 1.05 * this.lv * (0.75 + load * 0.55) + im) * lev +
      hiss * lev * (0.13 + 0.15 * load + turb * 0.22) +
      low * lev * 1.5 +
      whine * Math.sqrt(u)
    );
  }
}
class Synth extends AudioWorkletProcessor {
  constructor() {
    super();
    this.r = [0, 1, 2, 3].map((i) => new Rotor(i));
    this.q = [];
    this.cur = null;
    this.t = 0;
    this.v = {
      speed: 0,
      turb: 0,
      load: [0, 0, 0, 0],
      ok: [1, 1, 1, 1],
      fpv: 1,
      dist: 1,
      dop: 1,
      lq: 1,
      amp: 0,
      radio: 0,
      wind: 0,
      hall: 1,
      scrape: 0,
    };
    this.s = { ...this.v };
    this.w1 = new SVF();
    this.w2 = new SVF();
    this.w3 = new SVF();
    this.lpL = 0;
    this.lpR = 0;
    this.am = new SVF();
    this.am2 = new SVF();
    this.hits = [];
    this.tones = [];
    this.g = 0;
    this.b1 = 0;
    this.bird = null;
    this.scr = 0;
    this.dc = 0;
    this.dcR = 0;
    this.gust = 0;
    this.port.onmessage = ({ data: d }) => {
      if (d.t === 'f') {
        this.q.push(d.w);
        if (this.q.length > 5) this.q.splice(0, this.q.length - 3);
        this.v = d.v;
      } else if (d.t === 'hit')
        this.hits.push({ e: Math.min(2, d.e), n: 0, f: d.f || 1, a: new SVF(), b: new SVF(), c: new SVF() });
      else if (d.t === 'tone') this.tones.push(...d.s.map((x) => ({ ...x, n: -x.at * SR })));
    };
  }
  process(_, [out]) {
    const L = out[0],
      R = out[1] || L,
      W = out.length > 2 ? out[2] : null,
      v = this.v,
      s = this.s,
      nS = L.length;
    for (const k of ['speed', 'turb', 'fpv', 'dist', 'dop', 'lq', 'radio', 'wind', 'scrape', 'amp'])
      s[k] += (v[k] - s[k]) * 0.06;
    for (let n = 0; n < nS; n++) {
      if (!this.cur || this.t >= this.cur.length / 4) {
        if (this.q.length) {
          this.cur = this.q.shift();
          this.t = 0;
        }
      }
      if (this.cur && this.t < this.cur.length / 4) {
        const k = (this.t | 0) * 4;
        for (let i = 0; i < 4; i++) this.r[i].tw = this.cur[k + i];
        const sub = this.cur.length / 4;
        this.t += ((sub * 62) / SR) * (this.q.length > 2 ? 1.25 : 1);
      }
      let l = 0,
        r = 0;
      const tb = Math.min(1, s.turb * 1.3);
      for (let i = 0; i < 4; i++) {
        const m = this.r[i];
        m.w += (m.tw * s.dop - m.w) * 0.012;
        if (m.w < 12) continue;
        const x = m.run(0, v.load[i], tb, v.ok[i]);
        const pan = (i < 2 ? 0.22 : -0.22) * s.fpv;
        l += x * (1 - pan);
        r += x * (1 + pan);
      }
      const near = 1 / Math.max(1, s.dist * 0.42),
        g = s.fpv * 0.52 + (1 - s.fpv) * near * 1.05;
      l *= g;
      r *= g; // distance: air absorption
      const cut = s.fpv > 0.5 ? 9500 : 14000 / (1 + s.dist * 0.055),
        a = 1 - Math.exp((-TAU * cut) / SR);
      this.lpL += (l - this.lpL) * a;
      this.lpR += (r - this.lpR) * a;
      l = this.lpL;
      r = this.lpR;
      const wn = rnd(),
        sp = Math.min(1.3, s.speed / 38);
      this.gust += (rnd() - this.gust) * 0.0006;
      const buff = this.w1.run(wn, 90 + 230 * sp, 0.5) * (1 + this.gust * 26),
        rush = this.w2.run(wn, 480 + 1300 * sp, 0.8),
        wi = (buff * 1.0 + rush * 0.42) * sp * sp * 0.55 * s.fpv,
        pw = this.w3.run(rnd(), 150 + 90 * tb, 0.35) * tb * tb * 0.55 * s.fpv;
      l += wi + pw;
      r += wi * 0.86 + pw * 0.9;
      if (s.scrape > 0.01) {
        const z =
          this.am2.run(rnd(), 3300, 0.25) *
          s.scrape *
          (0.5 + 0.5 * Math.sin(TAU * (this.scr += 430 / SR))) *
          0.5;
        l += z;
        r += z;
      }
      for (const h of this.hits) {
        const e = h.n / SR,
          x = rnd();
        const y =
          h.a.run(x, 2350 * h.f, 0.12) * Math.exp(-e * 70) +
          h.b.run(x, 820 * h.f, 0.16) * Math.exp(-e * 42) * 1.3 +
          h.c.run(x, 175 * h.f, 0.35) * Math.exp(-e * 26) * 2.0 +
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
      const am = rnd();
      this.b1 += (am - this.b1) * 0.004;
      const amb =
        this.b1 * (0.42 + 0.3 * this.gust * 12) * (0.35 + s.wind) +
        this.am.run(am, 320 + 160 * this.gust * 9, 0.4) * 0.03 * s.wind;
      l += amb * 0.8;
      r += amb * 0.74;
      if (s.radio > 0.01) {
        const bad = 1 - s.lq,
          z = rnd() * (0.0035 + bad * bad * 0.13) * s.radio;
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
    this.hits = this.hits.filter((h) => h.n < SR * 0.3);
    this.tones = this.tones.filter((t) => t.n < t.d * SR);
    return true;
  }
}
registerProcessor('fpv-synth', Synth);
