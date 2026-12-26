// Camera + video link: velocity reprojection blur, bloom, auto-exposure, fisheye with rolling shutter, digital/analog transmission.
import * as THREE from 'three';
const VS = 'out vec2 v;void main(){v=uv;gl_Position=vec4(position.xy,0.,1.);}';
const H =
  'precision highp float;in vec2 v;layout(location=0) out vec4 o;float h21(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}\n';
const pass = (fs, u, def) =>
  new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3,
    vertexShader: VS,
    fragmentShader: H + fs,
    uniforms: Object.fromEntries(Object.entries(u).map(([k, x]) => [k, { value: x }])),
    defines: def || {},
    depthTest: false,
    depthWrite: false,
  });
export class Post {
  constructor(r) {
    this.r = r;
    this.scene = new THREE.Scene();
    this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
    this.quad.frustumCulled = false;
    this.scene.add(this.quad);
    this.hfov = 118;
    this.fisheye = 1;
    this.renderScale = 1.2;
    this.blur = 1;
    this.video = 'digital';
    this.vp = new THREE.Matrix4();
    this.prevVP = new THREE.Matrix4();
    this.first = true;
    this.outW = 0;
    this.mBlur = pass(
      `uniform sampler2D t,d;uniform mat4 inv,prev;uniform float k;uniform vec2 px;
      void main(){float z=texture(d,v).r;vec4 c=inv*vec4(v*2.-1.,z*2.-1.,1.);vec4 q=prev*(c/c.w);vec2 vel=(v-(q.xy/q.w*.5+.5))*k;if(q.w<=0.)vel=vec2(0.);float l=length(vel/px);vel*=min(1.,70./max(l,1e-3));vec3 s=texture(t,v).rgb;
      if(l>1.2){float n=h21(gl_FragCoord.xy)-.5;float w=1.;for(int i=0;i<11;i++){float f=(float(i)+n)/10.-.5;vec3 a=min(texture(t,v+vel*f).rgb,vec3(24.));s+=a;w+=1.;}s/=w;}o=vec4(s,1.);}`,
      {
        t: null,
        d: null,
        inv: new THREE.Matrix4(),
        prev: new THREE.Matrix4(),
        k: 0.5,
        px: new THREE.Vector2(),
      },
    );
    this.mDown = pass(
      `uniform sampler2D t;uniform vec2 px;uniform float first;void main(){vec3 s=texture(t,v).rgb*4.;for(int i=0;i<4;i++){vec2 k=vec2(i%2==0?-1.:1.,i<2?-1.:1.);s+=texture(t,v+k*px).rgb;}s/=8.;if(first>.5)s=min(s,vec3(18.));o=vec4(s,1.);}`,
      { t: null, px: new THREE.Vector2(), first: 0 },
    );
    this.mUp = pass(
      `uniform sampler2D t;uniform vec2 px;void main(){vec3 s=vec3(0.);for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){float w=(x==0?2.:1.)*(y==0?2.:1.);s+=texture(t,v+vec2(x,y)*px).rgb*w;}o=vec4(s/16.,1.);}`,
      { t: null, px: new THREE.Vector2() },
    );
    this.mUp.blending = THREE.CustomBlending;
    this.mUp.blendSrc = THREE.OneFactor;
    this.mUp.blendDst = THREE.OneFactor;
    this.mUp.blendEquation = THREE.AddEquation;
    this.mUp.transparent = true;
    this.mLum = pass(
      `uniform sampler2D t,p;uniform float dt,snap;void main(){float s=0.,w=0.;for(int y=0;y<9;y++)for(int x=0;x<16;x++){vec2 u=(vec2(x,y)+.5)/vec2(16.,9.);vec3 c=min(texture(t,u).rgb,vec3(7.));float g=1.-.6*length(u-.5);s+=log(max(dot(c,vec3(.2126,.7152,.0722)),.001))*g;w+=g;}float l=exp(s/w),q=texture(p,vec2(.5)).r;float k=1.-exp(-dt*(l>q?3.2:1.7));o=vec4(snap>.5?l:mix(q,l,k));}`,
      { t: null, p: null, dt: 0.016, snap: 1 },
    );
    this.mLens = pass(
      `uniform sampler2D t,b,lum;uniform float tanH,asp,hfov,fish,ev,sat,contrast,ca,vig,teal,time;uniform vec3 om;uniform vec2 px,res;uniform float evMin,evMax,dr;
      vec2 ray2uv(vec3 d){vec2 q=d.xy/max(-d.z,.02);return vec2(q.x/tanH,q.y*asp/tanH)*.5+.5;}
      vec3 dir(vec2 s,float k){float hh=hfov*.5;vec2 p=vec2(s.x,s.y/asp);float r=length(p)*k;float th=r*hh;float rr=tan(min(th,1.45));float ro=r*tan(hh);float q=mix(ro,rr,fish);vec2 n=r>1e-5?p*k/r:vec2(0.);return normalize(vec3(n*q,-1.));}
      vec3 rot(vec3 d,float tr){vec3 a=om*tr;return normalize(d+cross(a,d));}
      vec3 tone(vec3 x){const mat3 A=mat3(.59719,.07600,.02840,.35458,.90834,.13383,.04823,.01566,.83777);const mat3 B=mat3(1.60475,-.10208,-.00327,-.53108,1.10813,-.07276,-.07367,-.00605,1.07602);x=A*x;x=(x*(x+.0245786)-.000090537)/(x*(.983729*x+.4329510)+.238081);return clamp(B*x,0.,1.);}
      void main(){vec2 s=v*2.-1.;float tr=(.5-v.y)*.0125; // sensor readout top to bottom
      vec3 c;vec3 dg=rot(dir(s,1.),tr);vec2 ug=ray2uv(dg);
      if(ca>0.){c.r=texture(t,ray2uv(rot(dir(s,1.+ca),tr))).r;c.g=texture(t,ug).g;c.b=texture(t,ray2uv(rot(dir(s,1.-ca),tr))).b;}else c=texture(t,ug).rgb;
      vec3 n=texture(t,ug+vec2(px.x,0.)).rgb+texture(t,ug-vec2(px.x,0.)).rgb+texture(t,ug+vec2(0.,px.y)).rgb+texture(t,ug-vec2(0.,px.y)).rgb;vec3 sh=c-n*.25;c=max(c+clamp(sh*.55,-c*.25,c*.25),0.);
      c=mix(c,texture(b,ug).rgb/5.,.05);float l=texture(lum,vec2(.5)).r;float e=clamp(.155/pow(max(l,.004),.82),evMin,evMax)*ev;{float lb=dot(texture(b,ug).rgb,vec3(.2126,.7152,.0722))/5.*e;float lc=dot(c,vec3(.2126,.7152,.0722))*e;float k=mix(lb,lc,.25);c*=clamp(pow(max(k,.004)/.16,-dr),.55,3.4);}c*=e;float r2=dot(s*vec2(1.,.7),s*vec2(1.,.7));c*=1.-vig*r2*.55;
      c=tone(c*1.18);float Y=dot(c,vec3(.2126,.7152,.0722));c=mix(vec3(Y),c,sat);c=mix(c,c*c*(3.-2.*c),contrast);c=mix(c,c*vec3(.955,1.01,1.03)+vec3(-.004,.004,.008)*(1.-Y),teal);
      float g=(h21(v*res+fract(time)*91.7)-.5)*mix(.026,.010,smoothstep(0.,.5,Y));c+=g*mix(.35,1.,smoothstep(0.,.05,Y))*clamp(e*.12,.4,1.2);o=vec4(pow(clamp(c,0.,1.),vec3(1./2.2)),1.);}`,
      {
        t: null,
        b: null,
        lum: null,
        tanH: 1,
        asp: 1.77,
        hfov: 2,
        fish: 1,
        ev: 1,
        sat: 1.08,
        contrast: 0.22,
        ca: 0.0009,
        vig: 0.6,
        teal: 0,
        time: 0,
        om: new THREE.Vector3(),
        px: new THREE.Vector2(),
        res: new THREE.Vector2(1920, 1080),
        evMin: 0.35,
        evMax: 6,
        dr: 0.3,
      },
    );
    this.mLink = pass(
      `uniform sampler2D t,p;uniform float q,time,mode,fr;uniform vec2 res;
      float n1(float x){return h21(vec2(floor(x),7.));}
      vec3 yuv(vec3 c){return vec3(dot(c,vec3(.299,.587,.114)),dot(c,vec3(-.147,-.289,.436)),dot(c,vec3(.615,-.515,-.1)));}
      vec3 rgb(vec3 y){return vec3(y.x+1.14*y.z,y.x-.395*y.y-.581*y.z,y.x+2.032*y.y);}
      void main(){vec3 c;
      if(mode<.5){c=texture(t,v).rgb;}
      else if(mode<1.5){ // H.265 link: resolution/bitrate drop, stale macro-blocks, slice loss
        vec2 B=vec2(24.)*res.y/810.;vec2 b=floor(v*res/B);float bad=clamp(1.-q,0.,1.);float lod=clamp(bad*5.2-1.6,0.,4.2);vec2 qs=res/exp2(floor(lod));vec2 u=lod>=1.?(floor(v*qs)+.5)/qs:v;c=textureLod(t,u,0.).rgb;
        if(lod>.2){vec2 qb=res/8.;vec3 m=texture(t,(floor(v*qb)+.5)/qb).rgb;float blk=smoothstep(.1,.6,bad)*.55;c=mix(c,m,blk*step(h21(b+floor(fr/3.)),bad*1.3));c=mix(c,floor(c*mix(48.,14.,bad)+.5)/mix(48.,14.,bad),.7);}
        float slice=h21(vec2(floor(v.y*18.),floor(fr/2.)));float lost=step(1.-smoothstep(.45,1.,bad)*.95,h21(b*1.7+floor(fr/4.)))+step(1.-smoothstep(.62,1.05,bad),slice);
        if(lost>.5){vec2 sh=(vec2(h21(b+3.),h21(b+9.))-.5)*B/res*2.2*smoothstep(.5,1.,bad);c=texture(p,v+sh).rgb;}
        if(q<.04)c=texture(p,v).rgb*.996;}
      else { // composite video on 5.8 GHz FM: bandwidth limit, chroma smear, snow, tearing, colour drop-out, roll
        float bad=clamp(1.-q,0.,1.);float line=floor(v.y*480.);float tt=floor(time*60.);float jit=(n1(line*1.3+tt*17.)-.5)*.0016+(h21(vec2(floor(v.y*34.),tt))-.5)*.11*pow(bad,3.5)*step(.52,h21(vec2(tt*.31,floor(v.y*9.))));float roll=smoothstep(.80,.98,bad)*sin(time*2.7)*.35;vec2 u=vec2(v.x+jit,fract(v.y+max(0.,roll)*step(.6,h21(vec2(floor(time*3.),2.)))));u.y=(floor(u.y*480.)+.5)/480.;
        float dx=1./640.;vec3 y=vec3(0.);float w=0.;for(int i=-3;i<=3;i++){float k=exp(-float(i*i)*.45);y.x+=yuv(texture(t,u+vec2(float(i)*dx*.75,0.)).rgb).x*k;w+=k;}y.x/=w;vec2 cc=vec2(0.);for(int i=0;i<7;i++)cc+=yuv(texture(t,u-vec2(float(i)*dx*2.2,0.)).rgb).yz;y.yz=cc/7.;
        y.x+=(y.x-yuv(texture(t,u-vec2(dx*3.,0.)).rgb).x)*.45;y.x+=yuv(texture(t,u-vec2(.022,0.)).rgb).x*.10*bad;float sub=sin((v.x*640.*3.14159*.5)+line*3.14159+tt*1.57);y.x+=sub*length(y.yz)*.09;
        float sn=h21(vec2(floor(v.x*560.),line)+fract(time*13.7)*97.);float sp=h21(vec2(floor(v.x*110.),line)+fract(time*7.3)*53.);float A=.028+pow(bad,2.2)*.95;y.x=mix(y.x,sn,min(1.,A*step(1.-(.35+.65*bad),sp)+.02));y.x+=(sn-.5)*(.05+bad*.12);float col=smoothstep(.95,.55,bad)*step(.22*bad,h21(vec2(floor(v.y*22.),tt*.5)));y.yz*=col*1.02;
        c=rgb(vec3((y.x-.5)*1.08+.51,y.yz));c*=.93+.07*sin(v.y*480.*6.2831853);if(q<.03)c=vec3(sn*.55);}
      o=vec4(c,1.);}`,
      { t: null, p: null, q: 1, time: 0, mode: 1, fr: 0, res: new THREE.Vector2() },
    );
    this.mCopy = pass('uniform sampler2D t;void main(){o=vec4(texture(t,v).rgb,1.);}', { t: null });
    const L = () =>
      new THREE.WebGLRenderTarget(1, 1, {
        type: THREE.HalfFloatType,
        format: THREE.RGBAFormat,
        depthBuffer: false,
        minFilter: THREE.NearestFilter,
        magFilter: THREE.NearestFilter,
      });
    this.l = [L(), L()];
    this.fr = 0;
    this.snap = 3;
    this.q = 1;
    this.om = new THREE.Vector3();
    this.look = { ev: 1, teal: 0, sat: 1.08, contrast: 0.22, evMin: 0.35, evMax: 6 };
  }
  resize(w, h) {
    // returns true when the buffers were built again
    if (!w || !h) return false;
    const k = `${w}x${h}x${this.renderScale}x${this.msaa}`;
    if (k === this.key) return false;
    this.key = k;
    this.outW = w;
    this.outH = h;
    const W = Math.max(2, Math.round(w * this.renderScale)),
      Hh = Math.max(2, Math.round(h * this.renderScale));
    this.W = W;
    this.H = Hh;
    for (const t of [this.hdr, this.mb, ...(this.bl || []), ...(this.ldr || [])]) {
      t?.depthTexture?.dispose();
      t?.dispose();
    }
    const o = { type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter };
    this.hdr = new THREE.WebGLRenderTarget(W, Hh, {
      ...o,
      samples: this.msaa ?? 4,
      depthTexture: new THREE.DepthTexture(W, Hh, THREE.UnsignedIntType),
    });
    this.mb = new THREE.WebGLRenderTarget(W, Hh, { ...o, depthBuffer: false });
    this.bl = [];
    let a = W >> 1,
      b = Hh >> 1;
    for (let i = 0; i < 6; i++) {
      this.bl.push(new THREE.WebGLRenderTarget(Math.max(2, a), Math.max(2, b), { ...o, depthBuffer: false }));
      a >>= 1;
      b >>= 1;
    }
    const q = { depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter };
    this.ldr = [0, 1, 2].map(() => new THREE.WebGLRenderTarget(w, h, q));
    this.first = true;
    return true;
  }
  run(m, target) {
    this.quad.material = m;
    this.r.setRenderTarget(target);
    this.r.render(this.scene, this.cam);
  }
  lensSetup(cam) {
    // rectilinear source must cover the fisheye corners
    const asp = this.outW / this.outH,
      hf = (this.hfov * Math.PI) / 180,
      hh = hf / 2;
    const rc = Math.hypot(1, 1 / asp),
      th = Math.min(1.35, rc * hh);
    const q = Math.tan(th) * this.fisheye + rc * Math.tan(hh) * (1 - this.fisheye);
    const need = Math.max(q / rc, Math.tan(hh)) * 1.05;
    this.tanH = need;
    cam.aspect = asp;
    cam.fov = 2 * Math.atan(need / asp) * 57.29578;
    cam.updateProjectionMatrix();
  }
  render(scene, cam, dt, time) {
    const r = this.r;
    this.lensSetup(cam);
    cam.updateMatrixWorld();
    r.setRenderTarget(this.hdr);
    r.render(scene, cam);
    const ac = r.autoClear;
    r.autoClear = false; // every pass below fills its whole target
    const vp = this.vp.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
    if (this.first) {
      this.prevVP.copy(vp);
      this.first = false;
    }
    let src = this.hdr.texture;
    if (this.blur > 0) {
      const u = this.mBlur.uniforms;
      u.t.value = src;
      u.d.value = this.hdr.depthTexture;
      u.inv.value.copy(vp).invert();
      u.prev.value.copy(this.prevVP);
      u.k.value = Math.min(1.2, (this.blur * 0.0085) / Math.max(dt, 0.004));
      u.px.value.set(1 / this.W, 1 / this.H);
      this.run(this.mBlur, this.mb);
      src = this.mb.texture;
    }
    this.prevVP.copy(vp);
    let s = src;
    for (let i = 0; i < this.bl.length; i++) {
      const t = this.bl[i],
        u = this.mDown.uniforms;
      u.t.value = s;
      u.px.value.set(0.5 / t.width, 0.5 / t.height);
      u.first.value = i === 0 ? 1 : 0;
      this.run(this.mDown, t);
      s = t.texture;
    }
    for (let i = this.bl.length - 1; i > 0; i--) {
      const u = this.mUp.uniforms;
      u.t.value = this.bl[i].texture;
      u.px.value.set(1 / this.bl[i].width, 1 / this.bl[i].height);
      this.run(this.mUp, this.bl[i - 1]);
    }
    {
      const u = this.mLum.uniforms;
      u.t.value = this.bl[4].texture;
      const g = this.mLens.uniforms;
      u.p.value = this.l[0].texture;
      u.dt.value = dt;
      u.snap.value = this.snap > 0 ? 1 : 0;
      if (this.snap > 0) this.snap--;
      this.run(this.mLum, this.l[1]);
      this.l.reverse();
      g.lum.value = this.l[0].texture;
    }
    const u = this.mLens.uniforms,
      L = this.look;
    u.t.value = src;
    u.b.value = this.bl[0].texture;
    u.tanH.value = this.tanH;
    u.asp.value = this.outW / this.outH;
    u.hfov.value = (this.hfov * Math.PI) / 180;
    u.fish.value = this.fisheye;
    u.om.value.copy(this.om);
    u.px.value.set(1 / this.W, 1 / this.H);
    u.res.value.set(this.outW, this.outH);
    u.time.value = time % 100;
    u.ev.value = L.ev;
    u.teal.value = L.teal;
    u.sat.value = L.sat;
    u.contrast.value = L.contrast;
    u.evMin.value = L.evMin;
    u.evMax.value = L.evMax;
    u.dr.value = L.dr ?? 0.3;
    const [cur, a, b] = this.ldr;
    this.run(this.mLens, cur);
    const k = this.mLink.uniforms;
    k.t.value = cur.texture;
    k.p.value = a.texture;
    k.q.value = this.q;
    k.time.value = time % 100;
    k.mode.value = { clean: 0, digital: 1, analog: 2 }[this.video];
    k.fr.value = this.fr++;
    k.res.value.set(this.outW, this.outH);
    this.run(this.mLink, b);
    this.ldr[1] = b;
    this.ldr[2] = a;
    this.mCopy.uniforms.t.value = b.texture;
    this.run(this.mCopy, null);
    r.autoClear = ac;
  }
}
