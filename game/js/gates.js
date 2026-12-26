// Training obstacles: pop-up arches like the photo, square race gates, hoops, flags, dive gates.
import * as THREE from 'three';
import { makeMat } from './world.js';
const D = Math.PI / 180;
function ribbon(path, w, t) {
  // flat fabric tube following path; w along gate depth, t in-plane
  const P = [],
    N = [],
    U = [],
    I = [];
  const n = path.length;
  let L = 0;
  for (let i = 0; i < n; i++) {
    const a = path[Math.max(0, i - 1)],
      b = path[Math.min(n - 1, i + 1)],
      d = new THREE.Vector3().subVectors(b.p, a.p).normalize(),
      s = path[i].s,
      u = new THREE.Vector3().crossVectors(s, d).normalize();
    if (i) L += path[i].p.distanceTo(path[i - 1].p);
    const m = 8;
    for (let k = 0; k <= m; k++) {
      const g = (k / m) * Math.PI * 2,
        c = Math.sign(Math.cos(g)) * Math.pow(Math.abs(Math.cos(g)), 0.7),
        e = Math.sin(g),
        p = path[i].p
          .clone()
          .addScaledVector(s, (c * w) / 2)
          .addScaledVector(u, (e * t) / 2),
        nn = s
          .clone()
          .multiplyScalar(c * t)
          .addScaledVector(u, e * w)
          .normalize();
      P.push(p.x, p.y, p.z);
      N.push(nn.x, nn.y, nn.z);
      U.push((k / m) * 0.4, L);
    }
  }
  for (let i = 0; i < n - 1; i++)
    for (let k = 0; k < 8; k++) {
      const a = i * 9 + k,
        b = a + 9;
      I.push(a, a + 1, b, a + 1, b + 1, b);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2));
  g.setIndex(I);
  return g;
}
const V = (x, y, z) => new THREE.Vector3(x, y, z),
  Z = V(0, 0, 1),
  Y = V(0, 1, 0),
  P0 = V(0, 0, 0),
  P1 = V(0, 0, 0);
