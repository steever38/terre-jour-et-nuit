// Lieux en 3D : relief Copernicus GLO-30 (30 m) et images Sentinel-2 (10 m), sans exagération.
// Ombres et lumière ambiante sont calculées à l'avance pour un soleil bas ; le grain le plus fin (moins de 10 m) est synthétique.
// Fichiers p/<clé>-relief.png, -large.jpg, -coeur.jpg, -ombres.jpg ; réglages dans lieux3d.js.
const RELIEF=(()=>{
  const G=1344,M=640,R=Math.PI/180;
  let D=null,LA,LO,SX,SY,CO,PK,LG,H,EN,tH,tC,tK,tN,sc=1,ok=false;
  // maillage resserré au centre (une maille ≈ 28 m autour de l'Everest)
  const VS=`#version 300 es
precision highp float; precision highp sampler2D; uniform sampler2D h; uniform mat4 m; uniform vec2 S; out vec3 p; out vec2 uv;
vec2 w(vec2 t){ t=t*2.-1.; return (t*.42+t*t*t*.58)*.5+.5; }
void main(){ int n=${M}; ivec2 i=ivec2(gl_VertexID%n,gl_VertexID/n); uv=w(vec2(i)/float(n-1)); vec2 g=uv*float(${G-1}); ivec2 a=ivec2(g),b=min(a+1,ivec2(${G-1})); vec2 f=g-vec2(a);
  float z=mix(mix(texelFetch(h,a,0).r,texelFetch(h,ivec2(b.x,a.y),0).r,f.x),mix(texelFetch(h,ivec2(a.x,b.y),0).r,texelFetch(h,b,0).r,f.x),f.y); p=vec3((uv.x-.5)*S.x,(.5-uv.y)*S.y,z); gl_Position=m*vec4(p,1.); }`;
  const SKY=`vec3 sky(vec3 d){ float z=max(d.z,0.); vec3 c=mix(vec3(.50,.60,.74),vec3(.055,.15,.40),pow(clamp(z*1.35+.02,0.,1.),.55)); float s=max(dot(d,L),0.); return c+vec3(1.,.72,.42)*(pow(s,6.)*.10+pow(s,60.)*.25); }
vec3 ton(vec3 k){ k*=.86; k=(k*(2.51*k+.03))/(k*(2.43*k+.59)+.14); return pow(clamp(k,0.,1.),vec3(1./2.2)); }`;
  const FS=`#version 300 es
precision highp float; in vec3 p; in vec2 uv; out vec4 o; uniform sampler2D c,n,k; uniform vec3 e,L; uniform vec4 C; uniform float far,px,zf;
${SKY}
float hs(ivec3 i){ uint q=uint(i.x*1597334677)^uint(i.y*-1052720019)^uint(i.z*-480486093); q=(q^(q>>15))*1597334677u; return float(q>>8)/16777216.; }
// bruit de valeur et sa pente
vec4 nd(vec3 x){ vec3 f=floor(x),w=x-f; ivec3 i=ivec3(f); vec3 u=w*w*w*(w*(w*6.-15.)+10.),du=30.*w*w*(w*(w-2.)+1.);
  float a=hs(i),b=hs(i+ivec3(1,0,0)),c0=hs(i+ivec3(0,1,0)),d=hs(i+ivec3(1,1,0)),e0=hs(i+ivec3(0,0,1)),f0=hs(i+ivec3(1,0,1)),g=hs(i+ivec3(0,1,1)),h=hs(i+ivec3(1,1,1));
  float k1=b-a,k2=c0-a,k3=e0-a,k4=a-b-c0+d,k5=a-c0-e0+g,k6=a-b-e0+f0,k7=-a+b+c0-d+e0-f0-g+h;
  return vec4(du*(vec3(k1,k2,k3)+u.yzx*vec3(k4,k5,k6)+u.zxy*vec3(k6,k4,k5)+k7*u.yzx*u.zxy),a+k1*u.x+k2*u.y+k3*u.z+k4*u.x*u.y+k5*u.y*u.z+k6*u.z*u.x+k7*u.x*u.y*u.z); }
void main(){ vec4 q=texture(n,uv); vec2 s=(q.xy*2.-1.)*1.004; vec3 N=vec3(s,sqrt(max(.02,1.-dot(s,s)))); vec3 v=p-e; float l=length(v); v/=l;
  vec2 t=(uv-C.xy)*C.zw,b=min(t,1.-t); float w=smoothstep(0.,.05,min(b.x,b.y)); vec3 a=mix(texture(c,uv).rgb,texture(k,t).rgb,w); a*=a;
  float g=dot(a,vec3(.35,.45,.2)),sn=smoothstep(.28,.55,g),ve=smoothstep(.005,.03,a.g-max(a.r,a.b)*1.04),pl=smoothstep(.004,.02,length(s)),rk=(1.-sn)*(1.-.6*ve),st=smoothstep(.93,.62,N.z);
  // grain fin, effacé dès qu'il devient plus petit qu'un pixel ; bancs de roche presque horizontaux sur les parois
  float fp=l*px; vec3 dn=vec3(0.); float va=0.,am=1.,f=9.; for(int i=0;i<4;i++){ float vis=1.-smoothstep(.22,.6,fp*f); if(vis<=0.)break; vec3 sc=vec3(f,f,f*1.35); vec4 r=nd(p*sc+float(i)*17.3); dn+=r.xyz*sc/f*am*vis; va+=(r.w-.5)*am*vis; am*=.72; f*=2.3; }
  float am2=pl*mix(.13,.5,rk)*(.35+.65*st); vec3 B=normalize(N-(dn-N*dot(dn,N))*am2); a*=1.+va*pl*mix(.07,.34,rk);
  float sh=q.a,d=max(dot(B,L),0.)*sh,bo=max(dot(N,vec3(-L.xy,L.z)*vec3(1.,1.,.4)),0.);
  vec3 K=a*(vec3(1.,.78,.54)*2.05*d+vec3(.40,.56,.90)*q.b*q.b*(.40+.24*B.z)+vec3(.9,.75,.6)*bo*.10*q.b);
  K+=sn*sh*vec3(1.,.84,.62)*pow(max(dot(B,normalize(L-v)),0.),28.)*.12;
  K+=(1.-pl)*(1.-smoothstep(.05,.12,g))*sky(reflect(v,vec3(0.,0.,1.)))*pow(1.-max(-v.z,0.),4.)*.55; // eau
  float fog=1.-exp(-l*.0085-max(0.,zf-p.z)*l*.0012); fog=max(fog,smoothstep(far*.74,far,length(p.xy))); K=mix(K,sky(vec3(v.xy,max(v.z,0.))),fog); o=vec4(ton(K),1.); }`;
  const VK=`#version 300 es
out vec2 q; void main(){ vec2 a=vec2(float((gl_VertexID<<1)&2),float(gl_VertexID&2)); q=a*2.-1.; gl_Position=vec4(q,1.,1.); }`;
  const FK=`#version 300 es
precision highp float; in vec2 q; out vec4 o; uniform vec3 X,Y,F,L;
${SKY}
void main(){ o=vec4(ton(sky(normalize(F+X*q.x+Y*q.y))),1.); }`;
  let gl,prg,P,K,vao,ib,F=null,cam={az:200,el:14,r:15,x:0,y:0,z:8},ofs=0;
  const xy=(la,lo)=>[((lo-LO[0])/(LO[1]-LO[0])-.5)*SX,(.5-(LA[1]-la)/(LA[1]-LA[0]))*SY], hAt=(x,y)=>{const i=Math.min(G-1,Math.max(0,(x/SX+.5)*(G-1))),j=Math.min(G-1,Math.max(0,(.5-y/SY)*(G-1)));return H[(j|0)*G+(i|0)];};
  // enveloppe lissée du relief : la caméra s'y règle sans à-coups quand on tourne
  const Q=96; const env=(x,y)=>{ const u=Math.min(Q-1.001,Math.max(0,(x/SX+.5)*(Q-1))),v=Math.min(Q-1.001,Math.max(0,(.5-y/SY)*(Q-1))),i=u|0,j=v|0,f=u-i,g=v-j,k=j*Q+i; return (EN[k]*(1-f)+EN[k+1]*f)*(1-g)+(EN[k+Q]*(1-f)+EN[k+Q+1]*f)*g; };
  function lisse(H){ let a=new Float32Array(Q*Q); for(let j=0;j<G;j++)for(let i=0;i<G;i++){const k=Math.round(j*(Q-1)/(G-1))*Q+Math.round(i*(Q-1)/(G-1));a[k]=Math.max(a[k],H[j*G+i]);} for(let n=0;n<4;n++){const b=a.slice();for(let j=1;j<Q-1;j++)for(let i=1;i<Q-1;i++){const k=j*Q+i;b[k]=(4*a[k]+2*(a[k-1]+a[k+1]+a[k-Q]+a[k+Q])+a[k-Q-1]+a[k-Q+1]+a[k+Q-1]+a[k+Q+1])/16;}a=b;} return a; }
  const img=u=>new Promise((y,n)=>{const i=new Image();i.onload=()=>y(i);i.onerror=n;i.src=u;});
  const LX={}; let ordre=[];
  function poser(k){ const o=LX[k]; D=o.d;[LA,LO,CO,PK,LG]=[D.LA,D.LO,D.CO,D.PK,o.LG];[SX,SY]=D.S;H=o.H;EN=o.EN;tH=o.tH;tC=o.tC;tK=o.tK;tN=o.tN;ok=o.ok;sc=D.r/11.5; for(const n in FA)delete FA[n]; hit=[]; }
  function use(k){ if(D&&D.k===k){ok=!!(LX[k]&&LX[k].ok);return ok;} if(!LX[k]||!LX[k].ok)return false; poser(k); ofs=0; ordre=ordre.filter(x=>x!==k).concat(k); return true; }
  function jeter(){ for(const k of ordre.slice(0,-2)){ if(D&&D.k===k||!LX[k].ok)continue; const o=LX[k]; for(const t of [o.tH,o.tC,o.tK,o.tN])gl.deleteTexture(t); delete LX[k]; ordre=ordre.filter(x=>x!==k); } }
  function load(g,prog,k){ gl=g; if(LX[k])return LX[k].p; const d=LIEUX.find(l=>l.k===k),o=LX[k]={d,ok:false},[a0,e0]=d.L.map(v=>v*R); o.LG=[Math.sin(a0)*Math.cos(e0),Math.cos(a0)*Math.cos(e0),Math.sin(e0)]; ordre.push(k);
    return o.p=Promise.all(['relief.png','large.jpg','coeur.jpg','ombres.jpg'].map(n=>img('p/'+k+'-'+n))).then(([a,b,co,oc])=>{ const [SX,SY]=d.S; let H,EN,tH,tC,tK,tN; const c=document.createElement('canvas');c.width=c.height=G;const x=c.getContext('2d',{willReadFrequently:true});x.drawImage(a,0,0);const p8=x.getImageData(0,0,G,G).data; H=new Float32Array(G*G);for(let i=0;i<G*G;i++)H[i]=(p8[i*4]*256+p8[i*4+1])*d.st/1000; EN=lisse(H);
      // pentes, puis lumière ambiante (moitié basse de l'image) et ombres portées (moitié haute)
      x.drawImage(oc,0,0,oc.width,oc.width,0,0,G,G);const o1=x.getImageData(0,0,G,G).data;x.drawImage(oc,0,oc.width,oc.width,oc.width,0,0,G,G);const o2=x.getImageData(0,0,G,G).data;
      const n=new Uint8Array(G*G*4),dx=SX/(G-1),dy=SY/(G-1);for(let j=0,k=0;j<G;j++)for(let i=0;i<G;i++,k++){const a=(H[k-(i>0?1:0)]-H[k+(i<G-1?1:0)])/(2*dx),e=(H[k+(j<G-1?G:0)]-H[k-(j>0?G:0)])/(2*dy),q=1/Math.sqrt(a*a+e*e+1),w=k*4;n[w]=a*q*127.5+128;n[w+1]=e*q*127.5+128;n[w+2]=o2[w];n[w+3]=o1[w];}
      const T=(f)=>{const t=gl.createTexture();gl.activeTexture(gl.TEXTURE11);gl.bindTexture(gl.TEXTURE_2D_ARRAY,null);gl.bindTexture(gl.TEXTURE_2D,t);gl.pixelStorei(gl.UNPACK_ALIGNMENT,1);f();return t;},P1=(a,b)=>{gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,a);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,b);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);};
      tH=T(()=>{gl.texImage2D(gl.TEXTURE_2D,0,gl.R32F,G,G,0,gl.RED,gl.FLOAT,H);P1(gl.NEAREST,gl.NEAREST);}); tN=T(()=>{gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA8,G,G,0,gl.RGBA,gl.UNSIGNED_BYTE,n);gl.generateMipmap(gl.TEXTURE_2D);P1(gl.LINEAR_MIPMAP_LINEAR,gl.LINEAR);});
      const ph=b=>T(()=>{gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA8,gl.RGBA,gl.UNSIGNED_BYTE,b);gl.generateMipmap(gl.TEXTURE_2D);P1(gl.LINEAR_MIPMAP_LINEAR,gl.LINEAR);const e=gl.getExtension('EXT_texture_filter_anisotropic');if(e)gl.texParameterf(gl.TEXTURE_2D,e.TEXTURE_MAX_ANISOTROPY_EXT,8);}); tC=ph(b);tK=ph(co);
      if(!P){ P=prog(VS,FS);K=prog(VK,FK); const I=new Uint32Array((M-1)*(M-1)*6);let q=0;for(let j=0;j<M-1;j++)for(let i=0;i<M-1;i++){const k=j*M+i;I[q++]=k;I[q++]=k+M;I[q++]=k+1;I[q++]=k+1;I[q++]=k+M;I[q++]=k+M+1;} vao=gl.createVertexArray();gl.bindVertexArray(vao);ib=gl.createBuffer();gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,ib);gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,I,gl.STATIC_DRAW);gl.bindVertexArray(null); } Object.assign(o,{H,EN,tH,tC,tK,tN,ok:true}); jeter(); if(D&&D.k===k)poser(k); }).catch(e=>{delete LX[k];ordre=ordre.filter(x=>x!==k);throw e;}); }
  function fbo(w,h){ if(F&&F.w===w&&F.h===h)return; if(F){gl.deleteFramebuffer(F.f);gl.deleteFramebuffer(F.r);gl.deleteRenderbuffer(F.c);gl.deleteRenderbuffer(F.d);gl.deleteTexture(F.t);} const s=Math.min(4,gl.getParameter(gl.MAX_SAMPLES)); F={w,h,f:gl.createFramebuffer(),r:gl.createFramebuffer(),c:gl.createRenderbuffer(),d:gl.createRenderbuffer(),t:gl.createTexture()};
    gl.bindFramebuffer(gl.FRAMEBUFFER,F.f);for(const [b,k,a] of [[F.c,gl.RGBA8,gl.COLOR_ATTACHMENT0],[F.d,gl.DEPTH_COMPONENT24,gl.DEPTH_ATTACHMENT]]){gl.bindRenderbuffer(gl.RENDERBUFFER,b);gl.renderbufferStorageMultisample(gl.RENDERBUFFER,s,k,w,h);gl.framebufferRenderbuffer(gl.FRAMEBUFFER,a,gl.RENDERBUFFER,b);}
    gl.activeTexture(gl.TEXTURE11);gl.bindTexture(gl.TEXTURE_2D,F.t);gl.texStorage2D(gl.TEXTURE_2D,1,gl.RGBA8,w,h);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.NEAREST);gl.bindFramebuffer(gl.FRAMEBUFFER,F.r);gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,F.t,0); }
  let V=null;
  // vue : az d'où l'on regarde (0 = nord), el hauteur, r distance en km, [x,y,z] point visé ; free : hauteur d'écran libre au-dessus du texte
  // le point le plus haut à l'écran reste toujours sous la barre du haut, avec la place de son nom
  function view(W,Ht,free){ const a=(cam.az+ofs)*R,e=cam.el*R,E=[cam.x+Math.sin(a)*Math.cos(e)*cam.r,cam.y+Math.cos(a)*Math.cos(e)*cam.r,cam.z+Math.sin(e)*cam.r]; { const s=env(E[0],E[1])+.45*sc,q=E[2]-s; E[2]=s+(q+Math.sqrt(q*q+.09*sc*sc))/2; } E[2]=Math.max(E[2],hAt(E[0],E[1])+.12*sc);
    const h=[-Math.sin(a),-Math.cos(a)],fo=Math.max(W*1.25,Math.min(W,free)*1.25),top=Math.max(72,Math.min(free*.36,178));
    let t=-9; const kk=Math.min(1,Math.max(0,(cam.el-(D.pe??20))/24)),k0=kk*kk*(3-2*kk); for(let d=.8*sc;d<cam.r+7*sc;d+=.3*sc)for(let k=-14;k<=14;k++){const u=k/10,g=u*W/2/fo*d,z=env(E[0]+h[0]*d-h[1]*g,E[1]+h[1]*d+h[0]*g);t=Math.max(t,(z-E[2])/d-Math.max(0,Math.abs(u)-.8)**2*.6-Math.max(0,d-cam.r-5*sc)*.02/sc);}
    // t : pente du point le plus haut ; on incline la caméra pour le poser à « top »
    const cy=free*.52,p1=Math.atan(t)-Math.atan((cy-top)/fo),p2=Math.atan2(cam.z-E[2],Math.hypot(cam.x-E[0],cam.y-E[1])),pi=p1+(p2-p1)*k0,f=[h[0]*Math.cos(pi),h[1]*Math.cos(pi),Math.sin(pi)]; const X=[f[1],-f[0],0],xl=Math.hypot(...X);X[0]/=xl;X[1]/=xl; const U=[X[1]*f[2]-X[2]*f[1],X[2]*f[0]-X[0]*f[2],X[0]*f[1]-X[1]*f[0]]; V={E,f,X,U,fo,cx:W/2,cy,W,Ht}; }
  const pr=p=>{const v=p.map((a,i)=>a-V.E[i]),z=v[0]*V.f[0]+v[1]*V.f[1]+v[2]*V.f[2];return z<.1?null:[V.cx+(v[0]*V.X[0]+v[1]*V.X[1])/z*V.fo,V.cy-(v[0]*V.U[0]+v[1]*V.U[1]+v[2]*V.U[2])/z*V.fo,z];};
  function draw(al,W,Ht,free,out){ if(!ok)return; const w=gl.drawingBufferWidth,h=gl.drawingBufferHeight; view(W,Ht,free); fbo(w,h); const {E,f,X,U,fo,cx,cy}=V,n=.06,z=110,sx=2*fo/W,sy=2*fo/Ht,ox=2*cx/W-1,oy=1-2*cy/Ht,A=(z+n)/(z-n),B=-2*z*n/(z-n),dt=v=>-(v[0]*E[0]+v[1]*E[1]+v[2]*E[2]);
    const r0=[...X.map((v,i)=>v*sx+f[i]*ox),dt(X)*sx+dt(f)*ox],r1=[...U.map((v,i)=>v*sy+f[i]*oy),dt(U)*sy+dt(f)*oy],r2=[...f.map(v=>v*A),dt(f)*A+B],r3=[...f,dt(f)],m=new Float32Array(16);for(let i=0;i<4;i++){m[i*4]=r0[i];m[i*4+1]=r1[i];m[i*4+2]=r2[i];m[i*4+3]=r3[i];}
    gl.bindFramebuffer(gl.FRAMEBUFFER,F.f);gl.viewport(0,0,w,h);gl.disable(gl.BLEND);gl.disable(gl.DEPTH_TEST);gl.clearColor(0,0,0,1);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
    gl.bindVertexArray(vao);gl.useProgram(K.p);gl.uniform3fv(K.u.L,LG);gl.uniform3fv(K.u.X,X.map(v=>v/sx));gl.uniform3fv(K.u.Y,U.map(v=>v/sy));gl.uniform3fv(K.u.F,f.map((v,i)=>v-X[i]*ox/sx-U[i]*oy/sy));gl.drawArrays(gl.TRIANGLES,0,3);
    gl.enable(gl.DEPTH_TEST);gl.useProgram(P.p);const u=P.u;gl.uniformMatrix4fv(u.m,false,m);gl.uniform2f(u.S,SX,SY);gl.uniform3fv(u.e,E);gl.uniform3fv(u.L,LG);gl.uniform4f(u.C,(CO[2]-LO[0])/(LO[1]-LO[0]),(LA[1]-CO[1])/(LA[1]-LA[0]),(LO[1]-LO[0])/(CO[3]-CO[2]),(LA[1]-LA[0])/(CO[1]-CO[0]));gl.uniform1f(u.px,W/(fo*w));gl.uniform1f(u.far,SX*.485);gl.uniform1f(u.zf,D.zf);[[u.h,tH,11],[u.c,tC,12],[u.n,tN,13],[u.k,tK,14]].forEach(([l,t,i])=>{gl.uniform1i(l,i);gl.activeTexture(gl.TEXTURE0+i);gl.bindTexture(gl.TEXTURE_2D_ARRAY,null);gl.bindTexture(gl.TEXTURE_2D,t);});
    gl.drawElements(gl.TRIANGLES,(M-1)*(M-1)*6,gl.UNSIGNED_INT,0);gl.bindVertexArray(null);gl.disable(gl.DEPTH_TEST);
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER,F.f);gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER,F.r);gl.blitFramebuffer(0,0,w,h,0,0,w,h,gl.COLOR_BUFFER_BIT,gl.NEAREST);gl.bindFramebuffer(gl.FRAMEBUFFER,null); out(F.t,al); }
  const seen=p=>{for(let i=1;i<60;i++){const t=i/60,q=p.map((a,k)=>a+(V.E[k]-a)*t);if(hAt(q[0],q[1])>q[2]+.03*sc)return false;}return true;};
  // sommet touché, pour recentrer la vue libre
  function peakAt(X,Y){ let b=null,m=44; for(const h of hit){const d=Math.hypot(h[1]-X,Math.max(0,Math.abs(h[2]-14-Y)-16));if(d<m){m=d;b=h[0];}} return b; }
  let hit=[],fade=false; const FA={}; // opacité de chaque nom, en fondu
  function labels(x,al){ if(!ok||!V)return; const B=[]; hit=[]; fade=false; x.textBaseline='middle';x.lineJoin='round';x.textAlign='center'; for(const [n,m,la,lo,big,lieu] of PK){ const [a,b]=xy(la,lo); let t=-1,g=null; for(let i=-6;i<=6;i++)for(let j=-6;j<=6;j++){const X=a+i*SX/G,Y=b+j*SY/G,z=hAt(X,Y);if(lieu?!i&&!j:z>t){t=z;g=[X,Y,z+.05];}} const p=pr(g); let vu=true; if(!p){FA[n]=0;continue;} if(p[0]<30||p[0]>V.W-30||p[1]<Math.min(big?96:128,V.Ht*.14)||!seen(g))vu=false; const y=p[1]-(big?34:26),f=(big?'600 18px':'500 14px')+' Barlow,system-ui,sans-serif'; x.font=f; const w=Math.max(x.measureText(n).width,46)/2+4,q=[p[0]-w,y-22,p[0]+w,y+14]; if(big&&vu)B.push([p[0]-34,p[1]-6,p[0]+34,p[1]+46]); if(vu&&B.some(c=>c!==B[0]||!big?q[0]<c[2]&&q[2]>c[0]&&q[1]<c[3]&&q[3]>c[1]:false))vu=false; if(vu){B.push(q); hit.push([[la,lo],p[0],p[1]]);} const o=FA[n]||0,F=FA[n]=vu?Math.min(1,o+.12):Math.max(0,o-.12); if(F!==(vu?1:0))fade=true; if(!F)continue;
      x.globalAlpha=al*F;x.strokeStyle=big?'#ffd08a':'#fffc';x.lineWidth=1.5;x.beginPath();x.moveTo(p[0],y+13);x.lineTo(p[0],p[1]-2);x.stroke();x.strokeStyle='#0009';x.lineWidth=4;x.fillStyle=big?'#ffd08a':'#fff';x.strokeText(n,p[0],y-10);x.fillText(n,p[0],y-10);x.font='500 13px Barlow,system-ui,sans-serif';x.strokeText(m,p[0],y+5);x.fillStyle='#fff';x.fillText(m,p[0],y+5); } x.globalAlpha=1;x.textAlign='start'; }
  return {get fade(){return fade},draw,labels,view,get V(){return V},xy,cam,peakAt,load,use,get D(){return D},get k(){return D&&D.k},turn:d=>{ofs+=d},reset(){ofs=0},get ok(){return ok},hAt};
})();
