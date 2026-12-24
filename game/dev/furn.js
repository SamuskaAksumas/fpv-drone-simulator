import { route, clear } from './autopilot.js';
export default async ({ game, log, png }) => {
  await game.start('furnace', () => {});
  game.manual = true;
  const c = game.map.col,
    a = [27.5, 20.8, -28];
  const clr = (p) => {
    let r = 0;
    for (const q of [0.4, 0.8, 1.2, 1.6, 2, 2.5]) if (clear(c, p, q)) r = q;
    return r;
  };
  for (const b of [
    [27.5, 5.5, -15.5],
    [27.5, 5.5, -12],
    [22, 5, -20],
    [36, 5, -20],
    [34, 6, -30],
    [20, 6, -30],
    [27.5, 5, -38],
    [34, 5, -38],
  ]) {
    let w = 0,
      r = null;
    for (const R of [2, 1.6, 1.2, 0.9, 0.6]) {
      r = route(c, a, b, R, 0.7, 120000);
      if (r) {
        w = R;
        break;
      }
    }
    await log(
      `${b} clr ${clr(b)} widest ${w} len ${r && r.length} max y-step path ${
        r
          ? r
              .filter((_, i) => i % 5 === 0)
              .map((p) => p.map((v) => v.toFixed(0)).join('/'))
              .join(' ')
          : ''
      }`,
    );
  }
  game.shot([44, 24, -8], [27.5, 12, -24], 75);
  for (let i = 0; i < 40; i++) game.tick(1 / 30);
  await png('furn.png');
};
