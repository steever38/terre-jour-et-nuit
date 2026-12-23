// Données en direct : seulement sur le site GitHub Pages (un artefact ne peut pas joindre d'autres sites).
// Une tâche du dépôt les refabrique quatre fois par jour sur la branche « donnees ».
const DIRECT=(()=>{ const on=/\.github\.io$/.test(location.hostname), base='https://raw.githubusercontent.com/steever38/terre-jour-et-nuit/donnees/';
  let p=null,q=null,qt=0; const J=u=>fetch(u).then(r=>{if(!r.ok)throw Error(u);return r.json()});
  return { on, base, idx:()=>on?(p||=J(base+'donnees.json').catch(()=>null)):Promise.resolve(null),
    // séismes de magnitude 2,5 et plus des 7 derniers jours, USGS
    async quakes(){ if(!on||Date.now()-qt<6e5)return q; qt=Date.now(); try{ const d=await J('https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/2.5_week.geojson');
      q=d.features.filter(f=>f.properties.type==='earthquake'&&f.properties.mag!=null).map(f=>{const [lo,la,z]=f.geometry.coordinates;return {t:f.properties.time,m:f.properties.mag,la,lo,z:Math.max(0,z||0)};}).sort((a,b)=>b.m-a.m); }catch(e){qt=Date.now()-54e4;} return q; } };
})();
// Animations par-dessus le globe : vents, courants, avions, aurores, éclairs.
const RIB=`
bool hid(vec3 p){ vec3 d=p-ro; float t=-dot(ro,d)/dot(d,d); return t>0.&&t<1.&&length(ro+d*t)<.9995; }
vec2 scr(vec3 p){ vec3 v=p-ro; return ctr+vec2(dot(v,cR),dot(v,cU))/dot(v,cF)*foc; }
void ribbon(vec3 A,vec3 B,int k,float wa,float wb){ vec2 a=scr(A),b=scr(B),d=b-a; float l=length(d); d=l>.01?d/l:vec2(1,0);
  bool e=(k==1||k==2||k==4); float s=(k==0||k==1||k==4)?1.:-1.; vec2 p=(e?b:a)+vec2(-d.y,d.x)*s*(e?wb:wa); sd=s; gl_Position=vec4(p/res*2.-1.,0.,1.); }`;
const VS_FLOW=`#version 300 es
precision highp float; precision highp sampler2D; layout(location=0) in float fade; ${CAM}
uniform sampler2D tP; uniform int head,K; uniform float px,frac; uniform vec3 ramp[8]; uniform float gain; out vec4 c; out float sd; ${RIB}
void main(){ int j=gl_VertexID/6,k=gl_VertexID%6; vec4 A=texelFetch(tP,ivec2(gl_InstanceID,(head-j+K)%K),0),B=texelFetch(tP,ivec2(gl_InstanceID,(head-j-1+K)%K),0);
  if(floor(A.w)!=floor(B.w)||fade<=0.||dot(A.xyz,ro)<1.||dot(B.xyz,ro)<1.){gl_Position=vec4(2.,2.,2.,1.);return;}
  float a0=1.-(float(j)+frac*float(j>0))/float(K),a1=1.-(float(j)+frac+1.)/float(K); bool e=(k==1||k==2||k==4); float a=max(e?a1:a0,0.); float s=fract(A.w)*7.;
  vec3 q=mix(ramp[int(s)],ramp[min(int(s)+1,7)],fract(s)); float lim=smoothstep(0.,.12,dot(A.xyz,ro)-1.);
  ribbon(A.xyz*1.002,B.xyz*1.002,k,px*(.35+.65*max(a0,0.)),px*(.35+.65*max(a1,0.))); c=vec4(q,pow(a,1.4)*fade*lim*gain); }`;
