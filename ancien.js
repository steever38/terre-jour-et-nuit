// La Terre ancienne : 109 reliefs reconstitués (PALEOMAP, Scotese et Wright), de 540 millions d'années à aujourd'hui.
// Entre deux cartes, un champ de mouvement tiré du modèle de plaques fait glisser les continents.
const FS_ANCIEN = FS_GLOBE.slice(0,FS_GLOBE.indexOf('void main(){')) + `
uniform sampler2D A,B; uniform highp sampler2DArray mo; uniform float fr,mm,ia,la_;
vec3 mv(vec3 p){ vec2 u=vec2(atan(p.y,p.x)/(2.*PI)+.5,.5-asin(clamp(p.z,-1.,1.))/PI); return (textureLod(mo,vec3(u,ia),0.).rgb*255.-128.)/127.*mm; }
void lit(sampler2D t,vec3 p,float f2,out vec3 c,out vec3 r){ float l=asin(clamp(p.z,-1.,1.)); vec2 u=vec2(atan(p.y,p.x)/(2.*PI)+.5,(.5-l/PI)*.5); float w=float(textureSize(t,0).x),e=max(1.,f2/PI*w*.5)*.75/w; vec2 gx=vec2(f2/(2.*PI*max(cos(l),.02)),0.),gy=vec2(0.,f2/PI*.5);
  c=textureGrad(t,vec2(u.x,clamp(u.y,e,.5-e)),gx,gy).rgb; r=textureGrad(t,vec2(u.x,clamp(u.y+.5,.5+e,1.-e)),gx,gy).rgb; }
void main(){
  vec2 q=(gl_FragCoord.xy-ctr)/foc; vec3 rd=normalize(cF+cR*q.x+cU*q.y);
  float b=dot(ro,rd),d2=dot(ro,ro)-b*b,dm=sqrt(max(d2,0.)),px=-b/foc,j=.35+.3*hash(gl_FragCoord.xy); vec3 col=vec3(0),L,T;
  float cov=b<0.?clamp((1.-dm)/px+.5,0.,1.):0.; bool atm=b<0.&&dm<RA; float ta=0.,tb=0.; if(atm){ float s=sqrt(RA*RA-d2); ta=max(-b-s,0.); tb=-b+s; }
  if(cov>0.){ float t=-b-sqrt(max(1.-d2,0.)); vec3 P=normalize(ro+rd*t),a=P,z=P; float mu=dot(P,sun),ndv=max(-dot(P,rd),0.),f2=t/foc/sqrt(max(ndv,.06));
    vec3 ca,ra; if(fr>0.){ vec3 m=mv(P); a=normalize(P-fr*m); a=normalize(P-fr*mv(a)); z=normalize(a+mv(a)); }
    lit(A,a,f2,ca,ra); if(fr>0.){ vec3 cb,rb; lit(B,z,f2,cb,rb); ca=mix(ca,cb,fr); ra=mix(ra,rb,fr); }
    vec3 alb=pow(ca,vec3(3.3))*.66, E=normalize(vec3(-P.y,P.x,1e-6)),No=cross(P,E); vec2 rn=(ra.rg*255.-128.)/127.; float wat=smoothstep(.3,.7,ra.b); alb=max(mix(vec3(dot(alb,vec3(.3,.6,.1))),alb,1.3),0.); vec3 n=normalize(P+(E*rn.x+No*rn.y)*.95*(1.-wat*.75));
    vec3 St=sunT(P*1.0001)*3.3; float dif=max(dot(n,sun),0.)*smoothstep(-.03,.06,mu); vec3 S=alb*(St*dif+vec3(.10,.17,.30)*(.16+.62*smoothstep(-.3,.35,mu)));
    vec3 hv=normalize(sun-rd); float nh=max(dot(P,hv),0.),k=.17*.17,D=k/(PI*pow(nh*nh*(k-1.)+1.,2.)),F=.02+.98*pow(1.-max(dot(hv,-rd),0.),5.); S+=wat*St*min(D*F*.25/max(ndv*.6+.1,.2),1.2)*smoothstep(0.,.12,mu);
    vec3 L1,T1; atmo(rd,ta,t,L1,T1,j); float hz=mix(.36,.78,smoothstep(.03,.5,length(ro)-1.)); col=S*pow(T1,vec3(hz))+L1*hz; }
  if(cov<1.){ vec3 g=milky(rd); if(atm){ atmo(rd,ta,tb,L,T,j); g=g*T+L; } col=mix(g,col,cov); }
  col=pow(clamp(aces(col*.92),0.,1.),vec3(1./2.2)); col+=(hash(gl_FragCoord.xy+.7)-.5)/255.; o=vec4(col,1.);
}`;
const VS_ANCL = `#version 300 es
layout(location=0) in vec4 a; uniform highp sampler2D R; uniform vec3 ro,cR,cU,cF; uniform vec2 ctr,res; uniform float foc,age; out float v;
void main(){ vec2 r=radians(a.xy*.01); vec3 p=vec3(cos(r.y)*cos(r.x),cos(r.y)*sin(r.x),sin(r.y)); vec4 q=texelFetch(R,ivec2(int(a.z),0),0); float ok=step(.5,dot(q,q))*step(age,a.w+1.); vec3 c=2.*cross(q.xyz,p); p=normalize(p+q.w*c+cross(q.xyz,c));
  vec3 d=p*1.0012-ro; float z=dot(d,cF); v=(dot(p,normalize(ro))-1./length(ro))*ok-(1.-ok); vec2 s=ctr+vec2(dot(d,cR),dot(d,cU))/z*foc; gl_Position=vec4(s/res*2.-1.,0.,1.); }`;
