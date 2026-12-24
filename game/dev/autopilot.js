// Dev check: flies a course with normal stick inputs in acro. A* route through free space, then a geometric attitude controller.
const pt = (p, t, i) => {
  // squared distance point–triangle (Ericson)
  const s = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
    d = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
    A = [t[i], t[i + 1], t[i + 2]],
    B = [t[i + 3], t[i + 4], t[i + 5]],
    C = [t[i + 6], t[i + 7], t[i + 8]],
    ab = s(B, A),
    ac = s(C, A),
    ap = s(p, A),
    d1 = d(ab, ap),
    d2 = d(ac, ap);
  const D = (u, v) => {
    const q = s(
      p,
      [0, 1, 2].map((k) => A[k] + ab[k] * u + ac[k] * v),
    );
    return d(q, q);
  };
  if (d1 <= 0 && d2 <= 0) return D(0, 0);
  const bp = s(p, B),
    d3 = d(ab, bp),
    d4 = d(ac, bp);
  if (d3 >= 0 && d4 <= d3) return D(1, 0);
  const vc = d1 * d4 - d3 * d2;
  if (vc <= 0 && d1 >= 0 && d3 <= 0) return D(d1 / (d1 - d3), 0);
  const cp = s(p, C),
    d5 = d(ab, cp),
    d6 = d(ac, cp);
  if (d6 >= 0 && d5 <= d6) return D(0, 1);
  const vb = d5 * d2 - d1 * d6;
  if (vb <= 0 && d2 >= 0 && d6 <= 0) return D(0, d2 / (d2 - d6));
  const va = d3 * d6 - d5 * d4;
  if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) {
    const w = (d4 - d3) / (d4 - d3 + d5 - d6);
    return D(1 - w, w);
  }
  const n = 1 / (va + vb + vc);
  return D(vb * n, vc * n);
};
const T0 = [];
export const clear = (col, p, R) => {
  col.gather(p, R, T0);
  for (let i = 0; i < T0.length; i += 9) if (pt(p, T0, i) < R * R) return false;
  return true;
};
export function route(col, a, b, R = 0.45, H = 0.9, max = 90000) {
  const memo = new Map(),
    tr = [],
    key = (x, y, z) => x + ',' + y + ',' + z,
    P = (i) => [a[0] + i[0] * H, a[1] + i[1] * H, a[2] + i[2] * H];
  const free = (i) => {
    const k = key(...i);
    let v = memo.get(k);
    if (v === undefined) {
      const p = P(i);
      v = p[1] > 0.4 && clear(col, p, R);
      memo.set(k, v);
    }
    return v;
  };
  const g = b.map((v, i) => Math.round((v - a[i]) / H)),
    h = (n) => Math.hypot(n[0] - g[0], n[1] - g[1], n[2] - g[2]) * 1.4,
    heap = [],
    push = (f, n) => {
      heap.push([f, n]);
      let i = heap.length - 1;
      while (i) {
        const p = (i - 1) >> 1;
        if (heap[p][0] <= heap[i][0]) break;
        [heap[p], heap[i]] = [heap[i], heap[p]];
        i = p;
      }
    },
    pop = () => {
      const t = heap[0],
        l = heap.pop();
      if (heap.length) {
        heap[0] = l;
        let i = 0;
        for (;;) {
          let c = 2 * i + 1;
          if (c >= heap.length) break;
          if (c + 1 < heap.length && heap[c + 1][0] < heap[c][0]) c++;
          if (heap[i][0] <= heap[c][0]) break;
          [heap[i], heap[c]] = [heap[c], heap[i]];
          i = c;
        }
      }
      return t;
    };
  const G = new Map([[key(0, 0, 0), 0]]),
    from = new Map();
  push(h([0, 0, 0]), [0, 0, 0]);
  let n = 0;
  while (heap.length && n++ < max) {
    const [, c] = pop(),
      ck = key(...c);
    if (Math.abs(c[0] - g[0]) + Math.abs(c[1] - g[1]) + Math.abs(c[2] - g[2]) <= 1) {
      const o = [b];
      let k = ck,
        q = c;
      while (from.has(k)) {
        o.unshift(P(q));
        q = from.get(k);
        k = key(...q);
      }
      return o;
    }
    for (let dx = -1; dx <= 1; dx++)
      for (let dy = -1; dy <= 1; dy++)
        for (let dz = -1; dz <= 1; dz++) {
          if (!dx && !dy && !dz) continue;
          const m = [c[0] + dx, c[1] + dy, c[2] + dz];
          const d = G.get(ck) + Math.hypot(dx, dy, dz),
            mk = key(...m);
          if (G.has(mk) && G.get(mk) <= d) continue;
          if (!free(m)) continue;
          G.set(mk, d);
          from.set(mk, c);
          push(d + h(m), m);
        }
  }
  return null;
}
const inv = (w, c, m) => {
  const s = Math.sign(w),
    a = Math.abs(w),
    k = m - c;
  return s * Math.min(1, (-c + Math.sqrt(c * c + 4 * k * a)) / (2 * k));
};
export async function fly(game, id, o = {}) {
  const T = game.THREE,
    V = (a) => new T.Vector3(...a);
  if (!game.course || game.course.id !== id) {
    game.audio.start = async () => {};
    await game.start(id, () => {});
  } else game.restart();
  game.manual = true;
  game.mode = 'acro';
  game.q.fc.mode = 'acro';
  const q = game.q,
    log = { id, hits: 0, maxV: 0 };
  const oi = q.onImpact;
  q.onImpact = (v) => {
    log.hits++;
    log.last = v.toFixed(1);
  };
  const rc = { roll: 0, pitch: 0, yaw: 0, thr: 0 },
    op = game.input.poll;
  game.input.poll = () => {
    Object.assign(game.input.v, rc);
    return rc;
  };
  q.fc.armed = true;
  let pts = [],
    stepK = -1,
    trick = 0,
    vmax = o.v || 5;
  const col = game.map.col,
    lim = o.limit || 150;
  let I = V([0, 0, 0]);
  const goal = () => {
    const s = game.cur();
    pts = [];
    if (!s) return;
    if (s.t === 'gate') {
      const e = game.map.gates.list[s.i],
        n = V([0, 0, 1]).transformDirection(e.g.matrixWorld).multiplyScalar(s.dir),
        c = e.center.clone();
      const A = c.clone().addScaledVector(n, 1.5),
        B = c.clone().addScaledVector(n, -1.5);
      const r =
        route(col, q.p, A.toArray(), 0.5, 1.0, 60000) ||
        route(col, q.p, A.toArray(), 0.36, 0.7, 250000) ||
        route(col, q.p, A.toArray(), 0.26, 0.45, 250000);
      if (!r) {
        (log.noRoute = log.noRoute || []).push(game.step);
      }
      pts = [
        ...(r || [A.toArray()]).filter((_, i, L) => i % 2 === 0 || i === L.length - 1),
        c.toArray(),
        B.toArray(),
      ];
    } else pts = [[s.p ? s.p[0] : q.p[0], s.t === 'land' ? 0.0 : s.p ? s.p[1] : 2.2, s.p ? s.p[2] : q.p[2]]];
  };
  let y1 = q.p[1];
  let up0 = false;
  let t = 0;
  const dt = 1 / 60,
    t0 = performance.now();
  while (t < lim && !game.done && performance.now() - t0 < 60000) {
    const k = game.lap * 100 + game.step;
    if (k !== stepK) {
      stepK = k;
      goal();
    }
    const s = game.cur();
    const p = V(q.p),
      v = V(q.v);
    if (!o.nofix && t - (log.lr || 0) > 6 && Math.hypot(...q.v) < 0.3 && up0 && s && s.t === 'gate') {
      log.lr = t;
      (log.stuck = log.stuck || []).push(game.step + '@' + q.p.map((x) => x.toFixed(1)));
      if (q.m[4] < 0.3) {
        q.reset([q.p[0], q.p[1] + 0.25, q.p[2]], 0);
        q.fc.mode = 'acro';
        q.fc.armed = true;
      }
      up0 = false;
      y1 = q.p[1];
      goal();
    }
    while (pts.length > 1 && p.distanceTo(V(pts[0])) < 0.55) pts.shift();
    if (!pts.length) {
      if (s) goal();
      else break;
    }
    const w = V(pts[0]),
      e = w.clone().sub(p),
      L = e.length();
    const vd = e.clone().multiplyScalar(Math.min(vmax, L * (pts.length > 1 ? 3.2 : 1.6)) / Math.max(L, 1e-3));
    if (s && s.t === 'land') {
      const d = Math.hypot(e.x, e.z);
      vd.y = d < 0.4 ? (q.p[1] > 0.3 ? -0.7 : -0.35) : 0;
    }
    I.addScaledVector(vd.clone().sub(v), dt * 0.8).clampLength(0, 3);
    const a = vd.clone().sub(v).multiplyScalar(3.6).add(I).clampLength(0, 13);
    a.y += 9.81;
    const up = V([q.m[1], q.m[4], q.m[7]]),
      z = a.clone().normalize(),
      ax = up.clone().cross(z),
      ang = Math.atan2(ax.length(), up.dot(z));
    ax.normalize().multiplyScalar(ang * 9);
    let wb = q.toB(ax.toArray());
    const f = V([-q.m[2], 0, -q.m[8]]).normalize();
    wb[1] = 0;
    rc.pitch = inv(-wb[0] * 57.3, 70, 670);
    rc.roll = inv(-wb[2] * 57.3, 70, 670);
    rc.yaw = inv(q.w[1] * 0, 70, 670);
    const T_ = Math.max(0, a.dot(up)) * q.q.mass;
    rc.thr = Math.max(
      0,
      Math.min(
        1,
        ((Math.sqrt(T_ / 4 / 1.27e-6) / (q.q.Kv * 0.10472 * (q.vbat - 0.6))) * 1.17 - 0.055) / 0.945,
      ),
    );
    if (s && s.t === 'land' && q.p[1] < 0.1) {
      rc.thr = 0;
      rc.roll = rc.pitch = 0;
      I.set(0, 0, 0);
    }
    if (q.p[1] < y1 + 0.35 && !up0) {
      rc.roll = rc.pitch = rc.yaw = 0;
      rc.thr = 0.36;
      I.set(0, 0, 0);
    } else up0 = true;
    if (q.m[4] < -0.3 && Math.hypot(...q.v) < 0.2) log.upside = +t.toFixed(1);
    if (s && s.t === 'trick') {
      trick += dt;
      if (trick > 1.0) {
        if (trick < 1.22) {
          rc.thr = 0.75;
        } else {
          rc.thr = 0.12;
          rc[s.axis] = 1;
        }
        if (trick > 1.22 + (s.axis === 'roll' ? 1.25 : 0.62)) trick = -0.4;
      }
    } else trick = 0;
    const sh = o.shots && o.shots.length && t >= o.shots[0];
    if (o.shots && t > (o.shots[0] || 1e9) - 0.5) game.tick(dt);
    else game.tick(dt, true);
    if (sh) {
      o.shots.shift();
      await o.png(id + '_' + t.toFixed(0) + '.png');
    }
    t += dt;
    log.maxV = Math.max(log.maxV, Math.hypot(...q.v));
    if (game.crashT) {
      log.crash = true;
      break;
    }
    if (t % 5 < dt) await 0;
  }
  game.input.poll = op;
  q.onImpact = oi;
  log.done = game.done;
  log.t = +game.time.toFixed(1);
  log.step = `${game.lap}/${game.step}`;
  log.maxV = +(log.maxV * 3.6).toFixed(0);
  log.pos = q.p.map((x) => +x.toFixed(1)).join(',');
  log.fly = +t.toFixed(0);
  log.ms = Math.round(performance.now() - t0);
  return log;
}
