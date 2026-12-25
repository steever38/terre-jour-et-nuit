{
const $=i=>document.getElementById(i), R=Math.PI/180, clamp=(x,a,b)=>Math.min(b,Math.max(a,x));
const cv=$('gl'), lab=$('lab'), lx=lab.getContext('2d'), gl=cv.getContext('webgl2',{alpha:false,antialias:false,powerPreference:'high-performance'});
const fail=m=>{ $('lt').textContent=m; $('pg').hidden=true; $('load').classList.remove('off'); };

/* ---------- Astronomie ---------- */
// Almanach astronomique, précision ~0,01° entre 1950 et 2050
function sunAt(ms){
  const n=ms/864e5+2440587.5-2451545, L=280.460+.9856474*n, g=(357.528+.9856003*n)*R;
  const l=(L+1.915*Math.sin(g)+.020*Math.sin(2*g))*R, e=(23.439-4e-7*n)*R;
  const ra=Math.atan2(Math.cos(e)*Math.sin(l),Math.cos(l)), dec=Math.asin(Math.sin(e)*Math.sin(l));
  const gm=((280.46061837+360.98564736629*n)%360)*R, lo=ra-gm;
  return {v:[Math.cos(dec)*Math.cos(lo),Math.cos(dec)*Math.sin(lo),Math.sin(dec)],gm};
}
const vec=(la,lo)=>[Math.cos(la*R)*Math.cos(lo*R),Math.cos(la*R)*Math.sin(lo*R),Math.sin(la*R)];
const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
const alt=(p,ms)=>Math.asin(clamp(dot(p,sunAt(ms).v),-1,1))/R;

/* ---------- État ---------- */
const cam={la:25,lo:5,h:6,br:0}; // h : altitude en rayons terrestres
const HMIN=.03,HMAX=13;
let now=Date.now(), live=true, playing=false, speed=3600, mode='h', pin=null, dirty=true, vel=null, fly=null, ready=false;
const quiet=matchMedia('(prefers-reduced-motion:reduce)').matches?0:1;
const opt={names:1,borders:0,moon:1,wind:quiet,cur:0,planes:0,aur:quiet,bolts:quiet,bg:0,iss:1,sats:0,quakes:1,cy:1,vo:0,fe:0,fu:0};
let tour=null,follow=false,sunNow=[1,0,0],moonNow=null;
let fx=null,fbo=null,rate=0; const FXK=[['aw','wind'],['ac','cur'],['ap','planes'],['aa','aur'],['ae','bolts'],['ai','iss'],['at','sats'],['aq','quakes'],['acy','cy'],['avo','vo'],['afe','fe'],['afu','fu']];
let issNow=null,issXY=null,satV=null,satN=0,satPin=-1,satId=null;
let evNet=1,evP=false,evI=0,W=1,Ht=1,dpr=1,q=1,foc=1,cx=0,cy=0,basis=null,homeH=6;

const satA=[1,1,1,1,1,1,1];
const ecPC=()=>W>=760, barH=()=>!$('gate').hidden?0:ec?$('ecB').offsetHeight:tour?$('tour').offsetHeight:$('bar').offsetHeight+($('pm').hidden?0:$('pm').offsetHeight+8)+($('pi').hidden?0:$('pi').offsetHeight+8)+[$('mt'),$('pt')].reduce((s,e)=>s+(e.hidden?0:e.offsetHeight+8+($('live').classList.contains('on')?0:42)),0);
function resize(){
  W=innerWidth;Ht=innerHeight;dpr=Math.min(devicePixelRatio||1,2);
  const bar=barH(), free=Ht-bar;
  foc=Math.max(Ht,W)*1.15; cx=W/2; cy=free/2+($('pm').hidden&&$('pi').hidden&&!tour&&$('gate').hidden?18:0);
  const rad=Math.min(W*.46,(free-110)*.5); homeH=clamp(Math.sqrt(1+(foc/Math.max(rad,60))**2)-1,1.5,HMAX-1);
  lab.width=W*dpr;lab.height=Ht*dpr; const s=$('sky');s.width=s.clientWidth*dpr;s.height=18*dpr;
  skyKey=''; evP=false; q=1; setQ(); if(ec){ecCourbe();if(ec.f===1)ecPose();}
  // grands écrans : le globe en mouvement est calculé sur 1,8 million de points au plus
  { const n=W*Ht*dpr*dpr,f=Math.min(1,Math.sqrt(1.8e6/n)); if(!fin||f<fin)fin=finMax=f; }
}
function setQ(){ cv.width=Math.round(W*dpr*q); cv.height=Math.round(Ht*dpr*q); dirty=true; }
function view(){
  const p=vec(cam.la,cam.lo), lo=cam.lo*R, la=cam.la*R;
  const E=[-Math.sin(lo),Math.cos(lo),0], N=[-Math.sin(la)*Math.cos(lo),-Math.sin(la)*Math.sin(lo),Math.cos(la)];
  const c=Math.cos(cam.br),s=Math.sin(cam.br);
  basis={ro:p.map(x=>x*(1+cam.h)),R:E.map((e,i)=>e*c+N[i]*s),U:N.map((e,i)=>e*c-E[i]*s),F:p.map(x=>-x)};
}
function pick(x,y){ // écran -> [lat, lon]
  const a=(x-cx)/foc,b=(cy-y)/foc,B=basis; let d=B.F.map((f,i)=>f+B.R[i]*a+B.U[i]*b); const l=Math.hypot(...d);d=d.map(v=>v/l);
  const k=dot(B.ro,d),D=k*k-dot(B.ro,B.ro)+1; if(D<0)return null; const t=-k-Math.sqrt(D);
  const p=B.ro.map((v,i)=>v+d[i]*t); return [Math.asin(clamp(p[2],-1,1))/R,Math.atan2(p[1],p[0])/R];
}
function project(p){ const B=basis; if(dot(p,B.ro)<1.0005)return null; const v=p.map((a,i)=>a-B.ro[i]),z=dot(v,B.F); return [cx+dot(v,B.R)/z*foc,cy-dot(v,B.U)/z*foc]; }

/* ---------- WebGL ---------- */
let P={},TX={},idx=new Uint8Array(16*8*4),NS=14,cities=[],nStar=0,lineCnt=null,lineOff=null,VAO={};
// les effets sont lancés tous ensemble (prepare), le téléphone les compile en parallèle, et on n'interroge le résultat qu'une fois prêt (compiles)
const PRE=new Map();
function prepare(v,f){ const k=v+f; if(PRE.has(k))return PRE.get(k); const p=gl.createProgram(),S=[[gl.VERTEX_SHADER,v],[gl.FRAGMENT_SHADER,f]].map(([t,s])=>{const o=gl.createShader(t);gl.shaderSource(o,s);gl.compileShader(o);gl.attachShader(p,o);return o;}); gl.linkProgram(p); const r={p,S}; PRE.set(k,r); return r; }
async function compiles(l){ const x=gl.getExtension('KHR_parallel_shader_compile'); if(x)for(const {p} of l)for(let i=0;i<1500&&!gl.getProgramParameter(p,x.COMPLETION_STATUS_KHR)&&!gl.isContextLost();i++)await new Promise(r=>setTimeout(r,8)); }
function prog(v,f){ const {p,S}=prepare(v,f); PRE.delete(v+f);
  if(!gl.getProgramParameter(p,gl.LINK_STATUS))throw Error(S.map(s=>gl.getShaderInfoLog(s)).join(' ')+gl.getProgramInfoLog(p));
  const u={}; for(let i=0,n=gl.getProgramParameter(p,gl.ACTIVE_UNIFORMS);i<n;i++){const a=gl.getActiveUniform(p,i).name;u[a]=gl.getUniformLocation(p,a);} return {p,u}; }
// fichiers demandés dès l'ouverture, repris par celui qui en a besoin
const AV={}, avance=(...l)=>{for(const u of l){AV[u]=fetch(u);AV[u].catch(()=>{});}}, prend=u=>{const p=AV[u]||fetch(u);delete AV[u];return p;};
async function image(url,opaque){
  const r=await prend(url); if(!r.ok)throw Error(url+' '+r.status);
  let b; if(opaque&&r.body){ const rd=r.body.getReader(),ch=[]; for(;;){const {done,value}=await rd.read(); if(done)break; ch.push(value); opaque(value.length);} b=new Blob(ch,{type:'image/jpeg'}); } else b=await r.blob();
  try{ return await createImageBitmap(b,{colorSpaceConversion:'none',premultiplyAlpha:'none'}); }
  catch(e){ const i=new Image(); i.src=URL.createObjectURL(b); await i.decode(); return i; }
}
function tex(img,one){
  const mx=gl.getParameter(gl.MAX_TEXTURE_SIZE); if(img.width>mx){const c=document.createElement('canvas');c.width=mx;c.height=mx/2;c.getContext('2d').drawImage(img,0,0,mx,mx/2);img=c;}
  const t=gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D,t);
  gl.pixelStorei(gl.UNPACK_ALIGNMENT,1);
  gl.texImage2D(gl.TEXTURE_2D,0,one?gl.R8:gl.RGBA8,one?gl.RED:gl.RGBA,gl.UNSIGNED_BYTE,img); gl.generateMipmap(gl.TEXTURE_2D);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.REPEAT); gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
  const e=gl.getExtension('EXT_texture_filter_anisotropic'); if(e)gl.texParameterf(gl.TEXTURE_2D,e.TEXTURE_MAX_ANISOTROPY_EXT,4);
  img.close&&img.close(); return t;
}
// grande image décodée et découpée hors du fil principal, envoyée par petites bandes : la Terre continue de tourner pendant ce temps
async function texDoux(url,one){ const w=4096,h=2048,B=64; if(gl.getParameter(gl.MAX_TEXTURE_SIZE)<w)return null; const rp=await prend(url); if(!rp.ok)throw Error(url); const oct=await rp.arrayBuffer(); let bande,fin=()=>{};
  if(self.Worker&&self.OffscreenCanvas){ const src=`onmessage=async e=>{ const {o,B,one}=e.data; try{ const im=await createImageBitmap(new Blob([o]),{colorSpaceConversion:'none',premultiplyAlpha:'none'}),w=im.width,h=im.height,c=new OffscreenCanvas(w,B),x=c.getContext('2d',{willReadFrequently:true}); if(w!==4096||h!==2048)throw 0; x.globalCompositeOperation='copy';
      for(let y=0;y<h;y+=B){ x.drawImage(im,0,-y); let d=new Uint8Array(x.getImageData(0,0,w,B).data.buffer); if(one){const g=new Uint8Array(w*B);for(let i=0;i<g.length;i++)g[i]=d[i*4];d=g;} postMessage([y,d],[d.buffer]); } }catch(z){ postMessage(null); } }`, l=URL.createObjectURL(new Blob([src],{type:'text/javascript'})), k=new Worker(l),file=[]; let att=null,mort=0; const rec=m=>{ if(att){const f=att;att=null;f(m);} else file.push(m); }; k.onmessage=e=>rec(e.data); k.onerror=()=>rec(null); k.postMessage({o:oct,B,one},[oct]); bande=()=>file.length?file.shift():new Promise(r=>att=r); fin=()=>{k.terminate();URL.revokeObjectURL(l);}; }
  else { const im=await createImageBitmap(new Blob([oct]),{colorSpaceConversion:'none',premultiplyAlpha:'none'}); let y=-B; bande=()=>{ y+=B; let d=DOUX.lire(im,0,y,w,B); if(one){const g=new Uint8Array(w*B);for(let i=0;i<g.length;i++)g[i]=d[i*4];d=g;} return [y,d]; }; fin=()=>DOUX.ferme(im); }
  const t=gl.createTexture(),lie=()=>{gl.activeTexture(gl.TEXTURE9);gl.bindTexture(gl.TEXTURE_2D,t);gl.pixelStorei(gl.UNPACK_ALIGNMENT,1);},P=(a,b)=>gl.texParameteri(gl.TEXTURE_2D,a,b); lie(); gl.texStorage2D(gl.TEXTURE_2D,13,one?gl.R8:gl.RGBA8,w,h); P(gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);P(gl.TEXTURE_WRAP_S,gl.REPEAT);P(gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE); { const e=gl.getExtension('EXT_texture_filter_anisotropic'); if(e)gl.texParameterf(gl.TEXTURE_2D,e.TEXTURE_MAX_ANISOTROPY_EXT,4); }
  try{ for(let n=0;n<h/B;n++){ const m=await bande(); if(!m)throw Error(url); if(!charge||n%8===7)await DOUX.suite(); lie(); gl.texSubImage2D(gl.TEXTURE_2D,0,0,m[0],w,B,one?gl.RED:gl.RGBA,gl.UNSIGNED_BYTE,m[1]); } await DOUX.suite(); lie(); gl.generateMipmap(gl.TEXTURE_2D); return t; }catch(e){ gl.deleteTexture(t); throw e; }finally{ fin(); } }
function arr(fmt){ const t=gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D_ARRAY,t); gl.texStorage3D(gl.TEXTURE_2D_ARRAY,1,fmt,1024,1024,NS);
  for(const [k,v] of [[gl.TEXTURE_MIN_FILTER,gl.LINEAR],[gl.TEXTURE_MAG_FILTER,gl.LINEAR],[gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE],[gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE]])gl.texParameteri(gl.TEXTURE_2D_ARRAY,k,v); return t; }

// Tuiles haute définition, gardées tant qu'elles servent
const SEA=new Set([32,33,38,47,48,49,50,54,62,63,64,65,66,67,71,75,80,81,82,83,87,91,92,96,97,98,99,102,103,104,105,112,113,114,115,116,117,118,119,120,121,122,123,124,125,126,127]); // océan pur et Antarctique : la texture globale suffit
const slots=Array(NS).fill(null), tiles=new Map(); let busy=0,want=[],lastWant=0;
function wantTiles(){ if(evF||tour&&tour.vol===2)return; // plongée vers un lieu : rien d'autre ne se charge
  HD.see(pick,W,Ht,cx,cy,cam.h/(foc*dpr*q)); if(cam.h>1.6){want=[];return;} const s=new Map();
  for(let j=0;j<=12;j++)for(let i=0;i<=8;i++){ const g=pick(W*i/8,Ht*j/12); if(!g)continue; const k=clamp(Math.floor((g[1]+180)/22.5),0,15)+16*clamp(Math.floor((90-g[0])/22.5),0,7); const d=Math.hypot(W*i/8-cx,Ht*j/12-cy); if(!(s.get(k)<d))s.set(k,d); }
  want=[...s].sort((a,b)=>a[1]-b[1]).map(a=>a[0]).filter(k=>!SEA.has(k)).slice(0,NS); pump();
}
function pump(){
  for(const k of want){ if(busy>=3)return; if(tiles.has(k))continue;
    let i=slots.findIndex(s=>s===null); if(i<0)i=slots.findIndex(s=>!want.includes(s)&&tiles.get(s).on); if(i<0)return;
    if(slots[i]!==null){ const old=slots[i]; tiles.delete(old); idx[old*4+1]=0; idxUp(); }
    slots[i]=k; const T={slot:i,on:0,f:0}; tiles.set(k,T); busy++;
    image('t/'+k+'.jpg').then(async im=>{ // moitié haute : jour, moitié basse : nuit
      const pose=(u,t,f)=>(y,b,w,h)=>{ if(f===gl.RED){const r=new Uint8Array(w*h);for(let p=0;p<r.length;p++)r[p]=b[p*4];b=r;} gl.pixelStorei(gl.UNPACK_ALIGNMENT,1);gl.activeTexture(gl.TEXTURE0+u);gl.bindTexture(gl.TEXTURE_2D_ARRAY,t);gl.texSubImage3D(gl.TEXTURE_2D_ARRAY,0,0,y,i,w,h,1,f,gl.UNSIGNED_BYTE,b);};
      await DOUX.bandes(im,0,0,1024,1024,pose(5,TX.aD,gl.RGBA)); await DOUX.bandes(im,0,1024,1024,1024,pose(6,TX.aN,gl.RED));
      im.close&&im.close(); T.on=1; idx[k*4]=i; dirty=true;
    }).catch(()=>{ slots[i]=null; setTimeout(()=>tiles.delete(k),5000); }).finally(()=>{busy--;pump();});
  }
}
function idxUp(){ gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D,TX.idx); gl.texSubImage2D(gl.TEXTURE_2D,0,0,0,16,8,gl.RGBA,gl.UNSIGNED_BYTE,idx); }

function camU(u,s){ gl.uniform3fv(u.ro,basis.ro);gl.uniform3fv(u.cR,basis.R);gl.uniform3fv(u.cU,basis.U);gl.uniform3fv(u.cF,basis.F);
  gl.uniform2f(u.ctr,cx*s,(Ht-cy)*s); gl.uniform1f(u.foc,foc*s); if(u.res)gl.uniform2f(u.res,W*s,Ht*s); }
// Le globe n'est recalculé que s'il change ; les animations se posent sur l'image gardée en mémoire
// mq : finesse du globe pendant qu'il bouge (sans toucher à la taille du canevas) ; à l'arrêt, il est redessiné en pleine finesse
let mq=1,mqA=1,fin=0,finMax=1,calmeT=0;
function target(){ if(fbo&&fbo.w===cv.width&&fbo.h===cv.height)return; if(fbo){gl.deleteTexture(fbo.t);gl.deleteFramebuffer(fbo.f);} const t=gl.createTexture(),f=gl.createFramebuffer(); gl.activeTexture(gl.TEXTURE9);gl.bindTexture(gl.TEXTURE_2D,t);gl.texStorage2D(gl.TEXTURE_2D,1,gl.RGBA8,cv.width,cv.height);for(const [k,v] of [[gl.TEXTURE_MIN_FILTER,gl.LINEAR],[gl.TEXTURE_MAG_FILTER,gl.LINEAR],[gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE],[gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE]])gl.texParameteri(gl.TEXTURE_2D,k,v); gl.bindFramebuffer(gl.FRAMEBUFFER,f);gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,t,0); fbo={t,f,w:cv.width,h:cv.height}; }
function show(dt){ gl.bindFramebuffer(gl.FRAMEBUFFER,null); gl.disable(gl.BLEND); gl.viewport(0,0,cv.width,cv.height); gl.useProgram(P.c.p); gl.uniform1i(P.c.u.t,9); gl.uniform2f(P.c.u.k,mqA/cv.width,mqA/cv.height); gl.uniform1f(P.c.u.s,0); gl.uniform2f(P.c.u.m,(cv.width*mqA-.5)/cv.width,(cv.height*mqA-.5)/cv.height); gl.activeTexture(gl.TEXTURE9); gl.bindTexture(gl.TEXTURE_2D,fbo.t); gl.bindVertexArray(VAO.none); gl.drawArrays(gl.TRIANGLES,0,3);
  if(scOn()&&scAl()===1){drawScene(cv.width/W);return;}
  if(fx&&fx.active){ const s=cv.width/W; gl.viewport(0,0,cv.width,cv.height); fx.draw({b:basis,h:cam.h,foc,cx,cy,w:W,sun:sunNow},dt,camU,s,playing?speed:0); gl.bindVertexArray(null); } if(ec)ecPeint(); else { const r=tvTrou(); if(r)cielPeint(r,ECLIPSE.vu(now,LOUXOR),tvA); } if(scOn())drawScene(cv.width/W); }
function draw(dt){
  view(); mqA=mq; const S=sunAt(now), s=cv.width/W*mqA; { const a=MOON.at(now),l=Math.hypot(...a.s); S.v=sunNow=a.s.map(x=>x/l); moonNow=a.m; } target(); gl.bindFramebuffer(gl.FRAMEBUFFER,fbo.f); gl.viewport(0,0,Math.ceil(cv.width*mqA),Math.ceil(cv.height*mqA)); gl.disable(gl.BLEND); if(fx)fx.time(now); ecCoupe(s);
  let fade=false; for(const [k,T] of tiles)if(T.on&&T.f<1){T.f=Math.min(1,T.f+dt/350);idx[k*4+1]=T.f*255;fade=true;} if(fade){idxUp();dirty=true;}
  gl.useProgram(P.g.p); const u=P.g.u; camU(u,s); gl.uniform3fv(u.sun,S.v); gl.uniform1f(u.gmst,S.gm); { const b=MOON.basis(moonNow); gl.uniform3fv(u.mp,moonNow);gl.uniform3fv(u.mR,b.r);gl.uniform3fv(u.mU,b.u);gl.uniform3fv(u.mF,b.f);gl.uniform1f(u.mL,(1-dot(b.f,S.v))/2);gl.uniform1i(u.tMoon,10); gl.activeTexture(gl.TEXTURE10);gl.bindTexture(gl.TEXTURE_2D,TX.moon||null); } gl.uniform1f(u.moonOn,opt.moon); gl.uniform1f(u.cla,ec?.8:0);
  gl.uniform1f(u.night4,2.1+6*clamp((cam.h-.5)/4,0,1));
  fx.bind(u); if(HD.bind(dt))dirty=true;
  [TX.d,TX.n,TX.r,TX.idx].forEach((t,i)=>{gl.activeTexture(gl.TEXTURE0+i);gl.bindTexture(gl.TEXTURE_2D,t);});
  gl.activeTexture(gl.TEXTURE5);gl.bindTexture(gl.TEXTURE_2D_ARRAY,TX.aD);gl.activeTexture(gl.TEXTURE6);gl.bindTexture(gl.TEXTURE_2D_ARRAY,TX.aN);
  gl.bindVertexArray(VAO.none); gl.drawArrays(gl.TRIANGLES,0,3);
  gl.enable(gl.BLEND); gl.blendFunc(gl.ONE,gl.ONE);
  if(nStar){ gl.useProgram(P.s.p); camU(P.s.u,s); gl.uniform3fv(P.s.u.mp,moonNow); gl.uniform1f(P.s.u.gmst,S.gm); gl.uniform1f(P.s.u.dpr,s); gl.bindVertexArray(VAO.star); gl.drawArrays(gl.POINTS,0,nStar); }
  issNow=opt.iss&&SAT.iss?SAT.issAt(now):null;
  if(opt.sats&&SAT.el){ const b=SAT.pos(now); if(!satV){satV=gl.createVertexArray();gl.bindVertexArray(satV);satV.b=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,satV.b);gl.bufferData(gl.ARRAY_BUFFER,b.byteLength,gl.DYNAMIC_DRAW);gl.enableVertexAttribArray(0);gl.vertexAttribPointer(0,4,gl.FLOAT,false,0,0);satN=b.length/4;}
    gl.bindBuffer(gl.ARRAY_BUFFER,satV.b);gl.bufferSubData(gl.ARRAY_BUFFER,0,b);gl.useProgram(P.k.p);camU(P.k.u,s);gl.uniform1f(P.k.u.px,3.6*s);gl.uniform3fv(P.k.u['pal[0]'],new Float32Array(hexes(SATG.map(g=>g[1])).flat()));gl.uniform1fv(P.k.u['vis[0]'],satA);
    { const t=SAT.trails(now,basis.ro,basis.F); if(!satV.t){satV.t=gl.createVertexArray();gl.bindVertexArray(satV.t);satV.tb=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,satV.tb);gl.bufferData(gl.ARRAY_BUFFER,t.byteLength,gl.DYNAMIC_DRAW);gl.enableVertexAttribArray(0);gl.vertexAttribPointer(0,4,gl.FLOAT,false,0,0);} gl.bindBuffer(gl.ARRAY_BUFFER,satV.tb);gl.bufferSubData(gl.ARRAY_BUFFER,0,t);gl.uniform1f(P.k.u.ln,1);gl.bindVertexArray(satV.t);gl.drawArrays(gl.LINES,0,satN*2);gl.uniform1f(P.k.u.ln,0); }
    gl.bindVertexArray(satV);gl.drawArrays(gl.POINTS,0,satN); }
  if(opt.borders&&lineCnt){ gl.useProgram(P.l.p); camU(P.l.u,s); gl.bindVertexArray(VAO.line); gl.drawArrays(gl.LINES,0,lineCnt); }
  gl.disable(gl.SCISSOR_TEST); labels(S.v);
}

/* ---------- Station spatiale et satellites ---------- */
const hidden=p=>{const r=basis.ro,d=p.map((a,i)=>a-r[i]),t=-dot(r,d)/dot(d,d);return t>0&&t<1&&Math.hypot(...r.map((a,i)=>a+d[i]*t))<.9995;};
const flat=p=>{const B=basis,v=p.map((a,i)=>a-B.ro[i]),z=dot(v,B.F);return z<.02?null:[cx+dot(v,B.R)/z*foc,cy-dot(v,B.U)/z*foc,z];};
function orbit(top,boxes){ issXY=null;
  const tag=(t,x,y,c)=>{lx.font='500 14px Barlow,system-ui,sans-serif';const w=lx.measureText(t).width,X=x+w>W-6?x-w-24:x;lx.strokeStyle='#000b';lx.lineWidth=3;lx.strokeText(t,X,y);lx.fillStyle=c;lx.fillText(t,X,y);boxes.push([X-4,y-10,X+w+4,y+10]);};
  if(issNow){ const pts=SAT.ring(now); lx.lineCap='round'; for(let i=1;i<pts.length;i++){ if(hidden(pts[i])||hidden(pts[i-1]))continue; const a=flat(pts[i-1]),b=flat(pts[i]); if(!a||!b)continue; lx.globalAlpha=i<=46?.12+.6*(i/46)**2:.2; lx.strokeStyle=i<=46?'#8dffc4':'#ffffff'; lx.lineWidth=i<=46?1.6:1; lx.beginPath();lx.moveTo(a[0],a[1]);lx.lineTo(b[0],b[1]);lx.stroke(); } lx.globalAlpha=1;
    const p=flat(issNow.p); if(p&&!hidden(issNow.p)){ const u=clamp(16/Math.max(p[2],.05),9,44),f=flat(pts[47]),an=f?Math.atan2(f[1]-p[1],f[0]-p[0]):0,on=SAT.lit(issNow.p,sunNow); if(p[1]<top){ lx.save();lx.translate(p[0],p[1]);if(u<15){lx.fillStyle='#8dffc433';lx.beginPath();lx.arc(0,0,u+5,0,7);lx.fill();}lx.rotate(an+Math.PI/2);drawISS(lx,u,on);lx.restore();issXY=[p[0],p[1],u];boxes.push([p[0]-u,p[1]-u*.6,p[0]+u,p[1]+u*.6]);tag('ISS',p[0]+u+8,p[1],'#8dffc4');} } }
  if(opt.sats&&SAT.el){ const b=SAT.pos(now); if(satPin>=0&&SAT.el[satPin].id!==satId)satPin=SAT.el.findIndex(e=>e.id===satId);
    if(satPin>=0&&!tour){ const r=SAT.tourDe(satPin,now),c=SATG[SAT.el[satPin].g][1],n=r.length-1; lx.strokeStyle=c;lx.lineWidth=1.6;lx.lineCap='round'; for(let i=1;i<=n;i++){ if(hidden(r[i])||hidden(r[i-1]))continue; const a=flat(r[i-1]),d=flat(r[i]); if(!a||!d)continue; lx.globalAlpha=.15+.65*(i/n)**1.5; lx.beginPath();lx.moveTo(a[0],a[1]);lx.lineTo(d[0],d[1]);lx.stroke(); } lx.globalAlpha=1; const q=r[n],p=hidden(q)?null:flat(q); if(p&&p[1]<top){lx.lineWidth=2;lx.beginPath();lx.arc(p[0],p[1],8,0,7);lx.stroke();} }
    SAT.el.forEach((e,i)=>{ if(satA[e.g]<.5||i!==satPin&&!/Tiangong|Hubble/.test(e.n))return; const q=[b[i*4],b[i*4+1],b[i*4+2]]; if(hidden(q))return; const p=flat(q); if(p&&p[1]<top-8&&p[1]>110)tag(e.n,p[0]+(i===satPin?13:9),p[1],SATG[e.g][1]); }); } }
function issCam(){ const a=SAT.issAt(now); return a?[clamp(a.la,-88,88),a.lo,tour?1:cam.h]:[cam.la,cam.lo,cam.h]; }
function goISS(h){ if(!SAT.iss)return; if(!tour)BRUIT.jouer('iss',800); follow=false; const a=SAT.issAt(now); go(a.la,a.lo,h); if(fly)fly.track='iss'; else follow='iss'; }
let issT=0;
const jour=t=>new Date(t).toLocaleDateString('fr-FR',{day:'numeric',month:'long'}), span=(a,b)=>'du '+jour(a)+' au '+jour(b);
function issInfo(){ if($('pi').hidden)return; const a=SAT.issInfo(now); if(!a){$('i1').textContent='Trajectoire en cours de chargement…';return;} const c=near(vec(a.la,a.lo),9);
  $('i1').textContent=Math.round(a.km)+' km d’altitude, '+(Math.round(a.v/100)*100).toLocaleString('fr-FR')+' km/h'; $('i2').textContent=(c?'Au-dessus de '+c.n+(land(c)&&land(c)!==c.n?', '+land(c):''):'Loin de toute grande ville')+(SAT.lit(a.p,sunNow)?' · en plein soleil':' · dans la nuit'); $('i3').textContent=a.est?'Position estimée : la trajectoire NASA couvre '+span(SAT.last().i0,SAT.last().i1)+'.':'Trajectoire officielle NASA.'; const x=$('id').getContext('2d');x.setTransform(1,0,0,1,0,0);x.clearRect(0,0,168,168);x.translate(84,84);x.rotate(-.35);drawISS(x,74,SAT.lit(a.p,sunNow)); }
function issPanel(o){ $('pi').hidden=!o; $('place').hidden=$('leg').hidden=o||!!tour; if(!o)follow=false; resize(); dirty=true; issInfo(); }
function openISS(){ close(); if(!$('pm').hidden)moonPanel(false); pin=null; opt.iss=1; $('ai').checked=true; issPanel(true); loadOrb().then(()=>{goISS(.75);issInfo();}); }
const orbA={}; function loadOrb(){ const p=[]; if(opt.iss)p.push(orbA.i=orbA.i||SAT.loadISS().catch(()=>{orbA.i=0})); if(opt.sats)p.push(orbA.s=orbA.s||SAT.load().catch(()=>{orbA.s=0})); return Promise.all(p).then(()=>{dirty=true;legK='';infoT=0;}); }

/* ---------- Lune ---------- */
let moonXY=null;
function moonAt(){ const B=basis,v=moonNow.map((a,i)=>a-B.ro[i]),z=dot(v,B.F),l=Math.hypot(...v); if(z<=0)return null; const d=v.map(a=>a/l),k=dot(B.ro,d); if(k<0&&dot(B.ro,B.ro)-k*k<1)return null; return [cx+dot(v,B.R)/z*foc,cy-dot(v,B.U)/z*foc,1.09/l*foc]; }
// place la caméra derrière la Terre, la Lune au-dessus à gauche
function moonCam(k='m'){ const m=MOON.at(now)[k],l=Math.hypot(...m),oy=Math.max(70,cy-Math.max(66,cy*.34))/foc,ox=-Math.min(W*.27,130)/foc,h=clamp(foc/(Math.min(W*.2,cy*.36))-1,4,HMAX); let la=-Math.asin(m[2]/l)/R,lo=Math.atan2(m[1],m[0])/R+180;
  for(let i=0;i<8;i++){ const F=vec(la,lo),v=m.map((a,k)=>a-F[k]*(1+h)),z=-dot(v,F),E=[-Math.sin(lo*R),Math.cos(lo*R),0],N=[F[1]*E[2]-F[2]*E[1],F[2]*E[0]-F[0]*E[2],F[0]*E[1]-F[1]*E[0]]; la=clamp(la+(oy-dot(v,N)/z)/R,-88,88); lo+=(ox-dot(v,E)/z)/R/Math.max(.2,Math.cos(la*R)); }
  return [la,((lo+540)%360+360)%360-180,h]; }
