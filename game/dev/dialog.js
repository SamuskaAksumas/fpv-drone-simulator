// Opens a flight dialog so a page screenshot can be taken; also checks defaults, remembered mode and the gamepad flip button.
export default async ({ game: g, log, arg }) => {
  const S = (ms) => new Promise((r) => setTimeout(r, ms));
  g.audio.start = async () => {};
  g.manual = false;
  await g.ui.go(arg || 'free-hall');
  await S(300);
  if (arg) return;
  const m = document.querySelector('#fm');
  log('free flight default: ' + m.value);
  document.querySelector('#st').click();
  await S(600);
  log('flying in ' + g.q.fc.mode);
  g.cycleMode();
  log('after M: ' + g.mode + ', remembered ' + JSON.parse(localStorage.getItem('fpv.set')).mode);
  g.set.mode = '';
  g.apply();
  for (const mode of ['angle', 'horizon']) {
    await g.start('acro', () => {}, mode);
    g.manual = true;
    const q = g.q,
      p = {
        id: 'x',
        mapping: 'standard',
        axes: [0, 0, 0, 0],
        buttons: Array.from({ length: 17 }, () => ({ pressed: false })),
      };
    navigator.getGamepads = () => [p];
    q.fc.armed = true;
    q.p[1] = 3;
    const run = (n) => {
      for (let i = 0; i < n; i++) {
        g.sim(1 / 60);
        g.progress(1 / 60);
      }
    };
    p.axes[1] = -0.4;
    run(15);
    g.rot = [0, 0, 0];
    p.buttons[5].pressed = true;
    p.axes[2] = 1;
    run(12);
    p.buttons[5].pressed = false;
    p.axes[2] = 0;
    run(45);
    log(
      `gamepad ${mode}: rolled ${(Math.abs(g.rot[0]) * 57.3).toFixed(0)} deg, lean ${q.attitude().roll.toFixed(0)}`,
    );
  }
};
