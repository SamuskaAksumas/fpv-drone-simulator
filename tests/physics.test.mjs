import assert from 'assert';
import { Quad } from '../game/js/physics.js';

const DEG = 57.29578;

function quad({ mode = 'acro', height = 100 } = {}) {
  const q = new Quad();
  q.reset([0, height, 0]);
  q.fc.armed = true;
  q.fc.airActive = true;
  q.fc.mode = mode;
  q.infiniteBattery = true;
  return q;
}

function run(q, seconds, rc, each) {
  const input = { roll: 0, pitch: 0, yaw: 0, thr: 0, ...rc };
  for (let i = 0, n = Math.round(seconds / q.dt); i < n; i++) {
    q.step(input);
    if (each) each(q);
  }
  return q;
}

function between(value, low, high, what) {
  assert.ok(value >= low && value <= high, `${what}: ${value.toFixed(2)} is not within ${low}..${high}`);
}

function hoverThrust(clearance) {
  const q = quad();
  q.hAGL = [clearance, clearance, clearance, clearance];
  run(q, 1, { thr: 0.25 }, (k) => {
    k.v = [0, 0, 0];
  });
  return q.T.reduce((a, b) => a + b);
}

export const tests = {
  'hovers at about a quarter throttle'() {
    assert.ok(run(quad(), 2.5, { thr: 0.2 }).v[1] < 0, 'should sink at 20 %');
    assert.ok(run(quad(), 2.5, { thr: 0.32 }).v[1] > 0, 'should climb at 32 %');
  },

  'thrust to weight matches a 5-inch freestyle quad'() {
    const q = run(quad(), 3, { thr: 1 });
    between(q.v[1] * 3.6, 140, 200, 'climb speed km/h');
  },

  'reaches the commanded roll rate without large overshoot'() {
    const q = quad();
    run(q, 1, { thr: 0.3 });
    let peak = 0;
    run(q, 0.4, { thr: 0.3, roll: 0.8 }, (k) => {
      peak = Math.max(peak, -k.w[2] * DEG);
    });
    between(-q.w[2] * DEG, 425, 455, 'settled rate');
    between(peak, 440, 485, 'peak rate');
  },

  'acro keeps its attitude when the stick is centred'() {
    const q = quad();
    run(q, 0.5, { thr: 0.3 });
    run(q, 0.3, { thr: 0.3, roll: 0.5 });
    run(q, 0.2, { thr: 0.3 });
    const before = q.attitude().roll;
    run(q, 0.5, { thr: 0.3 });
    between(Math.abs(before), 20, 90, 'bank angle');
    between(Math.abs(q.attitude().roll - before), 0, 5, 'drift');
  },

  'angle mode limits the lean and levels itself'() {
    const q = quad({ mode: 'angle' });
    run(q, 1.5, { thr: 0.35, pitch: 1 });
    between(q.attitude().pitch, 50, 62, 'lean');
    run(q, 1, { thr: 0.3 });
    between(Math.abs(q.attitude().pitch), 0, 3, 'lean after release');
  },

  'the flip switch turns once and levels in every self-level mode'() {
    for (const mode of ['assist', 'angle', 'horizon']) {
      for (const axis of ['roll', 'pitch']) {
        const q = quad({ mode });
        const thr = mode === 'assist' ? 0.5 : 0.3;
        run(q, 0.5, { thr });
        let turned = 0;
        const count = (k) => {
          turned += k.w[axis === 'roll' ? 2 : 0] * k.dt * DEG;
        };
        run(q, 0.15, { thr, [axis]: 1, flip: true }, count);
        run(q, 1.5, { thr }, count);
        between(Math.abs(turned), 350, 370, `${mode} ${axis} rotation`);
        assert.ok(q.m[4] > 0.99, `${mode} ${axis} should end upright`);
      }
    }
  },

  'altitude hold keeps the height'() {
    between(run(quad({ mode: 'assist', height: 2 }), 4, { thr: 0.5 }).p[1], 1.85, 2.15, 'height');
  },

  'ground effect adds thrust close to the floor'() {
    between(hoverThrust(0.05) / hoverThrust(9), 1.15, 1.6, 'thrust ratio at 5 cm');
  },

  'altitude hold switches the motors off after landing, also above the ground floor'() {
    for (const floor of [0, 5]) {
      const q = quad({ mode: 'assist', height: floor + 0.045 });
      q.world = null;
      q.hAGL = [0.05, 0.05, 0.05, 0.05];
      run(q, 1, { thr: 0 }, (k) => {
        k.p = [0, floor + 0.045, 0];
        k.v = [0, 0, 0];
        k.hAGL = [0.05, 0.05, 0.05, 0.05];
      });
      between(q.fc.thr, 0, 0.02, `throttle on a floor at ${floor} m`);
    }
  },

  'a steady wind only carries the quad along'() {
    const q = quad({ mode: 'angle' });
    q.wind = [6, 0, 0];
    q.v = [6, 0, 0];
    run(q, 4, { thr: 0.255 });
    between(q.v[0] - 6, -0.002, 0.002, 'drift relative to the air');
  },

  'arming after a stop in the air starts from a clean state'() {
    const q = quad({ mode: 'angle' });
    run(q, 1, { thr: 0.4, roll: 0.5 });
    q.fc.disarm();
    run(q, 0.3, {});
    assert.ok(!q.fc.armed);
    q.fc.arm();
    assert.ok(q.fc.armed && !q.fc.airActive);
    run(q, 1.5, { thr: 0.3 });
    between(Math.abs(q.attitude().roll), 0, 3, 'lean');
  },

  'a disarmed quad falls at a finite terminal speed'() {
    const q = quad({ height: 900 });
    q.fc.armed = false;
    run(q, 12, {});
    between(-q.v[1] * 3.6, 60, 120, 'fall speed km/h');
  },
};
