// Heavy cotton jersey: how the cloth of the shirts looks.
// Everything is drawn from numbers (no photographs): the grain of the yarn, the folded rib collar, the sewn seams, the twin-needle hems and the washed finish.
export const RIB = 0.03; // how tall the collar looks, fold to seam, in metres (the band the cloth is worked out with is lower)
export const SLEEVE = [0.14, 0.055, 0.035]; // the sleeve prints' picture: metres around the arm, its top above the cuff edge, its height
export const HEM = 0.0265; // the upper of the two stitched rows, from the fold

// One tile of 24 cm: loose fibres and uneven yarn lying mostly across the shirt. R,G = bumps, B = yarn tone, A = flecks for the washed finish
export function makeGrain(S = 1024) {
  let s = 20261228;
  const r = () => (s = (s * 48271) % 2147483647) / 2147483647,
    M = S - 1;
  const strands = (n, lo, hi, spread, up, amp) => {
    const h = new Float32Array(S * S);
    for (let i = 0; i < n; i++) {
      let x = r() * S,
        y = r() * S,
        a = (r() + r() + r() - 1.5) * spread + (r() < up ? Math.PI / 2 : 0);
      const L = lo + (hi - lo) * r() * r(),
        v = (r() < 0.5 ? -1 : 1) * amp * (0.5 + r()),
        bend = (r() - 0.5) * 0.22;
      for (let k = 0; k < L; k++) {
        const e = v * Math.sin((Math.PI * (k + 0.5)) / L),
          xi = Math.floor(x),
          yi = Math.floor(y),
          u = x - xi,
          w = y - yi,
          x0 = xi & M,
          x1 = (xi + 1) & M,
          y0 = (yi & M) * S,
          y1 = ((yi + 1) & M) * S;
        h[y0 + x0] += e * (1 - u) * (1 - w);
        h[y0 + x1] += e * u * (1 - w);
        h[y1 + x0] += e * (1 - u) * w;
        h[y1 + x1] += e * u * w;
        x += Math.cos(a);
        y += Math.sin(a);
        a += bend * 0.5 + (r() - 0.5) * 0.25;
      }
    }
    return h;
  };
  const soft = (h, n) => {
    let a = h,
      b = new Float32Array(S * S);
    for (let k = 0; k < n; k++) {
      for (let y = 0; y < S; y++)
        for (let x = 0; x < S; x++) {
          const i = y * S;
          b[i + x] = (a[i + ((x - 1) & M)] + 2 * a[i + x] + a[i + ((x + 1) & M)]) / 4;
        }
      for (let y = 0; y < S; y++) {
        const u = ((y - 1) & M) * S,
          d = ((y + 1) & M) * S,
          i = y * S;
        for (let x = 0; x < S; x++) a[i + x] = (b[u + x] + 2 * b[i + x] + b[d + x]) / 4;
      }
    }
    return a;
  };
  const unit = (h) => {
    let m = 0,
      v = 0;
    for (const q of h) m += q;
    m /= h.length;
    for (const q of h) v += (q - m) ** 2;
    v = Math.sqrt(v / h.length) || 1;
    for (let i = 0; i < h.length; i++) h[i] = (h[i] - m) / v;
    return h;
  };
  const fuzz = unit(soft(strands(52000, 8, 28, 0.8, 0.16, 1), 1)),
    slub = unit(soft(strands(16000, 16, 60, 0.55, 0.16, 1), 3)),
    fleck = unit(soft(strands(12000, 6, 30, 2.4, 0.4, 1), 2));
  const o = new Uint8Array(S * S * 4),
    pack = (v) => Math.max(0, Math.min(255, Math.round(128 + 127 * v)));
  const h = new Float32Array(S * S);
  for (let i = 0; i < h.length; i++) h[i] = fuzz[i] + 1.3 * slub[i];
  for (let y = 0; y < S; y++)
    for (let x = 0; x < S; x++) {
      const i = y * S + x;
      o[4 * i] = pack((h[y * S + ((x + 1) & M)] - h[y * S + ((x - 1) & M)]) * 0.16);
      o[4 * i + 1] = pack((h[((y + 1) & M) * S + x] - h[((y - 1) & M) * S + x]) * 0.16);
      o[4 * i + 2] = pack((0.6 * fuzz[i] + 0.8 * slub[i]) * 0.28);
      o[4 * i + 3] = pack(fleck[i] * 0.3);
    }
  return { size: S, data: o };
}