function goMoon(k='moon'){ follow=false; const c=moonCam(k==='sun'?'s':'m'); go(...c); if(fly)fly.track=k; else follow=k; }
const trackCam=()=>follow==='iss'||fly&&fly.track==='iss'?issCam():moonCam(follow==='sun'||fly&&fly.track==='sun'?'s':'m');
const day=(t,y)=>new Date(t).toLocaleDateString('fr-FR',{day:'numeric',month:'long',...(y?{year:'numeric'}:{})});
let moonT=0;
function moonInfo(){ if($('pm').hidden)return; const i=MOON.info(now),e=MOON.events(now); MOON.disk($('md'),now); $('mn').textContent=i.n; $('m1').textContent='Éclairée à '+Math.round(i.fr*100)+' %, à '+(Math.round(i.km/100)*100).toLocaleString('fr-FR')+' km';
  $('m2').textContent=e.full<e.nw?'Pleine lune le '+day(e.full)+', nouvelle le '+day(e.nw):'Nouvelle lune le '+day(e.nw)+', pleine le '+day(e.full);
  const K={total:'totale',partial:'partielle',annular:'annulaire'}; $('el').textContent='Éclipse de Lune '+K[e.lun.k]+', '+day(e.lun.t,1); $('es').textContent='Éclipse de Soleil '+K[e.sol.k]+', '+day(e.sol.t,1); }
function moonPanel(o){ $('pm').hidden=!o; $('bm').setAttribute('aria-expanded',o); $('place').hidden=$('leg').hidden=o||!!tour; if(!o)follow=false; resize(); dirty=true; moonInfo(); }
const jump=(t)=>{setPlay(false);live=false;now=t;dirty=true;infoT=0;shown='';};
$('bm').onclick=()=>{ const o=$('pm').hidden; close(); pin=null; BRUIT.jouer(o?'lune':'ferme'); if(!$('pi').hidden)issPanel(false); moonPanel(o); if(o)goMoon('moon'); else go(cam.la,cam.lo,homeH); };
$('ix').onclick=()=>issPanel(false); $('iv').onclick=openISS; $('ig').onclick=()=>goISS(.75); $('ih').onclick=$('iw').onclick=()=>paOpen(); $('bj').onclick=()=>paOpen('soir');
$('mx').onclick=()=>{ moonPanel(false); go(cam.la,cam.lo,homeH); };
$('el').onclick=()=>{ jump(MOON.events(now).lun.t-6e4); goMoon(); };
$('es').onclick=()=>{ const s=MOON.events(now).sol; ecOpen(s.t); };

/* ---------- Visite guidée ---------- */
function syncOpt(){ for(const [i,k] of [['on','names'],['ob','borders'],['om','moon'],...FXK])$(i).checked=!!opt[k]; setBg(opt.bg|0); borders(); loadOrb().then(()=>{if(tour&&tour.s&&tour.s.c==='iss'&&!follow&&!fly)goISS(1);}); }
const dureeV=v=>Math.round(v.S.reduce((t,e)=>t+2.2+e.b.reduce((a,b,k)=>a+(self.VOIX&&VOIX[e.id+'-'+k]||6)+1.1,0),0)/60);
// Cartes illustrées : p/apercus.webp réunit les images (3 par ligne, 560 × 350), dans cet ordre
const APER=['terre','espace','planetes','lieux','monuments','eclipse','ev','mb','ce','fu','ki','gc','ri','te','gi','tj','cl','sl','ancien']; let aper=null;
function carte(k,t,s,d,f){ const b=document.createElement('button'),c=document.createElement('canvas'),x=document.createElement('span'); b.className='ca'; c.width=560;c.height=350;c.setAttribute('aria-hidden','true'); x.append(Object.assign(document.createElement('b'),{textContent:t}),Object.assign(document.createElement('small'),{textContent:s})); b.append(c,x); if(d)b.append(Object.assign(document.createElement('i'),{textContent:d})); b.onclick=f;
  (aper||=DOUX.img('p/apercus.webp')).then(m=>{const i=APER.indexOf(k);c.getContext('2d').drawImage(m,i%3*560,Math.floor(i/3)*350,560,350,0,0,560,350);c.classList.add('ok');}).catch(()=>{aper=null;}); return b; }
const VSUR={terre:'Jour, nuit et villes',espace:'Satellites, Lune, Soleil',planetes:'Du Soleil à Neptune',lieux:'Les plus beaux reliefs',monuments:'De Paris à New York'};
function visites(el,sauf){ const l=VISITES.filter(v=>v.k!==sauf).map(v=>{const b=carte(v.k,v.n,VSUR[v.k],dureeV(v)+' min',()=>startTour(v.k));b.dataset.v=v.k;return b;}); if(sauf!=='ancien'){const b=carte('ancien','La Terre ancienne','Du monde actuel à la Pangée','Nouveau',()=>ancOpen());b.dataset.v='ancien';l.unshift(b);if(sauf)l.pop();} if(sauf!=='eclipse'){const b=carte('eclipse','Les éclipses','Vues de votre ville','',()=>ecOpen());b.dataset.v='eclipse';if(!sauf)l.push(b);} el.replaceChildren(...l); }
// fenêtre des visites et des lieux
let vsAv=null;
function vsOpen(o){ close(); BRUIT.jouer('ouvre'); vsAv=document.activeElement; $('vs').hidden=false; vsTab(o); $('vx').focus({preventScroll:true}); }
function vsTab(o){ for(const i of ['vl','vr'])$(i).hidden=i!==o; $('vo').querySelectorAll('button').forEach(b=>b.setAttribute('aria-pressed',b.dataset.o===o)); if(o==='vl')visites($('vl')); $('vl').parentNode.scrollTop=0; }
function startTour(k='terre',from){ if(tour)return; if(ec)ecClose(); $('fin').hidden=true; if(CIEL.on)skyClose(); if(SYS.on&&k!=='planetes')sysEnd(); TOUR=VISITES.find(v=>v.k===k).S; if(k==='terre')RELIEF.load(gl,prog,'ev').catch(()=>{}); gate(false); SOUND.start(); close(); if(!$('pm').hidden)moonPanel(false); if(!$('pi').hidden)issPanel(false);
  const keep={opt:{...opt},cam:{...cam},now,live,pin,speed,mode}; tour={k,i:-1,b:0,t:0,el:0,vd:5,run:true,keep,marks:[],old:[],sa:0,sc:0,th:0}; sndBtn(); pin=null; document.body.classList.add('touring'); $('tour').hidden=false; $('place').hidden=$('leg').hidden=true; setMode('h');
  $('td').innerHTML=TOUR.map(()=>'<i><b></b></i>').join(''); step(from|0); }
// étape personnalisée : la ville du fuseau de l'appareil
function homeStep(){ const c=homeCity; if(!c)return null; const v=c.v,t0=tour.keep.live?Date.now():tour.keep.now,a=alt(v,t0)>-.833,p=now; now=t0; const r=riseSet(v,c.z); now=p; const nx=a?r.t:r.r, h=nx&&hm(nx,c.z);
  return {t:t0,n:homeSure?'Vous êtes ici':'Vous êtes à peu près ici',c:[c.la*.96,c.lo,.8],b:[{x:(homeSure?'À '+c.n:'D’après votre fuseau horaire, vous êtes vers '+c.n+'. Là-bas')+', il est '+hm(t0,c.z)+' et il fait '+(a?'jour':'nuit')+(h&&(a?nx>t0:true)?'. Le Soleil s’y '+(a?'couche':'lève')+' à '+h:'')+'.',a:[{n:c.n,c:[c.la,c.lo],r:70}]}]}; }
function step(i,back){ if(i<0)i=0; if(i>=TOUR.length){const k=tour.k;endTour();return finV(k);} let s=TOUR[i]; if(s.home){ const h=homeStep(); if(!h)return step(i+(back?-1:1),back); s={...s,...h}; } if(tour.s)tour.old=tour.marks.filter(m=>m.age>0).map(m=>({...m,out:0})); tour.i=i; tour.s=s; follow=false; tour.marks=[]; if(!s.o.sats)satA.fill(0);
  Object.assign(opt,{wind:0,cur:0,planes:0,aur:0,bolts:0,bg:0,iss:0,sats:0,names:0,borders:0,moon:1},s.o); syncOpt();
  $('tt').textContent=s.n; $('tb').disabled=i===0; $('tn').setAttribute('aria-label',i===TOUR.length-1?'Explorer':'Étape suivante'); live=playing=false; now=s.t?+new Date(s.t):Date.now(); follow=false; beat(0); if(fly)SOUND.whoosh(fly.d+500); SOUND.scene(s.s); tourBtn(); }
const same=(a,b)=>a.n===b.n&&(a.l===b.l&&(a.c===b.c||a.c&&b.c&&String(a.c)===String(b.c)));
function beat(k){ const s=tour.s,b=s.b[k],id=s.id+'-'+k,nx=k+1<s.b.length?s.id+'-'+(k+1):TOUR[tour.i+1]?TOUR[tour.i+1].id+'-0':''; tour.id=id; tour.b=k; tour.t=tour.el=tour.e0=tour.vol=0; if(k===0)tour.sw=9e9; tour.vd=self.VOIX&&VOIX[id]||Math.max(4,1.5+b.x.length/15);
  tour.old=[...tour.old,...tour.marks.filter(m=>m.age>0&&!(b.a||[]).some(n=>same(n,m))).map(m=>({...m,out:0}))]; tour.marks=(b.a||[]).map((m,i)=>tour.marks.find(o=>same(o,m))||{...m,age:-i*450});
  if(b.sc)tour.sc=b.sc; if(b.sc===3)RELIEF.load(gl,prog,b.l||'ev').catch(()=>{}); { const n=TOUR[tour.i+1],l=n&&n.b[0].sc===3&&n.b[0].l; if(l)RELIEF.load(gl,prog,l).catch(()=>{}); } tour.beam=null; SOUND.say(id,nx,()=>{if(tour&&tour.id===id)tour.el=0;}); if(!tour.run)SOUND.pause(true);
  $('tx').textContent=b.x.replace(/(\d) (?=\d{3}|k?m\b|%)| (?=[:?!])/g,'$1\u00a0'); if(b.t)now=+new Date(b.t); dirty=true; resize(); if(b.p!==undefined)return sysBeat(b); const c=b.c||(k===0&&s.c); if(!c)return; if(c==='moon'||c==='sun')goMoon(c); else if(c==='iss'){fly=null;goISS(1);} else if(c[0]==='home'){const h=homeCity||{la:46,lo:3};go(h.la*.5,h.lo+c[1],c[2]);} else if(b.sc===3)survol(c[0],c[1]); else go(c[0],c[1],c[2]==='far'?homeH:c[2]>3?c[2]:c[2]*(W<600?1:.8),c[3]||0); }
function tourBtn(){ $('tp').innerHTML=tour.run?ICON.pause:ICON.play; $('tp').setAttribute('aria-label',tour.run?'Mettre la visite en pause':'Reprendre la visite'); }
function sndBtn(){ $('ts').innerHTML='<svg viewBox="0 0 24 24"><path d="M4 9.500v5h3.500L12 18.500v-13L7.500 9.500z"/>'+(SOUND.on&&SOUND.ctx?'<path d="M15.500 9a4.200 4.200 0 0 1 0 6M18 6.500a7.800 7.800 0 0 1 0 11"/>':'<path d="M16 9.500l5 5M21 9.500l-5 5"/>')+'</svg>'; $('ts').setAttribute('aria-label',SOUND.on&&SOUND.ctx?'Couper le son':'Activer le son'); }
function endTour(){ SOUND.end(); satA.fill(1); const k=tour.keep; tour=null; const sy=SYS.on; if(sy&&SYS.sel)SYS.focus(SYS.sel.k,1);  follow=false; playing=false; Object.assign(opt,k.opt); live=k.live; now=k.live?Date.now():k.now; pin=k.pin; setSpeed(k.speed); setMode(k.mode); setPlay(false); syncOpt(); document.body.classList.remove('touring'); $('tour').hidden=true; $('place').hidden=$('leg').hidden=false; legK=shown=''; resize(); if(sy){ Object.assign(cam,k.cam); sysKeep={now,live,mode,speed}; $('leg').hidden=true; setMode('y'); setSpeed(SPD[0][0]); if(SYS.real)SYS.setReal(false); if(SYS.sel)SYS.select(null); if(SYS.top)SYS.setTop(false); sysUI(); } else go(k.cam.la,k.cam.lo,k.cam.h); dirty=true; infoT=0; }
// étape dans le système solaire
function sysBeat(b){ if(!SYS.on){ sysEnter(); if(!b.p&&!b.top){sysUI();return;} }
  if(SYS.real!==!!b.real)SYS.setReal(!!b.real); const s=SYS.sel?SYS.sel.k:''; if(b.p){ if(s!==b.p&&SYS.top)SYS.setTop(false); SYS.focus(b.p,b.z); } else { if(s)SYS.select(null); if(SYS.top!==!!b.top)SYS.setTop(!!b.top); } sysUI(); }
function finV(k){ if(SYS.on)return; visites($('fv'),k); $('fin').hidden=false; }
$('fx').onclick=()=>$('fin').hidden=true;
const ease=k=>k<.5?4*k*k*k:1-(2-2*k)**3/2;
// vers un lieu en 3D : on s'éloigne de la Terre, on tourne, puis on plonge (tour.vol : 1 en haut, 2 en plongée)
function survol(la,lo){ tour.vol=1; tour.ou=[la,lo]; go(la,lo,homeH*.8); Object.assign(fly,{sep:1,up:0,d:1500+700*Math.min(1,Math.hypot(la-fly.a.la,fly.dl)/90)}); }
function tourTick(dt){ const s=tour.s,b=s.b[tour.b],full=tour.vd+1.1; if(tour.run)tour.el+=dt/1000;
  if(tour.vol===1&&!fly&&tour.run&&(RELIEF.k===(b.l||'ev')&&RELIEF.ok&&tour.sa===0||tour.el>full+12)){ tour.vol=2; go(...tour.ou,.05); fly.d=1700; SOUND.whoosh(2300); } if(tour.vol===2&&(!fly||fly.t>fly.d*.42))tour.vol=0; const p=clamp(tour.el/full,0,1);
  if(!fly&&(tour.run||tour.t<1)){ tour.t+=dt/1000; if(!b.sc&&!b.w){const v=b.v??s.v; now+=dt*3600*v; if(v)dirty=true;} }
  if(b.w&&tour.run&&!fly){ now=Date.UTC(2027,7,2)+(b.w[0]+(b.w[1]-b.w[0])*clamp((p-.25)/.75,0,1))*36e5; dirty=true; }
  if(SYS.on&&tour.run&&!SYS.moving){ SYS.cam.y+=dt*(b.p?4.5e-5:2.2e-5); dirty=true; }
  if(b.sc===3&&RELIEF.k!==(b.l||'ev')&&(tour.sa===0||tour.sc!==3)&&RELIEF.use(b.l||'ev'))tour.ev=0;
  if(b.e&&RELIEF.k===(b.l||'ev')){ const k=.5-.5*Math.cos(Math.PI*clamp((tour.el-tour.e0)/(full+.6-tour.e0),0,1)),[a,z]=b.e,c=RELIEF.cam,[x,y]=RELIEF.xy(...(b.at||RELIEF.D.at)); if(tour.vol){tour.e0=tour.el;tour.sw=0;} ['az','el'].forEach((n,i)=>c[n]=a[i]+(z[i]-a[i])*k); c.r=a[2]*Math.pow(z[2]/a[2],k); if(tour.sw<3000){ const D=RELIEF.D,q=1-ease(tour.sw/3000),m=D.mo&&!D.mo.loin; tour.sw+=dt; c.r*=Math.pow(Math.max(c.r*1.5,m?5:D.r*1.5)/c.r,q); c.el+=((m?42:34)-c.el)*q; c.az-=26*q; } const m=Math.min(1,dt/900); if(!tour.ev){tour.ev=1;c.x=x;c.y=y;RELIEF.reset();} c.x+=(x-c.x)*m;c.y+=(y-c.y)*m;c.z=RELIEF.D.mo&&b.h?RELIEF.hAt(c.x,c.y)+b.h[0]+(b.h[1]-b.h[0])*k:RELIEF.D.z; RELIEF.nuit=b.nt; }
  if(b.r&&tour.run&&!fly){ cam.lo=((cam.lo+b.r*dt/1000+540)%360)-180; dirty=true; }
  // simulation d'éclipse, en fondu par-dessus le globe
  tour.sa=clamp(tour.sa+(b.sc&&(b.sc!==3||RELIEF.k===(b.l||'ev')&&RELIEF.ok&&!tour.vol)?1:-1)*dt/900,0,1); if(b.sc===1)tour.th=b.q[0]+(b.q[1]-b.q[0])*(p*p*(3-2*p)*.5+p*.5); if(b.sc===2)now=ECLIPSE.peak()+ECLIPSE.lerp(b.q,p)*6e4; if(tour.sa>0)redraw=true;
  { const g=b.g||[1,1,1,1,1,1]; for(let i=0;i<7;i++){const d=(g[i]||0)-satA[i];if(Math.abs(d)>.004){satA[i]+=d*Math.min(1,dt/450);dirty=true;}} }
  const f=(tour.b+p)/s.b.length; [...$('td').children].forEach((e,i)=>e.firstChild.style.width=(i<tour.i?100:i>tour.i?0:f*100)+'%');
  $('tc').classList.toggle('vis',!!b.sc&&(b.sc!==3||tour.sa>.5)); $('tc').textContent=b.sc===3?'Vrai relief, sans exagération. Glissez pour tourner':(b.sc===1?'Schéma, tailles et distances non respectées':(b.sc===2?'Vu de Louxor, en accéléré, ':'')+new Date(now).toLocaleString('fr-FR',{day:'numeric',month:'long',year:'numeric',hour:'2-digit',minute:'2-digit',...(b.sc===2?{second:'2-digit'}:{})}));
  let mv=false; if(!fly)for(const m of tour.marks)if(m.age<6200){m.age+=dt;mv=true;} for(const m of tour.old){m.out+=dt;mv=true;} tour.old=tour.old.filter(m=>m.out<500); if(mv||b.bm)redraw=true;
  if(tour.run&&!fly&&!tour.vol&&tour.el>=Math.max(full,b.e?tour.e0+4.5:0)&&tour.t>=2.4){ if(tour.b+1<s.b.length)beat(tour.b+1); else step(tour.i+1); } }
/* Repères tracés sur le globe : dessin continu, puis le trait s'efface en partie pour laisser voir le lieu */
const DRAW=1500,REST=2600; // durée du tracé, début de l'effacement (ms)
function path3(m){ // points 3D réguliers le long du repère
  if(m.c){ const [la,lo]=typeof m.c==='function'?m.c(now):m.c,c=vec(la,lo),E=[-Math.sin(lo*R),Math.cos(lo*R),0],N=[c[1]*E[2]-c[2]*E[1],c[2]*E[0]-c[0]*E[2],c[0]*E[1]-c[1]*E[0]],o=project(c),d=Math.hypot(...c.map((v,i)=>v-basis.ro[i])),w=m.r/6371*(o?Math.max(1,18/(m.r/6371*foc/d)):1),n=180,cw=Math.cos(w),sw=Math.sin(w);
    return Array.from({length:n+1},(_,i)=>{const t=Math.PI/2-i/n*2*Math.PI,x=Math.cos(t),y=Math.sin(t);return c.map((v,j)=>v*cw+(E[j]*x+N[j]*y)*sw);}); }
  if(m.p3)return m.p3; const L=(typeof m.l==='function'?m.l():m.l).map(p=>vec(...p)),n=L.length,cl=dot(L[0],L[n-1])>.9999999,at=i=>cl?L[(i+n-1)%(n-1)]:L[clamp(i,0,n-1)],P=[];
  for(let i=0;i<n-1;i++){ const a=at(i-1),b=at(i),c=at(i+1),d=at(i+2); for(let q=0;q<24;q++){const t=q/24,v=b.map((x,j)=>.5*(2*x+(c[j]-a[j])*t+(2*a[j]-5*x+4*c[j]-d[j])*t*t+(3*x-a[j]-3*c[j]+d[j])*t*t*t)),h=Math.hypot(...v);P.push(v.map(x=>x/h));} } P.push(L[n-1]);
  // espacement régulier : le trait avance à vitesse constante
  const S=[0]; for(let i=1;i<P.length;i++)S.push(S[i-1]+Math.hypot(...P[i].map((x,j)=>x-P[i-1][j]))); const T=S[S.length-1],o=[]; let k=1; for(let i=0;i<=240;i++){const t=T*i/240; while(k<S.length-1&&S[k]<t)k++; const f=(t-S[k-1])/(S[k]-S[k-1]||1);o.push(P[k-1].map((x,j)=>x+(P[k][j]-x)*f));} return m.p3=o; }
function marks(top,boxes){ if(!tour)return; const placed=[];
  for(const m of [...tour.old,...tour.marks]){ if(m.age<=0)continue; const k=Math.min(1,m.age/DRAW),e=ease(k),out=m.out!==undefined?1-m.out/500:1,soft=1-.5*ease(clamp((m.age-REST)/1600,0,1)),al=out*soft;
    const A=path3(m),n=A.length-1,x=e*n,ix=Math.floor(x),Q=A.slice(0,ix+1).map(project); if(ix<n)Q.push(project(A[ix].map((v,j)=>v+(A[ix+1][j]-v)*(x-ix))));
    const line=(w,c,close)=>{lx.lineWidth=w;lx.strokeStyle=c;lx.beginPath();let on=false,gap=false;for(const p of Q){if(!p){on=false;gap=true;continue;}on?lx.lineTo(p[0],p[1]):lx.moveTo(p[0],p[1]);on=true;}if(close&&!gap)lx.closePath();lx.stroke();},done=k===1&&m.c;
    lx.lineCap=lx.lineJoin='round'; lx.globalAlpha=al*.5; line(5.5,'#000',done); lx.globalAlpha=al; line(2.6,'#ffd08a',done);
    const z=Q[Q.length-1],y=Q[Math.max(0,Q.length-6)]; if(m.f&&z&&y&&Q.length>6){ const g=Math.atan2(z[1]-y[1],z[0]-y[0]),r=Math.min(1,k*5); lx.fillStyle='#ffd08a';lx.beginPath();lx.moveTo(z[0]+Math.cos(g)*13*r,z[1]+Math.sin(g)*13*r);lx.lineTo(z[0]+Math.cos(g+2.4)*10*r,z[1]+Math.sin(g+2.4)*10*r);lx.lineTo(z[0]-Math.cos(g)*3*r,z[1]-Math.sin(g)*3*r);lx.lineTo(z[0]+Math.cos(g-2.4)*10*r,z[1]+Math.sin(g-2.4)*10*r);lx.fill(); }
    // étiquette : au-dessus, en dessous ou sur le côté, puis elle garde sa place
    const V=[]; for(let i=0;i<=n;i+=6){const p=project(A[i]);if(p&&p[0]>-30&&p[0]<W+30&&p[1]>-30&&p[1]<top+30)V.push(p);} if(m.n&&V.length>3&&k>.3){ lx.font='600 16px Barlow,system-ui,sans-serif'; const tw=lx.measureText(m.n).width+20,x0=Math.min(...V.map(p=>p[0])),x1=Math.max(...V.map(p=>p[0])),y0=Math.min(...V.map(p=>p[1])),y1=Math.max(...V.map(p=>p[1])),mx=(x0+x1)/2,my=(y0+y1)/2, U=[mx-tw/2,y0-36],D=[mx-tw/2,y1+9],Rr=[x1+11,my-14],Ll=[x0-tw-11,my-14],C=(m.c?[U,D,Rr,Ll]:[Rr,U,D,Ll]).concat([[mx-tw/2,my-14]]);
      const ok=([x,y])=>x>=8&&x+tw<=W-8&&y>=66&&y+28<=top-8,clear=([x,y])=>!placed.some(b=>x<b[2]&&x+tw>b[0]&&y<b[3]&&y+28>b[1]); if(m.side===undefined||!ok(C[m.side])){let i=C.findIndex(c=>ok(c)&&clear(c));if(i<0)i=C.findIndex(ok);m.side=i<0?undefined:i;} const [X,Y]=m.side===undefined?[clamp(mx-tw/2,8,W-tw-8),clamp(my-14,66,top-36)]:C[m.side];
      placed.push([X-4,Y-4,X+tw+4,Y+32]); boxes.push([X,Y,X+tw,Y+28]); lx.globalAlpha=out*(1-.2*(1-soft)/.5)*Math.min(1,(k-.3)*2.5); lx.fillStyle='#ffd08a'; lx.beginPath(); lx.roundRect?lx.roundRect(X,Y,tw,28,14):lx.rect(X,Y,tw,28); lx.fill(); lx.fillStyle='#10141c'; lx.fillText(m.n,X+10,Y+14.500); }
    lx.globalAlpha=1; } }
/* Orbites et signaux des satellites pendant la visite */
function satArt(){ if(!tour||!opt.sats||!SAT.el)return; const b=tour.s.b[tour.b]; lx.lineCap='round';
  if(b.rg)for(const g of b.rg){ const e=ease(clamp((tour.el-.6)/2.6,0,1)),a=[.62,.62,.26,.75][g]*satA[g]; lx.strokeStyle=SATG[g][1]; for(const r of SAT.rings(g,now)){ const n=r.length-1,m=Math.floor(n*e); for(let i=1;i<=m;i++){ if(hidden(r[i])||hidden(r[i-1]))continue; const p=flat(r[i-1]),q=flat(r[i]); if(!p||!q)continue; lx.globalAlpha=a*(g===3?1:.25+.75*i/n)*clamp(1.5-(q[2]-1)/(cam.h+6),.35,1); lx.lineWidth=g===2?1:1.5; lx.beginPath();lx.moveTo(p[0],p[1]);lx.lineTo(q[0],q[1]);lx.stroke(); } } } lx.globalAlpha=1;
  if(b.bm&&homeCity&&tour.el>1.2&&!fly){ const h=homeCity.v,B=SAT.pos(now),at=i=>[B[i*4],B[i*4+1],B[i*4+2]],up=p=>{const d=p.map((v,i)=>v-h[i]);return dot(d,h)/Math.hypot(...d);},seen=p=>{const f=flat(p);return f&&!hidden(p)&&f[0]>14&&f[0]<W-14&&f[1]>70&&f[1]<Ht-barH()-14&&f;};
    let L=(tour.beam||[]).filter(i=>up(at(i))>.12&&seen(at(i))); if(L.length<4)SAT.el.forEach((e,i)=>{ if(e.g>1||L.length>=4||L.includes(i))return; const p=at(i); if(up(p)>.2&&seen(p)&&L.every(j=>{const q=at(j);return dot(p,q)/Math.hypot(...p)/Math.hypot(...q)<.93;}))L.push(i); }); tour.beam=L;
    const o=project(h); if(o){ L.forEach((i,k)=>{ const p=flat(at(i)),e=ease(clamp((tour.el-1.4-k*.45)/.9,0,1)); if(!p||!e)return; const c=SATG[SAT.el[i].g][1]; lx.strokeStyle=c; lx.globalAlpha=.55; lx.lineWidth=1.5; lx.beginPath();lx.moveTo(p[0],p[1]);lx.lineTo(p[0]+(o[0]-p[0])*e,p[1]+(o[1]-p[1])*e);lx.stroke(); lx.globalAlpha=1; lx.beginPath();lx.arc(p[0],p[1],8,0,7);lx.stroke(); if(e===1)for(let w=0;w<3;w++){const t=(tour.el*.55+w/3+k*.11)%1;lx.fillStyle='#fff';lx.globalAlpha=Math.sin(t*Math.PI);lx.beginPath();lx.arc(p[0]+(o[0]-p[0])*t,p[1]+(o[1]-p[1])*t,2.4,0,7);lx.fill();} lx.globalAlpha=1; });
      const t=(tour.el*.7)%1; lx.strokeStyle='#ffd08a';lx.lineWidth=2;lx.globalAlpha=1-t;lx.beginPath();lx.arc(o[0],o[1],5+t*16,0,7);lx.stroke();lx.globalAlpha=1;lx.fillStyle='#ffd08a';lx.beginPath();lx.arc(o[0],o[1],4.5,0,7);lx.fill();lx.font='600 16px Barlow,system-ui,sans-serif';lx.strokeStyle='#000c';lx.lineWidth=4;const w=lx.measureText(homeCity.n).width,x=clamp(o[0]-w/2,8,W-w-8);lx.strokeText(homeCity.n,x,o[1]+20);lx.fillText(homeCity.n,x,o[1]+20); } } }
/* Simulation d'éclipse */
const scUn=()=>Math.min(W/2,(Ht-barH())/3), scOn=()=>evF?evF.a>0:tour&&tour.sa>0, scAl=()=>evF?evF.a:tour.sa;
function drawScene(s){ if(evF||tour.sc===3){ RELIEF.draw(scAl(),W,Ht,evF?Ht-30:Ht-barH(),(t,al,w,h)=>{gl.viewport(0,0,cv.width,cv.height);gl.enable(gl.BLEND);gl.blendColor(0,0,0,al);gl.blendFunc(gl.CONSTANT_ALPHA,gl.ONE_MINUS_CONSTANT_ALPHA);gl.useProgram(P.c.p);gl.uniform1i(P.c.u.t,9);gl.uniform2f(P.c.u.k,w/cv.width/cv.width,h/cv.height/cv.height);gl.uniform1f(P.c.u.s,w<cv.width?1.1:0);gl.uniform2f(P.c.u.m,(w-.5)/cv.width,(h-.5)/cv.height);gl.activeTexture(gl.TEXTURE9);gl.bindTexture(gl.TEXTURE_2D,t);gl.bindVertexArray(VAO.none);gl.drawArrays(gl.TRIANGLES,0,3);gl.bindVertexArray(null);gl.disable(gl.BLEND);}); return; }
  const p=P.e,u=p.u; gl.useProgram(p.p); gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA); gl.uniform1i(u.tDay,0);gl.uniform1i(u.tNight,1);gl.uniform1i(u.tMoon,10); [[0,TX.d],[1,TX.n],[10,TX.moon]].forEach(([i,t])=>{gl.activeTexture(gl.TEXTURE0+i);gl.bindTexture(gl.TEXTURE_2D,t||null);});
  gl.uniform2f(u.ctr,cx*s,(Ht-cy)*s);gl.uniform1f(u.un,scUn()*s);gl.uniform1f(u.al,tour.sa);gl.uniform1f(u.tm,performance.now()/1000%1000);gl.uniform1f(u.th,tour.th);gl.uniform1i(u.md,tour.sc); const e=ECLIPSE.seen(now); gl.uniform1f(u.fr,e.fr);gl.uniform1f(u.rr,e.rr);gl.uniform2f(u.mo,...e.mo); gl.uniform3f(u.hz,-99,0,1); gl.bindVertexArray(VAO.none);gl.drawArrays(gl.TRIANGLES,0,3); gl.bindVertexArray(null); }
