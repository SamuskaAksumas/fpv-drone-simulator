// SPDX-License-Identifier: GPL-3.0-or-later
// Flight controller modelled on Betaflight 4.5 (default PIDs, scales, filters, airmode mixer, Actual Rates).
const PT = 0.032029,
  IT = 0.244381,
  DT_ = 0.000529,
  FT = 0.013754;
class PT1 {
  constructor(h) {
    this.h = h;
    this.y = 0;
    this.dt = 0;
    this.k = 0;
  }
  f(x, dt) {
    if (dt !== this.dt) {
      this.dt = dt;
      this.k = dt / (dt + 1 / (2 * Math.PI * this.h));
    }
    return (this.y += this.k * (x - this.y));
  }
  g(x, dt, h) {
    // moving cutoff frequency
    return (this.y += (dt / (dt + 1 / (2 * Math.PI * h))) * (x - this.y));
  }
}
class PT3 {
  constructor(h) {
    h *= 1.9615;
    this.a = new PT1(h);
    this.b = new PT1(h);
    this.c = new PT1(h);
  }
  f(x, dt) {
    return this.c.f(this.b.f(this.a.f(x, dt), dt), dt);
  }
}
export const DEFAULT_TUNE = {
  P: [45, 47, 45],
  I: [80, 84, 80],
  D: [40, 46, 0],
  Dmin: [30, 34, 0],
  F: [120, 125, 120],
  rates: { center: [70, 70, 70], max: [670, 670, 670], expo: [0, 0, 0] },
  idle: 0.055,
  tpaRate: 0.65,
  tpaBreak: 0.35,
  levelStrength: 50,
  angleLimit: 60,
  thrMid: 0.5,
  thrExpo: 0,
};
export function actualRate(x, c, m, e) {
  // identical to applyActualRates()
  const ax = Math.abs(x);
  const ex = ax * (Math.pow(x, 5) * e + x * (1 - e));
  return x * c + Math.max(0, m - c) * ex;
}
export function throttleCurve(t, mid, expo) {
  const d = t - mid,
    y = d > 0 ? 1 - mid : d < 0 ? mid : 1;
  return mid + d * (1 - expo + (expo * d * d) / (y * y));
}
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
// axis: 0 roll right+, 1 pitch nose-down+, 2 yaw right+
const MIX = [
  [-1, 1, -1],
  [-1, -1, 1],
  [1, 1, 1],
  [1, -1, -1],
]; // RR FR RL FL (motor 1..4)
export class FlightController {
  constructor(tune = {}) {
    this.t = { ...JSON.parse(JSON.stringify(DEFAULT_TUNE)), ...tune };
    this.mode = 'acro';
    this.armed = false;
    this.reset();
  }
  reset() {
    const n = (f) => [f(), f(), f()];
    this.g = n(() => new PT1(250));
    this.g2 = n(() => new PT1(500));
    this.d1 = n(() => new PT1(75));
    this.d2 = n(() => new PT1(150));
    this.sp = n(() => new PT3(45));
    this.thrF = new PT3(60);
    this.relax = n(() => new PT1(15));
    this.dm = n(() => new PT1(35));
    this.yl = new PT1(100);
    this.i = [0, 0, 0];
    this.pg = [0, 0, 0];
    this.ps = [0, 0, 0];
    this.motor = [0, 0, 0, 0];
    this.mm = [0, 0, 0, 0];
    this.out = [0, 0, 0];
    this.want = [0, 0, 0];
    this.thr = 0; // throttle after the mode logic
    this.airActive = false;
    this.altHold = null;
    this.altI = 0;
    this.sat = 0;
    this.fl = null;
  }
  arm() {
    this.reset();
    this.armed = true;
  }
  disarm() {
    this.armed = false;
  }
  // rc: {roll,pitch,yaw:-1..1, thr:0..1}; gyro deg/s in FC axes; att: {roll,pitch deg}; alt, vz and agl (clearance) only for altitude hold
  step(rc, gyro, att, dt, alt = 0, vz = 0, tilt = 1, hoverThr = 0.3, agl = 9) {
    const t = this.t,
      m = this.motor;
    if (!this.armed) {
      m.fill(0);
      return m;
    }
    let thr = clamp(rc.thr, 0, 1);
    const want = this.want;
    want[0] = rc.roll;
    want[1] = rc.pitch;
    want[2] = rc.yaw;
    // flip switch (Shift / shoulder button) in the self-level modes: rotate like acro, always finish the turn upright, then level again
    if (this.mode === 'acro') this.fl = null;
    else {
      if (!this.fl && rc.flip && thr > 0.02) {
        const a = Math.abs(rc.roll) >= Math.abs(rc.pitch) ? 0 : 1;
        if (Math.abs(want[a]) > 0.4) {
          const d = Math.sign(want[a]);
          this.fl = { a, d, ang: (a ? att.pitch : att.roll) * d };
        }
      }
      const f = this.fl;
      if (f) {
        f.ang += gyro[f.a] * f.d * dt;
        const held = rc.flip && want[f.a] * f.d > 0.4,
          r = f.ang % 360;
        if (!held && (f.ang < 50 || r > 300 || (f.ang > 360 && r < 50))) this.fl = null;
      }
    }
    const fl = this.fl;
    if (this.mode === 'assist') {
      // altitude hold: centred throttle stick holds height
      const st = clamp((thr - 0.5) * 2.2, -1, 1);
      const db = Math.abs(st) < 0.08 ? 0 : st;
      if (this.altHold === null) this.altHold = alt;
      if (db !== 0) this.altHold = alt + clamp(vz * 0.25, -1, 1);
      const vt = db !== 0 ? db * 3 : clamp((this.altHold - alt) * 1.8, -2, 2);
      if (rc.thr < 0.03 && (alt < 0.25 || agl < 0.12)) {
        this.altI = 0;
        thr = 0;
        this.altHold = alt;
      } else if (fl && tilt < 0.25) thr = 0.02;
      else {
        const e = vt - vz;
        this.altI = clamp(this.altI + e * 0.1 * dt, -0.15, 0.2);
        thr = clamp((hoverThr + e * 0.09 + this.altI) / Math.max(0.6, tilt), 0.02, 0.85);
      }
    } else thr = throttleCurve(thr, t.thrMid, t.thrExpo);
    thr = this.thr = clamp(this.thrF.f(thr, dt), 0, 1);
    if (thr > 0.12) this.airActive = true;
    const tpaD = 1 - t.tpaRate * clamp((thr - t.tpaBreak) / (1 - t.tpaBreak), 0, 1);
    const out = this.out;
    for (let a = 0; a < 3; a++) {
      const r = t.rates;
      let sp = actualRate(want[a], r.center[a], r.max[a], r.expo[a]);
      if (fl && a < 2) sp = a === fl.a ? fl.d * r.max[a] : 0;
      else if (this.mode !== 'acro' && a < 2) {
        const ang = a === 0 ? att.roll : att.pitch,
          lim = this.mode === 'assist' ? 32 : t.angleLimit;
        const lvl = clamp(((want[a] * lim - ang) * t.levelStrength) / 10, -500, 500);
        if (this.mode === 'horizon' && !rc.kb) {
          const k =
            clamp((0.75 - Math.max(Math.abs(want[0]), Math.abs(want[1]))) / 0.75, 0, 1) *
            clamp((135 - Math.hypot(att.roll, att.pitch)) / 90, 0, 1);
          sp += (lvl - sp) * k;
        } else sp = lvl;
      }
      sp = this.sp[a].f(sp, dt);
      const g = this.g2[a].f(this.g[a].f(gyro[a], dt), dt);
      const e = sp - g;
      const dg = (g - this.pg[a]) / dt,
        ds = (sp - this.ps[a]) / dt;
      this.pg[a] = g;
      this.ps[a] = sp;
      const P = t.P[a] * PT * e;
      let D = 0;
      if (t.D[a]) {
        const hz = 75 + 75 * Math.min(1, thr * 1.2),
          dd = this.d2[a].f(this.d1[a].g(dg, dt, hz), dt);
        const act = clamp(this.dm[a].f(Math.abs(dd) * 0.00018 + Math.abs(ds) * 0.00002, dt), 0, 1);
        D = -(t.Dmin[a] + (t.D[a] - t.Dmin[a]) * act) * DT_ * dd * tpaD;
      }
      const hp = Math.abs(sp - this.relax[a].f(sp, dt)),
        rx = a < 2 ? Math.max(0, 1 - hp / 40) : 1;
      if (this.airActive && this.sat < 1) this.i[a] = clamp(this.i[a] + t.I[a] * IT * e * rx * dt, -400, 400);
      const F = this.mode === 'acro' || fl || a === 2 ? (t.F[a] / 100) * FT * ds : 0;
      out[a] = clamp(P + this.i[a] + D + F, a === 2 ? -400 : -500, a === 2 ? 400 : 500) / 1000;
    }
    out[2] = this.yl.f(out[2], dt);
    let lo = 1e9,
      hi = -1e9;
    const mm = this.mm;
    for (let k = 0; k < 4; k++) {
      const v = MIX[k][0] * out[0] + MIX[k][1] * out[1] + MIX[k][2] * out[2];
      mm[k] = v;
      lo = Math.min(lo, v);
      hi = Math.max(hi, v);
    }
    const range = hi - lo;
    this.sat = range;
    if (range > 1) {
      for (let k = 0; k < 4; k++) mm[k] /= range;
      lo /= range;
      hi /= range;
    }
    if (this.airActive) thr = clamp(thr, -lo, 1 - hi);
    else {
      const s = Math.min(1, thr * 2 + 0.02);
      for (let k = 0; k < 4; k++) mm[k] *= s;
    }
    for (let k = 0; k < 4; k++) m[k] = t.idle + (1 - t.idle) * clamp(thr + mm[k], 0, 1);
    return m;
  }
}
