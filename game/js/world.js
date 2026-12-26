// Loads Blender-baked maps and shades them: photo-scanned PBR + baked HDR irradiance + parallax-corrected reflections.
import * as THREE from 'three';
import { MeshBVH } from 'three-mesh-bvh';
import { HDRLoader } from '../lib/HDRLoader.js';
import { TEXMEAN } from './albedo.js';
const T = 'assets/tex/';
const texCache = new Map(), // name -> promise
  loaded = [];
let aniso = 8;
export function setAniso(v, r) {
  // also changes the textures that are already on the graphics card
  if (v === aniso) return;
  aniso = v;
  const gl = r.getContext(),
    ext = gl.getExtension('EXT_texture_filter_anisotropic');
  for (const t of loaded) {
    t.anisotropy = v;
    const h = r.properties.get(t).__webglTexture;
    if (!h || !ext) continue;
    r.state.bindTexture(gl.TEXTURE_2D, h);
    gl.texParameterf(gl.TEXTURE_2D, ext.TEXTURE_MAX_ANISOTROPY_EXT, v);
  }
}
// The graphics card has its own copy: release ours, which is several hundred megabytes per map.
export const freeAfterUpload = (t) => {
  t.onUpdate = () => {
    if (t.image.close) t.image.close();
    else t.image.data = null;
    t.onUpdate = null;
  };
};
function dropArray() {
  this.array = null;
}
const imgLoader = new THREE.ImageBitmapLoader();
imgLoader.setOptions({ imageOrientation: 'flipY', colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
export function tex(name, srgb, wrap = THREE.RepeatWrapping) {
  const k = name + srgb;
  if (texCache.has(k)) return texCache.get(k);
  const p = new Promise((res, rej) =>
    imgLoader.load(
      T + name,
      (b) => {
        const t = new THREE.Texture(b);
        t.flipY = false;
        t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
        t.wrapS = t.wrapT = wrap;
        t.anisotropy = aniso;
        t.minFilter = THREE.LinearMipmapLinearFilter;
        t.needsUpdate = true;
        freeAfterUpload(t);
        loaded.push(t);
        res(t);
      },
      undefined,
      () => {
        texCache.delete(k); // allow another try
        rej(new Error('texture ' + name));
      },
    ),
  );
  texCache.set(k, p);
  return p;
}
export async function loadHDR(url) {
  const t = await new HDRLoader().setDataType(THREE.HalfFloatType).loadAsync(url);
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.wrapS = THREE.RepeatWrapping;
  t.needsUpdate = true;
  freeAfterUpload(t);
  return t;
}

const VERT = /* glsl */ `
#ifdef VC
in uint light;
#endif
#ifdef LM
in vec2 uv1; out vec2 vL;
#endif
#ifdef VC
out vec3 vLight;
#endif
out vec3 vW; out vec3 vN; out vec2 vUv; out float vVar;
uniform float time;
void main(){
  vec4 p=vec4(position,1.); vec3 n=normal; vVar=0.;
  #ifdef USE_INSTANCING
    vVar=fract(instanceMatrix[3].x*.731+instanceMatrix[3].z*.417);
    #ifdef FOLIAGE
      vec3 ip=instanceMatrix[3].xyz; float sw=position.y*position.y*FOLIAGE; p.x+=sin(time*1.7+ip.x*.6+position.y*1.3)*sw*.05+sin(time*4.3+ip.z+position.x*3.)*sw*.012; p.z+=cos(time*1.3+ip.z*.5)*sw*.04;
    #endif
    p=instanceMatrix*p; n=mat3(instanceMatrix)*n;
  #endif
  vec4 w=modelMatrix*p; vW=w.xyz; vN=mat3(modelMatrix)*n; vUv=uv;
  #ifdef LM
    vL=uv1;
  #endif
  #ifdef VC
    vLight=vec3(float(light&511u),float((light>>9)&511u),float((light>>18)&511u))*exp2(float(light>>27)-24.);
  #endif
  gl_Position=projectionMatrix*viewMatrix*w;
}`;
export const COMMON = /* glsl */ `
float h21(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+1.),f.x),f.y);}
float fbm(vec2 p){float a=.5,s=0.;for(int i=0;i<4;i++){s+=a*vn(p);p=p*2.03+17.1;a*=.5;}return s;}
vec2 envUV(vec3 d){return vec2(atan(d.x,-d.z)*.15915494+.5,asin(clamp(d.y,-1.,1.))*.31830989+.5);}
`;
const FRAG = /* glsl */ `
precision highp float; precision highp int;
in vec3 vW; in vec3 vN; in vec2 vUv; in float vVar;
#ifdef LM
in vec2 vL; uniform sampler2D lmap;
#endif
#ifdef VC
in vec3 vLight;
#endif
uniform sampler2D tDiff,tNor,tArm,env,tMask,tDiff2,tNor2,tDiff3,tMask2;
uniform vec3 tint,envMin,envMax,envPos,fogCol,sunDir,dronePos,emis; uniform float rep,rough,metal,nscale,fogD,time,lift,streak,probe,envGain,rep2,mono; uniform vec3 tmean;
layout(location=0) out vec4 o;
${COMMON}
vec3 envS(vec3 d,float r){return textureLod(env,envUV(d),r*7.).rgb;}
mat3 cot(vec3 N,vec3 p,vec2 uv){vec3 a=dFdx(p),b=dFdy(p);vec2 c=dFdx(uv),d=dFdy(uv);vec3 e=cross(b,N),f=cross(N,a);vec3 t=e*c.x+f*d.x,u=e*c.y+f*d.y;float i=inversesqrt(max(max(dot(t,t),dot(u,u)),1e-12));return mat3(t*i,u*i,N);}
void main(){
  vec3 V=cameraPosition-vW; float dist=length(V); V/=dist; vec3 N=normalize(vN); 
  #if defined(DOUBLE)||defined(FOLIAGE)
    if(dot(N,V)<0.) N=-N;
  #endif
  vec2 uv=vUv/rep; vec4 s=texture(tDiff,uv);
  #ifdef FOLIAGE
    float cov=s.a; float fw=max(fwidth(cov),1e-3); float al=clamp((cov-.38)/fw+.5,0.,1.); if(al<.05) discard;
    vec3 fa=s.rgb*tint*mix(vec3(.75,.8,.6),vec3(1.25,1.08,.9),vVar); float up=clamp(.55+.5*vUv.y,0.,1.); vec3 irr=mix(envS(vec3(0.,1.,0.),.9),envS(N,.9),.35)*3.14159*up; float tr=pow(max(dot(-V,sunDir),0.),4.)*.5; vec3 c=fa*irr*(.62+tr*.4);
    float ff=1.-exp(-dist/fogD); o=vec4(mix(c,fogCol,ff),al); return;
  #else
  vec3 alb=s.rgb; vec3 arm=texture(tArm,uv).rgb; vec3 nm=texture(tNor,uv).xyz*2.-1.; float R=arm.g,M=arm.b*metal,ao=arm.r;
  #ifdef ANTITILE
    vec2 uv2=mat2(.81,.587,-.587,.81)*uv*.37+.31; float bl=smoothstep(.35,.65,fbm(vW.xz*.23+vW.y*.2)); alb=mix(alb,texture(tDiff,uv2).rgb,bl*.8); R=mix(R,texture(tArm,uv2).g,bl*.8);
  #endif
  float near=exp(-dist*.38); // micro detail for proximity flying
  if(near>.03){ vec2 ud=mat2(.62,.785,-.785,.62)*uv*5.3; vec3 dn=texture(tNor,ud).xyz*2.-1.; nm.xy+=dn.xy*near*.8; float dl=dot(texture(tDiff,ud).rgb,vec3(.333))/max(.02,dot(textureLod(tDiff,uv,8.).rgb,vec3(.333))); alb*=mix(1.,clamp(dl,.55,1.6),near*.55); }
  alb=mix(alb/tmean,vec3(dot(alb,vec3(.2126,.7152,.0722))/dot(tmean,vec3(.2126,.7152,.0722))),mono)*tint; alb=min(alb,vec3(.86));
  float mv=fbm(vW.xz*.31+vW.y*.27); alb*=mix(.80,1.16,mv);
  #ifdef HALLFLOOR
    vec2 mu=vec2((vW.x+21.)/42.,1.-(vW.z+36.)/72.); vec3 k=texture(tMask,mu).rgb; float y=texture(tMask2,mu).r; alb*=mix(1.,.45,k.r); alb*=mix(1.,.20,smoothstep(.2,.8,k.g)); alb=mix(alb,vec3(.42),k.b*.55); alb=mix(alb,vec3(.42,.27,.03),y*.75); R=mix(R,.92,k.r*.45); nm.xy*=1.-k.r*.4;
  #endif
  #ifdef GROUND
    vec2 mu=vec2((vW.x+170.)/340.,1.-(vW.z+170.)/300.); vec3 k=texture(tMask,mu).rgb; float wet=texture(tMask2,mu).r; float br=fbm(vW.xz*1.7)*.5+fbm(vW.xz*.35)*.5;
    float vg=smoothstep(.25,.72,k.g*1.0+(br-.5)*1.25+.12*(1.-k.r)); vec2 gu=vW.xz/rep2; vec3 g2=texture(tDiff2,gu).rgb; g2=mix(g2,texture(tDiff2,gu.yx*.41+.3).rgb,.45); vec3 moss=mix(vec3(.23,.175,.04),vec3(.12,.125,.045),br); g2=mix(g2*vec3(.66,.64,.44),moss*1.35,.75*smoothstep(.40,.62,fbm(vW.xz*.16+9.)));
    vec3 g3=texture(tDiff3,vW.xz/3.1).rgb; alb=mix(alb,g3*mix(vec3(.50,.47,.45),vec3(1.0,.86,.72),smoothstep(.45,.7,fbm(vW.xz*vec2(.11,.13)+4.)+.25*(1.-k.r))),k.r*.92); float tr=smoothstep(.55,.72,fbm(vW.xz*vec2(.9,.9)+3.)); alb*=mix(1.,.62,tr*(1.-k.r)*.6); g2*=mix(1.,.62,smoothstep(.75,1.,k.g)*br); alb*=mix(vec3(1.),mix(vec3(.62,.58,.56),vec3(1.35,1.22,1.05),fbm(vW.xz*.09+31.)),1.-k.r); alb=mix(alb,g2,vg); nm=mix(nm,texture(tNor2,gu).xyz*2.-1.,vg); R=mix(R,.95,vg); wet=smoothstep(.35,.75,wet+(br-.5)*.5)*(1.-vg); alb*=mix(1.,.45,wet); R=mix(R,.08,wet); nm=mix(nm,vec3(0.,0.,1.),wet*.93); alb=mix(alb,alb*vec3(.72,.66,.6),k.b);
  #endif
  #ifdef WALLDIRT
    vec2 wu=vec2(vW.x+vW.z,vW.y); float st=fbm(vec2(wu.x*2.3,wu.y*.16))*fbm(vec2(wu.x*.7,wu.y*.5)+8.); float dr=smoothstep(.20,.42,st)*streak*(1.-abs(N.y)); alb=mix(alb,alb*vec3(.42,.33,.26),dr); alb*=mix(1.,.62,streak*exp(-max(0.,vW.y)*1.4)); R=mix(R,.92,dr);
  #endif
  #ifdef RUSTY
    float ru=smoothstep(.46,.66,fbm(vec2(vW.x+vW.z,vW.y*.6)*1.1)+.18*fbm(vW.xy*7.+vW.z*5.)); vec3 rc=texture(tDiff2,uv*1.3).rgb; alb=mix(alb,rc*vec3(1.35,1.0,.82),ru*RUSTY); R=mix(R,.88,ru); M*=1.-ru;
  #endif
  #ifdef GRAFF
    if(abs(N.y)<.5){ float hx=(vW.x*abs(N.z)+vW.z*abs(N.x)); vec2 gu2=vec2(fract((hx+GRAFF)/11.),(vW.y-.25)/2.75); if(gu2.y>0.&&gu2.y<1.){vec4 gr=texture(tMask,gu2); alb=mix(alb,gr.rgb*.8,gr.a*.92*(.75+.25*mv)); R=mix(R,.55,gr.a);} }
  #endif
  float nl=clamp(length(nm),.05,1.); nm.xy*=nscale; vec3 Ng=N; N=normalize(cot(N,-V*dist,uv)*nm); if(any(isnan(N))) N=Ng;
  #ifdef EMIS
    #ifdef PANE
      vec2 wp=vUv; float g=.9+.1*vn(wp*3.)+.05*sin(wp.x*120.)*sin(wp.y*120.); float edge=vn(vec2(wp.x*2.,wp.y*.7)+3.); vec3 e=emis*g*mix(1.,.72,smoothstep(.5,.9,edge)); e*=mix(vec3(.93,.97,1.),vec3(1.),smoothstep(1.6,3.6,wp.y)); float hz=smoothstep(2.9,2.0,wp.y+.35*vn(vec2(wp.x*.22,3.))*2.); e*=mix(1.,.62,hz); o=vec4(e,1.); return;
    #endif
  #endif
  vec3 irr;
  #ifdef LM
    irr=texture(lmap,vL).rgb*3.14159;
  #elif defined(VC)
    irr=vLight*3.14159;
  #else
    irr=envS(N,.86)*3.14159*probe;
  #endif
  irr+=lift; float occ=clamp(dot(irr,vec3(.333))/(.25*3.14159),0.,1.);
  // contact shadow of the quad
  vec3 dd=vW-dronePos; if(dd.y<0.05&&Ng.y>.6){ float hh=-dd.y; float q=exp(-dot(dd.xz,dd.xz)/(.018+hh*hh*.22))*.55/(1.+hh*2.4); irr*=1.-q; }
  float shade=clamp(1.+dot(N-Ng,normalize(vec3(.35,.9,.25)))*.65,.45,1.5); // normal detail on baked light
  vec3 F0=mix(vec3(.04),alb,M); float r=clamp(R*rough,.05,1.); { vec3 nx=dFdx(Ng),ny=dFdy(Ng); float k=min(.5*(dot(nx,nx)+dot(ny,ny)),.5)+min((1.-nl)/max(nl,.2)*.4,.2); r=pow(min(r*r*r*r+k,1.),.25); } /* specular AA */ float nv=max(dot(N,V),.001);
  vec3 L=reflect(-V,N); L=normalize(mix(L,N,r*r*r)); 
  #ifdef BOXPROJ
    vec3 a=(envMax-vW)/L,b=(envMin-vW)/L; vec3 mx=max(a,b); float t=min(min(mx.x,mx.y),mx.z); vec3 Lb=vW+L*max(t,0.)-envPos; L=normalize(Lb);
  #endif
  vec3 sp=envS(L,sqrt(r)*.86)*envGain; vec4 c0=vec4(-1.,-.0275,-.572,.022),c1=vec4(1.,.0425,1.04,-.04); vec4 rr=r*c0+c1; float a4=min(rr.x*rr.x,exp2(-9.28*nv))*rr.x+rr.y; vec2 ab=vec2(-1.04,1.04)*a4+rr.zw; vec3 spec=sp*(F0*ab.x+ab.y)*mix(occ,1.,.12)*ao;
  vec3 c=alb*(1.-M)*irr*.31831*mix(1.,ao,.85)*shade+spec;
  #ifdef EMIS
    c+=emis*alb;
  #endif
  #ifdef TRANSLUCENT
    c+=alb*envS(-N,.86)*TRANSLUCENT*probe;
  #endif
  float ff=1.-exp(-dist/fogD); c=mix(c,fogCol,ff); o=vec4(c,1.);
  #endif
}`;
const white = (() => {
    const t = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
    t.needsUpdate = true;
    return t;
  })(),
  flat = (() => {
    const t = new THREE.DataTexture(new Uint8Array([128, 128, 255, 255]), 1, 1);
    t.needsUpdate = true;
    return t;
  })();
export const shared = { time: { value: 0 }, dronePos: { value: new THREE.Vector3(0, -99, 0) } };
export function makeMat(ctx, d, kind, name) {
  // d: material description, kind: lm|vc|dyn|foliage
  const def = { ...(d.def || {}) };
  if (kind === 'lm') def.LM = 1;
  if (kind === 'vc') def.VC = 1;
  if (ctx.box && kind !== 'foliage') def.BOXPROJ = 1;
  const u = {
    tDiff: { value: white },
    tNor: { value: flat },
    tArm: { value: white },
    tMask: { value: white },
    tMask2: { value: white },
    tDiff2: { value: white },
    tNor2: { value: flat },
    tDiff3: { value: white },
    env: { value: ctx.env },
    lmap: { value: ctx.lmap },
    tint: {
      value: new THREE.Color(
        ...(d.t && ctx.alb?.[name] && !d.own
          ? ctx.alb[name].map((v, i) => v * (d.gain?.[i] ?? 1))
          : d.tint || [1, 1, 1]),
      ),
    },
    emis: { value: new THREE.Color(...(d.emis || [0, 0, 0])) },
    envMin: { value: ctx.boxMin },
    envMax: { value: ctx.boxMax },
    envPos: { value: ctx.envPos },
    fogCol: { value: ctx.fogCol },
    fogD: { value: ctx.fogD },
    sunDir: { value: ctx.sun },
    rep: { value: d.rep || 2 },
    rep2: { value: d.rep2 || 3 },
    rough: { value: d.rough ?? 1 },
    mono: { value: d.mono ?? 0.45 },
    tmean: { value: new THREE.Vector3(...(d.t ? TEXMEAN[d.t] : [1, 1, 1])) },
    metal: { value: d.metal ?? 0 },
    nscale: { value: d.n ?? 1 },
    lift: { value: ctx.lift || 0 },
    streak: { value: d.streak ?? 0 },
    probe: { value: d.probe ?? 1 },
    envGain: { value: d.spec ?? 1 },
    time: shared.time,
    dronePos: shared.dronePos,
  };
  const m = new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3,
    vertexShader: VERT,
    fragmentShader: FRAG,
    uniforms: u,
    defines: def,
    side: def.DOUBLE || kind === 'foliage' ? THREE.DoubleSide : THREE.FrontSide,
  });
  if (kind === 'foliage') m.alphaToCoverage = true;
  const set = (k, n, s, w) =>
    n &&
    ctx.jobs.push(
      tex(n, s, w).then((t) => {
        u[k].value = t;
        return t;
      }),
    );
  if (d.t) {
    set('tDiff', d.t + '_diff.jpg', true);
    set('tNor', d.t + '_nor.jpg', false);
    set('tArm', d.t + '_arm.jpg', false);
  }
  if (d.t2) {
    set('tDiff2', d.t2 + '_diff.jpg', true);
    set('tNor2', d.t2 + '_nor.jpg', false);
  }
  if (d.t3) set('tDiff3', d.t3 + '_diff.jpg', true);
  if (d.card) set('tDiff', d.card, true, THREE.ClampToEdgeWrapping);
  if (d.mask) set('tMask', d.mask, d.maskS || false);
  if (d.mask2) set('tMask2', d.mask2, false);
  return m;
}
const attr = (A, buf, off, n, size, norm) =>
  new THREE.BufferAttribute(new A(buf, off, n * size), size, norm).onUpload(dropArray);
