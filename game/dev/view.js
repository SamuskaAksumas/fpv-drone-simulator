// Dev check: renders a debug camera at 1200x800 and returns the mean luminance grid used by tools/compare.py
export async function grid(game, pos, look, fov, rows = 4) {
  game.shot(pos, look, fov);
  for (let i = 0; i < 70; i++) game.tick(1 / 30);
  const c = document.createElement('canvas');
  c.width = 240;
  c.height = 160;
  const x = c.getContext('2d');
  game.tick(1 / 60);
  x.drawImage(game.r.domElement, 0, 0, 240, 160);
  const h = 135,
    y0 = 12,
    d = x.getImageData(0, y0, 240, h).data,
    o = [];
  for (let r = 0; r < rows; r++) {
    const l = [];
    for (let k = 0; k < 6; k++) {
      let R = 0,
        G = 0,
        B = 0,
        n = 0;
      for (let y = ((r * h) / rows) | 0; y < ((((r + 1) * h) / rows) | 0); y++)
        for (let i = k * 40; i < k * 40 + 40; i++) {
          const j = (y * 240 + i) * 4;
          R += d[j];
          G += d[j + 1];
          B += d[j + 2];
          n++;
        }
      l.push([R / n, G / n, B / n].map(Math.round).join(','));
    }
    o.push(l.join('  '));
  }
  return o.join('\n');
}
export const HALLCAM = [
    [-4.6, 1.62, 7.2],
    [-4.6 + Math.sin(0.262) * 10, 1.12, 7.2 - Math.cos(0.262) * 10],
    74,
  ],
  STEELCAM = [[2, 27, 62], [4, 12, -10], 78];
