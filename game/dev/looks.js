import { grid, HALLCAM, STEELCAM } from './view.js';
export default async ({ game, log, png, arg }) => {
  const c = { hall: HALLCAM, steel: STEELCAM };
  for (const m of arg.split('+')) {
    await game.load(m, () => {});
    log(m + '\n' + (await grid(game, ...c[m])));
    await png(m + '.png');
  }
};
