// Downloads the CC0 source textures and skies from Poly Haven into assets_src/ (only needed to rebuild maps or textures).
import https from 'https';
import fs from 'fs';
for (const d of ['tex', 'hdri']) fs.mkdirSync('assets_src/' + d, { recursive: true });
const H = { headers: { 'User-Agent': 'asset-fetch/1.0' } };
const buf = (u) =>
  new Promise((r, j) =>
    https
      .get(u, H, (s) => {
        if (s.statusCode !== 200) return j(new Error(s.statusCode + ' ' + u));
        const c = [];
        s.on('data', (d) => c.push(d));
        s.on('end', () => r(Buffer.concat(c)));
      })
      .on('error', j),
  );
const tex = [
  'hangar_concrete_floor',
  'concrete_floor_worn_001',
  'whitewashed_brick',
  'concrete_block_wall',
  'factory_brick',
  'rusty_metal_02',
  'rusty_metal_04',
  'rusty_painted_metal',
  'green_metal_rust',
  'rusty_corrugated_iron',
  'corrugated_iron_02',
  'box_profile_metal_sheet',
  'gravel_ground_01',
  'gravel_floor_02',
  'damaged_plaster',
  'concrete_wall_008',
  'dirty_concrete',
  'brown_mud_leaves_01',
  'withered_grass',
  'sparse_grass',
  'asphalt_04',
  'plywood',
  'metal_grate_rusty',
  'aerial_grass_rock',
  'rocky_gravel',
  'concrete_moss',
];
const sky = ['kloofendal_48d_partly_cloudy_puresky', 'kloofendal_overcast_puresky'];
let tot = 0;
const log = [];
for (const a of tex) {
  try {
    const f = JSON.parse(await buf('https://api.polyhaven.com/files/' + a));
    const got = [];
    for (const [m, n] of [
      ['Diffuse', 'diff'],
      ['nor_gl', 'nor'],
      ['arm', 'arm'],
    ]) {
      const e = f[m]?.['2k']?.jpg;
      if (!e) {
        got.push('NO ' + m);
        continue;
      }
      const p = `assets_src/tex/${a}_${n}.jpg`;
      if (!fs.existsSync(p)) {
        const b = await buf(e.url);
        fs.writeFileSync(p, b);
      }
      tot += e.size;
      got.push(n);
    }
    log.push(a + ': ' + got.join(','));
  } catch (e) {
    log.push(a + ' ERR ' + e.message);
  }
}
for (const a of sky) {
  try {
    const f = JSON.parse(await buf('https://api.polyhaven.com/files/' + a));
    const e = f.hdri['4k'].hdr;
    const p = `assets_src/hdri/${a}.hdr`;
    if (!fs.existsSync(p)) fs.writeFileSync(p, await buf(e.url));
    tot += e.size;
    log.push(a + ' ok');
  } catch (e) {
    log.push(a + ' ERR ' + e.message);
  }
}
console.log(log.join('\n'));
console.log('TOTAL MB', (tot / 1e6).toFixed(0));