function archPath(w, h, a0 = 0, a1 = 1, n = 40) {
  const o = [];
  for (let i = 0; i <= n; i++) {
    const t = a0 + ((a1 - a0) * i) / n,
      g = Math.PI * t,
      c = Math.cos(g),
      s = Math.sin(g);
    o.push({
      p: V(
        ((-Math.sign(c) * Math.pow(Math.abs(c), 0.8) * w) / 2) * (1 - 0.05 * (1 - s)),
        Math.pow(s, 0.8) * h,
        0,
      ),
      s: Z,
    });
  }
  return o;
}
function basePath(w, n = 32) {
  const o = [];
  for (let i = 0; i <= n; i++) {
    const g = (Math.PI * i) / n;
    o.push({ p: V(-Math.cos(g) * w * 0.47, 0.035, Math.sin(g) * w * 0.5), s: Y });
  }
  return o;
}
export class Gates {
  constructor(ctx) {
    const m = (d) => makeMat(ctx, { rep: 0.5, ...d }, 'dyn');
    this.mat = {
      fab: m({
        tint: [0.95, 0.2, 0.008],
        rough: 0.8,
        def: { DOUBLE: 1, TRANSLUCENT: '.4' },
        probe: ctx.probe,
      }),
      blk: m({ tint: [0.018, 0.018, 0.02], rough: 0.7, probe: ctx.probe, def: { DOUBLE: 1 } }),
      pipe: m({ tint: [0.62, 0.63, 0.63], rough: 0.45, probe: ctx.probe }),
      panel: m({
        tint: [0.05, 0.12, 0.34],
        rough: 0.55,
        probe: ctx.probe,
        def: { DOUBLE: 1, TRANSLUCENT: '.2' },
      }),
      led: m({ tint: [1, 1, 1], emis: [0.1, 2.6, 1.1], def: { DOUBLE: 1, EMIS: 1 }, probe: ctx.probe }),
      pad: m({ tint: [0.9, 0.28, 0.03], rough: 0.8, probe: ctx.probe }),
    };
    this.group = new THREE.Group();
    this.list = [];
  }
  samples() {
    // one small mesh per material, to compile the shaders while the map loads
    const g = new THREE.Group(),
      box = new THREE.BoxGeometry(0.1, 0.1, 0.1);
    for (const m of Object.values(this.mat)) g.add(new THREE.Mesh(box, m));
    return g;
  }
  clear() {
    this.group.traverse((o) => o.geometry?.dispose());
    this.group.clear();
    this.list = [];
  }
  add(d) {
    // d: {k: kind, p: position, yaw, pitch, s: scale of an arch, w, h, d: size, leg: height of the lower edge, hang: height of the ropes}
    const g = new THREE.Group(),
      s = d.s || 1,
      M = this.mat,
      put = (geo, m) => {
        const o = new THREE.Mesh(geo, m);
        g.add(o);
        return o;
      };
    let w,
      h,
      cy,
      round = false;
    const k = d.k || 'arch';
    const seg = [];
    if (k === 'arch') {
      w = 1.62 * s;
      h = 1.46 * s;
      cy = h * 0.5;
      const A = 0.055,
        B = 0.945;
      put(ribbon(archPath(w, h, A, B), 0.175, 0.062), M.fab);
      put(ribbon(archPath(w, h, 0, A + 0.004, 6), 0.1, 0.045), M.blk);
      put(ribbon(archPath(w, h, B - 0.004, 1, 6), 0.1, 0.045), M.blk);
      put(ribbon(basePath(w), 0.115, 0.04), M.fab);
      for (const t of [0.13, 0.5, 0.87]) {
        const q = archPath(w, h, t - 0.012, t + 0.012, 3);
        put(ribbon(q, 0.18, 0.067), M.blk);
      }
      put(
        new THREE.CylinderGeometry(0.006, 0.006, w * 0.94, 6).rotateZ(Math.PI / 2).translate(0, 0.02, 0),
        M.blk,
      );
      for (const q of [-1, 1])
        put(new THREE.CylinderGeometry(0.004, 0.004, 0.16, 5).translate(q * w * 0.49, 0.05, 0.03), M.blk);
      g.led = put(ribbon(archPath(w - 0.05, h - 0.025, 0.08, 0.92), 0.05, 0.012), M.led);
      const a = archPath(w, h, 0, 1, 10);
      for (let i = 0; i < 10; i++) seg.push([a[i].p, a[i + 1].p, 0.07]);
      round = true;
    } else if (k === 'square') {
      w = d.w || 1.6;
      h = d.h || 1.6;
      const b = 0.28,
        y0 = d.leg || 0;
      cy = y0 + h / 2;
      const bar = (x, y, sx, sy, m, dz = 0.02) => {
        put(new THREE.BoxGeometry(sx, sy, dz).translate(x, y, 0), m);
      };
      bar(-w / 2 - b / 2, y0 + h / 2 + b / 2, b, h + b, M.fab);
      bar(w / 2 + b / 2, y0 + h / 2 + b / 2, b, h + b, M.fab);
      bar(0, y0 + h + b / 2, w, b, M.panel);
      if (y0 > 0.2) bar(0, y0 - b / 2, w + 2 * b, b, M.panel);
      for (const q of [-1, 1]) {
        put(
          new THREE.CylinderGeometry(0.017, 0.017, y0 + h + b, 8).translate(
            q * (w / 2 + b),
            (y0 + h + b) / 2,
            0,
          ),
          M.pipe,
        );
        put(
          new THREE.CylinderGeometry(0.017, 0.017, 0.9, 8)
            .rotateX(Math.PI / 2)
            .translate(q * (w / 2 + b), 0.017, 0),
          M.pipe,
        );
      }
      const L = new THREE.Group();
      for (const q of [-1, 1])
        L.add(
          new THREE.Mesh(
            new THREE.BoxGeometry(0.02, h, 0.05).translate(q * (w / 2 - 0.01), y0 + h / 2, 0),
            M.led,
          ),
        );
      L.add(new THREE.Mesh(new THREE.BoxGeometry(w, 0.02, 0.05).translate(0, y0 + h - 0.01, 0), M.led));
      g.add(L);
      g.led = L;
      const a = w / 2 + b / 2,
        B2 = b / 2;
      seg.push(
        [V(-a, y0, 0), V(-a, y0 + h + b, 0), B2],
        [V(a, y0, 0), V(a, y0 + h + b, 0), B2],
        [V(-a, y0 + h + B2, 0), V(a, y0 + h + B2, 0), B2],
      );
      if (y0 > 0.2)
        seg.push(
          [V(-a, y0 - B2, 0), V(a, y0 - B2, 0), B2],
          [V(-w / 2 - b, 0, 0), V(-w / 2 - b, y0, 0), 0.02],
          [V(w / 2 + b, 0, 0), V(w / 2 + b, y0, 0), 0.02],
        );
    } else if (k === 'hoop') {
      w = h = d.d || 1.7;
      cy = 0;
      round = true;
      const n = 48,
        c = [];
      for (let i = 0; i <= n; i++) {
        const a = (i / n) * Math.PI * 2;
        c.push({ p: V((Math.cos(a) * w) / 2, (Math.sin(a) * w) / 2, 0), s: Z });
      }
      put(ribbon(c, 0.12, 0.045), M.fab);
      for (let q = 0; q < 6; q++) {
        const i0 = q * 8;
        put(ribbon(c.slice(i0, i0 + 2), 0.128, 0.054), M.blk);
      }
      g.led = put(
        ribbon(
          c.map((o) => ({ p: o.p.clone().multiplyScalar(0.965), s: Z })),
          0.05,
          0.01,
        ),
        M.led,
      );
      for (let i = 0; i < 12; i++) seg.push([c[i * 4].p, c[i * 4 + 4].p, 0.05]);
      if (d.hang) {
        const top = d.hang - d.p[1];
        for (const q of [-1, 1]) {
          const f = V(q * w * 0.36, w * 0.35, 0);
          put(
            new THREE.CylinderGeometry(0.004, 0.004, top - f.y, 4).translate(f.x, (top + f.y) / 2, 0),
            M.blk,
          );
        }
      }
    } else if (k === 'flag') {
      w = d.w || 0;
      h = d.h || 2.6;
      cy = h / 2;
      const P = [],
        U = [],
        N = [],
        I = [];
      for (let i = 0; i <= 20; i++) {
        const t = i / 20,
          y = 0.35 + t * (h - 0.35),
          wd =
            0.52 *
            Math.pow(Math.sin(Math.PI * Math.min(1, 0.15 + t * 0.85)), 0.6) *
            (t > 0.82 ? Math.sqrt(Math.max(0, 1 - Math.pow((t - 0.82) / 0.18, 2))) : 1);
        P.push(0, y, 0, wd, y, 0.04 * Math.sin(t * 5));
        N.push(0, 0, 1, 0, 0, 1);
        U.push(0, y, wd, y);
      }
      for (let i = 0; i < 20; i++) I.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
      const q = new THREE.BufferGeometry();
      q.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
      q.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
      q.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2));
      q.setIndex(I);
      put(q, M.fab);
      put(new THREE.CylinderGeometry(0.011, 0.015, h, 8).translate(0, h / 2, 0), M.blk);
      put(new THREE.CylinderGeometry(0.2, 0.22, 0.06, 20).translate(0, 0.03, 0), M.blk);
      seg.push([V(0, 0, 0), V(0, h, 0), 0.05]);
    } else if (k === 'pad') {
      w = h = 1;
      cy = 0;
      put(new THREE.CylinderGeometry(0.5, 0.5, 0.008, 40).translate(0, 0.006, 0), M.pad);
      put(new THREE.CylinderGeometry(0.4, 0.4, 0.009, 40).translate(0, 0.0065, 0), M.blk);
      put(new THREE.BoxGeometry(0.09, 0.004, 0.4).translate(-0.13, 0.013, 0), M.pad);
      put(new THREE.BoxGeometry(0.09, 0.004, 0.4).translate(0.13, 0.013, 0), M.pad);
      put(new THREE.BoxGeometry(0.2, 0.004, 0.09).translate(0, 0.013, 0), M.pad);
    }
    g.position.set(...d.p);
    g.rotation.set((d.pitch || 0) * D, (d.yaw || 0) * D, 0, 'YXZ');
    g.updateMatrixWorld(true);
    if (g.led) g.led.visible = false;
    const tris = [];
    let r = 0;
    for (const [a0, b0, t] of seg) {
      const a = a0.clone().applyMatrix4(g.matrixWorld),
        b = b0.clone().applyMatrix4(g.matrixWorld),
        dd = b.clone().sub(a).normalize(),
        u = new THREE.Vector3()
          .crossVectors(dd, Math.abs(dd.y) > 0.9 ? V(1, 0, 0) : Y)
          .normalize()
          .multiplyScalar(t),
        v = new THREE.Vector3().crossVectors(dd, u).normalize().multiplyScalar(t);
      for (const e of [u, v]) {
        const q = [a.clone().sub(e), a.clone().add(e), b.clone().add(e), b.clone().sub(e)];
        for (const i of [0, 1, 2, 0, 2, 3]) tris.push(q[i].x, q[i].y, q[i].z);
      }
      r = Math.max(r, a.distanceTo(g.position), b.distanceTo(g.position));
    }
    const e = {
      d,
      g,
      w: w || 1,
      h: h || 1,
      cy,
      round,
      inv: g.matrixWorld.clone().invert(),
      tris,
      c: d.p,
      r: r + 0.2,
      k,
    };
    e.center = V(0, cy, 0).applyMatrix4(g.matrixWorld);
    e.mid = e.center.toArray();
    this.group.add(g);
    this.list.push(e);
    return e;
  }
  passed(e, a, b) {
    // returns +1 / -1 if segment a->b crosses the opening
    const p = P0.set(a[0], a[1], a[2]).applyMatrix4(e.inv),
      q = P1.set(b[0], b[1], b[2]).applyMatrix4(e.inv);
    if (p.z * q.z > 0 || p.z === q.z) return 0;
    const t = p.z / (p.z - q.z),
      x = p.x + (q.x - p.x) * t,
      y = p.y + (q.y - p.y) * t - e.cy;
    if (e.k === 'hoop') {
      if (Math.hypot(x, y) > e.w / 2) return 0;
    } else if (Math.abs(x) > e.w / 2 || Math.abs(y) > e.h / 2 + 0.02) return 0;
    return p.z > q.z ? 1 : -1;
  }
  highlight(i) {
    this.list.forEach((e, k) => {
      if (e.g.led) e.g.led.visible = k === i;
    });
  }
}
