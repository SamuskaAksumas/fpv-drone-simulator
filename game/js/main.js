import * as THREE from 'three';
import { Quad } from './physics.js';
import { DEFAULT_TUNE, actualRate } from './fc.js';
import { loadBin, buildMeshes, loadHDR, Collider, shared, setAniso } from './world.js';
import { MAPS, DRONE } from './maps.js';
import { ALB } from './albedo.js';
import { Post } from './post.js';
import { Gates } from './gates.js';
import { COURSES, LEVELS } from './courses.js';
import { Input } from './input.js';
import { Audio } from './audio.js';
import { buildScenery, buildVeg } from './scenery.js';
import { UI } from './ui.js';
const store = (k, d) => {
  try {
    return { ...d, ...JSON.parse(localStorage.getItem(k) || '{}') };
  } catch {
    return { ...d };
  }
};
export const DEF = {
  fov: 118,
  tilt: 26,
  video: 'digital',
  quality: 'high',
  blur: 1,
  vol: 0.8,
  persp: 'onboard',
  rate: 670,
  center: 70,
  expo: 0,
  battery: false,
  wind: 1,
  osd: true,
  hints: true,
  mouse: false,
  mode: '',
};
const Q = {
  low: { rs: 0.75, msaa: 2, an: 4 },
  medium: { rs: 1, msaa: 4, an: 8 },
  high: { rs: 1.2, msaa: 4, an: 16 },
  ultra: { rs: 1.5, msaa: 4, an: 16 },
};
const keepClear = () =>
  COURSES.filter((c) => c.map === 'steel').flatMap((c) => {
    const [x, z, y = 0] = c.spawn,
      a = (y * Math.PI) / 180;
    return [
      [x, z, 5, 2.2],
      [x + Math.sin(a) * 6, z - Math.cos(a) * 6, 5, 1.5],
      ...c.gates.filter((g) => g.p[1] < 9).map((g) => [g.p[0], g.p[2], 5, 1.2]),
    ];
  });