const FS_RIB=`#version 300 es
precision mediump float; in vec4 c; in float sd; out vec4 o;
void main(){ float a=c.a*smoothstep(1.,.35,abs(sd)); o=vec4(c.rgb*a,a*.85); }`;
const VS_PLANE=`#version 300 es
precision highp float; layout(location=0) in vec3 a; layout(location=1) in vec3 b; layout(location=2) in vec2 h; ${CAM}
uniform float t,px,len; out vec4 c; out float sd; ${RIB}
vec3 at(float f,float w){ f=clamp(f,0.,1.); return normalize(a*sin((1.-f)*w)+b*sin(f*w))*(1.002+.035*w*f*(1.-f)); }
void main(){ int j=gl_VertexID/6,k=gl_VertexID%6; float w=acos(clamp(dot(a,b),-1.,1.)),f=fract(t*h.y+h.x)*1.06,L=len/w/8.;
  vec3 A=at(f-float(j)*L,w),B=at(f-float(j+1)*L,w); if(hid(A)||hid(B)||f-float(j)*L>1.||f<.001||f-float(j)*L<0.){gl_Position=vec4(2.,2.,2.,1.);return;}
  bool e=(k==1||k==2||k==4); float q=1.-float(j+(e?1:0))/8.; ribbon(A,B,k,j==0?px*2.4:px*1.1,px*1.); c=vec4(mix(vec3(.15,.75,1.),vec3(.92,1.,1.),q*q),q); }`;
const VS_AUR=`#version 300 es
precision highp float; ${CAM} uniform vec3 sun; uniform float t; out vec3 v; out float k; ${RIB.replace(/void ribbon[\s\S]*$/,'')}
void main(){ int q=gl_VertexID/6,m=gl_VertexID%6; int S=420,sg=q%S,l=q/S; int lay=l%4; float pole=l<4?1.:-1.; float up=(m==1||m==2||m==4)?1.:0.,sx=(m==2||m==4||m==5)?1.:0.;
  float f=6.2831853*(float(sg)+sx)/float(S); vec3 M=vec3(.0481,-.1544,.9868)*pole; vec3 X=normalize(-sun-M*dot(-sun,M)),Y=cross(M,X);
  float L=float(lay); float co=16.5+3.5*cos(f)+1.1*sin(5.*f+t*.21+L)+.7*sin(13.*f-t*.33+L*2.)+.25*sin(41.*f+t*.8)+(L-1.)*1.6; float r=1.016;
  if(lay==3){ co=16.5+3.5*cos(f)+(up-.5)*11.; r=1.012; } else r+=up*(.026+.014*sin(7.*f+t*.4+L));
  co=radians(co); vec3 p=(M*cos(co)+(X*cos(f)+Y*sin(f))*sin(co)); k=smoothstep(-.02,-.24,dot(p,sun))*(.45+.55*smoothstep(-.6,.8,cos(f))); p*=r; if(hid(p))k=0.;
  v=vec3(f,up,L); gl_Position=proj(p-ro); }`;
const FS_AUR=`#version 300 es
precision highp float; in vec3 v; in float k; uniform float t; out vec4 o;
float h(float x){return fract(sin(x*91.7)*4375.85);} float n(float x){float i=floor(x),f=fract(x);f=f*f*(3.-2.*f);return mix(h(i),h(i+1.),f);}
// bruit qui se referme sans couture après un tour complet
float w(float f,float k,float o){ return mix(n(f*k+o),n((f-6.2831853)*k+o),smoothstep(5.4,6.2831853,f)); }
void main(){ float f=v.x,u=v.y; float big=smoothstep(.25,.85,w(f,5.,t*.12+v.z*7.)*.6+w(f,14.,40.-t*.2)*.4); vec3 c;
  if(v.z>2.5){ float g=exp(-pow((u-.5)*4.2,2.)); c=vec3(.05,.6,.30)*g*.38*(.4+big); }
  else { float ray=.35+.65*w(f,150.,t*1.1)*w(f,57.,v.z*3.-t*.7)*1.8; float a=smoothstep(0.,.08,u)*pow(1.-u,1.6); c=mix(vec3(.10,1.,.45),vec3(.75,.18,.85),smoothstep(.25,.9,u))*a*ray*big*2.; }
  o=vec4(c*k,0.); }`;
