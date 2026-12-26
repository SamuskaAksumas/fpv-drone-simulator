import assert from 'assert';

// a small stand-in for the browser: events, gamepads and storage
const listeners = {};
let pads = [];
globalThis.addEventListener = (type, f) => (listeners[type] = listeners[type] || []).push(f);
Object.defineProperty(globalThis, 'navigator', { value: { getGamepads: () => pads }, configurable: true });
const { Input } = await import('../game/js/input.js');

const DT = 1 / 60;
function fire(type, code, more = {}) {
  const e = { code, repeat: false, target: {}, prevented: false, ...more };
  e.preventDefault = () => (e.prevented = true);
  for (const f of listeners[type]) f(e);
  return e;
}
const down = (code, more) => fire('keydown', code, more);
const up = (code) => fire('keyup', code);
function setup(...list) {
  for (const k in listeners) delete listeners[k];
  pads = list;
  const input = new Input();
  input.reset();
  return input;
}
const poll = (input, seconds, mode = 'horizon') => {
  for (let t = 0; t < seconds; t += DT) input.poll(DT, mode);
  return input.v;
};
const radio = (axes) => ({ id: 'radio', mapping: '', connected: true, axes, buttons: [] });
const gamepad = (pressed = []) => ({
  id: 'gamepad',
  mapping: 'standard',
  connected: true,
  axes: [0, 0, 0, 0],
  buttons: Array.from({ length: 16 }, (_, i) => ({ pressed: pressed.includes(i) })),
});

export const tests = {
  'an idle radio leaves the keyboard in charge, a moved stick takes over'() {
    const pad = radio([0, 0, -1, 0]),
      input = setup(pad);
    down('ArrowRight');
    assert.ok(poll(input, 0.3).roll > 0.5);
    assert.strictEqual(input.src, 'keyboard');
    up('ArrowRight');
    poll(input, 0.3);
    pad.axes = [0.6, 0, -0.2, 0];
    const v = poll(input, 0.1);
    assert.strictEqual(input.src, 'pad');
    assert.ok(Math.abs(v.roll - 0.6) < 0.02 && Math.abs(v.thr - 0.4) < 0.02, `${v.roll} ${v.thr}`);
  },

  'devices without four axes are ignored'() {
    const input = setup({ ...radio([1, 1]), id: 'pedals' });
    assert.strictEqual(input.pad(), null);
    poll(input, 0.1);
    assert.strictEqual(input.src, 'keyboard');
  },

  'an unplugged controller is reported and keeps the throttle'() {
    const pad = radio([0, 0, -1, 0]),
      input = setup(pad);
    poll(input, 0.05);
    pad.axes = [0, 0, 0.2, 0];
    const thr = poll(input, 0.05).thr;
    pads = [];
    input.poll(DT, 'acro');
    assert.ok(input.lost);
    assert.strictEqual(input.src, 'keyboard');
    assert.ok(Math.abs(input.v.thr - thr) < 0.05, `${thr} -> ${input.v.thr}`);
  },

  'browser shortcuts and form fields do not reach the game'() {
    const input = setup();
    let restarts = 0;
    input.on('KeyR', () => restarts++);
    down('KeyR', { ctrlKey: true });
    down('KeyR', { target: { closest: () => ({}) } });
    assert.strictEqual(restarts, 0);
    down('KeyR');
    down('KeyR', { repeat: true });
    assert.strictEqual(restarts, 1);
  },

  'scrolling keys are only taken from the page while flying'() {
    const input = setup();
    assert.ok(!down('ArrowDown').prevented);
    input.grab = 'fly';
    assert.ok(down('ArrowDown').prevented && down('Space').prevented);
    input.grab = 'sticks';
    assert.ok(down('ArrowDown').prevented && !down('Space').prevented);
  },

  'gamepad buttons mean something else in the menus, once per press'() {
    const seen = [],
      input = setup(gamepad([0]));
    for (const k of ['Space', 'nav:ok', 'KeyR', 'Escape']) input.on(k, () => seen.push(k));
    input.buttons(false);
    input.buttons(true); // still held when the flight starts: must not arm
    pads = [gamepad()];
    input.buttons(true);
    pads = [gamepad([0, 1])];
    input.buttons(true);
    pads = [gamepad()];
    input.buttons(false);
    pads = [gamepad([1])];
    input.buttons(false);
    assert.deepStrictEqual(seen, ['nav:ok', 'Space', 'KeyR', 'Escape']);
  },

  'keys held while the window loses focus are released'() {
    const input = setup();
    down('KeyD');
    assert.ok(poll(input, 0.3).yaw > 0.5);
    fire('blur');
    assert.strictEqual(poll(input, 0.3).yaw, 0);
  },
};