// pendant la visite : l'ombre avance sur le globe, et un encadré montre le Soleil vu de Louxor au même instant
const LOUXOR=ECLIPSE.lieu(25.69,32.64); let tvA=0,TVB=null;
function tvTrou(){ const b=tour&&tour.s&&tour.s.id==='21'&&tour.s.b[tour.b]; if(!b||!b.w||tour.sa>0||fly){tvA=0;return null;} tvA=Math.min(1,tvA+.05); const w=W<760?Math.min(W*.44,190):330,h=w*(W<760?.86:.72); return [W-w-(W<760?12:24),W<760?64:72,w,h]; }
function tvCadre(){ const r=tvTrou(); if(!r)return; const [x,y,w,h]=r,e=ECLIPSE.vu(now,LOUXOR); lx.clearRect(x,y,w,h); lx.save(); lx.beginPath();lx.rect(x,y,w,h);lx.clip(); lx.font='600 14px Barlow,system-ui,sans-serif'; lx.shadowColor='#000';lx.shadowBlur=6; lx.fillStyle='#ffd08a';lx.fillText('Vu de Louxor',x+10,y+16);lx.fillStyle='#fff';lx.fillText(e.fr>0?ecPct(e.fr)+' caché':'Soleil entier',x+10,y+h-15); lx.restore(); lx.strokeStyle='#ffffff8c';lx.lineWidth=1.5;lx.strokeRect(x,y,w,h); }
function sceneLabels(){ if(evF||tour.sc===3){RELIEF.labels(lx,clamp(scAl()*2-1,0,1));return;} const u=scUn(),a=clamp(tour.sa*2-1,0,1),T=(t,x,y)=>{lx.font='600 16px Barlow,system-ui,sans-serif';lx.globalAlpha=a;lx.strokeStyle='#000b';lx.lineWidth=4;lx.strokeText(t,cx+x*u,cy-y*u);lx.fillStyle='#fff';lx.fillText(t,cx+x*u,cy-y*u);lx.globalAlpha=1;}; if(tour.sc===2){ const e=ECLIPSE.vu(now,LOUXOR); lx.globalAlpha=a; lx.shadowColor='#000';lx.shadowBlur=8; lx.font='600 17px Barlow,system-ui,sans-serif';lx.fillStyle='#fff';lx.fillText('Louxor, '+hm(now,'Africa/Cairo'),18,34);lx.font='500 15px Barlow,system-ui,sans-serif';lx.fillStyle='#ffd08a';lx.fillText(ecPct(e.fr)+' du Soleil caché',18,56);lx.shadowBlur=0;lx.globalAlpha=1;return; } if(tour.sc!==1)return; const th=tour.th,c=Math.cos(th)*1.62,X=Math.sin(th)*1.62,Y=-.85+c*.6; T('Soleil',-.92,1.02); T('Lune',X+.24,Y); T('Terre',-.92,-1.0); if(Math.abs(th)<.2){const k=1.95/(1.95-c*.6)*X;T('Ombre',clamp(X*1.5+.16,-.6,.45),-.22);} }
$('bt').onclick=()=>vsOpen('vl'); $('be').onclick=()=>vsOpen('vr'); $('vx').onclick=close; $('vs').onclick=e=>{if(e.target===$('vs'))close();}; $('vo').onclick=e=>{const o=e.target.dataset.o;if(o)vsTab(o);}; $('vs').addEventListener('keydown',e=>{ if(e.key!=='Tab')return; const l=[...$('vs').querySelectorAll('button')].filter(b=>b.offsetParent),a=l[0],z=l[l.length-1]; if(e.shiftKey&&document.activeElement===a){z.focus();e.preventDefault();}else if(!e.shiftKey&&document.activeElement===z){a.focus();e.preventDefault();} }); $('ts').onclick=()=>{SOUND.start();SOUND.toggle();sndBtn();if(!tour.run)SOUND.pause(true);};
const move=d=>{ tour.run=true; SOUND.pause(false); step(tour.i+d,d<0); }; $('tq').onclick=endTour; $('tn').onclick=()=>move(1); $('tb').onclick=()=>move(-1); $('tp').onclick=()=>{tour.run=!tour.run;SOUND.pause(!tour.run);tourBtn();};
$('ez').onclick=()=>ecOpen(); $('bk').onclick=()=>ecOpen();

/* ---------- Écran d'entrée ---------- */
let homeSure=false;
// la Terre ancienne : elle emprunte la toile et l'image intermédiaire du globe
ANCIEN.init(gl,{sale:()=>{const d=dirty;dirty=false;return d;},cible:()=>{target();gl.bindFramebuffer(gl.FRAMEBUFFER,fbo.f);},tri:()=>{gl.bindVertexArray(VAO.none);gl.drawArrays(gl.TRIANGLES,0,3);},
  montre:k=>{ gl.bindFramebuffer(gl.FRAMEBUFFER,null);gl.viewport(0,0,cv.width,cv.height);gl.useProgram(P.c.p);gl.uniform1i(P.c.u.t,9);gl.uniform2f(P.c.u.k,k/cv.width,k/cv.height);gl.uniform1f(P.c.u.s,k<1?.7:0);gl.uniform2f(P.c.u.m,(cv.width*k-.5)/cv.width,(cv.height*k-.5)/cv.height);gl.activeTexture(gl.TEXTURE9);gl.bindTexture(gl.TEXTURE_2D,fbo.t);gl.bindVertexArray(VAO.none);gl.drawArrays(gl.TRIANGLES,0,3);gl.bindVertexArray(null); },
  toile:()=>[lx,dpr],ville:()=>homeCity,cam:()=>cam,partage:()=>pgOpen(),fini:()=>{BRUIT.jouer('ferme');shown='';dirty=true;infoT=0;resize();const b=$('gate').hidden?null:$('gs');b&&b.focus({preventScroll:true});}});
function ancOpen(a,v){ if(!ready||tour||evF||ec||SYS.on||CIEL.on||ANCIEN.on)return; BRUIT.jouer('vole'); close(); $('fin').hidden=true; if(!$('pi').hidden)issPanel(false); if(!$('pm').hidden)moonPanel(false); if(playing)setPlay(false); vel=fly=null; pts.clear(); gate(false); return ANCIEN.ouvre(a,v); }
$('ba').onclick=()=>ancOpen();
function gate(o){ if(o)visites($('gv')); if($('gate').hidden===!o)return; $('gate').hidden=!o; document.body.classList.toggle('gated',o); if(!o&&accQ<1)fin=finMax=clamp(Math.sqrt(8e5/(cv.width*cv.height))*accQ*1.2,.4,fin); resize(); if(o)cam.h=homeH; dirty=true; }
function setHome(c,sure,geo){ homeCity=c; homeSure=sure; $('gq').value=sure?c.n:''; $('gx').hidden=!sure; $('gk').hidden=sure;
  $('gh').textContent=!c?'':sure?(geo?'Ville trouvée par votre position. ':'')+'La visite y passera.':'Sans choix, la visite partira de '+c.n+', d’après votre fuseau horaire.'; }
const saveHome=c=>{try{c?localStorage.setItem('terre-chez',JSON.stringify([c.n,c.la,c.lo,c.p,c.i,c.z,c.g||''])):(localStorage.removeItem('terre-chez'),localStorage.removeItem('terre-ville'))}catch(e){}};
const mkCity=(a,z)=>({n:a[0],la:a[1],lo:a[2],p:a[3],i:a[4],z,k:9,g:a[6]||'',s:[norm(a[0])],v:vec(a[1],a[2])});
let guess=null,villes=[],geoOn=0;
/* ---------- Passages de la Station au-dessus de chez soi ---------- */
let paN=0,paAv=null,paL=null,paM=null,paHaut=null;
const ROS8=['nord','nord-est','est','sud-est','sud','sud-ouest','ouest','nord-ouest'], vers=a=>{const n=ROS8[Math.round(a/45)%8];return (/^[eo]/.test(n)?'l’':'le ')+n;}, au=a=>{const n=ROS8[Math.round(a/45)%8];return (/^[eo]/.test(n)?'à l’':'au ')+n;};
const paH=h=>h>=65?'presque au-dessus de votre tête':h>=40?'haut dans le ciel':h>=22?'à mi-hauteur':'bas sur l’horizon';
const paZ=()=>fuseau(homeCity.la,homeCity.lo,homeCity.v,homeCity);
function paJour(t,z){ const k=x=>fmt(z,{year:'numeric',month:'2-digit',day:'2-digit'}).format(x),h=+fmt(z,{hour:'2-digit',hourCycle:'h23'}).format(t).replace(/\D/g,''),m=h<5?' dans la nuit':h<12?' matin':h>=17?' soir':' après-midi'; if(k(t)===k(Date.now()))return h<5?'Cette nuit':h<12?'Ce matin':h>=17?'Ce soir':'Cet après-midi'; if(k(t)===k(Date.now()+864e5))return 'Demain'+m; return fmt(z,{weekday:'long',day:'numeric',month:'long'}).format(t).replace(/^./,x=>x.toUpperCase()); }
let paK='iss',paRet=false;
function paOpen(k='iss'){ paK=k; paRet=false; $('pah2').textContent=k==='soir'?'Ce soir':'Passages de la Station'; $('pal1').textContent=k==='soir'?'Vu de ':'Au-dessus de '; close(); BRUIT.jouer('ouvre'); paAv=document.activeElement; $('pa').hidden=false; $('pax').focus({preventScroll:true}); paVille(false); paCalcul(); }
function paFerme(){ if($('pa').hidden)return; $('pa').hidden=true; paN++; paAv&&paAv.focus&&paAv.focus({preventScroll:true}); }
function paVille(o){ $('paq').hidden=!o; $('pac').hidden=o; if(o){ $('pai').value='';$('par').replaceChildren();$('pam').textContent='';villesOK();$('pai').focus(); } $('pab').textContent=o?'Annuler':'Changer'; $('pab').setAttribute('aria-expanded',o); }
function paChoix(c,geo){ setHome(c,true,geo); saveHome(geo?null:c); dirty=true; infoT=0; paVille(false); paCalcul(); }
function paLoc(){ if(!GEO){$('pam').textContent='La localisation n’est pas disponible ici.';return;} $('pam').textContent='Recherche de votre position…'; navigator.geolocation.getCurrentPosition(async p=>{ await villesOK(); if($('paq').hidden)return; const {latitude:la,longitude:lo}=p.coords,c=nearIn(cities.concat(villes),la,lo); paChoix({...c,la,lo,v:vec(la,lo),z:zone},true); },e=>{$('pam').textContent=e.code===1?'Position non autorisée. Cherchez votre ville.':'Position introuvable. Cherchez votre ville.';},{maximumAge:6e5,timeout:15000}); }
// en quittant le ciel ouvert depuis une fenêtre, on y revient
function cielFin(){ skyClose(); if(paRet){paRet=false;$('pa').hidden=false;$('pax').focus({preventScroll:true});} }
const paE=(t,x,k)=>{const e=document.createElement(t);if(x)e.textContent=x;if(k)e.className=k;return e;};
function paVers(t,n){ paFerme(); if(!$('pi').hidden)issPanel(false); pin=null; evSel=null; paRet=true; skyOpen(t,n); }
async function soirCalcul(){ const n=++paN,c=homeCity,el=$('pac'),ms=Date.now(); $('pav').textContent=c.n; paHaut=null; el.replaceChildren(paE('p','Un instant…')); await new Promise(r=>setTimeout(r,30)); if(n!==paN)return;
  const z=paZ(),N=SOIR.nuit(c.la,c.lo,ms),h=t=>hm(t,z),P=N.polaire==='jour'?[]:SOIR.planetes(N),L=N.polaire==='jour'?null:SOIR.lune(N),E=SOIR.eclipse(c.la,c.lo,ms),O=[],R=[];
  const attente=(p,d)=>Promise.race([p.catch(()=>null),new Promise(r=>setTimeout(()=>r(null),d))]);
  const [I,m]=await Promise.all([N.polaire==='jour'?[]:attente((async()=>{if(!SAT.iss)await SAT.loadISS();return PASSAGES.liste(c.la,c.lo,N.de,N.lever);})(),6000),attente(METEO.lieu(c.la,c.lo,c.al!=null?c:null),3500)]); if(n!==paN)return;
  const nuitDite=N.de===ms&&+h(ms).slice(0,2)<6; $('pah2').textContent=nuitDite?'Cette nuit':'Ce soir';
  if(!homeSure)O.push(paE('p','Votre position n’est pas connue : c’est calculé pour '+c.n+'. Touchez « Changer » pour choisir votre ville.','paw'));
  // le ciel : couvert ou non pendant les six premières heures de nuit
  const S=[]; if(m)for(let t=N.noir&&N.noir>N.de?N.noir:N.de;t<=Math.min(N.lever,(N.noir||N.de)+216e5);t+=36e5){const e=METEO.etat(m,t);if(e)S.push({t,...e});}
  const H=paE('div','','pah'),moy=S.reduce((a,b)=>a+b.N,0)/S.length,pl=S.filter(e=>e.p>=.3).length,cl=S.find(e=>e.N<40&&e.p<.1),su=nuitDite?'cette nuit':'ce soir'; let ti,tx='';
  if(N.polaire==='jour'){ti='Le Soleil ne se couche pas';tx='À cette saison, il fait jour toute la nuit ici.';} else if(N.polaire&&!S.length){ti='C’est la nuit polaire';tx='Le Soleil ne se lève pas en ce moment.';}
  else if(!S.length)ti=N.coucher>ms?'Coucher du Soleil à '+h(N.coucher):'Il fait nuit';
  else if(moy<35&&!pl){ti='Ciel dégagé '+su;tx='Une belle nuit pour regarder les étoiles.';}
  else if(moy<72&&pl<S.length/2){ti='Quelques nuages '+su;tx='Il y aura de quoi voir entre les nuages.';}
  else {ti=(pl>=S.length/2?METEO.mots({...S[0],p:1,O:false},true).g==='neige'?'Neige prévue ':'Pluie prévue ':'Ciel couvert ')+su;tx=cl?'Une éclaircie est prévue vers '+h(cl.t)+'.':'Les nuages risquent de cacher le ciel.';}
  if(N.polaire==='nuit'&&S.length)tx+=' C’est la nuit polaire : le Soleil ne se lève pas.'; H.append(paE('b',ti)); if(tx)H.append(paE('p',tx)); const F=paE('div','','paf'),f=(a,b)=>{const e=paE('span');e.append(paE('small',a),paE('b',b));F.append(e);}; if(N.coucher&&!N.flou)f('Coucher',h(N.coucher)); if(N.noir)f('Étoiles dès',h(N.noir)); if(!N.polaire)f('Lever',h(N.lever)); if(S.length)f('Air',Math.round(S[0].T)+' °C'); H.append(F); O.push(H);
  // ce qu'on peut voir, dans l'ordre de la nuit
  const fin=v=>v.z.t>=N.lever-54e5?'':'jusqu’à '+h(v.z.t); for(const p of P)R.push({t:p.q.t,d:p.a.t,n:p.n,s:[p.m<-1.5?'très brillante':p.m<.6?'bien visible':'discrète',au(p.q.az),fin(p)],f:()=>paVers(p.q.t,p.n),g:p.n==='Jupiter'||p.n==='Mars'||p.n==='Mercure'});
  if(L){const i=MOON.info(L.q.t);R.push({t:L.q.t,d:L.a.t,n:'Lune',s:[i.n.toLowerCase(),au(L.q.az),fin(L)],f:()=>paVers(L.q.t,'Lune'),lune:1});}
  for(const p of (I||[]).filter(p=>p.vis))R.push({t:p.va.t,d:p.va.t,n:'Station spatiale',s:[Math.max(1,Math.round((p.vz.t-p.va.t)/6e4))+' min',paH(p.vm.al)],f:()=>{paCiel(p);paRet=true;}});
  R.sort((a,b)=>a.d-b.d); if(R.length)O.push(paE('h3','À voir'));
  for(const r of R){ const e=paE('button','','el'),s=paE('span'),k=paE('time',r.d<=ms+6e4?'Déjà là':h(r.d)); if(r.g)r.s[0]=r.s[0].replace('brillante','brillant').replace('discrète','discret'); s.append(paE('b',r.n),paE('small',r.s.filter(Boolean).join(' · '))); e.append(k,s); if(r.lune){const q=paE('canvas');q.width=q.height=72;MOON.disk(q,r.t);e.append(q);} e.onclick=r.f; O.push(e); }
  if(!R.length&&N.polaire!=='jour')O.push(paE('p','Ni la Lune, ni les planètes, ni la Station ne sont visibles : restent les étoiles.'));
  if(!P.length&&R.length)O.push(paE('p','Aucune planète visible à l’œil nu.','pan'));
  if(!L&&N.polaire!=='jour')O.push(paE('p','La Lune reste sous l’horizon : le ciel sera plus sombre, idéal pour les étoiles.','pan'));
  O.push(paE('h3','Prochaine éclipse visible d’ici')); { const e=paE('button','','el'),s=paE('span'),j=Math.round((E.quand-ms)/864e5); s.append(paE('b',fmt(z,{day:'numeric',month:'long',year:'numeric'}).format(E.quand)),paE('small',(E.sol?'Soleil, '+(E.x.tot?'totale':E.x.ann?'annulaire':'caché à '+ecPct(E.x.fv)):'Lune, '+(E.tot?'totale':'partielle'))+' · dans '+(j>60?Math.round(j/30.4)+' mois':j>1?j+' jours':'quelques heures'))); e.append(s); e.onclick=E.sol?()=>{paFerme();ecOpen(E.t,c);}:()=>paVers(E.quand,'Lune'); O.push(e); }
  O.push(paE('p','Heures de '+c.n+'. Touchez une ligne pour la voir dans le ciel.','pan')); el.replaceChildren(...O); el.scrollTop=0; }
async function paCalcul(){ if(paK==='soir')return soirCalcul().catch(e=>{console.error(e);$('pac').replaceChildren(paE('p','Le calcul n’a pas abouti. Fermez, puis réessayez.'));}); const n=++paN,c=homeCity,el=$('pac'),mk=(t,x,k)=>{const e=document.createElement(t);if(x)e.textContent=x;if(k)e.className=k;return e;}; $('pav').textContent=c.n; paHaut=null; el.replaceChildren(mk('p','Calcul des prochains passages…'));
  let L; try{ if(!SAT.iss)await SAT.loadISS(); L=await PASSAGES.liste(c.la,c.lo,Date.now(),Date.now()+10*864e5); }catch(e){ if(n===paN)el.replaceChildren(mk('p','La trajectoire de la Station n’a pas pu être chargée. Vérifiez la connexion, puis réessayez.')); return; } if(n!==paN)return;
  let m=null; try{m=await Promise.race([METEO.lieu(c.la,c.lo,c.al!=null?c:null),new Promise(r=>setTimeout(r,2500))]);}catch(e){} if(n!==paN)return;
  const z=paZ(),V=L.filter(p=>p.vis),q=L[0],fin=SAT.last().i1,date=t=>fmt(z,{day:'numeric',month:'long'}).format(t), ciel=t=>{const e=m&&METEO.etat(m,t);return !e?'':e.p>=.5?'Pluie prévue':e.N>75?'Ciel couvert prévu':e.N>35?'Quelques nuages prévus':'Ciel dégagé prévu';}, dur=p=>Math.max(1,Math.round((p.vz.t-p.va.t)/6e4)), N=[];
  if(!homeSure)N.push(mk('p','Votre position n’est pas connue : ce calcul est fait pour '+c.n+'. Touchez « Changer » pour choisir votre ville.','paw'));
  if(V.length){ const p=V[0],h=mk('div','','pah'),b=mk('button','Voir son trajet dans le ciel','pat'); h.append(mk('span','Prochain passage visible à l’œil nu'),mk('b',paJour(p.va.t,z)+' à '+hm(p.va.t,z)),paHaut=mk('i','')); paHaut.dataset.t=p.va.t; paHaut.dataset.z=p.vz.t;
    h.append(mk('p','Regardez '+au(p.va.az)+' : un point très brillant, sans clignotement, '+(vers(p.va.az)!==vers(p.vz.az)?'file vers '+vers(p.vz.az):p.vz.al<p.va.al?'descend vers l’horizon':'monte dans le ciel')+' pendant '+dur(p)+' min. Il passe '+paH(p.vm.al)+'.')); const w=ciel(p.vm.t); if(w)h.append(mk('p',w+'.','pam')); b.onclick=()=>paCiel(p); h.append(b); N.push(h);
    if(V.length>1){ N.push(mk('h3','Ensuite')); for(const p of V.slice(1,9)){ const e=mk('button','','el'),s=mk('span'); s.append(mk('b',paJour(p.va.t,z)+' à '+hm(p.va.t,z)),mk('small',[dur(p)+' min',paH(p.vm.al),ciel(p.vm.t).toLowerCase().replace(' prévus','').replace(' prévue','').replace(' prévu','')].filter(Boolean).join(' · '))); e.append(s); e.onclick=()=>paCiel(p); N.push(e); } } }
  else N.push(mk('p',Math.abs(c.la)>62&&!L.length?'La Station ne passe pas au-dessus de cette région : son orbite ne dépasse pas 52° de latitude.':'Aucun passage visible à l’œil nu d’ici le '+date(fin)+'. Il faut qu’il fasse nuit chez vous et que la Station soit encore au soleil.','paw'));
  if(q&&q!==V[0])N.push(mk('p','Elle passe aussi au-dessus de vous '+paJour(q.a,z).replace(/^./,x=>x.toLowerCase()).replace(/^(lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche)/,'$1')+' à '+hm(q.a,z)+', mais '+(q.jour?'il fait jour':'elle est dans l’ombre de la Terre')+' : on ne la voit pas.','pan'));
  if(L.length)N.push(mk('p','Heures de '+c.n+'. Trajectoire officielle NASA, connue jusqu’au '+date(fin)+'.','pan')); el.replaceChildren(...N); $('pac').scrollTop=0; paTic(); }
function paTic(){ if(!paHaut)return; const x=paHaut.dataset.t-Date.now(),f=paHaut.dataset.z-Date.now(); if(f<0){paHaut=null;paCalcul();return;} const j=Math.floor(x/864e5),h=Math.floor(x/36e5)%24,m=Math.floor(x/6e4)%60,s=Math.floor(x/1e3)%60; paHaut.textContent=x<0?'Elle passe en ce moment, levez les yeux !':'Dans '+(j?j+' j '+h+' h':h?h+' h '+String(m).padStart(2,'0'):m?m+' min '+String(s).padStart(2,'0')+' s':s+' s'); }
setInterval(()=>{if(!$('pa').hidden&&!document.hidden)paTic();},1000);
function paCiel(p){ paFerme(); paRet=true; if(!$('pi').hidden)issPanel(false); pin=null; evSel=null; const z=paZ(),P=p.p.map(o=>({az:o.az,al:o.al,vis:o.vis})),i=p.p.findIndex(o=>o.vis),k=p.p.length-1-[...p.p].reverse().findIndex(o=>o.vis); P[i].n=hm(p.va.t,z);P[k].n=hm(p.vz.t,z); skyOpen(p.vm.t,'ISS'); const f=()=>{if(CIEL.on)CIEL.trace=P;else if(!starsRaw)setTimeout(f,100);}; f(); }
$('pax').onclick=paFerme; $('pa').onclick=e=>{if(e.target===$('pa'))paFerme();}; $('pab').onclick=()=>paVille($('paq').hidden); $('pag').onclick=paLoc; $('pai').oninput=()=>{const q=$('pai').value;if(q.trim())cityList($('par'),q,c=>paChoix(c),6);else $('par').replaceChildren();}; $('pai').onkeydown=e=>{if(e.key==='Enter'){const b=$('par').querySelector('button');b&&b.click();}};
/* ---------- Partager une vue : un lien qui la rouvre, et son image ---------- */
const LIENK=()=>['names','borders','moon',...FXK.map(x=>x[1])];
// une position obtenue par GPS n'est jamais mise dans un lien : on donne la ville la plus proche
function lienVille(c){ const v=nearIn(cities.concat(villes),c.la,c.lo)||c; return [v.la,v.lo]; }
function lienFait(){ const p=new URLSearchParams(),n=(x,d=2)=>+(+x).toFixed(d); p.set('t',Math.round(now/1000).toString(36));
  if(ANCIEN.on){p.set('v','ancien');p.set('a',ANCIEN.age);p.set('c',[n(ANCIEN.cam.la,1),n(ANCIEN.cam.lo,1)].join());}
  else if(ec){p.set('v','eclipse');p.set('p',lienVille(ec.c).join());p.set('t',Math.round(ec.e.t/1000).toString(36));}
  else if(evF){const e=evF;p.set('v','lieu');p.set('k',e.k);p.set('c',[n(((e.ga%360)+360)%360,1),n(e.ge,1),n(e.gr,3),n(e.gx,3),n(e.gy,3),n(e.gh||0,3),+!!RELIEF.nuit].join());}
  else if(SYS.on){p.set('v','planetes');if(SYS.sel)p.set('k',SYS.sel.k);if(SYS.top)p.set('h',1);}
  else if(CIEL.on){const v=CIEL.view;p.set('v','ciel');p.set('p',lienVille(skyC).join());p.set('c',[n(v.az,1),n(v.al,1),n(v.fov,1)].join());if(CIEL.sel)p.set('k',CIEL.sel);}
  else { let la=cam.la,lo=cam.lo; const g=homeCity; if(g&&dot(vec(la,lo),vec(g.la,g.lo))>Math.cos(.1*R))[la,lo]=lienVille(g); p.set('v','globe');p.set('c',[n(la),n(lo),n(cam.h,3)].join()); if(pin&&pin.c)p.set('p',lienVille(pin.c).join()); p.set('o',LIENK().filter(k=>opt[k]).join('.')); if(opt.bg)p.set('b',opt.bg); if(mode==='y')p.set('s',1); }
  return location.origin+location.pathname+'#'+p.toString().replace(/%2C/g,','); }
function lienLit(){ const p=new URLSearchParams(location.hash.slice(1)),v=p.get('v'); if(!['globe','ciel','planetes','lieu','eclipse','ancien'].includes(v))return null; const N=(k,l)=>{const a=(p.get(k)||'').split(',').map(Number);return a.length===l&&a.every(Number.isFinite)?a:null;},t=parseInt(p.get('t'),36)*1000;
  return {v,t:t>-22e11&&t<41e11?t:Date.now(),k:p.get('k')||'',a:clamp(parseInt(p.get('a'))||0,0,540),c:N('c',v==='ancien'?2:v==='globe'||v==='ciel'?3:7),p:N('p',2),o:p.has('o')?p.get('o').split('.'):null,b:[1,2,4].includes(+p.get('b'))?+p.get('b'):0,s:p.has('s'),h:p.has('h')}; }
const LIEN=lienLit(); addEventListener('hashchange',()=>{if(lienLit())location.reload();});
async function lienVa(l){ history.replaceState(null,'',location.pathname+location.search); if(l.p)await villesOK(); const c=l.p&&nearIn(cities.concat(villes),l.p[0],l.p[1]); if(c)c.z||=zoneOf(c.la,c.lo,c.i); gate(false); resize(); vel=fly=null; if(c)Object.assign(cam,{la:clamp(c.la,-85,85),lo:c.lo});
  if(l.v==='ancien'){ ancOpen(l.a,l.c); return; }
  if(l.v==='globe'){ if(l.c)Object.assign(cam,{la:clamp(l.c[0],-89,89),lo:((l.c[1]+540)%360)-180,h:clamp(l.c[2],HMIN,HMAX)}); if(l.o){for(const k of LIENK())opt[k]=l.o.includes(k)?1:0;opt.bg=l.b;syncOpt();} live=false; now=l.t; if(l.s)setMode('y'); else setMode('h'); pin=c?{la:c.la,lo:c.lo,v:c.v,n:c.n,c}:null; }
  else if(l.v==='ciel'&&c){ pin={la:c.la,lo:c.lo,v:c.v,n:c.n,c}; if(!starsRaw)await etoiles().catch(()=>{starsRaw=[];}); if(!SAT.iss)await Promise.race([SAT.loadISS().catch(()=>{}),new Promise(r=>setTimeout(r,2500))]); skyOpen(l.t,l.k||undefined); if(l.c)CIEL.pose(((l.c[0]%360)+360)%360,clamp(l.c[1],-10,89),clamp(l.c[2],15,110)); }
  else if(l.v==='planetes'){ sysOpen(); live=false; now=l.t; if(l.h){SYS.setTop(true);sysUI();} if(SYS.B.some(b=>b.k===l.k))setTimeout(()=>SYS.on&&SYS.select(l.k),1200); }
  else if(l.v==='lieu'&&LIEUX.some(x=>x.k===l.k)){ evOpen(l.k); if(evF&&l.c)evF.pose=l.c; }
  else if(l.v==='eclipse')ecOpen(l.t,c||undefined);
  shown='';dirty=true;infoT=0; }
// l'image : ce qui est à l'écran, sans les boutons, avec une légende
function capture(){ const w=innerWidth,h=innerHeight,s=clamp(1080/Math.min(w,h),1,3),c=document.createElement('canvas'),x=c.getContext('2d'); c.width=Math.round(w*s);c.height=Math.round(h*s); x.fillStyle='#05070c';x.fillRect(0,0,c.width,c.height); x.scale(s,s);
  for(const id of ['gl','lab','sys','ciel']){ const e=$(id),y=getComputedStyle(e),r=e.getBoundingClientRect(); if(e.hidden||y.visibility==='hidden'||!r.width||!e.width)continue; x.globalAlpha=+y.opacity; x.drawImage(e,r.left,r.top,r.width,r.height); } x.globalAlpha=1;
  const [a,b]=pgTitre(),m=Math.min(w,h)*.05,g=x.createLinearGradient(0,h-130,0,h); g.addColorStop(0,'#05070c00');g.addColorStop(1,'#05070ce0');x.fillStyle=g;x.fillRect(0,h-130,w,130); x.shadowColor='#000';x.shadowBlur=8*s; x.fillStyle='#fff';x.font='600 22px Barlow,system-ui,sans-serif';x.fillText(a,m,h-m-22,w-2*m); x.fillStyle='#c9ced8';x.font='400 14px Barlow,system-ui,sans-serif'; const d='Terre jour et nuit',dw=x.measureText(d).width; x.fillText(b,m,h-m,w-2*m-dw-14); x.fillStyle='#ffc868';x.fillText(d,w-m-dw,h-m); return c; }
