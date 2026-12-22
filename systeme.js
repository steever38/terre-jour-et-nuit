// Système solaire : positions réelles des planètes (Astronomy Engine), axes et rotations réels, vue 3D ou de haut.
const VS_PL=`#version 300 es
precision highp float; uniform vec2 c,res; uniform float r,s; out vec2 q; void main(){ vec2 a=vec2(gl_VertexID&1,gl_VertexID>>1)*2.-1.; q=a*s; vec2 p=(c+vec2(q.x,-q.y)*r)/res*2.-1.; gl_Position=vec4(p.x,-p.y,0.,1.); }`;
const FS_PL=`#version 300 es
precision highp float; in vec2 q; out vec4 o; uniform sampler2D t; uniform mat3 M; uniform vec3 L,tint; uniform vec4 atm; uniform float r,amb,ring,sun,s,lod;
float band(float x){ // anneaux de Saturne, en rayons de la planète
  float a=smoothstep(1.235,1.25,x)*(1.-smoothstep(1.51,1.53,x))*.22+smoothstep(1.52,1.56,x)*(1.-smoothstep(1.94,1.955,x))*(.82+.12*sin(x*90.)*sin(x*37.))+smoothstep(2.02,2.035,x)*(1.-smoothstep(2.26,2.272,x))*(.58+.05*sin(x*70.)); return a*(1.-.8*smoothstep(.006,.0,abs(x-2.214))); }
void main(){ float l=length(q); if(sun>1.5){ float g=exp(-max(l-1.,0.)*1.5)*.55+.22/(1.+l*l*.55); g*=smoothstep(s,s*.45,l); o=vec4(vec3(1.,.72,.36)*g,0.); return; }
  vec4 c=vec4(0.); float z=-9.,e=clamp((1.-l)*r+.5,0.,1.);
  if(l<1.02){ vec2 p=l>.999?q/l*.999:q; z=sqrt(max(0.,1.-dot(p,p))); vec3 n=vec3(p,z),b=n*M; vec3 k=textureLod(t,vec2(atan(b.y,b.x)/6.2831853+.5,.5-asin(clamp(b.z,-1.,1.))/3.14159265),lod).rgb*tint;
    if(sun>.5)k=k*1.25*(.55+.55*z)+vec3(.12,.05,0.); else { float d=dot(n,L),h=smoothstep(-.06,.12,d)*max(d,.0)*1.12+smoothstep(-.1,.25,d)*.1; if(ring>.5){ float w=-dot(M[2],n)/dot(M[2],L); if(w>0.)h*=1.-.7*band(length(n+L*w)); } k*=amb+(1.-amb)*h; k+=atm.rgb*atm.a*pow(1.-z,2.6)*(amb+smoothstep(-.2,.5,d)); }
    c=vec4(k,1.)*e; }
  if(ring>.5){ vec3 N=M[2]; if(abs(N.z)>.01){ float w=-dot(N.xy,q)/N.z; vec3 p=vec3(q,w); float a=0.; for(int i=0;i<6;i++){ vec2 d=vec2(float(i%2)-.5,(float(i)-2.5)/6.)/r; vec2 k=q+d; a+=band(length(vec3(k,-dot(N.xy,k)/N.z)))/6.; } if(a>.0){ float sh=dot(p,L)<0.&&length(p-L*dot(p,L))<1.?.12:1.; float ft=mix(1.,.45,step(0.,-dot(N,L)*N.z)); vec4 g=vec4(vec3(.93,.84,.68)*sh*ft*(.35+.65*sqrt(abs(dot(N,L))+.15)),1.)*a; if(l>=1.||w>z)c=g+c*(1.-g.a); else c=c+g*(1.-c.a); } } }
  o=c; }`;
