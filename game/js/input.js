// RC transmitters (USB joystick), gamepads and keyboard -> normalised AETR sticks.
import { readObject, write } from './storage.js';
const KEY = 'fpv.input';
const cl = (x, a = -1, b = 1) => (x < a ? a : x > b ? b : x);
const SCROLL = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'],
  FLIGHT = [...SCROLL, 'Space', 'Tab'];
const STICKS = ['roll', 'pitch', 'yaw', 'thr'];
// standard gamepad buttons: in flight they act like keys, in the menus they move the focus
const PAD_FLY = { 0: 'Space', 1: 'KeyR', 2: 'KeyM', 3: 'KeyC', 4: 'KeyT', 9: 'Escape' },
  PAD_MENU = {
    0: 'nav:ok',
    1: 'Escape',
    9: 'Escape',
    12: 'nav:up',
    13: 'nav:down',
    14: 'nav:left',
    15: 'nav:right',
  };
export class Input {
  constructor() {
    this.k = new Set();
    this.v = { roll: 0, pitch: 0, yaw: 0, thr: 0, flip: false, kb: true };
    this.src = 'keyboard';
    this.btn = {};
    this.handlers = {};
    this.cfg = readObject(KEY);
    this.kbThr = 0;
    this.held = 0; // how long W or S has been held
    this.cut = false;
    this.mouse = false;
    this.mx = 0;
    this.my = 0;
    this.rest = null; // stick positions while the keyboard is in charge
    this.lost = false; // the controller in use was unplugged
    this.grab = false; // which keys to keep from the browser: 'fly', 'sticks' or false
    addEventListener('keydown', (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return; // browser shortcuts
      if (e.target.closest?.('input,select,textarea') && e.code !== 'Escape') return;
      if (this.grab && (this.grab === 'fly' ? FLIGHT : SCROLL).includes(e.code)) e.preventDefault();
      if (!e.repeat) this.emit(e.code);
      this.k.add(e.code);
    });
    addEventListener('keyup', (e) => this.k.delete(e.code));
    addEventListener('blur', () => this.release());
  }
  release() {
    this.k.clear();
    this.mx = this.my = 0;
  }
  reset() {
    // new flight: throttle closed, sticks centred
    const v = this.v;
    v.roll = v.pitch = v.yaw = v.thr = 0;
    this.kbThr = this.held = this.mx = this.my = 0;
    this.cut = this.lost = false;
  }
  on(c, f) {
    (this.handlers[c] = this.handlers[c] || []).push(f);
  }
  emit(c) {
    (this.handlers[c] || []).forEach((f) => f());
  }
  pad() {
    let best = null,
      rank = 0;
    for (const g of navigator.getGamepads?.() || []) {
      if (!g || g.connected === false) continue;
      const r = this.cfg[g.id] ? 3 : g.axes.length < 4 ? 0 : g.mapping === 'standard' ? 2 : 1;
      if (r > rank) {
        best = g;
        rank = r;
      }
    }
    return best;
  }
  map(g) {
    return (
      this.cfg[g.id] ||
      (g.mapping === 'standard'
        ? { roll: [2, 1], pitch: [3, -1], yaw: [0, 1], thr: [1, -1], spring: true, dead: 0.06 }
        : { roll: [0, 1], pitch: [1, 1], thr: [2, 1], yaw: [3, 1], spring: false, dead: 0.01 })
    );
  }
  save(id, m) {
    this.cfg[id] = m;
    write(KEY, this.cfg);
  }
  axis(g, m, k) {
    const a = m[k];
    if (!a) return 0;
    let x = g.axes[a[0]] || 0;
    if (a[3] !== undefined && a[3] !== a[2]) x = (2 * (x - a[2])) / (a[3] - a[2]) - 1;
    x = cl(x * a[1]);
    const d = m.dead || 0;
    return Math.abs(x) < d ? 0 : (Math.sign(x) * (Math.abs(x) - d)) / (1 - d);
  }
  buttons(flying) {
    // called every frame in every state, so that a controller can also leave the menus
    const g = this.pad();
    if (!g || g.mapping !== 'standard') return;
    const B = flying ? PAD_FLY : PAD_MENU;
    for (let i = 0; i < g.buttons.length; i++) {
      const p = !!g.buttons[i]?.pressed;
      if (p && !this.btn[i] && B[i]) this.emit(B[i]);
      this.btn[i] = p;
    }
  }
  poll(dt, mode, hover = 0.25, up = 1) {
    const g = this.pad(),
      v = this.v;
    v.flip = this.k.has('ShiftLeft') || this.k.has('ShiftRight');
    if (g) this.pollPad(g, mode, hover);
    else {
      this.rest = null;
      if (this.src === 'pad') {
        this.src = 'keyboard';
        this.kbThr = v.thr;
        this.lost = true;
      }
    }
    const K = this.k,
      ax = (a, b) => (K.has(b) ? 1 : 0) - (K.has(a) ? 1 : 0),
      kr = ax('ArrowLeft', 'ArrowRight'),
      kp = ax('ArrowDown', 'ArrowUp'),
      ky = ax('KeyA', 'KeyD'),
      kt = ax('KeyS', 'KeyW');
    if (this.src === 'pad' && (kr || kp || ky || kt)) {
      this.src = 'keyboard';
      this.kbThr = v.thr;
      this.rest = null;
    }
    if (this.src === 'keyboard') this.pollKeys(dt, mode, hover, up, kr, kp, ky, kt);
    v.kb = this.src === 'keyboard' && !this.mouse;
    return v;
  }
  pollPad(g, mode, hover) {
    const m = this.map(g),
      v = this.v;
    if (this.src !== 'pad') {
      // Take over only when a stick moves. A radio rests with its throttle at the bottom stop, so its position alone means nothing.
      if (!this.rest || this.rest.id !== g.id)
        this.rest = { id: g.id, x: STICKS.map((k) => this.axis(g, m, k)) };
      if (!STICKS.some((k, i) => Math.abs(this.axis(g, m, k) - this.rest.x[i]) > 0.15)) return;
      this.src = 'pad';
    }
    v.roll = this.axis(g, m, 'roll');
    v.pitch = this.axis(g, m, 'pitch');
    v.yaw = this.axis(g, m, 'yaw');
    const t = this.axis(g, m, 'thr');
    if (m.spring && mode !== 'assist') {
      const c = hover;
      v.thr = t >= 0 ? c + (1 - c) * t * t * 0.85 + (1 - c) * t * 0.15 : c * (1 + t);
    } else v.thr = (t + 1) / 2;
    if (g.mapping === 'standard' && g.buttons[5]?.pressed) v.flip = true;
  }
  pollKeys(dt, mode, hover, up, kr, kp, ky, kt) {
    const v = this.v,
      sh = v.flip,
      lim = sh ? 1 : mode === 'acro' ? 0.52 : 0.85, // arrows alone: part stick for control, with Shift: stick to the stop
      back = this.mouse ? 3 : 9,
      f = (o, t, rate, back) => {
        const r = (t === 0 ? back : rate) * dt;
        return Math.abs(t - o) <= r ? t : o + Math.sign(t - o) * r;
      };
    v.roll = f(v.roll, kr * lim, sh ? 9 : 4.5, back);
    v.pitch = f(v.pitch, kp * lim, sh ? 9 : 4.5, back);
    v.yaw = f(v.yaw, ky * 0.55, 4, 9);
    if (mode === 'assist') v.thr = f(v.thr, 0.5 + kt * 0.38, 3, 4);
    else {
      // W/S: ramp the throttle, S drops it faster when held. Released: hover throttle, cut while upside down so thrust does not push the quad into the floor
      this.held = kt ? this.held + dt : 0;
      const inv = up < 0.15;
      if (kt) {
        this.cut = false;
        this.kbThr = cl(
          this.kbThr + kt * dt * (kt > 0 ? 0.75 : 1.1 + 2 * Math.min(1, this.held / 0.3)),
          0,
          1,
        );
      } else if (this.kbThr > 0.03) {
        if (inv) this.cut = true;
        const to = inv ? 0.04 : hover;
        this.kbThr += (to - this.kbThr) * Math.min(1, dt * (this.cut ? 16 : 2.2));
        if (!inv && Math.abs(to - this.kbThr) < 0.02) this.cut = false;
      }
      v.thr = this.kbThr;
    }
    if (this.mouse) {
      v.roll = cl(v.roll + this.mx);
      v.pitch = cl(v.pitch + this.my);
    }
    this.mx = this.my = 0;
  }
}