// For every point of the front and back: how far it lies from the neck edge, and how far along that edge (so the ribs of the collar run on without a break).
export function neckField(shirt) {
  const C = shirt.cut,
    line = (d) =>
      Array.from({ length: 81 }, (_, i) => {
        const a = (Math.PI * i) / 80;
        return [-C.neckHalf * Math.cos(a), -d * Math.pow(Math.sin(a), d > 0.05 ? 0.92 : 0.8)];
      });
  const sides = [line(C.frontDrop), line(C.backDrop)].map((p) => {
      const at = [0];
      for (let i = 1; i < p.length; i++) at.push(at[i - 1] + Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]));
      return { p, at };
    }),
    front = sides[0].at[80];
  return (part, u, v) => {
    if (part > 1) return part === 3 ? [-v, u] : [1, 0];
    const { p, at } = sides[part];
    let best = 1e9,
      along = 0;
    for (let i = 1; i < p.length; i++) {
      const ax = p[i - 1][0],
        ay = p[i - 1][1],
        bx = p[i][0] - ax,
        by = p[i][1] - ay,
        l = bx * bx + by * by,
        t = Math.max(0, Math.min(1, ((u - ax) * bx + (v - ay) * by) / l)),
        d = Math.hypot(u - ax - bx * t, v - ay - by * t);
      if (d < best) {
        best = d;
        along = at[i - 1] + (at[i] - at[i - 1]) * t;
      }
    }
    return [best, along + part * front];
  };
}

// A washed shirt: the dye gone from the top of the cloth. Both shades come from the shirt's own colour, so a new colour keeps its wash.
// On the whole the cloth keeps the colour that was picked: the wash only moves it lighter here and darker there.
export const washed = (c, k) =>
  k > 0
    ? {
        col: c.map((v) => v * (1 - 0.26 * k)),
        wash: k,
        washCol: c.map((v) => Math.min(1, Math.pow(v, 0.87 - 0.09 * Math.min(1, Math.max(...c) / 0.5)) * 1.05)),
      }
    : { col: c };

// ---- drawing ----
// where the cloth is folded double it stands out further: collar, hems, cuffs
export const COTTON_VS = `
float plump(int part, vec2 uv, float neck, float len){ float k=part==3||part<2?smoothstep(${(RIB - 0.021 + 0.005).toFixed(4)},${(RIB - 0.021 - 0.002).toFixed(4)},neck)*.0011:0.; float h=part<2?uv.y+len:part==2?-uv.y:1.; return max(k,smoothstep(${(HEM + 0.004).toFixed(4)},${(HEM - 0.003).toFixed(4)},h)*.0005); }`;

// The shadow of a window: sharp where the cloth touches, softer the further away the thing that casts it is
export const SOFT_SHADOW = `
uniform sampler2DShadow uShadow; uniform highp sampler2D uDepth; uniform mat4 uSM; uniform vec3 uL, uLc, uEye, uAmb; uniform float uTexel; uniform vec2 uRot; uniform vec3 uSpan;
float dots(vec2 p){ return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715)))); }
float lit(vec3 p, float tilt){
  vec3 q=(uSM*vec4(p,1.)).xyz*.5+.5; vec2 m=.5/uSpan.xy; float dz=.5/uSpan.z, lean=min(tilt,2.5)*dz;                            // m: metres to map, dz: metres to depth
  float a0=dots(gl_FragCoord.xy)*6.2832+uRot.x*9., n=0., d=0.;
  for(int i=0;i<4;i++){ float r=(.35+float(i))*.0052, a=a0+float(i)*2.4; float z=texture(uDepth,q.xy+vec2(cos(a),sin(a))*r*m).r, gap=q.z-r*lean-z; if(gap>.0012*dz){ d+=gap; n+=1.; } }
  float wide=n>0.?clamp(d/n/dz*.20,.0016,.026):.0016, s=0.;
  for(int i=0;i<6;i++){ float r=sqrt((float(i)+.5)/6.)*wide, a=a0*1.7+float(i)*2.4; s+=texture(uShadow,vec3(q.xy+vec2(cos(a),sin(a))*r*m,q.z-r*lean)); }
  return s/6.; }
`;

