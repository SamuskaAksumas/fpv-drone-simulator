import assert from 'assert';

const SR = 48000,
  BLOCK = 128;
let Synth;
globalThis.sampleRate = SR;
globalThis.AudioWorkletProcessor = class {
  constructor() {
    this.port = {};
  }
};
globalThis.registerProcessor = (name, c) => (Synth = c);
await import('../game/js/synth-worklet.js');

const state = (more) => ({
  speed: 10,
  turb: 0.2,
  load: [0.4, 0.4, 0.4, 0.4],
  ok: [1, 1, 1, 1],
  fpv: 1,
  dist: 5,
  dop: 1,
  lq: 0.9,
  radio: 0.2,
  wind: 0.5,
  hall: 0,
  scrape: 0,
  ...more,
});
// plays `seconds` of sound while the game sends one packet per frame; returns the loudness of the last second
function play(s, seconds, fps, speed = 1300, more) {
  const L = new Float32Array(BLOCK),
    R = new Float32Array(BLOCK);
  let next = 0,
    sum = 0,
    queue = 0;
  for (let n = 0; n < seconds * SR; n += BLOCK) {
    while (n >= next) {
      s.port.onmessage({
        data: { t: 'f', w: new Float32Array(64).fill(speed), d: 1 / fps, v: state(more) },
      });
      next += SR / fps;
    }
    s.process([], [[L, R]]);
    queue = Math.max(queue, n > SR / 2 ? s.q.length : 0);
    if (n >= (seconds - 1) * SR) for (const x of L) sum += x * x;
  }
  return { rms: Math.sqrt(sum / SR), queue };
}

export const tests = {
  'motors are audible and louder at higher speed'() {
    const slow = play(new Synth(), 1.5, 60, 900).rms,
      fast = play(new Synth(), 1.5, 60, 2400).rms;
    assert.ok(slow > 0.005 && fast > slow * 1.5 && fast < 1, `${slow} ${fast}`);
  },

  'motor speeds are played at the pace they were flown, at any frame rate'() {
    for (const fps of [30, 60, 144]) {
      const s = new Synth();
      assert.ok(play(s, 2, fps).queue <= 2, `${fps} fps: the sound lags behind`);
      assert.ok(Math.abs(s.cur.rate * SR * (1 / fps) - 16) < 0.01, `${fps} fps: wrong pace`);
    }
  },

  'recovers from a broken number'() {
    const s = new Synth();
    play(s, 1, 60);
    s.port.onmessage({ data: { t: 'f', w: new Float32Array(64).fill(NaN), d: 1 / 60, v: state() } });
    const { rms } = play(s, 2, 60);
    assert.ok(rms > 0.005 && rms < 1, `loudness ${rms}`);
  },

  'recovers from broken control values'() {
    const s = new Synth();
    play(s, 1, 60, 1300, { speed: NaN });
    const { rms } = play(s, 2, 60);
    assert.ok(rms > 0.005 && rms < 1, `loudness ${rms}`);
  },
};
