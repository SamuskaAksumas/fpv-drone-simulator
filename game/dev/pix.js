// Repeatable pictures with a fixed clock, to compare two versions of the game pixel by pixel.
export default async ({ game: g, log, png }) => {
  g.audio.start = async () => {};
  document.getElementById('ui').style.display = 'none';
  const shot = async (name, f) => {
    g.t = 10;
    g.post.fr = 0;
    g.post.first = true;
    g.post.snap = 4;
    for (let i = 0; i < 40; i++) {
      f && f();
      g.tick(1 / 60);
    }
    await png(name + '.png'); // one more tick
  };
  for (const [map, id] of [
    ['hall', 'free-hall'],
    ['steel', 'free-steel'],
  ]) {
    await g.load(map, () => {});
    g.state = 'menu';
    await shot('pix_menu_' + map);
    await g.start(id, () => {}, 'acro');
    g.manual = true;
    const p = [g.q.p[0], 2, g.q.p[2]];
    await shot('pix_fly_' + map, () => {
      g.lqN = 0;
      g.lq = 1;
      g.shake = 0;
      g.q.p = [...p];
      g.q.v = [0, 0, 0];
      g.q.w = [0, 0, 0];
      g.q.r = [0, 0, 0, 1];
      g.q.updateMatrix();
    });
  }
  await log('4 pictures');
};
