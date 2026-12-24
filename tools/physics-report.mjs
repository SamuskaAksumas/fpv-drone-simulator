import { performance } from 'perf_hooks';
import { Quad, QUAD } from '../game/js/physics.js';
import { RotorModel, RHO } from '../game/js/rotor.js';
const only = process.argv[2];
const T = {};
const run = (q, s, rc, cb) => {
  const n = Math.round(s / q.dt);
  for (let i = 0; i < n; i++) {
    const r = typeof rc === 'function' ? rc(i * q.dt, q) : rc;
    q.step(r);
    cb?.(i * q.dt, q);
  }
};
const mk = (o = {}) => {
  const q = new Quad();
  q.reset([0, o.h ?? 50, 0]);
  q.fc.armed = true;
  q.fc.airActive = true;
  q.fc.mode = o.mode ?? 'acro';
  q.infiniteBattery = true;
  return q;
};
const RC = (thr = 0, roll = 0, pitch = 0, yaw = 0) => ({ thr, roll, pitch, yaw });
T.bench = () => {
  for (const [V, d, rpm, g, A] of [
    [23.1, 1, 31268, 1359, 36.1],
    [23.9, 0.5, 18301, 497, 12],
  ]) {
    const q = mk();
    q.rotor;
    let om = 1000,
      vi = 5;
    const rot = q.rotor,
      R = rot.R,
      ar = rot.A;
    let Tt = 0,
      I = 0;
    for (let i = 0; i < 20000; i++) {
      const dt = 1 / 4000,
        wR = om * R,
        c = rot.look(vi / wR, 0),
        qq = RHO * ar * wR * wR;
      Tt = c[0] * qq;
      const Tm = (2 * RHO * ar * vi * Math.abs(vi)) / 1.17;
      vi += (dt * (Tt - Tm)) / (8.9e-4 + dt * 2);
      I = (d * V - om / (QUAD.Kv * 0.1047198)) / QUAD.Rm;
      om += ((q.Kt * (I - QUAD.I0) - c[1] * qq * R) / QUAD.J) * dt;
    }
    console.log(
      `bench duty ${d}: rpm ${(om * 9.5493).toFixed(0)} (real ${rpm})  thrust ${(Tt / 0.00981).toFixed(0)}g (real ${g})  motor A ${I.toFixed(1)}`,
    );
  }
};
T.hover = () => {
  let lo = 0,
    hi = 1;
  for (let n = 0; n < 14; n++) {
    const m = (lo + hi) / 2,
      q = mk();
    run(q, 2.5, RC(m));
    q.v[1] > 0 ? (hi = m) : (lo = m);
  }
  const q = mk();
  run(q, 3, RC(hi));
  console.log(
    `hover throttle ${(hi * 100).toFixed(1)}%  rpm ${(q.om[0] * 9.55).toFixed(0)}  amps ${q.amps.toFixed(1)}  vi ${q.vi[0].toFixed(1)} m/s  flight time ${(((1300 * 0.8) / 1000 / q.amps) * 60).toFixed(1)} min`,
  );
};
T.punch = () => {
  const q = mk();
  run(q, 1.0, RC(0.24));
  q.v = [0, 0, 0];
  let t100 = 0;
  run(q, 3, RC(1), (t, q) => {
    if (!t100 && q.v[1] > 27.8) t100 = t;
  });
  console.log(
    `punch-out: 0-100 km/h vertical ${t100.toFixed(2)} s, climb ${(q.v[1] * 3.6).toFixed(0)} km/h, ${q.amps.toFixed(0)} A, vbat ${q.vbat.toFixed(1)} V, T/W ${(q.T.reduce((a, b) => a + b) / 9.81 / QUAD.mass).toFixed(1)}`,
  );
};
T.top = () => {
  const q = mk({ mode: 'angle', h: 500 });
  q.fc.t.angleLimit = 90;
  let ti = 0.75;
  run(q, 14, (t, q) => {
    const e = -q.v[1];
    ti = Math.max(0.3, Math.min(0.93, ti - e * 2e-6));
    return RC(1, 0, ti);
  });
  console.log(
    `level top speed ${(Math.hypot(q.v[0], q.v[2]) * 3.6).toFixed(0)} km/h (vy ${q.v[1].toFixed(1)}) tilt ${q.attitude().pitch.toFixed(0)} deg, rpm ${(q.om[0] * 9.55).toFixed(0)}`,
  );
};
T.step = () => {
  for (const [n, ax] of [
    ['roll', 0],
    ['pitch', 1],
    ['yaw', 2],
  ]) {
    const q = mk();
    run(q, 1, RC(0.3));
    let t50 = 0,
      t90 = 0,
      pk = 0,
      sumEnd = 0,
      c = 0;
    const u = [0, 0, 0];
    u[ax] = 0.8;
    const tgt = (() => {
      const x = 0.8;
      return x * 70 + 600 * x * x;
    })();
    run(q, 0.5, RC(0.3, ...u), (t, q) => {
      const g = [-q.w[2], -q.w[0], -q.w[1]][ax] * 57.3;
      if (!t50 && g > tgt * 0.5) t50 = t;
      if (!t90 && g > tgt * 0.9) t90 = t;
      pk = Math.max(pk, g);
      if (t > 0.35) {
        sumEnd += g;
        c++;
      }
    });
    const h = [];
    run(q, 0.4, RC(0.3), (t, q) => h.push([-q.w[2], -q.w[0], -q.w[1]][ax] * 57.3));
    const tail = h.slice(1000);
    const rms = Math.sqrt(tail.reduce((a, b) => a + b * b, 0) / tail.length);
    console.log(
      `${n} step to ${tgt.toFixed(0)}: t50 ${(t50 * 1e3).toFixed(0)}ms t90 ${(t90 * 1e3).toFixed(0)}ms peak ${pk.toFixed(0)} settled ${(sumEnd / c).toFixed(0)}; stop: bounceback ${Math.min(...h).toFixed(0)} deg/s, residual ${rms.toFixed(1)}`,
    );
  }
};
T.wash = () => {
  const rms = (q, s, rc) => {
    let a = 0,
      n = 0;
    run(q, s, rc, (t, q) => {
      a += q.w[0] ** 2 + q.w[2] ** 2;
      n++;
    });
    return Math.sqrt(a / n) * 57.3;
  };
  let q = mk();
  run(q, 1, RC(0.24));
  const hov = rms(q, 0.7, RC(0.24));
  q = mk();
  run(q, 1, RC(0.24));
  run(q, 0.9, RC(0));
  const v = q.v[1];
  const drop = rms(q, 0.6, RC(0.45));
  const tb = q.turb;
  q = mk();
  run(q, 0.5, RC(0.24));
  q.v = [0, 0, -16];
  const fwd = rms(q, 0.6, RC(0.24));
  q = mk();
  run(q, 1, RC(0.24));
  run(q, 1.2, RC(0.17));
  const dn = rms(q, 2, (t, q) => RC(q.v[1] > -5 ? 0.17 : 0.225));
  console.log(
    `gyro shake rms: hover ${hov.toFixed(1)}, clean forward ${fwd.toFixed(1)}, vertical descent through own wash ${dn.toFixed(1)}, drop at ${v.toFixed(0)} m/s then catch ${drop.toFixed(1)} deg/s`,
  );
};
T.fall = () => {
  const q = mk({ h: 900 });
  q.fc.armed = false;
  run(q, 12, RC(0));
  console.log(`disarmed terminal fall ${(-q.v[1] * 3.6).toFixed(0)} km/h`);
};
T.ground = () => {
  const th = (h) => {
    const q = mk();
    q.hAGL = [h, h, h, h];
    run(q, 1, RC(0.25), (t, q) => {
      q.v = [0, 0, 0];
    });
    return q.T[0];
  };
  console.log(`ground effect at 5 cm: +${((th(0.05) / th(9) - 1) * 100).toFixed(0)}% thrust`);
};
T.crash = () => {
  const q = mk({ h: 2 });
  q.world = {};
  q.tris = [-9, 0, -9, 9, 0, 9, 9, 0, -9, -9, 0, -9, -9, 0, 9, 9, 0, 9];
  let hits = 0;
  q.onImpact = () => hits++;
  q.fc.armed = false;
  q.w = [2, 1, 3];
  run(q, 4, RC(0));
  console.log(
    `drop 2 m: rest y=${q.p[1].toFixed(3)} |v|=${Math.hypot(...q.v).toFixed(3)} |w|=${Math.hypot(...q.w).toFixed(3)} impacts ${hits}`,
  );
};
T.assist = () => {
  const q = mk({ mode: 'assist', h: 2 });
  run(q, 4, RC(0.5));
  const a = q.p[1];
  run(q, 2, RC(0.8));
  const b = q.p[1];
  run(q, 3, RC(0.5, 0, 0.4));
  console.log(
    `assist: hold ${a.toFixed(2)} (from 2.00), climbed to ${b.toFixed(2)}, cruise ${(Math.hypot(q.v[0], q.v[2]) * 3.6).toFixed(0)} km/h at y=${q.p[1].toFixed(2)}, vz=${q.v[2].toFixed(1)} (must be <0 = forward)`,
  );
};
T.speed = () => {
  const q = mk();
  const t = performance.now();
  run(q, 5, RC(0.3, 0.1, 0.1));
  console.log(`cost ${((performance.now() - t) / 5 / 60).toFixed(3)} ms per 60 Hz frame`);
};
for (const k of only ? only.split(',') : Object.keys(T))
  try {
    T[k]();
  } catch (e) {
    console.log(k, 'ERR', e.stack.split('\n').slice(0, 3).join(' '));
  }
