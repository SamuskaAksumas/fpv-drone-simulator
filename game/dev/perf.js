export default async ({ game, log, arg }) => {
  const gl = game.r.getContext(),
    px = new Uint8Array(4),
    fin = () => gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
  const e = gl.getExtension('WEBGL_debug_renderer_info');
  await log(gl.getParameter(e.UNMASKED_RENDERER_WEBGL));
  for (const id of arg.split('+')) {
    await game.start(id, () => {});
    game.manual = true;
    for (const [w, h] of [
      [1280, 720],
      [1920, 1080],
    ]) {
      game.post.size?.(w, h);
      game.r.setSize(w, h, false);
      game.post.key = '';
      game.post.resize ? game.post.resize(w, h) : 0;
      const T = [];
      for (let i = 0; i < 90; i++) {
        const a = performance.now();
        game.q.p[1] = 2 + i * 0.05;
        game.tick(1 / 60);
        fin();
        T.push(performance.now() - a);
      }
      T.sort((a, b) => a - b);
      await log(
        `${id} ${game.post.outW}x${game.post.outH} rs ${game.post.renderScale} median ${T[45].toFixed(1)} ms p95 ${T[85].toFixed(1)} ms calls ${game.r.info.render.calls}`,
      );
    }
  }
};
