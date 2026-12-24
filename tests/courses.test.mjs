import assert from 'assert';
import { COURSES, LEVELS } from '../game/js/courses.js';

const MODES = ['assist', 'angle', 'horizon', 'acro'];

export const tests = {
  'course ids are unique'() {
    assert.strictEqual(new Set(COURSES.map((c) => c.id)).size, COURSES.length);
  },

  'every course has a map, a level, a spawn and a text'() {
    for (const c of COURSES) {
      assert.ok(['hall', 'steel'].includes(c.map), `${c.id}: map`);
      assert.ok(LEVELS[c.level], `${c.id}: level`);
      assert.ok(c.spawn.length >= 2 && c.spawn.every(Number.isFinite), `${c.id}: spawn`);
      assert.ok(c.name && c.text, `${c.id}: name and text`);
    }
  },

  'timed courses have a mode, steps and ordered medal times'() {
    for (const c of COURSES.filter((x) => !x.free)) {
      assert.ok(MODES.includes(c.mode), `${c.id}: mode`);
      assert.ok(c.steps.length, `${c.id}: steps`);
      assert.ok(c.par[0] < c.par[1] && c.par[1] < c.par[2], `${c.id}: medal times`);
    }
  },

  'gate steps point at existing gates'() {
    for (const c of COURSES) {
      for (const s of c.steps.filter((x) => x.t === 'gate')) assert.ok(c.gates[s.i], `${c.id}: gate ${s.i}`);
    }
  },
};
