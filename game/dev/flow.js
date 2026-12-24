export default async ({ game: g, log }) => {
  const S = (ms) => new Promise((r) => setTimeout(r, ms)),
    key = async (c, ms = 60) => {
      const e = (t) => dispatchEvent(new KeyboardEvent(t, { code: c, key: c }));
      e('keydown');
      await S(ms);
      e('keyup');
      await S(80);
    },
    vis = (e) => e && !e.hidden && e.offsetParent,
    btns = () =>
      [...document.querySelectorAll('button')].filter((b) => b.offsetParent).map((b) => b.textContent.trim()),
    click = async (t) => {
      const b = [...document.querySelectorAll('button')]
        .filter((b) => b.offsetParent)
        .find((b) => b.textContent.trim().startsWith(t));
      if (!b) return log('MISSING ' + t + ' in ' + btns());
      b.click();
      await S(500);
    },
    ok = (n, c, x = '') => log((c ? 'ok   ' : 'FAIL ') + n + ' ' + x);
  g.manual = false;
  for (let i = 0; i < 40 && !btns().includes('Fly'); i++) await S(100);
  await click('Fly');
  await click('Four corners');
  await click('Start');
  await S(500);
  await ok('starts', g.state === 'fly' && g.course.id === 'yaw', g.state);
  await key('Space');
  await ok('arms', g.q.fc.armed);
  await key('KeyW', 900);
  await ok('climbs', g.q.p[1] > 0.4, g.q.p[1].toFixed(2));
  await key('KeyM');
  await ok('mode key', g.q.fc.mode !== 'assist', g.q.fc.mode);
  await key('KeyV');
  await ok('video key', g.set.video === 'analog');
  await key('KeyV');
  await key('KeyC');
  await key('KeyC');
  await key('Escape');
  await ok('pause', g.state === 'pause', btns().join('|'));
  await click('Resume');
  if (g.state !== 'fly') await click('Continue');
  await ok('resume', g.state === 'fly');
  await key('KeyR');
  await ok('restart', g.time === 0 && !g.q.fc.armed);
  g.q.p[1] = 3;
  g.q.v = [0, -14, 0];
  await S(700);
  const c = document.querySelector('#crash');
  await ok('crash message', vis(c), c.textContent.slice(0, 60));
  await S(2500);
  g.q.reset([g.q.p[0], 0.06, g.q.p[2]], 0);
  g.q.m.splice(0, 9, -1, 0, 0, 0, -1, 0, 0, 0, 1);
  g.q.fc.armed = false;
  await S(900);
  await key('KeyT');
  await S(1600);
  await ok('flip over', g.q.m[4] > 0.7, 'up ' + g.q.m[4].toFixed(2));
  await key('KeyR');
  await ok('crash cleared', c.hidden);
  await key('Space');
  g.q.fc.armed = true;
  for (const s of g.course.steps)
    for (let i = 0; i < 160 && g.cur() === s; i++) {
      g.q.p = [...s.p];
      g.q.v = [0.4, 0, 0];
      await S(16);
    }
  await S(2200);
  await ok('finish dialog', g.done && btns().length, btns().join('|'));
  await ok(
    'time saved',
    !!JSON.parse(localStorage.getItem('fpv.best') || '{}').yaw,
    localStorage.getItem('fpv.best'),
  );
};