class Game {
  constructor() {
    const cv = document.getElementById('view');
    this.r = new THREE.WebGLRenderer({ canvas: cv, antialias: false, powerPreference: 'high-performance' });
    this.r.outputColorSpace = THREE.LinearSRGBColorSpace;
    this.r.toneMapping = THREE.NoToneMapping;
    this.r.setClearColor(0, 1);
    this.r.info.autoReset = false;
    this.cv = cv;
    this.set = store('fpv.set', DEF);
    this.best = store('fpv.best', {});
    this.post = new Post(this.r);
    this.cam = new THREE.PerspectiveCamera(100, 1.77, 0.03, 6000);
    this.input = new Input();
    this.audio = new Audio();
    this.q = new Quad();
    this.scene = null;
    this.maps = {};
    this.state = 'menu';
    this.view = 'fpv';
    this.t = 0;
    this.acc = 0;
    this.lq = 1;
    this.lqN = 0;
    this.walls = 0;
    this.kill = 0;
    this.crashT = 0;
    this.scrape = 0;
    this.fps = 60;
    this.frameMs = [];
    this.auto = 1;
    this.course = null;
    this.stats = {};
    this.q.onImpact = (v, i) => {
      this.audio.hit(v);
      this.shake = Math.min(1, v * 0.08);
      if (v > 9.5 && this.state === 'fly') this.crash('Hard impact at ' + (v * 3.6).toFixed(0) + ' km/h');
    };
    this.q.onScrape = () => {
      this.scrape = 1;
    };
    this.ui = new UI(this, COURSES, LEVELS);
    this.apply();
    addEventListener('resize', () => this.size());
    this.size();
    const I = this.input;
    I.on('Space', () => this.toggleArm());
    I.on('KeyR', () => this.state === 'fly' && this.restart());
    I.on('KeyM', () => this.cycleMode());
    I.on('KeyC', () => {
      this.view = { fpv: 'chase', chase: 'los', los: 'fpv' }[this.view];
      this.post.first = true;
      this.ui.toast({ fpv: 'Goggles', chase: 'Chase camera', los: 'Line of sight' }[this.view]);
    });
    I.on('KeyV', () => {
      this.set.video = { digital: 'analog', analog: 'clean', clean: 'digital' }[this.set.video];
      this.apply();
      this.ui.toast('Video: ' + this.set.video);
    });
    I.on('KeyT', () => this.turtle());
    I.on('Escape', () => this.ui.escape());
    I.on('KeyH', () => {
      this.set.hints = !this.set.hints;
      this.apply();
    });
    cv.addEventListener('click', () => {
      if (this.state === 'fly' && this.set.mouse) cv.requestPointerLock?.();
    });
    addEventListener('mousemove', (e) => {
      if (document.pointerLockElement === cv && this.set.mouse) {
        I.mouse = true;
        I.src = 'keyboard';
        I.mx = e.movementX * 0.004;
        I.my = -e.movementY * 0.004;
      }
    });
    document.addEventListener('visibilitychange', () => {
      if (document.hidden && this.state === 'fly') this.ui.pause();
    });
  }
  apply() {
    const s = this.set,
      q = Q[s.quality] || Q.high;
    localStorage.setItem('fpv.set', JSON.stringify(s));
    this.post.hfov = s.fov;
    this.post.video = s.video;
    this.post.blur = s.blur;
    this.post.msaa = q.msaa;
    this.post.renderScale = q.rs * this.auto;
    setAniso(Math.min(q.an, this.r.capabilities.getMaxAnisotropy()));
    this.audio.setVol(s.vol);
    this.audio.persp = s.persp;
    const R = this.q.fc.t.rates;
    R.center = [s.center, s.center, s.center];
    R.max = [s.rate, s.rate, Math.min(s.rate, 670)];
    R.expo = [s.expo, s.expo, s.expo];
    this.q.infiniteBattery = !s.battery;
    this.size();
  }
  size() {
    const d = Math.min(devicePixelRatio || 1, 1.5),
      w = innerWidth,
      h = innerHeight;
    let W = w * d,
      H = h * d;
    const k = Math.min(1, 1920 / W);
    W = Math.round(W * k);
    H = Math.round(H * k);
    this.r.setPixelRatio(1);
    this.r.setSize(W, H, false);
    this.post.resize(W, H);
    this.post.first = true;
  }
  async load(name, prog = () => {}) {
    if (this.maps[name]) return this.use(name);
    const d = MAPS[name],
      V = (a) => new THREE.Vector3(...a);
    prog(0.05, 'Loading map');
    const [[j, b], env, sky, [dj, db], [pj, pb], veg] = await Promise.all([
      loadBin(d.bin),
      loadHDR(d.env),
      name === 'steel' ? loadHDR('assets/sky.hdr') : null,
      loadBin('drone'),
      loadBin('prop'),
      name === 'steel' ? fetch('assets/steel_veg.json').then((r) => r.json()) : null,
    ]);
    prog(0.45, 'Uploading baked light');
    const lm = new THREE.DataTexture(
      new Uint32Array(b, j.lightmap.off, j.lightmap.size ** 2),
      j.lightmap.size,
      j.lightmap.size,
      THREE.RGBFormat,
      THREE.UnsignedInt5999Type,
    );
    lm.internalFormat = 'RGB9_E5';
    lm.minFilter = lm.magFilter = THREE.LinearFilter;
    lm.needsUpdate = true;
    const ctx = {
      env,
      lmap: lm,
      jobs: [],
      box: d.box,
      boxMin: V(d.box ? d.box[0] : [0, 0, 0]),
      boxMax: V(d.box ? d.box[1] : [0, 0, 0]),
      envPos: V(d.envPos),
      fogCol: new THREE.Color(...d.fogCol),
      fogD: d.fogD,
      lift: d.lift,
      probe: d.probe,
      alb: ALB[name],
      sun: V(j.sun || [0.7, 0.5, 0]).normalize(),
    };
    const scene = new THREE.Scene();
    const world = buildMeshes(j, b, d.mats, ctx);
    scene.add(world);
    if (sky) {
      scene.add(buildScenery(ctx, sky));
      this.vegG = buildVeg(ctx, veg, keepClear());
      scene.add(this.vegG);
    }
    const body = buildMeshes(dj, db, DRONE, ctx, true),
      props = [0, 1, 2, 3].map((i) => {
        const p = buildMeshes(pj, pb, DRONE, ctx, true);
        p.position.set(
          ...[
            [0.082, 0.019, 0.074],
            [0.082, 0.019, -0.074],
            [-0.082, 0.019, 0.074],
            [-0.082, 0.019, -0.074],
          ][i],
        );
        if (i === 1 || i === 2) p.scale.x = -1;
        p.traverse((o) => {
          if (o.isMesh) o.matrixAutoUpdate = true;
          if (o.material) o.material.side = THREE.DoubleSide;
        });
        body.add(p);
        return p;
      });
    const disc = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      uniforms: { a: { value: 0 } },
      vertexShader:
        'out vec2 v;void main(){v=uv*2.-1.;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      fragmentShader:
        'precision highp float;in vec2 v;uniform float a;out vec4 o;void main(){float r=length(v);if(r>1.)discard;float k=smoothstep(.1,.35,r)*(1.-.35*r);o=vec4(vec3(.42,.12,.035)*.8,k*a*.36);}',
    });
    const discs = props.map((p) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(0.1296, 0.1296).rotateX(-Math.PI / 2), disc);
      m.position.copy(p.position);
      body.add(m);
      return m;
    });
    scene.add(body);
    body.scale.setScalar(1);
    prog(0.6, 'Building collision');
    await new Promise((r) => setTimeout(r, 20));
    const col = new Collider(new Float32Array(b.slice(j.collider.off, j.collider.off + j.collider.n * 36)));
    const gates = new Gates(ctx);
    scene.add(gates.group);
    prog(0.7, 'Loading surfaces');
    let n = 0;
    const tot = ctx.jobs.length;
    await Promise.all(ctx.jobs.map((p) => p.then(() => prog(0.7 + (0.27 * ++n) / tot, 'Loading surfaces'))));
    this.maps[name] = { d, scene, col, gates, body, props, discs, disc, ctx, world, bounds: j.bounds, name };
    this.use(name);
    prog(1, 'Ready');
  }
  use(name) {
    const m = this.maps[name];
    this.map = m;
    this.scene = m.scene;
    this.q.world = m.col;
    Object.assign(this.post.look, m.d.look);
    this.post.snap = 3;
    this.post.first = true;
    this.audio.setRoom(name);
  }
  async start(id, prog, mode) {
    const c = COURSES.find((x) => x.id === id);
    await this.audio.start().catch((e) => console.warn('audio', e));
    if (!this.map || this.map.name !== c.map) await this.load(c.map, prog);
    this.course = c;
    const g = this.map.gates;
    g.clear();
    c.gates.forEach((x) => g.add(x));
    this.map.col.dynamic = g.list;
    this.view = 'fpv';
    this.mode = mode || this.startMode(c);
    if (c.free && mode) {
      this.set.mode = mode;
      this.apply();
    }
    this.restart(true);
    this.state = 'fly';
    this.ui.fly(c);
  }
  startMode(c) {
    const p = this.input.pad();
    return c.mode || this.set.mode || (p && p.mapping !== 'standard' ? 'acro' : 'horizon');
  } // a radio starts in acro
  restart(first) {
    const c = this.course,
      s = c.spawn;
    const gy = 3 - this.map.col.cast([s[0], 3, s[1]], [0, -1, 0], 8);
    this.q.reset([s[0], gy + 0.045, s[1]], (-(s[2] || 0) * Math.PI) / 180);
    this.q.fc.mode = this.mode;
    const w = this.map.d.wind * this.set.wind;
    this.q.wind = [w * 0.8, 0, w * 0.35];
    this.q.gust = this.map.d.gust * this.set.wind;
    this.step = 0;
    this.lap = 0;
    this.time = 0;
    this.running = false;
    this.done = false;
    this.hold = 0;
    this.rot = [0, 0, 0];
    this.input.kbThr = 0;
    this.input.v.thr = 0;
    this.crashT = 0;
    this.shake = 0;
    this.prev = [...this.q.p];
    this.post.first = true;
    this.post.snap = 3;
    this.ui.crash(null);
    this.audio.boot();
    this.hl();
    this.ui.stepText(this.cur(), this);
  }
  cur() {
    return this.course.steps[this.step] || null;
  }
  hl() {
    const s = this.cur();
    this.map.gates.highlight(s && s.t === 'gate' ? s.i : -1);
  }
  toggleArm() {
    if (this.state !== 'fly' || this.done) return;
    const f = this.q.fc;
    if (this.crashT) return this.restart();
    if (!f.armed && this.input.v.thr > 0.12 && this.mode !== 'assist') {
      this.ui.toast('Lower the throttle before arming');
      this.audio.fail();
      return;
    }
    f.armed = !f.armed;
    f.airActive = false;
    f.i.fill(0);
    f.altHold = null;
    f.altI = 0;
    f.armed ? this.audio.arm() : this.audio.disarm();
    this.ui.toast(f.armed ? 'Armed' : 'Disarmed');
  }
  cycleMode() {
    if (this.state !== 'fly') return;
    const L = ['assist', 'angle', 'horizon', 'acro'];
    this.mode = L[(L.indexOf(this.mode) + 1) % 4];
    if (this.course.free) {
      this.set.mode = this.mode;
      this.apply();
    }
    this.q.fc.mode = this.mode;
    this.q.fc.altHold = null;
    this.ui.toast(
      {
        assist: 'Altitude hold',
        angle: 'Angle: levels itself',
        horizon: 'Horizon: levels itself, full stick flips',
        acro: 'Acro: full rotation control',
      }[this.mode],
    );
  }
  crash(why) {
    if (this.crashT || this.done) return;
    this.crashT = 1e-3;
    this.q.fc.armed = false;
    this.ui.crash(why);
  }
  turtle() {
    const q = this.q;
    if (this.state !== 'fly' || q.m[4] > 0.3 || Math.hypot(...q.v) > 0.6) return;
    q.v[1] += 2.1;
    const a = q.attitude().roll > 0 ? 1 : -1;
    q.w[2] += a * 8.2;
    this.crashT = 0;
    this.ui.crash(null);
    this.audio.tone([{ f: 1500, at: 0, d: 0.1, g: 0.05 }]);
  }
  progress(dt) {
    const c = this.course,
      q = this.q,
      s = this.cur();
    if (!this.running && q.fc.armed && !this.done && !c.free && Math.hypot(q.v[0], q.v[1], q.v[2]) > 0.35)
      this.running = true;
    if (this.running && !this.done) this.time += dt;
    const gw = q.w;
    this.rot[0] += -gw[2] * dt;
    this.rot[1] += -gw[0] * dt;
    if (!s || this.done) {
      this.prev = [...q.p];
      return;
    }
    let ok = false;
    if (s.t === 'gate') {
      const e = this.map.gates.list[s.i],
        r = this.map.gates.passed(e, this.prev, q.p);
      if (r === s.dir) ok = true;
      else if (r) this.ui.toast('Wrong direction');
    } else if (s.t === 'zone') {
      const d = Math.hypot(q.p[0] - s.p[0], q.p[1] - s.p[1], q.p[2] - s.p[2]);
      if (d < s.r) {
        this.hold += dt;
        if (this.hold >= s.hold) ok = true;
      } else this.hold = Math.max(0, this.hold - dt * 2);
      this.holdK = this.hold / s.hold;
    } else if (s.t === 'trick') {
      const a = Math.abs(this.rot[s.axis === 'roll' ? 0 : 1]) / 6.2832;
      this.holdK = Math.min(1, a / s.n);
      if (a >= s.n - 0.06) ok = true;
    } else if (s.t === 'land') {
      if (Math.hypot(q.p[0] - s.p[0], q.p[2] - s.p[2]) < s.r && q.p[1] < 0.11 && Math.hypot(...q.v) < 0.15) {
        this.hold += dt;
        if (this.hold > 0.4) ok = true;
      } else this.hold = 0;
    }
    this.prev = [...q.p];
    if (ok) {
      this.step++;
      this.hold = 0;
      this.holdK = 0;
      this.rot = [0, 0, 0];
      if (this.step >= c.steps.length) {
        this.lap++;
        if (this.lap >= (c.laps || 1)) {
          this.done = true;
          const k = c.id,
            t = this.time,
            old = this.best[k];
          const m = t <= c.par[0] ? 3 : t <= c.par[1] ? 2 : t <= c.par[2] ? 1 : 0;
          const nb = !old || t < old.t;
          if (nb && !this.manual) {
            this.best[k] = { t, m: Math.max(m, old?.m || 0) };
            localStorage.setItem('fpv.best', JSON.stringify(this.best));
          }
          this.audio.win();
          this.map.gates.highlight(-1);
          this.ui.finish(c, t, m, nb, old);
          return;
        }
        this.step = 0;
      }
      this.audio.gate();
      this.hl();
      this.ui.stepText(this.cur(), this);
    }
  }
  sim(dt) {
    const q = this.q,
      m = this.map,
      col = m.col;
    const rc = this.input.poll(dt, this.mode, 0.25 / Math.max(0.6, q.m[4]), q.m[4]);
    this.input.mx = this.input.my = 0;
    const sp = Math.hypot(...q.v);
    col.gather(q.p, 0.22 + sp * dt * 1.4, q.tris);
    const up = [q.m[1], q.m[4], q.m[7]],
      dn = up.map((x) => -x),
      A = q.q.arm;
    for (let i = 0; i < 4; i++) {
      const o = q.toW(A[i]),
        p = [q.p[0] + o[0], q.p[1] + o[1], q.p[2] + o[2]];
      q.hAGL[i] = col.cast(p, dn, 1.2);
      q.hCeil[i] = col.cast(p, up, 1.2);
    }
    this.acc = Math.min(this.acc + dt, 0.05);
    const n = Math.floor(this.acc / q.dt),
      W = [];
    const ev = Math.max(1, Math.floor(n / 16));
    for (let i = 0; i < n; i++) {
      q.step(rc);
      if (i % ev === 0 && W.length < 64) W.push(...q.om);
      if (this.crashT && q.k % 4000 === 0) q.fc.armed = false;
    }
    this.acc -= n * q.dt;
    if (!Number.isFinite(q.p[0] + q.r[0])) {
      console.error('physics diverged');
      this.restart();
    }
    this.samples = W.length ? W : [...q.om];
    if (q.vbat < 19.2 && q.used > 200) this.audio.lowbat(this.t);
    if (q.used >= q.q.mAh * 0.98 && q.fc.armed) this.crash('Battery empty');
    const b = m.bounds;
    if (
      q.p[1] < b[1] - 4 ||
      (m.name === 'steel' && (Math.hypot(q.p[0], q.p[2]) > 520 || q.p[1] > 260 || q.p[1] < -2.2))
    )
      this.crash(q.p[1] < -2 ? 'Lost in the river' : 'Out of radio range');
  }
  link(dt) {
    const q = this.q,
      m = this.map;
    if ((this.kf = (this.kf || 0) + 1) % 6 === 0) this.walls = m.col.walls(m.d.pilot, q.p);
    const d = Math.hypot(...q.p.map((v, i) => v - m.d.pilot[i]));
    this.lqN += (-this.lqN * 5 + (Math.random() * 2 - 1) * 9) * dt;
    const w = m.name === 'hall' ? 0.025 : 0.062;
    let s =
      1.06 -
      d / 640 -
      Math.min(9, this.walls) * w -
      (this.walls ? 0.05 : 0) +
      this.lqN * 0.06 * (this.walls ? 1.7 : 0.4);
    if (this.view !== 'fpv') s = 1;
    this.lq += (Math.max(0, Math.min(1, s)) - this.lq) * Math.min(1, dt * 7);
    this.dist = d;
    this.post.q = this.lq;
  }
  camera(dt) {
    const q = this.q,
      c = this.cam;
    const quat = new THREE.Quaternion(...q.r),
      m = this.map;
    m.body.position.set(...q.p);
    m.body.quaternion.copy(quat);
    m.body.updateMatrix();
    m.body.visible = this.view !== 'fpv';
    const L = this.post;
    if (this.view === 'fpv') {
      const off = new THREE.Vector3(0, 0.0085, -0.084).applyQuaternion(quat);
      c.position.set(...q.p).add(off);
      const jit = (this.shake || 0) * 0.012;
      c.quaternion
        .copy(quat)
        .multiply(
          new THREE.Quaternion().setFromEuler(
            new THREE.Euler(
              (this.camTilt() * Math.PI) / 180 + (Math.random() - 0.5) * jit,
              (Math.random() - 0.5) * jit,
              (Math.random() - 0.5) * jit,
            ),
          ),
        );
      const t = (this.set.tilt * Math.PI) / 180,
        w = q.w,
        v = q.vib * 26;
      L.om.set(
        w[0] + v,
        w[1] * Math.cos(t) + w[2] * Math.sin(t),
        -w[1] * Math.sin(t) + w[2] * Math.cos(t) + v * 0.6,
      );
      L.hfov = this.set.fov;
      L.fisheye = 1;
      L.video = this.set.video;
      L.blur = this.set.blur;
    } else {
      L.om.set(0, 0, 0);
      L.video = 'clean';
      L.fisheye = 0;
      L.blur = this.set.blur * 0.5;
      const p = new THREE.Vector3(...q.p);
      if (this.view === 'chase') {
        const f = new THREE.Vector3(0, 0, 1).applyQuaternion(quat);
        f.y = 0;
        if (f.lengthSq() < 0.01) f.set(0, 0, 1);
        f.normalize();
        this.cf = (this.cf || f.clone()).lerp(f, Math.min(1, dt * 4)).normalize();
        const e = [this.cf.x * 1.15, 0.38, this.cf.z * 1.15],
          l = Math.hypot(...e),
          h = m.col.cast(
            q.p,
            e.map((x) => x / l),
            l,
          );
        c.position.copy(p).add(new THREE.Vector3(...e).multiplyScalar(Math.max(0.25, h - 0.1) / l));
        c.lookAt(p.x, p.y + 0.08, p.z);
        L.hfov = 78;
      } else {
        c.position.set(...m.d.pilot);
        c.lookAt(p);
        L.hfov = Math.max(10, Math.min(75, 260 / Math.max(3, this.dist || 5)));
      }
    }
    this.shake = Math.max(0, (this.shake || 0) - dt * 3);
    shared.dronePos.value.set(...q.p);
    for (let i = 0; i < 4; i++) {
      m.props[i].rotation.y += q.q.spin[i] * Math.min(q.om[i], 90) * dt;
      m.props[i].visible = q.om[i] < 420;
      m.discs[i].visible = q.om[i] > 120;
    }
    m.disc.uniforms.a.value = Math.min(1, q.om[0] / 500);
  }
  menuCam() {
    const t = this.t * 0.035,
      c = this.cam,
      L = this.post;
    L.om.set(0, 0, 0);
    L.q = 1;
    L.video = 'clean';
    L.fisheye = 0.35;
    L.hfov = 84;
    L.blur = 0;
    if (this.map.name === 'hall') {
      c.position.set(-4.7 + Math.sin(t) * 1.6, 1.45 + Math.sin(t * 1.7) * 0.25, 7.4 + Math.cos(t) * 1.6);
      c.lookAt(1.6 + Math.sin(t * 0.7) * 0.8, 1.75, -14);
    } else {
      c.position.set(2 + Math.sin(t) * 9, 27, 62 + Math.cos(t) * 4);
      c.lookAt(4, 12, -10);
    }
    this.map.body.visible = false;
    shared.dronePos.value.set(0, -99, 0);
  }
  shot(pos, look, hfov, fish = 0, vid = 'clean') {
    this.manual = true;
    const c = this.cam,
      L = this.post;
    document.getElementById('ui').style.display = 'none';
    this.map.body.visible = false;
    shared.dronePos.value.set(0, -99, 0);
    L.om.set(0, 0, 0);
    L.q = 1;
    L.video = vid;
    L.fisheye = fish;
    L.hfov = hfov;
    L.blur = 0;
    c.position.set(...pos);
    c.lookAt(...look);
    if (this.vegG) for (const o of this.vegG.children) o.visible = true;
    L.first = true;
    L.snap = 4;
    for (let i = 0; i < 5; i++) {
      this.r.info.reset();
      L.render(this.scene, c, 0.016, this.t);
    }
    return this.r.info.render.calls;
  }
  frame(now) {
    requestAnimationFrame((t) => this.frame(t));
    const dt0 = Math.min(0.1, (now - (this.last || now)) / 1000);
    this.last = now;
    if (this.manual) return;
    this.tick(dt0 || 0.001);
  }
  tick(dt, noRender) {
    this.t += dt;
    shared.time.value = this.t % 1000;
    this.frameMs.push(dt);
    if (this.frameMs.length > 90) this.frameMs.shift();
    if (!this.scene) return;
    const sorted = [...this.frameMs].sort((a, b) => a - b);
    this.fps = 1 / Math.max(0.001, sorted[sorted.length >> 1]);
    if (this.state === 'fly') {
      this.sim(dt);
      this.progress(dt);
      this.scrape = Math.max(0, this.scrape - dt * 7);
      this.link(dt);
      this.camera(dt);
      if (this.crashT) this.crashT += dt;
      const q = this.q,
        dd = this.dist || 1,
        dop = 1 - Math.max(-60, Math.min(60, (dd - (this.pd || dd)) / Math.max(dt, 0.004))) / 343;
      this.pd = dd;
      this.audio.frame(q, this.samples || [], {
        fpv: this.view === 'fpv',
        dist: dd,
        dop,
        lq: this.lq,
        analog: this.set.video === 'analog',
        scrape: this.scrape,
      });
      this.ui.osd(dt);
    } else if (this.state === 'menu') this.menuCam();
    if (this.vegG && this.map.name === 'steel') {
      const p = this.cam.position;
      for (const o of this.vegG.children) {
        const s = o.boundingSphere;
        o.visible = !s || s.center.distanceTo(p) - s.radius < o.userData.far;
      }
    }
    if (!noRender && this.state !== 'pause') {
      this.r.info.reset();
      this.post.render(this.scene, this.cam, dt, this.t);
    }
    this.adapt();
  }
  camTilt() {
    const t = this.set.tilt,
      m = this.course?.free ? 'acro' : this.course?.mode;
    return m === 'assist'
      ? Math.min(t, 6)
      : m === 'angle'
        ? Math.min(t, 12)
        : m === 'horizon'
          ? Math.min(t, 18)
          : t;
  } // early lessons use a flatter camera, as schools do
  adapt() {
    if (this.state !== 'fly' || this.manual) return;
    if (!document.hasFocus() || document.hidden) {
      this.ac = -60;
      if (this.auto < 1) {
        this.auto = 1;
        this.dropped = false;
        this.apply();
      }
      return;
    } // unfocused pages are throttled by the browser, that is not a slow GPU
    this.ac = (this.ac || 0) + 1;
    if (this.ac < 150) return;
    this.ac = 0;
    const a = this.auto;
    if (this.fps < 50) this.auto = Math.max(0.5, a * 0.86);
    else if (this.fps > 58 && a < 1 && !this.dropped) this.auto = Math.min(1, a * 1.08);
    if (this.auto < a) this.dropped = true;
    if (this.auto !== a) {
      this.post.renderScale = (Q[this.set.quality] || Q.high).rs * this.auto;
      this.size();
    }
  }
}
const g = (window.game = new Game());
g.THREE = THREE;
g.COURSES = COURSES;
g.ui.boot();
g.load('hall', (p, s) => g.ui.progress(p, s))
  .then(() => {
    const G2 = g.map.gates;
    COURSES.find((c) => c.id === 'free-hall').gates.forEach((x) => G2.add(x));
    g.ui.ready();
  })
  .catch((e) => {
    console.error(e);
    g.ui.error(e);
  });
