import * as THREE from 'three';
import { Quad } from './physics.js';
import { buildMap } from './mapload.js';
import { shared, setAniso } from './world.js';
import { Post } from './post.js';
import { COURSES, LEVELS } from './courses.js';
import { Input } from './input.js';
import { Audio } from './audio.js';
import { UI } from './ui.js';
import { readObject, readSettings, write } from './storage.js';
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
const MODES = ['assist', 'angle', 'horizon', 'acro'],
  CHOICES = {
    video: ['digital', 'analog', 'clean'],
    quality: Object.keys(Q),
    persp: ['onboard', 'pilot'],
    mode: ['', ...MODES],
  };
const HOVER = 0.25; // throttle that holds the quad level
const RESULT_DELAY = 1.1; // seconds between the last gate and the result
const len = (v) => Math.hypot(v[0], v[1], v[2]);
// scratch objects for the camera, which moves every frame
const quat = new THREE.Quaternion(),
  quat2 = new THREE.Quaternion(),
  euler = new THREE.Euler(),
  vec = new THREE.Vector3();
class Game {
  constructor() {
    const cv = document.getElementById('view');
    this.r = new THREE.WebGLRenderer({ canvas: cv, antialias: false, powerPreference: 'high-performance' });
    this.r.outputColorSpace = THREE.LinearSRGBColorSpace;
    this.r.toneMapping = THREE.NoToneMapping;
    this.r.setClearColor(0, 1);
    this.r.info.autoReset = false;
    this.cv = cv;
    this.set = readSettings('fpv.set', DEF);
    for (const k in CHOICES) if (!CHOICES[k].includes(this.set[k])) this.set[k] = DEF[k];
    this.best = readObject('fpv.best');
    this.post = new Post(this.r);
    this.cam = new THREE.PerspectiveCamera(100, 1.77, 0.03, 6000);
    this.input = new Input();
    this.audio = new Audio();
    this.q = new Quad();
    this.scene = null;
    this.maps = {};
    this.jobs = {};
    this.state = 'menu'; // menu, fly, pause, over (result shown)
    this.view = 'fpv';
    this.t = 0;
    this.acc = 0;
    this.lq = 1;
    this.lqN = 0;
    this.walls = 0;
    this.crashT = 0;
    this.scrape = 0;
    this.shake = 0;
    this.course = null;
    this.result = null;
    this.redraw = false;
    this.resetAuto();
    this.q.onImpact = (v) => {
      this.audio.hit(v);
      this.shake = Math.min(1, v * 0.08);
      if (v > 9.5 && this.state === 'fly')
        this.crash('Hard impact at ' + (v * 3.6).toFixed(0) + ' km/h', true);
    };
    this.q.onScrape = () => {
      this.scrape = 1;
    };
    this.ui = new UI(this, COURSES, LEVELS);
    this.apply();
    this.bind();
  }
  bind() {
    const I = this.input,
      cv = this.cv,
      flying = (f) => () => this.state === 'fly' && f();
    I.on(
      'Space',
      flying(() => this.toggleArm()),
    );
    I.on(
      'KeyR',
      flying(() => this.restart()),
    );
    I.on(
      'KeyM',
      flying(() => this.cycleMode()),
    );
    I.on(
      'KeyT',
      flying(() => this.turtle()),
    );
    I.on(
      'KeyC',
      flying(() => {
        this.view = { fpv: 'chase', chase: 'los', los: 'fpv' }[this.view];
        this.post.first = true;
        this.ui.toast({ fpv: 'Goggles', chase: 'Chase camera', los: 'Line of sight' }[this.view]);
      }),
    );
    I.on(
      'KeyV',
      flying(() => {
        this.set.video = { digital: 'analog', analog: 'clean', clean: 'digital' }[this.set.video];
        this.apply();
        this.ui.toast('Video: ' + this.set.video);
      }),
    );
    I.on(
      'KeyH',
      flying(() => {
        this.set.hints = !this.set.hints;
        this.apply();
      }),
    );
    I.on('Escape', () => this.ui.escape());
    for (const d of ['up', 'down', 'left', 'right', 'ok']) I.on('nav:' + d, () => this.ui.nav(d));
    addEventListener('resize', () => this.size());
    cv.addEventListener('click', () => {
      if (this.state === 'fly' && this.set.mouse) cv.requestPointerLock?.();
    });
    cv.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      this.dead = true;
      this.audio.suspend();
      this.ui.error(
        new Error('The graphics driver was reset.'),
        'The picture was lost',
        'Reload to continue.',
      );
    });
    document.addEventListener('pointerlockchange', () => {
      I.mouse = document.pointerLockElement === cv && this.set.mouse;
      if (I.mouse) I.src = 'keyboard';
    });
    addEventListener('mousemove', (e) => {
      if (!I.mouse) return;
      I.mx += e.movementX * 0.004;
      I.my -= e.movementY * 0.004;
    });
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) this.ui.pause();
    });
  }
  apply() {
    const s = this.set,
      q = Q[s.quality];
    write('fpv.set', s);
    this.post.hfov = s.fov;
    this.post.video = s.video;
    this.post.blur = s.blur;
    this.post.msaa = q.msaa;
    this.post.renderScale = q.rs * this.auto;
    setAniso(Math.min(q.an, this.r.capabilities.getMaxAnisotropy()), this.r);
    this.audio.setVol(s.vol);
    this.audio.persp = s.persp;
    const R = this.q.fc.t.rates;
    R.center = [s.center, s.center, s.center];
    R.max = [s.rate, s.rate, Math.min(s.rate, 670)];
    R.expo = [s.expo, s.expo, s.expo];
    this.q.infiniteBattery = !s.battery;
    if (!s.mouse && this.input.mouse) {
      this.input.mouse = false;
      document.exitPointerLock?.();
    }
    this.size();
  }
  size() {
    const d = Math.min(devicePixelRatio || 1, 1.5),
      w = Math.max(1, innerWidth * d),
      h = Math.max(1, innerHeight * d),
      k = Math.min(1, 1920 / w),
      W = Math.max(1, Math.round(w * k)),
      H = Math.max(1, Math.round(h * k));
    if (this.cv.width !== W || this.cv.height !== H) this.r.setSize(W, H, false);
    if (this.post.resize(W, H)) this.post.first = true;
    this.redraw = true; // a paused picture has to be drawn again
  }
  async load(name, prog = () => {}, alive = () => true) {
    const m = await this.prepare(name, prog);
    if (alive()) this.use(m);
  }
  prepare(name, prog) {
    // one build per map, however often it is requested; the latest request gets the progress
    if (this.maps[name]) return Promise.resolve(this.maps[name]);
    let j = this.jobs[name];
    if (!j) {
      j = this.jobs[name] = { prog, last: null };
      j.done = buildMap(name, this.r, this.cam, (...a) => {
        j.last = a;
        j.prog(...a);
      }).then(
        (m) => {
          delete this.jobs[name];
          return (this.maps[name] = m);
        },
        (e) => {
          delete this.jobs[name];
          throw e;
        },
      );
    } else {
      j.prog = prog;
      if (j.last) prog(...j.last);
    }
    return j.done;
  }
  use(m) {
    this.map = m;
    this.scene = m.scene;
    this.q.world = m.col;
    Object.assign(this.post.look, m.d.look);
    this.post.snap = 3;
    this.post.first = true;
    this.audio.setRoom(m.name);
    if (this.ad.off) this.resetAuto(); // another map may be limited by the graphics card
  }
  async start(id, prog, mode, alive = () => true) {
    const c = COURSES.find((x) => x.id === id);
    await this.audio.start().catch((e) => console.warn('audio', e));
    if (!this.map || this.map.name !== c.map) await this.load(c.map, prog, alive);
    if (!alive()) return this.state === 'fly' || this.audio.suspend();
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
    this.restart();
    this.state = 'fly';
    this.audio.resume();
    this.ui.fly(c);
  }
  startMode(c) {
    const p = this.input.pad();
    return c.mode || this.set.mode || (p && p.mapping !== 'standard' ? 'acro' : 'horizon');
  } // a radio starts in acro
  restart() {
    const [x, z, yaw = 0] = this.course.spawn,
      q = this.q,
      floor = 3 - this.map.col.cast([x, 3, z], [0, -1, 0], 8),
      w = this.map.d.wind * this.set.wind;
    q.reset([x, floor + 0.045, z], (-yaw * Math.PI) / 180);
    q.fc.mode = this.mode;
    q.wind = [w * 0.8, 0, w * 0.35];
    q.gust = this.map.d.gust * this.set.wind;
    this.input.reset();
    this.step = 0;
    this.lap = 0;
    this.time = 0;
    this.acc = 0;
    this.running = false;
    this.done = false;
    this.result = null;
    this.doneT = 0;
    this.hold = 0;
    this.holdK = 0;
    this.rot = [0, 0];
    this.crashT = 0;
    this.shake = 0;
    this.scrape = 0;
    this.prev = [...q.p];
    this.pd = null;
    this.cf = null;
    this.post.first = true;
    this.post.snap = 3;
    this.ui.crash(null);
    this.audio.boot();
    this.target();
  }
  cur() {
    return this.course.steps[this.step] || null;
  }
  target() {
    // show the next task
    const s = this.cur();
    this.map.gates.highlight(s && s.t === 'gate' ? s.i : -1);
    this.ui.stepText(s, this);
  }
  toggleArm() {
    if (this.state !== 'fly' || this.done) return;
    const f = this.q.fc;
    if (this.crashT) return this.restart();
    if (f.armed) {
      this.disarm();
      this.audio.disarm();
      this.ui.toast('Disarmed');
      return;
    }
    if (this.input.v.thr > 0.12 && this.mode !== 'assist') {
      this.ui.toast('Lower the throttle before arming');
      this.audio.fail();
      return;
    }
    f.arm();
    this.audio.arm();
    this.ui.toast('Armed');
  }
  disarm() {
    this.q.fc.disarm();
    this.input.kbThr = 0;
    if (this.input.src === 'keyboard') this.input.v.thr = 0;
  }
  cycleMode() {
    if (this.state !== 'fly') return;
    const f = this.q.fc;
    // altitude hold sets the throttle itself: hand it over to the keyboard, otherwise the quad drops
    if (this.mode === 'assist' && f.armed) this.input.kbThr = f.thr;
    this.mode = MODES[(MODES.indexOf(this.mode) + 1) % 4];
    if (this.course.free) {
      this.set.mode = this.mode;
      this.apply();
    }
    f.mode = this.mode;
    f.altHold = null;
    f.altI = 0;
    this.ui.toast(
      {
        assist: 'Altitude hold',
        angle: 'Angle: levels itself',
        horizon: 'Horizon: levels itself, full stick flips',
        acro: 'Acro: full rotation control',
      }[this.mode],
    );
  }
  crash(why, canFlip = false) {
    if (this.crashT || this.done) return;
    this.crashT = 1e-3;
    this.disarm();
    this.ui.crash(why, canFlip);
  }
  turtle() {
    const q = this.q;
    if (this.state !== 'fly' || q.m[4] > 0.3 || len(q.v) > 0.6) return;
    q.v[1] += 2.1;
    q.w[2] += (q.attitude().roll > 0 ? 1 : -1) * 8.2;
    this.crashT = 0;
    this.ui.crash(null);
    this.audio.tone([{ f: 1500, at: 0, d: 0.1, g: 0.05 }]);
  }
  progress(dt) {
    const c = this.course,
      q = this.q,
      s = this.cur();
    if (!this.running && q.fc.armed && !this.done && !c.free && len(q.v) > 0.35) this.running = true;
    if (this.running && !this.done) this.time += dt;
    this.rot[0] -= q.w[2] * dt;
    this.rot[1] -= q.w[0] * dt;
    const ok = s && !this.done && !this.crashT && this.stepDone(s, dt);
    for (let i = 0; i < 3; i++) this.prev[i] = q.p[i];
    if (!ok) return;
    this.step++;
    this.hold = 0;
    this.holdK = 0;
    this.rot = [0, 0];
    if (this.step >= c.steps.length) {
      this.lap++;
      if (this.lap >= (c.laps || 1)) return this.finish();
      this.step = 0;
    }
    this.audio.gate();
    this.target();
  }
  stepDone(s, dt) {
    const q = this.q,
      p = q.p;
    if (s.t === 'gate') {
      const G = this.map.gates,
        r = G.passed(G.list[s.i], this.prev, p);
      if (r && r !== s.dir) this.ui.toast('Wrong direction');
      return r === s.dir;
    }
    if (s.t === 'zone') {
      const d = Math.hypot(p[0] - s.p[0], p[1] - s.p[1], p[2] - s.p[2]);
      this.hold = d < s.r ? this.hold + dt : Math.max(0, this.hold - dt * 2);
      this.holdK = Math.min(1, this.hold / s.hold);
      return this.hold >= s.hold;
    }
    if (s.t === 'trick') {
      const a = Math.abs(this.rot[s.axis === 'roll' ? 0 : 1]) / 6.2832;
      this.holdK = Math.min(1, a / s.n);
      return a >= s.n - 0.06;
    }
    if (s.t === 'land') {
      const down = Math.hypot(p[0] - s.p[0], p[2] - s.p[2]) < s.r && p[1] < 0.11 && len(q.v) < 0.15;
      this.hold = down ? this.hold + dt : 0;
      return this.hold > 0.4;
    }
    return false;
  }
  finish() {
    const c = this.course,
      t = this.time,
      old = this.best[c.id],
      medal = 3 - c.par.filter((x) => t > x).length,
      best = !old || t < old.t;
    this.done = true;
    this.result = { c, t, medal, best, old };
    if (best && !this.manual) {
      this.best[c.id] = { t, m: Math.max(medal, old?.m || 0) };
      write('fpv.best', this.best);
    }
    this.audio.win();
    this.map.gates.highlight(-1);
  }
  sim(dt) {
    // advances the flight by dt and returns the time that was really simulated
    const q = this.q,
      m = this.map,
      col = m.col,
      up = [q.m[1], q.m[4], q.m[7]],
      dn = [-up[0], -up[1], -up[2]];
    const rc = this.input.poll(dt, this.mode, HOVER / Math.max(0.6, up[1]), up[1]);
    col.gather(q.p, 0.22 + len(q.v) * dt * 1.4, q.tris);
    for (let i = 0; i < 4; i++) {
      const p = q.toW(q.q.arm[i]);
      for (let k = 0; k < 3; k++) p[k] += q.p[k];
      q.hAGL[i] = col.cast(p, dn, 1.2);
      q.hCeil[i] = col.cast(p, up, 1.2);
    }
    this.acc = Math.min(this.acc + dt, 0.05);
    const n = Math.floor(this.acc / q.dt),
      ev = Math.max(1, Math.floor(n / 16)),
      W = [];
    for (let i = 0; i < n; i++) {
      q.step(rc);
      if (i % ev === 0 && W.length < 64) W.push(q.om[0], q.om[1], q.om[2], q.om[3]);
    }
    this.acc -= n * q.dt;
    if (!Number.isFinite(q.p[0] + q.p[1] + q.p[2] + q.r[0])) {
      console.error('physics diverged');
      this.restart();
    }
    this.samples = W.length ? W : [...q.om];
    if (q.fc.armed && q.vbat < 19.2 && q.used > 200) this.audio.lowbat(this.t);
    if (q.used >= q.q.mAh * 0.98 && q.fc.armed) this.crash('Battery empty');
    this.checkBounds();
    return n * q.dt;
  }
  checkBounds() {
    const [x, y, z] = this.q.p,
      b = this.map.bounds;
    if (this.map.name === 'steel') {
      if (y < -2.2) this.crash('Lost in the river');
      else if (Math.hypot(x, z) > 520 || y > 260) this.crash('Out of radio range');
    } else if (x < b[0] - 3 || x > b[3] + 3 || z < b[2] - 3 || z > b[5] + 3 || y < b[1] - 2 || y > b[4] + 3)
      this.crash('Left the hall');
  }
  link(dt) {
    const q = this.q,
      m = this.map,
      P = m.d.pilot;
    this.linkN = ((this.linkN || 0) + 1) % 6;
    if (!this.linkN) this.walls = m.col.walls(P, q.p);
    const d = Math.hypot(q.p[0] - P[0], q.p[1] - P[1], q.p[2] - P[2]);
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
      c = this.cam,
      m = this.map,
      L = this.post,
      [x, y, z] = q.p;
    quat.set(q.r[0], q.r[1], q.r[2], q.r[3]);
    m.body.position.set(x, y, z);
    m.body.quaternion.copy(quat);
    m.body.updateMatrix();
    m.body.visible = this.view !== 'fpv';
    if (this.view === 'fpv') {
      const t = (this.camTilt() * Math.PI) / 180,
        jit = this.shake * 0.012,
        r = () => (Math.random() - 0.5) * jit,
        w = q.w,
        v = q.vib * 26;
      c.position.copy(vec.set(0, 0.0085, -0.084).applyQuaternion(quat)).add(m.body.position);
      c.quaternion.copy(quat).multiply(quat2.setFromEuler(euler.set(t + r(), r(), r())));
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
      if (this.view === 'chase') {
        const f = vec.set(0, 0, 1).applyQuaternion(quat).setY(0);
        if (f.lengthSq() < 0.01) f.copy(this.cf || vec.set(0, 0, 1));
        f.normalize();
        if (!this.cf) this.cf = f.clone();
        this.cf.lerp(f, Math.min(1, dt * 4)).normalize();
        const l = Math.hypot(1.15, 0.38),
          e = [(this.cf.x * 1.15) / l, 0.38 / l, (this.cf.z * 1.15) / l],
          h = Math.max(0.25, m.col.cast(q.p, e, l) - 0.1);
        c.position.set(x + e[0] * h, y + e[1] * h, z + e[2] * h);
        c.lookAt(x, y + 0.08, z);
        L.hfov = 78;
      } else {
        c.position.set(...m.d.pilot);
        c.lookAt(x, y, z);
        L.hfov = Math.max(10, Math.min(75, 260 / Math.max(3, this.dist || 5)));
      }
    }
    this.shake = Math.max(0, this.shake - dt * 3);
    shared.dronePos.value.set(x, y, z);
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
    // still picture for the developer checks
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
    if (this.map.veg) for (const o of this.map.veg.children) o.visible = true;
    L.first = true;
    L.snap = 4;
    for (let i = 0; i < 5; i++) {
      this.r.info.reset();
      L.render(this.scene, c, 0.016, this.t);
    }
    return this.r.info.render.calls;
  }
  frame(now) {
    if (this.dead) return;
    requestAnimationFrame((t) => this.frame(t));
    const dt = Math.min(0.1, (now - (this.last ?? now)) / 1000);
    this.last = now;
    if (!this.manual) this.tick(dt || 0.001);
  }
  tick(dt, noRender) {
    this.input.buttons(this.state === 'fly');
    if (!this.scene) return;
    this.t += dt;
    shared.time.value = this.t % 1000;
    if (this.state === 'fly') {
      this.progress(this.sim(dt));
      this.scrape = Math.max(0, this.scrape - dt * 7);
      this.link(dt);
      this.camera(dt);
      this.sound(dt);
      this.ui.osd(dt);
      if (this.crashT) this.crashT += dt;
      if (this.result && (this.doneT += dt) > RESULT_DELAY) this.ui.finish(this.result);
      if (this.input.lost) {
        this.input.lost = false;
        this.ui.pause();
        this.ui.toast('Controller disconnected');
      }
      if (!noRender) this.adapt(dt);
    } else if (this.state === 'menu') this.menuCam();
    else if (this.redraw) this.camera(0);
    else return; // paused: the last picture stays
    this.redraw = false;
    if (noRender) return;
    this.cullPlants();
    this.r.info.reset();
    this.post.render(this.scene, this.cam, dt, this.t);
  }
  sound(dt) {
    const d = this.dist,
      speed = Math.max(-60, Math.min(60, (d - (this.pd ?? d)) / Math.max(dt, 0.004)));
    this.pd = d;
    this.audio.frame(this.q, this.samples, dt, {
      fpv: this.view === 'fpv',
      dist: d,
      dop: 1 - speed / 343,
      lq: this.lq,
      analog: this.set.video === 'analog',
      scrape: this.scrape,
    });
  }
  cullPlants() {
    const g = this.map.veg,
      p = this.cam.position;
    if (!g) return;
    for (const o of g.children) {
      const s = o.boundingSphere;
      o.visible = !s || s.center.distanceTo(p) - s.radius < o.userData.far;
    }
  }
  camTilt() {
    // early lessons use a flatter camera, as schools do
    const c = this.course,
      max = c && !c.free ? { assist: 6, angle: 12, horizon: 18 }[c.mode] : undefined;
    return Math.min(this.set.tilt, max ?? 90);
  }
  resetAuto() {
    // automatic resolution: starts at full size again
    this.auto = 1;
    this.frameMs = [];
    this.ad = {
      off: false, // resolution makes no difference on this computer
      from: 0, // frame rate before the first reduction
      cuts: 0,
      test: null, // comparison with the full resolution in progress
      raised: false, // the last change was an increase
      time: 0, // since the last change
      wait: 20, // before an increase is tried
    };
  }
  adapt(dt) {
    // lowers the resolution when the graphics card cannot keep up, and raises it again later
    const s = this.ad;
    if (this.manual || s.off) return;
    if (!document.hasFocus()) {
      this.frameMs.length = 0; // unfocused pages are throttled by the browser, that is not a slow GPU
      return;
    }
    s.time += dt;
    if (this.frameMs.push(dt) < 150) return;
    const fps = 1 / this.frameMs.sort((a, b) => a - b)[75];
    this.frameMs.length = 0;
    this.setAuto(this.decide(fps));
  }
  decide(fps) {
    const s = this.ad,
      a = this.auto;
    if (s.test) {
      const t = s.test;
      s.test = null;
      s.time = 0;
      s.cuts = 0;
      s.from = fps;
      if (fps < t.fps * 0.94) return t.auto;
      s.off = true; // as fast at full size: the display or the processor sets the pace
      return 1;
    }
    if (fps < 48) {
      if (s.raised) s.wait *= 2; // the last increase was too much, wait longer next time
      s.raised = false;
      s.time = 0;
      if (!s.from) s.from = fps;
      else if (s.cuts >= 2 && fps < s.from * 1.06) {
        s.test = { auto: a, fps };
        return 1;
      }
      s.cuts++;
      return Math.max(0.5, a * 0.86);
    }
    s.from = 0;
    s.cuts = 0;
    if (fps <= 58 || a === 1 || s.time < s.wait) return a;
    s.raised = true;
    s.time = 0;
    return Math.min(1, a / 0.86);
  }
  setAuto(a) {
    if (a === this.auto) return;
    this.auto = a;
    this.post.renderScale = Q[this.set.quality].rs * a;
    this.size();
  }
}
let g = null;
try {
  g = window.game = new Game();
} catch (e) {
  console.error(e);
  document.getElementById('ui').innerHTML =
    '<div class="dlg"><div><h2>The game cannot start</h2><p>It needs WebGL 2. Use a current Chrome or Edge and switch on hardware acceleration in the browser settings.</p></div></div>';
}
if (g) {
  g.THREE = THREE;
  g.COURSES = COURSES;
  g.ui.boot();
  g.load(
    'hall',
    (p, s) => g.ui.progress(p, s),
    () => g.state === 'menu',
  )
    .then(() => {
      // the menu shows the hall as in the photo, unless a lesson was started in the meantime
      if (!g.course) COURSES.find((c) => c.id === 'free-hall').gates.forEach((x) => g.map.gates.add(x));
      g.ui.ready();
    })
    .catch((e) => {
      console.error(e);
      g.ui.error(e);
    });
  requestAnimationFrame((t) => g.frame(t));
  const dev = new URLSearchParams(location.search).get('dev');
  if (dev) import('./devhook.js').then((m) => m.run(g, dev));
}
