// Bugs that were fixed once and must stay fixed: input sources, mode changes, menu flow, loading, storage and memory.
export default async ({ game: g, log }) => {
  const S = (ms) => new Promise((r) => setTimeout(r, ms)),
    ev = (t, code, o) => dispatchEvent(new KeyboardEvent(t, { code, key: code, ...o })),
    down = (c, o) => ev('keydown', c, o),
    up = (c, o) => ev('keyup', c, o),
    tap = (c, o) => {
      down(c, o);
      up(c, o);
    },
    btn = (t) =>
      [...document.querySelectorAll('button')].find(
        (b) => b.offsetParent && b.textContent.trim().startsWith(t),
      ),
    shown = () =>
      [...document.querySelectorAll('#ui button')]
        .filter((b) => b.offsetParent)
        .map((b) => b.textContent.trim()),
    q = g.q,
    step = (s) => {
      for (let i = 0; i < s * 60; i++) {
        g.sim(1 / 60);
        g.progress(1 / 60);
      }
    },
    pad = (o) => {
      const p = {
        id: 'x',
        mapping: 'standard',
        axes: [0, 0, 0, 0],
        buttons: Array.from({ length: 17 }, () => ({ pressed: false })),
        ...o,
      };
      navigator.getGamepads = () => (o ? [p] : []);
      return p;
    },
    check = async (name, f) => {
      try {
        const [ok, info = ''] = await f();
        await log(`${ok ? 'ok   ' : 'FAIL '}${name}  ${info}`);
      } catch (e) {
        await log(`FAIL ${name}  threw ${e.message}`);
      }
      pad();
      g.manual = false;
      for (const c of ['KeyW', 'KeyS', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ShiftLeft']) up(c);
    },
    fly = async (id, mode) => {
      await g.start(id, () => {}, mode);
      g.manual = true;
    },
    airborne = async (mode) => {
      await fly('free-hall', mode);
      tap('Space');
      q.p[1] = 3;
      q.fc.altHold = 3;
      if (mode !== 'assist') g.input.kbThr = 0.25;
      step(0.8);
    };
  g.audio.start = async () => {};

  await check('leaving altitude hold in the air keeps the quad up', async () => {
    await airborne('assist');
    const y = q.p[1];
    tap('KeyM');
    step(0.7);
    return [
      q.p[1] > y - 0.8,
      `${y.toFixed(1)} -> ${q.p[1].toFixed(1)} m in ${g.mode}, throttle ${g.input.v.thr.toFixed(2)}`,
    ];
  });
  await check('disarming in the air allows arming again', async () => {
    await airborne('angle');
    tap('Space');
    step(0.1);
    tap('Space');
    return [q.fc.armed, `throttle ${g.input.v.thr.toFixed(2)}`];
  });
  for (const [name, p] of [
    ['an idle radio', { mapping: '', axes: [0, 0, -1, 0] }],
    ['a device with too few axes', { mapping: '', axes: [0, 0] }],
  ])
    await check(`${name} does not block the keyboard`, async () => {
      await fly('free-hall', 'acro');
      g.input.src = 'keyboard';
      pad(p);
      step(0.2);
      down('ArrowRight');
      step(0.4);
      return [
        Math.abs(g.input.v.roll - 0.52) < 0.02 && g.input.v.thr < 0.05,
        `roll ${g.input.v.roll.toFixed(2)}, throttle ${g.input.v.thr.toFixed(2)}`,
      ];
    });
  await check('moving a radio stick takes over from the keyboard', async () => {
    await fly('free-hall', 'acro');
    g.input.src = 'keyboard';
    const p = pad({ mapping: '', axes: [0, 0, -1, 0] });
    step(0.2);
    p.axes[0] = 0.6;
    step(0.2);
    return [
      g.input.src === 'pad' && g.input.v.roll > 0.5,
      `${g.input.src}, roll ${g.input.v.roll.toFixed(2)}`,
    ];
  });
  await check('switching mouse steering off returns to the keys', async () => {
    await fly('free-hall', 'horizon');
    g.input.mouse = true;
    g.set.mouse = false;
    g.apply();
    step(0.1);
    return [!g.input.mouse && g.input.v.kb];
  });
  await check('browser shortcuts do not restart the flight', async () => {
    await airborne('angle');
    tap('KeyR', { ctrlKey: true });
    return [q.fc.armed];
  });
  await check('the gamepad menu button pauses and resumes', async () => {
    await fly('free-hall', 'acro');
    g.manual = false;
    const p = pad({}),
      press = async () => {
        p.buttons[9].pressed = true;
        await S(120);
        p.buttons[9].pressed = false;
        await S(120);
        return g.state;
      };
    const a = await press(),
      b = await press();
    return [a === 'pause' && b === 'fly', `${a}, ${b}`];
  });
  const finish = async () => {
    await fly('yaw');
    g.manual = false;
    tap('Space');
    for (const s of g.course.steps)
      for (let i = 0; i < 160 && g.cur() === s; i++) {
        q.p = [...s.p];
        q.v = [0.4, 0, 0];
        await S(16);
      }
  };
  await check('Escape after a finish does not resume the finished flight', async () => {
    await finish();
    await S(1400);
    const a = shown().join('|');
    tap('Escape');
    await S(100);
    return [g.state !== 'fly' && /Fly again/.test(a), `${g.state}: ${shown().slice(0, 3).join('|')}`];
  });
  await check('pausing right after the finish still leads to the result', async () => {
    await finish();
    tap('Escape');
    await S(1300);
    btn('Resume')?.click();
    await S(1500);
    return [!!btn('Fly again'), shown().slice(0, 4).join('|')];
  });
  await check('settings opened from the title return to the title', async () => {
    await finish();
    await S(1400);
    btn('Next')?.click();
    await S(50);
    btn('Back')?.click();
    await S(50);
    if (!document.querySelector('.title')) btn('Back')?.click();
    btn('Settings')?.click();
    await S(50);
    btn('Done')?.click();
    await S(50);
    return [
      !!document.querySelector('.title') && g.state === 'menu',
      `${g.state}: ${shown().slice(0, 4).join('|')}`,
    ];
  });
  await check('Back during loading cancels the start, and a map loads only once', async () => {
    let n = 0;
    const f = window.fetch;
    window.fetch = (u, o) => {
      if (/steel\.bin/.test(u)) n++;
      return f(u, o);
    };
    g.state = 'menu';
    for (let i = 0; i < 2; i++) {
      await g.ui.go('free-steel');
      btn('Start').click();
      await S(60);
      btn('Back').click();
      await S(20);
    }
    for (let i = 0; i < 400 && !g.maps.steel; i++) await S(100);
    await S(300);
    window.fetch = f;
    return [n === 1 && g.state === 'menu', `${n} downloads, ${g.state}`];
  });
  await check('changing a setting while paused keeps the picture', async () => {
    await fly('free-hall', 'acro');
    g.manual = false;
    await S(200);
    tap('Escape');
    await S(100);
    const r = g.post.render;
    let sizes = 0,
      draws = 0;
    const ss = g.r.setSize;
    g.r.setSize = (...a) => (sizes++, ss.apply(g.r, a));
    g.post.render = (...a) => (draws++, r.apply(g.post, a));
    g.set.fov = 120;
    g.apply();
    await S(150);
    g.r.setSize = ss;
    g.post.render = r;
    g.set.fov = 118;
    g.apply();
    return [draws >= 1 || sizes === 0, `${sizes} canvas resets, ${draws} redraws`];
  });
  await check('restarting flights does not leak geometry', async () => {
    const n = [];
    for (let i = 0; i < 4; i++) {
      await fly('race', 'acro');
      g.tick(1 / 60);
      n.push(g.r.info.memory.geometries);
    }
    return [n[3] <= n[1], n.join(', ')];
  });
  await check('motion blur and rolling shutter use the real camera angle', async () => {
    await fly('hover', 'assist');
    q.w = [0, 1, 0];
    g.camera(1 / 60);
    const c = new g.THREE.Vector3(0, 1, 0)
      .applyQuaternion(new g.THREE.Quaternion(...q.r))
      .applyQuaternion(g.cam.quaternion.clone().invert());
    return [
      c.distanceTo(g.post.om) < 0.02,
      `${c.toArray().map((x) => x.toFixed(2))} / ${g.post.om.toArray().map((x) => x.toFixed(2))}`,
    ];
  });
  await check('a slow frame does not run the clock ahead of the flight', async () => {
    await airborne('assist');
    g.course = { ...g.course, free: false, steps: [{ t: 'zone', p: [0, 99, 0], r: 1, hold: 1 }] };
    g.running = true;
    g.time = 0;
    const t = q.time;
    g.tick(0.1, true);
    return [
      Math.abs(g.time - (q.time - t)) < 0.002,
      `clock ${g.time.toFixed(3)} s, flight ${(q.time - t).toFixed(3)} s`,
    ];
  });
  await check('the automatic resolution follows the graphics card and ignores other limits', async () => {
    // simulated computers: seconds per frame for a resolution scale at a given time
    const focus = document.hasFocus,
      set = g.setAuto,
      run = (frame, seconds) => {
        g.resetAuto();
        g.setAuto = (a) => (g.auto = a);
        for (let t = 0; t < seconds; ) {
          const dt = frame(g.auto, t);
          g.adapt(dt);
          t += dt;
        }
        return g.auto;
      };
    document.hasFocus = () => true;
    g.manual = false;
    try {
      const fast = run(() => 1 / 144, 60),
        weak = run((a) => 0.004 + 0.026 * a * a, 60),
        processor = run(() => 1 / 32, 60),
        heavier = run((a, t) => 0.004 + (t < 8 ? 0.018 : 0.04) * a * a, 90),
        recovered = run((a, t) => 0.004 + (t < 20 ? 0.026 : 0.008) * a * a, 200);
      return [
        fast === 1 && weak < 0.9 && processor === 1 && heavier < 0.75 && recovered === 1,
        `fast ${fast}, weak ${weak.toFixed(2)}, slow processor ${processor}, heavier view ${heavier.toFixed(2)}, lighter view ${recovered}`,
      ];
    } finally {
      document.hasFocus = focus;
      g.manual = true;
      g.setAuto = set;
      g.resetAuto();
      g.apply();
    }
  });
  await check('blocked browser storage does not stop the game', async () => {
    const f = Storage.prototype.setItem;
    Storage.prototype.setItem = () => {
      throw new Error('blocked');
    };
    try {
      g.apply();
      g.input.save('x', { roll: [0, 1], pitch: [1, 1], thr: [2, 1], yaw: [3, 1] });
      delete g.input.cfg.x;
    } finally {
      Storage.prototype.setItem = f;
    }
    return [true];
  });
};