export const COTTON_FS = `
in vec3 vP, vN; in vec2 vUV, vNk; in float vSide; flat in float vPart; flat in float vShell;
uniform sampler2D uFine, uMid, uGrain, uFront, uBack, uSleeves; uniform float uHasS; uniform vec3 uRectS; uniform vec3 uCol, uWashCol; uniform vec4 uRectF, uRectB, uCut, uSl; uniform vec3 uFab; uniform vec2 uBare; uniform float uDeep, uWash, uSeed, uNeckF, uNeckB, uHasF, uHasB;
out vec4 o;
const float RIB=${RIB.toFixed(4)}, HEM=${HEM.toFixed(4)};
float bell(float d,float w){ return exp(-d*d/(w*w)); }
float rise(float d,float h,float w){ return h/(w*1.7725)*bell(d,w); }                       // slope of a soft step, h high
float ridge(float d,float h,float w){ return -2.*d/(w*w)*h*bell(d,w); }                     // slope of a rounded cord, h high
float thread(float s,float pitch){ float a=abs(fract(s/pitch)-.5)*2.; return smoothstep(.98,.62,a); }   // 1 on the stitch, 0 in the needle hole
void main(){
  vec3 V=normalize(uEye-vP), N=vN; if(abs(vShell)>1.5){ vec3 g=normalize(cross(dFdx(vP),dFdy(vP))); if(dot(g,V)<0.) g=-g; vec3 a=normalize(vN*(vSide<0.?-1.:1.)); N=a*vSide+g*sqrt(max(1.-vSide*vSide,0.))+a*.001; }   // a folded edge is round, not cut
  N=normalize(N); vec3 G=N; vec2 uv=vUV; int part=int(vPart+.5); float inout_=vShell<0.?-1.:1.; bool rim=abs(vShell)>1.5;
  float fold=.021+vNk.x; bool rib=part==3||(part<2&&fold<RIB); float dRib=part<2?fold-RIB:1.;     // fold: down from the top edge of the collar
  // directions on the cloth: along and across the piece, or along and across the collar
  vec3 px=dFdx(vP), py=dFdy(vP); vec2 ux=dFdx(uv), uy=dFdy(uv), kx=dFdx(vNk), ky=dFdy(vNk);
  vec2 ax_=rib?vec2(kx.y,-kx.x):ux, ay_=rib?vec2(ky.y,-ky.x):uy; float det=ax_.x*ay_.y-ax_.y*ay_.x, sg=det<0.?-1.:1.;
  vec3 T=(px*ay_.y-py*ax_.y)*sg, B=(py*ax_.x-px*ay_.x)*sg; T-=N*dot(T,N); B-=N*dot(B,N); T/=max(length(T),1e-12); B/=max(length(B),1e-12);
  // which way is away from the collar, in the directions above
  vec2 off=vec2(0.,-1.); if(!rib&&part<2){ float id=det==0.?0.:1./det; vec2 g=vec2(kx.x*uy.y-ky.x*ux.y, ky.x*ux.x-kx.x*uy.x)*id; off=g/max(length(g),1e-6); }

  vec2 shift=vec2(uSeed*.37+vPart*.21, uSeed*.61+vPart*.43);
  vec4 fine=texture(uFine,uv/.048+shift), gr=texture(uGrain,uv/.24+shift,-.35), mid=texture(uMid,uv/.45+shift), dye=texture(uMid,vec2(uv.x/.34,uv.y/1.5)+shift*2.3);
  vec4 pk=texture(uMid,vec2((part==2?uv.x:uv.x+uv.y)/.30+shift.x,shift.y*3.),-2.), pk2=texture(uMid,vec2(shift.x*2.,uv.y/.30+shift.y),-2.);
  float dark=1.-smoothstep(.0,.55,max(uCol.r,max(uCol.g,uCol.b)));
  vec2 slope=(fine.rg*2.-1.)*uFab.x+(gr.rg*2.-1.)*uFab.y+(mid.rg*2.-1.)*uFab.z;
  float tone=((fine.b*2.-1.)*.05+(gr.b*2.-1.)*.17)*mix(.55,1.,dark)+(dye.b*2.-1.)*mix(.03,.11,dark)+(mid.b*2.-1.)*.03;

  float shade=1., worn=0., bright=0.;                                                       // shade: dark in the seams. worn: where washing takes the dye first
  float half_=uCut.x, len=uCut.y, neck=uCut.z, sl=uCut.w, top=-(half_-neck)*sl;
  if(rib){
    float s=vNk.y, k=fold/RIB; float r=sin(s*6.28318/.0029);
    slope=slope*vec2(.8,.8); slope.x+=r*.17; tone=tone*.8+r*.030;
    slope.y+=-rise(fold-.0004,.0016,.0022)-.10*cos(3.14159*k);                    // rolled at the top, a little plump in the middle
    slope.y+=rise(fold-RIB+.0004,.0011,.0010);                                                // and down into the seam
    shade*=1.-mix(.20,.50,dark)*bell(fold-RIB,.0012); worn+=.8*bell(fold-.0008,.0016)+.5*bell(fold-RIB+.0022,.0014);
  } else if(part<2){
    float ax=abs(uv.x), sx=uv.x<0.?-1.:1., hem=uv.y+len;
    // under the collar: the cloth comes up over the seam, then two rows of stitches
    float puck=(pk.r-.5)+(pk2.g-.5);
    slope+=off*(ridge(dRib-.0026,.00045,.0024)-ridge(dRib-.0052,.00022,.0010)+puck*.09*exp(-dRib/.006));
    float st=bell(dRib-.0052,.00055); shade*=(1.-mix(.18,.46,dark)*bell(dRib,.0011))*(1.-.16*exp(-dRib/.0045))*(1.-st*mix(.62,1.,dark)*(.12+.30*(1.-thread(vNk.y,.0029)))); worn+=.9*bell(dRib-.0026,.0018)*(.6+.8*pk.a);
    // shoulder seam
    float sh=-(uv.y+(ax-neck)*sl)*inversesqrt(1.+sl*sl), on=step(neck+.004,ax)*step(0.,dRib-.001);
    slope+=vec2(-sx*sl,-1.)*inversesqrt(1.+sl*sl)*(ridge(sh-.0022,.0003,.0022)-ridge(sh-.0062,.00015,.0009))*on; shade*=1.-on*(mix(.28,.44,dark)*bell(sh,.0009)+.14*bell(sh-.0062,.0006)*(1.6-thread(uv.x,.0029))); worn+=on*.6*bell(sh-.0022,.002);
    // armhole: the body side is folded back under itself, so it stands a little proud
    float t=(top-uv.y)/uSl.x, arm=half_-.006*(1.-abs(2.*t-1.))-ax, in_=smoothstep(-.02,.0,t)*smoothstep(1.02,1.,t);
    slope.x+=-sx*in_*(ridge(arm-.0034,.00055,.0034)+(pk2.r-.5)*.15*exp(-max(arm,0.)/.007)); shade*=1.-in_*mix(.25,.55,dark)*bell(arm,.0010); worn+=in_*bell(arm-.0030,.0026)*(.5+pk2.a);
    // side seam
    float side=half_-ax, dn=smoothstep(1.,1.03,t); slope.x+=-sx*dn*ridge(side-.0018,.0003,.0018); shade*=1.-dn*.34*bell(side,.0010); worn+=dn*.5*bell(side-.002,.002);
    // hem: folded up double and stitched with two needles
    float a=hem-HEM, b=hem-HEM+.0056, r1=thread(uv.x,.0030), r2=thread(uv.x+.0011,.0030);
    slope.y+=-rise(a-.0012,.00045,.0016)-ridge(a,.00030,.0010)-ridge(b,.00030,.0010)+rise(hem-.0006,.0013,.0017)+.06*cos(3.14159*clamp(hem/(HEM-.0056),0.,1.))*step(hem,HEM-.0056);
    slope.x+=(pk.r-.5)*.20*exp(-abs(hem-.021)/.008)+(pk.g-.5)*.10*step(hem,HEM);
    shade*=(1.-bell(a,.00065)*(.16+.34*(1.-r1)))*(1.-bell(b,.00065)*(.16+.34*(1.-r2)))*(1.-.10*bell(a-.0022,.0016)); worn+=.75*exp(-hem/.0022)+.55*bell(a+.0028,.0022)*(.5+pk.a)+.5*bell(a-.002,.0016);
  } else {
    float cuff=-uv.y; vec2 s2=vec2(abs(uv.x),uv.y+uSl.y); float cap=(s2.y-s2.x*uSl.z)*uSl.w; vec2 dc=vec2(-(uv.x<0.?-1.:1.)*uSl.z,1.)*uSl.w;
    slope+=dc*(ridge(cap,-.0004,.0016)+(pk.r-.5)*.14*exp(-max(cap,0.)/.008)); shade*=(1.-mix(.25,.55,dark)*bell(cap,.0010))*(1.-.12*exp(-max(cap,0.)/.004));
    float a=cuff-HEM, b=cuff-HEM+.0056, r1=thread(uv.x,.0030), r2=thread(uv.x+.0011,.0030);
    slope.y+=rise(a-.0012,.00045,.0016)+ridge(a,.00030,.0010)+ridge(b,.00030,.0010)-rise(cuff-.0006,.0013,.0017)-.06*cos(3.14159*clamp(cuff/(HEM-.0056),0.,1.))*step(cuff,HEM-.0056);
    slope.x+=(pk.r-.5)*.20*exp(-abs(cuff-.021)/.008);
    shade*=(1.-bell(a,.00065)*(.16+.34*(1.-r1)))*(1.-bell(b,.00065)*(.16+.34*(1.-r2)))*(1.-.10*bell(a-.0022,.0016)); worn+=.75*exp(-cuff/.0022)+.55*bell(a+.0028,.0022)*(.5+pk.a)+.4*bell(cap-.002,.002);
  }
  if(vShell<0.&&part==1){ float tp=dRib-.0065; float on=smoothstep(.0052,.0046,abs(tp)); shade=mix(shade,1.,on)*(1.-.22*bell(abs(tp)-.0050,.0007)); bright+=on*.10; slope+=off*(ridge(tp-.0050,.0003,.0010)-ridge(tp+.0050,.0003,.0010)); }      // the tape that covers the neck seam on the inside
  slope*=1.+.35*dark*step(.0001,worn); bright+=min(worn,1.)*.10*dark;               // seams stand out on dark cloth because their tops catch the light
  if(rim){ slope=vec2(0.); shade=.9; bright=0.; }                          // the cut edge itself
  N=normalize(N-(T*slope.x+B*slope.y)*inout_);

  vec3 col=uCol;
  if(uWash>0.){                                                 // mineral wash: soft fibrous clouds, lighter along every raised seam, darker down in them
    vec4 w1=texture(uMid,uv/.80+shift*1.3), w2=texture(uMid,uv.yx/.30+shift*2.), w3=texture(uGrain,uv/.44+shift*3.), w4=texture(uGrain,uv.yx/.71+shift*5.);
    float cloud=(w1.a-.5)*.16+(w2.a-.5)*.34+(w3.a-.5)*.42+(w4.a-.5)*.42; cloud*=1.+.8*smoothstep(-.1,.2,cloud);
    float w=clamp(.42+cloud*.68+min(worn,1.)*.40,0.,1.);
    col=mix(uCol,uWashCol,w*uWash); shade=mix(shade,1.-(1.-shade)*1.15,uWash); }
  col*=1.+tone; col*=shade*(1.+bright);
  float ink=0.; vec4 t=vec4(0.);
  if(vShell>0.&&part<2&&!rib){
    vec4 r=part==0?uRectF:uRectB; vec2 q=vec2((uv.x-r.x)/r.z+.5,(r.y-uv.y)/r.w); float has=part==0?uHasF:uHasB;
    if(has>.5&&q.x>0.&&q.x<1.&&q.y>0.&&q.y<1.){ vec2 gx=vec2(ux.x/r.z,-ux.y/r.w), gy=vec2(uy.x/r.z,-uy.y/r.w); t=part==0?textureGrad(uFront,q,gx,gy):textureGrad(uBack,q,gx,gy); float side=part==0?uBare.x:uBare.y; if(side>0.) t*=smoothstep(side-.003,side+.003,half_-abs(uv.x)); }
  } else if(uHasS>.5&&part==2&&vShell>0.&&!rim){              // the sleeves: half the picture each, the middle of it on the top fold, read the right way round on both
    float d=vNk.y>0.?-1.:1.; vec2 q=vec2(uv.x*d/uRectS.x+.5,(uRectS.y+uv.y)/uRectS.z);
    if(q.x>0.&&q.x<1.&&q.y>0.&&q.y<1.&&abs(vNk.y)>.99) t=textureGrad(uSleeves,vec2(q.x*.5+(d<0.?.5:0.),q.y),vec2(ux.x*d/uRectS.x*.5,ux.y/uRectS.z),vec2(uy.x*d/uRectS.x*.5,uy.y/uRectS.z)); }
  if(t.a>0.){ ink=t.a; vec3 c=t.rgb/max(t.a,1e-3);
    c=pow(c,vec3(2.2)); float mx=max(c.r,max(c.g,c.b)); c=c*.99+.005*pow(1.-mx,5.)*(.15+.85*c/max(mx,1e-3)); c*=1.+tone*1.1; c*=mix(1.,shade,.8); col=mix(col,c,ink*.99); }
  if(vShell<0.) col*=.86;                                        // inside of the cloth: no print, a touch flatter
  col=clamp(col,0.,1.);

  float nl=dot(N,uL), gl=dot(G,uL), tilt=sqrt(max(1.-gl*gl,0.))/max(abs(gl),.05);
  float sh=lit(vP+G*(gl>0.?.0026:-.0030)+uL*(rim?.0060:.0008),tilt);
  float wrap=max(0.,(nl+.12)/1.12)*step(-.05,gl);
  vec3 H=normalize(uL+V); float nv=max(dot(N,V),0.), nh=max(dot(N,H),0.);
  vec3 tint=mix(vec3(1.),col/max(max(col.r,max(col.g,col.b)),1e-3),.62);
  vec3 c=col*wrap;                                                // cotton scatters light evenly
  c+=col*.13*max(-nl,0.);                                         // a little passes through
  float fz=pow(max(1.-nv,0.),3.); c+=(col*.40+.022*tint)*fz*max(nl+.25,0.)*.7;                              // the fine down on cotton catches light at the edges
  c+=(mix(.0100,.0030,dark)*uDeep+.0040*(gr.b*2.-1.)*dark+.0035*min(worn,1.)*dark)*tint*(1.-ink*.6)*wrap*shade;                                                   // and lies over the whole face: this is why dark cotton never looks like a hole
  c+=.030*tint*pow(nh,3.)*max(nl,0.)*(.18+.82*smoothstep(0.,.12,max(col.r,max(col.g,col.b))))*(1.+ink*.25);  // broad, dull reflection; no gloss
  float am=dot(uAmb,vec3(.33));
  vec3 r=c*sh*uLc*mix(.90,.95,dark)+(col+.010*uDeep*tint*shade)*am*(1.45+.45*N.z+.25*N.y)+col*col*col*am*.9; float z=r.r+r.g+r.b; o=vec4(z>=0.&&z<1e4?r:col*.4,1.);   // never let one bad pixel through
}`;
