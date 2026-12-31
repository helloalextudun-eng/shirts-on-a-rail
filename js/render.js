import { TEX_W, rowsFor } from './mesh.js';
import { frameOf } from './cloth.js';
import { COTTON_VS, COTTON_FS, SOFT_SHADOW, SLEEVE } from './cotton.js';

const HEAD = `#version 300 es
precision highp float; precision highp int; precision highp sampler2D; precision highp sampler2DShadow;
`;
const VS_CLOTH =
  HEAD +
  `
layout(location=0) in vec3 a; layout(location=1) in vec4 b;      // point, uv | part, shell, from the neck edge, along it
uniform sampler2D uPos; uniform float uMix, uRows, uThick, uDepthPass; uniform mat4 uVP; uniform vec3 uOff; uniform vec4 uCut;
out vec3 vP, vN; out vec2 vUV, vNk; out float vSide; flat out float vPart; flat out float vShell;
` +
  COTTON_VS +
  `
vec3 get(float row){ int i=int(a.x+.5); return texelFetch(uPos, ivec2(i%${TEX_W}, i/${TEX_W}+int(row*uRows+.5)),0).xyz; }
void main(){
  vec3 p=mix(get(0.),get(2.),uMix), n=normalize(mix(get(1.),get(3.),uMix));
  vShell=b.y; vPart=b.x; vUV=a.yz; vNk=b.zw; vSide=sign(b.y); vN=n*(b.y<0.?-1.:1.);
  p+=uOff; vP=p+n*sign(b.y)*(uThick+plump(int(b.x+.5),a.yz,b.z,uCut.y))*(1.-uDepthPass);
  gl_Position=uVP*vec4(vP,1.);
}`;
const VS_HARD =
  HEAD +
  `
layout(location=0) in vec3 a; layout(location=1) in vec3 n; layout(location=2) in float m;
uniform mat4 uVP, uModel; out vec3 vP, vN; flat out float vMat;
void main(){ vec4 p=uModel*vec4(a,1.); vP=p.xyz; vN=mat3(uModel)*n; vMat=m; gl_Position=uVP*p; }`;
const FS_NONE = HEAD + `void main(){}`;
const LIGHT = `
uniform sampler2DShadow uShadow; uniform mat4 uSM; uniform vec3 uL, uLc, uEye, uAmb; uniform float uTexel; uniform vec2 uRot;
float lit(vec3 p){ vec3 q=(uSM*vec4(p,1.)).xyz*.5+.5; float s=0.;
  for(int i=0;i<4;i++){ vec2 o=vec2(i&1,i>>1)-.5; o=vec2(o.x*uRot.x-o.y*uRot.y,o.x*uRot.y+o.y*uRot.x)*2.2*uTexel; s+=texture(uShadow,vec3(q.xy+o,q.z)); } return s*.25; }
`;
const FS_CLOTH = HEAD + SOFT_SHADOW + COTTON_FS;
const FS_HARD =
  HEAD +
  LIGHT +
  `
in vec3 vP, vN; flat in float vMat; uniform vec3 uWood; out vec4 o;
void main(){ vec3 N=normalize(vN), V=normalize(uEye-vP); if(dot(N,V)<0.) N=-N; float nl=max(dot(N,uL),0.), sh=lit(vP+N*.002); vec3 H=normalize(uL+V); float nh=max(dot(N,H),0.), nv=max(dot(N,V),0.);
  vec3 a=vMat<.5?uWood:vMat<1.5?vec3(.13):vec3(.030); float g=vMat<.5?18.:vMat<1.5?60.:34., ks=vMat<.5?.035:vMat<1.5?.45:.16;
  if(vMat<.5) a*=1.+.10*sin(vP.y*900.+sin(vP.x*60.)*2.);
  float f=ks+(1.-ks)*.35*pow(max(1.-nv,0.),5.);
  vec3 c=a*nl+f*pow(nh,g)*(g+2.)/8.*nl; vec3 R=reflect(-V,N); float env=vMat>1.5?.10*smoothstep(-.6,.9,R.y)+.02:vMat>.5?.25*(R.y*.5+.5):.015;
  vec3 r=c*sh*uLc+a*uAmb+env*uAmb*1.6; float z=r.r+r.g+r.b; o=vec4(z>=0.&&z<1e4?r:a*.6,1.); }`;
