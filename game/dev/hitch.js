// How long a map takes to load, and the longest frame while looking around for the first time.
export default async ({ game, log, arg }) => {
  game.audio.start = async () => {};
  const gl = game.r.getContext(),
    px = new Uint8Array(4),
    [id, wait = 0] = (arg || 'free-steel').split(':'),
    t0 = performance.now();
  await game.start(id, () => {});
  game.manual = true;
  const t1 = performance.now(),
    T = [];
  for (let i = 0; i < 240; i++) {
    const a = performance.now(),
      y = (i / 120) * Math.PI;
    game.q.p[1] = 3 + i * 0.05;
    game.q.v = [0, 0, 0];
    game.q.w = [0, 0, 0];
    game.q.r = [0, Math.sin(y / 2), 0, Math.cos(y / 2)];
    game.q.updateMatrix();
    game.tick(1 / 60);
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
    T.push(performance.now() - a);
  }
  const first = T[0],
    rest = T.slice(1).sort((a, b) => b - a);
  await log(
    `${id}: loaded in ${((t1 - t0) / 1000).toFixed(1)} s, first frame ${first.toFixed(0)} ms, slowest others ${rest
      .slice(0, 4)
      .map((x) => x.toFixed(0))
      .join(
        ' ',
      )} ms, median ${rest[120].toFixed(1)} ms, frames over 25 ms: ${rest.filter((x) => x > 25).length}`,
  );
  await new Promise((r) => setTimeout(r, wait * 1000));
};