function pgTitre(){ const j=(t,z)=>fmt(z,{day:'numeric',month:'long',year:'numeric',hour:'2-digit',minute:'2-digit'}).format(t); if(ANCIEN.on)return ANCIEN.titre(); if(ec)return ['Éclipse du '+ecDate(ec.e.t),'Vue de '+ec.c.n]; if(evF)return [evF.d.n,evF.d.s]; if(SYS.on)return [SYS.sel?SYS.sel.n:'Système solaire',ecDate(now)]; if(CIEL.on)return ['Le ciel de '+skyC.n,j(now,skyC.z)]; if(pin&&pin.c)return [pin.c.n,j(now,fuseau(pin.c.la,pin.c.lo,pin.c.v,pin.c))]; return ['La Terre',j(now,zone)]; }
let pgAv=null,pgU='',pgB=null,pgI='',pgJ=false;
async function pgOpen(){ if(pgJ||tour||!ready)return; pgJ=true; const av=document.activeElement; close(); BRUIT.jouer('ouvre'); if(playing)setPlay(false); try{ await villesOK(); for(let i=0;i<24;i++){ if(ec)ec.auto=0; await new Promise(r=>setTimeout(r,260)); if(!ec||!ec.in&&ec.f===ec.g&&!fly)break; } if(ec&&playing)setPlay(false); pgU=lienFait(); const c=await Promise.race([new Promise(f=>capQ={n:3,f}),new Promise(r=>setTimeout(()=>r(null),6000))]); capQ=null; pgB=c&&await new Promise(r=>c.toBlob(r,'image/jpeg',.9)); }catch(e){console.error(e);pgB=null;} pgJ=false; if(!pgU)return; pgAv=av; if(pgI)URL.revokeObjectURL(pgI); pgI=pgB?URL.createObjectURL(pgB):''; $('pgi').hidden=$('pgd').hidden=!pgB; if(pgB)$('pgi').src=pgI; $('pgs').textContent=''; $('pgn').textContent=ANCIEN.on?'Le lien ouvre la même vue, à la même époque.':ec?'Le lien ouvre cette éclipse, vue du même endroit.':'Le lien ouvre la même vue, à la même heure.'; $('pge').hidden=!navigator.share; $('pq').hidden=false; $('pgx').focus({preventScroll:true}); }
function pgFerme(){ $('pq').hidden=true; pgAv&&pgAv.isConnected&&pgAv.focus&&pgAv.focus({preventScroll:true}); }
$('bw').onclick=$('pt2').onclick=pgOpen; $('pgx').onclick=pgFerme; $('pq').onclick=e=>{if(e.target===$('pq'))pgFerme();};
$('pge').onclick=async()=>{ const f=pgB&&new File([pgB],'terre.jpg',{type:'image/jpeg'}),t=pgTitre()[0]; try{ if(f&&navigator.canShare&&navigator.canShare({files:[f]}))await navigator.share({files:[f],title:t,text:t+' : '+pgU}); else await navigator.share({title:t,url:pgU}); }catch(e){ if(e.name!=='AbortError')$('pgs').textContent='L’envoi n’a pas marché. Copiez plutôt le lien.'; } };
$('pgc').onclick=async()=>{ let ok=false; try{await navigator.clipboard.writeText(pgU);ok=true;}catch(e){ const t=document.createElement('textarea');t.value=pgU;$('pq').append(t);t.select();try{ok=document.execCommand('copy');}catch(e){}t.remove(); } $('pgs').textContent=ok?'Lien copié.':'La copie est bloquée. Voici le lien : '+pgU; };
$('pgd').onclick=()=>{ const a=document.createElement('a');a.href=pgI;a.download='terre-jour-et-nuit.jpg';a.click();$('pgs').textContent='Image enregistrée.'; };
function gateEdit(o){ $('gate').classList.toggle('ed',o); $('gr').hidden=!o; $('gk').hidden=o||homeSure; if(o){$('gx').hidden=false;gateFind();$('gate').scrollTop=0;} else {$('gq').value=homeSure?homeCity.n:'';$('gx').hidden=!homeSure;} dirty=true; }
function gatePick(c,geo){ if(!geo)BRUIT.jouer('ville'); geoOn=0; setHome(c,true,geo); if(!geo)saveHome(c); $('gq').blur(); gateEdit(false); go(clamp(c.la*.6,-40,40),c.lo,homeH); }
function gateFind(){ const q=$('gq').value; if(q.trim())cityList($('gr'),q,c=>gatePick(c),6); else $('gr').replaceChildren(); $('gr').hidden=!q.trim(); }
function gateChips(){ $('gk').replaceChildren(...cities.filter(c=>c.i===guess.i).sort((a,b)=>b.p-a.p).slice(0,4).map(c=>{const b=document.createElement('button');b.textContent=c.n;b.onclick=()=>gatePick(c);return b;})); }
$('gq').onfocus=()=>{geoOn=0;$('gq').select();gateEdit(true);if(homeSure)$('gr').hidden=true;}; $('gq').oninput=gateFind; $('gq').onkeydown=e=>{if(e.key==='Enter'){const b=$('gr').querySelector('button');b&&!$('gr').hidden&&b.click();}else if(e.key==='Escape')$('gq').blur();};
$('gq').onblur=()=>setTimeout(()=>{if(document.activeElement!==$('gq')&&!$('gr').contains(document.activeElement)&&$('gate').classList.contains('ed')&&!$('gq').value.trim())gateEdit(false);},150);
$('gx').onclick=()=>{ if($('gate').classList.contains('ed')&&!$('gq').value){$('gq').blur();gateEdit(false);return;} saveHome(null); setHome(guess,false); $('gq').focus(); gateEdit(true); };
$('gf').parentNode.onclick=e=>{ if($('gate').classList.contains('ed')&&!$('gf').contains(e.target)){$('gq').blur();gateEdit(false);} };
/* Petites villes et villages : chargés après le globe. Fuseau repris de la grande ville la plus proche du même pays. */
const nearIn=(l,la,lo)=>{ const v=vec(la,lo); let m=-2,r=null; for(const c of l){const d=dot(c.v,v);if(d>m){m=d;r=c;}} return r; };
const zoneOf=(la,lo,i)=>{ const l=cities.filter(c=>c.i===i); return nearIn(l.length?l:cities,la,lo).z; };
const villesOK=()=>villesOK.p||=prend('villes.json').then(r=>{if(!r.ok)throw Error(r.status);return r.json()}).then(l=>{ villes=l.map(a=>mkCity([a[0],a[1],a[2],a[3],a[4],,a[5]],null)); if($('gate').classList.contains('ed'))gateFind(); }).catch(()=>{villesOK.p=null;});
/* Géolocalisation : seulement quand la page est ouverte seule (un artefact ne peut pas demander la position). La position reste sur l'appareil. */
const GEO=top===self&&isSecureContext&&!!navigator.geolocation;
function locate(){ if(!GEO)return; const id=geoOn=Date.now(); $('gh').textContent='Recherche de votre position… Autorisez-la si le téléphone le demande.';
  navigator.geolocation.getCurrentPosition(async p=>{ await villesOK(); if(geoOn!==id||$('gate').hidden)return; const {latitude:la,longitude:lo}=p.coords,c=nearIn(cities.concat(villes),la,lo); saveHome(null); gatePick({...c,z:zone},true); },
    e=>{ if(geoOn!==id)return; geoOn=0; if(!homeSure)$('gh').textContent=e.code===1?'Position non autorisée. Cherchez votre ville.':'Position introuvable. Cherchez votre ville.'; else setHome(homeCity,true); },{maximumAge:6e5,timeout:15000}); }
$('gz').hidden=!GEO; $('gz').onclick=locate;
$('gs').onclick=()=>{ gate(false); resize(); go(cam.la,cam.lo,homeH); };

/* ---------- Noms des villes ---------- */
let redraw=false,tic=0,homeCity=null;
/* ---------- Séismes (en direct, USGS) : ceux des 24 h qui précèdent l'heure affichée ---------- */
let QK=null; const loadQ=()=>{ for(const k of ['cy','vo','fe','fu'])if(opt[k])EVT.charge(k).then(()=>{dirty=true;}).catch(()=>{}); if(opt.fu)EVT.vif(); if(opt.quakes)DIRECT.quakes().then(q=>{if(q&&q!==QK){QK=q;dirty=true;}}); }; setInterval(loadQ,6e5);
const qkOn=q=>q.t<=now&&now-q.t<864e5&&q.m>=(cam.h>3?4:cam.h>1.2?3.2:2.5), qkR=q=>2+Math.max(0,q.m-2.5)*2.4;
function quakes(top){ if(!QK)return; for(let i=QK.length-1;i>=0;i--){ const q=QK[i]; if(!qkOn(q)&&!(pin&&pin.q===q))continue; const p=project(q.v||=vec(q.la,q.lo)); if(!p||p[1]>top)continue; const r=qkR(q),s=pin&&pin.q===q; lx.globalAlpha=.95-.5*(now-q.t)/864e5; lx.fillStyle='#ff5a3c55';lx.beginPath();lx.arc(p[0],p[1],r,0,7);lx.fill(); lx.strokeStyle=s?'#ffd08a':'#ff7a55';lx.lineWidth=s?2.5:1.4;lx.stroke(); lx.globalAlpha=1; } }
/* ---------- Cyclones, volcans, grands feux, lancements ---------- */
let evSel=null, evPts=[];
const evCol={vo:'#ff6a4d',fe:'#ff9a3c',fu:'#9fd0ff'};
function evDessin(top){ evPts=[]; const ici=(k,d,la,lo,r)=>{ const p=project(vec(la,lo)); if(!p||p[1]>top||p[1]<8)return null; evPts.push([p[0],p[1],k,d,r]); return p; }, sel=d=>evSel&&evSel.d===d, F=(t,x,y,c,w=500,z=13)=>{ lx.font=w+' '+z+'px Barlow,system-ui,sans-serif'; const l=lx.measureText(t).width,X=x+l>W-6?x-l-28:x; lx.lineWidth=3;lx.strokeStyle='#000b';lx.strokeText(t,X,y);lx.fillStyle=c;lx.fillText(t,X,y); };
  const vrai=Math.abs(now-Date.now());
  if(opt.fe&&EVT.D.fe&&vrai<2*864e5){ const u=clamp(1.5-Math.log2(Math.max(cam.h,.05))*.35,1,2.6); for(const d of EVT.D.fe.s){ const r=u*(1.3+Math.log10(d.f/200)*1.5),p=ici('fe',d,d.la,d.lo,r); if(!p)continue; lx.globalAlpha=.28;lx.fillStyle='#ff5a1f';lx.beginPath();lx.arc(p[0],p[1],r*2.3,0,7);lx.fill(); lx.globalAlpha=1;lx.fillStyle='#ffb347';lx.beginPath();lx.arc(p[0],p[1],r,0,7);lx.fill(); if(sel(d)){lx.strokeStyle='#ffd08a';lx.lineWidth=2;lx.beginPath();lx.arc(p[0],p[1],r*2.3+4,0,7);lx.stroke();} } }
  if(opt.vo&&EVT.D.vo&&vrai<8*864e5)for(const d of EVT.D.vo.s){ const p=ici('vo',d,d.la,d.lo,8); if(!p)continue; const s=sel(d),c=d.e?'#ffcf5a':'#ff5a3c'; lx.beginPath();lx.moveTo(p[0]-8,p[1]+6);lx.lineTo(p[0]-2.6,p[1]-5);lx.lineTo(p[0]+2.6,p[1]-5);lx.lineTo(p[0]+8,p[1]+6);lx.closePath(); lx.lineWidth=3;lx.strokeStyle='#000a';lx.stroke(); lx.fillStyle='#3a2420';lx.fill();lx.lineWidth=1.6;lx.strokeStyle=c;lx.stroke(); lx.beginPath();lx.arc(p[0],p[1]-7.5,2.6,0,7);lx.fillStyle=c;lx.fill(); if(s){lx.strokeStyle='#ffd08a';lx.lineWidth=2;lx.beginPath();lx.arc(p[0],p[1],15,0,7);lx.stroke();} if(s||cam.h<1.1)F(d.n,p[0]+13,p[1],s?'#ffd08a':'#ffc9bd'); }
  if(opt.fu&&EVT.D.fu){ const vus=[]; for(const d of EVT.venir()){ if(vus.some(v=>Math.hypot(v.la-d.la,v.lo-d.lo)<.5))continue; vus.push(d); const m=evSel&&evSel.k==='fu'&&Math.hypot(evSel.d.la-d.la,evSel.d.lo-d.lo)<.5?evSel.d:d,p=ici('fu',m,m.la,m.lo,9); if(!p)continue; const s=sel(m); lx.save();lx.translate(p[0],p[1]); lx.beginPath();lx.moveTo(0,-10);lx.quadraticCurveTo(4.6,-5,3.4,3);lx.lineTo(6,7);lx.lineTo(-6,7);lx.lineTo(-3.4,3);lx.quadraticCurveTo(-4.6,-5,0,-10);lx.closePath(); lx.lineWidth=3;lx.strokeStyle='#000b';lx.stroke();lx.fillStyle='#e8f3ff';lx.fill(); lx.fillStyle='#3f8fe0';lx.beginPath();lx.arc(0,-3,1.7,0,7);lx.fill(); lx.fillStyle='#ff9a3c';lx.beginPath();lx.moveTo(-2.4,8);lx.lineTo(0,13);lx.lineTo(2.4,8);lx.fill(); if(s){lx.strokeStyle='#ffd08a';lx.lineWidth=2;lx.beginPath();lx.arc(0,0,17,0,7);lx.stroke();} lx.restore(); const t=EVT.court(m); if(t)F(t,p[0]+12,p[1],s?'#ffd08a':'#cfe6ff',600); } }
  if(opt.cy&&EVT.D.cy)for(const c of EVT.D.cy.s){ const q=EVT.lieu(c,now); if(!q)continue; const col=EVT.teinte(c),l=c.p[c.p.length-1], ligne=(L,dash,a)=>{ lx.setLineDash(dash);lx.globalAlpha=a;lx.strokeStyle=col;lx.lineWidth=2.2;lx.lineCap='round'; for(let i=1;i<L.length;i++){ const a=project(vec(L[i-1][1],L[i-1][2])),b=project(vec(L[i][1],L[i][2])); if(!a||!b||a[1]>top||b[1]>top)continue; lx.beginPath();lx.moveTo(a[0],a[1]);lx.lineTo(b[0],b[1]);lx.stroke(); } lx.setLineDash([]);lx.globalAlpha=1; };
    ligne(c.p,[],.8); ligne([l,...c.f],[2,6],.95);
    if(cam.h<2.2){ let j=new Date(l[0]).getDate(),der=null; for(const f of c.f){ const d=new Date(f[0]); if(d.getDate()===j||d.getHours()<11)continue; j=d.getDate(); const p=project(vec(f[1],f[2])); if(!p||p[1]>top||der&&Math.hypot(p[0]-der[0],p[1]-der[1])<20)continue; der=p; lx.fillStyle=col;lx.beginPath();lx.arc(p[0],p[1],3.2,0,7);lx.fill(); F(d.toLocaleDateString('fr-FR',{weekday:'short'}),p[0]+8,p[1],'#fff',500,12); } }
    const p=ici('cy',c,q.la,q.lo,16); if(!p)continue; const h=q.la<0?1:-1,n=clamp(1.5-Math.log2(Math.max(cam.h,.1))*.22,.9,2); lx.save();lx.translate(p[0],p[1]);lx.scale(n*h,n);lx.rotate(calm?0:performance.now()/1400%6.2832); for(const [w,k] of [[6,'#000a'],[3,col]]){lx.strokeStyle=k;lx.lineWidth=w;lx.lineCap='round';lx.beginPath();lx.arc(0,0,5.5,0,7);lx.stroke();for(const a of [0,Math.PI]){lx.save();lx.rotate(a);lx.beginPath();lx.moveTo(5.5,0);lx.quadraticCurveTo(6.5,-8,-1,-12);lx.stroke();lx.restore();}} lx.restore(); F(EVT.nom(c),p[0]+17*n,p[1],sel(c)?'#ffd08a':'#fff',600,14); if(!calm)redraw=true; }
}
function evTap(x,y){ if(ec||tour)return false; let b=null,m=99; for(const e of evPts){ const d=Math.hypot(e[0]-x,e[1]-y)-Math.min(e[4],10); if(d<16&&d<m){m=d;b=e;} } if(!b)return false; evChoix(b[2],b[3],false); return true; }
function evChoix(k,d,vole){ BRUIT.jouer(k==='fu'?'sat':'lieu'); evSel={k,d}; pin=null; satPin=-1; ptS=''; if(!opt[k]){opt[k]=1;$('a'+k).checked=true;save();} if(!$('pm').hidden)moonPanel(false); if(!$('pi').hidden)issPanel(false); if(vole){ const l=d.p&&k==='cy'&&(d.f[d.f.length>>1]||d.p[d.p.length-1]),q=l?{la:l[1],lo:l[2]}:d; panneaux(); go(q.la,q.lo,k==='cy'?(W>760?1.3:.95):k==='fe'?.3:.5); } dirty=true; infoT=0; }
const evOu=(la,lo)=>{ const v=vec(la,lo),c=near(v,25,2e4)||near(v,60); if(!c)return 'En plein océan'; const k=Math.acos(clamp(dot(c.v,v),-1,1))*6371,L=land(c); return (k<8?'À '+c.n:'À '+(k<100?Math.round(k):Math.round(k/10)*10).toLocaleString('fr-FR')+' km de '+c.n)+(L&&L!==c.n?', '+L:''); };
const evJour=(t,h)=>new Date(t).toLocaleDateString('fr-FR',{weekday:'long',day:'numeric',month:'long'})+(h?' à '+new Date(t).toLocaleTimeString('fr-FR',{hour:'2-digit',minute:'2-digit'}):'');
function evFiche(){ const {k,d}=evSel; let n,g,c=evCol[k],r='',L=[];
  if(k==='cy'){ const l=d.p[d.p.length-1],a=d.p[Math.max(0,d.p.length-3)],q=EVT.lieu(d,now),v=vec(l[1],l[2]),w=vec(a[1],a[2]),km=Math.acos(clamp(dot(v,w),-1,1))*6371/Math.max(1,(l[0]-a[0])/36e5); n=EVT.nom(d); g=EVT.sorte(d); c=EVT.teinte(d); r=(d.fin?'Il devrait se dissiper vers '+evJour(d.fin).replace(/^/,'le ')+'. ':d.f.length?'Encore actif dans 5 jours selon le modèle. ':'')+'Trait plein : trajet parcouru. Pointillés : trajet calculé par le modèle NOAA, ce n’est pas une alerte officielle.'; L=[['Vents les plus forts',Math.round(l[3]*3.6/5)*5+' km/h'],['Pression au centre',l[4]?l[4]+' hPa':''],['Se déplace à',l!==a?Math.round(km)+' km/h':''],['Dernier relevé',evJour(l[0],1)],[q&&q.prevu?'Position prévue':'Position',q?evOu(q.la,q.lo):'']]; }
  else if(k==='vo'){ n=d.n; g=d.e?'Volcan agité':'Éruption en cours'; r=(d.f.length?d.f.join(', ').replace(/, (.)/g,(m,x)=>', '+x.toLowerCase())+'.':'Activité signalée cette semaine.'); L=[['Pays',d.p],['Panache',d.h?'Jusqu’à '+d.h.toLocaleString('fr-FR')+' m au-dessus du sommet':''],['Alerte pour les avions',{G:'Verte',Y:'Jaune',O:'Orange',R:'Rouge'}[d.c]||''],['Source','Rapport de la semaine, Smithsonian et USGS']]; }
  else if(k==='fe'){ n=d.a>100?'Zone de feux':'Grand feu'; g=evOu(d.la,d.lo); r='Repéré par satellite sur 24 heures. Ce peut être un incendie ou un brûlage agricole : le satellite voit la chaleur, pas la cause.'; L=[['Puissance dégagée',d.f.toLocaleString('fr-FR')+' MW'],['Points chauds',d.n.toLocaleString('fr-FR')],['Surface en feu détectée','Environ '+d.a+' km²'],['Vu pour la dernière fois',evJour(d.t,1)]]; }
  else { const m=EVT.venir().filter(x=>x!==d&&Math.hypot(x.la-d.la,x.lo-d.lo)<.5).length; n=d.r; g=EVT.dans(d); r=EVT.mission(d)+(EVT.type(d)?' · '+EVT.type(d):'')+(m?'. '+m+(m>1?' autres lancements prévus':' autre lancement prévu')+' depuis cette base.':''); L=[['Lancement',EVT.quand(d)],['Statut',EVT.etat(d)],['Base',EVT.base(d)],['Lanceur',d.a.replace('China Aerospace Science and Technology Corporation','CASC (Chine)').replace(/^National Aeronautics.*/,'NASA')],['Orbite visée',EVT.orbite(d)]]; }
  L=L.filter(a=>a[1]); const s=n+g+r+L.join(); if(s===ptS)return; ptS=s; ptEcrit(n,g,c,r,L); }
function ptEcrit(n,g,c,r,L){ $('ptn').textContent=n; $('ptg').textContent=g; $('ptg').style.color=c; $('ptr').textContent=r.trim(); $('ptr').hidden=!r.trim(); $('ptl').replaceChildren(...L.map(([a,b])=>{const d=document.createElement('div');d.append(Object.assign(document.createElement('dt'),{textContent:a}),Object.assign(document.createElement('dd'),{textContent:b[0].toUpperCase()+b.slice(1)}));return d;})); }
// fenêtre « En ce moment » : une liste par sorte d'événement, toucher une ligne mène à l'endroit
let dmK='cy',dmN=0,dmAv=null;
function dmOpen(k){ close(); BRUIT.jouer('ouvre'); dmAv=document.activeElement; $('dm').hidden=false; $('dmx').focus({preventScroll:true}); dmListe(k||dmK); }
function dmFerme(){ if($('dm').hidden)return; $('dm').hidden=true; dmN++; dmAv&&dmAv.focus&&dmAv.focus({preventScroll:true}); }
async function dmListe(k){ dmK=k; const n=++dmN,el=$('dml'); $('dmo').querySelectorAll('button').forEach(b=>b.setAttribute('aria-pressed',b.dataset.e===k)); const dire=t=>el.replaceChildren(Object.assign(document.createElement('p'),{textContent:t})); dire('Chargement…'); let o; try{o=await EVT.charge(k);}catch(e){if(n===dmN)dire('Ces données ne sont pas disponibles pour le moment. Réessayez dans quelques minutes.');return;} if(n!==dmN)return;
  const L=k==='cy'?o.s.map(d=>[d,EVT.nom(d),EVT.sorte(d),Math.round(d.p[d.p.length-1][3]*3.6/5)*5+' km/h']):k==='vo'?o.s.map(d=>[d,d.n,d.p+(d.f[0]?' · '+d.f[0].toLowerCase():''),d.e?'Agité':'En éruption']):k==='fe'?o.s.slice(0,60).map(d=>[d,evOu(d.la,d.lo),(d.a>100?'Zone de feux':'Grand feu')+', environ '+d.a+' km²',d.f.toLocaleString('fr-FR')+' MW']):EVT.venir().map(d=>[d,d.r+' · '+EVT.mission(d),EVT.quand(d)+' · '+EVT.base(d),EVT.dans(d)]);
  if(!L.length)return dire(k==='cy'?'Aucun cyclone en cours sur la planète.':'Rien à signaler pour le moment.');
  el.replaceChildren(Object.assign(document.createElement('p'),{textContent:{cy:'Mis à jour toutes les 6 heures.',vo:'Volcans du rapport de la semaine.',fe:'Les 60 plus puissants vus sur 24 heures, brûlages agricoles compris.',fu:'Heures affichées dans votre fuseau.'}[k]}),...L.map(([d,a,b,c])=>{ const e=document.createElement('button'),s=document.createElement('span'),i=document.createElement('i'); e.className='el'; s.append(Object.assign(document.createElement('b'),{textContent:a}),Object.assign(document.createElement('small'),{textContent:b})); i.textContent=c; if(k==='fu')i.dataset.id=d.id; e.append(s,i); e.onclick=()=>{dmFerme();evChoix(k,d,true);}; return e; })); el.scrollTop=0; }
setInterval(()=>{ if($('dm').hidden||dmK!=='fu'||!EVT.D.fu)return; const m=new Map(EVT.D.fu.s.map(s=>[s.id,s])); $('dml').querySelectorAll('i[data-id]').forEach(i=>i.textContent=EVT.dans(m.get(i.dataset.id))); },1000);
$('dmb').onclick=()=>dmOpen(); $('dmx').onclick=dmFerme; $('dm').onclick=e=>{if(e.target===$('dm'))dmFerme();}; $('dmo').onclick=e=>{const k=e.target.dataset.e;if(k)dmListe(k);};
function qkTap(x,y){ if(!QK||!opt.quakes)return null; let b=null,m=20; for(const q of QK){ if(!qkOn(q))continue; const p=project(q.v||=vec(q.la,q.lo)); if(!p)continue; const d=Math.hypot(p[0]-x,p[1]-y)-qkR(q)*.6; if(d<m-(b?4:0)){m=d;b=q;} } return b; }
function qkInfo(q){ const a=Math.max(0,Math.round((now-q.t)/6e4)),c=near(q.v,25,2e4)||near(q.v,40),k=c?Math.acos(clamp(dot(c.v,q.v),-1,1))*6371:0,L=c&&land(c); $('pn').textContent='Séisme de magnitude '+q.m.toFixed(1).replace('.',','); $('p1').textContent='Il y a '+(a<60?a+' min':Math.floor(a/60)+' h'+(a%60?' '+String(a%60).padStart(2,'0'):''))+' · à '+Math.round(q.z)+' km de profondeur'; $('p2').hidden=false;$('p3').hidden=true; $('p2').textContent=c?(k<8?'À '+c.n:'À '+(k<100?Math.round(k):Math.round(k/10)*10).toLocaleString('fr-FR')+' km de '+c.n)+(L&&L!==c.n?', '+L:''):'En plein océan'; $('p2').textContent+=' · '+(z=>hm(now,z)+', '+jourC(z)+', '+utc(z))(fuseau(q.la,q.lo,q.v)); }
// degrés à côté des villes quand une couche météo est affichée
const degLm=new Map(), degL=(t,f)=>{const k=f+t;if(!degLm.has(k)){lx.font='600 '+f.match(/\d+px.*/)[0];degLm.set(k,lx.measureText(t).width);lx.font=f;}return degLm.get(k);};
function degTxt(c,sel){ if(tour||ec||![1,3,4].includes(opt.bg))return ''; if(sel)c=c.c||c; let t=c.j!=null?METEO.deg(c.j,now):null; if(t==null){ if(c.j==null||!fx||!fx.ready||fx.out)return ''; t=fx.air(c.la,c.lo)+(c.sol-c.al)*.0065; } return nf(Math.round(t)||0)+'°'; }
function labels(sun){ redraw=false; if(!$('gate').hidden&&!SYS.on)return; if(ec&&ec.f===1)return ecMini(); if(evF?evF.a>.5:tour&&tour.sa>.5){ lx.setTransform(dpr,0,0,dpr,0,0); lx.clearRect(0,0,W,Ht); lx.textBaseline='middle'; lx.lineJoin='round'; sceneLabels(); return; }
  lx.setTransform(dpr,0,0,dpr,0,0); lx.clearRect(0,0,W,Ht); const boxes=[]; lx.textBaseline='middle'; lx.lineJoin='round';
  const top=Ht-barH(); if(pin&&!tour&&!$('place').hidden)boxes.push([0,0,300,96]);
  const put=(c,sel)=>{ const p=project(c.v); if(!p||p[0]<4||p[1]<56||p[0]>W-4||p[1]>top-8-legH)return false;
    lx.font=(sel?'600 15px':c.k<2?'500 13px':'400 12px')+' Barlow,system-ui,sans-serif'; const w0=c.w&&!sel?c.w:lx.measureText(c.n).width; if(!sel)c.w=w0; const dg=degTxt(c,sel),w=w0+(dg?degL(dg,lx.font)+6:0);
    const left=p[0]+w+14>W, x=left?p[0]-w-8:p[0]+8, b=[x-5,p[1]-10,x+w+5,p[1]+10];
    if(!sel&&(b[0]<0||(b[2]>W-104&&b[1]<60)||boxes.some(o=>b[0]<o[2]&&b[2]>o[0]&&b[1]<o[3]&&b[3]>o[1])))return false; boxes.push(b);
    const e=clamp((dot(c.v,basis.ro)-1)/(.35*cam.h+.02),0,1), a=sel?1:Math.max(.25,e)*.92; lx.globalAlpha=a;
    lx.strokeStyle='#000b';lx.lineWidth=3; lx.beginPath(); lx.arc(p[0],p[1],sel?5:2.2,0,7); if(sel){lx.stroke();lx.strokeStyle='#ffd08a';lx.lineWidth=2;lx.stroke();}else{lx.fillStyle='#fff';lx.fill();}
    if(c.n){lx.strokeStyle='#000a';lx.lineWidth=3;lx.strokeText(c.n,x,p[1]);lx.fillStyle=sel?'#ffd08a':'#fff';lx.fillText(c.n,x,p[1]);if(dg){const f=lx.font;lx.font='600 '+f.match(/\d+px.*/)[0];lx.strokeText(dg,x+w0+6,p[1]);lx.fillStyle='#fff';lx.fillText(dg,x+w0+6,p[1]);lx.font=f;}} lx.globalAlpha=1; return true; };
  if(ec)ecCarte(boxes,ec.b,now,ecNom(),ec.L.U); else if(tvTrou())ecCarte(boxes,TVB||=ECLIPSE.bande(ECLIPSE.peak()),now,'Louxor',LOUXOR.U);
  marks(top,boxes);
  moonXY=moonAt(); if(moonXY&&(opt.names||tour)){ const [x,y,r]=moonXY; if(y>30&&y<top-20&&x>10&&x<W-40){ lx.font='500 14px Barlow,system-ui,sans-serif'; lx.strokeStyle='#000a';lx.lineWidth=3;lx.strokeText('Lune',x+r+7,y);lx.fillStyle='#fff';lx.fillText('Lune',x+r+7,y); boxes.push([x-r,y-r,x+r+45,y+r]); } }
  if(opt.names||tour){ const l=Math.hypot(...basis.ro),k=dot(basis.ro,sunNow),z=dot(sunNow,basis.F); if(z>.2&&!(k<0&&l*l-k*k<1)){ const x=cx+dot(sunNow,basis.R)/z*foc,y=cy-dot(sunNow,basis.U)/z*foc; if(y>30&&y<top-20&&x>10&&x<W-60){lx.font='500 14px Barlow,system-ui,sans-serif';lx.strokeStyle='#000a';lx.lineWidth=3;const X=x+.0186*foc+9;lx.strokeText('Soleil',X,y);lx.fillStyle='#fff';lx.fillText('Soleil',X,y);boxes.push([x-20,y-20,X+45,y+20]);} } }
  satArt();
  orbit(top,boxes);
  if(opt.quakes&&!tour)quakes(top);
  if(!tour&&!ec)evDessin(top); else evPts=[];
  if(pin&&!pin.q)put(pin,true);
  if(opt.names){ const mr=clamp(1.2-Math.log2(cam.h/3)*1.45,0,9), max=W<600?22:40; let n=0; for(const c of cities){ if(c.k>mr||n>=max)break; if(pin&&pin.c===c)continue; if(ec&&c===ec.c)continue; if(put(c))n++; } }
  if(ec){if(ec.i>.5){const [x,y,w,h]=ecTrou();lx.clearRect(x-1,y-1,w+2,h+2);}} else tvCadre();
}