const VS_FULL = HEAD + `out vec2 v; void main(){ v=vec2(gl_VertexID&1,gl_VertexID>>1)*2.; gl_Position=vec4(v*2.-1.,0.,1.); }`;
const FS_COPY = HEAD + `in vec2 v; uniform sampler2D uT; uniform float uW; out vec4 o; void main(){ o=texelFetch(uT,ivec2(gl_FragCoord.xy),0)*uW; }`;
// the soft shadow that the shirts throw on the wall behind them, drawn small and spread out
const FS_WALL =
  HEAD +
  `in vec2 v; uniform sampler2DShadow uShadow; uniform mat4 uSM; uniform vec4 uView; uniform vec3 uSpan; uniform float uFar, uW, uTurn; out vec4 o;
void main(){ vec3 p=vec3(uView.xy+(v*2.-1.)*uView.zw,-uFar), q=(uSM*vec4(p,1.)).xyz*.5+.5; vec2 m=.5/uSpan.xy; float s=0.;
  for(int i=0;i<16;i++){ float r=sqrt((float(i)+uTurn)/16.)*.055, a=(float(i)+uTurn*37.)*2.39996; s+=texture(uShadow,vec3(q.xy+vec2(cos(a),sin(a))*r*m,q.z-.02/uSpan.z)); }
  o=vec4(s/16.*uW,0.,0.,1.); }`;
const FS_OUT =
  HEAD +
  `in vec2 v; uniform sampler2D uT, uWords, uWall; uniform float uW, uFlip, uShade; uniform vec2 uSize; uniform vec3 uBg; uniform vec4 uInk; out vec4 o;
vec3 enc(vec3 c){ return mix(c*12.92,1.055*pow(max(c,1e-5),vec3(1./2.4))-.055,step(.0031308,c)); } vec3 dec(vec3 c){ return mix(c/12.92,pow((c+.055)/1.055,vec3(2.4)),step(.04045,c)); }
float h(vec2 p){ return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453); }
void main(){ vec2 q=v; if(uFlip>.5) q.y=1.-q.y; vec4 t=texelFetch(uT,ivec2(q*uSize),0)*uW;
  vec2 c=q-vec2(.42,.60); float fall=1.03-.16*dot(c,c); vec3 bg=uBg*fall; float w0=0.; for(int i=0;i<12;i++){ float r=sqrt((float(i)+.5)/12.)*.020, a=float(i)*2.39996+h(gl_FragCoord.xy)*6.2832; w0+=texture(uWall,q+vec2(cos(a)*uSize.y/uSize.x,sin(a))*r).r; } float ws=mix(1.,min(w0/12.,1.),uShade);
  if(uInk.a>0.){ float k=texture(uWords,vec2(q.x,1.-q.y)).a*uInk.a; bg=dec(mix(enc(bg),enc(uInk.rgb*fall),k)); }          // the words are on the wall, behind everything; opacity works the way it does in a design tool
  bg*=mix(vec3(ws),vec3(ws,pow(ws,1.02),pow(ws,.96)),.6);
  vec3 s=t.rgb; s*=1.05; s=mix(s,1.-exp(-(s-.80)/.20)*.20,step(.80,s));          // shoulder: highlights ease off
  vec3 col=s+bg*(1.-t.a); col=mix(col*12.92,1.055*pow(max(col,1e-5),vec3(1./2.4))-.055,step(.0031308,col));
  o=vec4(col+(h(gl_FragCoord.xy)-.5)/255.,1.); }`;

