export default async ({ game, log, png, arg }) => {
  const cs = game.COURSES.filter((c) => c.map === arg);
  const cv = document.createElement('canvas'),
    W = 400,
    H = 200;
  cv.width = W * 3;
  cv.height = H * Math.ceil(cs.length / 3);
  const x = cv.getContext('2d');
  x.font = '16px sans-serif';
  for (const [i, c] of cs.entries()) {
    await game.start(c.id, () => {});
    game.manual = true;
    const s = c.spawn;
    game.q.p[1] += 1.2;
    game.q.v = [0, 0, 0];
    for (let k = 0; k < 40; k++) {
      game.q.p = [s[0], 1.3, s[1]];
      game.q.v = [0, 0, 0];
      game.tick(1 / 60);
    }
    x.drawImage(game.r.domElement, (i % 3) * W, ((i / 3) | 0) * H, W, H);
    x.fillStyle = '#fff';
    x.fillText(c.id, (i % 3) * W + 8, ((i / 3) | 0) * H + 20);
  }
  const b = await new Promise((r) => cv.toBlob(r));
  await fetch('/png?f=spawn_' + arg + '.png', { method: 'POST', body: b });
  await log(cs.length + ' starts');
};