const VS_BOLT=`#version 300 es
precision highp float; layout(location=0) in vec4 a; ${CAM} uniform float px; out float g; out float sd;
void main(){ if(dot(a.xyz,ro)<1.003){gl_Position=vec4(2.,2.,2.,1.);return;} gl_Position=proj(a.xyz-ro); g=a.w; gl_PointSize=px*(.7+.6*fract(a.x*977.)); }`;
const FS_BOLT=`#version 300 es
precision mediump float; in float g; out vec4 o; void main(){ float r=length(gl_PointCoord-.5)*2.; float e=exp(-r*r*7.)*.75+exp(-r*r*90.)*1.4; o=vec4(vec3(.68,.74,1.)*e*g*smoothstep(1.,.6,r),0.); }`;

const hexes=a=>a.map(h=>[1,3,5].map(i=>parseInt(h.slice(i,i+2),16)/255));
const RAMP={
  wind:['#8fc7ff','#c9e8ff','#ffffff','#fff0a8','#ffc25c','#ff8248','#ff4668','#d24bff'],
  cur:['#1c86b8','#22b3cf','#35d9d6','#6df0dc','#aafbe6','#d8fff2','#ffffff','#ffffff'],
  air:['#5b2a86','#3b4cc0','#3f8fe0','#6fd0d8','#c8e48a','#ffd35c','#f5803a','#b3202c'],
  sea:['#1b2a6b','#1f5fb0','#2aa0c8','#4fd0b0','#b9e07a','#ffd257','#f7823c','#c62a2f'],
  rain:['#2a6fd6','#2f97ee','#35c3f0','#4fe0b0','#c9ea5a','#ffd23e','#ff7a3a','#ff3d7a']};
const RGB={};for(const k in RAMP)RGB[k]=new Float32Array(hexes(RAMP[k]).flat());