requestAnimationFrame((t) => g.frame(t));
export { actualRate, DEFAULT_TUNE };
{
  // developer checks: ?dev=<name> loads game/dev/<name>.js (used by tools/headless.mjs)
  const Q2 = new URLSearchParams(location.search),
    n = Q2.get('dev');
  if (n && /^[a-z]+$/.test(n)) {
    const send = (p, b) => fetch(p, { method: 'POST', body: b }),
      log = (t) => send('/log', typeof t === 'string' ? t : JSON.stringify(t));
    addEventListener('error', (e) => log('ERR ' + e.message));
    const ce = console.error;
    console.error = (...a) => {
      ce(...a);
      log('CE ' + a.map(String).join(' ').slice(0, 900));
    };
    const png = async (f) => {
      g.tick(1 / 60);
      const b = await new Promise((r) => g.r.domElement.toBlob(r));
      await send('/png?f=' + f, b);
    };
    (async () => {
      while (!g.map) await new Promise((r) => setTimeout(r, 100));
      const m = await import(`../dev/${n}.js`);
      g.manual = true;
      await m.default({ game: g, log, png, arg: Q2.get('arg') || '' });
    })()
      .catch((e) => log('FAIL ' + e.stack))
      .then(() => send('/done', 'done'));
  }
}
