// Downloads the CC0 source textures and skies from Poly Haven into assets_src/ (only needed to rebuild maps or textures).
import https from 'https';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
process.chdir(path.join(path.dirname(fileURLToPath(import.meta.url)), '..'));
for (const d of ['tex', 'hdri']) fs.mkdirSync('assets_src/' + d, { recursive: true });
const get = (url) =>
  new Promise((ok, no) =>
    https
      .get(url, { headers: { 'User-Agent': 'asset-fetch/1.0' } }, (res) => {
        if (res.statusCode !== 200) {
          res.resume();
          return no(new Error(`${res.statusCode} ${url}`));
        }
        const parts = [];
        res.on('data', (d) => parts.push(d));
        res.on('aborted', () => no(new Error('connection lost ' + url)));
        res.on('error', no);
        res.on('end', () => ok(Buffer.concat(parts)));
      })
      .setTimeout(60000, function () {
        this.destroy(new Error('no answer from ' + url));
      })
      .on('error', no),
  );
let bytes = 0,
  errors = 0;
async function save({ url, size }, file) {
  // a file of the right size is kept, a broken one is loaded again
  bytes += size;
  if (fs.existsSync(file) && fs.statSync(file).size === size) return;
  const data = await get(url);
  if (data.length !== size) throw new Error(`${file}: got ${data.length} of ${size} bytes`);
  fs.writeFileSync(file, data);
}
async function each(names, load) {
  for (const name of names)
    try {
      await load(name, JSON.parse(await get('https://api.polyhaven.com/files/' + name)));
      console.log(name + ' ok');
    } catch (e) {
      errors++;
      console.log(`${name} FAILED: ${e.message}`);
    }
}
const tex = [
  'concrete_floor_worn_001',
  'concrete_block_wall',
  'factory_brick',
  'rusty_metal_02',
  'rusty_metal_04',
  'green_metal_rust',
  'rusty_corrugated_iron',
  'corrugated_iron_02',
  'box_profile_metal_sheet',
  'gravel_ground_01',
  'damaged_plaster',
  'concrete_wall_008',
  'dirty_concrete',
  'withered_grass',
  'asphalt_04',
  'plywood',
  'metal_grate_rusty',
  'concrete_moss',
];
const sky = ['kloofendal_48d_partly_cloudy_puresky', 'kloofendal_overcast_puresky'];
async function main() {
  await each(tex, async (name, files) => {
    for (const [map, short] of [
      ['Diffuse', 'diff'],
      ['nor_gl', 'nor'],
      ['arm', 'arm'],
    ])
      await save(files[map]['2k'].jpg, `assets_src/tex/${name}_${short}.jpg`);
  });
  await each(sky, (name, files) => save(files.hdri['4k'].hdr, `assets_src/hdri/${name}.hdr`));
  console.log(`${(bytes / 1e6).toFixed(0)} MB, ${errors} errors`);
  process.exitCode = errors ? 1 : 0;
}
main();