/* ---------- Lieu : heure locale, lever, coucher ---------- */
const DN=(()=>{try{return new Intl.DisplayNames('fr',{type:'region'})}catch(e){return null}})();
const land=c=>{try{return c.i&&c.i.length===2?DN.of(c.i):''}catch(e){return ''}};
const fmtC={}; const fmt=(tz,o)=>{const k=tz+JSON.stringify(o);return fmtC[k]||(fmtC[k]=new Intl.DateTimeFormat('fr-FR',{timeZone:tz,...o}));};
const hm=(ms,tz)=>{try{return fmt(tz,{hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(ms)}catch(e){return fmt('UTC',{hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(ms)}};
function near(v,maxDeg,minP=0){ let b=null,m=Math.cos(maxDeg*R); for(const c of cities){ if(c.p<minP)continue; const d=dot(c.v,v)+(c.p>3e5?.00002:0); if(d>m){m=d;b=c;}} return b; }
function riseSet(v,tz){ const [h,m]=hm(now,tz).split(':').map(Number), s=now-(h*60+m)*6e4; let r=null,t=null,p=alt(v,s)+.833; const p0=p;
  for(let i=1;i<=96;i++){const x=s+i*9e5,a=alt(v,x)+.833; if((a>0)!==(p>0)){const z=x-9e5*a/(a-p); if(a>0)r=z;else t=z;} p=a;} return {r,t,up:p0>0}; }
const deg=(x,a,b)=>Math.abs(x).toFixed(2).replace('.',',')+'° '+(x>=0?a:b);
let infoT=0;
// Fiches du bas : météo du lieu choisi, satellite choisi
let mtK='',mtD=null,mtS='';
function panneaux(){ if(pin){evSel=null;satPin=-1;} else if(satPin>=0&&opt.sats)evSel=null; if(evSel&&!opt[evSel.k])evSel=null; const ail=!!(tour||ec||evF||SYS.on||CIEL.on||!$('gate').hidden||!$('pm').hidden||!$('pi').hidden), s=!ail&&(evSel||opt.sats&&SAT.el&&satPin>=0), m=!ail&&!s&&!!pin&&!pin.q; if(!opt.sats)satPin=-1;
  if(m)meteoFiche(); if(s)evSel?evFiche():satFiche(); if($('mt').hidden===m||$('pt').hidden===!!s){ if($('pt').hidden===!!s&&!ail)$('place').hidden=!!s; $('mt').hidden=!m; $('pt').hidden=!s; document.body.classList.toggle('fch',!!(m||s)); resize(); dirty=true; } }
// fuseau d'un endroit : celui de la ville, sinon de la ville proche, sinon l'heure du fuseau maritime
const fuseau=(la,lo,v,c)=>{ if(c&&!c.z&&c.i)c.z=zoneOf(c.la,c.lo,c.i); const f=c&&c.z?c:near(v,9); return f&&f.z||(z=>z?'Etc/GMT'+(z>0?'-':'+')+Math.abs(z):'Etc/GMT')(Math.round(lo/15)); };
// décalage avec l'heure universelle à l'instant affiché : « UTC+9 », « UTC+5:30 »
const utc=tz=>{ const o={}; try{for(const p of fmt(tz,{year:'numeric',month:'numeric',day:'numeric',hour:'numeric',minute:'numeric',hourCycle:'h23'}).formatToParts(now))o[p.type]=+p.value;}catch(e){return 'UTC';} const m=Math.round((Date.UTC(o.year,o.month-1,o.day,o.hour,o.minute)-now)/9e5)*15,a=Math.abs(m); return 'UTC'+(m?(m>0?'+':'\u2212')+Math.floor(a/60)+(a%60?':'+String(a%60).padStart(2,'0'):''):''); };
const jourC=tz=>{ const o={weekday:'short',day:'numeric',month:'short'}; try{return fmt(tz,o).format(now);}catch(e){return fmt('UTC',o).format(now);} };
function meteoFiche(){ const c=pin.c||null,k=pin.la+','+pin.lo; if(k!==mtK){ mtK=k; mtD=null; mtS=''; const f=()=>{ METEO.lieu(pin.la,pin.lo,c).catch(()=>null).then(o=>{ if(mtK!==k)return; mtD=o||0; if(!o&&fx)fx.need(true); dirty=true; infoT=0; }); }; f(); }
  const la=pin.la,lo=pin.lo,v=pin.v,tz=fuseau(la,lo,v,c),nuit=alt(v,now)<-.833; let e=mtD?METEO.etat(mtD,now):null;
  if(mtD===0&&fx&&fx.ready&&!fx.out){ const w=fx.wind(la,lo),q=fx.ciel(la,lo); e={T:fx.air(la,lo)+(c&&c.al!=null?(c.sol-c.al)*.0065:0),V:w[2]*3.6,D:(Math.atan2(-w[0],-w[1])/R+360)%360,...q}; }
  const w=e&&METEO.mots(e,nuit),R8=e&&ROSE[Math.round(e.D/45)%8]; let J=[]; if(mtD){ let h; try{h=fmt(tz,{hour:'2-digit',hourCycle:'h23'});h.format(0);}catch(x){h=fmt('UTC',{hour:'2-digit',hourCycle:'h23'});} const dz=fmt(h.resolvedOptions().timeZone,{year:'numeric',month:'2-digit',day:'2-digit'}),wd=fmt(h.resolvedOptions().timeZone,{weekday:'short'}); const auj=dz.format(Date.now()),ici=dz.format(now); J=METEO.jours(mtD,t=>dz.format(t),t=>parseInt(h.format(t))).filter(j=>j.t+864e5>Math.min(Date.now(),mtD.t0+5*864e5)||j.k===auj).slice(0,5).map(j=>[j.k===auj?'Auj.':wd.format(j.t).replace(/^./,x=>x.toUpperCase()),j.g,nf(Math.round(j.b)||0)+'°',nf(Math.round(j.a)||0)+'°',j.p>=1?Math.round(j.p)+' mm':'',j.k===ici]); }
  const attente=mtD===null||mtD===0&&!(fx&&fx.ready), x=JSON.stringify([w,e&&Math.round(e.T),e&&Math.round(e.V),R8,J,attente,nuit]); if(x===mtS)return; mtS=x;
  $('mta').innerHTML=w?METEO.icone(w.g,nuit):''; $('mtb').textContent=e?nf(Math.round(e.T)||0)+'°':''; $('mtc').textContent=w?w.t:attente?'Chargement de la météo…':'Pas de prévision à ce moment'; $('mtv').textContent=e?(e.V<2?'Vent nul':'Vent '+R8.replace('-','\u2011')+' '+Math.round(e.V)+'\u00a0km/h'):attente?'':'Elle couvre les 5 prochains jours.';
  $('mtj').hidden=!J.length; $('mtj').replaceChildren(...J.map(([d,g,b,a,p,on])=>{ const q=document.createElement('div'),z=(t,x)=>q.append(Object.assign(document.createElement(t),{textContent:x})); if(on)q.className='on'; z('span',d); q.insertAdjacentHTML('beforeend',METEO.icone(g,false)); z('b',b); z('i',a); z('small',p); return q; })); }
$('mtx').onclick=()=>{pin=null;mtK='';dirty=true;info();}; $('ptx').onclick=()=>{satPin=-1;evSel=null;dirty=true;info();};
let ptS='';
function satFiche(){ const e=SAT.el[satPin],f=e.f||[],i=SAT.info(satPin,now),h=Math.floor(i.tour/60),mi=Math.round(i.tour%60),geo=e.g===3&&Math.abs(i.tour-1436)<8;
  const km=i.km<2000?Math.round(i.km):Math.round(i.km/10)*10, L=[['Pays ou opérateur',FICHE.pays(f[0],e)],['Lancé le',f[1]?new Date(f[1]+'T12:00Z').toLocaleDateString('fr-FR',{day:'numeric',month:'long',year:'numeric'}):''],['Lancé depuis',FICHE.base(f[2])],['État',f.length?FICHE.etat(f[3]):''],['Altitude',km.toLocaleString('fr-FR')+' km'],['Vitesse',(Math.round(i.v/100)*100).toLocaleString('fr-FR')+' km/h'],['Un tour de la Terre',geo?'Environ 24 h':h?h+' h '+String(mi).padStart(2,'0'):mi+' min']].filter(a=>a[1]);
  const r=FICHE.role(e)+(geo?' Il tourne à la même vitesse que la Terre : vu du sol, il '+(e.e[0]<1?'ne bouge pas.':'bouge très peu.'):''), k=e.id+r+L.join(); if(k===ptS)return; ptS=k; ptEcrit(e.n,['Satellite GPS','Satellite Galileo','Satellite Starlink','Satellite géostationnaire','Station spatiale','Science et météo','Satellite'][e.g],SATG[e.g][1],r,L); }
/* ---------- Liste de tous les satellites ---------- */
const SLT=['GPS','Galileo','Starlink','Géostationnaire','Station','Science et météo','Autre'], SLH=54; let slD=null,slL=[],slK='d',slS=-1,slAv=null,slP=null;
const slCol=new Intl.Collator('fr',{numeric:true,sensitivity:'base'});
const slType=e=>{ if(e.g<6)return SLT[e.g]; const r=FICHE.role(e); return /^Internet/.test(r)?'Internet':/^Navig/.test(r)?'Navigation':/^(Photog|Radar|Il mesure|Il surv|Il suit)/.test(r)?'Observation de la Terre':/^(Télécom|Téléph|Relie|Relais|Radio)/.test(r)?'Télécommunications':/ilitaire/.test(r)?'Militaire':/^(Météo|Suit la mét)/.test(r)?'Science et météo':/^(Un module|Lié)/.test(r)?'Station':'Autre'; };
function slOpen(){ close(); BRUIT.jouer('ouvre'); slAv=document.activeElement; $('sl').hidden=false; $('slx').focus({preventScroll:true}); if(slD){slPeint();return;} $('sln').textContent='Chargement de la liste…';
  SAT.catalogue().then(c=>{ slD=c.map(e=>{ const f=e.f||[],a=Math.cbrt(398600.4418/(e.e[5]*2*Math.PI/86400)**2)-6378,p=FICHE.nation(f[0]),o={e,n:e.n,t:slType(e),p,d:f[1]||'',b:FICHE.base(f[2]),s:f.length?FICHE.etat(f[3]):'',a,m:1440/e.e[5]}; o.q=norm([e.n,p,o.t,o.b,o.d,FICHE.role(e),f[1]?slDate(f[1],1):''].join(' ')); return o; });
    const N={}; for(const o of slD)N[o.p]=(N[o.p]||0)+1; const op=(v,t)=>Object.assign(document.createElement('option'),{value:v,textContent:t}); $('slp').replaceChildren(op('','Tous les pays'),...Object.keys(N).sort(slCol.compare).map(k=>op(k,k+' ('+N[k].toLocaleString('fr-FR')+')')));
    const M={}; for(const o of slD)M[o.t]=(M[o.t]||0)+1; $('slt').replaceChildren(op('','Tous les types'),...Object.keys(M).sort((a,b)=>(a==='Autre')-(b==='Autre')||slCol.compare(a,b)).map(t=>op(t,t+' ('+M[t].toLocaleString('fr-FR')+')'))); slFiltre(); }).catch(()=>{$('sln').textContent='La liste n’a pas pu être chargée. Vérifiez la connexion, puis rouvrez-la.';}); }
function slFerme(){ if($('sl').hidden)return; $('sl').hidden=true; slAv&&slAv.focus&&slAv.focus({preventScroll:true}); }
const slDates=new Map(), slDate=(d,l)=>{const k=d+(l||'');if(!slDates.has(k))slDates.set(k,new Date(d+'T12:00Z').toLocaleDateString('fr-FR',l?{day:'numeric',month:'long',year:'numeric'}:{day:'2-digit',month:'2-digit',year:'numeric'}));return slDates.get(k);};
function slFiltre(){ if(!slD)return; const w=norm($('slq').value).split(/\s+/).filter(Boolean),p=$('slp').value,t=$('slt').value; slL=slD.filter(o=>(!p||o.p===p)&&(!t||o.t===t)&&w.every(x=>o.q.includes(x)));
  const nom=(a,b)=>slCol.compare(a.n,b.n), k=slK; if(k==='n')slL.sort((a,b)=>slS*nom(a,b)); else if(k==='a'||k==='m')slL.sort((a,b)=>slS*(a[k]-b[k])||nom(a,b)); else if(k==='d')slL.sort((a,b)=>!a.d-!b.d||slS*(a.d<b.d?-1:a.d>b.d?1:0)||nom(a,b)); else slL.sort((a,b)=>!a[k]-!b[k]||slS*slCol.compare(a[k],b[k])||nom(a,b));
  $('sln').textContent=slL.length?slL.length.toLocaleString('fr-FR')+(slL.length>1?' satellites':' satellite')+(slL.length<slD.length?' sur '+slD.length.toLocaleString('fr-FR'):' actifs'):'Aucun satellite trouvé. Essayez un autre nom ou un autre pays.';
  $('slh').querySelectorAll('button').forEach(b=>b.parentNode.setAttribute('aria-sort',b.dataset.k===k?slS>0?'ascending':'descending':'none')); $('slg').setAttribute('aria-rowcount',slL.length+1); $('slc').scrollTop=0; slPeint(); }
function slPeint(){ if(slP)return; slP=requestAnimationFrame(()=>{ slP=null; const c=$('slc'),h=$('slh').offsetHeight,i0=Math.max(0,Math.floor((c.scrollTop-h)/SLH)-4),i1=Math.min(slL.length,i0+Math.ceil(c.clientHeight/SLH)+9); $('slv').style.height=slL.length*SLH+'px';
  $('slv').replaceChildren(...slL.slice(i0,i1).map((o,j)=>{ const r=document.createElement('div'); r.className='sr'; r.setAttribute('role','row'); r.setAttribute('aria-rowindex',i0+j+2); r.style.top=(i0+j)*SLH+'px'; if(o.e.id===satId&&satPin>=0)r.classList.add('on');
    const z=(t,k)=>{const s=document.createElement('span');s.setAttribute('role','cell');s.textContent=t||'–';if(k)s.className=k;r.append(s);return s;}; const a=z(''),b=document.createElement('button'),i=document.createElement('small'); b.textContent=o.n; i.textContent=o.t; i.style.color=SATG[o.e.g][1]; a.replaceChildren(b,i); b.onclick=()=>slVoir(o.e);
    z(o.p); z(o.d&&slDate(o.d)); z(Math.round(o.a).toLocaleString('fr-FR')+' km','gd'); z(o.m>=60?Math.floor(o.m/60)+' h '+String(Math.floor(o.m%60)).padStart(2,'0'):Math.round(o.m)+' min','gd'); z(o.b&&o.b[0].toUpperCase()+o.b.slice(1),'gd'); z(o.s,'gd'); return r; })); }); }
// montre sur le globe le satellite choisi, même s'il n'y est pas affiché d'habitude
async function slVoir(e){ slFerme(); opt.sats=1; $('at').checked=true; save(); try{ await SAT.ouvrir(); }catch(x){return;} orbA.s=orbA.s||Promise.resolve(); SAT.pos(now); let i=SAT.el.findIndex(o=>o.id===e.id); if(i<0){SAT.invite(e);i=SAT.el.length-1;} satPin=i; satId=e.id; pin=null; if(!$('pm').hidden)moonPanel(false); if(!$('pi').hidden)issPanel(false); BRUIT.jouer('sat');
  const b=SAT.pos(now),x=b[i*4],y=b[i*4+1],z=b[i*4+2],r=Math.hypot(x,y,z),loin=r-1>6; panneaux(); go(Math.asin(z/r)/R*(loin?.6:1),Math.atan2(y,x)/R+(loin?55:0),loin?HMAX:Math.max(2.6,(r-1)*1.55)); legK=''; dirty=true; infoT=0; }
$('slb').onclick=slOpen; $('slx').onclick=slFerme; $('sl').onclick=e=>{if(e.target===$('sl'))slFerme();}; $('slc').onscroll=slPeint; addEventListener('resize',()=>{if(!$('sl').hidden)slPeint();});
{ let t=0; $('slq').oninput=()=>{clearTimeout(t);t=setTimeout(slFiltre,120);}; $('slq').onkeydown=e=>{if(e.key==='Enter')e.target.blur();}; } $('slp').onchange=$('slt').onchange=slFiltre;
$('slh').onclick=e=>{const k=e.target.closest('button')?.dataset.k;if(!k)return;if(k===slK)slS=-slS;else{slK=k;slS=k==='d'?-1:1;}slFiltre();};
function info(){ panneaux(); if(ec)return;
  if(evF){ const d=evF.d; $('pn').textContent=d.n; $('p1').textContent=d.s; $('p2').hidden=false;$('p3').hidden=true; $('p2').textContent=!RELIEF.ok?'Chargement du relief…':evF.vu?'':(SOURIS?'Glissez pour avancer, clic droit pour tourner, molette pour zoomer':'Un doigt pour avancer, deux pour zoomer, tourner et incliner'); return; }
  if(SYS.on){ $('pn').textContent='Système solaire'; $('p1').textContent=new Date(now).toLocaleDateString('fr-FR',{day:'numeric',month:'long',year:'numeric'}); $('p3').hidden=true; $('p2').hidden=!!SYS.sel; $('p2').textContent='Touchez une planète. '+(SYS.real?'Vraies distances, planètes grossies.':'Vraies directions, distances resserrées.'); if(SYS.sel)sysCard(SYS.sel); return; }
  if(CIEL.on){ const c=skyC,a=alt(c.v,now); $('pn').textContent=c.n; $('p1').replaceChildren(Object.assign(document.createElement('b'),{textContent:hm(now,c.z)}),' · le ciel vu du sol'); $('p2').hidden=false;$('p3').hidden=true; $('p2').textContent=CIEL.say(now,t=>hm(+t,c.z)); sky(c.v); return; }
  if(pin&&pin.q){ qkInfo(pin.q); legend(); sky(pin.q.v); return; }
  let ev=null; if(evSel){ const {k,d}=evSel,q=k==='cy'?EVT.lieu(d,now):d; if(q)ev={la:q.la,lo:q.lo,n:k==='cy'?EVT.nom(d):k==='fu'?EVT.base(d):k==='fe'?(d.a>100?'Zone de feux':'Grand feu'):d.n}; }
  const at=pin||ev||(cam.h>1.2&&homeCity)||cam, la=at.la, lo=at.lo, v=vec(la,lo); let c=pin&&pin.c||(at===homeCity?homeCity:pin?near(v,.35):cam.h>1.2?near(v,8,1e6):near(v,1.2));
  const tz=fuseau(la,lo,v,c);
  const a=alt(v,now), st=a>-.833?'Jour':a>-6?'Crépuscule':a>-12?'Crépuscule':a>-18?'Fin de crépuscule':'Nuit';
  $('pn').textContent=at===ev?ev.n:c?c.n:deg(la,'N','S')+'  '+deg(lo,'E','O');
  const ct=c?land(c):''; $('p1').replaceChildren(Object.assign(document.createElement('b'),{textContent:hm(now,tz)}),' · '+(jourC(tz)+' · '+utc(tz)).replace(/(\S+) (\d+) (\S+)/,'$1\u00a0$2\u00a0$3')); $('p2').hidden=false; $('p3').hidden=!pin;
  const rs=riseSet(v,tz); $('p2').textContent=!pin?st:[ct&&ct!==c.n&&ct,...(rs.r||rs.t?[rs.r&&'lever '+hm(rs.r,tz),rs.t&&'coucher '+hm(rs.t,tz)]:[rs.up?'soleil de minuit':'nuit polaire'])].filter(Boolean).join(' · ');
  met(la,lo); legend(); sky(v);
}
const ROSE=['nord','nord-est','est','sud-est','sud','sud-ouest','ouest','nord-ouest'], rose=(u,v)=>ROSE[Math.round(((Math.atan2(u,v)/R+360)%360)/45)%8], nf=(x,d=0)=>x.toFixed(d).replace('.',',').replace(/^-/,'−');
function met(la,lo){ const o=[];
  if(fx&&fx.sea&&(opt.cur||opt.bg===2)){ const c=fx.cur(la,lo); if(c[2]>=0)o.push('courant '+nf(c[2]*3.6,1)+' km/h vers '+rose(c[0],c[1]),'eau '+nf(fx.water(la,lo))+' °C'); }
  const t=o.join(' · ').replace(/ (km|°C)/g,'\u00a0$1').replace("de l'","d'").replace('de nord','du nord').replace('de sud','du sud').replace('vers nord','vers le nord').replace('vers sud','vers le sud').replace('vers est',"vers l'est").replace('vers ouest',"vers l'ouest"); $('p3').textContent=t&&t[0].toUpperCase()+t.slice(1); }
let legK='',legH=0;
function legend(){ const r=[]; const g=[]; if(opt.wind)g.push(['Vent','wind','0','110 km/h']); if(opt.cur)g.push(['Courant','cur','0','6,5 km/h']); if(opt.bg)r.push([['Température','air','−40','45 °C'],['Mer','sea','−2','32 °C'],['Pluie','rain','faible','forte'],['Pluie','rain','faible','forte']][opt.bg-1]);
  const wx=opt.wind||opt.bolts||opt.bg===1||opt.bg>=3; let n=''; if(fx&&fx.meta&&wx&&fx.out){ const m=fx.meta,e=fx.out<0?m.t0:m.t0+(m.n-1)*m.step*36e5; n='Météo figée au '+new Date(e).toLocaleDateString('fr-FR',{day:'numeric',month:'long'})+(fx.out<0?', début':', fin')+' des prévisions'; }
  const st=opt.sats&&SAT.el; const k=JSON.stringify([r,g])+n+(st?SAT.src:''); if(k===legK)return; legK=k; legH=(r.length+(n?1:0))*22; dirty=true; const row=([a,c,x,y])=>{ const d=document.createElement('div'); d.append(...[a,x,'',y].map((t,i)=>{const e=document.createElement(i?'span':'b');e.textContent=t;if(i===2)e.style.background='linear-gradient(90deg,'+RAMP[c].join()+')';return e;})); return d; }; $('lg').replaceChildren(...g.filter(a=>a[1]==='wind').map(row)); $('lg2').replaceChildren(...g.filter(a=>a[1]==='cur').map(row)); $('lg3').replaceChildren(...(st?[(()=>{const p=document.createElement('p');p.className='sg';SATG.slice(0,SAT.src==='model'?4:6).forEach(([t,c])=>{const e=document.createElement('span'),i=document.createElement('i');i.style.background=c;e.append(i,t);p.append(e);});return p;})()]:[])); $('leg').replaceChildren(...r.map(row),...(n?[Object.assign(document.createElement('p'),{textContent:n})]:[])); }
/* La piste du curseur montre le jour et la nuit au lieu affiché */
let skyKey='';
const ramp=[[-18,[13,18,38]],[-10,[27,38,78]],[-4,[96,74,110]],[0,[222,130,74]],[6,[240,190,120]],[18,[122,178,222]],[60,[150,204,242]]];
function shade(a){ let i=1; while(i<ramp.length-1&&a>ramp[i][0])i++; const [x,p]=ramp[i-1],[y,q]=ramp[i],t=clamp((a-x)/(y-x),0,1); return `rgb(${p.map((v,k)=>Math.round(v+(q[k]-v)*t))})`; }
function yearLen(y){return Math.round((new Date(y+1,0,1)-new Date(y,0,1))/864e5);}
function sky(v){
  const d=new Date(now), k=[mode,v.map(x=>x.toFixed(2)),d.getFullYear(),mode==='h'?d.getMonth()+'/'+d.getDate():d.getHours()*4+(d.getMinutes()/15|0)].join(); if(k===skyKey)return; skyKey=k;
  const c=$('sky'),x=c.getContext('2d'),w=c.width,N=120; x.clearRect(0,0,w,c.height);
  for(let i=0;i<N;i++){ const f=i/(N-1), t=mode==='h'?new Date(d.getFullYear(),d.getMonth(),d.getDate(),0,f*1440):new Date(d.getFullYear(),0,1+f*(yearLen(d.getFullYear())-1),d.getHours(),d.getMinutes()); x.fillStyle=shade(alt(v,+t)); x.fillRect(Math.floor(i*w/N),0,Math.ceil(w/N)+1,c.height); }
}

/* ---------- Barre de temps ---------- */
const ICON={play:'<svg viewBox="0 0 24 24"><path d="M8 5l11 7-11 7z"/></svg>',pause:'<svg viewBox="0 0 24 24"><path d="M7 5h3.600v14H7zM13.400 5H17v14h-3.600z"/></svg>'};
const T=$('t'); let drag=false,shown='';
const zone=(Intl.DateTimeFormat().resolvedOptions().timeZone||'UTC');
function ui(){ if(ec)return ecUI();
  const d=new Date(now), k=[Math.floor(now/6e4),live,playing,mode].join(); if(k===shown)return; shown=k;
  $('clock').textContent=String(d.getHours()).padStart(2,'0')+':'+String(d.getMinutes()).padStart(2,'0');
  $('date').textContent=d.toLocaleDateString('fr-FR',{day:'numeric',month:'short',year:d.getFullYear()===new Date().getFullYear()?undefined:'numeric'});
  if(!drag)T.value=mode==='h'?d.getHours()*60+d.getMinutes():Math.round((new Date(d.getFullYear(),d.getMonth(),d.getDate())-new Date(d.getFullYear(),0,1))/864e5);
  T.setAttribute('aria-valuetext',$('clock').textContent+', '+$('date').textContent);
  $('live').classList.toggle('on',live);
}
function setMode(m){ mode=m; const y=new Date(now).getFullYear(); T.max=m==='h'?1439:yearLen(y)-1; T.setAttribute('aria-label',m==='h'?'Heure':'Jour de l’année');
  document.querySelectorAll('#mode button').forEach(b=>b.setAttribute('aria-pressed',b.dataset.m===m)); shown=skyKey='';dirty=true;infoT=0; }
function setSpeed(s){ speed=s; document.querySelectorAll('#spd button').forEach(b=>b.setAttribute('aria-pressed',+b.dataset.s===s)); }
function setPlay(p){ playing=p; if(p)live=false; $('play').innerHTML=p?ICON.pause:ICON.play; $('play').setAttribute('aria-label',p?'Pause':'Lecture'); dirty=true; }
let cran=-1; T.addEventListener('input',()=>{ { const k=Math.floor(+T.value/(mode==='h'?60:7)); if(k!==cran){cran=k;BRUIT.jouer('cran',35);} } const d=new Date(now),v=+T.value; live=false; if(playing)setPlay(false);
  now=+(mode==='h'?new Date(d.getFullYear(),d.getMonth(),d.getDate(),0,v):new Date(d.getFullYear(),0,1+v,d.getHours(),d.getMinutes())); dirty=true; infoT=0; });
T.addEventListener('pointerdown',()=>drag=true); for(const e of ['pointerup','pointercancel','change'])T.addEventListener(e,()=>drag=false);
$('play').onclick=()=>{BRUIT.jouer(playing?'pause':'lecture');setPlay(!playing);};
$('live').onclick=()=>{ BRUIT.jouer('lieu'); setPlay(false); live=true; now=Date.now(); shown='';dirty=true;infoT=0; };
$('mode').onclick=e=>{const m=e.target.dataset.m;if(m)setMode(m)};
$('spd').onclick=e=>{const s=+e.target.dataset.s;if(s){setSpeed(s);setPlay(true)}};

/* ---------- Gestes ---------- */
const pts=new Map(); let moved=0,downT=0,g0=null,hist=[],multi=false,lastTap=0,tapTimer=0;
const calm=matchMedia('(prefers-reduced-motion:reduce)').matches;
function pan(dx,dy){ if(ec&&ec.g)return; const k=Math.min(cam.h/foc,.9*(1+cam.h)/foc)/R, c=Math.cos(cam.br),s=Math.sin(cam.br), x=dx*c-dy*s, y=dx*s+dy*c;
  cam.la=clamp(cam.la+y*k,-88,88); cam.lo=((cam.lo-x*k/Math.max(Math.cos(cam.la*R),.2)+540)%360)-180; dirty=true; if(!pin)infoT=Math.min(infoT,performance.now()+120); }
let over=1;
function zoom(f){ if(SYS.on)return; if(!tour&&f>1&&cam.h>=HMAX*.995&&$('pm').hidden&&$('pi').hidden){over*=f;if(over>(zr?1.9:1.15)){over=1;zr=0;sysOpen();return;}} else over=1; if(!tour&&cam.h*f>HMIN&&cam.h*f<HMAX)BRUIT.zoom(f,cam.h); if(zr>0&&cam.h<HMAX&&cam.h*f>=HMAX)zr=0; cam.h=clamp(cam.h*f,HMIN,HMAX); dirty=true; }
// zoom adouci (molette, pavé tactile, boutons, élan des doigts) : zr est ce qu'il reste à parcourir, en logarithme
let zr=0,appui=0,appuiT=0;
const molette=e=>{const d=e.deltaY*(e.deltaMode===1?33:e.deltaMode===2?400:1);return e.ctrlKey?clamp(d,-50,50)*.012:clamp(d,-140,140)*.0035;};
function pousse(l){ if(evF)return evZoom(Math.exp(l)); if(!SYS.on&&!CIEL.on)fly=null; if(zr*l<0)zr=0; zr=clamp(zr+l,-2.5,2.5); }
const zoomVue=f=>ec&&ec.g?ecLoupe(f):SYS.on?SYS.zoom(f):CIEL.on?CIEL.zoom(f):zoom(f);
function zoomTick(dt){ if(appui&&performance.now()-appuiT>280)pousse(appui*dt*.0026); if(!zr)return false; const p=Math.abs(zr)<.004?zr:zr*(1-Math.exp(-dt/110)); zoomVue(Math.exp(p)); if(zr)zr-=p; if(Math.abs(zr)<1e-6)zr=0; return true; }
function vueNormale(){ BRUIT.jouer('vole'); zr=0; if(evF)$('rc').onclick(); else if(SYS.on)SYS.vue(); else if(CIEL.on)CIEL.vue(); else if(ec){if(ec.g){ec.zo=1;dirty=true;}else ecCadre();} else go(cam.la,cam.lo,homeH); }
for(const [i,s] of [['zp',-1],['zm',1]]){ const b=$(i); b.addEventListener('pointerdown',e=>{if(e.button)return;b.setPointerCapture(e.pointerId);appui=s;appuiT=performance.now();pousse(s*.5);}); for(const t of ['pointerup','pointercancel','lostpointercapture'])b.addEventListener(t,()=>{appui=0;}); b.onclick=e=>{if(!e.detail)pousse(s*.5);}; }
$('zn').onclick=vueNormale;
for(const i of ['gl','sys','ciel'])$(i).addEventListener('wheel',e=>{e.preventDefault();pousse(molette(e));},{passive:false});
const two=()=>{const [a,b]=[...pts.values()];return {d:Math.hypot(a[0]-b[0],a[1]-b[1])||1,a:Math.atan2(b[1]-a[1],b[0]-a[0]),x:(a[0]+b[0])/2,y:(a[1]+b[1])/2}};
{ let ex=null; cv.addEventListener('pointerdown',e=>{ex=e.clientX;}); cv.addEventListener('pointermove',e=>{ if(ex!==null&&tour&&tour.sc===3&&tour.sa>.5&&(e.buttons||e.pointerType==='touch')){RELIEF.turn((e.clientX-ex)*.35);ex=e.clientX;} }); }
cv.addEventListener('pointerdown',e=>{ cv.setPointerCapture(e.pointerId); if(ec&&ec.in)ecFinIntro(); pts.set(e.pointerId,[e.clientX,e.clientY]); zr=zv=0; if(!tour){vel=fly=null;follow=false;} close(); if(pts.size===1){moved=0;downT=e.timeStamp;multi=false;hist=[];} else {multi=true;g0=two();} });
cv.addEventListener('pointermove',e=>{ const p=pts.get(e.pointerId); if(!p)return; const dx=e.clientX-p[0],dy=e.clientY-p[1]; p[0]=e.clientX;p[1]=e.clientY;
  if(tour&&!tour.held){ if(pts.size===1){moved+=Math.hypot(dx,dy);if(moved<10)return;} else g0=two(); tour.held=true; vel=fly=null; follow=false; tour.run=false; SOUND.pause(true); tourBtn(); }
  if(pts.size===1){ moved+=Math.hypot(dx,dy); if(moved>14)moving(true); pan(dx,dy); hist.push([e.timeStamp,dx,dy]); if(hist.length>8)hist.shift(); }
  else if(pts.size===2){ moving(true); const g=two(); { const l=Math.log(g0.d/g.d),t=e.timeStamp-zt; if(t>0){zv+=(l/Math.max(t,4)-zv)*Math.min(1,t/50);zt=e.timeStamp;}else zv+=l/50; } ec&&ec.g?ecLoupe(g0.d/g.d):zoom(g0.d/g.d); let r=ec&&ec.g?0:g.a-g0.a; r=Math.atan2(Math.sin(r),Math.cos(r)); cam.br+=r; pan(g.x-g0.x,g.y-g0.y); g0=g; } });
const moving=o=>document.body.classList.toggle('moving',o&&!tour);
let zv=0,zt=0; // vitesse du pincement
function up(e){ if(pts.size===2&&pts.has(e.pointerId)&&e.type==='pointerup'&&!tour&&!calm&&e.timeStamp-zt<70&&Math.abs(zv)>.0004)zr=clamp(zv*170,-.8,.8); if(pts.size<=1)moving(false); if(tour&&pts.size<=1)tour.held=false; if(!pts.delete(e.pointerId))return; if(pts.size){hist=[];if(pts.size===2)g0=two();return;}
  if(Math.abs(Math.atan2(Math.sin(cam.br),Math.cos(cam.br)))<.12&&multi)cam.br=0;
  if(e.type==='pointercancel'||multi)return;
  if(moved<8&&e.timeStamp-downT<400){ const x=e.clientX,y=e.clientY; if(e.timeStamp-lastTap<300){clearTimeout(tapTimer);lastTap=0;if(ec&&ec.g){ec.zo=ec.zo>1.3?1:2.2;dirty=true;return;}const g=pick(x,y);if(!tour)BRUIT.jouer('vole');go(g?g[0]:cam.la,g?g[1]:cam.lo,cam.h*.45);} else {lastTap=e.timeStamp;tapTimer=setTimeout(()=>tap(x,y),300);} return; }
  const h=hist.filter(a=>e.timeStamp-a[0]<90); if(h.length>1&&!calm){ const t=Math.max(e.timeStamp-h[0][0],16); vel=[h.reduce((s,a)=>s+a[1],0)/t,h.reduce((s,a)=>s+a[2],0)/t]; } }
cv.addEventListener('pointerup',up); cv.addEventListener('pointercancel',up);
for(const e of ['gesturestart','gesturechange'])document.addEventListener(e,x=>x.preventDefault());
cv.addEventListener('keydown',e=>{ const k={ArrowLeft:[40,0],ArrowRight:[-40,0],ArrowUp:[0,40],ArrowDown:[0,-40]}[e.key]; if(k)pan(...k); else if(e.key==='+'||e.key==='=')pousse(-.4); else if(e.key==='-')pousse(.4); else if(e.key==='0')vueNormale(); else if(e.key===' '){if(tour)$('tp').click();else setPlay(!playing);} else return; e.preventDefault(); });
function tap(x,y){ if(tour)return; if(evTap(x,y))return; evSel=null; if(ec){ if(ec.g)return; const g=pick(x,y); if(!g)return; const c=near(vec(...g),.8); ecVille(c||{n:deg(g[0],'N','S')+' '+deg(g[1],'E','O'),la:g[0],lo:g[1],v:vec(...g)}); return; } { const q=qkTap(x,y); if(q){BRUIT.jouer('seisme');pin={la:q.la,lo:q.lo,v:q.v,n:'',q};dirty=true;infoT=0;return;} } if(issXY&&Math.hypot(issXY[0]-x,issXY[1]-y)<Math.max(26,issXY[2])){ if($('pi').hidden)openISS(); return; }
  satPin=-1; if(opt.sats&&SAT.el){ const b=SAT.pos(now); let m=16; for(let i=0;i<b.length;i+=4){const q=[b[i],b[i+1],b[i+2]];if(hidden(q))continue;const p=flat(q);if(!p)continue;const d=Math.hypot(p[0]-x,p[1]-y);if(d<m){m=d;satPin=i/4;}} dirty=true; if(satPin>=0){satId=SAT.el[satPin].id;pin=null;if(!$('pm').hidden)moonPanel(false);if(!$('pi').hidden)issPanel(false);BRUIT.jouer('sat');infoT=0;return;} infoT=0; } if(moonXY&&Math.hypot(moonXY[0]-x,moonXY[1]-y)<Math.max(24,moonXY[2]+8)){ if($('pm').hidden){BRUIT.jouer('lune');moonPanel(true);goMoon();} return; } const g=pick(x,y); if(!g){pin=null;} else { BRUIT.jouer('lieu'); let b=null,m=26; const mr=cam.h>3?3:cam.h>1?5:9; for(const c of cities){ if(c.k>mr)break; const p=project(c.v); if(p){const d=Math.hypot(p[0]-x,p[1]-y);if(d<m){m=d;b=c;}} }
    pin=b?{la:b.la,lo:b.lo,v:b.v,n:b.n,c:b}:{la:g[0],lo:g[1],v:vec(...g),n:''}; } dirty=true;infoT=0; }
function go(la,lo,h,roll=0){ h=clamp(h,HMIN,tour?24:HMAX); let dl=((lo-cam.lo+540)%360)-180; const far=Math.hypot(la-cam.la,dl)/90; let br=Math.atan2(Math.sin(cam.br),Math.cos(cam.br));
  if(calm){Object.assign(cam,{la:clamp(la,-88,88),lo,h,br:roll});dirty=true;return;}
  vel=null; zr=0; fly={t:0,d:700+900*Math.min(far,1.4),a:{...cam,br},la:clamp(la,-88,88),dl,h,br:roll,up:Math.max(0,Math.min(far*2.2,3)-Math.min(cam.h,h))}; }

/* ---------- Le ciel de ce soir ---------- */
let starsRaw=null,skyC=null,skyKeep=null;
const etoiles=()=>etoiles.p||=prend('stars.json').then(r=>{if(!r.ok)throw Error(r.status);return r.json()}).then(st=>{ const sa=new Float32Array(st.length*4); st.forEach((s,i)=>{sa[i*4]=s[0]*R/100;sa[i*4+1]=s[1]*R/100;sa[i*4+2]=s[2]/10;sa[i*4+3]=s[3]/10;}); VAO.star=gl.createVertexArray();gl.bindVertexArray(VAO.star);gl.bindBuffer(gl.ARRAY_BUFFER,gl.createBuffer());gl.bufferData(gl.ARRAY_BUFFER,sa,gl.STATIC_DRAW);gl.enableVertexAttribArray(0);gl.vertexAttribPointer(0,4,gl.FLOAT,false,0,0);gl.bindVertexArray(null); starsRaw=st;nStar=st.length;dirty=true; }).catch(e=>{etoiles.p=null;throw e;});
function skyOpen(at,look){ if(!starsRaw){etoiles().catch(()=>{starsRaw=[];}).then(()=>skyOpen(at,look));return;} close(); if(!$('pi').hidden)issPanel(false); if(!$('pm').hidden)moonPanel(false); if(!SAT.iss)SAT.loadISS().catch(()=>{});
  skyC=pin&&!pin.q&&pin.c||homeCity; skyC.z||=zoneOf(skyC.la,skyC.lo,skyC.i); skyKeep={now,live,mode}; setMode('h');
  if(at){live=false;setPlay(false);now=at;} else if(alt(skyC.v,now)>-10){ let t=now; for(let i=0;i<150&&alt(skyC.v,t)>-17;i++)t+=6e5; if(alt(skyC.v,t)<=-12){live=false;setPlay(false);now=t;} }
  BRUIT.jouer('ciel'); document.body.classList.add('sky'); $('leg').hidden=true; CIEL.open(skyC,starsRaw,now,look); shown='';dirty=true;infoT=0; $('ciel').focus({preventScroll:true}); }
function skyClose(){ if(!CIEL.on)return; CIEL.trace=null; BRUIT.jouer('sol'); CIEL.close(); setPlay(false); document.body.classList.remove('sky'); $('leg').hidden=false; live=skyKeep.live;now=live?Date.now():skyKeep.now;setMode(skyKeep.mode);shown='';dirty=true;infoT=0; }
$('bc').onclick=()=>skyOpen(); $('cx').onclick=()=>ec?ecClose():evF?evClose():SYS.on?sysClose():cielFin();
/* ---------- Everest en vue libre ---------- */
let evF=null; const pm=d=>d.mo&&!d.mo.loin; // monument : on tourne autour de près
function evOpen(k){ if(evF||tour||SYS.on||CIEL.on||!ready)return; BRUIT.jouer('vole'); close(); $('fin').hidden=true; if(!$('pi').hidden)issPanel(false); if(!$('pm').hidden)moonPanel(false); setPlay(false); vel=fly=null; follow=false;
  const d=LIEUX.find(l=>l.k===k); evF={d,k,a:0,to:1,x:0,y:0,gx:0,gy:0,az:d.az-23,el:d.el,r:d.r*1.17,ga:d.az,ge:d.el,gr:d.r,ch:true,geste:()=>{}}; touches.clear(); document.body.classList.add('ev'); $('ev').hidden=false; $('leg').hidden=true; dirty=true;infoT=0; $('ev').focus({preventScroll:true}); go(...d.at,.12); Object.assign(fly,{sep:1,up:0,d:1500});
  Promise.all([RELIEF.load(gl,prog,k),new Promise(r=>setTimeout(r,1150))]).then(()=>{ if(evF&&evF.k===k&&RELIEF.use(k)){RELIEF.reset();const [x,y]=RELIEF.xy(...d.at);const h=pm(d)?d.z:0;Object.assign(evF,{x,y,gx:x,gy:y,pret:1,h,gh:h});if(d.mo){$('nuit').hidden=false;$('nuit').setAttribute('aria-pressed','false');RELIEF.nuit=0;} if(evF.pose){const [a,b,c2,X,Y,Z,n]=evF.pose,m=pm(d)?6:d.S[0]*.32,g={ga:a,ge:clamp(b,3,85),gr:clamp(c2,.03,d.r*1.6),gx:clamp(X,-m,m),gy:clamp(Y,-m,m),gh:clamp(Z,0,9)};Object.assign(evF,g,{az:g.ga,el:g.ge,r:g.gr,x:g.gx,y:g.gy,h:g.gh});if(n&&d.mo)$('nuit').click();} infoT=0;} }).catch(()=>{if(evF&&evF.k===k)evClose();}); }
function evClose(){ if(!evF||!evF.to)return; BRUIT.jouer('ferme'); evF.to=0; evF.pr=evF.cu=null; $('ev').hidden=$('nuit').hidden=$('rc').hidden=true; if(evF.a===0)evEnd(); }
function evEnd(){ const d=evF.d; evF=null; document.body.classList.remove('ev'); $('leg').hidden=false; go(...d.at,.12); shown='';dirty=true;infoT=0; }
// vrai : rien n'a bougé, l'image affichée reste bonne
const SOURIS=matchMedia('(hover:hover) and (pointer:fine)').matches, touches=new Set(); let evQ=1; // evQ : finesse d'image retenue pour les lieux en 3D
// déplacement du point visé : u vers la droite de l'écran, v vers l'avant (km)
const evBord=()=>pm(evF.d)?clamp(9-evF.gr*.9,3,5.5):evF.d.S[0]*.32;
// point du sol (plan à la hauteur h) sous le pixel q ; près de l'horizon on descend de o pixels, pour que le sol ne file pas
function evSol(q,q2,h,o){ const V=RELIEF.V,f=y=>{const X=q[0]-V.cx,Y=y-V.cy,d=[0,1,2].map(i=>V.f[i]*V.fo+V.X[i]*X-V.U[i]*Y);return [d,d[2]/Math.hypot(...d)];}; if(o===undefined){ const b=Math.min(q[1],q2[1]); o=0; while(o<V.Ht&&f(b+o)[1]>-.16)o+=12; }
  const [d]=f(q[1]+o),t=Math.max(.002,V.E[2]-h)/Math.max(1e-6,-d[2]); return {x:V.E[0]+d[0]*t,y:V.E[1]+d[1]*t,o}; }
// hauteur du terrain sous le pixel q : le long du regard, premier point sous le relief
function evHaut(q){ const V=RELIEF.V,X=q[0]-V.cx,Y=q[1]-V.cy,d=[0,1,2].map(i=>V.f[i]*V.fo+V.X[i]*X-V.U[i]*Y),l=Math.hypot(...d),m=evF.r*4; for(let i=1;i<=160;i++){const t=m*(i/160)**1.6/l,z=RELIEF.hAt(V.E[0]+d[0]*t,V.E[1]+d[1]*t);if(V.E[2]+d[2]*t<=z)return z;} return RELIEF.hAt(evF.x,evF.y); }
function evMove(u,v){ const a=evF.az*Math.PI/180,m=evBord(); evF.gx=clamp(evF.gx-u*Math.cos(a)-v*Math.sin(a),-m,m); evF.gy=clamp(evF.gy+u*Math.sin(a)-v*Math.cos(a),-m,m); }
const evLoin=()=>{const [x,y]=RELIEF.xy(...evF.d.at);return Math.hypot(evF.gx-x,evF.gy-y);};
function evTick(dt){ const e=evF,c=RELIEF.cam,m=1-Math.exp(-dt/130);
  if(e.pret&&e.to){ e.geste(dt); const T=(...c)=>c.some(x=>touches.has(x))?1:0; let jx=T('KeyD','ArrowRight')-T('KeyA','ArrowLeft'),jy=T('KeyW','ArrowUp')-T('KeyS','ArrowDown'); const l=Math.hypot(jx,jy)||1,f=(T('ShiftLeft','ShiftRight')?2.2:1)/l,tr=T('KeyE')-T('KeyQ'); jx*=f;jy*=f; if(tr)e.ga-=tr*dt*.06;
    if(jx||jy){ if(!e.vu){e.vu=1;infoT=0;} const k=Math.max(e.r,.15)*Math.min(dt,60)/1000*.8; evMove(jx*k,jy*k); } if((jx||jy||e.cu)&&pm(e.d)&&evLoin()>.2)e.gh+=(Math.min(e.gh,.012+.05*e.gr)-e.gh)*(1-Math.exp(-dt/600)); const o=evLoin()<Math.max(.12,e.d.r*.3); if($('rc').hidden!==o)$('rc').hidden=o; } if(!e.pret){if(!e.to)evEnd();return false;} const a0=e.a; e.a=clamp(e.a+(e.to?1:-1)*vrai/700,0,1); if(!e.to&&e.a===0){evEnd();return false;}
  const P=e.cu&&evSol(e.pr,e.cu,e.z0); let d=Math.abs(e.a-a0); for(const [k,g] of [['az','ga'],['el','ge'],['r','gr'],['x','gx'],['y','gy'],['h','gh']]){const v=(e[g]-e[k])*m;e[k]+=v;d+=Math.abs(v);}
  c.az=e.az;c.el=e.el;c.r=e.r;c.x=e.x;c.y=e.y;
  const z=RELIEF.hAt(e.x,e.y)-.25,k=clamp((e.r/e.d.r-.22)/.52,0,1); const zv=pm(e.d)?z+.25+e.h:z+(e.d.z-z)*k; if(e.zs===undefined)e.zs=zv; { const q=(zv-e.zs)*(1-Math.exp(-dt/220)); e.zs+=q; e.dz=Math.abs(q); d+=e.dz; } c.z=e.zs;
  if(P){ const V=RELIEF.V; RELIEF.view(V.W,V.Ht,V.cy/.52); const Q=evSol(e.cu,e.cu,e.z0,P.o); let u=P.x-Q.x,v=P.y-Q.y; const l=Math.hypot(u,v),m=e.r*.6,f=l>m?m/l:1,M=evBord(); const gx=e.gx,gy=e.gy; e.gx=clamp(gx+u*f,-M,M);e.gy=clamp(gy+v*f,-M,M); e.x+=e.gx-gx;e.y+=e.gy-gy; c.x=e.x;c.y=e.y; d+=l; e.pr=e.cu; if(!e.tenu)e.cu=null; }
  e.mv=d>4e-4||RELIEF.fade; const w=W+'|'+Ht+'|'+q; if(w!==e.w){e.w=w;e.ch=true;} dirty=false; if(e.mv||e.ch){e.ch=false;redraw=true;return false;} return true; }
$('nuit').onclick=()=>{ if(!evF)return; RELIEF.nuit=!RELIEF.nuit; $('nuit').setAttribute('aria-pressed',RELIEF.nuit); BRUIT.jouer('lieu'); evF.ch=true; };
let evZoom=()=>{};
{ const el=$('ev'),pt=new Map(); let mv=0,g0=null,mode='',za=0,ta=0,ya=0,vx=0,vy=0,base=null,roue=null,tap0=null; const two=()=>{const [a,b]=[...pt.values()];return [Math.hypot(a[0]-b[0],a[1]-b[1])||1,(a[0]+b[0])/2,(a[1]+b[1])/2,Math.atan2(b[1]-a[1],b[0]-a[0])];}, zoom=f=>{const r=evF.gr;evF.gr=clamp(r*f,evMin(),pm(evF.d)?evF.d.mo.max||6.5:evF.d.r*1.5);BRUIT.zoom(f,evF.gr/8);};
  const evMin=()=>{const s=RELIEF.st;if(pm(evF.d))return evF.d.mo.rm;return s&&Math.hypot(evF.gx-s.O[0],evF.gy-s.O[1])<.3?.05:evF.d.r*(evF.d.mo?.1:.2);};
  // comme dans un jeu de ville : un doigt attrape le sol, deux doigts zooment et tournent autour d'eux, ou inclinent s'ils montent ensemble
  const prend=q=>{evF.pr=q;evF.z0=evHaut(q);}, vu=()=>{if(!evF.vu){evF.vu=1;infoT=0;}}, plonge=()=>{ if(!evF.inc)evF.ge=Math.max(evF.ge,pm(evF.d)?34:42); }, incline=dy=>{evF.inc=1;evF.ge=clamp(evF.ge+dy*.25,pm(evF.d)?4:6,82);};
  const geste=dt=>{ const e=evF; e.tenu=0; e.cu=null; if(!RELIEF.V)return;
    if(pt.size===2){ roue=null; const g=two(); if(!g0){g0=g;za=ta=ya=vx=vy=0;mode='';prend([g[1],g[2]]);return;} const z=Math.log(g0[0]/g[0]),t=Math.atan2(Math.sin(g[3]-g0[3]),Math.cos(g[3]-g0[3])),dy=g[2]-g0[2],m0=[g0[1],g0[2]]; g0=g;
      if(!mode){ za+=z;ta+=t;ya+=dy; if(Math.abs(za)>.07||Math.abs(ta)>.12)mode='z';else if(Math.abs(ya)>16&&Math.abs(Math.cos(g[3]))>.5)mode='i';else return; vu(); prend([g[1],g[2]]); if(mode==='z')plonge(); }
      if(mode==='i'){incline(-dy);return;} const r0=e.gr; zoom(Math.exp(z)); e.r*=e.gr/r0; const a=t*180/Math.PI; e.ga-=a;e.az-=a; e.pr=m0; e.cu=[g[1],g[2]]; e.tenu=1; return; }
    g0=null;
    if(pt.size===1&&mode==='g'){ const p=[...pt.values()][0]; e.cu=[p[0],p[1]]; e.tenu=1; const q=Math.min(1,dt/50); vx+=((p[0]-e.pr[0])/dt-vx)*q;vy+=((p[1]-e.pr[1])/dt-vy)*q; base=e.cu; return; }
    if(!pt.size&&base&&(vx||vy)){ if(Math.hypot(vx,vy)<.02){vx=vy=0;roue=base;return;} e.pr=base; e.cu=[base[0]+vx*dt,base[1]+vy*dt]; const f=Math.exp(-dt/260);vx*=f;vy*=f; return; }
    if(roue){ if(Math.abs(Math.log(e.r/e.gr))<.004&&!(e.dz>e.r*2e-4))roue=null; else {e.pr=e.cu=roue;} } };
  const vers=(f,q)=>{ evF.geste=geste; vx=vy=0; if(!RELIEF.V)return; prend(q); roue=q; zoom(f); evF.ch=true; };
  el.addEventListener('contextmenu',e=>e.preventDefault());
  el.addEventListener('pointerdown',e=>{ if(!evF)return; if(e.button===1)e.preventDefault(); el.setPointerCapture(e.pointerId); if(pt.size>1)return; pt.set(e.pointerId,[e.clientX,e.clientY]); vx=vy=0;g0=null;roue=null;evF.geste=geste;evF.ch=true; if(pt.size===1){mv=0;mode=e.pointerType==='mouse'&&(e.button||e.ctrlKey||e.shiftKey)?'r':'';}else{mv=99;mode='';} });
  el.addEventListener('pointermove',e=>{ const p=pt.get(e.pointerId); if(!p||!evF)return; const dx=e.clientX-p[0],dy=e.clientY-p[1]; p[0]=e.clientX;p[1]=e.clientY;mv+=Math.hypot(dx,dy); evF.ch=true; if(pt.size>1||mv<6)return; if(mode==='r'){vu();evF.ga+=dx*.32;incline(dy);} else if(mode!=='g'&&RELIEF.V&&evF.pret){mode='g';vu();plonge();prend([p[0],p[1]]);el.classList.add('pris');} });
  const up=e=>{ if(!pt.delete(e.pointerId)||!evF)return; g0=null; evF.ch=true; if(pt.size){roue=null;mode='';mv=7;vx=vy=0;return;} el.classList.remove('pris'); if(mode!=='g')vx=vy=0; if(mode==='g'||mode==='z')roue=mode==='g'&&(vx||vy)?null:evF.pr; mode='';
    if(e.type==='pointerup'&&mv<8&&!e.button){ const t=e.timeStamp,q=[e.clientX,e.clientY],s=RELIEF.peakAt(...q); if(tap0&&t-tap0[2]<320&&Math.hypot(q[0]-tap0[0],q[1]-tap0[1])<30){tap0=null;vu();plonge();vers(.5,q);return;} tap0=[...q,t];
      if(s){tap0=null;roue=null;BRUIT.jouer('lieu');[evF.gx,evF.gy]=RELIEF.xy(...s);if(pm(evF.d)){evF.gh=s.zh*.5;evF.gr=Math.min(evF.gr,Math.max(.07,s.zh*2.3));return;}evF.gr=Math.min(evF.gr,s.zh?.085:evF.d.r*.56);if(s.zh){evF.ga=evF.az+((55-evF.az+540)%360+360)%360-180;evF.ge=8;}} } }; el.addEventListener('pointerup',up);el.addEventListener('pointercancel',up);
  evZoom=zoom; el.addEventListener('wheel',e=>{e.preventDefault();if(evF&&evF.pret){vu();vers(Math.exp(molette(e)*.8),[e.clientX,e.clientY]);}},{passive:false});
  // clavier : ZQSD ou flèches pour avancer, A et E pour tourner, Maj pour aller plus vite (codes physiques, donc WASD sur un clavier anglais)
  addEventListener('keydown',e=>{ if(!evF||e.ctrlKey||e.metaKey||e.altKey)return; if(e.key==='+'||e.key==='-'){zoom(e.key==='+'?.85:1.18);evF.ch=true;return;} if(/^(Key[WASDQE]|Arrow\w+|Shift\w+)$/.test(e.code)){touches.add(e.code);evF.ch=true;if(e.code[0]==='A')e.preventDefault();} });
  addEventListener('keyup',e=>touches.delete(e.code)); addEventListener('blur',()=>touches.clear());
  $('rc').onclick=()=>{ if(!evF)return; BRUIT.jouer('lieu'); const d=evF.d; [evF.gx,evF.gy]=RELIEF.xy(...d.at); evF.gh=pm(d)?d.z:0; evF.gr=d.r; evF.ge=d.el; evF.inc=0; vx=vy=0; roue=null; }; }
{ const T=t=>Object.assign(document.createElement('h3'),{textContent:t}),C=l=>{const b=carte(l.k,l.n,l.s,'',()=>evOpen(l.k));b.dataset.l=l.k;return b;}; let fait=0; const plein=()=>{ if(fait++)return; $('vr').replaceChildren(T('Montagnes et paysages'),...LIEUX.filter(l=>!l.mo).map(C),T('Villes et monuments'),...LIEUX.filter(l=>l.mo).map(C)); }; plein(); }
/* ---------- Éclipses vues d'une ville ---------- */
let ec=null,ecKeep=null; const EC_V=[[30,'30 s/s'],[60,'1 min/s'],[300,'5 min/s']];
const ecPct=f=>f>=.9995?'100 %':f>.99?(Math.floor(f*1000)/10).toFixed(1).replace('.',',')+' %':Math.round(f*100)+' %', ecDate=t=>new Date(t).toLocaleDateString('fr-FR',{day:'numeric',month:'long',year:'numeric'});
function ecOpen(t,c){ if(!ready||evF)return; if(tour)endTour(); if(CIEL.on)skyClose(); if(SYS.on)sysEnd(); if(!$('gate').hidden)gate(false); close(); $('fin').hidden=true; if(!$('pi').hidden)issPanel(false); if(!$('pm').hidden)moonPanel(false); BRUIT.jouer('ciel');
  if(!ec){ ecKeep={now,live,mode,speed,cam:{...cam},pin,opt:{...opt}}; Object.assign(opt,{wind:0,cur:0,planes:0,aur:0,bolts:0,bg:0,iss:0,sats:0,quakes:0,names:1,borders:1,moon:0}); fx&&fx.need(); borders(); }
  pin=null; follow=false; vel=null; ec={c:c||homeCity,g:0,f:0,i:0,zo:1}; document.body.classList.add('ecl'); $('ec').hidden=false; $('leg').hidden=true; const l=ECLIPSE.liste(); ecChoix(t?l.reduce((a,b)=>Math.abs(b.t-t)<Math.abs(a.t-t)?b:a):l.find(e=>e.t>Date.UTC(2026,7,12)&&e.t<Date.UTC(2026,7,13))); $('ec').focus({preventScroll:true}); }
function ecClose(){ if(!ec)return; BRUIT.jouer('ferme'); epClose(); ec=null; lab.style.opacity=''; const k=ecKeep; Object.assign(opt,k.opt); fx&&fx.need(); document.body.classList.remove('ecl'); $('ec').hidden=true; $('leg').hidden=false; setPlay(false); setSpeed(k.speed); live=k.live; now=live?Date.now():k.now; pin=k.pin; setMode(k.mode); resize(); go(k.cam.la,k.cam.lo,Math.max(k.cam.h,.3)); shown=legK='';dirty=true;infoT=0; }
// éclipse e, depuis la ville ec.c ; joue : relancer depuis le début
function ecMet(e,joue){ const c=ec.c; c.z||=zoneOf(c.la,c.lo,c.i); if(ec.e!==e){ec.e=e;ec.b=e.k==='partial'?[]:ECLIPSE.bande(e.t);} ec.v=null; ec.L=ECLIPSE.lieu(c.la,c.lo); const o=ec.o=ECLIPSE.local(ec.L,e.t); ec.vis=o&&o.fv>.002; const m=5*6e4; ec.a=o?(o.le?o.le-m:o.c1-m):e.t-54e5; ec.z=o?(o.co?Math.min(o.co+m,o.c4+m):o.c4+m):e.t+54e5; if(!ec.vis){ec.a=e.t-54e5;ec.z=e.t+54e5;}
  now=clamp(now,ec.a,ec.z); if(joue)now=ec.a+(ec.vis?m*.7:0); live=false; ec.in=null; if(joue)setSpeed(ec.vit||=60); ecTexte(); resize(); ecCadre(); setPlay(!!joue&&!calm); dirty=true; ecUI(true); }
function ecCadre(){ const c=ec.c,v=vec(c.la,c.lo),o=ec.o,s=MOON.shadow(o?o.t:ec.e.t)||(ec.e.la!==undefined?[ec.e.la,ec.e.lo]:null); let la=c.la,lo=c.lo,h=1.1; if(s){ const w=vec(...s),g=Math.acos(clamp(dot(v,w),-1,1)); if(g<1.25){const m=v.map((x,i)=>x*.6+w[i]*.4),l=Math.hypot(...m);la=Math.asin(m[2]/l)/R;lo=Math.atan2(m[1],m[0])/R;} h=clamp(g*1.9+.35,.55,2.4); } go(la,lo,h*(W<760?1.25:1.5)); }
const ecType=o=>o.tot?'Totale':o.ann?'Annulaire':'Partielle', ecMot={total:'totale',annular:'annulaire',partial:'partielle',hybrid:'totale'};
function ecTexte(){ const {e,o,c}=ec,z=c.z,H=t=>hm(t,z).replace(':',' h '); $('ed').textContent=ecDate(e.t); $('ek').textContent='Éclipse '+ecMot[e.k]; $('en').textContent=c.n;
  // villes où elle est totale (ou annulaire)
  const out=[]; if(!ec.v){ if(ec.b.length)for(const x of cities.filter(x=>x.p>9e4).sort((a,b)=>dot(b.v,ec.L.U)-dot(a.v,ec.L.U))){ if(out.length>=4)break; let m=-1;for(const q of ec.b){const d=dot(x.v,q.c);if(d>m)m=d;} if(m<Math.cos(2.4*R)||out.some(y=>dot(y.v,x.v)>Math.cos(1.6*R)))continue; const l=ECLIPSE.local(ECLIPSE.lieu(x.la,x.lo),e.t); if(l&&(l.tot||l.ann)&&l.alt>1.5)out.push(x); } ec.v=out; }
  const tot=o&&(o.tot||o.ann); $('et').hidden=!ec.v.length||tot; $('et').replaceChildren(...ec.v.slice(0,3).map(x=>{const b=document.createElement('button');b.textContent=(e.k==='annular'?'Anneau complet à ':'Totale à ')+x.n;b.onclick=()=>ecVille(x);return b;}));
  // repères sous la courbe
  ec.r=!ec.vis?[]:[o.le?['Lever',o.le]:['Début',o.c1],[o.tot?'Totalité':o.ann?'Anneau':'Maximum',o.tot||o.ann?o.t:o.tv],o.co?['Coucher',o.co]:['Fin',o.c4]]; $('eR').replaceChildren(...ec.r.map(([n,t])=>{const b=document.createElement('button');b.append(n,Object.assign(document.createElement('b'),{textContent:H(t)}));b.onclick=()=>{ecArret();now=clamp(t-(o.tot&&t===o.t?(o.t-o.c2)+12e3:0),ec.a,ec.z);setPlay(true);BRUIT.jouer('cran');ecUI(true);};return b;}));
  const P=[]; for(let i=0;i<=120;i++){const s=ECLIPSE.vu(ec.a+(ec.z-ec.a)*i/120,ec.L);P.push(s.alt>-.27?s.fr:-1);} ec.p=P; }
function ecVille(c){ epClose(); BRUIT.jouer('ville'); ec.c=c; ecMet(ec.e,true); }
const CARD=['au nord','au nord-est','à l’est','au sud-est','au sud','au sud-ouest','à l’ouest','au nord-ouest'];
// ce qui se passe, en une phrase
const ecDur=o=>{const d=Math.round((o.c3-o.c2)/1000);return d>=60?Math.floor(d/60)+' min '+String(d%60).padStart(2,'0'):d+' s';};
function ecDit(s){ const o=ec.o,jour=s.alt>-.27; if(ec.in)return 'L’ombre de la Lune traverse la Terre'; if(!o)return 'L’éclipse ne passe pas à '+ec.c.n; if(!ec.vis)return 'À '+ec.c.n+', le Soleil est sous l’horizon pendant l’éclipse'; if(!jour)return o.co&&now>o.co-6e4?'Le Soleil s’est couché, encore éclipsé':'Le Soleil n’est pas encore levé';
  if(now<o.c1)return 'La Lune approche, invisible'; if(now>o.c4)return 'La Lune est repartie, l’éclipse est finie'; const av=now<o.t;
  if(o.tot){ if(now>=o.c2&&now<=o.c3)return 'Totalité : '+ecDur(o)+' de nuit en plein jour'; if(av&&o.c2-now<2e4)return 'Le diamant : dernier éclat de Soleil'; if(!av&&now-o.c3<2e4)return 'Le diamant : le Soleil revient'; if(av&&o.c2-now<3e5)return 'L’ombre arrive, la lumière s’effondre'; }
  if(o.ann&&now>=o.c2&&now<=o.c3)return 'Anneau de feu : la Lune est trop loin pour tout cacher';
  if(o.co&&s.alt<1.3)return 'Le Soleil se couche en pleine éclipse'; if(!o.tot&&!o.ann&&Math.abs(now-o.t)<15e4)return 'Le maximum, vu d’ici'; if(s.fr>.85)return av?'La lumière devient grise, l’air se rafraîchit':'La lumière revient peu à peu'; if(s.fr>.5)return 'Le Soleil n’est plus qu’un croissant'; return av?'La Lune grignote le Soleil':'La Lune s’éloigne'; }
let ecK='';
function ecUI(f){ if(!ec)return; const s=ec.s=ECLIPSE.vu(now,ec.L),q=Math.round((now-ec.a)/(ec.z-ec.a)*1000),k=[Math.floor(now/1e4),playing,q,speed,ec.g,!!ec.in].join(); if(k===ecK&&!f)return; ecK=k; const z=ec.c.z,jour=s.alt>-.27; if(!ecDrag)$('er').value=q; $('eh').textContent=fmt(z,{hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(now).replace(':',' h ');
  $('ex').textContent=ec.in?ecTitre():!jour?'Soleil couché':s.fr<=0?'Soleil entier':ecPct(s.fr)+' caché'; $('ey').textContent=ecDit(s); $('ec').classList.toggle('intro',!!ec.in);
  $('ep').innerHTML=playing?ICON.pause:ICON.play; $('ep').setAttribute('aria-label',playing?'Pause':'Lecture'); $('es2').querySelectorAll('button').forEach(b=>b.setAttribute('aria-pressed',+b.dataset.s===ec.vit)); $('er').setAttribute('aria-valuetext',$('eh').textContent+', '+$('ex').textContent); $('eg').textContent=ec.g?'Vue de l’espace':'Vu du sol'; $('ev2').setAttribute('aria-label',ec.g?'Voir la Terre en grand':'Voir le ciel en grand'); ecCourbe(); }
const ecTitre=()=>'Éclipse '+ecMot[ec.e.k];
// courbe : part du Soleil cachée au fil du temps
function ecCourbe(){ if(!ec||!ec.p)return; const c=$('eC'),w=c.clientWidth,h=c.clientHeight; if(!w)return; const D=dpr; if(c.width!==Math.round(w*D)||c.height!==Math.round(h*D)){c.width=Math.round(w*D);c.height=Math.round(h*D);} const x=c.getContext('2d'),k=clamp((now-ec.a)/(ec.z-ec.a),0,1),n=ec.p.length-1,b=h-3,Y=v=>b-Math.max(v,0)*(h-12),tr=()=>{x.beginPath();ec.p.forEach((v,i)=>i?x.lineTo(i/n*w,Y(v)):x.moveTo(0,Y(v)));}; x.setTransform(D,0,0,D,0,0);x.clearRect(0,0,w,h);
  const g=x.createLinearGradient(0,0,0,h);g.addColorStop(0,'#ffd08a');g.addColorStop(1,'#ffd08a30'); for(const [a,z2,fi,st] of [[0,k,g,'#ffd08a'],[k,1,'#ffffff1f','#ffffff80']]){ x.save();x.beginPath();x.rect(a*w,0,(z2-a)*w,h);x.clip(); tr();x.lineTo(w,b);x.lineTo(0,b);x.closePath();x.fillStyle=fi;x.fill(); tr();x.strokeStyle=st;x.lineWidth=1.8;x.lineJoin='round';x.stroke(); x.restore(); }
  { let a=-1;x.fillStyle='#0009';ec.p.forEach((v,i)=>{if(v<0)x.fillRect((i-.5)/n*w,0,w/n+.6,h);}); } const X=clamp(k*w,1.5,w-1.5),i=k*n,i0=Math.floor(i),v=Math.max(0,ec.p[i0])*(1-i+i0)+Math.max(0,ec.p[Math.min(n,i0+1)])*(i-i0); x.fillStyle='#ffffffa0';x.fillRect(X-.75,0,1.5,h); x.beginPath();x.arc(X,Y(v),6,0,7);x.fillStyle='#fff';x.shadowColor='#000';x.shadowBlur=5;x.fill();x.shadowBlur=0;
  // repères : jamais l'un sur l'autre
  const B=[...$('eR').children]; if(B.length===3&&B.w!==w){ const L=B.map(e=>e.offsetWidth),P=ec.r.map(([,t],j)=>clamp((t-ec.a)/(ec.z-ec.a)*w-L[j]/2,-4,w-L[j]+4)); P[1]=clamp(P[1],P[0]+L[0]+2,Math.max(P[0]+L[0]+2,w-L[1])); P[2]=Math.min(Math.max(P[2],P[1]+L[1]+2),w-L[2]+4); if(P[1]+L[1]>P[2])P[1]=P[2]-L[1]-2; B.forEach((e,j)=>e.style.left=P[j]+'px'); } }
/* deux vues : g = 1 au sol en grand (la Terre en médaillon), g = 0 la Terre en grand (le ciel en médaillon)
   f : fondu entre les deux, i : ouverture du médaillon, zo : grossissement du Soleil */
function ecVue(g){ if(!ec||ec.g===g)return; ec.g=g; ec.auto=0; ec.zo=1; ecUI(true); dirty=true; }
function ecPose(){ const [x,y,w,h]=ecTrou(); cx=x+w/2; cy=y+h/2; foc=Math.max(Ht,W)*1.15*Math.min(w,h)/Math.min(W,Ht)*1.25; dirty=true; }
function ecAnime(dt){ const e=ec; let a=false; if(calm)dt=1e4;
  if(e.in){ const n=e.in; n.t+=dt; const k=clamp((n.t-500)/4200,0,1); now=n.a+(n.z-n.a)*k; dirty=a=true; if(n.t>5100)ecFinIntro(); }
  if(!fly&&e.auto&&(e.auto-=dt)<=0){e.auto=0;ecVue(1);}
  if(e.f!==e.g){ a=dirty=true; if(e.i>0)e.i=Math.max(0,e.i-dt/180); else { if(e.f===1){e.f=.999;resize();} const s=e.g?1:-1; e.f=clamp(e.f+s*dt/650,0,1); if(e.f===1)ecPose(); } }
  else if(e.i<1&&!e.in){ a=dirty=true; e.i=Math.min(1,e.i+dt/260); }
  const o=e.f===1||e.f===0?1:1-e.f; if(e.op!==o){e.op=o;lab.style.opacity=o===1?'':o;} const v=e.i>.6&&e.f===e.g; if(v!==e.vi){e.vi=v;$('ev2').classList.toggle('la',v);} return a; }
const ecArret=()=>{ if(ec.in)ecFinIntro(); };
// ouverture : l'ombre traverse la Terre en quelques secondes, puis on se pose au sol
function ecChoix(e){ const j=!calm; ecMet(e,true); if(ec.g){ec.g=0;ec.f=0;ec.i=0;resize();ecCadre();} ec.i=0; ec.zo=1; $('ev2').classList.remove('la'); ec.vi=false; if(!j){ec.g=ec.f=1;resize();return;} const m=ec.o&&ec.vis?ec.o.tv:e.t; setPlay(false); {const b=ec.b,z=b.length?Math.min(b.z,m+24e5):m+12e5;ec.in={t:0,z,a:b.length?Math.max(b.a,z-54e5):z-54e5};} now=ec.in.a; ecUI(true); }
function ecFinIntro(){ if(!ec.in)return; ec.in=null; now=ec.a+3.5*6e4; setPlay(true); ec.auto=1; ecUI(true); }
const ecLoupe=f=>{ec.zo=clamp(ec.zo/f,1,5);dirty=true;};
function ecCoupe(s){ if(!ec||ec.f!==1)return; const [x,y,w,h]=ecTrou(); gl.clearColor(0,0,0,1);gl.enable(gl.SCISSOR_TEST);gl.scissor(Math.floor(x*s)-2,Math.floor((Ht-y-h)*s)-2,Math.ceil(w*s)+4,Math.ceil(h*s)+4); }
function ecMini(){ lx.setTransform(dpr,0,0,dpr,0,0);lx.clearRect(0,0,W,Ht); if(ec.i<1)return; const [x,y,w,h]=ecTrou(); lx.save();lx.beginPath();lx.roundRect?lx.roundRect(x,y,w,h,18):lx.rect(x,y,w,h);lx.clip();lx.textBaseline='middle';ecCarte([],ec.b,now,'',ec.L.U,1);lx.restore(); }
// ralenti autour de la totalité, pour voir la couronne et les derniers éclats
function ecVit(){ const o=ec&&ec.o; if(o&&o.c2&&ec.vis){ const a=Math.max(o.c2-now,now-o.c3,0)/1000; if(a<90)return Math.min(speed,10+speed*Math.max(0,a-15)/75); } return speed; }
const ecTrou=()=>{const r=$('ev2').getBoundingClientRect();return [r.left,r.top,r.width,r.height];};
// image du sol, calculée à part (au plus 1,3 million de points quand ça bouge) puis posée dans la page
let solF=null;
function solPeint([x,y,w,h],e,al,plein,bas,trou){ if(w<8||h<8)return; const s=cv.width/W; let k=s; const n=w*h*s*s,mx=playing||ec.f!==ec.g?1.3e6*Math.min(1,(fin/.8)**2):2.6e6; if(n>mx)k=s*Math.sqrt(mx/n); const a=Math.max(1,Math.round(w*k)),b=Math.max(1,Math.round(h*k));
  if(!solF||a>solF.w||b>solF.h){ if(solF){gl.deleteTexture(solF.t);gl.deleteFramebuffer(solF.f);} const t=gl.createTexture(),f=gl.createFramebuffer(),A=Math.max(a,solF?solF.w:0),B=Math.max(b,solF?solF.h:0); gl.activeTexture(gl.TEXTURE9);gl.bindTexture(gl.TEXTURE_2D,t);gl.texStorage2D(gl.TEXTURE_2D,1,gl.RGBA8,A,B);for(const [i,v] of [[gl.TEXTURE_MIN_FILTER,gl.LINEAR],[gl.TEXTURE_MAG_FILTER,gl.LINEAR],[gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE],[gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE]])gl.texParameteri(gl.TEXTURE_2D,i,v);gl.bindFramebuffer(gl.FRAMEBUFFER,f);gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,t,0);solF={t,f,w:A,h:B}; }
  // hauteur du Soleil : exacte au ras de l'horizon, resserrée plus haut pour garder le paysage à l'image
  const z=plein?ec.zo:1,U=Math.min(w*.17,h*(plein?.125:.17)),hz=bas+h*(plein?.13:.27),M=Math.max(Math.min((h-hz)*(plein?.55:.52),plein&&w<760&&h>480?h-hz-U-200:1e9),U*1.3),py=U*clamp(e.alt/.27,-4,1.2)+(M-1.2*U)*(1-Math.exp(-Math.max(e.alt-.32,0)/13)),c=bas+(h-bas)*.56,q=1-1/z,Y=(hz+py)*(1-q)+c*q;
  const p=P.o,u=p.u; gl.disable(gl.BLEND);gl.bindFramebuffer(gl.FRAMEBUFFER,solF.f);gl.viewport(0,0,a,b);gl.useProgram(p.p); gl.uniform2f(u.sp,a/2,Y*k);gl.uniform1f(u.un,U*z*k);gl.uniform1f(u.hp,(Y-py*z)*k);gl.uniform1f(u.H,h*z*k*(plein?1:1.15));gl.uniform1f(u.wd,a);gl.uniform1f(u.fr,e.fr);gl.uniform1f(u.rr,e.rr);gl.uniform2f(u.mo,...e.mo);gl.uniform1f(u.red,clamp(1-e.alt/13,0,1)**1.4);gl.uniform1f(u.tw,clamp((e.alt+7)/8,.03,1));gl.uniform1f(u.tm,performance.now()/1000%1000);gl.uniform1f(u.ds,k*(plein?1:.6)); gl.bindVertexArray(VAO.none);gl.drawArrays(gl.TRIANGLES,0,3);
  const o=P.p,v=o.u; gl.bindFramebuffer(gl.FRAMEBUFFER,null);gl.viewport(0,0,cv.width,cv.height);gl.useProgram(o.p);gl.enable(gl.BLEND);gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA);gl.activeTexture(gl.TEXTURE9);gl.bindTexture(gl.TEXTURE_2D,solF.t);gl.uniform1i(v.t,9);const R=([x,y,w,h])=>[x*s,(Ht-y-h)*s,w*s,h*s]; gl.uniform4f(v.bx,...R([x,y,w,h]));gl.uniform4f(v.tr,...(trou?R(trou):[0,0,0,0]));gl.uniform2f(v.k,k/s/solF.w,k/s/solF.h);gl.uniform1f(v.ra,plein?0:18*s);gl.uniform1f(v.rt,18*s);gl.uniform1f(v.al,al); gl.enable(gl.SCISSOR_TEST);gl.scissor(Math.floor(x*s),Math.floor((Ht-y-h)*s),Math.ceil(w*s)+1,Math.ceil(h*s)+1);gl.drawArrays(gl.TRIANGLES,0,3);gl.disable(gl.SCISSOR_TEST);gl.bindVertexArray(null);gl.disable(gl.BLEND); }
function ecPeint(){ const e=ECLIPSE.vu(now,ec.L),k=ease(ec.i),[x,y,w,h]=ecTrou(),r=[x+w*(1-k)/2,y+h*(1-k)/2,w*k,h*k]; if(ec.f>0)solPeint([0,0,W,Ht],e,ease(ec.f),1,barH(),ec.f===1&&k>0?r:null); else if(k>0)solPeint(r,e,1,0,0,null); }
// le ciel vu d'un lieu, dans un rectangle de la page
function cielPeint([x,y,w,h],e,al=1){ const s=cv.width/W,p=P.e,u=p.u,X=Math.round(x*s),Y=Math.round((Ht-y-h)*s),w2=Math.round(w*s),h2=Math.round(h*s); if(w2<2||h2<2)return; gl.bindFramebuffer(gl.FRAMEBUFFER,null);gl.viewport(X,Y,w2,h2);gl.useProgram(p.p);gl.enable(gl.BLEND);gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA);gl.uniform1i(u.tDay,0);gl.uniform1i(u.tNight,1);gl.uniform1i(u.tMoon,10);[[0,TX.d],[1,TX.n],[10,TX.moon]].forEach(([i,t])=>{gl.activeTexture(gl.TEXTURE0+i);gl.bindTexture(gl.TEXTURE_2D,t||null);});
  gl.uniform2f(u.ctr,(x+w/2)*s,(Ht-y-h/2)*s);gl.uniform1f(u.un,Math.min(w,h)*.62*s);gl.uniform1f(u.al,al);gl.uniform1f(u.tm,0);gl.uniform1f(u.th,0);gl.uniform1i(u.md,2);gl.uniform1f(u.fr,e.fr);gl.uniform1f(u.rr,e.rr);gl.uniform2f(u.mo,...e.mo);gl.uniform3f(u.hz,Math.max(-99,Math.min(e.hr,1.7)),clamp(1-e.alt/9,0,1)**1.5,clamp((e.alt+7)/8,.02,1)); gl.bindVertexArray(VAO.none);gl.drawArrays(gl.TRIANGLES,0,3);gl.bindVertexArray(null);gl.disable(gl.BLEND);gl.viewport(0,0,cv.width,cv.height); }
// sur le globe : bande de totalité, ombre du moment, lieu d'observation
function ecCarte(boxes,b,t,n,v,mini){ const pt=q=>{if(!q||hidden(q.map(x=>x*1.0006)))return null;return flat(q);},trace=l=>{let o=false;lx.beginPath();for(const q of l){const p=pt(q);if(p){o?lx.lineTo(p[0],p[1]):lx.moveTo(p[0],p[1]);o=true;}else o=false;}}; lx.save(); lx.lineJoin='round';
  if(b.length){ const L=l=>l.forEach(([x,y],i)=>i?lx.lineTo(x,y):lx.moveTo(x,y)),A=l=>{let a=0;l.forEach((p,i)=>{const q=l[(i+1)%l.length];a+=p[0]*q[1]-q[0]*p[1];});if(a<0)l.reverse();if(l.length>2){L(l);lx.closePath();}},G=b.map(q=>pt(q.g)).filter(Boolean),D2=b.map(q=>pt(q.d)).filter(Boolean); lx.beginPath(); if(G.length>1&&D2.length>1)A([...G,...D2.slice().reverse()]); for(const e of b.bouts)for(const c of e){const P=c.map(pt);if(P.every(Boolean))A(P);} lx.fillStyle='#ffc35a40';lx.fill('nonzero'); lx.strokeStyle='#ffd08ab0';lx.lineWidth=1.2;for(const l of [G,D2])if(l.length>1){lx.beginPath();L(l);lx.stroke();}
    // pourquoi la bande s'arrête : le Soleil se lève ou se couche
    if(!mini)[['Le Soleil se lève : l’ombre arrive',b[0]],['Le Soleil se couche : l’ombre s’en va',b[b.length-1]]].forEach(([m,q],i)=>{ const p=pt(q.c); if(!p||p[0]<0||p[0]>W||p[1]<120||p[1]>Ht-barH()-10)return; lx.font='600 13px Barlow,system-ui,sans-serif'; const w=lx.measureText(m).width,X=clamp(p[0]-w/2,10,W-w-10),Y=p[1]+26; lx.strokeStyle='#000c';lx.lineWidth=3.5;lx.strokeText(m,X,Y);lx.fillStyle='#ffd08a';lx.fillText(m,X,Y);boxes.push([X-4,Y-11,X+w+4,Y+11]); }); }
  trace(ECLIPSE.contour(t,-1));lx.strokeStyle='#ffffff66';lx.lineWidth=1.3;lx.setLineDash([5,6]);lx.stroke();lx.setLineDash([]);
  const u=b.length?ECLIPSE.contour(t,1,64,true):null; if(u&&u.every(pt)){ trace(u);lx.closePath();lx.fillStyle='#000000c0';lx.fill();lx.strokeStyle='#fff';lx.lineWidth=mini?1.4:2;lx.stroke(); if(!mini){const P=u.map(pt),x=Math.max(...P.map(p=>p[0])),y=P.reduce((a,p)=>a+p[1],0)/P.length; lx.font='600 13px Barlow,system-ui,sans-serif';lx.strokeStyle='#000c';lx.lineWidth=3.5;const m=ec&&ec.e.k==='annular'?'Anneau':'Ombre de la Lune';const mw=lx.measureText(m).width,V=pt(v),Y=V&&Math.abs(V[1]-y)<24&&V[0]>x-150&&V[0]<x+mw+30?Math.max(...P.map(p=>p[1]),V[1])+24:y,X=Y===y?(x+8+mw>W-6?Math.min(...P.map(p=>p[0]))-8-mw:x+8):x-mw/2;lx.strokeText(m,X,Y);lx.fillStyle='#fff';lx.fillText(m,X,Y);boxes.push([Math.min(...P.map(p=>p[0]))-4,y-12,x+4,y+12],[X-4,Y-11,X+mw+4,Y+11]);} }
  const p=pt(v); if(p){ for(const [r,a] of mini?[[9,'#ffd08a50'],[5,'#ffd08a']]:[[13,'#ffd08a40'],[7,'#ffd08a']]){lx.beginPath();lx.arc(p[0],p[1],r,0,7);lx.fillStyle=a;lx.fill();} lx.strokeStyle='#201400';lx.lineWidth=2;lx.stroke(); if(mini){lx.restore();return;} lx.font='600 15px Barlow,system-ui,sans-serif'; const w=lx.measureText(n).width,X=p[0]+16+w>W-8?p[0]-16-w:p[0]+16; lx.strokeStyle='#000d';lx.lineWidth=4;lx.strokeText(n,X,p[1]);lx.fillStyle='#ffd08a';lx.fillText(n,X,p[1]);boxes.push([Math.min(X,p[0]-14)-3,p[1]-13,Math.max(X+w,p[0]+14)+3,p[1]+13]); } lx.restore(); }
const ecNom=()=>homeSure&&ec.c.n===homeCity.n&&ec.c.la===homeCity.la?'Vous êtes ici':ec.c.n;
{ // commandes
  $('ev2').onclick=()=>{ecArret();ecVue(1-ec.g);BRUIT.jouer('vole');};
  $('ep').onclick=()=>{ if(ec.in)return ecFinIntro(); ec.auto=0; if(!playing&&now>=ec.z-1e3)now=ec.a; setPlay(!playing); ecUI(true); BRUIT.jouer(playing?'lecture':'pause'); };
  const pas=d=>{ const l=ECLIPSE.liste(); let i=l.indexOf(ec.e)+d; for(;l[i];i+=d){const o=ECLIPSE.local(ec.L,l[i].t);if(o&&o.fv>.05)break;} if(l[i])ecChoix(l[i]); }; $('e1').onclick=()=>pas(-1); $('e2').onclick=()=>pas(1);
  $('es2').onclick=e=>{const s=+e.target.dataset.s;if(!s)return;ecArret();ec.vit=s;setSpeed(s);if(now>=ec.z-1e3)now=ec.a;setPlay(true);ecUI(true);};
  $('er').addEventListener('input',()=>{ecArret();ec.auto=0;setPlay(false);now=ec.a+(ec.z-ec.a)*$('er').value/1000;dirty=true;ecUI(true);}); $('er').addEventListener('pointerdown',()=>ecDrag=true); for(const t of ['pointerup','pointercancel','change'])$('er').addEventListener(t,()=>ecDrag=false);
  $('eo').onclick=()=>epOpen('l'); $('ev3').onclick=()=>epOpen('v'); $('eq').oninput=()=>epVilles(); $('ez2').onclick=()=>epClose(); $('eb').onclick=e=>{if(e.target===$('eb'))epClose();}; $('ef').onclick=e=>{const f=e.target.dataset.f;if(f)epListe(f);}; $('eq').onkeydown=e=>{if(e.key==='Enter'){const b=$('el2').querySelector('button');b&&b.click();}}; }
// choix de l'éclipse ou de la ville
let epN=0,epAv=null,ecTri='i',ecLoc={};
function epOpen(m){ BRUIT.jouer('ouvre'); epAv=document.activeElement; $('eb').hidden=false; $('ef').hidden=m!=='l'; $('eq').hidden=m!=='v'; $('ej').textContent=m==='l'?'Éclipses vues de '+ec.c.n:'D’où regarder ?'; if(m==='l')epListe(ecTri); else {$('eq').value='';epVilles();$('eq').focus();} }
function epClose(){ epN++; if($('eb').hidden)return; $('eb').hidden=true; epAv&&epAv.focus&&epAv.focus({preventScroll:true}); }
function epVilles(){ epN++; cityList($('el2'),$('eq').value,ecVille,8); }
async function epListe(f){ const n=++epN,el=$('el2'),c=ec.c,L=ec.L,l=ECLIPSE.liste(); $('ef').querySelectorAll('button').forEach(b=>{b.setAttribute('aria-pressed',b.dataset.f===f);}); ecTri=f; el.scrollTop=0; el.replaceChildren();
  const ligne=(e,o,q)=>{ const b=document.createElement('button'); b.className='el'; const k=document.createElement('canvas');k.width=k.height=72; const x=k.getContext('2d'); x.translate(36,36);x.beginPath();x.arc(0,0,30,0,7);x.fillStyle='#ffc868';x.fill(); if(o&&o.fv>.002){const v=ECLIPSE.vu(o.tv,L);x.beginPath();x.arc(v.mo[0]*30,-v.mo[1]*30,30*v.rr,0,7);x.fillStyle='#10141c';x.fill(); if(o.tot){x.beginPath();x.arc(0,0,31,0,7);x.strokeStyle='#fff';x.lineWidth=3;x.stroke();}} else {x.globalAlpha=.55;x.beginPath();x.arc(0,0,30,0,7);x.fillStyle='#10141c';x.fill();}
    const t=document.createElement('span'),d=document.createElement('i'); t.append(Object.assign(document.createElement('b'),{textContent:ecDate(e.t)}),Object.assign(document.createElement('small'),{textContent:o&&o.fv>.002?ecType(o)+(o.tot||o.ann?'':' ici')+(o.co?', au coucher du Soleil':o.le?', au lever du Soleil':'')+(q?e.t<Date.now()?' · passée':' · à venir':''):'Éclipse '+ecMot[e.k]+', pas visible ici'})); d.textContent=o&&o.fv>.002?ecPct(o.fv):''; b.append(k,t,d); if(e===ec.e)b.setAttribute('aria-current','true'); b.onclick=()=>{epClose();BRUIT.jouer('ciel');ecChoix(e);}; return b; };
  const T=t=>Object.assign(document.createElement('h3'),{textContent:t}); let t0=performance.now(); const pause=async()=>{ if(performance.now()-t0>8){await new Promise(r=>setTimeout(r,0));t0=performance.now();} return n===epN; };
  if(ecLoc.L!==L)ecLoc={L,m:new Map()}; const loc=e=>{let o=ecLoc.m.get(e);if(o===undefined)ecLoc.m.set(e,o=ECLIPSE.local(L,e.t));return o;}; el.append(T('Les plus belles, vues du bon endroit'),ecGrandes(l));
  // triées par part du Soleil cachée vue d'ici, puis par durée de la totalité
  if(f==='m'){ const a=T('Recherche…'),R=[]; el.append(a); for(const e of l){const o=loc(e);if(o&&o.fv>.01)R.push([e,o]);if(!await pause())return;} const d=o=>o.fv+(o.tot&&o.fv>.9995?1+(o.c3-o.c2)/1e6:0); R.sort((a,b)=>d(b[1])-d(a[1])); a.textContent='De la plus cachée à la moins cachée'; for(const [e,o] of R){el.append(ligne(e,o,1));if(!await pause())return;} return; }
  const auj=Date.now(),P=document.createElement('div'),F=document.createElement('div'),i0=l.findIndex(e=>e.t>auj); el.append(T('À venir'),F,T('Passées'),P);
  const un=async(e,d)=>{ const o=loc(e); if(f==='t'||o&&o.fv>.01)d.append(ligne(e,o)); return pause(); };
  for(let k=0;i0+k<l.length||i0-1-k>=0;k++){ if(l[i0-1-k]&&!await un(l[i0-1-k],P))return; if(l[i0+k]&&!await un(l[i0+k],F))return; } }
let ecDrag=false;
// les plus belles, chacune depuis l'endroit où il fallait (ou faudra) être
const EC_G=[['2026-08-12','Saragosse','L’été 2026 en Espagne'],['1999-08-11','Reims','La France en 1999'],['2027-08-02','Louxor','Plus de 6 min de nuit'],['2024-04-08','Dallas','L’Amérique en 2024'],['2005-10-03','Madrid','L’anneau de feu'],['2081-09-03','Dijon','La prochaine totale en France']];
function ecGrandes(l){ const d=document.createElement('div'); d.className='eG'; for(const [j,v,n] of EC_G){ const T0=Date.parse(j+'T12:00Z'),e=l.find(e=>Math.abs(e.t-T0)<432e5),c=cities.find(c=>c.n===v); if(!e||!c)continue; const b=document.createElement('button'),k=document.createElement('canvas'),an=e.k==='annular',x=k.getContext('2d'); k.width=320;k.height=190; let g=x.createLinearGradient(0,0,0,190);g.addColorStop(0,'#070b1c');g.addColorStop(.62,'#1b2140');g.addColorStop(1,an?'#7a3a1c':'#a2542a');x.fillStyle=g;x.fillRect(0,0,320,190); x.translate(160,72);
    if(an){g=x.createRadialGradient(0,0,30,0,0,120);g.addColorStop(0,'#ffb04acc');g.addColorStop(1,'#ff8a2000');x.fillStyle=g;x.fillRect(-160,-72,320,190);x.beginPath();x.arc(0,0,38,0,7);x.fillStyle='#ffdc92';x.fill();} else {g=x.createRadialGradient(0,0,34,0,0,110);g.addColorStop(0,'#fff');g.addColorStop(.12,'#dfe8ffb0');g.addColorStop(1,'#a9bcff00');x.fillStyle=g;x.fillRect(-160,-72,320,190);x.globalAlpha=.5;for(let i=0;i<46;i++){const a=i*2.399,r=62+46*Math.abs(Math.sin(i*1.7+T0%7));x.beginPath();x.moveTo(Math.cos(a-.05)*36,Math.sin(a-.05)*36);x.lineTo(Math.cos(a)*r,Math.sin(a)*r);x.lineTo(Math.cos(a+.05)*36,Math.sin(a+.05)*36);x.fillStyle='#e6edff30';x.fill();}x.globalAlpha=1;} x.beginPath();x.arc(0,0,an?33:37,0,7);x.fillStyle='#05070f';x.fill();
    b.append(k,Object.assign(document.createElement('b'),{textContent:n}),Object.assign(document.createElement('small'),{textContent:v+', '+ecDate(e.t)})); b.onclick=()=>{epClose();BRUIT.jouer('ciel');ec.c=c;ecChoix(e);}; d.append(b); } return d; }
/* ---------- Système solaire ---------- */
let sysKeep=null; const SPD=[[864000,'10 j/s'],[2629800,'1 mois/s'],[31557600,'1 an/s']];
function sysEnter(){ const r=foc/Math.sqrt((1+cam.h)**2-1); vel=fly=null; follow=false; pts.clear(); q=1; setQ(); SYS.init(gl,prog,{v:VAO.star,n:nStar}); $('py').hidden=true; document.body.classList.add('sys'); $('leg').hidden=true; SYS.open(now,r); shown='';dirty=true;infoT=0; }
function sysOpen(){ if(SYS.on||tour||!ready)return; BRUIT.jouer('espace'); close(); $('fin').hidden=true; if(!$('pi').hidden)issPanel(false); if(!$('pm').hidden)moonPanel(false);
  sysKeep={now,live,mode,speed}; setPlay(false); live=sysKeep.live; pin=null; setMode('y'); setSpeed(SPD[0][0]); sysEnter(); sysUI(); $('sys').focus({preventScroll:true}); }
function sysUI(){ $('yc').querySelectorAll('button').forEach(b=>b.setAttribute('aria-pressed',(b.dataset.v==='h')===SYS.top)); $('yr').setAttribute('aria-pressed',SYS.real); const i=SPD.find(s=>s[0]===speed); if(i)$('yv').textContent=i[1]; }
function sysEnd(){ SYS.close(); $('py').hidden=true; document.body.classList.remove('sys','fiche'); $('leg').hidden=false; setPlay(false); setSpeed(sysKeep.speed); live=sysKeep.live;now=live?Date.now():sysKeep.now;setMode(sysKeep.mode); cam.h=HMAX*.97; resize(); shown='';legK='';dirty=true;infoT=0; }
function sysClose(){ if(!SYS.on||tour)return; BRUIT.jouer('terre',900); $('py').hidden=true; document.body.classList.remove('fiche'); SYS.home(()=>{sysEnd();go(cam.la,cam.lo,homeH);}); }
SYS.cb.home=sysClose; SYS.cb.free=()=>!tour; SYS.cb.down=close; SYS.cb.zoom=(f,h)=>{if(!tour)BRUIT.zoom(f,h);}; SYS.cb.pick=b=>{ if(tour)return b?Math.max(150,$('tour').offsetHeight-20):0; if(b)BRUIT.planete(b.k); else if(!$('py').hidden)BRUIT.jouer('ferme'); $('py').hidden=!b; document.body.classList.toggle('fiche',!!b); cardK=''; infoT=0; if(b){sysCard(b);return innerHeight-$('py').getBoundingClientRect().top;} };
let cardK='',cardGo=null;
function cardRows(b){ const i=SYS.info(b,now),F=b.f,rows=[['Diamètre',i.dia],i.sun&&['Du Soleil',i.sun],i.ear&&['De la Terre',i.ear],i.lum&&['Lumière jusqu’à nous',i.lum],[b.i?'Jour':'Rotation',F[0]],b.i&&['Année',F[1]],[b.i?'Température moyenne':'Température en surface',F[2]],b.i&&['Lunes',F[3]],!b.i&&['Pesanteur',F[4]]].filter(Boolean); return rows; }
function sysCard(b){ cardFit(); if(cardK!==b.k){ cardK=b.k; $('yn').textContent=b.n; $('yt').textContent=b.txt; cardGo=null; const y=$('yb'); y.hidden=b.k==='Sun'; y.disabled=false; const c=homeCity;
    if(b.k==='Earth'){y.textContent='Revenir sur Terre';cardGo=sysClose;} else if(b.k==='Uranus'||b.k==='Neptune'){y.textContent='Invisible à l’œil nu';y.disabled=true;}
    else if(b.k!=='Sun'){ const t=CIEL.when(c,b.k,Date.now()); if(t){ y.textContent='Voir dans le ciel de '+c.n+' à '+hm(t,c.z||zone); cardGo=()=>{sysEnd();cam.h=homeH;pin=null;skyOpen(t,b.n);}; } else {y.textContent='Pas visible à '+c.n+' cette nuit';y.disabled=true;} } }
  const rows=cardRows(b);
  const h=JSON.stringify(rows); if(h!==$('yf').dataset.k){ $('yf').dataset.k=h; $('yf').replaceChildren(...rows.map(([a,v])=>{const d=document.createElement('div'),t=document.createElement('dt'),e=document.createElement('dd');t.textContent=a;e.textContent=v;d.append(t,e);return d;})); } }
// une seule hauteur pour toutes les fiches : celle de la plus longue, sur cet écran
let cardW='';
function cardFit(){ const w=innerWidth+'|'+homeCity.n; if(w===cardW)return; cardW=w; const p=$('py'),el=p.cloneNode(true),g=s=>el.querySelector(s); el.style.cssText='height:auto;visibility:hidden'; el.hidden=false; p.parentNode.append(el); let m=0;
  for(const b of SYS.B){ g('#yn').textContent=b.n; g('#yt').textContent=b.txt; g('#yb').hidden=false; g('#yb').textContent='Voir dans le ciel de '+homeCity.n+' à 00:00'; g('#yf').replaceChildren(...cardRows(b).map(([a,v])=>{const d=document.createElement('div'),t=document.createElement('dt'),e=document.createElement('dd');t.textContent=a;e.textContent=v;d.append(t,e);return d;})); m=Math.max(m,el.offsetHeight); }
  el.remove(); p.style.height=m+'px'; }
$('bp').onclick=sysOpen; $('yx').onclick=()=>SYS.select(null); $('yb').onclick=()=>cardGo&&cardGo(); { const st=d=>{const n=SYS.B.length,i=SYS.B.indexOf(SYS.sel);SYS.select(SYS.B[(i+d+n)%n].k);}; $('ya').onclick=()=>st(-1); $('yz').onclick=()=>st(1); }
$('yc').onclick=e=>{ const v=e.target.dataset.v; if(!v)return; BRUIT.jouer(v==='h'?'haut':'bas'); SYS.setTop(v==='h'); $('yc').querySelectorAll('button').forEach(b=>b.setAttribute('aria-pressed',b.dataset.v===v)); };
$('yr').onclick=()=>{ const o=!SYS.real; SYS.setReal(o); $('yr').setAttribute('aria-pressed',o); infoT=0; };
$('yv').onclick=()=>{ const i=(SPD.findIndex(s=>s[0]===speed)+1)%SPD.length; setSpeed(SPD[i][0]); $('yv').textContent=SPD[i][1]; setPlay(true); };
/* Dates des sources, lues dans les données chargées */
function sources(){ const m=fx&&fx.meta,o=SAT.last(); $('sm').textContent=m?span(m.t0,m.t0+(m.n-1)*m.step*36e5):'sur 5 jours'; $('sc').textContent=fx?'du '+jour(fx.seaT):''; $('si').textContent=o.i0?span(o.i0,o.i1):'sur deux semaines'; $('st').textContent=o.s?'du '+jour(o.s)+', dont 1 200 Starlink sur '+o.nb.toLocaleString('fr-FR'):''; }
if(!DIRECT.on)$('aq').parentNode.hidden=$('sq').hidden=true;

/* ---------- Panneaux ---------- */
// menu : une première page de cinq lignes, chacune ouvre la sienne
let plP='';
function plPage(k){ const av=plP; plP=k; document.querySelectorAll('#pl [data-pg]').forEach(e=>e.hidden=e.dataset.pg!==k); $('plh').hidden=!k; if(k)$('plt').textContent=document.querySelector('#pl [data-va="'+k+'"] b').textContent; else plEtat(); $('pl').scrollTop=0; if(k)$('plb').focus({preventScroll:true}); else if(av){const b=document.querySelector('#pl [data-va="'+av+'"]');b&&b.focus({preventScroll:true});} }
function plEtat(){ document.querySelectorAll('#pl [data-va] small[data-actif]').forEach(s=>{ const l=[...document.querySelectorAll('#pl [data-pg="'+s.parentNode.parentNode.dataset.va+'"] input:checked')].map(i=>i.parentNode.firstChild.textContent.trim()); s.textContent=l.length?l.map((t,i)=>i?t[0].toLowerCase()+t.slice(1):t).join(', '):'Rien d’affiché'; s.classList.toggle('on',!!l.length); }); }
document.querySelectorAll('#pl [data-va]').forEach(b=>b.onclick=()=>{BRUIT.jouer('ouvre');plPage(b.dataset.va);}); $('plb').onclick=()=>plPage('');
const POPS=[['bs','ps'],['bl','pl']];
function close(){ if(!$('vs').hidden){$('vs').hidden=true;vsAv&&vsAv.focus&&vsAv.focus({preventScroll:true});} for(const [b,p] of POPS){$(p).hidden=true;$(b).setAttribute('aria-expanded',false);} if(document.activeElement===$('q'))$('q').blur(); }
for(const [b,p] of POPS)$(b).onclick=()=>{ const o=$(p).hidden; close(); if(o){$(p).hidden=false;$(b).setAttribute('aria-expanded',true);if(p==='ps'){find();$('q').focus();}else {sources();plPage('');} BRUIT.jouer('ouvre');} };
document.addEventListener('keydown',e=>{if(e.key==='Escape'){if(!$('sl').hidden){slFerme();return;}if(!$('dm').hidden){dmFerme();return;}if(!$('pa').hidden){paFerme();return;}if(!$('pq').hidden){pgFerme();return;}if(!$('pl').hidden&&plP){plPage('');return;}if(!$('vs').hidden){close();return;}close();$('fin').hidden=true;if(tour)endTour();else if(evF)evClose();else if(ec){$('eb').hidden?ecClose():epClose();}else if(SYS.on){SYS.sel?SYS.select(null):sysClose();}else if(CIEL.on)cielFin();else if(!$('pm').hidden)$('mx').click();else if(!$('pi').hidden)issPanel(false);else if(!$('mt').hidden)$('mtx').click();else if(!$('pt').hidden)$('ptx').click();}});
$('bh').onclick=()=>{close(); BRUIT.jouer('vole'); if(!$('pi').hidden)issPanel(false); if(!$('pm').hidden)moonPanel(false);pin=null;infoT=0;go(cam.la*.4+8,cam.lo,homeH);};
for(const [i,k] of [['on','names'],['ob','borders'],['om','moon']])$(i).onchange=e=>{opt[k]=e.target.checked?1:0;dirty=true;if(k==='borders')borders();save();};
for(const [i,k] of FXK)$(i).onchange=e=>{opt[k]=e.target.checked?1:0;fx&&fx.need();loadOrb();loadQ();dirty=true;infoT=0;save();};
const setBg=n=>{opt.bg=n;document.querySelectorAll('#pl [data-b]').forEach(b=>b.checked=+b.dataset.b===n);fx&&fx.need();if([1,3,4].includes(n))METEO.villes().then(()=>dirty=true);dirty=true;infoT=0;};
document.querySelectorAll('#pl [data-b]').forEach(b=>b.onchange=()=>{setBg(b.checked?+b.dataset.b:0);save();});
const save=()=>{try{localStorage.setItem('terre-opt',JSON.stringify(opt))}catch(e){}};
const norm=s=>s.replace(/[øØ]/g,'o').replace(/[łŁ]/g,'l').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[-’']/g,' ');
function cityList(el,q,pick,max=7){ const s=norm(q.trim()),t=s.replace(/\bst\b/g,'saint').replace(/\bste\b/g,'sainte'); let r;
  if(!s)r=['Paris','New York','Tokyo','Le Caire','Sydney','São Paulo'].map(n=>cities.find(c=>c.n===n)).filter(Boolean);
  else{ const rank=c=>{let m=9;for(const x of c.s){const k=x===s||x===t?0:x.startsWith(s)||x.startsWith(t)?1:(' '+x).includes(' '+s)||(' '+x).includes(' '+t)?2:9;if(k<m)m=k;}return m;}, i=guess&&guess.i;
    r=[]; for(const l of [cities,villes])for(const c of l){const k=rank(c);if(k<9)r.push([k,c]);} const w=c=>c.p*(c.i===i?20:1); r=r.sort((a,b)=>a[0]-b[0]||w(b[1])-w(a[1])).map(x=>x[1]); }
  r=r.slice(0,max);
  el.replaceChildren(...(r.length?r.map(c=>{const b=document.createElement('button'),i=document.createElement('span');i.textContent=c.g||land(c);b.append(c.n,i);b.onclick=()=>{c.z||=zoneOf(c.la,c.lo,c.i);pick(c);};return b}):[Object.assign(document.createElement('p'),{textContent:'Aucune ville trouvée. Vérifiez l’orthographe ou essayez une ville voisine.'})])); }
function find(){ cityList($('res'),$('q').value,pickCity); }
function pickCity(c){ close(); BRUIT.jouer('ville'); if(!$('pi').hidden)issPanel(false); if(!$('pm').hidden)moonPanel(false); pin={la:c.la,lo:c.lo,v:c.v,n:c.n,c}; infoT=0; go(c.la,c.lo,alt(c.v,now)>2?.14:.35); }
$('q').oninput=find; $('q').onkeydown=e=>{if(e.key==='Enter'){const b=$('res').querySelector('button');b&&b.click();}};

let bLoad=false;
async function borders(){ if(bLoad||!opt.borders)return; bLoad=true; try{ const L=await (await fetch('borders.json')).json(), n=L.reduce((s,l)=>s+l.length-2,0), a=new Int16Array(n*2); let k=0; for(const l of L)for(let i=0;i<l.length-2;i+=2){a[k++]=l[i];a[k++]=l[i+1];a[k++]=l[i+2];a[k++]=l[i+3];}
  VAO.line=gl.createVertexArray();gl.bindVertexArray(VAO.line);gl.bindBuffer(gl.ARRAY_BUFFER,gl.createBuffer());gl.bufferData(gl.ARRAY_BUFFER,a,gl.STATIC_DRAW);gl.enableVertexAttribArray(0);gl.vertexAttribPointer(0,2,gl.SHORT,false,0,0); lineCnt=k/2; dirty=true; }catch(e){bLoad=false;} }

/* ---------- Petits sons ---------- */
$('so').checked=BRUIT.on; $('so').onchange=e=>{BRUIT.set(e.target.checked);BRUIT.jouer('oui');};
document.addEventListener('change',e=>{if(e.target.type==='checkbox'&&e.target.id!=='so')BRUIT.jouer(e.target.checked?'oui':'non');});
let clicT=0; document.addEventListener('click',()=>{clicT=performance.now();},true);
document.addEventListener('click',e=>{const b=e.target.closest('button');if(!b||b.disabled||b.closest('#gv,#vl,#fv,#vr,#zo')||tour&&b.id!=='tq')return;BRUIT.clicSi(/^(mx|ix|mtx|ptx|slx|dmx|pax|pgx|yx|fx|cx|gx)$/.test(b.id)?'ferme':'clic',clicT);});

/* ---------- Boucle ---------- */
let charge=0,accQ=1,accL=0,accR=0,accS=0,accD=16,accT=0,accB=0,accFixe=false; // charge : 1 préparation derrière l'écran de chargement, 2 essai de fluidité, 0 visible ; // écran d'accueil : finesse, images lentes, images rapides, pas lissé
let evS=0,evD=[],evB=0,evT=0,evMax=1,vrai=0,qK=0,last=0,liveT=0,slow=0,fast=0,heavy=0,wasBusy=false;
let capQ=null;
function frame(ts){ trame(ts); if(capQ&&ready&&!--capQ.n){const f=capQ.f;capQ=null;f(capture());} else if(capQ){dirty=true;if(evF)evF.ch=true;} }
function trame(ts){
  requestAnimationFrame(frame); const raw=ts-last, dt=Math.min(raw,60); last=ts; vrai=Math.min(raw,240); if(!ready)return; if(ANCIEN.on&&ANCIEN.vu){ANCIEN.tick(dt);return;} let anim=false;
  if(ec&&ecAnime(dt))anim=true;
  if(playing){now+=dt*(ec?ecVit():speed);dirty=anim=true;if(ec&&now>=ec.z){now=ec.z;setPlay(false);}}
  else if(live&&ts-liveT>((opt.iss||opt.sats)&&cam.h<1.6?120:1000)){liveT=ts;now=Date.now();dirty=true;}
  if(vel){ pan(vel[0]*dt,vel[1]*dt); const f=Math.exp(-dt/420); vel[0]*=f;vel[1]*=f; anim=true; if(Math.hypot(...vel)<.012)vel=null; }
  if(zoomTick(dt))anim=true;
  if(fly){ const f=fly; f.t+=dt; let k=Math.min(f.t/f.d,1); const e=k<.5?4*k*k*k:1-Math.pow(-2*k+2,3)/2; if(f.track&&now!==f.n0){const c=trackCam();f.la=c[0];f.dl=((c[1]-f.a.lo+540)%360)-180;f.n0=now;} const r=f.sep?ease(clamp((k-.25)/.75,0,1)):e,z=f.sep?ease(Math.min(1,k/.6)):e; cam.la=f.a.la+(f.la-f.a.la)*r; cam.lo=((f.a.lo+f.dl*r+540)%360)-180; cam.h=Math.exp(Math.log(f.a.h)*(1-z)+Math.log(f.h)*z)+f.up*Math.sin(Math.PI*e)**2; cam.br=f.a.br*(1-r)+f.br*r; dirty=anim=true; if(k===1){follow=f.track||false;fly=null;infoT=0;} }
  if(tour){tourTick(dt);anim=true;}
  if(evF&&(evF.a<1||evF.mv))anim=true;
  { const h=evF||tour&&tour.sc===3&&tour.sa>0; if(!!h!==!!qK){qK=h?1:0;slow=fast=0;}
    // lieu entièrement affiché : toile à la vraie finesse de l'écran (4 millions de points au plus) ; retour à la normale dès qu'il s'efface
    const pl=h&&(evF?evF.a>=1:tour.sa>=1); if(pl!==evP&&(pl||evP)){ evP=pl; q=pl?Math.min(Math.min(devicePixelRatio||1,3)/dpr,Math.sqrt(4e6/(W*Ht*dpr*dpr))):1; setQ(); if(evF)evF.ch=true; if(pl&&!evI){evI=1;evQ=Math.min(1,Math.sqrt(1.9e6/(cv.width*cv.height)));} } }
  if(follow&&dirty){ const c=trackCam(); cam.la=c[0];cam.lo=c[1];if(follow!=='iss')cam.h=c[2]; }
  DOUX.pas=evF&&!evF.pret&&!fly||tour&&tour.vol&&!fly?14:4;
  if(!$('pi').hidden&&ts>issT){issT=ts+400;issInfo();}
  if(!$('pm').hidden&&ts>moonT){moonT=ts+(playing?150:1000);moonInfo();}
  // résolution adaptée au téléphone
  const lieu=qK||SYS.on; if((anim||pts.size)&&wasBusy&&!lieu&&raw<250){ if(raw>24)slow++;else if(raw<18.5)fast++; if(slow+fast>=14){ if(slow>7){ finMax=fin=Math.max(.4,fin*.84); slow=fast=0; } else if(slow>1||fin>=finMax)slow=fast=0; } }
  if((anim||pts.size)&&wasBusy&&SYS.on&&raw<250){ if(raw>30)slow++; else if(raw<20)fast++; if(slow+fast>40){ if(slow>24&&q>.5){q=Math.max(.5,q*.85);setQ();} slow=fast=0; } }
  // lieux en 3D : finesse pendant le mouvement, réglée sur la durée des huit dernières images ; image nette dès l'arrêt
  if(qK){ const bouge=anim||pts.size>0; if(bouge&&wasBusy&&raw<3000){ evD.push(raw); evS+=raw; if(evD.length>=15||evS>900){ const m=evD.sort((a,b)=>a-b)[evD.length>>1]; // médiane : un à-coup isolé ne compte pas
      const D=dpr*q,b1=Math.min(.62,1.5/D),b2=Math.min(.8,2/D); if(m>(evQ>b2?21:36)&&evQ>b1){evMax=evQ;evQ=Math.max(m>36?b1:b2,evQ*clamp(Math.sqrt(16/m),.7,.93));evB=0;} else if(m<18.5&&evQ<evNet&&++evB>(evQ<evMax*.9?3:20)){evQ=Math.min(evNet,evQ*1.1);evB=0;} evS=0;evD=[]; } } else if(evS){evS=0;evD=[];} if(bouge)evT=ts; const f=ts-evT<180?evQ:evNet; if(f!==RELIEF.fin){RELIEF.fin=f;if(evF)evF.ch=true;} RELIEF.eco=f<.8; }
  wasBusy=anim||pts.size>0;
  if(!lieu){ if(anim||pts.size||!$('gate').hidden&&!calm)calmeT=ts; const v=!$('gate').hidden?Math.min(1,Math.sqrt(8e5/(cv.width*cv.height)))*accQ:ts-calmeT<160?fin:1; if(v!==mq){mq=v;dirty=true;} }
  if(!$('gate').hidden){ // la Terre tourne derrière l'accueil : finesse réglée sur la vitesse de l'appareil, 60 images par seconde au plus, mouvement lissé
    if(charge===1){ if(ts-accT<400)return; accT=ts; }
    else { // une image sur 8 au plus peut être lente ; sinon la finesse baisse d'un coup à la valeur qu'il faut, et si rien n'y fait la Terre reste immobile
      if(raw<1500&&!document.hidden){ accS+=raw; if(raw>24)accL++; accR++; if(accR>=(charge?8:16)||accS>500){ if(accL>accR/8+.9||accS>500){ accB=0; if(accQ>.4)accQ=Math.max(.4,accQ*clamp(Math.sqrt(15*accR/accS),.5,.85)); else if(accS/accR>30)accFixe=true; } else accB++; accL=accR=accS=0; } }
      if(ts-accT<12&&!fly&&!pts.size)return; const d=Math.min(ts-accT,60); accT=ts; accD+=(d-accD)*.12; if(!fly&&!pts.size&&!calm&&!accFixe){cam.lo=((cam.lo+accD*.0035+540)%360)-180;dirty=true;anim=true;} } }
  if(SYS.on){ SYS.tick(dt,now); if(SYS.on){ if(dirty||SYS.dirty||playing){dirty=false;ui();SYS.draw(now,playing||tour&&tour.s.b[tour.b].v>99,dt);} if(ts>infoT){infoT=ts+(playing?250:1000);info();} return; } }
  if(CIEL.on){ if(dirty||CIEL.dirty){dirty=false;ui();CIEL.draw(now);infoT=Math.min(infoT,ts+120);} if(ts>infoT){infoT=ts+1000;info();} return; }
  if(evF&&evTick(dt))return;
  const sc=scOn(),act=fx&&fx.active||sc; if(sc&&scAl()===1){dirty=false;view();labels(sunNow);show(dt);} else if(dirty){ dirty=false; draw(dt); ui(); show(dt); } else { if(redraw&&(tour||++tic%3===0))labels(sunNow); if(act)show(dt); }
  if(act&&!anim&&!pts.size&&raw<250){ if(raw>34)heavy++; else heavy=Math.max(0,heavy-.5); if(heavy>40){heavy=0;if(!sc)fx.slower();} }
  if(ts-lastWant>220){lastWant=ts;view();wantTiles();}
  if(ts>infoT){infoT=ts+(playing?200:1000);info();}
}

/* ---------- Démarrage ---------- */
// effets compilés après l'affichage, ou à la première utilisation si elle vient avant
const P_APRES={s:[VS_STAR,FS_STAR],l:[VS_LINE,FS_LINE],k:[VS_SAT,FS_SAT],e:[VS_GLOBE,FS_SCN],o:[VS_GLOBE,FS_SOL],p:[VS_GLOBE,FS_POSE]};
async function start(saved){
  if(!gl)return fail('Ce navigateur ne prend pas en charge la 3D (WebGL 2). Essayez un navigateur plus récent.');
  try{ Object.assign(opt,JSON.parse(localStorage.getItem('terre-opt')||'{}')); }catch(e){}
  for(const [i,k] of [['on','names'],['ob','borders'],['om','moon']])$(i).checked=!!opt[k]; for(const [i,k] of FXK)$(i).checked=!!opt[k]; setBg((opt.bg|0)===3?4:opt.bg|0);
  $('play').innerHTML=ICON.play; setSpeed(3600); setMode('h'); resize(); cam.h=homeH; view(); ui();
  avance('day.jpg','night.jpg','relief.jpg','stars.json','villes.json'); const on=()=>{};
  try{
    const ES={g:[VS_GLOBE,FS_GLOBE],c:[VS_GLOBE,FS_COPY]},EL=P_APRES;
    const J=u=>fetch(u).then(r=>{if(!r.ok)throw Error(u);return r.json()}), v1=Object.values(ES).concat(FX_PROGS).map(a=>prepare(...a));
    const [d,n,r,ct]=await Promise.all([image('day-m.jpg',on),image('night-m.jpg',on),image('relief-m.jpg',on),J('cities.json'),compiles(v1)]);
    for(const k in ES)P[k]=prog(...ES[k]); for(const k in EL)Object.defineProperty(P,k,{configurable:true,get(){const v=prog(...EL[k]);Object.defineProperty(P,k,{value:v});return v;}}); VAO.none=gl.createVertexArray();
    gl.useProgram(P.g.p); ['tDay','tNight','tRel','tIdx'].forEach((n,i)=>gl.uniform1i(P.g.u[n],i)); gl.uniform1i(P.g.u.aDay,5); gl.uniform1i(P.g.u.aNight,6); HD.init(gl,P.g.u,()=>{dirty=true;},prog); gl.uniform1i(P.g.u.tSea,4); gl.uniform1i(P.g.u.tM0,7); gl.uniform1i(P.g.u.tM1,8);
    fx=makeFX(gl,prog,opt,pick,()=>{dirty=true;infoT=0;});
    gl.activeTexture(gl.TEXTURE0); TX={d:tex(d),n:tex(n,1),r:tex(r)};
    TX.idx=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,TX.idx);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA8,16,8,0,gl.RGBA,gl.UNSIGNED_BYTE,idx);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.NEAREST);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.NEAREST);
    TX.aD=arr(gl.RGBA8);TX.aN=arr(gl.R8);
    cities=ct.map((a,j)=>({j,al:a[9],sol:a[10],n:a[0],la:a[1],lo:a[2],p:a[3],i:a[4],z:a[5],k:a[6],s:[...new Set([norm(a[0]),norm(a[7])])],v:vec(a[1],a[2])}));
  }catch(e){ console.error(e); return fail('Le chargement a échoué. Vérifiez la connexion, puis rouvrez la page.'); }
  // vue de départ : le fuseau du téléphone
  const h=cities.filter(c=>c.z===zone).sort((a,b)=>b.p-a.p)[0]; let sv=null; guess=h||cities[0]; try{ const a=JSON.parse(localStorage.getItem('terre-chez')||'null'); if(a)sv=mkCity(a,a[5]); else{const [n,la]=(localStorage.getItem('terre-ville')||'').split('|');sv=n&&cities.find(c=>c.n===n&&Math.abs(c.la-la)<.01);} }catch(e){} gateChips(); setHome(sv||guess,!!sv); { const c=homeCity;cam.lo=c.lo;cam.la=clamp(c.la*.55,-35,35); }
  if(saved&&saved.cam){ Object.assign(cam,saved.cam); pin=saved.pin&&{...saved.pin,c:cities.find(c=>c.n===saved.pin.n&&c.la===saved.pin.la)}; if(!saved.live){live=false;now=saved.now;} if(saved.mode)setMode(saved.mode); }
  ready=dirty=true; const acc=!(saved&&saved.cam); if(acc){charge=1;gate(true);} avancee(.15);
  document.fonts&&document.fonts.ready.then(()=>{cities.forEach(c=>c.w=0);dirty=true;}); await suiteDepart(); if(LIEN)try{await lienVa(LIEN);}catch(e){console.error(e);} charge=0; accT=0; $('load').classList.add('off'); if(acc&&!sv&&!$('gate').hidden)locate();
}
function avancee(v){ $('pg').firstChild.style.transform='scaleX('+v+')'; $('pg').setAttribute('aria-valuenow',Math.round(v*100)); }
// Tout est préparé derrière l'écran de chargement (12 secondes au plus), puis la Terre tourne cachée le temps de régler sa finesse ; elle n'apparaît qu'une fois fluide
async function suiteDepart(){
  const dodo=ms=>new Promise(r=>setTimeout(r,ms)), T0=performance.now();
  const fin1=(k,u,one)=>texDoux(u,one).then(t=>{ if(!t)return; const o=TX[k]; TX[k]=t; gl.deleteTexture(o); dirty=true; });
  const L=[async()=>{ await compiles(Object.values(P_APRES).map(a=>prepare(...a))); for(const k in P_APRES)P[k]; },
    ()=>document.fonts&&Promise.all([400,500,600].map(w=>document.fonts.load(w+' 14px Barlow'))).then(()=>{cities.forEach(c=>c.w=0);dirty=true;}),
    ()=>fin1('d','day.jpg').then(()=>fin1('n','night.jpg',1)).then(()=>fin1('r','relief.jpg')),
    ()=>etoiles().catch(e=>{setTimeout(()=>etoiles().catch(()=>{}),2e4);throw e;}),
    async()=>{ fx.need(); await DIRECT.idx().catch(()=>{}); for(let i=0;i<60&&fx.attend;i++){dirty=true;await dodo(100);} },
    ()=>MOON.load('moon.jpg').then(i=>{gl.activeTexture(gl.TEXTURE10);TX.moon=tex(i);dirty=true;moonInfo();}),
    ()=>borders(), ()=>loadOrb(), ()=>loadQ(), ()=>villesOK(), ()=>RELIEF.chauffe(gl,prog), ()=>aper&&aper.catch(()=>{})];
  let n=0; await Promise.race([dodo(12000),Promise.all(L.map(f=>(async()=>f())().catch(()=>{}).then(()=>{avancee(.15+.8*++n/L.length);})))]);
  if(charge){ charge=2; accL=accR=accS=accB=0; const t=performance.now(); while(performance.now()-t<1500&&accB<2&&!accFixe&&!document.hidden)await dodo(50); }
  avancee(1); await dodo(200);
}
let rz=0; addEventListener('resize',()=>{const far=Math.abs(cam.h-homeH)<.3;resize();if(far)cam.h=homeH;infoT=0;});
cv.addEventListener('webglcontextlost',e=>{e.preventDefault();ready=false;fail('L’affichage 3D a été interrompu. Reprise…');}); cv.addEventListener('webglcontextrestored',()=>location.reload());
document.addEventListener('visibilitychange',()=>{if(tour)SOUND.pause(document.hidden||!tour.run);if(!document.hidden){dirty=true;liveT=0;}});
const hot=self.claude&&claude.hot; hot&&hot.snapshot&&hot.snapshot(()=>!$('gate').hidden?{}:tour?{cam:tour.keep.cam,now:tour.keep.now,live:tour.keep.live,mode:tour.keep.mode,pin:null}:({cam:{...cam},now,live,mode,pin:pin&&{la:pin.la,lo:pin.lo,v:pin.v,n:pin.n}}));
for(const [i,e] of [['bs','click'],['gq','focus']])$(i).addEventListener(e,()=>villesOK());
self.__globe={cam,go,project,vec,flat,hidden,get now(){return now},eclipse:(v,t)=>{const n=x=>x.n===v;ecOpen(t,cities.find(n)||villes.find(n));},pause:()=>{if(ec){if(ec.in)ecFinIntro();ec.auto=0;}setPlay(false);},sol:g=>ecVue(g),get ec(){return ec},get mq(){return mq},step:i=>step(i),beat:k=>beat(k),get tour(){return tour},get ev(){return evF},get q(){return q},set:t=>{now=t;live=false;dirty=true;infoT=0},sunAt,get xy(){return issXY},SOUND,SAT,get fx(){return fx},get tiles(){return tiles},opt};
requestAnimationFrame(frame); hot&&hot.ready?hot.ready(start):start({});
}