const mul = (a, b) => {
  const o = new Float32Array(16);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) o[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k];
  return o;
};
export const lin = (hex) =>
  [1, 3, 5].map((i) => {
    const v = parseInt(hex.slice(i, i + 2), 16) / 255;
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
// The shirt colour as given. Very dark colours are lifted by a hair, so that folds still show; very light ones leave room for light.
// The light in the room is strong, so coloured and dark cloth is dyed a little deeper than the colour that was picked: lit, it then looks like that colour. White and cream stay as they are.
export const deep = (c) => {
  const l = Math.max(0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2], 0.72 * Math.max(...c)),
    u = Math.max(0, Math.min(1, (l - 0.36) / 0.26));
  return 1 - u * u * (3 - 2 * u);
};
export const dye = (hex) => {
  const c = lin(hex),
    m = Math.max(...c, 1e-4),
    f = 0.002 * (1 - m) ** 5;
  const k = Math.min(1, 0.9 / m) * (1 - 0.13 * deep(c));
  return c.map((v) => v * k + f * (0.15 + (0.85 * v) / m));
};

export class Renderer {
  constructor(gl, hard, fabric, opt = {}) {
    this.gl = gl;
    if (!gl.getExtension('EXT_color_buffer_float') && !gl.getExtension('EXT_color_buffer_half_float'))
      throw new Error('This browser cannot draw the shirts (no float buffers).');
    this.f32 = !!gl.getExtension('EXT_float_blend');
    this.aniso = gl.getExtension('EXT_texture_filter_anisotropic');
    const prog = (v, f) => {
      const p = gl.createProgram();
      for (const [t, s] of [
        [gl.VERTEX_SHADER, v],
        [gl.FRAGMENT_SHADER, f],
      ]) {
        const q = gl.createShader(t);
        gl.shaderSource(q, s);
        gl.compileShader(q);
        if (!gl.getShaderParameter(q, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(q));
        gl.attachShader(p, q);
      }
      gl.linkProgram(p);
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
      const u = {};
      const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
      for (let i = 0; i < n; i++) {
        const a = gl.getActiveUniform(p, i);
        u[a.name] = gl.getUniformLocation(p, a.name);
      }
      return { p, u };
    };
    this.pc = prog(VS_CLOTH, FS_CLOTH);
    this.pcd = prog(VS_CLOTH, FS_NONE);
    this.ph = prog(VS_HARD, FS_HARD);
    this.phd = prog(VS_HARD, FS_NONE);
    this.pa = prog(VS_FULL, FS_COPY);
    this.po = prog(VS_FULL, FS_OUT);
    this.pw = prog(VS_FULL, FS_WALL);
    this.empty = gl.createVertexArray();
    this.fine = this.tile(fabric.fine, fabric.size);
    this.mid = this.tile(fabric.mid, fabric.size);
    this.grain = this.tile(fabric.grain.data, fabric.grain.size);
    this.raw = gl.createSampler();
    for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.samplerParameteri(this.raw, k, gl.NEAREST); // reads the shadow map as plain distances
    this.blank = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.blank);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    this.hanger = this.hardMesh(hard.hanger);
    this.rail = this.hardMesh(hard.rail);
    this.setShadow(opt.shadow || 2048);
  }
  tile(data, s) {
    const gl = this.gl,
      t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, s, s, 0, gl.RGBA, gl.UNSIGNED_BYTE, data);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    if (this.aniso) gl.texParameterf(gl.TEXTURE_2D, this.aniso.TEXTURE_MAX_ANISOTROPY_EXT, 8);
    return t;
  }
  // art: anything texImage2D takes, or {data,width,height} with straight alpha already multiplied in
  artTexture(src) {
    const gl = this.gl,
      t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    if (src.data && src.data.length) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, src.width, src.height, 0, gl.RGBA, gl.UNSIGNED_BYTE, src.data);
    else {
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    }
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    if (this.aniso) gl.texParameterf(gl.TEXTURE_2D, this.aniso.TEXTURE_MAX_ANISOTROPY_EXT, 8);
    return t;
  }
  hardMesh(m) {
    const gl = this.gl,
      va = gl.createVertexArray();
    gl.bindVertexArray(va);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, m.v, gl.STATIC_DRAW);
    [
      [0, 3, 0],
      [1, 3, 12],
      [2, 1, 24],
    ].forEach(([l, s, o]) => {
      gl.enableVertexAttribArray(l);
      gl.vertexAttribPointer(l, s, gl.FLOAT, false, 28, o);
    });
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, m.i, gl.STATIC_DRAW);
    gl.bindVertexArray(null);
    return { va, n: m.i.length };
  }
  // a kind of shirt (its cut); a body is one shirt's current shape
  shirtMesh(skin, shirt) {
    const gl = this.gl,
      va = gl.createVertexArray();
    gl.bindVertexArray(va);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, skin.attr, gl.STATIC_DRAW);
    [
      [0, 3, 0],
      [1, 4, 12],
    ].forEach(([l, s, o]) => {
      gl.enableVertexAttribArray(l);
      gl.vertexAttribPointer(l, s, gl.FLOAT, false, 28, o);
    });
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, skin.index, gl.STATIC_DRAW);
    gl.bindVertexArray(null);
    const C = shirt.cut,
      tilt = Math.asin((C.sleeveTop - C.sleeveUnder) / C.armhole);
    return {
      va,
      n: skin.index.length,
      outer: skin.ptri.length,
      rows: rowsFor(skin.N),
      cut: [C.half, C.length, C.neckHalf, Math.tan((C.slope * Math.PI) / 180)],
      sl: [C.armhole, C.sleeveTop, Math.tan(tilt), Math.cos(tilt)],
      nf: C.frontDrop,
      nb: C.backDrop,
    };
  }
  body(mesh) {
    const gl = this.gl,
      t = gl.createTexture(),
      rows = mesh.rows * 4;
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA32F, TEX_W, rows);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    return { t, data: new Float32Array(TEX_W * rows * 4), rows };
  }
  upload(b) {
    const gl = this.gl;
    gl.bindTexture(gl.TEXTURE_2D, b.t);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, TEX_W, b.rows, gl.RGBA, gl.FLOAT, b.data);
  }
  setShadow(s) {
    const gl = this.gl;
    this.ss = s;
    this.st = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.st);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, s, s);
    for (const [k, v] of [
      [gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE],
      [gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL],
      [gl.TEXTURE_MIN_FILTER, gl.LINEAR],
      [gl.TEXTURE_MAG_FILTER, gl.LINEAR],
      [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE],
      [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE],
    ])
      gl.texParameteri(gl.TEXTURE_2D, k, v);
    this.sf = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.sf);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, this.st, 0);
    gl.drawBuffers([gl.NONE]);
    gl.readBuffer(gl.NONE);
  }
  // words: a canvas with the words on it, or null
  setWords(c) {
    const gl = this.gl;
    if (this.words) gl.deleteTexture(this.words);
    this.words = c ? this.artTexture(c) : null;
  }
  size(w, h) {
    if (this.w === w && this.h === h) return;
    const gl = this.gl;
    this.w = w;
    this.h = h;
    for (const o of [this.one, this.acc])
      if (o) {
        gl.deleteTexture(o.t);
        gl.deleteFramebuffer(o.b);
      }
    if (this.dr) gl.deleteRenderbuffer(this.dr);
    const mk = (f) => {
      const t = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texStorage2D(gl.TEXTURE_2D, 1, f, w, h);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      const b = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, b);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
      return { t, b };
    };
    this.one = mk(gl.RGBA16F);
    const d = (this.dr = gl.createRenderbuffer());
    gl.bindRenderbuffer(gl.RENDERBUFFER, d);
    gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, w, h);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, d);
    this.acc = mk(this.f32 ? gl.RGBA32F : gl.RGBA16F);
    if (this.wall) {
      gl.deleteTexture(this.wall.t);
      gl.deleteFramebuffer(this.wall.b);
    }
    const ww = Math.max(16, Math.round(w / 5)),
      wh = Math.max(16, Math.round(h / 5)),
      t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA16F, ww, wh);
    for (const [k, v] of [
      [gl.TEXTURE_MIN_FILTER, gl.LINEAR],
      [gl.TEXTURE_MAG_FILTER, gl.LINEAR],
      [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE],
      [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE],
    ])
      gl.texParameteri(gl.TEXTURE_2D, k, v);
    const b = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, b);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
    this.wall = { t, b, w: ww, h: wh };
  }

  // the light: a big soft window up and to the left, plus an even white room. Each pass draws one direction of it.
  static lights(n, opt = {}) {
    const out = [],
      hal = (i, b) => {
        let f = 1,
          r = 0;
        while (i > 0) {
          f /= b;
          r += f * (i % b);
          i = Math.floor(i / b);
        }
        return r;
      };
    const nk = Math.max(1, Math.round(n * 0.42));
    const K = opt.key || [-0.2, 0.66, 0.8],
      kl = Math.hypot(...K),
      k = K.map((v) => v / kl),
      up = [0, 1, 0],
      sx = [k[2], 0, -k[0]],
      sl = Math.hypot(...sx),
      X = sx.map((v) => v / sl),
      Y = [k[1] * X[2] - k[2] * X[1], k[2] * X[0] - k[0] * X[2], k[0] * X[1] - k[1] * X[0]];
    for (let i = 0; i < nk; i++) {
      const r = Math.sqrt((i + 0.5) / nk) * 0.55,
        a = i * 2.39996;
      const d = k.map((v, j) => v + (X[j] * Math.cos(a) + Y[j] * Math.sin(a)) * r),
        l = Math.hypot(...d);
      out.push({ d: d.map((v) => v / l), c: [1.015, 1.0, 0.985].map((v) => (v * (opt.power || 0.88)) / nk) });
    }
    const nd = n - nk;
    for (let i = 0; i < nd; i++) {
      const u = (i + 0.5) / nd,
        a = 2 * Math.PI * hal(i + 1, 2),
        z = 1 - 1.55 * u,
        r = Math.sqrt(Math.max(0, 1 - z * z));
      const d = [r * Math.cos(a), 0, r * Math.sin(a)];
      d[1] = z;
      const w = 0.55 + 0.75 * Math.max(0, d[1]) + 0.35 * Math.max(0, d[2]);
      out.push({ d, c: [1.0, 0.99, 1.0].map((v) => (v * w * 0.78) / nd) });
    }
    // mix the order, so that the moments of a motion blur do not each get their own light
    const m = out.length,
      ord = out.map((_, i) => i).sort((a, b) => hal(a + 1, 3) - hal(b + 1, 3));
    return ord.map((i) => out[i]).slice(0, m);
  }

  // scene: { items:[{mesh, body, off, hanger:[pose0,pose1], look}], rails:[y], view:{w (metres across), cx, cy, dist}, bg, wood }
  draw(scene, opt) {
    const gl = this.gl,
      { width: w, height: h, samples: N = 32, blur = 1 } = opt;
    this.size(w, h);
    const Ls = this.cacheN === N ? this.cacheL : ((this.cacheN = N), (this.cacheL = Renderer.lights(N, this.light)));
    const v = scene.view,
      asp = w / h,
      H2 = v.w / asp / 2,
      W2 = v.w / 2,
      D = v.dist,
      near = D - 1.5,
      far = D + 1.5,
      k = near / D;
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.acc.b);
    gl.viewport(0, 0, w, h);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.wall.b);
    gl.clear(gl.COLOR_BUFFER_BIT);
    const FAR = 0.3,
      shade = scene.shade ?? 0.55,
      onWall = Ls.map((l) => Math.max(l.d[2], 0) * l.c[1]),
      allWall = onWall.reduce((a, b) => a + b, 0);
    const bg = lin(scene.bg),
      bounce = 0.085,
      eye = [v.cx, v.cy, D];
    const hal = (i, b) => {
      let f = 1,
        r = 0;
      while (i > 0) {
        f /= b;
        r += f * (i % b);
        i = Math.floor(i / b);
      }
      return r;
    };
    for (let s = 0; s < N; s++) {
      const L = Ls[s],
        mix = (blur * (s + 0.5)) / N;
      // shadow map: a box around everything in view, seen from the light
      const d = L.d,
        up = Math.abs(d[1]) > 0.95 ? [0, 0, 1] : [0, 1, 0];
      let X = [up[1] * d[2] - up[2] * d[1], up[2] * d[0] - up[0] * d[2], up[0] * d[1] - up[1] * d[0]];
      const xl = Math.hypot(...X);
      X = X.map((q) => q / xl);
      const Y = [d[1] * X[2] - d[2] * X[1], d[2] * X[0] - d[0] * X[2], d[0] * X[1] - d[1] * X[0]];
      const bx = W2 + 0.35,
        by = H2 + 0.12,
        bz = 0.45,
        ext = (A) => Math.abs(A[0]) * bx + Math.abs(A[1]) * by + Math.abs(A[2]) * bz,
        ex = ext(X),
        ey = ext(Y),
        ez = ext(d),
        c = [v.cx, v.cy, 0],
        dt = (A) => A[0] * c[0] + A[1] * c[1] + A[2] * c[2];
      const SM = new Float32Array([
        X[0] / ex,
        Y[0] / ey,
        -d[0] / ez,
        0,
        X[1] / ex,
        Y[1] / ey,
        -d[1] / ez,
        0,
        X[2] / ex,
        Y[2] / ey,
        -d[2] / ez,
        0,
        -dt(X) / ex,
        -dt(Y) / ey,
        dt(d) / ez,
        1,
      ]);
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.sf);
      gl.viewport(0, 0, this.ss, this.ss);
      gl.enable(gl.DEPTH_TEST);
      gl.depthFunc(gl.LESS);
      gl.clear(gl.DEPTH_BUFFER_BIT);
      gl.disable(gl.BLEND);
      gl.disable(gl.CULL_FACE);
      gl.enable(gl.POLYGON_OFFSET_FILL);
      gl.polygonOffset(1.2, 2);
      this.pass(scene, SM, mix, true);
      gl.disable(gl.POLYGON_OFFSET_FILL);
      if (shade > 0 && onWall[s] > 0) {
        const u = this.pw.u,
          z = (D + FAR) / D;
        gl.bindFramebuffer(gl.FRAMEBUFFER, this.wall.b);
        gl.viewport(0, 0, this.wall.w, this.wall.h);
        gl.disable(gl.DEPTH_TEST);
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.ONE, gl.ONE);
        gl.useProgram(this.pw.p);
        gl.activeTexture(gl.TEXTURE1);
        gl.bindTexture(gl.TEXTURE_2D, this.st);
        gl.uniform1i(u.uShadow, 1);
        gl.uniformMatrix4fv(u.uSM, false, SM);
        gl.uniform4f(u.uView, v.cx, v.cy, W2 * z, H2 * z);
        gl.uniform3f(u.uSpan, ex, ey, ez);
        gl.uniform1f(u.uFar, FAR);
        gl.uniform1f(u.uW, onWall[s] / allWall);
        gl.uniform1f(u.uTurn, (s * 0.618034 + 0.5) % 1);
        gl.bindVertexArray(this.empty);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        gl.disable(gl.BLEND);
        gl.enable(gl.DEPTH_TEST);
      }
      // camera, nudged by a fraction of a pixel each pass for clean edges
      const jx = (((hal(s + 1, 2) - 0.5) * 2) / w) * 1.25,
        jy = (((hal(s + 1, 3) - 0.5) * 2) / h) * 1.25;
      const P = new Float32Array([
        near / (W2 * k),
        0,
        0,
        0,
        0,
        near / (H2 * k),
        0,
        0,
        jx,
        jy,
        -(far + near) / (far - near),
        -1,
        0,
        0,
        (-2 * far * near) / (far - near),
        0,
      ]);
      const VP = mul(P, new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, -v.cx, -v.cy, -D, 1]));
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.one.b);
      gl.viewport(0, 0, w, h);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      const a = s * 1.7;
      gl.enable(gl.CULL_FACE);
      gl.cullFace(gl.BACK);
      gl.frontFace(gl.CCW);
      this.pass(scene, VP, mix, false, {
        SM,
        span: [ex, ey, ez],
        d,
        c: L.c.map((q) => q * N),
        eye,
        amb: bg.map((q) => q * bounce * 1.6),
        rot: [Math.cos(a), Math.sin(a)],
      });
      gl.disable(gl.CULL_FACE);
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.acc.b);
      gl.disable(gl.DEPTH_TEST);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE);
      gl.useProgram(this.pa.p);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, this.one.t);
      gl.uniform1i(this.pa.u.uT, 0);
      gl.uniform1f(this.pa.u.uW, 1 / N);
      gl.bindVertexArray(this.empty);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.disable(gl.BLEND);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, opt.target || null);
    gl.viewport(0, 0, opt.outW || w, opt.outH || h);
    gl.useProgram(this.po.p);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.acc.t);
    gl.uniform1i(this.po.u.uT, 0);
    gl.uniform1f(this.po.u.uW, 1);
    gl.uniform1f(this.po.u.uFlip, opt.flip ? 1 : 0);
    gl.uniform2f(this.po.u.uSize, w, h);
    gl.uniform3fv(this.po.u.uBg, bg);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.words || this.blank);
    gl.uniform1i(this.po.u.uWords, 1);
    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, this.wall.t);
    gl.uniform1i(this.po.u.uWall, 2);
    gl.uniform1f(this.po.u.uShade, shade);
    gl.uniform4fv(this.po.u.uInk, this.words && scene.ink ? scene.ink : [0, 0, 0, 0]);
    gl.bindVertexArray(this.empty);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindVertexArray(null);
  }
  pass(scene, VP, mix, depth, L) {
    const gl = this.gl,
      C = depth ? this.pcd : this.pc,
      tex = (u, t, i, loc) => {
        gl.activeTexture(gl.TEXTURE0 + i);
        gl.bindTexture(gl.TEXTURE_2D, t);
        gl.uniform1i(loc, i);
      };
    const light = (u) => {
      tex(0, this.st, 1, u.uShadow);
      gl.uniformMatrix4fv(u.uSM, false, L.SM);
      gl.uniform3fv(u.uL, L.d);
      gl.uniform3fv(u.uLc, L.c);
      gl.uniform3fv(u.uEye, L.eye);
      gl.uniform3fv(u.uAmb, L.amb);
      gl.uniform1f(u.uTexel, 1 / this.ss);
      gl.uniform2fv(u.uRot, L.rot);
    };
    gl.useProgram(C.p);
    gl.uniformMatrix4fv(C.u.uVP, false, VP);
    gl.uniform1f(C.u.uThick, 0.0009);
    gl.uniform1f(C.u.uDepthPass, depth ? 1 : 0);
    gl.uniform1f(C.u.uMix, mix);
    if (!depth) {
      light(C.u);
      tex(0, this.fine, 2, C.u.uFine);
      tex(0, this.mid, 3, C.u.uMid);
      tex(0, this.grain, 6, C.u.uGrain);
      gl.uniform3fv(C.u.uSpan, L.span);
      tex(0, this.st, 7, C.u.uDepth);
      gl.bindSampler(7, this.raw);
    }
    for (const it of scene.items) {
      const m = it.mesh,
        u = C.u;
      tex(0, it.body.t, 0, u.uPos);
      gl.uniform1f(u.uRows, m.rows);
      gl.uniform3fv(u.uOff, it.off);
      gl.uniform4fv(u.uCut, m.cut);
      if (!depth) {
        const k = it.look;
        gl.uniform3fv(u.uCol, k.col);
        gl.uniform3fv(u.uWashCol, k.washCol || k.col);
        gl.uniform1f(u.uWash, k.wash || 0);
        gl.uniform1f(u.uDeep, 1 - 0.45 * deep(k.col));
        gl.uniform2fv(u.uBare, k.bare || [0, 0]);
        gl.uniform1f(u.uSeed, k.seed || 0);
        gl.uniform4fv(u.uSl, m.sl);
        gl.uniform1f(u.uNeckF, m.nf);
        gl.uniform1f(u.uNeckB, m.nb);
        gl.uniform3fv(u.uFab, k.fab || [0.3, 0.17, 0.1]);
        tex(0, k.front ? k.front.t : this.blank, 4, u.uFront);
        tex(0, k.back ? k.back.t : this.blank, 5, u.uBack);
        tex(0, k.sleeves ? k.sleeves.t : this.blank, 8, u.uSleeves);
        gl.uniform1f(u.uHasS, k.sleeves ? 1 : 0);
        gl.uniform3fv(u.uRectS, SLEEVE);
        gl.uniform1f(u.uHasF, k.front ? 1 : 0);
        gl.uniform1f(u.uHasB, k.back ? 1 : 0);
        gl.uniform4fv(u.uRectF, k.front ? k.front.rect : [0, 0, 1, 1]);
        gl.uniform4fv(u.uRectB, k.back ? k.back.rect : [0, 0, 1, 1]);
      }
      gl.bindVertexArray(m.va);
      gl.drawElements(gl.TRIANGLES, depth ? m.outer : m.n, gl.UNSIGNED_INT, 0);
    }
    const Hd = depth ? this.phd : this.ph;
    gl.useProgram(Hd.p);
    gl.uniformMatrix4fv(Hd.u.uVP, false, VP);
    if (!depth) {
      light(Hd.u);
      gl.uniform3fv(Hd.u.uWood, scene.wood || [0.028, 0.026, 0.026]);
    }
    gl.disable(gl.CULL_FACE);
    gl.bindVertexArray(this.rail.va);
    for (const y of scene.rails) {
      gl.uniformMatrix4fv(Hd.u.uModel, false, new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, scene.view.cx, y, 0, 1]));
      gl.drawElements(gl.TRIANGLES, this.rail.n, gl.UNSIGNED_INT, 0);
    }
    gl.bindVertexArray(this.hanger.va);
    for (const it of scene.items) {
      const [A, B] = it.hanger,
        q = {};
      for (const f of ['x', 'y', 'z', 'yaw', 'roll']) q[f] = (A[f] || 0) * (1 - mix) + (B[f] || 0) * mix;
      const F = frameOf(q);
      gl.uniformMatrix4fv(Hd.u.uModel, false, new Float32Array([...F.X, 0, ...F.Y, 0, ...F.Z, 0, ...F.o, 1]));
      gl.drawElements(gl.TRIANGLES, this.hanger.n, gl.UNSIGNED_INT, 0);
    }
    gl.bindVertexArray(null);
  }
}