const get = async (url) => {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${url} is missing (${r.status})`);
  return r;
};
export const loadJSON = async (url) => (await get(url)).json();
export async function loadBin(name) {
  const [j, b] = await Promise.all([
    loadJSON(`assets/${name}.json`),
    get(`assets/${name}.bin`).then((r) => r.arrayBuffer()),
  ]);
  if (b.byteLength < 1024)
    throw new Error(
      `assets/${name}.bin is only a Git LFS placeholder. Run: git lfs install, then git lfs pull`,
    );
  return [j, b];
}
export function buildMeshes(j, b, mats, ctx, dyn) {
  const g = new THREE.Group(),
    cache = new Map();
  for (const e of j.meshes) {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', attr(Float32Array, b, e.pos, e.nv, 3));
    geo.setAttribute('normal', attr(Int8Array, b, e.nor, e.nv, 4, true));
    geo.setAttribute('uv', attr(Float32Array, b, e.uv, e.nv, 2));
    geo.setIndex(attr(Uint32Array, b, e.idx, e.ni, 1));
    if (e.lm) geo.setAttribute('uv1', attr(Uint16Array, b, e.uv1, e.nv, 2, true));
    else {
      const a = attr(Uint32Array, b, e.light, e.nv, 1);
      a.gpuType = THREE.IntType;
      geo.setAttribute('light', a);
    }
    const kind = dyn ? 'dyn' : e.lm ? 'lm' : 'vc',
      k = e.mat + kind;
    if (!mats[e.mat]) {
      console.warn('material missing', e.mat);
      mats[e.mat] = { tint: [1, 0, 1] };
    }
    if (!cache.has(k)) cache.set(k, makeMat(ctx, mats[e.mat], kind, e.mat));
    const m = new THREE.Mesh(geo, cache.get(k));
    m.matrixAutoUpdate = false;
    m.name = e.mat;
    geo.computeBoundingSphere();
    g.add(m);
  }
  g.userData.mats = cache;
  return g;
}
export class Collider {
  constructor(tris) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(tris, 3));
    this.bvh = new MeshBVH(g, { maxLeafSize: 8 });
    this.geo = g;
    this.dynamic = [];
    this.box = new THREE.Box3();
    this.ray = new THREE.Ray();
  }
  gather(p, r, out) {
    out.length = 0;
    const b = this.box;
    b.min.set(p[0] - r, p[1] - r, p[2] - r);
    b.max.set(p[0] + r, p[1] + r, p[2] + r);
    this.bvh.shapecast({
      intersectsBounds: (x) => b.intersectsBox(x),
      intersectsTriangle: (t) => {
        if (b.intersectsTriangle(t)) out.push(t.a.x, t.a.y, t.a.z, t.b.x, t.b.y, t.b.z, t.c.x, t.c.y, t.c.z);
        return false;
      },
    });
    for (const d of this.dynamic)
      if (
        Math.abs(d.c[0] - p[0]) < d.r + r &&
        Math.abs(d.c[1] - p[1]) < d.r + r &&
        Math.abs(d.c[2] - p[2]) < d.r + r
      )
        for (const v of d.tris) out.push(v);
    return out;
  }
  cast(o, d, far) {
    this.ray.origin.set(o[0], o[1], o[2]);
    this.ray.direction.set(d[0], d[1], d[2]);
    const h = this.bvh.raycastFirst(this.ray, THREE.DoubleSide, 0, far);
    return h ? h.distance : far;
  }
  walls(a, b) {
    // number of surfaces between two points
    const { origin, direction } = this.ray;
    origin.set(a[0], a[1], a[2]);
    direction.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    const L = direction.length();
    if (L < 0.1) return 0;
    direction.divideScalar(L);
    return this.bvh.raycast(this.ray, THREE.DoubleSide, 0.05, L - 0.05).length;
  }
}
