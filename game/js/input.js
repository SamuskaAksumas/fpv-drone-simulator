// RC transmitters (USB joystick), gamepads and keyboard -> normalised AETR sticks.
const KEY = 'fpv.input';
const cl = (x, a = -1, b = 1) => (x < a ? a : x > b ? b : x);
export class Input {
  constructor() {
    this.k = new Set();
    this.s = { roll: 0, pitch: 0, yaw: 0, thr: 0 };
    this.v = { roll: 0, pitch: 0, yaw: 0, thr: 0 };
    this.src = 'keyboard';
    this.btn = {};
    this.handlers = {};
    this.cfg = {};
    try {
      this.cfg = JSON.parse(localStorage.getItem(KEY) || '{}');
    } catch {}
    this.kbThr = 0;
    this.mouse = false;
    this.mx = 0;
    this.my = 0;
    this.enabled = true;
    addEventListener('keydown', (e) => {
      if (e.target.closest?.('input,select,textarea') && e.code !== 'Escape') return;
      if (
        ['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab'].includes(e.code) &&
        this.enabled
      )
        e.preventDefault();
      if (!e.repeat) this.emit(e.code);
      this.k.add(e.code);
    });
    addEventListener('keyup', (e) => this.k.delete(e.code));
    addEventListener('blur', () => this.k.clear());
  }
  on(c, f) {
    (this.handlers[c] = this.handlers[c] || []).push(f);
  }
  emit(c) {
    (this.handlers[c] || []).forEach((f) => f());
  }
  pad() {
    const p = navigator.getGamepads ? [...navigator.getGamepads()].filter(Boolean) : [];
    return p.find((g) => this.cfg[g.id]) || p.find((g) => g.mapping === 'standard') || p[0] || null;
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
    localStorage.setItem(KEY, JSON.stringify(this.cfg));
  }
  poll(dt, mode, hover = 0.25, up = 1) {
    const g = this.pad(),
      v = this.v,
      sh = this.k.has('ShiftLeft') || this.k.has('ShiftRight');
    v.flip = sh;
    if (g) {
      const m = this.map(g),
        r = (k) => {
          const a = m[k];
          let x = g.axes[a[0]] || 0;
          if (a[2] !== undefined) x = (2 * (x - a[2])) / (a[3] - a[2]) - 1;
          x = cl(x * a[1]);
          const d = m.dead || 0;
          return Math.abs(x) < d ? 0 : (Math.sign(x) * (Math.abs(x) - d)) / (1 - d);
        };
      const moved =
        Math.abs(r('roll')) + Math.abs(r('pitch')) + Math.abs(r('yaw')) > 0.15 || Math.abs(r('thr')) > 0.15;
      if (moved || this.src === 'pad') {
        this.src = 'pad';
        this.id = g.id;
        v.roll = r('roll');
        v.pitch = r('pitch');
        v.yaw = r('yaw');
        const t = r('thr');
        if (m.spring && mode !== 'assist') {
          const c = hover;
          v.thr = t >= 0 ? c + (1 - c) * t * t * 0.85 + (1 - c) * t * 0.15 : c * (1 + t);
        } else v.thr = (t + 1) / 2;
      }
      const B = { 0: 'Space', 1: 'KeyR', 2: 'KeyM', 3: 'KeyC', 9: 'Escape', 4: 'KeyT' };
      if (g.mapping === 'standard')
        for (const [i, c] of Object.entries(B)) {
          const p = g.buttons[i]?.pressed;
          if (p && !this.btn[i]) this.emit(c);
          this.btn[i] = p;
        }
      if (g.mapping === 'standard' && g.buttons[5]?.pressed) v.flip = true;
    }
    const K = this.k,
      ax = (a, b) => (K.has(b) ? 1 : 0) - (K.has(a) ? 1 : 0);
    const kr = ax('ArrowLeft', 'ArrowRight'),
      kp = ax('ArrowDown', 'ArrowUp'),
      ky = ax('KeyA', 'KeyD'),
      kt = ax('KeyS', 'KeyW');
    if (kr || kp || ky || kt) this.src = 'keyboard';
    if (this.src === 'keyboard') {
      const lim = sh ? 1 : mode === 'acro' ? 0.52 : 0.85,
        dn = this.mouse ? 3 : 9, // arrows alone: part stick for control, with Shift: stick to the stop
        f = (o, t, up, dn) => {
          const r = (t === 0 ? dn : up) * dt;
          return Math.abs(t - o) <= r ? t : o + Math.sign(t - o) * r;
        };
      v.roll = f(v.roll, kr * lim, sh ? 9 : 4.5, dn);
      v.pitch = f(v.pitch, kp * lim, sh ? 9 : 4.5, dn);
      v.yaw = f(v.yaw, ky * 0.55, 4, 9);
      if (mode === 'assist') v.thr = f(v.thr, 0.5 + kt * 0.38, 3, 4);
      else {
        // W/S: ramp the throttle, S drops it faster when held. Released: hover throttle, cut while upside down so thrust does not push the quad into the floor
        this.th = kt ? (this.th || 0) + dt : 0;
        const inv = up < 0.15;
        if (kt) {
          this.cut = false;
          this.kbThr = cl(
            this.kbThr + kt * dt * (kt > 0 ? 0.75 : 1.1 + 2 * Math.min(1, this.th / 0.3)),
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
    }
    v.kb = this.src === 'keyboard' && !this.mouse;
    return v;
  }
}
