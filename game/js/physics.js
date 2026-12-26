// 6-DOF FPV quad: battery -> ESC -> motor -> blade-element rotor with dynamic inflow, VRS, own-wake re-ingestion, ground effect.
// World: Y up, metres. Body: +X right, +Y up, -Z forward.
import { RotorModel, RHO } from './rotor.js';
import { FlightController } from './fc.js';
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x),
  G = 9.81,
  DEG = 57.29578,
  GYRO_NOISE = 0.35; // deg/s rms
let seed = 12345;
const rnd = () => {
  seed = (seed * 1664525 + 1013904223) >>> 0;
  return seed / 4294967296;
};
const gauss = () => Math.sqrt(-2 * Math.log(rnd() + 1e-12)) * Math.cos(6.2831853 * rnd());

export const QUAD = {
  mass: 0.735,
  I: [0.0027, 0.0046, 0.0023], // pitch(x), yaw(y), roll(z) kg m^2, 5" freestyle with 6S 1300
  arm: [
    [0.082, 0.012, 0.074],
    [0.082, 0.012, -0.074],
    [-0.082, 0.012, 0.074],
    [-0.082, 0.012, -0.074],
  ], // RR FR RL FL
  spin: [-1, 1, 1, -1], // +1 = CCW from above (props-in)
  Kv: 1845,
  Rm: 0.158,
  I0: 1.5,
  J: 8.2e-6,
  cda: [0.0125, 0.02, 0.0085],
  cells: 6,
  mAh: 1300,
  Rbat: 0.016,
};
const OCV = [3.2, 3.55, 3.66, 3.72, 3.76, 3.8, 3.86, 3.93, 4.01, 4.1, 4.2];
// scratch vectors: step() runs 4000 times a second and must not produce garbage
const V1 = [0, 0, 0],
  V2 = [0, 0, 0],
  V3 = [0, 0, 0],
  V4 = [0, 0, 0],
  VB = [0, 0, 0],
  GY = [0, 0, 0],
  WK = [0, 0, 0, 0],
  F = [0, 0, 0],
  AT = { roll: 0, pitch: 0 };
const WAKE_DT = 0.012,
  WAKE_DECAY = 1 - WAKE_DT / 0.45;