const FS_ANCL = `#version 300 es
precision highp float; in float v; out vec4 o; uniform float al; void main(){ if(v<0.)discard; o=vec4(vec3(al)*.30*smoothstep(0.,.1,v),1.); }`;

const ANCIEN=(()=>{
  const RD=Math.PI/180,cl=(x,a,b)=>Math.max(a,Math.min(b,x)),$=i=>document.getElementById(i),dot3=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
  // âge, titre, texte, point regardé (latitude, longitude d'aujourd'hui, suivies jusqu'à l'époque)
  const M=[
    [540,'La vie explose','En quelques millions d’années apparaissent presque tous les grands groupes d’animaux. Tous vivent dans la mer : les continents sont nus.',[5,20]],
    [470,'Les premières plantes','De petites plantes proches des mousses sortent de l’eau. Partout ailleurs, il n’y a que de la roche.',[-15,-60]],
    [445,'La Terre gèle','Le pôle Sud se trouve en Afrique. Les glaces s’étendent, la mer baisse et la plupart des espèces marines disparaissent.',[22,5]],
    [385,'Les premières forêts','Des arbres de plusieurs mètres poussent près de l’eau. Peu après, des poissons à quatre nageoires solides s’avancent vers la terre ferme.',[42,-74]],
    [310,'Le temps du charbon','D’immenses forêts marécageuses couvrent l’équateur, Europe comprise. Elles sont devenues notre charbon. Des libellules y font 70 cm d’envergure.',[48,2]],
    [280,'Un seul continent : la Pangée','Toutes les grandes terres se touchent. On pourrait marcher d’un pôle à l’autre.',[15,-5]],
    [250,'La Grande Extinction','Il y a 252 millions d’années, d’énormes éruptions en Sibérie dérèglent le climat. Environ neuf espèces marines sur dix disparaissent.',[60,95]],
    [230,'Les premiers dinosaures','Ils sont petits et rares au début, sur une Pangée chaude et sèche en son centre.',[-30,-68]],
    [200,'La Pangée se déchire','Une fissure s’ouvre entre l’Afrique et l’Amérique du Nord : c’est la naissance de l’Atlantique.',[32,-40]],
    [150,'Le règne des dinosaures','Diplodocus et allosaures en Amérique, archéoptéryx à plumes en Europe, alors un groupe d’îles tropicales.',[48,2]],
    [95,'La mer monte','Sans glace aux pôles, la mer noie une partie des continents. L’Amérique du Nord est coupée en deux, l’Inde est une île.',[38,-100]],
    [65,'Après la météorite','Il y a 66 millions d’années, un astéroïde de 10 km tombe au Mexique. Le ciel s’obscurcit, il gèle pendant des années, les grands dinosaures disparaissent.',[21,-89]],
    [50,'L’Inde percute l’Asie','Le choc commence à soulever l’Himalaya. Il fait si chaud que des crocodiles vivent près du pôle Nord.',[24,78]],
    [30,'L’Antarctique se couvre de glace','Isolé au pôle Sud, le continent gèle. La Terre entre dans l’époque froide où nous sommes encore.',[-80,60]],
    [5,'Presque notre monde','La Méditerranée, qui s’était presque asséchée, vient de se remplir. En Afrique, nos ancêtres commencent à marcher debout.',[36,8]],
    [0,'Aujourd’hui','Les plaques bougent toujours, à peu près à la vitesse où poussent les ongles. L’Atlantique s’élargit d’environ 2 cm par an.',[20,10]]];
  const PER=[[485.4,'Cambrien'],[443.8,'Ordovicien'],[419.2,'Silurien'],[358.9,'Dévonien'],[298.9,'Carbonifère'],[251.9,'Permien'],[201.4,'Trias'],[145,'Jurassique'],[66,'Crétacé'],[23,'Paléogène'],[2.6,'Néogène'],[-1,'Quaternaire']];
  // noms : nom, latitude et longitude d'aujourd'hui, de, à (millions d'années), mer
  const NOMS=[['Amérique du Nord',45,-100,540,0],['Amérique du Sud',-12,-56,540,0],['Afrique',8,20,540,0],['Europe',52,22,540,0],['Sibérie',63,105,540,0],['Inde',22,79,540,0],['Australie',-25,134,540,0],['Antarctique',-80,60,540,0],['Chine du Sud',27,112,540,30],['Arabie',23,46,540,0],['Groenland',73,-40,540,0]];
  const GRANDS=[['GONDWANA',-12,24,540,325],['PANGÉE',12,-12,322,195],['LAURASIA',55,30,180,95],['GONDWANA',-25,20,190,130]];
  const o={on:false}; let G,H,P=null,PL,D=null,rot,pr=null,plq,lg,lgN=0,RT,rq,MO; // données
  let age=0,va=0,but=null,joue=false,sens=-1,vit=0,cam,vx=0,vy=0,vol=null,W=1,Ht=1,foc=1,cx=0,cy=0,bas=null,sale=true,rep=0,k=1,lent=0,vite=0,pays=true,ville=null,mom=-1,suivi=null,pr1=0,ferme=false,etat='';
  const T=new Map(),B=new Map(),EC=new Set(); let enc=0; // textures, fichiers, en cours
  const nom=(t,i)=>'an/'+t+String(Math.round(D.a[i])).padStart(3,'0')+'.webp';
  const idx=a=>{ let i=0; while(i<D.a.length-1&&D.a[i+1]<=a+1e-6)i++; return i; };
  const quat=(p,a)=>{ const i=idx(a),j=Math.min(i+1,D.a.length-1),n=D.n,f=j>i?(a-D.a[i])/(D.a[j]-D.a[i]):0,x=(i*n+p)*4,y=(j*n+p)*4; let q=[0,1,2,3].map(c=>rot[x+c]); if(!q.some(v=>v))return null; if(f>0){const r=[0,1,2,3].map(c=>rot[y+c]);if(!r.some(v=>v))return null;q=q.map((v,c)=>v+(r[c]-v)*f);} const l=Math.hypot(...q); return q.map(v=>v/l); };
  const vec=(la,lo)=>{const c=Math.cos(la*RD);return [c*Math.cos(lo*RD),c*Math.sin(lo*RD),Math.sin(la*RD)];}, tour=(q,p)=>{const c=[2*(q[1]*p[2]-q[2]*p[1]),2*(q[2]*p[0]-q[0]*p[2]),2*(q[0]*p[1]-q[1]*p[0])];return [p[0]+q[3]*c[0]+q[1]*c[2]-q[2]*c[1],p[1]+q[3]*c[1]+q[2]*c[0]-q[0]*c[2],p[2]+q[3]*c[2]+q[0]*c[1]-q[1]*c[0]];};
  // où se trouvait, à l'âge a, un point d'aujourd'hui ; null si ce morceau de croûte n'existait pas encore
  const ou=(la,lo,a)=>{ const x=cl(Math.floor((lo+180)*2),0,719),y=cl(Math.floor((90-la)*2),0,359),e=(y*720+x)*4; if(plq[e+1]*4+4<a)return null; const q=quat(plq[e],a); return q&&tour(q,vec(la,lo)); };
  const ll=v=>[Math.asin(cl(v[2],-1,1))/RD,Math.atan2(v[1],v[0])/RD];
  const octets=async(u)=>{ const im=await DOUX.img(u); const r=await DOUX.pixels(im,im.width,im.height); const s=[im.width,im.height]; DOUX.ferme(im); return [r,...s]; };
  const pret=()=>pr||(pr=(async()=>{ D=await fetch('an/index.json').then(r=>{if(!r.ok)throw 0;return r.json();}); const [a,b,m,p]=await Promise.all([fetch('an/rot.bin').then(r=>r.arrayBuffer()),fetch('an/lignes.bin').then(r=>r.arrayBuffer()),octets('an/mouv.webp'),octets('an/plaque.webp')]); rot=new Int16Array(a); plq=p[0];
    P=await DOUX.prog(G,VS_GLOBE,FS_ANCIEN); PL=await DOUX.prog(G,VS_ANCL,FS_ANCL);
    MO=G.createTexture(); G.activeTexture(G.TEXTURE11); G.bindTexture(G.TEXTURE_2D,null); G.bindTexture(G.TEXTURE_2D_ARRAY,MO); G.pixelStorei(G.UNPACK_ALIGNMENT,1); G.texStorage3D(G.TEXTURE_2D_ARRAY,1,G.RGBA8,128,64,m[2]/64); G.texSubImage3D(G.TEXTURE_2D_ARRAY,0,0,0,0,128,64,m[2]/64,G.RGBA,G.UNSIGNED_BYTE,m[0]); for(const [q,v] of [[G.TEXTURE_MIN_FILTER,G.LINEAR],[G.TEXTURE_MAG_FILTER,G.LINEAR],[G.TEXTURE_WRAP_S,G.REPEAT],[G.TEXTURE_WRAP_T,G.CLAMP_TO_EDGE]])G.texParameteri(G.TEXTURE_2D_ARRAY,q,v); G.bindTexture(G.TEXTURE_2D_ARRAY,null);
    RT=G.createTexture(); G.bindTexture(G.TEXTURE_2D,RT); G.texStorage2D(G.TEXTURE_2D,1,G.RGBA32F,D.n,1); G.texParameteri(G.TEXTURE_2D,G.TEXTURE_MIN_FILTER,G.NEAREST); G.texParameteri(G.TEXTURE_2D,G.TEXTURE_MAG_FILTER,G.NEAREST); G.bindTexture(G.TEXTURE_2D,null); rq=new Float32Array(D.n*4);
    lg=G.createVertexArray(); G.bindVertexArray(lg); G.bindBuffer(G.ARRAY_BUFFER,G.createBuffer()); G.bufferData(G.ARRAY_BUFFER,b,G.STATIC_DRAW); G.enableVertexAttribArray(0); G.vertexAttribPointer(0,4,G.SHORT,false,0,0); G.bindVertexArray(null); lgN=b.byteLength/8; })().catch(e=>{pr=null;throw e;}));
  // cartes : fichiers gardés en mémoire, huit petites textures et deux grandes au plus
  const fichier=(t,i)=>{ const u=nom(t,i); if(!B.has(u))B.set(u,fetch(u).then(r=>{if(!r.ok)throw 0;return r.blob();}).catch(e=>{B.delete(u);throw e;})); if(t==='h'&&B.size>130)for(const c of B.keys())if(c[3]==='h'&&c!==u){B.delete(c);break;} return B.get(u); };
  const charge=async(t,i)=>{ const c=t+i; if(T.has(c)||EC.has(c)||enc>=2)return; EC.add(c);enc++; let rate=false; try{ const b=await createImageBitmap(await fichier(t,i)); if(!o.on)return; const x=await DOUX.tex(G,b,b.width,b.height,[G.RGBA8,G.RGBA,G.UNSIGNED_BYTE],true,8); b.close(); G.activeTexture(G.TEXTURE11);G.bindTexture(G.TEXTURE_2D,x);G.texParameteri(G.TEXTURE_2D,G.TEXTURE_WRAP_S,G.REPEAT);G.bindTexture(G.TEXTURE_2D,null); if(!o.on){G.deleteTexture(x);return;} T.set(c,x); sale=true; if(t==='s'){ if(pr1>3){etat='';ui();} pr1=0; }
      const L=[...T.keys()].filter(q=>q[0]===t),n=t==='h'?2:8,z=idx(va); if(L.length>n){ L.sort((p,q)=>Math.abs(q.slice(1)-z)-Math.abs(p.slice(1)-z)); for(const q of L.slice(0,L.length-n)){if(q===c)continue;G.deleteTexture(T.get(q));T.delete(q);} } }catch(e){ rate=true; if(t==='s'&&++pr1>3){etat='Carte indisponible. Vérifiez la connexion.';ui();} }finally{ enc--; rate?setTimeout(()=>EC.delete(c),t==='h'?6000:1200):EC.delete(c); } };
  const taille=()=>{ W=innerWidth;Ht=innerHeight;foc=Math.max(Ht,W)*1.15; const b=$('anB').offsetHeight||200,h=Ht-b-70; cx=W/2; cy=70+h/2; o.hm=cl(Math.sqrt(1+(foc/Math.max(110,Math.min(W*.47,h*.52)))**2)-1,1.2,9); if(cam&&!cam.z)cam.h=o.hm; sale=true; };
  const vue=()=>{ const p=vec(cam.la,cam.lo),a=cam.lo*RD,b=cam.la*RD; bas={ro:p.map(x=>x*(1+cam.h)),R:[-Math.sin(a),Math.cos(a),0],U:[-Math.sin(b)*Math.cos(a),-Math.sin(b)*Math.sin(a),Math.cos(b)],F:p.map(x=>-x)}; };
  const proj=(p,r=1)=>{ const d=p.map((x,i)=>x*r-bas.ro[i]),z=dot3(d,bas.F); if(dot3(p,bas.ro)<1.02)return null; return [cx+dot3(d,bas.R)/z*foc,cy-dot3(d,bas.U)/z*foc]; };
  const va3=(la,lo,h)=>{ vol={t:0,a:{...cam},la:cl(la,-82,82),d:((lo-cam.lo+540)%360)-180,h:h||cam.h}; vx=vy=0; };
  const regarde=(p,a)=>{ const q=ou(p[0],p[1],a); if(q){const [la,lo]=ll(q);va3(la*.8,lo);} };
  const per=a=>PER.find(p=>a>p[0])[1], an=a=>a<1?'Aujourd’hui':'Il y a '+Math.round(a)+' millions d’années';
  const temp=a=>{ const i=idx(a),j=Math.min(i+1,D.a.length-1),f=j>i?(a-D.a[i])/(D.a[j]-D.a[i]):0; return D.t[i]+(D.t[j]-D.t[i])*f; };
  function ui(){ if(!D)return; $('anA').textContent=an(age); const m=M.reduce((b,x)=>age<=x[0]+2.5&&(b===null||x[0]<b[0])?x:b,null)||M[0]; $('anP').textContent=per(age)+' · '+Math.round(temp(age))+' °C'+(age>=1?' ('+Math.round(D.t[0])+' °C aujourd’hui)':' en moyenne');
    const pres=Math.abs(m[0]-age)<=4; if($('anH').textContent!==m[1]){$('anH').textContent=m[1];$('anX').textContent=m[2];} $('anM').classList.toggle('loin',!pres&&!joue); $('anR').value=540-age; $('anR').setAttribute('aria-valuetext',an(age)); $('anR').style.setProperty('--v',(540-age)/540);
    $('anJ').innerHTML=joue?'<svg viewBox="0 0 24 24"><path d="M8 5v14M16 5v14" stroke-width="3"/></svg>':'<svg viewBox="0 0 24 24"><path d="M8 5l11 7-11 7z" fill="currentColor"/></svg>'; $('anJ').setAttribute('aria-label',joue?'Pause':'Lecture'); $('anG').disabled=age>=539.5; $('anD').disabled=age<=.5;
    $('anV').textContent=ville?ville.n:'Ma ville'; $('anE').textContent=etat; }
  const stop=()=>{ joue=false; but=null; };
  function aller(a,p,v){ stop(); but=a; vit=v||cl(Math.abs(a-age)/1.6,14,150); if(p)regarde(p,a); ui(); }
  const saut=d=>{ BRUIT.jouer('ouvre'); const L=M.map(m=>m[0]); const a=d<0?[...L].reverse().find(x=>x>age+1.5):L.find(x=>x<age-1.5); if(a===undefined)return; aller(a,M.find(m=>m[0]===a)[3]); };
  function lecture(){ if(joue){stop();rep=0;}else{ but=null; if(age<=.5){age=540;va=540;} joue=true; vit=9; } ui(); }
  o.tick=(dt,ts)=>{ if(!o.on||!P)return;
    // le temps avance seulement si les cartes suivent
    const i=idx(va),i2=Math.min(i+1,D.a.length-1),dir=joue?-1:but!==null?Math.sign(but-age):Math.sign(age-va);
    if(joue){ const n=Math.max(0,age-vit*dt/1000); if(Math.abs(va-age)<1.5)age=n; if(age<=0){joue=false;} ui(); }
    else if(but!==null){ const s=vit*dt/1000; if(Math.abs(va-age)<4||Math.abs(but-age)>40){ if(Math.abs(but-age)<=s){age=but;but=null;}else age+=Math.sign(but-age)*s; ui(); } }
    const n1=D.a.length-1,z=idx(age),z2=Math.abs(age-D.a[z])<1e-3?z:Math.min(z+1,n1),loin=Math.abs(z-i)>3;
    if(loin){ if(T.has('s'+z)&&T.has('s'+z2)){va=age;sale=true;} else {charge('s',z);charge('s',z2);} } // curseur parti loin : l'époque visée d'abord
    else { if(va!==age){ const a=va+cl(age-va,-dt*.2,dt*.2),x=idx(a),y=Math.min(x+1,n1),net=Math.abs(a-D.a[x])<1e-3; if(T.has('s'+x)&&(net||T.has('s'+y))){va=a;sale=true;} else {charge('s',x);if(!net)charge('s',y);} }
      if(dir)for(let n=1;n<4;n++)charge('s',cl(i+dir*n,0,n1)); else {charge('s',i);if(i2!==i)charge('s',i2);} }
    // au repos : on se cale sur la carte la plus proche, puis la version détaillée la remplace
    const bouge=joue||but!==null||va!==age||vol||pt.size||Math.hypot(vx,vy)>.01||tire; if(bouge)rep=0; else { rep+=dt; if(rep>350){ const c=D.a.reduce((b,x)=>Math.abs(x-age)<Math.abs(b-age)?x:b); if(Math.abs(c-age)>1e-3){but=c;vit=14;} else if(rep>600)charge('h',idx(c)); } }
    if(vol){ vol.t+=dt; const f=Math.min(1,vol.t/1400),e=f<.5?4*f*f*f:1-Math.pow(-2*f+2,3)/2; cam.la=vol.a.la+(vol.la-vol.a.la)*e; cam.lo=vol.a.lo+vol.d*e; cam.h=vol.a.h+(vol.h-vol.a.h)*e; if(f===1)vol=null; sale=true; }
    else if(!pt.size&&Math.hypot(vx,vy)>.002){ cam.lo+=vx*dt;cam.la=cl(cam.la+vy*dt,-88,88);const f=Math.exp(-dt/380);vx*=f;vy*=f;sale=true; }
    else if(joue&&!pt.size&&!matchMedia('(prefers-reduced-motion:reduce)').matches){ cam.lo-=dt*.0022; sale=true; }
    // finesse pendant le mouvement
    const mv=bouge||joue; if(mv&&dt>0){ if(dt>27)lent++; else if(dt<19)vite++; if(lent+vite>=20){ if(lent>9)k=Math.max(.5,k*.86); else if(!lent)k=Math.min(1,k*1.08); lent=vite=0; } }
    const kk=mv?k:1; if(kk!==o.k){o.k=kk;sale=true;} if(sale||H.sale()){sale=false;dessine();} };
  function dessine(){ vue(); const cv=G.canvas,s=cv.width/W*o.k,i=idx(va),j=Math.min(i+1,D.a.length-1),net=Math.abs(va-D.a[i])<1e-3,hd=net&&T.get('h'+i),a=hd||T.get('s'+i); if(!a)return; const b=net?a:T.get('s'+j)||a;
    H.cible(); G.viewport(0,0,Math.ceil(cv.width*o.k),Math.ceil(cv.height*o.k)); G.disable(G.BLEND); G.useProgram(P.p); const u=P.u,cu=x=>{G.uniform3fv(x.ro,bas.ro);G.uniform3fv(x.cR,bas.R);G.uniform3fv(x.cU,bas.U);G.uniform3fv(x.cF,bas.F);G.uniform2f(x.ctr,cx*s,(Ht-cy)*s);G.uniform1f(x.foc,foc*s);}; cu(u);
    const L=bas.F.map((x,q)=>-x*.80-bas.R[q]*.42+bas.U[q]*.42),l=Math.hypot(...L); G.uniform3fv(u.sun,L.map(x=>x/l)); G.uniform1f(u.gmst,cam.lo*RD*.15); G.uniform1f(u.fr,net?0:(va-D.a[i])/(D.a[j]-D.a[i])); G.uniform1f(u.mm,D.m); G.uniform1f(u.ia,Math.min(i,D.a.length-2));
    [[u.A,a,9],[u.B,b,10]].forEach(([x,t,n])=>{G.uniform1i(x,n);G.activeTexture(G.TEXTURE0+n);G.bindTexture(G.TEXTURE_2D,t);}); G.uniform1i(u.mo,11);G.activeTexture(G.TEXTURE11);G.bindTexture(G.TEXTURE_2D,null);G.bindTexture(G.TEXTURE_2D_ARRAY,MO); H.tri(); G.bindTexture(G.TEXTURE_2D_ARRAY,null);
    if(pays){ for(let p=0;p<D.n;p++){const q=quat(p,va);rq.set(q||[0,0,0,0],p*4);} G.bindTexture(G.TEXTURE_2D,RT);G.texSubImage2D(G.TEXTURE_2D,0,0,0,D.n,1,G.RGBA,G.FLOAT,rq); G.useProgram(PL.p);cu(PL.u);G.uniform2f(PL.u.res,Math.ceil(cv.width*o.k),Math.ceil(cv.height*o.k));G.uniform1f(PL.u.age,va);G.uniform1f(PL.u.al,o.k*o.k);G.uniform1i(PL.u.R,11);G.enable(G.BLEND);G.blendFunc(G.ONE,G.ONE);G.bindVertexArray(lg);G.drawArrays(G.LINES,0,lgN);G.bindVertexArray(null);G.disable(G.BLEND);G.bindTexture(G.TEXTURE_2D,null); }
    H.montre(o.k); noms(); }
  function noms(){ const [x,dp]=H.toile(); x.setTransform(dp,0,0,dp,0,0);x.clearRect(0,0,W,Ht);x.textAlign='center';x.textBaseline='middle';x.lineJoin='round'; const bo=[]; const haut=74,basP=Ht-$('anB').offsetHeight;
    const ecrit=(t,p,taille,al,g,dy=0)=>{ const s=p&&proj(p); if(!s)return; const vis=cl((dot3(p,bas.ro)-1.02)/.35,0,1)*al; x.font=(g?'600 ':'500 ')+taille+'px Barlow,sans-serif'; x.letterSpacing=g?'3px':'0px'; const w=x.measureText(t).width/2+5,y=s[1]+dy; if(y<haut||y>basP||s[0]-w<2||s[0]+w>W-2||bo.some(b=>Math.abs(b[0]-s[0])<b[2]+w&&Math.abs(b[1]-y)<b[3]+taille*.62)){x.letterSpacing='0px';return;} bo.push([s[0],y,w,taille*.62]); x.globalAlpha=vis; x.strokeStyle='#060a12c0';x.lineWidth=4;x.strokeText(t,s[0],y);x.fillStyle=g?'#ffe3b8':'#f4f1ea';x.fillText(t,s[0],y);x.globalAlpha=1;x.letterSpacing='0px'; };
    if(ville){ const p=ou(ville.la,ville.lo,va),s=p&&proj(p); if(s&&s[1]<basP){ x.beginPath();x.arc(s[0],s[1],6,0,7);x.fillStyle='#ffd08a';x.fill();x.lineWidth=2.5;x.strokeStyle='#10141c';x.stroke(); ecrit(ville.n,p,15,1,false,-19); } }
    for(const [n,la,lo,a,b] of GRANDS){ const f=cl((a-va)/8,0,1)*cl((va-b)/8,0,1); if(f>0)ecrit(n,ou(la,lo,va),17,f,true); }
    if(pays)for(const [n,la,lo,a,b] of NOMS)if(va<=a&&va>=b)ecrit(n,ou(la,lo,va),13,.9,false); }
  // gestes
  const pt=new Map(); let ec0=0,tire=false,t0=0,tapT=0,bougeT=0;
  const tourne=(dx,dy)=>{ const f=cam.h/foc/RD*(1+cam.h*.12); cam.lo-=dx*f/Math.max(.25,Math.cos(cam.la*RD)); cam.la=cl(cam.la+dy*f,-88,88); return f; };
  const zoom=(f)=>{ cam.h=cl(cam.h*f,.42,o.hm*1.35); cam.z=true; vol=null; sale=true; rep=0; };
  o.zoom=zoom;
  function gestes(){ const c=$('anC');
    c.addEventListener('pointerdown',e=>{c.setPointerCapture(e.pointerId);pt.set(e.pointerId,[e.clientX,e.clientY]);vx=vy=0;vol=null;t0=e.timeStamp;bougeT=0;if(pt.size===2){const [a,b]=[...pt.values()];ec0=Math.hypot(a[0]-b[0],a[1]-b[1]);}});
    c.addEventListener('pointermove',e=>{const p=pt.get(e.pointerId);if(!p)return;const dx=e.clientX-p[0],dy=e.clientY-p[1];p[0]=e.clientX;p[1]=e.clientY;bougeT+=Math.hypot(dx,dy);const n=pt.size,f=tourne(dx/n,dy/n);if(n===2){const [a,b]=[...pt.values()],d=Math.hypot(a[0]-b[0],a[1]-b[1]);if(ec0)zoom(ec0/d);ec0=d;}else{const d=Math.max(8,e.timeStamp-t0);t0=e.timeStamp;vx=vx*.6-.4*dx*f/d/Math.max(.25,Math.cos(cam.la*RD));vy=vy*.6+.4*dy*f/d;}sale=true;});
    const fin=e=>{if(!pt.delete(e.pointerId))return;ec0=0;if(e.timeStamp-t0>90||pt.size)vx=vy=0; if(e.type==='pointerup'&&bougeT<8&&!pt.size){if(e.timeStamp-tapT<300){vue();va3(cam.la,cam.lo,Math.max(.42,cam.h*.55));cam.z=true;tapT=0;}else tapT=e.timeStamp;}};
    c.addEventListener('pointerup',fin);c.addEventListener('pointercancel',fin);
    c.addEventListener('wheel',e=>{e.preventDefault();zoom(Math.exp(cl(e.deltaY*(e.deltaMode?20:1),-200,200)*.0012));},{passive:false});
    const r=$('anR'); r.addEventListener('input',()=>{joue=false;but=null;vol=null;age=540-r.value;rep=0;ui();}); r.addEventListener('pointerdown',()=>tire=true); for(const t of ['pointerup','pointercancel','change'])r.addEventListener(t,()=>{tire=false;rep=0;});
    $('anJ').onclick=()=>{BRUIT.jouer('ouvre');lecture();}; $('anG').onclick=()=>saut(-1); $('anD').onclick=()=>saut(1); $('anF').onclick=()=>o.ferme();
    $('anL').onclick=e=>{pays=!pays;$('anL').setAttribute('aria-pressed',pays);sale=true;}; $('anV').onclick=()=>{ville=H.ville();ui();if(ville){const q=ou(ville.la,ville.lo,age);if(q){const [la,lo]=ll(q);va3(la*.85,lo);}else etat=ville.n+' n’existait pas encore : ce morceau de croûte est plus jeune.';ui();setTimeout(()=>{etat='';ui();},4500);}};
    $('anS').onclick=()=>H.partage(); $('anT').innerHTML=M.map(m=>'<i style="left:'+(540-m[0])/5.4+'%"></i>').join('');
    addEventListener('resize',()=>{if(o.on)taille();});
    addEventListener('keydown',e=>{ if(!o.on||document.querySelector('.dlg:not([hidden])'))return; const a={Escape:()=>o.ferme(),' ':()=>e.target.tagName==='BUTTON'?0:lecture(),ArrowLeft:()=>saut(-1),ArrowRight:()=>saut(1),'+':()=>zoom(.8),'-':()=>zoom(1.25)}[e.key]; if(!a||e.target===r&&e.key!=='Escape')return; if(e.key===' '&&e.target.tagName==='BUTTON')return; e.stopImmediatePropagation();e.preventDefault();a(); },true); }
  o.init=(gl,h)=>{ G=gl;H=h; };
  let nee=false;
  o.ouvre=async(a,v)=>{ if(o.on)return; o.on=true; if(!nee){nee=true;gestes();} document.body.classList.add('anc'); $('an').hidden=false; $('an').classList.add('vide'); $('anE').textContent='Chargement des cartes…'; etat='Chargement des cartes…'; age=va=0; joue=false; but=null; o.k=1; k=.85; ville=H.ville(); const c=H.cam(); cam={la:cl(c.la,-60,60),lo:c.lo,h:c.h}; $('an').focus(); $('anM').style.visibility='hidden';
    try{ await pret(); if(a)age=va=cl(a,0,540); const i=idx(va); await charge('s',i); if(!T.has('s'+i))throw 0; }catch(e){ if(o.on){etat='Les cartes anciennes ne se chargent pas. Vérifiez la connexion.';$('anE').textContent=etat;} P=null;pr=null; return; }
    if(!o.on)return; etat=''; $('an').classList.remove('vide'); $('anM').style.visibility=''; ui(); taille(); cam.z=false; va3(v?v[0]:cam.la*.5,v?v[1]:cam.lo,o.hm); sale=true; o.vu=true; document.body.classList.add('ancv');
    if(!a)setTimeout(()=>{if(o.on&&!joue&&but===null&&age===0&&!pt.size)aller(250,[15,10],40);},900);
    // toutes les petites cartes en réserve, une à une, sans gêner l'affichage
    for(let q=0;q<D.a.length&&o.on;q++){ const c=navigator.connection; if(c&&c.saveData)break; await fichier('s',q).catch(()=>{}); await new Promise(r=>setTimeout(r,60)); } };
  o.ferme=()=>{ if(!o.on)return; o.on=false; stop(); pt.clear(); document.body.classList.remove('anc','ancv'); $('an').hidden=true; for(const t of T.values())G.deleteTexture(t); T.clear(); o.vu=false; H.fini(); };
  Object.defineProperties(o,{age:{get:()=>Math.round(age)},cam:{get:()=>cam},pret:{get:()=>!!P&&T.size>0},va:{get:()=>va},hd:{get:()=>D&&T.has('h'+idx(va))}}); o.ou=(a,b,c)=>{const q=D&&ou(a,b,c);return q&&ll(q);}; o.titre=()=>[an(age),per(age)+' · La Terre ancienne'];
  return o; })();
