// Steelworks surroundings: hills, town, river, far bank, sky; instanced vegetation around the plant.
import * as THREE from 'three';
import { COMMON, makeMat, shared } from './world.js';
const h2 = (x, y) => {
    const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
    return s - Math.floor(s);
  },
  vn = (x, y) => {
    const i = Math.floor(x),
      j = Math.floor(y);
    let a = x - i,
      b = y - j;
    a = a * a * (3 - 2 * a);
    b = b * b * (3 - 2 * b);
    return (
      (h2(i, j) * (1 - a) + h2(i + 1, j) * a) * (1 - b) + (h2(i, j + 1) * (1 - a) + h2(i + 1, j + 1) * a) * b
    );
  },
  fbm = (x, y) =>
    vn(x, y) * 0.5 +
    vn(x * 2.1, y * 2.1) * 0.25 +
    vn(x * 4.3, y * 4.3) * 0.125 +
    vn(x * 8.7, y * 8.7) * 0.0625;
const riverX = (z) => 118 - 0.25 * z;
const smooth = (a, b, x) => {
  x = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return x * x * (3 - 2 * x);
};
export function landH(x, z) {
  const box = Math.max(-170 - x, x - 170, -170 - z, z - 130),
    rx = riverX(z) + 45 * Math.sin(z * 0.0016),
    d = x - rx,
    inR = smooth(-2, 14, d) * (1 - smooth(120, 140, d));
  const hills =
    smooth(330, 1300, -x + 0.22 * Math.abs(z)) * (78 + 55 * fbm(x * 0.0016, z * 0.0016)) +
    smooth(900, 2100, Math.hypot(x, z)) * (95 + 120 * fbm(x * 0.0011 + 9, z * 0.0011)) +
    smooth(480, 1500, d) * 70 * fbm(x * 0.002, z * 0.002 + 4);
  let h = -0.95 + hills + smooth(20, 200, box) * (fbm(x * 0.012, z * 0.012) - 0.45) * 5;
  return h * (1 - inR) - 5 * inR;
}
export function buildScenery(ctx, sky) {
  const g = new THREE.Group(),
    U = {
      sky: { value: sky },
      fogCol: { value: ctx.fogCol },
      fogD: { value: ctx.fogD },
      sunDir: { value: ctx.sun },
      time: shared.time,
    };
  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(4200, 48, 24),
    new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3,
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: U,
      vertexShader:
        'out vec3 d;void main(){d=position;vec4 p=projectionMatrix*viewMatrix*vec4(position+cameraPosition,1.);gl_Position=p.xyww;}',
      fragmentShader: `precision highp float;in vec3 d;out vec4 o;uniform sampler2D sky;uniform vec3 fogCol,sunDir;uniform float time;${COMMON}
    void main(){vec3 n=normalize(d);vec2 u=vec2(atan(n.z,n.x)*.15915494+.5,asin(n.y)*.31830989+.5);vec3 c=min(textureLod(sky,u,0.).rgb,vec3(9.));float Y=dot(c,vec3(.2126,.7152,.0722));float blue=clamp((c.b-c.r)/max(c.b,1e-3)*1.5,0.,1.);c=mix(c,vec3(.16,.50,.66)*pow(Y,.7)*1.45,blue*.85);c=mix(c,vec3(Y)*vec3(1.02,1.,.96)*1.05,(1.-blue)*.5);{vec2 q=n.xz/(max(n.y,0.)+.16);vec2 w=q*vec2(.38,.75)+time*.0012;float f=fbm(w+fbm(w*1.7)*.9),f2=fbm(w*2.7+f*1.5);float cv=smoothstep(.45,.72,f+.22*(f2-.5)+.10*exp(-n.y*5.));float th=smoothstep(.45,.95,f*.8+f2*.35);vec3 cl=mix(vec3(1.12,1.07,1.0),vec3(.60,.68,.73),th*.75);c*=vec3(.86,1.04,1.10);c=mix(c,cl,cv*.8);}float hz=exp(-max(n.y,0.)*9.);c*=1.75;c=mix(c,fogCol*1.12,hz*.55);o=vec4(c,1.);}`,
    }),
  );
  dome.frustumCulled = false;
  dome.renderOrder = 5;
  g.add(dome);
  const ax = [];
  for (let i = -46; i <= 46; i++) {
    const t = i / 46;
    ax.push(
      Math.sign(t) *
        (170 * Math.min(1, (Math.abs(t) * 46) / 10) +
          (Math.abs(i) > 10 ? 2900 * Math.pow((Math.abs(i) - 10) / 36, 2.1) : 0)),
    );
  }
  const az = ax.map((v) => (v > 0 && v <= 170 ? (v * 130) / 170 : v > 170 ? v - 40 : v)),
    n = ax.length,
    P = [],
    I = [];
  for (const z of az) for (const x of ax) P.push(x, landH(x, z), z);
  for (let j = 0; j < n - 1; j++)
    for (let i = 0; i < n - 1; i++) {
      if (ax[i] >= -170 && ax[i + 1] <= 170.01 && az[j] >= -170 && az[j + 1] <= 130.01) continue;
      const a = j * n + i;
      I.push(a, a + n, a + 1, a + 1, a + n, a + n + 1);
    }
  const lg = new THREE.BufferGeometry();
  lg.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  lg.setIndex(I);
  lg.computeVertexNormals();
  const lit = `vec3 amb=vec3(.50,.58,.66)*(.6+.4*N.y);vec3 sun=vec3(1.15,1.03,.86)*max(dot(N,sunDir),0.);c*=(amb+sun)*.92;float ds=length(cameraPosition-w);c=mix(c,fogCol,1.-exp(-ds/fogD));o=vec4(c,1.);`;
  g.add(
    new THREE.Mesh(
      lg,
      new THREE.ShaderMaterial({
        glslVersion: THREE.GLSL3,
        uniforms: U,
        vertexShader:
          'out vec3 w,n;void main(){w=position;n=normal;gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);}',
        fragmentShader: `precision highp float;in vec3 w,n;out vec4 o;uniform vec3 fogCol,sunDir;uniform float fogD;${COMMON}void main(){vec3 N=normalize(n);float a=fbm(w.xz*.006),b=fbm(w.xz*.045),t=fbm(w.xz*.3);float fo=smoothstep(.40,.52,a*.65+b*.42);vec3 c=mix(vec3(.14,.145,.07),vec3(.20,.18,.10),b);c=mix(c,mix(vec3(.045,.055,.035),vec3(.10,.085,.055),t),fo);float ur=smoothstep(.5,.62,fbm(w.xz*.011+40.))*(1.-smoothstep(30.,70.,w.y));c=mix(c,vec3(.19,.18,.17)*(.7+.6*t),ur*.7);N=normalize(N+vec3(vn(w.xz*.21)-.5,0.,vn(w.zx*.21+5.)-.5)*fo*1.1);${lit}}`,
      }),
    ),
  );
  const wp = new THREE.PlaneGeometry(4200, 5200, 1, 1).rotateX(-Math.PI / 2).translate(1500, -2.3, 0);
  g.add(
    new THREE.Mesh(
      wp,
      new THREE.ShaderMaterial({
        glslVersion: THREE.GLSL3,
        uniforms: U,
        vertexShader:
          'out vec3 w;void main(){w=position;gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);}',
        fragmentShader: `precision highp float;in vec3 w;out vec4 o;uniform sampler2D sky;uniform vec3 fogCol;uniform float fogD,time;${COMMON}void main(){vec3 V=cameraPosition-w;float d=length(V);V/=d;vec2 p=w.xz*.35;float f=1./(1.+d*.012);vec2 e=vec2(vn(p+time*.5)-vn(p+vec2(.3,0.)+time*.5),vn(p*1.3-time*.4)-vn(p*1.3+vec2(0.,.3)-time*.4))*f*.5+vec2(vn(w.xz*.05+time*.05)-.5,vn(w.zx*.05)-.5)*.05;vec3 N=normalize(vec3(e.x,1.,e.y));vec3 R=reflect(-V,N);R.y=abs(R.y);vec3 s=min(textureLod(sky,vec2(atan(R.z,R.x)*.15915494+.5,asin(R.y)*.31830989+.5),3.).rgb,vec3(5.));float F=.03+.97*pow(1.-max(dot(N,V),0.),5.);vec3 c=mix(vec3(.055,.075,.07),s,F);c=mix(c,fogCol,1.-exp(-d/fogD));o=vec4(c,1.);}`,
      }),
    ),
  );
  // town and far industry as instanced gabled boxes
  const hs = new THREE.BufferGeometry(),
    hp = [],
    q = (a, b, c, d) => hp.push(...a, ...b, ...c, ...a, ...c, ...d),
    t3 = (a, b, c) => hp.push(...a, ...b, ...c),
    X = 0.5;
  const v = {
    a: [-X, 0, X],
    b: [X, 0, X],
    c: [X, 1, X],
    d: [-X, 1, X],
    e: [-X, 0, -X],
    f: [X, 0, -X],
    g: [X, 1, -X],
    h: [-X, 1, -X],
    r: [-X, 1.6, 0],
    s: [X, 1.6, 0],
  };
  q(v.a, v.b, v.c, v.d);
  q(v.f, v.e, v.h, v.g);
  q(v.b, v.f, v.g, v.c);
  q(v.e, v.a, v.d, v.h);
  t3(v.c, v.g, v.s);
  t3(v.h, v.d, v.r);
  q(v.d, v.c, v.s, v.r);
  q(v.g, v.h, v.r, v.s);
  hs.setAttribute('position', new THREE.Float32BufferAttribute(hp, 3));
  hs.computeVertexNormals();
  const hm = new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3,
    uniforms: U,
    vertexShader:
      'out vec3 w,n,l;out vec3 k;void main(){vec4 p=instanceMatrix*vec4(position,1.);w=p.xyz;n=normalize(mat3(instanceMatrix)*normal);l=position;k=instanceColor;gl_Position=projectionMatrix*viewMatrix*p;}',
    fragmentShader: `precision highp float;in vec3 w,n,l,k;out vec4 o;uniform vec3 fogCol,sunDir;uniform float fogD;${COMMON}void main(){vec3 N=normalize(n);float rf=step(1.001,l.y);vec3 c=mix(k,mix(vec3(.075,.075,.085),vec3(.23,.09,.055),step(.5,fract(k.r*37.))),rf);vec2 u=vec2((l.x+l.z)*4.,l.y*2.);float win=step(.3,fract(u.x))*step(fract(u.x),.62)*step(.35,fract(u.y))*step(fract(u.y),.78)*(1.-rf);c=mix(c,vec3(.05,.06,.07),win*.85);${lit}}`,
  });
  const N = 4200,
    im = new THREE.InstancedMesh(hs, hm, N),
    M = new THREE.Matrix4(),
    Q = new THREE.Quaternion(),
    col = new THREE.Color();
  let c = 0,
    s = 1;
  const rn = () => {
    s = (s * 16807) % 2147483647;
    return s / 2147483647;
  };
  for (let it = 0; it < 60000 && c < N; it++) {
    const a = rn() * 6.283,
      r = 230 + 1900 * Math.pow(rn(), 0.8),
      x = Math.cos(a) * r,
      z = Math.sin(a) * r;
    if (Math.max(-190 - x, x - 185, -190 - z, z - 150) < 0) continue;
    const d = x - riverX(z) - 45 * Math.sin(z * 0.0016);
    if (d > -14 && d < 152) continue;
    const den = fbm(x * 0.006 + 3, z * 0.006),
      ind = Math.abs(d - 260) < 150 || (z < -190 && Math.abs(x) < 420 && x > -260);
    if (den < (ind ? 0.4 : 0.43)) continue;
    const y = landH(x, z);
    if (y > 125) continue;
    const big = ind && rn() < 0.22,
      w = big ? 26 + rn() * 50 : 7 + rn() * 7,
      dp = big ? 16 + rn() * 26 : 7 + rn() * 3,
      hh = big ? 7 + rn() * 9 : 5 + rn() * 4;
    Q.setFromAxisAngle(
      new THREE.Vector3(0, 1, 0),
      Math.round(fbm(x * 0.003, z * 0.003) * 9) * 0.52 + (rn() < 0.5 ? 0 : 1.57),
    );
    M.compose(new THREE.Vector3(x, y - 0.8, z), Q, new THREE.Vector3(w, hh, dp));
    im.setMatrixAt(c, M);
    const p = rn();
    im.setColorAt(
      c,
      big
        ? col.setRGB(0.26 + p * 0.12, 0.26 + p * 0.1, 0.27 + p * 0.1)
        : p < 0.55
          ? col.setRGB(0.25 + rn() * 0.1, 0.13 + rn() * 0.04, 0.1)
          : col.setRGB(0.42 + rn() * 0.15, 0.4 + rn() * 0.12, 0.36),
    );
    c++;
  }
  im.count = c;
  im.frustumCulled = false;
  g.add(im);
  const cy = new THREE.CylinderGeometry(0.75, 1, 1, 12).translate(0, 0.5, 0).toNonIndexed(),
    cm = new THREE.InstancedMesh(cy, hm, 26);
  for (let i = 0; i < 26; i++) {
    const z = -1100 + rn() * 1900,
      x = riverX(z) + 190 + rn() * 420;
    M.compose(
      new THREE.Vector3(x, landH(x, z) - 1, z),
      Q.identity(),
      new THREE.Vector3(2.2, 34 + rn() * 50, 2.2),
    );
    cm.setMatrixAt(i, M);
    cm.setColorAt(i, col.setRGB(0.4, 0.39, 0.38));
  }
  cm.frustumCulled = false;
  g.add(cm);
  return g;
}
export function buildVeg(ctx, list, keep = []) {
  // keep: [x, z, radius for bushes and trees, radius for grass]
  list = list.filter(
    (e) => !keep.some((k) => Math.hypot(e[1] - k[0], e[3] - k[1]) < (e[0] === 'grass' ? k[3] : k[2])),
  );
  const g = new THREE.Group(),
    card = (n, w, h, y = 0) => {
      const P = [],
        U = [],
        N = [],
        I = [];
      for (let k = 0; k < n; k++) {
        const a = (Math.PI * k) / n,
          c = (Math.cos(a) * w) / 2,
          s = (Math.sin(a) * w) / 2,
          b = P.length / 3;
        P.push(-c, y, -s, c, y, s, c, y + h, s, -c, y + h, -s);
        U.push(0, 0, 1, 0, 1, 1, 0, 1);
        for (let i = 0; i < 4; i++) N.push(-Math.sin(a) * 0.35, 0.93, Math.cos(a) * 0.35);
        I.push(b, b + 1, b + 2, b, b + 2, b + 3);
      }
      const e = new THREE.BufferGeometry();
      e.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
      e.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2));
      e.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
      e.setIndex(I);
      return e;
    };
  const kinds = {
    bush: [
      card(4, 3.6, 3.0, -0.15),
      { card: 'bush.png', rep: 1, tint: [0.98, 0.93, 0.82], def: { FOLIAGE: '.25' } },
    ],
    tree: [
      card(4, 5.4, 9, -0.2),
      { card: 'tree.png', rep: 1, tint: [1.05, 0.98, 0.9], def: { FOLIAGE: '.05' } },
    ],
    grass: [
      card(3, 1.0, 0.62, -0.04),
      { card: 'grass.png', rep: 1, tint: [1.35, 1.28, 1.05], def: { FOLIAGE: '1.4' } },
    ],
  };
  const M = new THREE.Matrix4(),
    Q = new THREE.Quaternion(),
    Y = new THREE.Vector3(0, 1, 0);
  for (const [k, [geo, d]] of Object.entries(kinds)) {
    const m = makeMat(ctx, d, 'foliage'),
      cells = new Map();
    for (const e of list)
      if (e[0] === k) {
        const c = `${Math.floor(e[1] / 45)},${Math.floor(e[3] / 45)}`;
        if (!cells.has(c)) cells.set(c, []);
        cells.get(c).push(e);
      }
    for (const L of cells.values()) {
      const im = new THREE.InstancedMesh(geo, m, L.length);
      L.forEach((e, i) => {
        const s = e[5];
        M.compose(
          new THREE.Vector3(e[1], e[2], e[3]),
          Q.setFromAxisAngle(Y, e[4]),
          new THREE.Vector3(s, s * (0.8 + 0.4 * h2(e[1], e[3])), s),
        );
        im.setMatrixAt(i, M);
      });
      im.computeBoundingSphere();
      im.userData.far = k === 'grass' ? 95 : 900;
      g.add(im);
    }
  }
  return g;
}
