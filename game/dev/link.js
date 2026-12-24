export default async ({ game, log, png }) => {
  await game.start('free-steel', () => {});
  game.manual = true;
  let L = 1;
  Object.defineProperty(game, 'lq', { get: () => L, set() {} });
  const cv = document.createElement('canvas');
  cv.width = 1280;
  cv.height = 1080;
  const x = cv.getContext('2d');
  let n = 0;
  for (const v of ['digital', 'analog'])
    for (const l of [0.9, 0.45, 0.2]) {
      L = l;
      game.set.video = v;
      game.apply();
      for (let i = 0; i < 45; i++) {
        game.q.p = [3 + i * 0.02, 6, 50 - i * 0.1];
        game.q.v = [0, 0, -6];
        game.tick(1 / 60);
      }
      x.drawImage(game.r.domElement, (n % 2) * 640, ((n / 2) | 0) * 360, 640, 360);
      x.fillStyle = '#ff0';
      x.font = '18px sans-serif';
      x.fillText(v + ' ' + l, (n % 2) * 640 + 10, ((n / 2) | 0) * 360 + 24);
      n++;
    }
  const b = await new Promise((r) => cv.toBlob(r));
  await fetch('/png?f=link.png', { method: 'POST', body: b });
  await log('ok');
};