const FX_PROGS=[[VS_FLOW,FS_RIB],[VS_PLANE,FS_RIB],[VS_AUR,FS_AUR],[VS_BOLT,FS_BOLT]];
function makeFX(gl,prog,opt,pick,tick){
  const R=Math.PI/180,P={f:prog(VS_FLOW,FS_RIB),p:prog(VS_PLANE,FS_RIB),a:prog(VS_AUR,FS_AUR),b:prog(VS_BOLT,FS_BOLT)};
  const none=gl.createVertexArray(),K=16; let meta=null,sea=null,clock=0,hrs=Math.random()*700,dens=1;
  const sets=[]; let fr=new Map();
  const mk=()=>{const t=gl.createTexture();gl.activeTexture(gl.TEXTURE9);gl.bindTexture(gl.TEXTURE_2D,t);return t;};
  const blank=mk(); gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA8,1,1,0,gl.RGBA,gl.UNSIGNED_BYTE,new Uint8Array(4)); gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);
  async function grid(url){ // données lues comme nombres : même tableau pour les particules et la carte
    const r=await fetch(url); if(!r.ok)throw Error(url); const im=await createImageBitmap(await r.blob(),{colorSpaceConversion:'none',premultiplyAlpha:'none'});
    const c=document.createElement('canvas');c.width=im.width;c.height=im.height;const x=c.getContext('2d',{willReadFrequently:true});x.drawImage(im,0,0);const d=x.getImageData(0,0,c.width,c.height).data;
    const tex=mk(); gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA8,c.width,c.height,0,gl.RGBA,gl.UNSIGNED_BYTE,new Uint8Array(d.buffer));
    for(const [k,v] of [[gl.TEXTURE_MIN_FILTER,gl.LINEAR],[gl.TEXTURE_MAG_FILTER,gl.LINEAR],[gl.TEXTURE_WRAP_S,gl.REPEAT],[gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE]])gl.texParameteri(gl.TEXTURE_2D,k,v);
    tick(); return {d,w:c.width,h:c.height,tex}; }
  const load=i=>{ if(!meta||i<0||i>=meta.n||fr.has(i))return; const o={g:null}; const F=fr; F.set(i,o); grid(meta.base+i+'.png').then(g=>{o.g=g;const c=[];for(let y=20;y<160;y++)for(let x=0;x<360;x++){const v=g.d[((181+y)*360+x)*4+1];if(v>50&&Math.random()<Math.cos((90-y)*R))c.push(y*360+x);}o.c=c;}).catch(()=>setTimeout(()=>F.delete(i),8000)); };
  let A=null,B=null,mix=0,out=0;
  function time(now){ if(!sets.length)return; { const far=m=>Math.max(0,m.t0-now,now-m.t0-(m.n-1)*m.step*36e5); let b=sets[0]; for(const m of sets)if(far(m)<=far(b)&&(m.live||far(m)<far(b)||!b.live))b=m; if(b!==meta){meta=b;fr=b.fr;} } const x=(now-meta.t0)/36e5/meta.step; out=x<-.01?-1:x>meta.n-1+.01?1:0; const c=Math.min(meta.n-1,Math.max(0,x)),i=Math.min(meta.n-2,Math.floor(c)); load(i);load(i+1);if(c-i>.5)load(i+2);
    const a=fr.get(i),b=fr.get(i+1); if(a&&a.g&&b&&b.g){A=a;B=b;mix=c-i;} else if(a&&a.g||b&&b.g){A=B=a&&a.g?a:b;mix=0;} }
  const UV=[0,0,0];
  function wind(la,lo){ if(!A){UV[2]=-1;return UV;} const x=((lo+180)%360+360)%360,y=90-la,x0=x|0,y0=Math.min(179,y|0),fx=x-x0,fy=y-y0,x1=(x0+1)%360; let u=0,v=0;
    for(const [g,m] of [[A.g.d,1-mix],[B.g.d,mix]]){ const a=(y0*360+x0)*4,b=(y0*360+x1)*4,c=a+1440,d=b+1440; for(let k=0;k<2;k++){const z=((g[a+k]*(1-fx)+g[b+k]*fx)*(1-fy)+(g[c+k]*(1-fx)+g[d+k]*fx)*fy)*m; k?v+=z:u+=z;} }
    UV[0]=u*80/255-40;UV[1]=v*80/255-40;UV[2]=Math.hypot(UV[0],UV[1]);return UV; }
  function cur(la,lo){ if(!sea){UV[2]=-1;return UV;} const i=(Math.min(719,(90-la)*4|0)*1440+(((lo+180)*4|0)%1440))*4,r=sea.d[i],g=sea.d[i+1]; if(!r){UV[2]=-1;return UV;}
    const f=q=>{const z=(q-128)/127;return Math.sign(z)*z*z*2.5}; UV[0]=f(r);UV[1]=f(g);UV[2]=Math.hypot(UV[0],UV[1]);return UV; }
  function flow(field,speed,norm,ramp,N){ // particules : positions en texture, traînées dessinées par le GPU
    N=Math.min(N,gl.getParameter(gl.MAX_TEXTURE_SIZE)); const pos=new Float32Array(N*4),age=new Float32Array(N),life=new Float32Array(N),gen=new Uint8Array(N),fade=new Float32Array(N); for(let i=0;i<N;i++){age[i]=1;life[i]=0;}
    const tex=mk(); gl.texStorage2D(gl.TEXTURE_2D,1,gl.RGBA32F,N,K); gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.NEAREST);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.NEAREST);
    const vao=gl.createVertexArray(),buf=gl.createBuffer();gl.bindVertexArray(vao);gl.bindBuffer(gl.ARRAY_BUFFER,buf);gl.bufferData(gl.ARRAY_BUFFER,N*4,gl.DYNAMIC_DRAW);gl.enableVertexAttribArray(0);gl.vertexAttribPointer(0,1,gl.FLOAT,false,0,0);gl.vertexAttribDivisor(0,1);gl.bindVertexArray(null);
    let head=0,acc=0;
    return (C,dt,cu,s,moving)=>{ const ro=C.b.ro,step=70; acc+=dt; if(acc>step){acc=acc>step*3?0:acc-step;head=(head+1)%K;}
      const k=Math.min(C.h,7)/C.foc*dt/1000, d2=Math.sqrt(ro[0]**2+ro[1]**2+ro[2]**2), rad=C.foc/Math.sqrt(d2*d2-1)*.995;
      // densité constante à l'écran : un filet pour ~330 px² de globe visible, moins si vents et courants sont affichés ensemble
      const area=Math.min(Math.PI*rad*rad,C.w*C.cy*2), n=Math.min(N,Math.round(area/330*dens*(opt.wind&&opt.cur?.6:1)));
      for(let i=0;i<n;i++){ const j=i*4; let x=pos[j],y=pos[j+1],z=pos[j+2]; age[i]+=dt; let sp=-1;
        if(age[i]<life[i]&&x*ro[0]+y*ro[1]+z*ro[2]>1){ const la=Math.asin(z)/R,lo=Math.atan2(y,x)/R,q=field(la,lo); sp=q[2];
          if(sp>=0){ const m=speed(sp)*k/(sp||1),cl=Math.max(Math.hypot(x,y),.02),u=q[0]*m,v=q[1]*m,ex=-y/cl,ey=x/cl; const X=x+ex*u-z*x/cl*v,Y=y+ey*u-z*y/cl*v,Z=z+cl*v,l=Math.hypot(X,Y,Z);x=X/l;y=Y/l;z=Z/l; } }
        if(sp<0){ age[i]=0; life[i]=0; fade[i]=0; for(let e=0;e<3;e++){ const g=pick(C.cx+(Math.random()*2-1)*Math.min(rad,C.cx+20),C.cy+(Math.random()*2-1)*Math.min(rad,C.cy+60)); if(!g)continue; const q=field(g[0],g[1]); if(q[2]<norm*.012)continue; sp=q[2]; const c=Math.cos(g[0]*R);x=c*Math.cos(g[1]*R);y=c*Math.sin(g[1]*R);z=Math.sin(g[0]*R);life[i]=1400+Math.random()*3600;gen[i]=(gen[i]+1)%200;break; } }
        else fade[i]=Math.min(1,age[i]/300,(life[i]-age[i])/500);
        pos[j]=x;pos[j+1]=y;pos[j+2]=z;pos[j+3]=gen[i]+Math.min(.995,Math.max(sp,0)/norm); }
      gl.activeTexture(gl.TEXTURE9);gl.bindTexture(gl.TEXTURE_2D,tex);gl.pixelStorei(gl.UNPACK_ALIGNMENT,4);gl.texSubImage2D(gl.TEXTURE_2D,0,0,head,N,1,gl.RGBA,gl.FLOAT,pos);
      gl.bindBuffer(gl.ARRAY_BUFFER,buf);gl.bufferSubData(gl.ARRAY_BUFFER,0,fade);
      gl.useProgram(P.f.p);const U=P.f.u;cu(U,s);gl.uniform1i(U.tP,9);gl.uniform1i(U.head,head);gl.uniform1i(U.K,K);gl.uniform1f(U.frac,Math.min(1,acc/step));gl.uniform1f(U.px,1.15*s*(C.w>700?1.1:1));gl.uniform1f(U.gain,.72);gl.uniform3fv(U['ramp[0]'],RGB[ramp]);
      gl.blendFunc(gl.ONE,gl.ONE_MINUS_SRC_ALPHA);gl.bindVertexArray(vao);gl.drawArraysInstanced(gl.TRIANGLES,0,(K-2)*6,n); }; }
  const big=innerWidth>700,F={}; let planes=null,bolts=[],boltAcc=0; const bA=new Float32Array(64*4),bV=gl.createVertexArray(),bB=gl.createBuffer();
  gl.bindVertexArray(bV);gl.bindBuffer(gl.ARRAY_BUFFER,bB);gl.bufferData(gl.ARRAY_BUFFER,bA.byteLength,gl.DYNAMIC_DRAW);gl.enableVertexAttribArray(0);gl.vertexAttribPointer(0,4,gl.FLOAT,false,0,0);gl.bindVertexArray(null);
  let ask={};
  function need(tout){ const J=u=>fetch(u).then(r=>{if(!r.ok)throw Error(u);return r.json()});
    if(!ask.m&&(opt.wind||opt.bolts||opt.bg===1||opt.bg>=3||tout)){ask.m=1;const put=(m,base,live)=>{sets.push({...m,base,live,fr:new Map()});tick();}; J('met/meta.json').then(m=>put(m,'met/',false)).catch(()=>ask.m=0); DIRECT.idx().then(d=>d&&d.meteo&&put(d.meteo,DIRECT.base+d.meteo.dir+'/',true));}
    if(!ask.s&&(opt.cur||opt.bg===2)){ask.s=1;DIRECT.idx().then(d=>d&&d.mer?grid(DIRECT.base+d.mer.f).then(g=>{g.t=d.mer.t;return g;}).catch(()=>grid('met/sea.png')):grid('met/sea.png')).then(g=>{sea=g;tick();}).catch(()=>ask.s=0);}
    if(!ask.p&&opt.planes){ask.p=1;J('routes.json').then(r=>{ const a=new Float32Array(r.length*8),v=(la,lo)=>[Math.cos(la*R)*Math.cos(lo*R),Math.cos(la*R)*Math.sin(lo*R),Math.sin(la*R)];
      r.forEach((q,i)=>{const x=v(q[0],q[1]),y=v(q[2],q[3]),w=Math.acos(Math.max(-1,Math.min(1,x[0]*y[0]+x[1]*y[1]+x[2]*y[2])));a.set([...x,...y,Math.random(),Math.round(720/(w*6371/850+.4))],i*8);});
      const va=gl.createVertexArray();gl.bindVertexArray(va);gl.bindBuffer(gl.ARRAY_BUFFER,gl.createBuffer());gl.bufferData(gl.ARRAY_BUFFER,a,gl.STATIC_DRAW);[[0,3,0],[1,3,12],[2,2,24]].forEach(([l,n,o])=>{gl.enableVertexAttribArray(l);gl.vertexAttribPointer(l,n,gl.FLOAT,false,32,o);gl.vertexAttribDivisor(l,1);});gl.bindVertexArray(null);planes={va,n:r.length}; }).catch(()=>ask.p=0);} }
  return {
    need,time,wind:(a,b)=>[...wind(a,b)],cur:(a,b)=>[...cur(a,b)],
    air:(la,lo)=>{ if(!A)return null; const x=((lo+180)%360+360)%360,y=90-la,x0=x|0,y0=Math.min(179,y|0),fx=x-x0,fy=y-y0,x1=(x0+1)%360,f=g=>(g[(y0*360+x0)*4+2]*(1-fx)+g[(y0*360+x1)*4+2]*fx)*(1-fy)+(g[(y0*360+360+x0)*4+2]*(1-fx)+g[(y0*360+360+x1)*4+2]*fx)*fy; return (f(A.g.d)*(1-mix)+f(B.g.d)*mix)/2-70; },
    // pluie en mm sur 3 h et nuages en %, au point de grille le plus proche
    ciel:(la,lo)=>{ if(!A)return null; const i=((181+Math.round(90-la))*360+Math.round(lo+540)%360)*4,g=(mix<.5?A:B).g.d; return {p:(g[i]/255)**2*60,O:(g[i+1]/255)**2*20>1.5,N:g[i+2]/2.55}; },
    water:(la,lo)=>{if(!sea)return null;const i=(Math.min(719,(90-la)*4|0)*1440+(((lo+180)*4|0)%1440))*4;return sea.d[i]?sea.d[i+2]/6.8-3:null},
    get active(){return !!(opt.wind||opt.cur||opt.planes||opt.aur||opt.bolts)}, get out(){return out}, get attend(){return !!(opt.wind||opt.bolts||opt.bg)&&(!A||[...fr.values()].some(o=>!o.g))}, get meta(){return meta}, get seaT(){return sea&&sea.t||Date.UTC(2026,11,22)}, get ready(){return !!A}, get sea(){return !!sea},
    slower(){dens=Math.max(.3,dens*.75)},
    bind(u){ const b=(i,t)=>{gl.activeTexture(gl.TEXTURE0+i);gl.bindTexture(gl.TEXTURE_2D,t);}; const m=opt.bg===2?(sea?2:0):opt.bg&&A?opt.bg:0; b(7,A?A.g.tex:blank);b(8,B?B.g.tex:blank);b(4,sea?sea.tex:blank);
      gl.uniform1i(u.bgm,m);gl.uniform1f(u.mxm,mix);gl.uniform3fv(u['ramp[0]'],RGB[['air','air','sea','rain','rain'][m]]);gl.uniform1f(u.veil,(opt.wind&&A||opt.cur&&sea)?.8:1); },
    draw(C,dt,cu,s,rate){ clock=(clock+dt/1000)%3600; hrs=(hrs+dt/1000*Math.min(1,Math.max(.05,rate/3600)))%720;
      gl.enable(gl.BLEND);
      if(opt.aur){gl.blendFunc(gl.ONE,gl.ONE);gl.useProgram(P.a.p);cu(P.a.u,s);gl.uniform3fv(P.a.u.sun,C.sun);gl.uniform1f(P.a.u.t,clock);gl.bindVertexArray(none);gl.drawArrays(gl.TRIANGLES,0,420*8*6);}
      if(opt.cur&&sea)(F.c||(F.c=flow(cur,v=>10+62*Math.sqrt(v),1.8,'cur',big?2600:900)))(C,dt,cu,s);
      if(opt.wind&&A)(F.w||(F.w=flow(wind,v=>8+4.6*v,30,'wind',big?2600:900)))(C,dt,cu,s);
      if(opt.planes&&planes){gl.blendFunc(gl.ONE,gl.ONE_MINUS_SRC_ALPHA);gl.useProgram(P.p.p);cu(P.p.u,s);gl.uniform1f(P.p.u.t,hrs/720);gl.uniform1f(P.p.u.px,1.25*s);gl.uniform1f(P.p.u.len,.1*Math.min(1,.12+C.h/4));gl.bindVertexArray(planes.va);gl.drawArraysInstanced(gl.TRIANGLES,0,48,planes.n);}
      if(opt.bolts&&A&&A.c&&A.c.length){ boltAcc+=dt; const ro=C.b.ro; while(boltAcc>45){boltAcc-=45; for(let e=0;e<(C.h<1?14:2);e++){ const i=A.c[Math.random()*A.c.length|0],la=(90-(i/360|0)+Math.random()-.5)*R,lo=(i%360-180+Math.random()-.5)*R,p=[Math.cos(la)*Math.cos(lo),Math.cos(la)*Math.sin(lo),Math.sin(la)]; if(p[0]*ro[0]+p[1]*ro[1]+p[2]*ro[2]<1.02)continue; if(bolts.length<64)bolts.push({p,t:0,l:180+Math.random()*320,n:p[0]*C.sun[0]+p[1]*C.sun[1]+p[2]*C.sun[2]}); break; } }
        bolts=bolts.filter(b=>(b.t+=dt)<b.l); bolts.forEach((b,i)=>bA.set([...b.p,(1-b.t/b.l)*(Math.random()<.35?.25:1)*(b.n<0?1:.55)],i*4));
        gl.bindBuffer(gl.ARRAY_BUFFER,bB);gl.bufferSubData(gl.ARRAY_BUFFER,0,bA);gl.blendFunc(gl.ONE,gl.ONE);gl.useProgram(P.b.p);cu(P.b.u,s);gl.uniform1f(P.b.u.px,Math.min(90,13+26/Math.max(C.h,.35))*s);gl.bindVertexArray(bV);gl.drawArrays(gl.POINTS,0,bolts.length); } }
  };
}