export class Quad {
  constructor(tune) {
    this.rotor = new RotorModel();
    this.fc = new FlightController(tune);
    this.q = QUAD;
    this.Kt = 60 / (2 * Math.PI * QUAD.Kv);
    this.wind = [0, 0, 0];
    this.gust = 0;
    this.world = null;
    this.onImpact = null;
    this.onScrape = null;
    this.dt = 1 / 4000;
    this.infiniteBattery = false;
    this.m = [1, 0, 0, 0, 1, 0, 0, 0, 1];
    this.reset([0, 0.06, 0], 0);
  }
  reset(p, yaw = 0) {
    this.p = [...p];
    this.v = [0, 0, 0];
    this.r = [0, Math.sin(yaw / 2), 0, Math.cos(yaw / 2)];
    this.w = [0, 0, 0];
    this.om = [0, 0, 0, 0];
    this.vi = [0, 0, 0, 0];
    this.nz = [0, 0, 0, 0];
    this.nz2 = [0, 0, 0, 0];
    this.T = [0, 0, 0, 0];
    this.propOk = [1, 1, 1, 1];
    this.used = 0;
    this.vbat = 25.2;
    this.vrc = 0;
    this.amps = 0;
    this.puffs = [];
    this.puffT = 0;
    this.time = 0;
    this.gustV = [0, 0, 0];
    this.wv = [0, 1, 2, 3].map(() => [0, 0, 0]);
    this.wash = [0, 0, 0, 0];
    this.hAGL = [9, 9, 9, 9];
    this.hCeil = [9, 9, 9, 9];
    this.turb = 0;
    this.vib = 0;
    this.k = 0;
    this.tris = [];
    this.fc.reset();
    this.fc.armed = false;
    this.updateMatrix();
  }
  updateMatrix() {
    const [x, y, z, w] = this.r,
      m = this.m;
    m[0] = 1 - 2 * (y * y + z * z);
    m[1] = 2 * (x * y - z * w);
    m[2] = 2 * (x * z + y * w);
    m[3] = 2 * (x * y + z * w);
    m[4] = 1 - 2 * (x * x + z * z);
    m[5] = 2 * (y * z - x * w);
    m[6] = 2 * (x * z - y * w);
    m[7] = 2 * (y * z + x * w);
    m[8] = 1 - 2 * (x * x + y * y);
  }
  toW(a, o = [0, 0, 0]) {
    const m = this.m,
      x = a[0],
      y = a[1],
      z = a[2];
    o[0] = m[0] * x + m[1] * y + m[2] * z;
    o[1] = m[3] * x + m[4] * y + m[5] * z;
    o[2] = m[6] * x + m[7] * y + m[8] * z;
    return o;
  }
  toB(a, o = [0, 0, 0]) {
    const m = this.m,
      x = a[0],
      y = a[1],
      z = a[2];
    o[0] = m[0] * x + m[3] * y + m[6] * z;
    o[1] = m[1] * x + m[4] * y + m[7] * z;
    o[2] = m[2] * x + m[5] * y + m[8] * z;
    return o;
  }
  attitude(o = { roll: 0, pitch: 0 }) {
    // FC axes, degrees: roll right +, pitch nose-down +. Row 1 of m is world-up in body axes.
    const m = this.m;
    o.roll = Math.atan2(-m[3], m[4]) * DEG;
    o.pitch = Math.atan2(m[5], Math.hypot(m[3], m[4])) * DEG;
    return o;
  }
  sampleWake(x, y, z, o) {
    // own wake: advected, decaying puffs of downwash. o = [vx, vy, vz, strength], velocity relative to the wind
    let s = 0,
      best = null;
    for (const f of this.puffs) {
      const age = this.time - f.t;
      if (age < 0.05) continue;
      const dx = x - f.p[0],
        dy = y - f.p[1],
        dz = z - f.p[2],
        R = 0.13 + 1.1 * age,
        d = (dx * dx + dy * dy + dz * dz) / (R * R);
      if (d > 5) continue;
      const g = Math.exp(-d) * Math.exp(-age / 0.55);
      if (g > s) {
        s = g;
        best = f.v;
      }
    }
    for (let i = 0; i < 3; i++) o[i] = best ? best[i] * s : 0;
    o[3] = s;
    return o;
  }
  emitWake() {
    const m = this.m,
      p = this.p,
      vi = this.vi,
      mv = ((vi[0] + vi[1] + vi[2] + vi[3]) / 4) * 1.7;
    if (mv > 1) {
      // puffs slow down relative to the air around them and drift with the wind
      this.puffs.push({
        t: this.time,
        p: [p[0] - m[1] * 0.05, p[1] - m[4] * 0.05, p[2] - m[7] * 0.05],
        v: [-m[1] * mv, -m[4] * mv, -m[7] * mv],
      });
    }
    if (this.puffs.length && (this.puffs.length > 90 || this.time - this.puffs[0].t > 3)) this.puffs.shift();
    for (const f of this.puffs)
      for (let i = 0; i < 3; i++) {
        f.p[i] += (f.v[i] + this.wind[i]) * WAKE_DT;
        f.v[i] *= WAKE_DECAY;
      }
  }
  battery(dt) {
    const Q = this.q,
      soc = clamp(1 - this.used / Q.mAh, 0, 1) * (OCV.length - 1),
      i = Math.min(OCV.length - 2, soc | 0),
      ocv = (OCV[i] + (OCV[i + 1] - OCV[i]) * (soc - i)) * Q.cells;
    this.vrc += ((this.amps * 0.011 - this.vrc) * dt) / 6;
    this.vbat = Math.max(12, ocv - this.vrc - this.amps * Q.Rbat);
  }
  step(rc) {
    const dt = this.dt,
      Q = this.q,
      rot = this.rotor,
      R = rot.R,
      A = rot.A,
      m = this.m,
      w = this.w,
      om = this.om;
    this.k++;
    this.time += dt;
    // --- wind gusts (first-order shaped noise)
    if (this.gust > 0 && this.k % 40 === 0)
      for (let i = 0; i < 3; i++)
        this.gustV[i] += -this.gustV[i] * 0.012 + gauss() * this.gust * (i === 1 ? 0.06 : 0.13);
    for (let i = 0; i < 3; i++) V1[i] = this.v[i] - this.wind[i] - this.gustV[i];
    const vb = this.toB(V1, VB);
    // --- flight controller; gyro sees motor-frequency vibration, more with a chipped prop
    let vib = 0;
    for (let i = 0; i < 4; i++)
      vib += (1 - this.propOk[i]) * (om[i] / 3000) * Math.sin(this.time * om[i] + i);
    this.vib = vib;
    GY[0] = -w[2] * DEG + gauss() * GYRO_NOISE + vib * 60;
    GY[1] = -w[0] * DEG + gauss() * GYRO_NOISE + vib * 45;
    GY[2] = -w[1] * DEG + gauss() * GYRO_NOISE;
    const h = this.hAGL,
      cmd = this.fc.step(
        rc,
        GY,
        this.attitude(AT),
        dt,
        this.p[1],
        this.v[1],
        m[4],
        0.235,
        Math.min(h[0], h[1], h[2], h[3]),
      );
    this.battery(dt);
    this.puffT += dt;
    if (this.puffT > WAKE_DT) {
      this.puffT = 0;
      this.emitWake();
    }
    let Mx = 0,
      My = 0,
      Mz = 0,
      amps = 0.6,
      turb = 0;
    F[0] = F[1] = F[2] = 0;
    for (let i = 0; i < 4; i++) {
      const a = Q.arm[i],
        s = Q.spin[i],
        wv = this.wv[i];
      if (this.k % 20 === i) {
        this.toW(a, V1);
        this.sampleWake(this.p[0] + V1[0], this.p[1] + V1[1], this.p[2] + V1[2], WK);
        this.wash[i] = WK[3];
        this.toB(WK, wv);
      }
      const vx = vb[0] + w[1] * a[2] - w[2] * a[1] - wv[0] * 0.5,
        vz = vb[2] + w[0] * a[1] - w[1] * a[0] - wv[2] * 0.5;
      let vy = vb[1] + w[2] * a[0] - w[0] * a[2] - wv[1] * 0.5;
      const wR = Math.max(6, om[i] * R),
        vh2 = vx * vx + vz * vz,
        Vh = Math.sqrt(vh2),
        T0 = Math.max(0.02, this.T[i]),
        v0 = Math.sqrt(T0 / (2 * RHO * A)); // hover induced velocity for this thrust
      const xd = vy / v0,
        side = clamp(1.6 - Vh / v0, 0, 1),
        vrs = xd < -0.25 && xd > -2.2 ? side * Math.sin(Math.PI * clamp((-xd - 0.25) / 1.95, 0, 1)) : 0;
      // broadband inflow turbulence from VRS and re-ingested wake, ~5-60 Hz
      const tI = Math.min(1.2, vrs * 0.75 + this.wash[i] * 0.9);
      turb += tI / 4;
      this.nz[i] += -this.nz[i] * 260 * dt + gauss() * Math.sqrt(2 * 260 * dt);
      this.nz2[i] += (this.nz[i] - this.nz2[i]) * dt * 330;
      vy += this.nz2[i] * tI * v0 * 2.6;
      let vi = this.vi[i];
      const c = rot.look((vy + vi) / wR, Vh / wR),
        q = RHO * A * wR * wR * this.propOk[i];
      let T = c[0] * q;
      const Qa = c[1] * q * R,
        H = c[2] * q,
        Mr = c[3] * q * R;
      // dynamic inflow: momentum theory, replaced by the Leishman VRS fit in descent
      if (vrs > 0.02 && T > 0.05) {
        const x = xd,
          k = 1 - 1.125 * x - 1.372 * x * x - 1.718 * x * x * x - 0.655 * x * x * x * x;
        const vt = v0 * (1 + (clamp(k, 1, 2.2) - 1) * side);
        vi += ((vt - vi) * dt) / 0.006;
      } else {
        const U = Math.sqrt(vh2 + (vy + vi) * (vy + vi)),
          Tm = (2 * RHO * A * vi * U) / 1.17,
          ma = 0.637 * RHO * 4.18879 * R * R * R,
          D = 2 * RHO * A * (U + Math.abs(vi)) + 0.35 * RHO * A * wR;
        vi += (dt * (T - Tm)) / (ma + dt * D);
      }
      if (T > 0) {
        const g = (1.55 * R) / (4 * Math.max(0.03, h[i])),
          c2 = (1.2 * R) / (4 * Math.max(0.03, this.hCeil[i]));
        T *= (1 / (1 - Math.min(0.32, g * g))) * (1 / (1 - Math.min(0.2, c2 * c2)));
      }
      this.vi[i] = clamp(vi, -5, 45);
      this.T[i] = T;
      // motor + ESC with active braking
      const duty = cmd[i],
        emf = om[i] / (Q.Kv * 0.1047198),
        I = this.fc.armed ? clamp((duty * this.vbat - emf) / Q.Rm, -35, 55) : 0,
        Te = this.Kt * (I - Math.sign(om[i]) * (this.fc.armed ? Q.I0 : 0.6)),
        dom = (Te - Qa) / Q.J;
      om[i] = Math.max(0, om[i] + dom * dt);
      amps += duty * I * (I > 0 ? 1 : 0.6);
      // forces at the hub
      const nx = Vh > 0.01 ? vx / Vh : 0,
        nz = Vh > 0.01 ? vz / Vh : 0,
        fx = -H * nx,
        fz = -H * nz;
      F[0] += fx;
      F[1] += T;
      F[2] += fz;
      Mx += a[1] * fz - a[2] * T;
      My += a[2] * fx - a[0] * fz;
      Mz += a[0] * T - a[1] * fx;
      My -= s * (Qa + Q.J * dom); // drag torque + rotor acceleration reaction
      Mx -= s * nx * Mr * 0.25;
      Mz -= s * nz * Mr * 0.25; // advancing-blade hub moment (partly relieved by blade flex)
      const Hz = s * Q.J * om[i];
      Mx += w[2] * Hz;
      Mz -= w[0] * Hz; // gyroscopic
    }
    this.amps = Math.max(0.6, amps);
    if (!this.infiniteBattery) this.used += (this.amps * dt) / 3.6;
    this.turb += (turb - this.turb) * dt * 30;
    // --- body drag (flat-plate per axis) and aerodynamic rate damping
    const sp = Math.sqrt(vb[0] * vb[0] + vb[1] * vb[1] + vb[2] * vb[2]),
      hq = 0.5 * RHO;
    for (let i = 0; i < 3; i++) F[i] -= hq * Q.cda[i] * vb[i] * (0.65 * sp + 0.35 * Math.abs(vb[i]));
    Mx += -0.0018 * vb[2] * sp * 0.012 - w[0] * 2.2e-4;
    My -= w[1] * 3e-4;
    Mz -= w[2] * 2.0e-4;
    this.toW(F, V1);
    for (let i = 0; i < 3; i++) this.v[i] += (V1[i] / Q.mass - (i === 1 ? G : 0)) * dt;
    const I = Q.I,
      L0 = I[0] * w[0],
      L1 = I[1] * w[1],
      L2 = I[2] * w[2];

    w[0] += ((Mx - (w[1] * L2 - w[2] * L1)) / I[0]) * dt;
    w[1] += ((My - (w[2] * L0 - w[0] * L2)) / I[1]) * dt;
    w[2] += ((Mz - (w[0] * L1 - w[1] * L0)) / I[2]) * dt;
    if (this.world && this.k % 4 === 0) this.collide(dt * 4);
    for (let i = 0; i < 3; i++) this.p[i] += this.v[i] * dt;
    const r = this.r,
      x = r[0],
      y = r[1],
      z = r[2],
      ww = r[3],
      hx = (w[0] * dt) / 2,
      hy = (w[1] * dt) / 2,
      hz = (w[2] * dt) / 2,
      nx = x + ww * hx + y * hz - z * hy,
      ny = y + ww * hy + z * hx - x * hz,
      nz = z + ww * hz + x * hy - y * hx,
      nw = ww - x * hx - y * hy - z * hz,
      n = 1 / Math.sqrt(nx * nx + ny * ny + nz * nz + nw * nw);
    r[0] = nx * n;
    r[1] = ny * n;
    r[2] = nz * n;
    r[3] = nw * n;
    this.updateMatrix();
  }
  collide(dt) {
    // sphere set vs. nearby triangles (gathered once per frame by the world)
    const tr = this.tris;
    if (!tr.length) return;
    const o = V1,
      n = V2,
      vc = V3,
      t = V4;
    for (let si = 0; si < COL.length; si++) {
      const s = COL[si],
        rad = s[3];
      this.toW(s, o);
      const cx = this.p[0] + o[0],
        cy = this.p[1] + o[1],
        cz = this.p[2] + o[2];
      let best = rad * rad;
      for (let k = 0; k < tr.length; k += 9) {
        closest(cx, cy, cz, tr, k);
        const dx = cx - CP[0],
          dy = cy - CP[1],
          dz = cz - CP[2],
          d = dx * dx + dy * dy + dz * dz;
        if (d < best) {
          best = d;
          n[0] = dx;
          n[1] = dy;
          n[2] = dz;
        }
      }
      const d = Math.sqrt(best);
      if (d >= rad || d < 1e-6) continue;
      for (let i = 0; i < 3; i++) n[i] /= d;
      const pen = rad - d,
        wW = this.toW(this.w, t);
      vc[0] = this.v[0] + wW[1] * o[2] - wW[2] * o[1];
      vc[1] = this.v[1] + wW[2] * o[0] - wW[0] * o[2];
      vc[2] = this.v[2] + wW[0] * o[1] - wW[1] * o[0];
      const vn = vc[0] * n[0] + vc[1] * n[1] + vc[2] * n[2];
      for (let i = 0; i < 3; i++) this.p[i] += n[i] * pen * 0.35;
      if (vn < 0) {
        const e = vn < -0.6 ? 0.32 : 0,
          j = (-(1 + e) * vn) / this.invMass(o, n);
        this.impulse(o, n, j);
        for (let i = 0; i < 3; i++) t[i] = vc[i] - vn * n[i];
        const vl = Math.sqrt(t[0] * t[0] + t[1] * t[1] + t[2] * t[2]);
        if (vl > 1e-4) {
          for (let i = 0; i < 3; i++) t[i] /= vl;
          this.impulse(o, t, -Math.min(vl / this.invMass(o, t), 0.45 * j + 0.02 * this.q.mass * dt * G));
        }
        if (vn < -0.7) this.onImpact?.(-vn, si);
      }
      if (si < 4 && this.om[si] > 200) {
        // blade strike
        this.om[si] *= 0.9;
        if (vn < -2.5 && this.propOk[si] > 0.45)
          this.propOk[si] = Math.max(0.4, this.propOk[si] - 0.02 * -vn);
        if (this.om[si] > 700) this.onScrape?.(si, this.om[si]);
      }
    }
  }
  invMass(o, n) {
    const c = CR,
      I = this.q.I;
    c[0] = o[1] * n[2] - o[2] * n[1];
    c[1] = o[2] * n[0] - o[0] * n[2];
    c[2] = o[0] * n[1] - o[1] * n[0];
    const b = this.toB(c, c);
    return 1 / this.q.mass + (b[0] * b[0]) / I[0] + (b[1] * b[1]) / I[1] + (b[2] * b[2]) / I[2];
  }
  impulse(o, n, j) {
    const c = CR,
      I = this.q.I;
    for (let i = 0; i < 3; i++) this.v[i] += (n[i] * j) / this.q.mass;
    c[0] = (o[1] * n[2] - o[2] * n[1]) * j;
    c[1] = (o[2] * n[0] - o[0] * n[2]) * j;
    c[2] = (o[0] * n[1] - o[1] * n[0]) * j;
    const b = this.toB(c, c);
    for (let i = 0; i < 3; i++) this.w[i] += b[i] / I[i];
  }
}
const A_ = QUAD.arm,
  COL = [
    ...A_.map((a) => [a[0], a[1], a[2], 0.05]),
    ...A_.map((a) => [a[0] * 0.95, -0.018, a[2] * 0.95, 0.022]),
    [0, 0.018, 0.0, 0.042],
    [0, 0.012, -0.066, 0.034],
    [0, 0.012, 0.062, 0.034],
  ];
