// Builds one map: files, baked light, meshes, collision, quad model; then warms up the GPU so the flight starts without stutter.
import * as THREE from 'three';
import { loadBin, loadJSON, buildMeshes, loadHDR, Collider, freeAfterUpload } from './world.js';
import { MAPS, DRONE } from './maps.js';
import { ALB } from './albedo.js';
import { Gates } from './gates.js';
import { COURSES } from './courses.js';
import { buildScenery, buildVeg } from './scenery.js';
import { QUAD } from './physics.js';
const pause = () => new Promise((r) => setTimeout(r, 0));
// [x, z, radius for bushes and trees, radius for grass]: no plants in front of a start or a low gate
const keepClear = (map) =>
  COURSES.filter((c) => c.map === map).flatMap((c) => {
    const [x, z, y = 0] = c.spawn,
      a = (y * Math.PI) / 180;
    return [
      [x, z, 5, 2.2],
      [x + Math.sin(a) * 6, z - Math.cos(a) * 6, 5, 1.5],
      ...c.gates.filter((g) => g.p[1] < 9).map((g) => [g.p[0], g.p[2], 5, 1.2]),
    ];
  });
function buildQuad(ctx, [bodyJ, bodyB], [propJ, propB]) {
  const body = buildMeshes(bodyJ, bodyB, DRONE, ctx, true),
    disc = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      uniforms: { a: { value: 0 } },
      vertexShader:
        'out vec2 v;void main(){v=uv*2.-1.;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      fragmentShader:
        'precision highp float;in vec2 v;uniform float a;out vec4 o;void main(){float r=length(v);if(r>1.)discard;float k=smoothstep(.1,.35,r)*(1.-.35*r);o=vec4(vec3(.42,.12,.035)*.8,k*a*.36);}',
    }),
    plane = new THREE.PlaneGeometry(0.1296, 0.1296).rotateX(-Math.PI / 2),
    props = [],
    discs = [];
  QUAD.arm.forEach(([x, , z], i) => {
    const p = buildMeshes(propJ, propB, DRONE, ctx, true);
    p.position.set(x, 0.019, z);
    if (QUAD.spin[i] > 0) p.scale.x = -1;
    p.traverse((o) => {
      if (o.material) o.material.side = THREE.DoubleSide;
    });
    const d = new THREE.Mesh(plane, disc);
    d.position.copy(p.position);
    body.add(p, d);
    props.push(p);
    discs.push(d);
  });
  return { body, props, discs, disc };
}
async function warmUp(r, scene, cam, gates, textures, prog) {
  // Compile every shader, then upload all textures and meshes now instead of during the first seconds of flight.
  const undo = [],
    set = (o, k, v) => {
      if (o[k] !== v) {
        const old = o[k];
        undo.push(() => (o[k] = old));
        o[k] = v;
      }
    },
    samples = gates.samples();
  scene.add(samples);
  scene.traverse((o) => {
    set(o, 'visible', true);
    set(o, 'frustumCulled', false);
  });
  await r.compileAsync(scene, cam);
  for (let i = 0; i < textures.length; i++) {
    r.initTexture(textures[i]);
    if (i % 4 === 3) {
      prog(i / textures.length);
      await pause();
    }
  }
  const target = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 });
  r.setRenderTarget(target);
  r.render(scene, cam);
  r.setRenderTarget(null);
  target.dispose();
  for (const f of undo) f();
  scene.remove(samples);
  samples.traverse((o) => o.geometry?.dispose());
}
export async function buildMap(name, r, cam, prog) {
  const d = MAPS[name],
    V = (a) => new THREE.Vector3(...a),
    steel = name === 'steel';
  prog(0.03, 'Loading map');
  let got = 0;
  const part = (p) =>
    p.then((x) => {
      prog(0.03 + (0.42 * ++got) / 6, 'Loading map');
      return x;
    });
  const [[j, b], env, sky, drone, prop, veg] = await Promise.all([
    part(loadBin(d.bin)),
    part(loadHDR(d.env)),
    part(steel ? loadHDR('assets/sky.hdr') : Promise.resolve(null)),
    part(loadBin('drone')),
    part(loadBin('prop')),
    part(steel ? loadJSON('assets/steel_veg.json') : Promise.resolve(null)),
  ]);
  prog(0.45, 'Building the scene');
  await pause();
  const size = j.lightmap.size,
    lm = new THREE.DataTexture(
      new Uint32Array(b, j.lightmap.off, size * size),
      size,
      size,
      THREE.RGBFormat,
      THREE.UnsignedInt5999Type,
    );
  lm.internalFormat = 'RGB9_E5';
  lm.minFilter = lm.magFilter = THREE.LinearFilter;
  lm.needsUpdate = true;
  freeAfterUpload(lm);
  const ctx = {
    env,
    lmap: lm,
    jobs: [],
    box: d.box,
    boxMin: V(d.box ? d.box[0] : [0, 0, 0]),
    boxMax: V(d.box ? d.box[1] : [0, 0, 0]),
    envPos: V(d.envPos),
    fogCol: new THREE.Color(...d.fogCol),
    fogD: d.fogD,
    lift: d.lift,
    probe: d.probe,
    alb: ALB[name],
    sun: V(j.sun || [0.7, 0.5, 0]).normalize(),
  };
  const scene = new THREE.Scene();
  scene.add(buildMeshes(j, b, d.mats, ctx));
  let plants = null;
  if (steel) {
    scene.add(buildScenery(ctx, sky));
    plants = buildVeg(ctx, veg, keepClear(name));
    scene.add(plants);
  }
  const quad = buildQuad(ctx, drone, prop);
  scene.add(quad.body);
  const gates = new Gates(ctx);
  scene.add(gates.group);
  prog(0.52, 'Building collision');
  await pause();
  const col = new Collider(new Float32Array(b.slice(j.collider.off, j.collider.off + j.collider.n * 36)));
  let n = 0;
  const textures = [lm, env, ...(sky ? [sky] : [])];
  textures.push(
    ...(await Promise.all(
      ctx.jobs.map((p) =>
        p.then((t) => {
          prog(0.6 + (0.25 * ++n) / ctx.jobs.length, 'Loading surfaces');
          return t;
        }),
      ),
    )),
  );
  prog(0.85, 'Preparing graphics');
  await warmUp(r, scene, cam, gates, [...new Set(textures)], (k) =>
    prog(0.85 + 0.14 * k, 'Preparing graphics'),
  );
  prog(1, 'Ready');
  return { name, d, scene, col, gates, veg: plants, bounds: j.bounds, ...quad };
}
