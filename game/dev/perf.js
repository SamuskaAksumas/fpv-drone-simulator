// Frame times with the GPU finished after every frame. arg: flights joined with +
export default async ({ game, log, arg }) => {
  const gl = game.r.getContext(),
    px = new Uint8Array(4),
    e = gl.getExtension('WEBGL_debug_renderer_info');
  game.audio.start = async () => {};
  await log(gl.getParameter(e.UNMASKED_RENDERER_WEBGL));
  for (const id of arg.split('+')) {
    await game.start(id, () => {});
    game.manual = true;
    for (const [w, h] of [
      [1280, 720],
      [1920, 1080],
    ]) {
      game.r.setSize(w, h, false);
      game.post.key = '';
      game.post.resize(w, h);
      const all = [],
        cpu = [];
      for (let i = 0; i < 360; i++) {
        const y = (i / 180) * Math.PI,
          q = game.q;
        q.p[1] = 2 + (i % 90) * 0.05;
        q.v = [0, 0, 0];
        q.w = [0, 0, 0];
        q.r = [0, Math.sin(y / 2), 0, Math.cos(y / 2)];
        q.updateMatrix();
        const a = performance.now();
        game.tick(1 / 60);
        const b = performance.now();
        gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
        if (i >= 30) {
          all.push(performance.now() - a);
          cpu.push(b - a);
        }
      }
      const at = (T, p) => T.sort((x, y) => x - y)[Math.floor(T.length * p)].toFixed(1);
      await log(
        `${id} ${w}x${h} rs ${game.post.renderScale} median ${at(all, 0.5)} ms p95 ${at(all, 0.95)} ms (script ${at(cpu, 0.5)} ms) calls ${game.r.info.render.calls}`,
      );
    }
  }
};