const CP = [0, 0, 0],
  CR = [0, 0, 0],
  put = (x, y, z) => {
    CP[0] = x;
    CP[1] = y;
    CP[2] = z;
  };
function closest(px, py, pz, t, k) {
  // Ericson, closest point on triangle; the result goes to CP
  const ax = t[k],
    ay = t[k + 1],
    az = t[k + 2],
    abx = t[k + 3] - ax,
    aby = t[k + 4] - ay,
    abz = t[k + 5] - az,
    acx = t[k + 6] - ax,
    acy = t[k + 7] - ay,
    acz = t[k + 8] - az,
    apx = px - ax,
    apy = py - ay,
    apz = pz - az;
  const d1 = abx * apx + aby * apy + abz * apz,
    d2 = acx * apx + acy * apy + acz * apz;
  if (d1 <= 0 && d2 <= 0) return put(ax, ay, az);
  const bpx = apx - abx,
    bpy = apy - aby,
    bpz = apz - abz,
    d3 = abx * bpx + aby * bpy + abz * bpz,
    d4 = acx * bpx + acy * bpy + acz * bpz;
  if (d3 >= 0 && d4 <= d3) return put(ax + abx, ay + aby, az + abz);
  const vc = d1 * d4 - d3 * d2;
  if (vc <= 0 && d1 >= 0 && d3 <= 0) {
    const v = d1 / (d1 - d3);
    return put(ax + v * abx, ay + v * aby, az + v * abz);
  }
  const cpx = apx - acx,
    cpy = apy - acy,
    cpz = apz - acz,
    d5 = abx * cpx + aby * cpy + abz * cpz,
    d6 = acx * cpx + acy * cpy + acz * cpz;
  if (d6 >= 0 && d5 <= d6) return put(ax + acx, ay + acy, az + acz);
  const vb = d5 * d2 - d1 * d6;
  if (vb <= 0 && d2 >= 0 && d6 <= 0) {
    const w = d2 / (d2 - d6);
    return put(ax + w * acx, ay + w * acy, az + w * acz);
  }
  const va = d3 * d6 - d5 * d4;
  if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) {
    const w = (d4 - d3) / (d4 - d3 + d5 - d6);
    return put(ax + abx + w * (acx - abx), ay + aby + w * (acy - aby), az + abz + w * (acz - abz));
  }
  const dn = 1 / (va + vb + vc),
    v = vb * dn,
    w = vc * dn;
  return put(ax + abx * v + acx * w, ay + aby * v + acy * w, az + abz * v + acz * w);
}
