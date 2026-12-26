// Menus, flight-school intro, controller calibration, OSD.
import * as THREE from 'three';
import { read, write } from './storage.js';
const $ = (s) => document.querySelector(s),
  fmt = (t) =>
    t == null
      ? ''
      : `${Math.floor(t / 60) ? Math.floor(t / 60) + ':' : ''}${(t % 60).toFixed(2).padStart(t >= 60 ? 5 : 4, '0')}`,
  MN = ['No medal', 'Bronze', 'Silver', 'Gold'],
  esc = (t) =>
    String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const KEYS = [
  ['Space', 'Arm / disarm the motors'],
  ['W S', 'Throttle up / down'],
  ['A D', 'Yaw left / right'],
  ['Arrow keys', 'Pitch and roll'],
  ['Shift + arrow', 'Full stick: flips and rolls'],
  ['M', 'Flight mode'],
  ['C', 'Camera'],
  ['V', 'Digital / analog video'],
  ['T', 'Flip over after a crash'],
  ['R', 'Restart'],
  ['H', 'Show or hide this help'],
  ['Esc', 'Pause'],
];
const PV = new THREE.Vector3();
export class UI {
  constructor(g, courses, levels) {
    this.g = g;
    this.C = courses;
    this.L = levels;
    this.el = $('#ui');
    this.hud = $('#hud');
    this.osdC = $('#osd');
    this.ctx = this.osdC.getContext('2d');
    this.sc = $('#sticks').getContext('2d');
    this.dom = Object.fromEntries(
      ['tname', 'ttext', 'tbar', 'clock', 'sticks', 'keys', 'crash', 'toast'].map((k) => [k, $('#' + k)]),
    );
    this.dom.fill = $('#tbar i');
    this.last = {}; // what the HUD shows now, to touch the page only when it changes
    this.loaded = false;
    this.oT = 0;
    this.flight = 0; // number of the latest request to fly; older ones are cancelled
  }
  show(h, focus) {
    // A button marked data-back is what Escape and the gamepad's B button press.
    this.el.innerHTML = h;
    this.el.classList.add('on');
    this.el.scrollTop = 0;
    this.g.input.grab = false;
    this.el
      .querySelectorAll('[data-a]')
      .forEach((b) => b.addEventListener('click', () => this.act(b.dataset.a, b.dataset.v)));
    cancelAnimationFrame(this.loop);
    if (focus) this.el.querySelector(focus)?.focus({ preventScroll: true });
  }
  hide() {
    this.el.classList.remove('on');
    this.el.innerHTML = '';
    this.g.input.grab = 'fly';
    cancelAnimationFrame(this.loop);
    document.activeElement?.blur?.();
  }
  toMenu() {
    // leaves a flight for good
    const g = this.g;
    this.flight++;
    if (g.state === 'menu') return;
    g.state = 'menu';
    g.post.first = true;
    g.audio.suspend();
    this.hud.hidden = true;
    this.clearOsd();
  }
  toFlight() {
    const g = this.g;
    g.state = 'fly';
    g.post.first = true;
    g.input.release();
    this.hide();
    this.hud.hidden = false;
    g.audio.resume();
  }
  act(a, v) {
    const g = this.g;
    ({
      title: () => this.title(),
      learn: () => this.learn(+v || 0),
      courses: () => this.courses(),
      settings: () => this.settings(),
      pad: () => this.pad(),
      go: () => this.go(v),
      resume: () => this.toFlight(),
      restart: () => {
        this.toFlight();
        g.restart();
      },
    })[a]?.();
  }
  nav(d) {
    // menus with a gamepad: move the focus, change values, press buttons
    if (!this.el.classList.contains('on')) return;
    const L = [...this.el.querySelectorAll('button,select,input')].filter(
        (e) => !e.disabled && e.offsetParent,
      ),
      e = document.activeElement,
      i = L.indexOf(e);
    if (!L.length) return;
    if (i < 0) return L[0].focus();
    if (d === 'ok') return e.click();
    const side = d === 'left' || d === 'right',
      s = d === 'left' || d === 'up' ? -1 : 1;
    if (side && e.tagName === 'SELECT')
      e.selectedIndex = Math.max(0, Math.min(e.length - 1, e.selectedIndex + s));
    else if (side && e.type === 'range') s < 0 ? e.stepDown() : e.stepUp();
    else return L[(i + s + L.length) % L.length].focus();
    e.dispatchEvent(new Event('input', { bubbles: true }));
  }
  boot() {
    this.title();
  }
  progress(p, s) {
    this.p = p;
    const b = $('.load i');
    if (b) {
      b.style.width = p * 100 + '%';
      const t = $('#ls');
      if (t) t.textContent = s;
    }
  }
  ready() {
    this.loaded = true;
    if (this.g.state === 'menu' && $('.title')) this.title();
  }
  error(
    e,
    title = 'The map could not be loaded',
    help = 'Start the game with start.bat or npm start, then reload.',
  ) {
    this.hud.hidden = true;
    this.show(
      `<div class="dlg"><div><h2>${title}</h2><p>${esc(e.message || e)}</p><p>${help}</p><button class="btn" onclick="location.reload()">Reload</button></div></div>`,
    );
  }
  title() {
    this.toMenu();
    const first = !read('fpv.seen');
    const d = this.loaded ? '' : 'disabled';
    this.show(
      `<div class="title"><div><h1>Werkhalle<br><span>FPV</span></h1><p class="lead">Learn to fly a 5-inch quad in the training hall. Then take it through an abandoned steelworks.</p></div><div><div class="menu">${first ? `<button class="main" data-a="learn">How it works</button><button data-a="courses" ${d}>Fly</button>` : `<button class="main" data-a="courses" ${d}>Fly</button><button data-a="learn">How it works</button>`}<button data-a="pad">Controller</button><button data-a="settings">Settings</button></div>${this.loaded ? '' : `<div class="load"><i style="width:${(this.p || 0) * 100}%"></i></div><p id="ls" class="mute" style="margin:8px 0 0">Loading map</p>`}</div></div>`,
    );
  }
  courses() {
    this.toMenu();
    const B = this.g.best,
      li = (m) =>
        this.C.filter((c) => c.map === m)
          .map((c) => {
            const b = B[c.id];
            return `<button class="c" data-a="go" data-v="${c.id}"><b>${c.name}</b><em>${b ? fmt(b.t) : ''}${c.free ? '' : `<i class="medal m${b?.m || 0}" title="${MN[b?.m || 0]}"></i>`}</em><span>${c.free ? 'No timer' : this.L[c.level]}${c.mode ? ', ' + { assist: 'altitude hold', angle: 'self-level', horizon: 'horizon', acro: 'acro' }[c.mode] : ''}</span><em class="mute">${c.par ? 'Gold ' + c.par[0] + ' s' : ''}</em></button>`;
          })
          .join('');
    this.show(
      `<div class="sheet"><div class="top"><h2>Choose a flight</h2><div class="row"><button class="btn sec" data-a="learn">How it works</button><button class="btn sec" data-a="settings">Settings</button><button class="btn sec" data-a="title" data-back>Back</button></div></div><div class="maps"><section><h3>Training hall</h3><p class="mute">Work down the list. Each drill adds one skill.</p>${li('hall')}</section><section><h3>Abandoned steelworks</h3><p class="mute">Wind, long lines, concrete between you and the antenna.</p>${li('steel')}</section></div></div>`,
    );
  }
  go(id) {
    const c = this.C.find((x) => x.id === id),
      g = this.g;
    this.toMenu();
    const flight = this.flight,
      alive = () => this.flight === flight;
    write('fpv.seen', '1');
    this.show(
      `<div class="dlg"><div><h3 class="mute">${c.map === 'hall' ? 'Training hall' : 'Steelworks'}</h3><h2>${c.name}</h2><p>${c.text}</p>${c.par ? `<p class="mute">Gold ${c.par[0]} s, silver ${c.par[1]} s, bronze ${c.par[2]} s${c.laps > 1 ? `, ${c.laps} laps` : ''}</p>` : ''}<label class="fld" style="max-width:420px;margin:0 0 18px"><span>Flight mode</span><select id="fm">${[
        ['assist', 'Altitude hold'],
        ['angle', 'Angle, self-level'],
        ['horizon', 'Horizon, self-level with flips'],
        ['acro', 'Acro, full manual'],
      ]
        .map(
          ([v, t]) =>
            `<option value="${v}" ${g.startMode(c) === v ? 'selected' : ''}>${t}${c.mode === v ? ' (lesson default)' : ''}</option>`,
        )
        .join(
          '',
        )}</select></label><p class="mute">Flip or roll in any mode: climb first, then hold <kbd>Shift</kbd> and press an arrow key. On a gamepad hold the right shoulder button.</p><div class="load" id="lb" style="width:100%"><i></i></div><p id="ls" class="mute"></p><div class="row"><button class="btn" id="st">Start</button><button class="btn sec" data-a="courses" data-back>Back</button></div></div></div>`,
    );
    const st = $('#st');
    st.focus();
    st.onclick = async () => {
      st.disabled = true;
      try {
        await g.start(id, (p, s) => alive() && this.progress(p, s), $('#fm').value, alive);
      } catch (e) {
        console.error(e);
        if (alive()) this.error(e);
      }
    };
  }
  fly(c) {
    this.hide();
    this.hud.hidden = false;
    this.dom.tname.textContent = c.name;
    this.help();
  }
  set(k, v) {
    // text of a HUD element, written only when it changed
    if (this.last[k] === v) return;
    this.last[k] = v;
    this.dom[k].textContent = v;
  }
  help() {
    const g = this.g;
    this.dom.keys.innerHTML =
      g.set.hints && g.input.src !== 'pad' ? KEYS.map(([k, t]) => `<kbd>${k}</kbd> ${t}`).join('<br>') : '';
    this.dom.sticks.style.display = g.set.hints ? '' : 'none';
  }
  stepText(s, g) {
    const c = g.course,
      L = c.laps > 1 ? `Lap ${Math.min(g.lap + 1, c.laps)} of ${c.laps}. ` : '';
    this.st = !s ? '' : s.say || (s.t === 'gate' ? `${L}Gate ${g.step + 1} of ${c.steps.length}` : '');
  }
  toast(t) {
    const e = this.dom.toast;
    e.textContent = t;
    e.classList.add('on');
    clearTimeout(this.tt);
    this.tt = setTimeout(() => e.classList.remove('on'), 1300);
  }
  crash(why, canFlip) {
    const e = this.dom.crash,
      [r, t] = this.g.input.src === 'pad' ? ['B', 'left shoulder button'] : ['R', 'T'];
    e.hidden = !why;
    if (why)
      e.innerHTML = `<b>${why}</b>Press <kbd>${r}</kbd> to restart${canFlip ? ` or <kbd>${t}</kbd> to flip over and carry on` : ''}`;
  }
  pause() {
    const g = this.g;
    if (g.state !== 'fly') return;
    g.state = 'pause';
    g.audio.suspend();
    if (document.pointerLockElement) document.exitPointerLock();
    this.hud.hidden = true;
    this.show(
      `<div class="dlg"><div><h2>Paused</h2><p class="mute">${g.course.name}</p><div class="menu"><button class="main" data-a="resume" data-back>Resume</button><button data-a="restart">Restart</button><button data-a="settings">Settings</button><button data-a="courses">Choose another flight</button></div></div></div>`,
      '.main',
    );
  }
  escape() {
    if (this.g.state === 'fly') this.pause();
    else this.el.querySelector('[data-back]')?.click();
  }
  back() {
    // from the settings: to the pause menu or the title
    if (this.g.state === 'pause') {
      this.g.state = 'fly';
      this.pause();
    } else this.title();
  }
  finish({ c, t, medal: m, best, old }) {
    const g = this.g,
      list = this.C.filter((x) => x.map === c.map && !x.free),
      nx = list[list.indexOf(c) + 1];
    g.state = 'over';
    g.audio.suspend();
    this.hud.hidden = true;
    this.show(
      `<div class="dlg"><div><h3>${c.name} complete</h3><div class="big">${fmt(t)}</div><p><i class="medal m${m}" style="margin:0 8px 0 0"></i>${MN[m]}${m < 3 ? `. ${['Bronze', 'Silver', 'Gold'][m]} needs ${[c.par[2], c.par[1], c.par[0]][m]} s` : ''}</p><p class="mute">${best && old ? `New best, ${(old.t - t).toFixed(2)} s faster` : old ? `Your best is ${fmt(old.t)}` : 'First completed run'}</p><div class="row">${nx ? `<button class="btn" data-a="go" data-v="${nx.id}">Next: ${nx.name}</button>` : ''}<button class="btn sec" data-a="restart">Fly again</button><button class="btn sec" data-a="courses" data-back>All flights</button></div></div></div>`,
      '.btn',
    );
  }
  settings() {
    const g = this.g,
      s = g.set,
      R = (k, n, a, b, st, u = '') =>
        `<label class="fld"><span>${n}</span><output id="o_${k}">${s[k]}${u}</output><input type="range" data-k="${k}" data-u="${u}" min="${a}" max="${b}" step="${st}" value="${s[k]}"></label>`,
      S = (k, n, o) =>
        `<label class="fld"><span>${n}</span><select data-k="${k}">${o.map(([v, t]) => `<option value="${v}" ${s[k] === v ? 'selected' : ''}>${t}</option>`).join('')}</select></label>`,
      B = (k, n) =>
        `<label class="fld"><span>${n}</span><input type="checkbox" data-k="${k}" ${s[k] ? 'checked' : ''}></label>`;
    this.show(
      `<div class="sheet"><div class="top"><h2>Settings</h2><button class="btn" id="bk" data-back>Done</button></div><div class="set"><section><h3>Camera and video</h3>${R('fov', 'Field of view', 80, 150, 1, '°')}${R('tilt', 'Camera tilt', 0, 55, 1, '°')}${S(
        'video',
        'Video link',
        [
          ['digital', 'Digital HD'],
          ['analog', 'Analog 5.8 GHz'],
          ['clean', 'Clean, no losses'],
        ],
      )}${S('quality', 'Image quality', [
        ['low', 'Low'],
        ['medium', 'Medium'],
        ['high', 'High'],
        ['ultra', 'Ultra'],
      ])}${R('blur', 'Motion blur', 0, 1.5, 0.1)}</section><section><h3>Quad</h3>${R('rate', 'Maximum rate', 300, 1200, 10, '°/s')}${R('center', 'Centre sensitivity', 30, 250, 5, '°/s')}${R('expo', 'Expo', 0, 1, 0.05)}${R('wind', 'Wind outdoors', 0, 3, 0.1)}${B('battery', 'Battery runs out')}</section><section><h3>Sound and controls</h3>${R('vol', 'Volume', 0, 1, 0.05)}${S(
        'persp',
        'Microphone',
        [
          ['onboard', 'On the quad'],
          ['pilot', 'Where the pilot stands'],
        ],
      )}${B('mouse', 'Mouse steers pitch and roll (click the view)')}${B('hints', 'Show keys and sticks')}${B('osd', 'On-screen display')}<div><button class="btn sec" data-a="pad">Set up controller</button></div></section></div></div>`,
    );
    this.el.querySelectorAll('[data-k]').forEach((i) =>
      i.addEventListener('input', () => {
        const k = i.dataset.k;
        s[k] = i.type === 'checkbox' ? i.checked : i.type === 'range' ? +i.value : i.value;
        const o = $('#o_' + k);
        if (o) o.textContent = i.value + (i.dataset.u || '');
        if (k === 'quality') g.resetAuto();
        g.apply();
        this.help();
      }),
    );
    $('#bk').onclick = () => this.back();
  }
  pad() {
    const g = this.g;
    let step = -1,
      base = null,
      hold = 0,
      cand = null,
      map = {},
      lim = null,
      tEnd = 0;
    const ST = [
      ['thr', 'Push the throttle stick all the way up and hold it'],
      ['yaw', 'Push the yaw stick all the way right and hold it'],
      ['pitch', 'Push the pitch stick all the way forward and hold it'],
      ['roll', 'Push the roll stick all the way right and hold it'],
    ];
    this.show(
      `<div class="sheet"><div class="top"><h2>Controller</h2><button class="btn sec" id="bk" data-back>Back</button></div><div class="learn"><div><h3 id="pn"></h3><p id="pt"></p><div class="row"><button class="btn" id="cal">Calibrate</button><label class="row"><input type="checkbox" id="spr" style="width:20px;height:20px;accent-color:var(--hi)">Throttle springs back to centre</label></div><h3 style="margin-top:28px">Keyboard</h3><table>${KEYS.map(([a, b]) => `<tr><td><kbd>${a}</kbd></td><td>${b}</td></tr>`).join('')}</table></div><canvas id="pc" width="960" height="600"></canvas></div></div>`,
    );
    $('#bk').onclick = () => (g.state === 'pause' ? this.settings() : this.title());
    const c = $('#pc').getContext('2d');
    $('#cal').onclick = () => {
      const p = g.input.pad();
      if (!p) return;
      step = 0;
      base = [...p.axes];
      hold = 0;
      cand = null;
      map = {};
    };
    $('#spr').onchange = (e) => {
      const p = g.input.pad();
      if (p) g.input.save(p.id, { ...g.input.map(p), spring: e.target.checked });
    };
    let id = null,
      last = performance.now();
    const f = () => {
      this.loop = requestAnimationFrame(f);
      const now = performance.now(),
        dt = (now - last) / 1000;
      last = now;
      const p = g.input.pad();
      if ((p?.id || '') !== id) {
        id = p?.id || '';
        $('#pn').textContent = p ? p.id.replace(/\(.*\)/, '').trim() : 'No controller found';
        $('#cal').disabled = !p;
        $('#spr').checked = p ? !!g.input.map(p).spring : false;
      }
      let msg = p
        ? 'Move the sticks. The picture should follow them. If it does not, calibrate.'
        : 'Connect a radio transmitter in USB joystick mode or a gamepad, then move a stick. A real radio gives the closest feel. The keyboard also works.';
      if (p && step >= 0) {
        if (step < 4) {
          msg = ST[step][1];
          let bi = -1,
            bd = 0.45;
          p.axes.forEach((a, i) => {
            const d = Math.abs(a - base[i]);
            if (d > bd && !Object.values(map).some((m) => m[0] === i)) {
              bd = d;
              bi = i;
            }
          });
          if (bi >= 0 && bi === cand) {
            hold += dt;
            if (hold > 0.55) {
              map[ST[step][0]] = [bi, Math.sign(p.axes[bi] - base[bi])];
              step++;
              hold = 0;
              cand = null;
              if (step === 4) {
                lim = p.axes.map((a) => [a, a]);
                tEnd = now + 5000;
              }
            }
          } else {
            cand = bi;
            hold = 0;
          }
        } else {
          msg = 'Move both sticks in full circles, right into the corners';
          p.axes.forEach((a, i) => {
            lim[i][0] = Math.min(lim[i][0], a);
            lim[i][1] = Math.max(lim[i][1], a);
          });
          if (now > tEnd) {
            const m = { spring: $('#spr').checked, dead: p.mapping === 'standard' ? 0.06 : 0.012 };
            for (const k in map) {
              const [i, s] = map[k],
                [a, b] = lim[i];
              m[k] = b - a > 0.8 ? [i, s, a, b] : [i, s];
            }
            g.input.save(p.id, m);
            step = -1;
            this.toast('Controller saved');
          }
        }
      }
      $('#pt').textContent = msg;
      const v = g.input.poll(dt, 'acro');
      c.fillStyle = '#1c1f1e';
      c.fillRect(0, 0, 960, 600);
      this.gimbal(c, 270, 300, 170, v.yaw, v.thr * 2 - 1, 'Throttle and yaw');
      this.gimbal(c, 690, 300, 170, v.roll, v.pitch, 'Pitch and roll');
    };
    f();
  }
  gimbal(c, x, y, r, a, b, t) {
    c.strokeStyle = 'rgba(236,235,230,.22)';
    c.lineWidth = 2;
    c.strokeRect(x - r, y - r, 2 * r, 2 * r);
    c.beginPath();
    c.moveTo(x - r, y);
    c.lineTo(x + r, y);
    c.moveTo(x, y - r);
    c.lineTo(x, y + r);
    c.stroke();
    const px = x + a * r * 0.92,
      py = y - b * r * 0.92;
    c.strokeStyle = '#8d8f8a';
    c.lineWidth = r * 0.09;
    c.lineCap = 'round';
    c.beginPath();
    c.moveTo(x, y);
    c.lineTo(px, py);
    c.stroke();
    c.fillStyle = '#ff6a13';
    c.beginPath();
    c.arc(px, py, r * 0.13, 0, 7);
    c.fill();
    if (t) {
      c.fillStyle = '#ecebe6';
      c.font = '24px Bahnschrift,sans-serif';
      c.textAlign = 'center';
      c.fillText(t, x, y + r + 42);
    }
  }
  quad(c, x, y, s, ang, spin = 0, thr = 1) {
    c.save();
    c.translate(x, y);
    c.rotate(ang);
    c.fillStyle = '#d9d8d2';
    c.fillRect(-s * 0.9, -s * 0.05, s * 1.8, s * 0.1);
    c.fillStyle = '#3a3e3c';
    c.fillRect(-s * 0.32, -s * 0.34, s * 0.64, s * 0.3);
    c.fillStyle = '#ff6a13';
    for (const q of [-1, 1]) {
      c.fillRect(q * s * 0.82 - s * 0.07, -s * 0.2, s * 0.14, s * 0.18);
      c.globalAlpha = 0.55;
      c.beginPath();
      c.ellipse(q * s * 0.82, -s * 0.23, s * 0.42, s * 0.035, 0, 0, 7);
      c.fill();
      c.globalAlpha = 1;
    }
    c.restore();
  }
  arrow(c, x, y, dx, dy, col, w = 6, t) {
    const l = Math.hypot(dx, dy);
    if (l < 4) return;
    const a = Math.atan2(dy, dx);
    c.strokeStyle = c.fillStyle = col;
    c.lineWidth = w;
    c.lineCap = 'butt';
    c.beginPath();
    c.moveTo(x, y);
    c.lineTo(x + dx - Math.cos(a) * 14, y + dy - Math.sin(a) * 14);
    c.stroke();
    c.save();
    c.translate(x + dx, y + dy);
    c.rotate(a);
    c.beginPath();
    c.moveTo(0, 0);
    c.lineTo(-22, -12);
    c.lineTo(-22, 12);
    c.fill();
    c.restore();
    if (t) {
      c.font = '22px Bahnschrift,sans-serif';
      c.textAlign = dx < -5 ? 'right' : 'left';
      c.fillText(t, x + dx + (dx < -5 ? -14 : 14), y + dy + 6);
    }
  }
  learn(i) {
    const g = this.g,
      P = [
        [
          'Two sticks, four commands',
          `<p>The left stick is throttle (up and down) and yaw (turning on the spot). The right stick is pitch (nose down or up) and roll (lean left or right).</p><p>Try it: use your radio, gamepad, or <kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> and the arrow keys. The quad in the picture follows.</p>`,
        ],
        [
          'It flies where it leans',
          `<p>The propellers only push along the quad's own up axis. Lean forward and part of that push drives you forward, so less is left to hold you up. That is why every turn and every sprint needs more throttle.</p><p>Drag across the picture to lean the quad. At 60° it needs twice the thrust to stay level.</p>`,
        ],
        [
          'Self-level or acro',
          `<p>In <b>angle</b> mode the stick sets how far the quad leans. Let go and it levels itself. In <b>acro</b> the stick sets how fast it rotates. Let go and it stays at that angle until you bring it back.</p><p>Every FPV pilot flies acro in the end, because it gives full control through rolls, loops and dives. To flip in the self-level modes too, hold <kbd>Shift</kbd> with an arrow key: the quad turns over once and levels itself. The school starts with altitude hold and gets you there step by step.</p>`,
        ],
        [
          'The air pushes back',
          `<ul><li><b>Propwash:</b> drop straight down and you fall into your own turbulent air. The quad shakes. Keep moving forward, or add throttle early.</li><li><b>Ground effect:</b> near the floor the air cushions you and the quad floats.</li><li><b>Speed:</b> drag grows with the square of speed. Flat out this quad reaches about 180 km/h.</li><li><b>Battery sag:</b> full throttle pulls over 100 A. Voltage drops and so does punch.</li></ul>`,
        ],
        [
          'You see through a radio link',
          `<p>The picture comes from a tilted wide-angle camera on the quad. Level flight looks nose-up until you lean into speed, so the first lessons use a flatter camera. Straight lines bend near the edges.</p><p>Concrete and steel block the signal. Digital video breaks into blocks and freezes. Analog turns to snow but keeps moving. When it gets bad, climb or turn back towards the pilot.</p>`,
        ],
      ];
    const [t, b] = P[i];
    this.show(
      `<div class="sheet"><div class="top"><h2>How it works</h2><button class="btn sec" data-a="title" data-back>Close</button></div><div class="learn"><div><h2>${t}</h2>${b}</div><canvas id="lc" width="1120" height="700" aria-label="${t}"></canvas></div><div class="top" style="margin:26px 0 0;align-items:center"><div class="steps">${P.map((_, k) => `<button data-a="learn" data-v="${k}" aria-label="Page ${k + 1}" aria-current="${k === i}"></button>`).join('')}</div><div class="row">${i ? `<button class="btn sec" data-a="learn" data-v="${i - 1}">Back</button>` : ''}${i < P.length - 1 ? `<button class="btn" data-a="learn" data-v="${i + 1}">Next</button>` : `<button class="btn" data-a="go" data-v="hover">Start the first lesson</button>`}</div></div></div>`,
    );
    g.input.grab = i === 0 ? 'sticks' : false;
    const cv = $('#lc'),
      c = cv.getContext('2d');
    let lean = 0.45,
      a = 0,
      ac = 0,
      tm = 0,
      last = performance.now(),
      px = 560,
      vy = 0,
      h = 0,
      yaw = 0;
    cv.onpointermove = (e) => {
      if (i === 1 && (e.buttons || e.pointerType === 'mouse'))
        lean = ((e.clientX - cv.getBoundingClientRect().left) / cv.clientWidth - 0.5) * 2.4;
    };
    const parts = [];
    const f = () => {
      this.loop = requestAnimationFrame(f);
      const n = performance.now(),
        dt = Math.min(0.05, (n - last) / 1000);
      last = n;
      tm += dt;
      const v = g.input.poll(dt, i === 0 ? 'assist' : 'acro');
      c.fillStyle = '#1c1f1e';
      c.fillRect(0, 0, 1120, 700);
      c.lineCap = 'butt';
      if (i === 0) {
        a += (v.roll * 0.8 - a) * dt * 9;
        yaw += v.yaw * dt * 2.4;
        h += ((v.thr - 0.5) * 2 - h) * dt * 4;
        c.save();
        c.translate(560, 210 - h * 80);
        c.rotate(a);
        c.scale(1, 0.52 - v.pitch * 0.22);
        c.rotate(yaw);
        c.strokeStyle = '#d9d8d2';
        c.lineWidth = 16;
        c.beginPath();
        for (const [x, y] of [
          [-1, -1],
          [1, 1],
          [1, -1],
          [-1, 1],
        ]) {
          c.moveTo(0, 0);
          c.lineTo(x * 105, y * 95);
        }
        c.stroke();
        c.fillStyle = '#3a3e3c';
        c.fillRect(-30, -62, 60, 124);
        c.fillStyle = '#ff6a13';
        c.beginPath();
        c.moveTo(-16, -62);
        c.lineTo(16, -62);
        c.lineTo(0, -92);
        c.fill();
        c.globalAlpha = 0.45;
        for (const [x, y] of [
          [-1, -1],
          [1, 1],
          [1, -1],
          [-1, 1],
        ]) {
          c.beginPath();
          c.arc(x * 105, y * 95, 58, 0, 7);
          c.fill();
        }
        c.restore();
        this.gimbal(c, 270, 510, 110, v.yaw, v.thr * 2 - 1, 'Throttle and yaw');
        this.gimbal(c, 850, 510, 110, v.roll, v.pitch, 'Pitch and roll');
      }
      if (i === 1) {
        const L = Math.max(-1.2, Math.min(1.2, lean)),
          W = 165,
          T = W / Math.cos(L),
          x = 560,
          y = 360;
        this.quad(c, x, y, 150, L);
        this.arrow(c, x, y - 40, Math.sin(L) * T, -Math.cos(L) * T, '#ff6a13', 9, 'Thrust');
        this.arrow(c, x, y + 20, 0, W, '#a9aaa5', 7, 'Weight');
        this.arrow(c, x, y - 40, Math.sin(L) * T, 0, '#5fd38d', 6, Math.abs(L) > 0.12 ? 'Acceleration' : '');
        c.fillStyle = '#ecebe6';
        c.font = '600 46px Bahnschrift,sans-serif';
        c.textAlign = 'left';
        c.fillText(`${Math.abs(L * 57.3).toFixed(0)}°`, 60, 90);
        c.font = '26px Bahnschrift,sans-serif';
        c.fillText(`Thrust needed: ${(1 / Math.cos(L)).toFixed(2)} × weight`, 60, 130);
      }
      if (i === 2) {
        const s = Math.sin(tm * 1.5),
          st = tm % 6 < 1.2 ? 1 : tm % 6 > 3 && tm % 6 < 4.2 ? -1 : 0;
        a += (st * 0.7 - a) * dt * 7;
        ac += st * dt * 1.6;
        if (tm % 6 < 0.05) ac = 0;
        c.fillStyle = '#ecebe6';
        c.font = '30px Bahnschrift,sans-serif';
        c.textAlign = 'center';
        c.fillText('Angle', 280, 90);
        c.fillText('Acro', 840, 90);
        this.quad(c, 280, 280, 140, a);
        this.quad(c, 840, 280, 140, ac);
        this.gimbal(c, 280, 520, 80, st, 0);
        this.gimbal(c, 840, 520, 80, st, 0);
        c.fillStyle = '#a9aaa5';
        c.font = '24px Bahnschrift,sans-serif';
        c.fillText(st ? 'Stick held' : 'Stick released', 560, 530);
      }
      if (i === 3) {
        const cyc = tm % 7,
          d = cyc > 3.4,
          sh = d && cyc < 6.2 ? 1 : 0;
        const y = d ? 170 + Math.min(1, (cyc - 3.4) / 2.6) * 250 : 170,
          x = 560,
          w = sh * 0.11 * (Math.sin(tm * 47) + Math.sin(tm * 31));
        if (parts.length < 260)
          for (let k = 0; k < 4; k++)
            parts.push({
              x: x + (k % 2 ? 115 : -115) + (Math.random() - 0.5) * 80,
              y: y - 20,
              vx: (Math.random() - 0.5) * 20,
              vy: 330 + Math.random() * 60,
              l: 1,
            });
        c.fillStyle = '#9fc6d6';
        for (const p of parts) {
          p.l -= dt * 0.75;
          if (sh && p.y > y - 60) {
            p.vx += (Math.random() - 0.5) * 2600 * dt;
            p.vy += (Math.random() - 0.75) * 1500 * dt;
          }
          p.x += p.vx * dt;
          p.y += p.vy * dt;
          if (p.y > 640) {
            p.y = 640;
            p.vx += Math.sign(p.x - x) * 1500 * dt;
            p.vy = 0;
          }
          c.globalAlpha = Math.max(0, p.l) * 0.5;
          c.fillRect(p.x, p.y, 4, 12);
        }
        c.globalAlpha = 1;
        for (let k = parts.length - 1; k >= 0; k--) if (parts[k].l <= 0) parts.splice(k, 1);
        this.quad(c, x + w * 60, y, 140, w);
        c.fillStyle = '#4a4e4b';
        c.fillRect(0, 648, 1120, 52);
        c.fillStyle = '#ecebe6';
        c.font = '28px Bahnschrift,sans-serif';
        c.textAlign = 'left';
        c.fillText(d ? 'Dropping into its own wash' : 'Clean hover', 50, 80);
      }
      if (i === 4) {
        const q = Math.max(0, Math.min(1, 0.5 + 0.62 * Math.cos(tm * 0.55)));
        for (let k = 0; k < 2; k++) {
          const X = 40 + k * 540,
            W = 500,
            Y = 120,
            H = 330;
          c.save();
          c.beginPath();
          c.rect(X, Y, W, H);
          c.clip();
          const gr = c.createLinearGradient(0, Y, 0, Y + H);
          gr.addColorStop(0, '#7fb1c4');
          gr.addColorStop(0.55, '#c9cfcb');
          gr.addColorStop(0.56, '#56584f');
          gr.addColorStop(1, '#33352f');
          c.fillStyle = gr;
          c.fillRect(X, Y, W, H);
          c.strokeStyle = '#ff6a13';
          c.lineWidth = 16;
          c.beginPath();
          c.arc(X + W / 2, Y + 260, 105, Math.PI, 0);
          c.stroke();
          if (k === 0) {
            for (let n2 = 0; n2 < 420 * (1 - q); n2++) {
              const bx = X + Math.floor(Math.random() * 21) * 24,
                by = Y + Math.floor(Math.random() * 14) * 24;
              c.fillStyle = `hsla(${190 + Math.random() * 40},14%,${25 + Math.random() * 45}%,${(1 - q) * 0.55})`;
              c.fillRect(bx, by, 24, 24);
            }
          } else {
            for (let n2 = 0; n2 < 5200 * Math.pow(1 - q, 1.5); n2++) {
              const v2 = (Math.random() * 255) | 0;
              c.fillStyle = `rgba(${v2},${v2},${v2},.8)`;
              c.fillRect(X + Math.random() * W, Y + Math.random() * H, 3 + Math.random() * 9, 2);
            }
          }
          c.restore();
          c.fillStyle = '#ecebe6';
          c.font = '26px Bahnschrift,sans-serif';
          c.textAlign = 'left';
          c.fillText(k ? 'Analog' : 'Digital', X, 100);
        }
        c.fillStyle = '#3a3e3c';
        c.fillRect(40, 540, 1040, 14);
        c.fillStyle = q > 0.5 ? '#5fd38d' : '#ff6a13';
        c.fillRect(40, 540, 1040 * q, 14);
        c.fillStyle = '#ecebe6';
        c.fillText(`Signal ${(q * 100).toFixed(0)}%`, 40, 600);
      }
    };
    f();
  }
  project(p) {
    const g = this.g,
      L = g.post,
      d = PV.set(p[0], p[1], p[2]).applyMatrix4(g.cam.matrixWorldInverse),
      asp = L.outW / L.outH,
      hh = (L.hfov * Math.PI) / 360,
      r3 = Math.hypot(d.x, d.y),
      th = Math.atan2(r3, -d.z);
    let lo = 0,
      hi = 3.2;
    const t = Math.min(th, 1.44),
      F = (r) => (1 - L.fisheye) * r * Math.tan(hh) + L.fisheye * Math.tan(Math.min(r * hh, 1.45)); // as in the lens shader
    const tt = Math.tan(t);
    for (let i = 0; i < 22; i++) {
      const m = (lo + hi) / 2;
      F(m) > tt ? (hi = m) : (lo = m);
    }
    const n = r3 > 1e-6 ? [d.x / r3, d.y / r3] : [0, 0];
    return {
      x: 0.5 + (n[0] * lo) / 2,
      y: 0.5 - (n[1] * lo * asp) / 2,
      behind: th > 1.44,
      n,
      dist: d.length(),
    };
  }
  clearOsd() {
    this.ctx.clearRect(0, 0, this.osdC.width, this.osdC.height);
  }
  osd(dt) {
    const g = this.g,
      q = g.q,
      D = this.dom;
    this.oT += dt;
    const cv = this.osdC,
      W = Math.max(1, Math.min(1920, innerWidth)),
      H = Math.max(1, Math.round((W * innerHeight) / Math.max(1, innerWidth)));
    if (cv.width !== W || cv.height !== H) {
      cv.width = W;
      cv.height = H;
    }
    const c = this.ctx;
    c.clearRect(0, 0, W, H);
    const s = g.done ? null : g.cur(),
      bar = s && s.t !== 'gate' ? Math.round((g.holdK || 0) * 100) : -1;
    if (bar !== this.last.bar) {
      this.last.bar = bar;
      D.tbar.style.opacity = bar < 0 ? 0 : 1;
      D.fill.style.width = Math.max(0, bar) + '%';
    }
    this.set(
      'ttext',
      !q.fc.armed && !g.crashT && !g.done
        ? g.input.src === 'pad'
          ? 'Throttle down, then arm (Space or A button)'
          : 'Press Space to arm'
        : this.st || '',
    );
    const best = g.best[g.course.id],
      clock = g.course.free ? '' : fmt(g.time) + '|' + (best ? fmt(best.t) : '');
    if (clock !== this.last.clock) {
      this.last.clock = clock;
      const [t, b] = clock.split('|');
      D.clock.innerHTML = b ? `${t}<small>Best ${b}</small>` : t;
    }
    if (this.src !== g.input.src || this.h !== g.set.hints) {
      this.src = g.input.src;
      this.h = g.set.hints;
      this.help();
    }
    const tp = s && (s.t === 'gate' ? g.map.gates.list[s.i].mid : s.p);
    if (tp && !g.crashT) {
      const p = this.project(tp);
      let x = p.x * W,
        y = p.y * H;
      const off = p.behind || x < 60 || x > W - 60 || y < 90 || y > H - 110;
      if (off) {
        const k = Math.max(Math.abs(p.n[0]) / (W / 2 - 80), Math.abs(p.n[1]) / (H / 2 - 130)) || 1;
        x = W / 2 + p.n[0] / k;
        y = H / 2 - p.n[1] / k;
        c.save();
        c.translate(x, y);
        c.rotate(Math.atan2(-p.n[1], p.n[0]));
        c.fillStyle = '#ff6a13';
        c.strokeStyle = 'rgba(0,0,0,.6)';
        c.lineWidth = 3;
        c.beginPath();
        c.moveTo(24, 0);
        c.lineTo(-12, -17);
        c.lineTo(-4, 0);
        c.lineTo(-12, 17);
        c.closePath();
        c.stroke();
        c.fill();
        c.restore();
      } else {
        const r = Math.max(9, Math.min(200, s.t === 'gate' ? 11 : (s.r / p.dist) * W * 0.42));
        c.strokeStyle = 'rgba(0,0,0,.45)';
        c.lineWidth = 5;
        c.beginPath();
        c.arc(x, y, r, 0, 7);
        c.stroke();
        c.strokeStyle = g.holdK > 0 ? '#5fd38d' : '#ff6a13';
        c.lineWidth = 2.5;
        c.stroke();
        c.font = '600 17px Bahnschrift,sans-serif';
        c.textAlign = 'center';
        c.lineWidth = 4;
        c.strokeStyle = 'rgba(0,0,0,.6)';
        c.strokeText(p.dist.toFixed(0) + ' m', x, y + r + 22);
        c.fillStyle = '#fff';
        c.fillText(p.dist.toFixed(0) + ' m', x, y + r + 22);
      }
    }
    if (g.set.osd && g.view === 'fpv') {
      const F = Math.round(H * 0.029);
      c.font = `700 ${F}px Consolas,"Lucida Console",monospace`;
      c.lineJoin = 'round';
      const T = (t, x, y, al = 'left', col = '#fff') => {
        c.textAlign = al;
        c.strokeStyle = 'rgba(0,0,0,.85)';
        c.lineWidth = F * 0.2;
        c.strokeText(t, x, y);
        c.fillStyle = col;
        c.fillText(t, x, y);
      };
      const cell = q.vbat / 6,
        bl = Math.sin(this.oT * 9) > 0;
      const x0 = W * 0.035,
        x1 = W * 0.965,
        y1 = H * 0.955;
      T(`${q.vbat.toFixed(1)}V  ${cell.toFixed(2)}`, x0, y1, 'left', cell < 3.5 && bl ? '#ff6a13' : '#fff');
      T(`${q.amps.toFixed(0).padStart(3)}A ${q.used.toFixed(0).padStart(4)}mAh`, x0, y1 - F * 1.25);
      T(`LQ ${(g.lq * 100).toFixed(0)}`, x0, H * 0.07, 'left', g.lq < 0.45 && bl ? '#ff6a13' : '#fff');
      T(`${(Math.hypot(q.v[0], q.v[1], q.v[2]) * 3.6).toFixed(0)} km/h`, x1, y1, 'right');
      T(`${Math.max(0, q.p[1]).toFixed(1)} m`, x1, y1 - F * 1.25, 'right');
      T({ assist: 'ALTH', angle: 'ANGL', horizon: 'HOR', acro: 'ACRO' }[g.mode], x1, y1 - F * 2.5, 'right');
      if (g.lq < 0.4 && bl) T('LOW SIGNAL', W / 2, H * 0.7, 'center');
      if (g.set.battery && cell < 3.4 && bl) T('LAND NOW', W / 2, H * 0.75, 'center');
      c.strokeStyle = 'rgba(0,0,0,.7)';
      c.lineWidth = 4;
      const X = W / 2,
        Y = H / 2,
        k = F * 0.5;
      const cr = () => {
        c.beginPath();
        c.moveTo(X - k * 2, Y);
        c.lineTo(X - k * 0.6, Y);
        c.moveTo(X + k * 0.6, Y);
        c.lineTo(X + k * 2, Y);
        c.moveTo(X, Y - k * 0.5);
        c.lineTo(X, Y + k * 0.5);
        c.stroke();
      };
      cr();
      c.strokeStyle = '#fff';
      c.lineWidth = 2;
      cr();
    }
    if (g.set.hints) {
      const k = this.sc,
        v = g.input.v;
      k.clearRect(0, 0, 260, 120);
      this.gimbal(k, 62, 60, 50, v.yaw, v.thr * 2 - 1);
      this.gimbal(k, 198, 60, 50, v.roll, v.pitch);
    }
  }
}
