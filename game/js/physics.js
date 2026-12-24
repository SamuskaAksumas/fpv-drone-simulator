// 6-DOF FPV quad: battery -> ESC -> motor -> blade-element rotor with dynamic inflow, VRS, own-wake re-ingestion, ground effect.
// World: Y up, metres. Body: +X right, +Y up, -Z forward.
import { RotorModel, RHO } from './rotor.js';
import { FlightController } from './fc.js';
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x),
  G = 9.81;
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
    this.dt = 1 / 4000;
    this.infiniteBattery = false;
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
    this.cur = [0, 0, 0, 0];
    this.propOk = [1, 1, 1, 1];
    this.used = 0;
    this.vbat = 25.2;
    this.vrc = 0;
    this.amps = 0;
    this.puffs = [];
    this.puffT = 0;
    this.time = 0;
    this.gustV = [0, 0, 0];
    this.wv = [];
    this.hAGL = [9, 9, 9, 9];
    this.hCeil = [9, 9, 9, 9];
    this.turb = 0;
    this.vrs = 0;
    this.acc = [0, G, 0];
    this.gforce = 1;
    this.contact = 0;
    this.fc.reset();
    this.fc.armed = false;
    this.k = 0;
    this.wash = [0, 0, 0, 0];
    this.vib = 0;
    this.tris = [];
    this.maxSpeed = 0;
    this.updateMatrix();
  }
  updateMatrix() {
    const [x, y, z, w] = this.r;
    this.m = [
      1 - 2 * (y * y + z * z),
      2 * (x * y - z * w),
      2 * (x * z + y * w),
      2 * (x * y + z * w),
      1 - 2 * (x * x + z * z),
      2 * (y * z - x * w),
      2 * (x * z - y * w),
      2 * (y * z + x * w),
      1 - 2 * (x * x + y * y),
    ];
  }
  toW(a) {
    const m = this.m;
    return [
      m[0] * a[0] + m[1] * a[1] + m[2] * a[2],
      m[3] * a[0] + m[4] * a[1] + m[5] * a[2],
      m[6] * a[0] + m[7] * a[1] + m[8] * a[2],
    ];
  }
  toB(a) {
    const m = this.m;
    return [
      m[0] * a[0] + m[3] * a[1] + m[6] * a[2],
      m[1] * a[0] + m[4] * a[1] + m[7] * a[2],
      m[2] * a[0] + m[5] * a[1] + m[8] * a[2],
    ];
  }
  attitude() {
    // FC axes, degrees: roll right +, pitch nose-down +
    const m = this.m,
      f = -m[8],
      up = [m[1], m[4], m[7]]; // gravity direction in body frame
    const gx = m[3],
      gy = m[4],
      gz = m[5]; // world-up expressed in body axes
    return {
      roll: Math.atan2(-gx, gy) * 57.29578 * 1,
      pitch: Math.atan2(-gz, Math.hypot(gx, gy)) * -57.29578,
    };
  }
  sampleWake(P) {
    // own wake: advected, decaying puffs of downwash. Returns [vx,vy,vz,turb]
    let x = 0,
      y = 0,
      z = 0,
      s = 0;
    for (const f of this.puffs) {
      const age = this.time - f.t;
      if (age < 0.05) continue;
      const dx = P[0] - f.p[0],
        dy = P[1] - f.p[1],
        dz = P[2] - f.p[2],
        R = 0.13 + 1.1 * age,
        d = (dx * dx + dy * dy + dz * dz) / (R * R);
      if (d > 5) continue;
      const g = Math.exp(-d) * Math.exp(-age / 0.55);
      if (g * 1.0 > s) {
        s = g;
        x = f.v[0];
        y = f.v[1];
        z = f.v[2];
      }
    }
    return [x * s, y * s, z * s, s];
  }
  step(rc) {
    const dt = this.dt,
      Q = this.q,
      rot = this.rotor,
      R = rot.R,
      A = rot.A,
      up = [this.m[1], this.m[4], this.m[7]];
    this.k++;
    this.time += dt;
    // --- wind gusts (first-order shaped noise)
    if (this.gust > 0 && this.k % 40 === 0)
      for (let i = 0; i < 3; i++)
        this.gustV[i] += -this.gustV[i] * 0.012 + gauss() * this.gust * (i === 1 ? 0.06 : 0.13);
    const air = [
      this.v[0] - this.wind[0] - this.gustV[0],
      this.v[1] - this.wind[1] - this.gustV[1],
      this.v[2] - this.wind[2] - this.gustV[2],
    ];
    const vb = this.toB(air),
      w = this.w;
    // --- flight controller; gyro sees motor-frequency vibration, more with a chipped prop
    let vib = 0;
    for (let i = 0; i < 4; i++)
      vib += (1 - this.propOk[i]) * (this.om[i] / 3000) * Math.sin(this.time * this.om[i] + i);
    this.vib = vib;
    const gn = 0.35,
      gyro = [
        -w[2] * 57.29578 + gauss() * gn + vib * 60,
        -w[0] * 57.29578 + gauss() * gn + vib * 45,
        -w[1] * 57.29578 + gauss() * gn,
      ];
    const att = this.attitude();
    const cmd = this.fc.step(rc, gyro, att, dt, this.p[1], this.v[1], up[1], 0.235);
    // --- battery
    const soc = clamp(1 - this.used / Q.mAh, 0, 1),
      oi = soc * 10,
      o0 = Math.min(9, oi | 0),
      ocv = (OCV[o0] + (OCV[o0 + 1] - OCV[o0]) * (oi - o0)) * Q.cells;
    this.vrc += ((this.amps * 0.011 - this.vrc) * dt) / 6;
    this.vbat = Math.max(12, ocv - this.vrc - this.amps * Q.Rbat);
    // --- wake emission
    this.puffT += dt;
    if (this.puffT > 0.012) {
      this.puffT = 0;
      const mv = ((this.vi[0] + this.vi[1] + this.vi[2] + this.vi[3]) / 4) * 1.7;
      if (mv > 1) {
        this.puffs.push({
          t: this.time,
          p: [this.p[0] - up[0] * 0.05, this.p[1] - up[1] * 0.05, this.p[2] - up[2] * 0.05],
          v: [this.wind[0] - up[0] * mv, this.wind[1] - up[1] * mv, this.wind[2] - up[2] * mv],
        });
        if (this.puffs.length > 90) this.puffs.shift();
      }
      for (const f of this.puffs) {
        const d = 1 - 0.012 / 0.45;
        for (let i = 0; i < 3; i++) {
          f.p[i] += f.v[i] * 0.012;
          f.v[i] *= d;
        }
      }
    }
    const F = [0, 0, 0],
      M = [0, 0, 0];
    let amps = 0.6,
      turb = 0,
      vrsMax = 0;
    for (let i = 0; i < 4; i++) {
      const a = Q.arm[i],
        s = Q.spin[i];
      let vx = vb[0] + w[1] * a[2] - w[2] * a[1],
        vy = vb[1] + w[2] * a[0] - w[0] * a[2],
        vz = vb[2] + w[0] * a[1] - w[1] * a[0];
      if (this.k % 20 === i) {
        const o = this.toW(a),
          k = this.sampleWake([this.p[0] + o[0], this.p[1] + o[1], this.p[2] + o[2]]);
        const b = this.toB(k);
        this.wash[i] = k[3];
        this.wv[i] = b;
      }
      if (this.wv[i]) {
        vx -= this.wv[i][0] * 0.5;
        vy -= this.wv[i][1] * 0.5;
        vz -= this.wv[i][2] * 0.5;
      }
      const wR = Math.max(6, this.om[i] * R),
        vh2 = vx * vx + vz * vz,
        Vh = Math.sqrt(vh2);
      const T0 = Math.max(0.02, this.T[i]),
        v0 = Math.sqrt(T0 / (2 * RHO * A)); // hover induced velocity for this thrust
      const xd = vy / v0,
        side = clamp(1.6 - Vh / v0, 0, 1),
        vrs = xd < -0.25 && xd > -2.2 ? side * Math.sin(Math.PI * clamp((-xd - 0.25) / 1.95, 0, 1)) : 0;
      if (vrs > vrsMax) vrsMax = vrs;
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
      const h = this.hAGL[i],
        hc = this.hCeil[i],
        ge =
          (1 / (1 - Math.min(0.32, Math.pow((1.55 * R) / (4 * Math.max(0.03, h)), 2)))) *
          (1 / (1 - Math.min(0.2, Math.pow((1.2 * R) / (4 * Math.max(0.03, hc)), 2))));
      T *= T > 0 ? ge : 1;
      this.vi[i] = clamp(vi, -5, 45);
      this.T[i] = T;
      // motor + ESC with active braking
      const duty = cmd[i],
        emf = this.om[i] / (Q.Kv * 0.1047198),
        Vapp = duty * this.vbat;
      let I = this.fc.armed ? (Vapp - emf) / Q.Rm : 0;
      I = clamp(I, -35, 55);
      const Te = this.Kt * (I - Math.sign(this.om[i]) * (this.fc.armed ? Q.I0 : 0.6));
      this.cur[i] = I;
      const dom = (Te - Qa) / Q.J;
      this.om[i] = Math.max(0, this.om[i] + dom * dt);
      amps += duty * I * (I > 0 ? 1 : 0.6);
      // forces at the hub
      const nx = Vh > 0.01 ? vx / Vh : 0,
        nz = Vh > 0.01 ? vz / Vh : 0,
        fx = -H * nx,
        fz = -H * nz;
      F[0] += fx;
      F[1] += T;
      F[2] += fz;
      M[0] += a[1] * fz - a[2] * T;
      M[1] += a[2] * fx - a[0] * fz;
      M[2] += a[0] * T - a[1] * fx;
      M[1] += -s * (Qa + Q.J * dom); // drag torque + rotor acceleration reaction
      M[0] += s * -nx * Mr * 0.25;
      M[2] += s * nz * Mr * -0.25; // advancing-blade hub moment (partly relieved by blade flex)
      const Hz = s * Q.J * this.om[i];
      M[0] -= -w[2] * Hz;
      M[2] -= w[0] * Hz; // gyroscopic
    }
    this.amps = Math.max(0.6, amps);
    if (!this.infiniteBattery) this.used += (this.amps * dt) / 3.6;
    this.turb += (turb - this.turb) * dt * 30;
    this.vrs += (vrsMax - this.vrs) * dt * 30;
    // --- body drag (flat-plate per axis) and aerodynamic rate damping
    const sp = Math.hypot(vb[0], vb[1], vb[2]),
      hq = 0.5 * RHO;
    for (let i = 0; i < 3; i++) F[i] -= hq * Q.cda[i] * vb[i] * (0.65 * sp + 0.35 * Math.abs(vb[i]));
    M[0] += -0.0018 * vb[2] * sp * 0.012 - w[0] * 2.2e-4;
    M[1] -= w[1] * 3e-4;
    M[2] -= w[2] * 2.0e-4;
    const fw = this.toW(F);
    this.acc = F.map((f) => f / Q.mass);
    this.gforce += (Math.hypot(...this.acc) / G - this.gforce) * dt * 40;
    for (let i = 0; i < 3; i++) this.v[i] += (fw[i] / Q.mass - (i === 1 ? G : 0)) * dt;
    const I = Q.I,
      L = [I[0] * w[0], I[1] * w[1], I[2] * w[2]];
    w[0] += ((M[0] - (w[1] * L[2] - w[2] * L[1])) / I[0]) * dt;
    w[1] += ((M[1] - (w[2] * L[0] - w[0] * L[2])) / I[1]) * dt;
    w[2] += ((M[2] - (w[0] * L[1] - w[1] * L[0])) / I[2]) * dt;
    if (this.world && this.k % 4 === 0) this.collide(dt * 4);
    for (let i = 0; i < 3; i++) this.p[i] += this.v[i] * dt;
    const [x, y, z, ww] = this.r,
      hx = (w[0] * dt) / 2,
      hy = (w[1] * dt) / 2,
      hz = (w[2] * dt) / 2;
    let nx = x + ww * hx + y * hz - z * hy,
      ny = y + ww * hy + z * hx - x * hz,
      nz = z + ww * hz + x * hy - y * hx,
      nw = ww - x * hx - y * hy - z * hz;
    const n = 1 / Math.sqrt(nx * nx + ny * ny + nz * nz + nw * nw);
    this.r = [nx * n, ny * n, nz * n, nw * n];
    this.updateMatrix();
    if (sp > this.maxSpeed) this.maxSpeed = sp;
  }
  collide(dt) {
    // sphere set vs. nearby triangles (gathered once per frame by the world)
    const S = COL;
    this.contact *= 0.98;
    const tr = this.tris;
    if (!tr.length) return;
    for (let si = 0; si < S.length; si++) {
      const s = S[si],
        o = this.toW(s),
        c = [this.p[0] + o[0], this.p[1] + o[1], this.p[2] + o[2]],
        rad = s[3];
      let best = 1e9,
        bn = null;
      for (let k = 0; k < tr.length; k += 9) {
        const cp = closest(c, tr, k),
          dx = c[0] - cp[0],
          dy = c[1] - cp[1],
          dz = c[2] - cp[2],
          d = dx * dx + dy * dy + dz * dz;
        if (d < best) {
          best = d;
          bn = [dx, dy, dz];
        }
      }
      const d = Math.sqrt(best);
      if (d >= rad || d < 1e-6) continue;
      const n = bn.map((v) => v / d),
        pen = rad - d;
      const wW = this.toW(this.w),
        vc = [
          this.v[0] + wW[1] * o[2] - wW[2] * o[1],
          this.v[1] + wW[2] * o[0] - wW[0] * o[2],
          this.v[2] + wW[0] * o[1] - wW[1] * o[0],
        ];
      const vn = vc[0] * n[0] + vc[1] * n[1] + vc[2] * n[2];
      for (let i = 0; i < 3; i++) this.p[i] += n[i] * pen * 0.35;
      this.contact = 1;
      if (vn < 0) {
        const im = this.invMass(o, n),
          e = vn < -0.6 ? 0.32 : 0,
          j = (-(1 + e) * vn) / im;
        this.impulse(o, n, j);
        const vt = [vc[0] - vn * n[0], vc[1] - vn * n[1], vc[2] - vn * n[2]],
          vl = Math.hypot(...vt);
        if (vl > 1e-4) {
          const t = vt.map((v) => v / vl),
            jt = Math.min(vl / this.invMass(o, t), 0.45 * j + 0.02 * this.q.mass * dt * G);
          this.impulse(o, t, -jt);
        }
        if (vn < -0.7) this.onImpact?.(-vn, si, c);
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
    const c = [o[1] * n[2] - o[2] * n[1], o[2] * n[0] - o[0] * n[2], o[0] * n[1] - o[1] * n[0]],
      b = this.toB(c),
      I = this.q.I;
    return 1 / this.q.mass + (b[0] * b[0]) / I[0] + (b[1] * b[1]) / I[1] + (b[2] * b[2]) / I[2];
  }
  impulse(o, n, j) {
    for (let i = 0; i < 3; i++) this.v[i] += (n[i] * j) / this.q.mass;
    const c = [
        (o[1] * n[2] - o[2] * n[1]) * j,
        (o[2] * n[0] - o[0] * n[2]) * j,
        (o[0] * n[1] - o[1] * n[0]) * j,
      ],
      b = this.toB(c),
      I = this.q.I;
    this.w[0] += b[0] / I[0];
    this.w[1] += b[1] / I[1];
    this.w[2] += b[2] / I[2];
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
function closest(p, t, k) {
  // Ericson, closest point on triangle
  const ax = t[k],
    ay = t[k + 1],
    az = t[k + 2],
    abx = t[k + 3] - ax,
    aby = t[k + 4] - ay,
    abz = t[k + 5] - az,
    acx = t[k + 6] - ax,
    acy = t[k + 7] - ay,
    acz = t[k + 8] - az,
    apx = p[0] - ax,
    apy = p[1] - ay,
    apz = p[2] - az;
  const d1 = abx * apx + aby * apy + abz * apz,
    d2 = acx * apx + acy * apy + acz * apz;
  if (d1 <= 0 && d2 <= 0) return [ax, ay, az];
  const bpx = apx - abx,
    bpy = apy - aby,
    bpz = apz - abz,
    d3 = abx * bpx + aby * bpy + abz * bpz,
    d4 = acx * bpx + acy * bpy + acz * bpz;
  if (d3 >= 0 && d4 <= d3) return [ax + abx, ay + aby, az + abz];
  const vc = d1 * d4 - d3 * d2;
  if (vc <= 0 && d1 >= 0 && d3 <= 0) {
    const v = d1 / (d1 - d3);
    return [ax + v * abx, ay + v * aby, az + v * abz];
  }
  const cpx = apx - acx,
    cpy = apy - acy,
    cpz = apz - acz,
    d5 = abx * cpx + aby * cpy + abz * cpz,
    d6 = acx * cpx + acy * cpy + acz * cpz;
  if (d6 >= 0 && d5 <= d6) return [ax + acx, ay + acy, az + acz];
  const vb = d5 * d2 - d1 * d6;
  if (vb <= 0 && d2 >= 0 && d6 <= 0) {
    const w = d2 / (d2 - d6);
    return [ax + w * acx, ay + w * acy, az + w * acz];
  }
  const va = d3 * d6 - d5 * d4;
  if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) {
    const w = (d4 - d3) / (d4 - d3 + d5 - d6);
    return [ax + abx + w * (acx - abx), ay + aby + w * (acy - aby), az + abz + w * (acz - abz)];
  }
  const dn = 1 / (va + vb + vc),
    v = vb * dn,
    w = vc * dn;
  return [ax + abx * v + acx * w, ay + aby * v + acy * w, az + abz * v + acz * w];
}
