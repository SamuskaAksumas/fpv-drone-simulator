// Real key events: flips and rolls in every mode; reports rotation, time, height lost and end attitude.
export default async ({ game: g, log }) => {
  const S = (ms) => new Promise((r) => setTimeout(r, ms)),
    e = (t, c) => dispatchEvent(new KeyboardEvent(t, { code: c, key: c })),
    q = g.q;
  g.audio.start = async () => {};
  const step = (s, f) => {
    for (let i = 0; i < s * 60; i++) {
      g.sim(1 / 60);
      g.progress(1 / 60);
      f && f();
      if (g.crashT) return false;
    }
    return true;
  };
  for (const mode of ['assist', 'angle', 'horizon', 'acro'])
    for (const [key, ax] of [
      ['ArrowUp', 1],
      ['ArrowDown', 1],
      ['ArrowLeft', 0],
      ['ArrowRight', 0],
    ]) {
      await g.start('free-steel', () => {}, mode);
      g.manual = true;
      g.map.d.wind = 0;
      g.restart();
      g.course = { ...g.course, steps: [] };
      e('keydown', 'Space');
      e('keyup', 'Space');
      e('keydown', 'KeyW');
      step(mode === 'assist' ? 2 : 0.75);
      e('keyup', 'KeyW');
      step(0.25);
      const y0 = q.p[1],
        vy0 = q.v[1],
        yaw0 = Math.atan2(q.m[2], q.m[8]);
      g.rot = [0, 0, 0];
      let min = 1e9,
        t = 0,
        tf = 0,
        pk = 0;
      const f = () => {
        t += 1 / 60;
        min = Math.min(min, q.p[1]);
        const r = Math.abs(g.rot[ax]) * 57.3;
        pk = Math.max(pk, Math.abs(q.w[ax ? 0 : 2]) * 57.3);
        if (!tf && r > 335) tf = t;
      };
      e('keydown', 'ShiftLeft');
      e('keydown', key);
      if (mode === 'acro') {
        for (let i = 0; i < 120 && Math.abs(g.rot[ax]) * 57.3 < 300; i++) step(1 / 60, f);
      } else step(0.15, f);
      e('keyup', key);
      e('keyup', 'ShiftLeft');
      const live = step(1.6, f),
        a = q.attitude();
      log(
        `${mode.padEnd(8)}${key.padEnd(11)} turned ${(Math.abs(g.rot[ax]) * 57.3).toFixed(0)} deg, full turn after ${tf.toFixed(2)} s, peak ${pk.toFixed(0)} deg/s, start ${y0.toFixed(1)} m ${vy0.toFixed(1)} m/s, lowest ${min.toFixed(1)}, end ${q.p[1].toFixed(1)} m vy ${q.v[1].toFixed(1)}, lean ${a.roll.toFixed(0)}/${a.pitch.toFixed(0)}, heading change ${((Math.atan2(q.m[2], q.m[8]) - yaw0) * 57.3).toFixed(0)}${live ? '' : ' CRASH'}`,
      );
    }
  for (const mode of ['assist', 'angle', 'horizon', 'acro'])
    for (const pop of [0, 0.3])
      for (const key of ['ArrowUp', 'ArrowLeft']) {
        // hall, from a steady hover, without and with a short throttle pop first
        await g.start('acro', () => {}, mode);
        g.manual = true;
        g.course = { ...g.course, steps: [] };
        const ax = key === 'ArrowUp' ? 1 : 0,
          L = g.map.col;
        e('keydown', 'Space');
        e('keyup', 'Space');
        g.input.kbThr = 0.25;
        q.p[1] = 2.4;
        q.v = [0, 0, 0];
        q.fc.altHold = 2.4;
        step(0.6);
        q.p[1] = 2.4;
        q.v = [0, 0, 0];
        q.fc.altHold = null;
        if (pop) {
          e('keydown', 'KeyW');
          step(pop);
          e('keyup', 'KeyW');
        }
        let min = 9,
          max = 0;
        const f = () => {
          min = Math.min(min, q.p[1]);
          max = Math.max(max, q.p[1]);
        };
        g.rot = [0, 0, 0];
        e('keydown', 'ShiftLeft');
        e('keydown', key);
        if (mode === 'acro') for (let i = 0; i < 90 && Math.abs(g.rot[ax]) * 57.3 < 300; i++) step(1 / 60, f);
        else step(0.15, f);
        e('keyup', key);
        e('keyup', 'ShiftLeft');
        const live = step(0.7, f);
        log(
          `hall ${mode} ${key} pop ${pop}: turned ${(Math.abs(g.rot[ax]) * 57.3).toFixed(0)}, height ${min.toFixed(2)}..${max.toFixed(2)} m, vy ${q.v[1].toFixed(1)}${live ? '' : ' CRASH'}`,
        );
      }
  await g.start('free-steel', () => {}, 'horizon');
  g.manual = true;
  g.restart();
  e('keydown', 'Space');
  e('keyup', 'Space');
  e('keydown', 'KeyW');
  step(1);
  e('keyup', 'KeyW');
  e('keydown', 'ArrowUp');
  step(1.5);
  log('plain arrow held 1.5 s in horizon: lean ' + q.attitude().pitch.toFixed(0));
  e('keyup', 'ArrowUp');
  step(1);
  log('released: lean ' + q.attitude().pitch.toFixed(0));
};
