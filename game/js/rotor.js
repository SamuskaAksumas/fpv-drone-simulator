// Blade-element rotor tables + dynamic inflow. SI units.
// Reference prop: 51433 tri-blade. Bench reference: 2207 1950KV, 23.1 V -> 31268 rpm, 13.33 N, 36.1 A.
export const RHO = 1.225;
const NL = 72,
  NM = 28,
  L0 = -0.6,
  L1 = 0.9,
  M1 = 1.0;

function section(alpha, a, cd0) {
  // lift / drag of a thin cambered section incl. stall
  const as = 0.24,
    w = 1 / (1 + Math.exp((Math.abs(alpha) - as) * 28));
  const s = Math.sin(alpha),
    c = Math.cos(alpha);
  const cl = w * a * alpha + (1 - w) * 1.15 * 2 * s * c;
  const cd = w * (cd0 + 0.9 * alpha * alpha) + (1 - w) * (0.08 + 1.9 * s * s);
  return [cl, cd];
}

export class RotorModel {
  constructor(p = {}) {
    this.R = p.R ?? 0.0648;
    this.pitch = p.pitch ?? 0.11;
    this.chord = p.chord ?? 0.0125;
    this.B = p.B ?? 3;
    this.A = Math.PI * this.R * this.R;
    this.a = 5.0;
    this.cd0 = 0.03;
    this.a0 = 0.035;
    this.calibrate(p.refT ?? 13.33, p.refQ ?? 0.176, p.refW ?? 3274);
    this.build();
  }
  coeffs(lam, mu) {
    // returns CT, CQ, CH, CMroll normalised by rho*A*(wR)^2[*R]
    const Nr = 14,
      Np = 16;
    let T = 0,
      Q = 0,
      H = 0,
      M = 0;
    const x0 = 0.18,
      x1 = 0.975;
    for (let i = 0; i < Nr; i++) {
      const x = x0 + ((x1 - x0) * (i + 0.5)) / Nr;
      const th = Math.atan(this.pitch / (2 * Math.PI * this.R * x));
      const cx = this.chord * (x < 0.5 ? 0.75 + 0.5 * x : 1.0 - 0.55 * (x - 0.5));
      for (let j = 0; j < Np; j++) {
        const psi = (2 * Math.PI * (j + 0.5)) / Np,
          sp = Math.sin(psi);
        const ut = x + mu * sp,
          up = lam,
          W2 = ut * ut + up * up;
        const phi = Math.atan2(up, Math.abs(ut) + 1e-4);
        const rev = ut < 0 ? -0.6 : 1;
        const [cl, cd] = section(th - phi + this.a0, this.a, this.cd0);
        const c = Math.cos(phi),
          s = Math.sin(phi);
        const dT = W2 * (cl * c - cd * s) * cx * (rev > 0 ? 1 : 0.4),
          dD = W2 * (cl * s + cd * c) * cx * rev;
        T += dT;
        Q += dD * x;
        H += dD * sp;
        M += dT * x * sp;
      }
    }
    const k = (0.5 * this.B * this.R * ((x1 - x0) / Nr)) / Np / this.A;
    return [T * k, Q * k, H * k, M * k];
  }
  hoverSolve(wR) {
    // static inflow equilibrium
    let vi = 0.08 * wR;
    for (let n = 0; n < 60; n++) {
      const ct = Math.max(1e-5, this.coeffs(vi / wR, 0)[0]);
      vi += 0.4 * (wR * Math.sqrt(ct / 2) * 1.08 - vi);
    }
    return vi;
  }
  calibrate(T, Q, w) {
    const wR = w * this.R,
      q = RHO * this.A * wR * wR;
    for (let n = 0; n < 30; n++) {
      const vi = this.hoverSolve(wR),
        c = this.coeffs(vi / wR, 0);
      this.chord *= Math.pow(T / (c[0] * q), 0.6);
      this.cd0 = Math.max(0.004, this.cd0 + (0.5 * (Q / (q * this.R) - c[1])) / 0.045);
    }
  }
  build() {
    this.tab = new Float32Array(NL * NM * 4);
    for (let m = 0; m < NM; m++)
      for (let l = 0; l < NL; l++)
        this.tab.set(this.coeffs(L0 + ((L1 - L0) * l) / (NL - 1), (M1 * m) / (NM - 1)), (m * NL + l) * 4);
    this.out = new Float64Array(4);
  }
  look(lam, mu) {
    let l = ((lam - L0) / (L1 - L0)) * (NL - 1),
      m = (mu / M1) * (NM - 1);
    l = l < 0 ? 0 : l > NL - 1.001 ? NL - 1.001 : l;
    m = m > NM - 1.001 ? NM - 1.001 : m;
    const li = l | 0,
      mi = m | 0,
      fl = l - li,
      fm = m - mi,
      t = this.tab,
      o = this.out,
      a = (mi * NL + li) * 4,
      b = a + NL * 4;
    for (let k = 0; k < 4; k++)
      o[k] =
        (t[a + k] * (1 - fl) + t[a + 4 + k] * fl) * (1 - fm) + (t[b + k] * (1 - fl) + t[b + 4 + k] * fl) * fm;
    return o;
  }
}