const VS_ST=`#version 300 es
precision highp float; layout(location=0) in vec4 a; uniform mat3 V; uniform vec2 k; uniform float dpr; out vec3 c;
void main(){ vec3 e=vec3(cos(a.y)*cos(a.x),cos(a.y)*sin(a.x),sin(a.y)); e=vec3(e.x,.9174821*e.y+.3977772*e.z,-.3977772*e.y+.9174821*e.z); vec3 v=e*V; if(v.z<.05){gl_Position=vec4(2.,2.,2.,1.);return;} gl_Position=vec4(v.xy/v.z*k,0.,1.); gl_PointSize=dpr*clamp(2.6-.27*a.z,.9,3.4); c=mix(vec3(.75,.85,1.),vec3(1.,.8,.6),clamp(a.w/1.6,0.,1.))*clamp(1.05-.13*a.z,.12,1.)*.8; }`;
const FS_ST=`#version 300 es
precision mediump float; in vec3 c; out vec4 o; void main(){ float r=length(gl_PointCoord-.5)*2.; o=vec4(c*smoothstep(1.,.3,r),0.); }`;
const SYS=(()=>{
  const A=self.Astronomy,R=Math.PI/180,cv=document.getElementById('sys'),x=cv.getContext('2d'),dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2],len=v=>Math.hypot(...v),cl=(v,a,b)=>Math.min(b,Math.max(a,v)),AU=149597870.7;
  // clé, nom, rayon km, période (jours), couleur, atmosphère, type, phrase, jour, année, température, lunes, pesanteur
  const B=[
   ['Sun','Le Soleil',695700,0,'#ffd27a',null,'Étoile','Il contient 99,8 % de la masse du système solaire. Sa lumière est produite en son cœur, à 15 millions de degrés.','27 jours environ','',"5 500 °C en surface",'8 planètes','28 fois la Terre'],
   ['Mercury','Mercure',2439.7,87.97,'#b9b3aa',null,'Planète rocheuse','La plus petite et la plus rapide. Presque sans air, elle passe de la fournaise au grand froid entre le jour et la nuit.','176 jours terrestres','88 jours','de −173 à 427 °C','Aucune','0,38 fois la Terre'],
   ['Venus','Vénus',6051.8,224.7,'#e8b765',[1,.82,.5,.55],'Planète rocheuse','La plus chaude, à cause de son épaisse atmosphère de gaz carbonique. Ses nuages cachent le sol, montré ici d’après les radars. Elle tourne à l’envers.','117 jours terrestres','225 jours','465 °C','Aucune','0,91 fois la Terre'],
   ['Earth','La Terre',6371,365.256,'#6db4ff',[.35,.62,1,.85],'Planète rocheuse','La seule où l’on connaît la vie, et la seule avec des océans liquides en surface.','24 heures','365,25 jours','15 °C en moyenne','1, la Lune','1'],
   ['Mars','Mars',3389.5,686.98,'#ff8a5c',[1,.6,.42,.3],'Planète rocheuse','Un désert froid, rouge de rouille. Elle porte Olympus Mons, un volcan de près de 22 km de haut.','24 h 40','687 jours','−63 °C en moyenne','2, Phobos et Déimos','0,38 fois la Terre'],
   ['Jupiter','Jupiter',69911,4332.6,'#e8c39a',[.95,.8,.65,.25],'Géante gazeuse','La plus grande : toutes les autres planètes tiendraient dedans. Sa Tache rouge est une tempête plus large que la Terre.','9 h 56','11,9 ans','−110 °C','Plus de 95','2,5 fois la Terre'],
   ['Saturn','Saturne',58232,10759,'#ecd6a0',[.95,.85,.6,.22],'Géante gazeuse','Ses anneaux, faits de glace et de roche, s’étendent sur 280 000 km mais ne font que quelques dizaines de mètres d’épaisseur.','10 h 33','29,4 ans','−140 °C','Plus de 270','1,07 fois la Terre'],
   ['Uranus','Uranus',25362,30687,'#a9e4ea',[.7,.95,1,.4],'Géante de glace','Elle roule sur le côté : son axe est couché à 98°. Chaque pôle connaît 42 ans de jour, puis 42 ans de nuit.','17 h 14','84 ans','−195 °C','Au moins 28','0,9 fois la Terre'],
   ['Neptune','Neptune',24622,60190,'#6f8dff',[.4,.55,1,.45],'Géante de glace','La plus lointaine. Ses vents dépassent 2 000 km/h, les plus rapides du système solaire.','16 h 06','165 ans','−200 °C','16','1,14 fois la Terre']
  ].map((a,i)=>({k:a[0],n:a[1],km:a[2],T:a[3],c:a[4],atm:a[5],type:a[6],txt:a[7],f:a.slice(8),i,sz:i?.055*(a[2]/6371)**.45:.3,mp:i?2.6+1.5*(a[2]/6371)**.4:9}));
  let on=false,gl=null,P=null,TX={},star=null,W=1,H=1,D=1,dirty=true,sel=null,an=null,real=0,realT=0,trails=null,t0=0,spinT=0,spinAt=null,back=null,card=0,cardT=0,cy=0,foc=1;
  const cam={t:[0,0,0],y:-1.2,p:.5,d:15};
  const ecl=v=>[v[0],.9174820621*v[1]+.3977771559*v[2],-.3977771559*v[1]+.9174820621*v[2]];
  const disp=(v,l)=>{const r=l||len(v),a=Math.log(r)+1.9,q=(a+(r*.176-a)*real)/r;return v.map(c=>c*q);};
  const helio=(k,T)=>{const v=A.HelioVector(k,T);return ecl([v.x,v.y,v.z]);};
  function init(g,prog,st){ if(P)return; gl=g;P={p:prog(VS_PL,FS_PL),s:prog(VS_ST,FS_ST),v:gl.createVertexArray()};star=st; }
  const LD={}; function tex(k){ if(LD[k])return TX[k]; LD[k]=1; const im=new Image(); im.onload=()=>{const t=gl.createTexture();gl.activeTexture(gl.TEXTURE11);gl.bindTexture(gl.TEXTURE_2D,t);gl.pixelStorei(gl.UNPACK_ALIGNMENT,4);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA8,gl.RGBA,gl.UNSIGNED_BYTE,im);gl.generateMipmap(gl.TEXTURE_2D);for(const [a,b] of [[gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR],[gl.TEXTURE_WRAP_S,gl.REPEAT],[gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE]])gl.texParameteri(gl.TEXTURE_2D,a,b);TX[k]={t,w:im.width};dirty=true;}; im.onerror=()=>setTimeout(()=>{LD[k]=0;dirty=true;},8000); im.src='p/'+k.toLowerCase()+'.jpg'; return null; }
  function size(){ W=innerWidth;H=innerHeight;D=Math.min(devicePixelRatio||1,2);cv.width=W*D;cv.height=H*D;foc=Math.min(W,H)*1.3;dirty=true; }
  let ch=330,mul=1; const room=()=>Math.max(120,H-ch-64), full=()=>5.3*foc/(Math.min(W,H*.8)*.44), near=b=>mul*b.sz*foc/(b.k==='Saturn'?Math.min(W*.2,room()*.4):Math.min(W*.33,room()*.4));
  function orbits(ms){ if(trails&&Math.abs(ms-t0)<200*365.25*864e5)return; t0=ms; trails=B.map(b=>b.T?Array.from({length:181},(_,i)=>{const v=helio(b.k,A.MakeTime(new Date(ms-b.T*864e5*i/180)));return {v,l:len(v),a:Math.atan2(v[1],v[0])};}):null); }
  function place(ms){ const T=A.MakeTime(new Date(ms)); for(const b of B){ b.h=b.i?helio(b.k,T):[0,0,0]; b.l=len(b.h); b.w=b.i?disp(b.h,b.l):[0,0,0]; } return T; }
  function fly(to,ms=1400,end){ an={t:0,d:matchMedia('(prefers-reduced-motion:reduce)').matches?1:ms,a:{...cam,t:[...cam.t]},to,end}; dirty=true; }
  const goal=()=>sel?{b:sel,d:near(sel)}:{b:B[0],d:full()};
  function tick(dt,ms){ const e0=real; if(real!==realT){real+=Math.sign(realT-real)*Math.min(Math.abs(realT-real),dt/900);dirty=true;} if(card!==cardT){card+=Math.sign(cardT-card)*Math.min(Math.abs(cardT-card),dt/350);dirty=true;}
    if(an||dirty||e0!==real)place(ms);
    if(an){ an.t+=dt; const k=Math.min(1,an.t/an.d),e=k<.5?4*k*k*k:1-Math.pow(-2*k+2,3)/2,o=an.to,a=an.a; cam.t=a.t.map((v,i)=>v+(o.b.w[i]-v)*(o.d>a.d?e*e:Math.min(1,e*1.25))); cam.d=Math.exp(Math.log(a.d)*(1-e)+Math.log(o.d)*e); let dy=((o.y??a.y)-a.y)%(2*Math.PI); if(dy>Math.PI)dy-=2*Math.PI;if(dy<-Math.PI)dy+=2*Math.PI; cam.y=a.y+dy*e;cam.p=a.p+((o.p??a.p)-a.p)*e; dirty=true; if(k===1){const f=an.end;an=null;f&&f();} }
    else if(sel)cam.t=[...sel.w]; }
  let spots=[];
  function draw(ms,fast,dt){ dirty=false; if(!gl||!on)return; const T=place(ms); orbits(ms); if(!an&&sel)cam.t=[...sel.w];
    const cp=Math.cos(cam.p),sp=Math.sin(cam.p),c=Math.cos(cam.y),s=Math.sin(cam.y),F=[-cp*c,-cp*s,-sp],U=[-sp*c,-sp*s,cp],Q=[-s,c,0],eye=cam.t.map((v,i)=>v-F[i]*cam.d),cx=W/2; cy=H*.47*(1-card)+(64+room()/2)*card;
    const pr=p=>{const v=p.map((a,i)=>a-eye[i]),z=dot(v,F);return z<.02?null:[cx+dot(v,Q)/z*foc,cy-dot(v,U)/z*foc,z];}, toV=v=>[dot(v,Q),dot(v,U),-dot(v,F)], sc=gl.canvas.width/W;
    gl.bindFramebuffer(gl.FRAMEBUFFER,null);gl.viewport(0,0,gl.canvas.width,gl.canvas.height);gl.disable(gl.DEPTH_TEST);gl.clearColor(.008,.01,.02,1);gl.clear(gl.COLOR_BUFFER_BIT);gl.enable(gl.BLEND);
    if(star){ gl.blendFunc(gl.ONE,gl.ONE);gl.useProgram(P.s.p);gl.uniformMatrix3fv(P.s.u.V,false,new Float32Array([...Q,...U,...F]));gl.uniform2f(P.s.u.k,foc*2/W,foc*2/H);gl.uniform1f(P.s.u.dpr,sc);gl.bindVertexArray(star.v);gl.drawArrays(gl.POINTS,0,star.n); }
    if(fast){ if(!spinAt)spinAt={}; spinT+=dt/1000; } else {spinAt=null;spinT=0;}
    const ax=(k)=>{ const a=A.RotationAxis(k,T),r=a.ra*15*R; let w=a.spin; if(spinAt){spinAt[k]??=w;w=spinAt[k]+spinT*(k==='Venus'||k==='Uranus'?-14:14);} const n=[a.north.x,a.north.y,a.north.z],q=[-Math.sin(r),Math.cos(r),0],m=[n[1]*q[2]-n[2]*q[1],n[2]*q[0]-n[0]*q[2],n[0]*q[1]-n[1]*q[0]],cw=Math.cos(w*R),sw=Math.sin(w*R),X=q.map((v,i)=>v*cw+m[i]*sw),Y=q.map((v,i)=>m[i]*cw-v*sw); return new Float32Array([...toV(ecl(X)),...toV(ecl(Y)),...toV(ecl(n))]); };
    const L=[]; for(const b of B){ const p=pr(b.w); b.p=p; if(!p)continue; { const m=b.mp*(W>700?1.35:1)*(b.i?1:1-.45*real),big=Math.max(m,b.sz*(b.i?1:1-.88*real)*foc/p[2]); b.r=sel&&b!==sel?big+(Math.min(big,m*1.4)-big)*card:big; } L.push({b,p,r:b.r,k:b.k,h:b.h,tint:[1,1,1],atm:b.atm}); }
    // lunes : la Lune autour de la Terre, les quatre lunes de Galilée autour de Jupiter (à l'échelle de la planète)
    const E=B[3],J=B[5]; if(E.p&&E.r>13){ const g=A.GeoMoon(T),v=ecl([g.x,g.y,g.z]),l=len(v),w=E.w.map((q,i)=>q+v[i]/l*E.sz*2.7),p=pr(w); if(p)L.push({p,r:Math.max(3,E.sz*.273*foc/p[2]),k:'Moon',h:E.h,tint:[1,1,1],n:'Lune'}); }
    if(J.p&&(sel===J?J.r>9:J.r>40)){ const m=A.JupiterMoons(T); for(const [k,n,km,t] of [['io','Io',1822,[1.5,1.35,.8]],['europa','Europe',1561,[1.5,1.45,1.35]],['ganymede','Ganymède',2634,[1.15,1.08,1]],['callisto','Callisto',2410,[.8,.76,.7]]]){ const v=ecl([m[k].x,m[k].y,m[k].z]).map(q=>q*AU/71492),dj=len(v),p=pr(J.w.map((q,i)=>q+v[i]/dj*dj**.62*J.sz)); if(p)L.push({p,r:Math.max(2.6,km/71492*J.sz*foc/p[2]),k:'Moon',h:J.h,tint:t,n}); } }
    L.sort((a,b)=>b.p[2]-a.p[2]); const u=P.p.u; gl.useProgram(P.p.p);gl.bindVertexArray(P.v);gl.uniform2f(u.res,W,H);gl.uniform1i(u.t,11);gl.activeTexture(gl.TEXTURE11);
    for(const o of L){ const t=tex(o.k==='Sun'?'sun':o.k); if(o.p[0]<-o.r*6||o.p[0]>W+o.r*6||o.p[1]<-o.r*6||o.p[1]>H+o.r*6)continue; const su=o.k==='Sun',rg=o.k==='Saturn'; gl.uniform2f(u.c,o.p[0],o.p[1]);gl.uniform1f(u.r,o.r);
      if(su){gl.blendFunc(gl.ONE,gl.ONE);gl.uniform1f(u.sun,2);gl.uniform1f(u.s,7);gl.drawArrays(gl.TRIANGLE_STRIP,0,4);} if(!t)continue; gl.activeTexture(gl.TEXTURE11);gl.bindTexture(gl.TEXTURE_2D,t.t);
      const l=su?[0,0,1]:toV(o.h.map(v=>-v)),n=len(l),rp=o.r*sc; gl.blendFunc(gl.ONE,gl.ONE_MINUS_SRC_ALPHA);gl.uniform1f(u.r,rp/sc*1);gl.uniform1f(u.sun,su?1:0);gl.uniform1f(u.s,rg?2.32:1.04+1/o.r);gl.uniform1f(u.ring,rg?1:0);gl.uniform1f(u.lod,Math.max(0,Math.log2(t.w/(6.283*rp))));gl.uniform1f(u.amb,cl(.42-(o.r-10)/110,.05,.42));gl.uniform3f(u.L,l[0]/n,l[1]/n,l[2]/n);gl.uniform3fv(u.tint,o.k==='Earth'&&o.r<16?[1.5,1.6,1.8]:o.tint);gl.uniform4fv(u.atm,o.atm&&o.r>14?o.atm:[0,0,0,0]);gl.uniformMatrix3fv(u.M,false,ax(o.k));gl.drawArrays(gl.TRIANGLE_STRIP,0,4); }
    gl.disable(gl.BLEND);gl.bindVertexArray(null);
    // orbites et noms
    x.setTransform(D,0,0,D,0,0);x.clearRect(0,0,W,H);x.lineCap='round'; const disc=L.filter(o=>o.b);
    for(const b of B){ if(!trails[b.i])continue; const N=trails[b.i],a0=Math.atan2(b.h[1],b.h[0]),on2=sel===b; let q=null; for(let i=0;i<=180;i++){ const o=N[i],p=pr(disp(o.v,o.l)); if(p&&q&&!(p[0]<-60&&q[0]<-60||p[0]>W+60&&q[0]>W+60||p[1]<-60&&q[1]<-60||p[1]>H+60&&q[1]>H+60)){ const m=[(p[0]+q[0])/2,(p[1]+q[1])/2]; if(!disc.some(d=>Math.hypot(d.p[0]-m[0],d.p[1]-m[1])<d.r*1.03&&(d.b===b||p[2]>d.p[2]))){ const g=((a0-o.a)%(2*Math.PI)+2*Math.PI)%(2*Math.PI)/(2*Math.PI); x.globalAlpha=(sel&&!on2?.45:1)*(.14+.66*Math.pow(1-g,2.2));x.strokeStyle=b.c;x.lineWidth=on2?1.8:1.3;x.beginPath();x.moveTo(q[0],q[1]);x.lineTo(p[0],p[1]);x.stroke(); } } q=p; } }
    x.globalAlpha=1;x.textBaseline='middle';x.lineJoin='round'; spots=[]; const boxes=[]; const ord=[...disc].sort((a,b)=>(b.b===sel)-(a.b===sel)||(b.k==='Earth')-(a.k==='Earth')||(a.b.i>4)-(b.b.i>4)||b.r-a.r);
    for(const o of ord){ if(o.p[0]<-20||o.p[0]>W+20||o.p[1]<-20||o.p[1]>H+20)continue; spots.push(o); if(sel&&o.b===sel&&o.r>40)continue; if(!o.b.i||mul>1&&o.b!==sel)continue; const n=o.b.n.replace(/^L[ea] /,''),f=(o.b===sel?600:500)+' 13px Barlow,system-ui,sans-serif'; x.font=f; const w=x.measureText(n).width,g=o.r*(o.k==='Saturn'?2.1:1)+5; for(const [X,Y] of [[o.p[0]+g,o.p[1]],[o.p[0]-g-w,o.p[1]],[o.p[0]-w/2,o.p[1]-g-6],[o.p[0]-w/2,o.p[1]+g+8],[o.p[0]+g*.7,o.p[1]-g*.7-5],[o.p[0]+g*.7,o.p[1]+g*.7+7],[o.p[0]-g*.7-w,o.p[1]-g*.7-5],[o.p[0]-g*.7-w,o.p[1]+g*.7+7]]){ const q=[X-3,Y-8,X+w+3,Y+8]; if(q[0]<2||q[2]>W-2||boxes.some(t=>q[0]<t[2]&&q[2]>t[0]&&q[1]<t[3]&&q[3]>t[1])||disc.some(d=>d!==o&&d.p[0]>q[0]-d.r+4&&d.p[0]<q[2]+d.r-4&&d.p[1]>q[1]-d.r+5&&d.p[1]<q[3]+d.r-5))continue; boxes.push(q); x.strokeStyle='#000b';x.lineWidth=3;x.strokeText(n,X,Y);x.fillStyle=o.k==='Earth'?'#9fd0ff':'#fff';x.fillText(n,X,Y);break; } }
    for(const o of L)if(o.n){x.font='400 12px Barlow,system-ui,sans-serif';x.strokeStyle='#000b';x.lineWidth=3;x.strokeText(o.n,o.p[0]+o.r+5,o.p[1]);x.fillStyle='#d5dae4';x.fillText(o.n,o.p[0]+o.r+5,o.p[1]);} }
  function select(k){ const b=B.find(b=>b.k===k)||null; if(b===sel&&b)return; sel=b;cardT=b?1:0; if(b&&cb.pick)ch=cb.pick(b)||ch; if(b&&b.i){ const a=Math.atan2(-b.h[1],-b.h[0]); fly({b,d:near(b),y:a+.85,p:b.k==='Saturn'?.42:.22}); } else if(b)fly({b,d:near(b),p:.25}); else fly({b:B[0],d:full(),p:top?Math.PI/2:.5}); if(!b)cb.pick&&cb.pick(null); }
  // recul de la caméra, pour voir aussi les lunes
  function focus(k,m=1){ const same=sel&&sel.k===k; if(same&&m===mul)return; mul=m; if(same)fly({b:sel,d:near(sel)},1800); else select(k); }
  let top=false; const cb={};
  function open(ms,r){ on=true;mul=1;cv.hidden=false;size();sel=null;card=cardT=0;real=realT;place(ms);const E=B[3]; cam.t=[...E.w];cam.d=E.sz*foc/Math.max(r||50,20);cam.y=Math.atan2(-E.h[1],-E.h[0])+.7;cam.p=.3; fly({b:B[0],d:full(),y:cam.y+.5,p:top?Math.PI/2:.5},2200); for(const b of B)tex(b.k==='Sun'?'sun':b.k); }
  function home(f){ sel=null;cardT=0; fly({b:B[3],d:B[3].sz*foc/55,p:.3},1300,f); }
  function close(){ on=false;an=null;cv.hidden=true; }
  function setTop(o){ top=o; fly({b:sel||B[0],d:sel?cam.d:full(),p:o?Math.PI/2:.5,y:o?-Math.PI/2:cam.y},1100); }
  function setReal(o){ realT=o?1:0;dirty=true; }
  const pts=new Map(); let g0=0,mv=0,tt=0; const two=()=>{const [a,b]=[...pts.values()];return Math.hypot(a[0]-b[0],a[1]-b[1])||1;};
  function zoom(f){ if(an&&an.end||cb.free&&!cb.free())return; an=null; const lo=sel?sel.sz*foc/(W*.62):1.5-1.25*real,hi=full()*1.9; const d=cam.d*f; if(d<lo&&f<1&&(!sel||sel.k==='Earth')){ if(d<lo*.94)cb.home&&cb.home(); } if(cb.zoom&&d<hi)cb.zoom(f,cam.d/6); cam.d=cl(d,lo*.9,hi); if(sel&&cam.d>near(sel)*9){sel=null;cardT=0;fly({b:B[0],d:Math.max(cam.d,full()*.6)},900);cb.pick(null);} dirty=true; }
  cv.addEventListener('pointerdown',e=>{cv.setPointerCapture(e.pointerId);pts.set(e.pointerId,[e.clientX,e.clientY]);cb.down&&cb.down();if(pts.size===1){mv=0;tt=e.timeStamp;}else{mv=99;g0=two();}});
  cv.addEventListener('pointermove',e=>{const p=pts.get(e.pointerId);if(!p)return;const dx=e.clientX-p[0],dy=e.clientY-p[1];p[0]=e.clientX;p[1]=e.clientY;mv+=Math.hypot(dx,dy);if(mv<8)return;if(!sel)document.body.classList.add('moving');if(an&&!an.end){an.to.y=undefined;an.to.p=undefined;} if(!an){cam.y-=dx*.006/pts.size;cam.p=cl(cam.p+dy*.005/pts.size,-.2,Math.PI/2);} if(pts.size===2){const g=two();zoom(g0/g);g0=g;}dirty=true;});
  const up=e=>{if(!pts.delete(e.pointerId))return;if(pts.size===2)g0=two();if(pts.size)return;document.body.classList.remove('moving');if(e.type!=='pointerup'||mv>=8||e.timeStamp-tt>500)return; let b=null,m=24;for(const o of spots){const d=Math.hypot(o.p[0]-e.clientX,o.p[1]-e.clientY)-o.r;if(d<m){m=d;b=o;}} if(cb.free&&!cb.free())return; if(b)select(b.k);else if(sel)select(null);}; cv.addEventListener('pointerup',up);cv.addEventListener('pointercancel',up);
  cv.addEventListener('wheel',e=>{e.preventDefault();zoom(Math.exp(cl(e.deltaY,-120,120)*.0016));},{passive:false});
  cv.addEventListener('keydown',e=>{const k={ArrowLeft:[.1,0],ArrowRight:[-.1,0],ArrowUp:[0,.08],ArrowDown:[0,-.08]}[e.key];if(k){cam.y+=k[0];cam.p=cl(cam.p+k[1],-.2,Math.PI/2);dirty=true;}else if(e.key==='+'||e.key==='=')zoom(.85);else if(e.key==='-')zoom(1.18);else return;e.preventDefault();});
  addEventListener('resize',()=>{if(on)size();});
  // fiche : distances du moment
  function info(b,ms){ const T=place(ms)&&0,e=len(b.h.map((v,i)=>v-B[3].h[i])),km=a=>a*AU>=1e9?(a*AU/1e9).toFixed(2).replace('.',',')+' milliards de km':Math.round(a*AU/1e6).toLocaleString('fr-FR')+' millions de km',mn=e*8.3167; return {sun:b.i?km(b.l):null,ear:b.k==='Earth'?null:km(e),lum:b.k==='Earth'?null:mn<60?Math.round(mn)+' min':Math.floor(mn/60)+' h '+String(Math.round(mn%60)).padStart(2,'0'),dia:(Math.round(b.km*2/(b.i?10:1000))*(b.i?10:1000)).toLocaleString('fr-FR')+' km'}; }
  return {init,open,home,close,tick,draw,select,focus,setTop,setReal,info,size,cb,B,cam,get on(){return on},get dirty(){return dirty||!!an||real!==realT||card!==cardT},get moving(){return !!an||pts.size>0},get sel(){return sel},get top(){return top},get real(){return realT===1},get spots(){return spots}};
})();
