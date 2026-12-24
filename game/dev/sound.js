export default async ({ game, log }) => {
  await game.start('acro', () => {});
  game.manual = true;
  const q = game.q,
    a = game.audio,
    S = (ms) => new Promise((r) => setTimeout(r, ms));
  await S(300);
  const rc = { roll: 0, pitch: 0, yaw: 0, thr: 0 };
  game.input.poll = () => {
    Object.assign(game.input.v, rc);
    return rc;
  };
  game.crash = () => {};
  q.fc.armed = true;
  const buf = new Float32Array(a.an.fftSize),
    F = new Float32Array(a.an.frequencyBinCount),
    hz = a.ctx.sampleRate / a.an.fftSize;
  const phase = async (name, ms, f) => {
    let pk = 0,
      s = 0,
      n = 0,
      clip = 0;
    const t0 = performance.now();
    let l = t0;
    while (performance.now() - t0 < ms) {
      await S(12);
      const t = performance.now();
      f && f();
      game.tick(Math.min(0.04, (t - l) / 1000), true);
      l = t;
      a.an.getFloatTimeDomainData(buf);
      for (const v of buf) {
        const m = Math.abs(v);
        if (m > pk) pk = m;
        if (m > 0.99) clip++;
        s += v * v;
        n++;
      }
    }
    a.an.getFloatFrequencyData(F);
    let e = 0,
      c = 0,
      mx = -999,
      mi = 0;
    for (let i = 4; i < F.length; i++) {
      const p = 10 ** (F[i] / 10);
      e += p;
      c += p * i * hz;
      if (F[i] > mx) {
        mx = F[i];
        mi = i;
      }
    }
    await log(
      `${name}: rms ${(20 * Math.log10(Math.sqrt(s / n) + 1e-9)).toFixed(1)} dBFS peak ${pk.toFixed(2)} clipped ${clip} centroid ${(c / e).toFixed(0)} Hz strongest ${(mi * hz).toFixed(0)} Hz, blade rate ${((q.om.reduce((x, y) => x + y) / 4 / 6.283) * 3).toFixed(0)} Hz, alt ${q.p[1].toFixed(1)}`,
    );
  };
  await phase('idle', 900);
  await phase('hover', 1500, () => {
    rc.thr = q.p[1] > 1.6 ? 0.2 : 0.3;
  });
  q.reset([10, 1, 10], 0);
  q.fc.mode = 'acro';
  q.fc.armed = true;
  await phase('full throttle', 380, () => {
    rc.thr = 1;
  });
  rc.thr = 0;
  await phase('drop', 700);
  await phase('impact', 700);
};
