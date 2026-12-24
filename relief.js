// Lieux en 3D : relief Copernicus GLO-30 (30 m) et images Sentinel-2 (10 m), sans exagération.
// Ombres et lumière ambiante sont calculées à l'avance pour un soleil bas ; le grain le plus fin (moins de 10 m) est synthétique.
// Fichiers p/<clé>-relief.png, -large.jpg, -coeur.jpg, -ombres.jpg ; réglages dans lieux3d.js.
const RELIEF=(()=>{
  const G=1344,M=641,R=Math.PI/180;
  let D=null,LA,LO,SX,SY,CO,PK,LG,H,EN,tH,tC,tK,tN,sc=1,ok=false;
  // maillage resserré au centre (une maille ≈ 28 m autour de l'Everest)
  const VS=`#version 300 es
precision highp float; precision highp sampler2D; uniform sampler2D h; uniform mat4 m; uniform vec2 S; uniform vec4 Q; uniform int ng,nt; uniform ivec4 T[100]; out vec3 p; out vec2 uv,nu;
vec2 w(vec2 t){ t=t*2.-1.; return (t*.42+t*t*t*.58)*.5+.5; }
void main(){ int n=ng; ivec2 i=ivec2(gl_VertexID%n,gl_VertexID/n); if(nt>0){ int k=T[gl_InstanceID>>2][gl_InstanceID&3]; i=ivec2(gl_VertexID%33,gl_VertexID/33)+32*ivec2(k%nt,k/nt); } vec2 t=vec2(i)/float(n-1); uv=Q.w>0.?Q.xy+(t*2.-1.)*Q.z:w(t); nu=Q.w>0.?t:uv; int hm=textureSize(h,0).x-1; vec2 g=nu*float(hm); ivec2 a=ivec2(g),b=min(a+1,ivec2(hm)); vec2 f=g-vec2(a);
  float z=mix(mix(texelFetch(h,a,0).r,texelFetch(h,ivec2(b.x,a.y),0).r,f.x),mix(texelFetch(h,ivec2(a.x,b.y),0).r,texelFetch(h,b,0).r,f.x),f.y); p=vec3((uv.x-.5)*S.x,(.5-uv.y)*S.y,z); gl_Position=m*vec4(p,1.); }`;
  const SKY=`uniform float nuit; vec3 sky(vec3 d){ float z=max(d.z,0.); vec3 c=mix(vec3(.50,.60,.74),vec3(.055,.15,.40),pow(clamp(z*1.35+.02,0.,1.),.55)); float s=max(dot(d,L),0.); return mix(c+vec3(1.,.72,.42)*(pow(s,6.)*.10+pow(s,60.)*.25),mix(vec3(.075,.062,.075),vec3(.008,.013,.032),pow(clamp(z*1.6+.02,0.,1.),.5)),nuit); }
vec3 ton(vec3 k){ k*=.86; k=(k*(2.51*k+.03))/(k*(2.43*k+.59)+.14); return pow(clamp(k,0.,1.),vec3(1./2.2)); }`;
  const MAT=`precision highp sampler2DArray; uniform sampler2DArray mA,mB;
float hs(ivec3 i){ uint q=uint(i.x*1597334677)^uint(i.y*-1052720019)^uint(i.z*-480486093); q=(q^(q>>15))*1597334677u; return float(q>>8)/16777216.; }
// bruit de valeur et sa pente
vec4 nd(vec3 x){ vec3 f=floor(x),w=x-f; ivec3 i=ivec3(f); vec3 u=w*w*w*(w*(w*6.-15.)+10.),du=30.*w*w*(w*(w-2.)+1.);
  float a=hs(i),b=hs(i+ivec3(1,0,0)),c0=hs(i+ivec3(0,1,0)),d=hs(i+ivec3(1,1,0)),e0=hs(i+ivec3(0,0,1)),f0=hs(i+ivec3(1,0,1)),g=hs(i+ivec3(0,1,1)),h=hs(i+ivec3(1,1,1));
  float k1=b-a,k2=c0-a,k3=e0-a,k4=a-b-c0+d,k5=a-c0-e0+g,k6=a-b-e0+f0,k7=-a+b+c0-d+e0-f0-g+h;
  return vec4(du*(vec3(k1,k2,k3)+u.yzx*vec3(k4,k5,k6)+u.zxy*vec3(k6,k4,k5)+k7*u.yzx*u.zxy),a+k1*u.x+k2*u.y+k3*u.z+k4*u.x*u.y+k5*u.y*u.z+k6*u.z*u.x+k7*u.x*u.y*u.z); }
// matières photographiées (Poly Haven) : 0 neige, 1 roche fissurée, 2 strates, 3 éboulis, 4 prairie, 5 forêt ; aux = écart à la teinte moyenne, bn = pente et hauteur
void prend(vec2 u,vec2 gx,vec2 gy,float i,out vec3 al,out vec3 bn){ vec3 q=textureGrad(mA,vec3(u,i),gx,gy).rgb*2.; al=q*q; q=textureGrad(mB,vec3(u,i),gx,gy).rgb; bn=vec3(q.xy*2.-1.,q.z); }
// sol : projeté du dessus ; paroi : projetée de face, sur les deux côtés
void matiere(vec3 X,vec3 GX,vec3 GY,vec3 N,float k,float i,out vec3 al,out vec3 dn,out float h){ vec3 b; if(i<.5||i>2.5){ float an=k*1.7+i; mat2 R=mat2(cos(an),sin(an),-sin(an),cos(an)); prend(R*X.xy*k,R*GX.xy*k,R*GY.xy*k,i,al,b); dn=vec3(b.xy*R,0.); h=b.z; }
  else { vec2 w=abs(N.xy)+1e-3; w*=w; w*=w; w/=w.x+w.y; w=max(w-.22,0.); w/=w.x+w.y; vec3 a2,b2; al=vec3(0.);dn=vec3(0.);h=0.; if(w.x>0.){prend(X.yz*k,GX.yz*k,GY.yz*k,i,a2,b2);al+=a2*w.x;dn+=vec3(0.,b2.xy)*w.x;h+=b2.z*w.x;} if(w.y>0.){prend(X.xz*k+.37,GX.xz*k,GY.xz*k,i,a2,b2);al+=a2*w.y;dn+=vec3(b2.x,0.,b2.y)*w.y;h+=b2.z*w.y;} } }`;
  const FS=`#version 300 es
precision highp float; in vec3 p; in vec2 uv,nu; out vec4 o; uniform sampler2D c,n,k; uniform vec4 Q; uniform vec3 e,L; uniform vec4 C; uniform float far,px,zf,mt,fal,oc,nv; uniform vec3 ec,rc;
${SKY}
${MAT}
void main(){ if(Q.w<0.&&max(abs(uv.x-Q.x),abs(uv.y-Q.y))<Q.z)discard; vec4 q=texture(n,nu); vec2 s=(q.xy*2.-1.)*1.004; vec3 N=vec3(s,sqrt(max(.02,1.-dot(s,s)))); vec3 v=p-e; float l=length(v); v/=l;
  vec2 t=(uv-C.xy)*C.zw,b=min(t,1.-t); float w=smoothstep(0.,.05,min(b.x,b.y)); if(Q.w>0.){t=nu;w=1.;} vec3 a=mix(texture(c,uv).rgb,texture(k,t).rgb,w); a*=a;
  float g=dot(a,vec3(.35,.45,.2)),sn=smoothstep(.28,.55,g),ve=smoothstep(.005,.03,a.g-max(a.r,a.b)*1.04),pl=smoothstep(.004,.02,length(s)),rk=(1.-sn)*(1.-.6*ve),st=smoothstep(.93,.62,N.z);
  // grain fin, effacé dès qu'il devient plus petit qu'un pixel ; bancs de roche presque horizontaux sur les parois
  float fp=l*px; vec3 dn=vec3(0.); float va=0.,am=1.,f=9.; for(int i=0;i<(mt>.5&&nv>-.5?0:7);i++){ float vis=1.-smoothstep(.22,.6,fp*f); if(vis<=0.)break; vec3 sc=vec3(f,f,f*1.35); vec4 r=nd(p*sc+float(i)*17.3); dn+=r.xyz*sc/f*am*vis; va+=(r.w-.5)*am*vis; am*=.72; f*=2.3; }
  float am2=pl*mix(.13,.5,rk)*(.35+.65*st); vec3 B=normalize(N-(dn-N*dot(dn,N))*am2); a*=1.+va*pl*mix(.07,.34,rk); float qa=q.b;
  if(mt>.5&&pl>.01){ vec3 GX=dFdx(p),GY=dFdy(p),mo=mix(texture(c,uv,2.6).rgb,texture(k,t,2.6).rgb,w); mo*=mo; float pa=1.-N.z;
    vec4 b1=nd(p*2.7),b2=nd(p*13.); float br=(b1.w-.5)*.6+(b2.w-.5)*.4; // irrégularités des limites
    float fr=smoothstep(.012,.045,mo.g-max(mo.r,mo.b)*1.04)*(1.-smoothstep(.05,.13,dot(mo,vec3(.35,.45,.2))+br*.05)); if(nv<-.5)fr=smoothstep(-.004,.012,mo.g-mo.r*1.04+br*.02)*(1.-smoothstep(.12,.2,mo.g)); float vg=ve*(1.-fr), pr=smoothstep(.13+br*.12,.30+br*.12,pa)*(nv<-.5?1.-fr:1.); // forêt, prairie, paroi
    vec3 D=vec3(1.),nn=vec3(0.); float hh=0.,hs_=0.,cs[3]=float[3](1.45,11.,78.),aS[3]=float[3](.95,.85,.8); float rd=smoothstep(.24,.44,pa+br*.10); float nei=smoothstep(.18,.40,g+br*.10-rd*.34)*step(.5,nv),pk=nv<-.5?pl*max(fr*smoothstep(.02,.06,pa)*(Q.w>0.?0.:1.)+(Q.w>0.?fr:0.),smoothstep(.10,.20,pa)):pl; // Rio : seulement les collines
    for(int j=0;j<int(oc);j++){ float K_=cs[j],vis=1.-smoothstep(.10,.30,fp*K_); if(vis<=0.)break; vec3 X=p+vec3(.137,.291,.071)*float(j);
      vec3 al=vec3(0.),d_=vec3(0.),x,y; float hz=0.,z,tot=0.,wn=nei,wp=(1.-nei)*pr,wf=(1.-nei)*(1.-pr)*fr,wv=(1.-nei)*(1.-pr)*vg,we_=max(0.,1.-wn-wp-wf-wv);
      if(wn>.18&&j==0){al+=vec3(wn);hz+=.5*wn;tot+=wn;} if(wn>.18&&j>0){matiere(X,GX,GY,N,K_*.8,0.,x,y,z);al+=mix(vec3(1.),x,j==0?.10:j==1?.16:.34)*wn;d_+=y*wn*(j==0?.05:j==1?.30:.65);hz+=mix(.5,z,j==0?.08:.24)*wn;tot+=wn;} if(wp>.18){matiere(X,GX,GY,N,K_,fal,x,y,z);if(rc.x>0.)x=mix(vec3(dot(x,vec3(.35,.45,.2))),x,.3);al+=x*wp;d_+=y*wp*1.25;hz+=z*wp;tot+=wp;}
      if(wf>.03&&j>0){matiere(X,GX,GY,N,K_,5.,x,y,z);al+=x*wf;d_+=y*wf;hz+=z*wf;tot+=wf;} if(wv>.18){matiere(X,GX,GY,N,K_*1.4,4.,x,y,z);al+=x*wv;d_+=y*wv;hz+=z*wv;tot+=wv;} if(we_>.18&&j==0){matiere(X,GX,GY,N,K_*2.2,4.,x,y,z);float lx=dot(x,vec3(.35,.45,.2));al+=vec3(mix(1.,lx,.6))*we_;d_+=y*we_*.6;hz+=z*we_;tot+=we_;} if(we_>.18&&j>0){matiere(X,GX,GY,N,K_*1.25,3.,x,y,z);al+=x*we_;d_+=y*we_;hz+=z*we_;tot+=we_;}
      if(tot>.01){ al/=tot;hz/=tot; D*=mix(vec3(1.),al,vis*aS[j]); nn+=d_/tot*vis*(j==0?.9:.75); hh+=(hz-.5)*vis; } }
    // la neige s'arrête net dans les creux, la roche ressort sur les bosses
    float n2=smoothstep(.20,.33,g+br*.10-rd*.30-hh*mix(.05,.30,pr))*step(.5,nv); float ra=smoothstep(.006,.030,fp);
    float lm=dot(mo,vec3(.35,.45,.2)); vec3 so=mix(mo,rc*mix(.8,1.25,smoothstep(.2,.7,b1.w)),(nv<-.5?1.:smoothstep(.10,.26,lm))*step(.001,rc.x));  so=mix(so,nv<-.5?mix(vec3(.034,.060,.017),vec3(.062,.088,.026),smoothstep(.3,.75,b1.w*.5+b2.w*.5)):vec3(.028,.050,.017)*.6+mo*.45,fr); so=mix(so,vec3(dot(so,vec3(.35,.45,.2)))*vec3(1.04,1.,.95),.25*(1.-vg)*(1.-fr)); vec3 ne=mix(vec3(.70,.755,.83),mo/max(.2,dot(mo,vec3(.35,.45,.2)))*.74,.3);
    vec3 ba=mix(so,ne,n2); ba=mix(ba,a,mix(.15,.6,ra)*(1.-rd*.8)*(nv<-.5?0.:1.)); vec3 A=ba*mix(D,vec3(1.)+(D-1.)*.5,n2); a=mix(a,A,pk);
     { vec4 v=nd(vec3(p.x*.8+p.y*.6,(p.y*.8-p.x*.6)*.28,p.z)*46.); nn+=vec3(v.x*.8,v.x*.6,0.)*.075*n2*(1.-smoothstep(.10,.32,fp*46.)); } // vagues de vent
    B=normalize(mix(B,N,pk)+(nn-N*dot(nn,N))*pk); q.b=mix(q.b,q.b*clamp(.86+hh*.42,.45,1.12),pk); sn=mix(sn,n2,pk); }
  float sh=q.a,d=max(dot(B,L),0.)*sh*mix(1.,smoothstep(-.02,.10,dot(N,L)),mt),bo=max(dot(N,vec3(-L.xy,L.z)*vec3(1.,1.,.4)),0.);
  vec3 K=a*(vec3(1.,.78,.54)*2.05*d+vec3(.40,.56,.90)*q.b*q.b*(.40+.24*B.z)+vec3(.9,.75,.6)*bo*.10*q.b);
  K+=sn*sh*vec3(1.,.84,.62)*pow(max(dot(B,normalize(L-v)),0.),28.)*.12;
  K+=(1.-pl)*(1.-smoothstep(.05,.12,g))*sky(reflect(v,vec3(0.,0.,1.)))*pow(1.-max(-v.z,0.),4.)*.55; // eau
  float we=ec.z>0.?(1.-pl)*(1.-smoothstep(.0004,.0012,p.z))*(1.-smoothstep(.10,.2,g)):0.; if(we>0.){ vec3 r=reflect(v,vec3(0.,0.,1.)); float F=.03+.97*pow(1.-max(-v.z,0.),5.); K=mix(K,ec*(vec3(1.,.80,.57)*2.05*L.z+vec3(.42,.57,.88)*.66)*(1.-F)+sky(r)*F*.85+vec3(1.,.8,.55)*pow(max(dot(r,L),0.),60.)*.35,we); }
  K=mix(K,a*(1.-we)*vec3(.05,.065,.11)*q.b+vec3(1.,.60,.28)*g*(1.-ve)*(1.-we)*(.10+.35*smoothstep(.45,.75,nd(p*vec3(19.,19.,1.)).w))+we*(vec3(.006,.009,.016)+sky(vec3(v.xy,abs(v.z)))*.3),nuit);
  float fog=1.-exp(-l*.0085-max(0.,zf-p.z)*l*.0012); fog=max(fog,smoothstep(far*.74,far,length(p.xy))); K=mix(K,sky(vec3(v.xy,max(v.z,0.))),fog); o=vec4(ton(K),1.); }`;
  // statue : sommets en cm autour de son pied
  const VC=`#version 300 es
layout(location=0) in vec3 a; layout(location=1) in vec3 b; layout(location=2) in vec3 c; uniform mat4 m; uniform vec3 O; out vec3 p,N,t,w; void main(){ w=a*.01; p=O+a*1e-5; N=b; t=c; gl_Position=m*vec4(p,1.); }`;
  const FC=`#version 300 es
precision highp float; in vec3 p,N,t,w; out vec4 o; uniform vec3 e,L;
${SKY}
float h3(vec3 q){ return fract(sin(dot(q,vec3(12.9898,78.233,37.719)))*43758.547); }
float vb(vec3 x){ vec3 i=floor(x),f=x-i; f=f*f*(3.-2.*f); vec2 u=vec2(0.,1.); return mix(mix(mix(h3(i),h3(i+u.yxx),f.x),mix(h3(i+u.xyx),h3(i+u.yyx),f.x),f.y),mix(mix(h3(i+u.xxy),h3(i+u.yxy),f.x),mix(h3(i+u.xyy),h3(i+u.yyy),f.x),f.y),f.z); }
void main(){ vec3 n=normalize(N),v=p-e; float l=length(v),mt=t.z*255.; v/=l; vec3 a=mt<.5?vec3(.40,.405,.36):mt<1.5?vec3(.20,.185,.17):vec3(.34,.32,.285);
  a*=1.+.16*(vb(vec3(w.xy*1.6,w.z*.35))-.5)+.10*(vb(w*5.)-.5); if(mt<.5)a*=mix(.45,1.,smoothstep(.2,.85,t.x));
  float d=max(dot(n,L),0.)*t.y,q=t.x; vec3 K=a*(vec3(1.,.78,.54)*2.05*d+vec3(.40,.56,.90)*q*q*(.40+.24*n.z)+vec3(.9,.8,.6)*q*(.10+.10*max(-n.z,0.)));
  K+=t.y*vec3(1.,.84,.62)*pow(max(dot(n,normalize(L-v)),0.),24.)*.05; K=mix(K,a*vec3(.9,.88,.75)*q*.8,nuit); K=mix(K,sky(vec3(v.xy,max(v.z,0.))),1.-exp(-l*.0085)); o=vec4(ton(K),1.); }`;
  const VK=`#version 300 es
out vec2 q; void main(){ vec2 a=vec2(float((gl_VertexID<<1)&2),float(gl_VertexID&2)); q=a*2.-1.; gl_Position=vec4(q,1.,1.); }`;
  const FK=`#version 300 es
precision highp float; in vec2 q; out vec4 o; uniform vec3 X,Y,F,L;
${SKY}
void main(){ o=vec4(ton(sky(normalize(F+X*q.x+Y*q.y))),1.); }`;
  let gl,prg,P,K,vao,ib,PC=null,ibs=null,ST=null,VI=null,nuit=0,nuC=0,nuT=0,F=null,cam={az:200,el:14,r:15,x:0,y:0,z:8},ofs=0;
  const xy=(la,lo)=>[((lo-LO[0])/(LO[1]-LO[0])-.5)*SX,(.5-(LA[1]-la)/(LA[1]-LA[0]))*SY], hAt=(x,y)=>{if(VI){const a=(x-VI.O[0])*1000,b=(y-VI.O[1])*1000;if(Math.max(Math.abs(a),Math.abs(b))<VI.c1*.98)return VI.sol(a,b)/1000;}const i=Math.min(G-1,Math.max(0,(x/SX+.5)*(G-1))),j=Math.min(G-1,Math.max(0,(.5-y/SY)*(G-1)));return H[(j|0)*G+(i|0)];};
  // enveloppe lissée du relief : la caméra s'y règle sans à-coups quand on tourne
  const Q=96; const env=(x,y)=>{ const u=Math.min(Q-1.001,Math.max(0,(x/SX+.5)*(Q-1))),v=Math.min(Q-1.001,Math.max(0,(.5-y/SY)*(Q-1))),i=u|0,j=v|0,f=u-i,g=v-j,k=j*Q+i; return (EN[k]*(1-f)+EN[k+1]*f)*(1-g)+(EN[k+Q]*(1-f)+EN[k+Q+1]*f)*g; };
  async function lisse(H){ let a=new Float32Array(Q*Q); for(let j=0;j<G;j++){if(DOUX.du())await DOUX.suite();for(let i=0;i<G;i++){const k=Math.round(j*(Q-1)/(G-1))*Q+Math.round(i*(Q-1)/(G-1));a[k]=Math.max(a[k],H[j*G+i]);}} for(let n=0;n<4;n++){const b=a.slice();for(let j=1;j<Q-1;j++)for(let i=1;i<Q-1;i++){const k=j*Q+i;b[k]=(4*a[k]+2*(a[k-1]+a[k+1]+a[k-Q]+a[k+Q])+a[k-Q-1]+a[k-Q+1]+a[k+Q-1]+a[k+Q+1])/16;}a=b;} return a; }
  const img=DOUX.img; let PP=null; const chauffe=()=>PP||(PP=(async()=>{ const p=await DOUX.prog(gl,VS,FS);K=await DOUX.prog(gl,VK,FK);PC=await DOUX.prog(gl,VC,FC);P=p; })().catch(e=>{PP=null;throw e;}));
  const LX={}; let ordre=[],DA=null;
  function poser(k){ const o=LX[k]; D=o.d;[LA,LO,CO,PK,LG]=[D.LA,D.LO,D.CO,D.PK,o.LG];[SX,SY]=D.S;H=o.H;EN=o.EN;tH=o.tH;tC=o.tC;tK=o.tK;tN=o.tN;ok=o.ok;ST=o.ST||null;VI=o.VI||null;DA=o.DA;sc=D.r/11.5; for(const n in FA)delete FA[n]; hit=[]; }
  function use(k){ if(D&&D.k===k){ok=!!(LX[k]&&LX[k].ok);return ok;} if(!LX[k]||!LX[k].ok)return false; poser(k); ofs=0; ordre=ordre.filter(x=>x!==k).concat(k); return true; }
  function jeter(){ for(const k of ordre.slice(0,-2)){ if(D&&D.k===k||!LX[k].ok)continue; const o=LX[k]; for(const t of [o.tH,o.tC,o.tK,o.tN])gl.deleteTexture(t); if(o.VI)VILLE.jeter(o.VI);if(o.ST){for(const t of o.ST.t)gl.deleteTexture(t);gl.deleteVertexArray(o.ST.va);o.ST.b.forEach(b=>gl.deleteBuffer(b));} delete LX[k]; ordre=ordre.filter(x=>x!==k); } }
  let file=Promise.resolve(),voulus=[]; // un seul lieu chargé à la fois ; ceux qu'on a dépassés entre-temps sont abandonnés
  function load(g,prog,k){ gl=g; prg=prog; voulus=voulus.filter(x=>x!==k).concat(k).slice(-2); if(LX[k])return LX[k].p; const d=LIEUX.find(l=>l.k===k),o=LX[k]={d,ok:false},[a0,e0]=d.L.map(v=>v*R); o.LG=[Math.sin(a0)*Math.cos(e0),Math.cos(a0)*Math.cos(e0),Math.sin(e0)]; ordre.push(k);
    const go=async()=>{ if(!voulus.includes(k))throw 'abandon'; const pn=chauffe(); const R7=await Promise.all([...['relief.png','large.jpg','coeur.jpg','ombres.jpg',...(d.sta?['sommet.png','sommet-c.jpg','sommet-o.jpg']:[])].map(n=>img('p/'+k+'-'+n)),d.sta?fetch('p/'+d.sta.f).then(r=>{if(!r.ok)throw 0;return r.json();}):0,d.mo?VILLE.load(gl,prg,SKY,d,o.LG,MAT):0,!d.mo||d.k==='ri'?matieres():0]);
      if(d.mo&&!d.mo.loin){const i=R7[1];R7[1]=await createImageBitmap(i,{resizeWidth:1024,resizeHeight:1024,resizeQuality:'high'});DOUX.ferme(i);} if(d.mo)o.VI=R7[R7.length-2]; const [a,b,co,oc]=R7,[SX,SY]=d.S,p8=await DOUX.pixels(a,G,G),H=new Float32Array(G*G); for(let j=0;j<G;j++){if(DOUX.du())await DOUX.suite();for(let i=j*G,e=i+G;i<e;i++)H[i]=(p8[i*4]*256+p8[i*4+1])*d.st/1000;} const EN=await lisse(H);
      // pentes, puis lumière ambiante (moitié basse de l'image) et ombres portées (moitié haute)
      const w0=oc.width,o1=await DOUX.pixels(oc,G,G,[0,0,w0,w0]),o2=await DOUX.pixels(oc,G,G,[0,w0,w0,w0]);
      const n=new Uint8Array(G*G*4),dx=SX/(G-1),dy=SY/(G-1);for(let j=0,k=0;j<G;j++){if(DOUX.du())await DOUX.suite();for(let i=0;i<G;i++,k++){const a=(H[k-(i>0?1:0)]-H[k+(i<G-1?1:0)])/(2*dx),e=(H[k+(j<G-1?G:0)]-H[k-(j>0?G:0)])/(2*dy),q=1/Math.sqrt(a*a+e*e+1),w=k*4;n[w]=a*q*127.5+128;n[w+1]=e*q*127.5+128;n[w+2]=o2[w];n[w+3]=o1[w];}}
      const F1=[gl.R32F,gl.RED,gl.FLOAT,1],C4=[gl.RGBA8,gl.RGBA,gl.UNSIGNED_BYTE,4],ph=i=>DOUX.tex(gl,i,i.width,i.height,C4,true,8);
      const tH=await DOUX.tex(gl,H,G,G,F1),tN=await DOUX.tex(gl,n,G,G,C4,true),tC=await ph(b),tK=await ph(co); await pn; if(!vao)vao=gl.createVertexArray(); await DOUX.dalles(gl);
      { const w=t=>{t=t*2-1;return (t*.42+t*t*t*.58)*.5+.5;},N=(M-1)/32,B=Array.from({length:N+1},(_,i)=>w(i/N)); o.DA=[]; for(let j=0;j<N;j++){ if(DOUX.du())await DOUX.suite(); for(let i=0;i<N;i++){ const u0=B[i],u1=B[i+1],v0=B[j],v1=B[j+1]; let a=1e9,b=-1e9; for(let y=Math.floor(v0*(G-1));y<=Math.min(G-1,Math.ceil(v1*(G-1)));y++)for(let x=Math.floor(u0*(G-1));x<=Math.min(G-1,Math.ceil(u1*(G-1)));x++){const h=H[y*G+x];if(h<a)a=h;if(h>b)b=h;}
        const X=(u1-u0)*SX,Y=(v1-v0)*SY; o.DA.push({x:((u0+u1)/2-.5)*SX,y:(.5-(v0+v1)/2)*SY,z:(a+b)/2,r:Math.hypot(X,Y,b-a)/2,s:Math.max(X,Y)/32,u0,u1,v0,v1}); } } }
      if(d.sta)o.ST=await statue(d,R7.slice(4,8),F1,C4,ph); DOUX.ferme(...R7); await DOUX.suite(); Object.assign(o,{H,EN,tH,tC,tK,tN,ok:true}); jeter(); if(D&&D.k===k)poser(k); }; o.p=file.then(go); file=o.p.catch(()=>{}); return o.p=o.p.catch(e=>{delete LX[k];ordre=ordre.filter(x=>x!==k);throw e;}); }
  // matières : une planche de six carrés, teinte à gauche et relief à droite, chargées avec le premier relief sans ville
  let MA=null; const matieres=()=>MA||(MA=img('p/matieres.jpg').then(async i=>{ const T=[]; for(const [X,w] of [[0,1024],[1024,512]]){ const n=6,t=gl.createTexture(),lie=()=>{gl.activeTexture(gl.TEXTURE11);gl.bindTexture(gl.TEXTURE_2D,null);gl.bindTexture(gl.TEXTURE_2D_ARRAY,t);gl.pixelStorei(gl.UNPACK_ALIGNMENT,1);},fin=()=>gl.bindTexture(gl.TEXTURE_2D_ARRAY,null); lie();gl.texStorage3D(gl.TEXTURE_2D_ARRAY,Math.log2(w)+1,gl.RGBA8,w,w,n);gl.texParameteri(gl.TEXTURE_2D_ARRAY,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);fin();
      for(let k=0;k<n;k++)for(let y=0;y<w;y+=256){ await DOUX.envoi();const p=DOUX.lire(i,X,k*1024+y,w,256);lie();gl.texSubImage3D(gl.TEXTURE_2D_ARRAY,0,0,y,k,w,256,1,gl.RGBA,gl.UNSIGNED_BYTE,p);fin(); } await DOUX.envoi();lie();gl.generateMipmap(gl.TEXTURE_2D_ARRAY);fin();T.push(t); } DOUX.ferme(i); return MT=T; }).catch(e=>{MA=null;throw e;})); let MT=null;
  // sommet détaillé (d.sta.c : demi-côté en km) et statue posée dessus
  async function statue(d,[a,co,oc,J],F1,C4,ph){ const g=a.width,z=d.sta,p=await DOUX.pixels(a,g,g),h=new Float32Array(g*g);for(let i=0;i<g*g;i++)h[i]=(p[i*4]*256+p[i*4+1])*2e-5;
    const n=512,s=oc.width,o1=await DOUX.pixels(oc,n,n,[0,0,s,s]),o2=await DOUX.pixels(oc,n,n,[0,s,s,s]),B=new Uint8Array(n*n*4),st=2*z.c/(g-1),hh=(u,v)=>{u=Math.min(g-1.001,Math.max(0,u));v=Math.min(g-1.001,Math.max(0,v));const i=u|0,j=v|0,f=u-i,e=v-j,k=j*g+i;return (h[k]*(1-f)+h[k+1]*f)*(1-e)+(h[k+g]*(1-f)+h[k+g+1]*f)*e;};
    for(let j=0,w=0;j<n;j++){if(DOUX.du())await DOUX.suite();for(let i=0;i<n;i++,w+=4){const u=i*(g-1)/(n-1),v=j*(g-1)/(n-1),a=(hh(u-.7,v)-hh(u+.7,v))/(1.4*st),b=(hh(u,v+.7)-hh(u,v-.7))/(1.4*st),q=1/Math.sqrt(a*a+b*b+1);B[w]=a*q*127.5+128;B[w+1]=b*q*127.5+128;B[w+2]=o2[w];B[w+3]=o1[w];}}
    const tH=await DOUX.tex(gl,h,g,g,F1),tN=await DOUX.tex(gl,B,n,n,C4,true),tC=await ph(co);
    if(!ibs)ibs=await DOUX.grille(gl,g);
    await DOUX.suite(); const va=gl.createVertexArray(),b=[];gl.bindVertexArray(va);[[J.p,Int16Array,gl.SHORT,false],[J.n,Int8Array,gl.BYTE,true],[J.a,Uint8Array,gl.UNSIGNED_BYTE,true]].forEach(([v,A,t,nm],i)=>{const f=gl.createBuffer();b.push(f);gl.bindBuffer(gl.ARRAY_BUFFER,f);gl.bufferData(gl.ARRAY_BUFFER,new A(v),gl.STATIC_DRAW);gl.enableVertexAttribArray(i);gl.vertexAttribPointer(i,3,t,nm,0,0);});const e=gl.createBuffer();b.push(e);gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,e);gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,new Uint32Array(J.t),gl.STATIC_DRAW);gl.bindVertexArray(null);gl.bindBuffer(gl.ARRAY_BUFFER,null);
    const X=((z.at[1]-d.LO[0])/(d.LO[1]-d.LO[0])-.5)*d.S[0],Y=(.5-(d.LA[1]-z.at[0])/(d.LA[1]-d.LA[0]))*d.S[1]; return {t:[tH,tN,tC],tH,tN,tC,va,b,n:J.t.length,g,O:[X,Y,z.z],uv:[X/d.S[0]+.5,.5-Y/d.S[1]],c:z.c/d.S[0]}; }
  function fbo(w,h){ if(F&&F.w===w&&F.h===h)return; if(F){gl.deleteFramebuffer(F.f);gl.deleteFramebuffer(F.r);gl.deleteRenderbuffer(F.c);gl.deleteRenderbuffer(F.d);gl.deleteTexture(F.t);} const s=Math.min(4,gl.getParameter(gl.MAX_SAMPLES)); F={w,h,f:gl.createFramebuffer(),r:gl.createFramebuffer(),c:gl.createRenderbuffer(),d:gl.createRenderbuffer(),t:gl.createTexture()};
    gl.bindFramebuffer(gl.FRAMEBUFFER,F.f);for(const [b,k,a] of [[F.c,gl.RGBA8,gl.COLOR_ATTACHMENT0],[F.d,gl.DEPTH_COMPONENT24,gl.DEPTH_ATTACHMENT]]){gl.bindRenderbuffer(gl.RENDERBUFFER,b);gl.renderbufferStorageMultisample(gl.RENDERBUFFER,s,k,w,h);gl.framebufferRenderbuffer(gl.FRAMEBUFFER,a,gl.RENDERBUFFER,b);}
    gl.activeTexture(gl.TEXTURE11);gl.bindTexture(gl.TEXTURE_2D,F.t);gl.texStorage2D(gl.TEXTURE_2D,1,gl.RGBA8,w,h);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);gl.bindFramebuffer(gl.FRAMEBUFFER,F.r);gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,F.t,0); }
  let V=null,sc0=-1e9; const scin=()=>{const t=(performance.now()-sc0)/1000;return D.k==='te'&&nuC&&t<14?t+.01:0;}; // scintillement de la tour Eiffel, quelques secondes

  const mx=(a,b,t)=>a+(b-a)*t, pas=(a,b,x)=>{const t=Math.min(1,Math.max(0,(x-a)/(b-a)));return t*t*(3-2*t);};
  // 1 quand on est tout près de la statue : la caméra la vise alors librement, à quelques dizaines de mètres
  const pm=()=>VI&&!D.mo.loin, pres=()=>pm()?1:ST?pas(1.5,.5,cam.r)*pas(.6,.25,Math.hypot(cam.x-ST.O[0],cam.y-ST.O[1])):0;
  // vue : az d'où l'on regarde (0 = nord), el hauteur, r distance en km, [x,y,z] point visé ; free : hauteur d'écran libre au-dessus du texte
  // le point le plus haut à l'écran reste toujours sous la barre du haut, avec la place de son nom
  function view(W,Ht,free){ const a=(cam.az+ofs)*R,e=cam.el*R,ps=pres(),zc=ps&&!pm()?mx(cam.z,ST.O[2]+.021,ps):cam.z,E=[cam.x+Math.sin(a)*Math.cos(e)*cam.r,cam.y+Math.cos(a)*Math.cos(e)*cam.r,zc+Math.sin(e)*cam.r],Eb=E[2]; if(pm()){ const s=VI.env((E[0]-VI.O[0])*1000,(E[1]-VI.O[1])*1000)/1000+.004,q=E[2]-s; E[2]=s+(q+Math.sqrt(q*q+4e-5))/2; } else { const s=env(E[0],E[1])+.45*sc,q=E[2]-s; E[2]=s+(q+Math.sqrt(q*q+.09*sc*sc))/2; E[2]=Math.max(E[2],hAt(E[0],E[1])+.12*sc); } if(ps&&!pm())E[2]=mx(E[2],Math.max(Eb,hAt(E[0],E[1])+.012),ps);
    const h=[-Math.sin(a),-Math.cos(a)],fo=mx(W*1.25,Math.min(W,free)*1.25,ps),top=Math.max(72,Math.min(free*.36,178));
    let t=-9; const kk=Math.min(1,Math.max(0,(cam.el-(D.pe??20))/24)),k0=kk*kk*(3-2*kk); if(!pm())for(let d=.8*sc;d<cam.r+7*sc;d+=.3*sc)for(let k=-14;k<=14;k++){const u=k/10,g=u*W/2/fo*d,z=env(E[0]+h[0]*d-h[1]*g,E[1]+h[1]*d+h[0]*g);t=Math.max(t,(z-E[2])/d-Math.max(0,Math.abs(u)-.8)**2*.6-Math.max(0,d-cam.r-5*sc)*.02/sc);}
    // t : pente du point le plus haut ; on incline la caméra pour le poser à « top »
    const cy=free*.52,p1=Math.atan(t)-Math.atan((cy-top)/fo),p2=Math.atan2(zc-E[2],Math.hypot(cam.x-E[0],cam.y-E[1])),pi=p1+(p2-p1)*mx(k0,1,ps),f=[h[0]*Math.cos(pi),h[1]*Math.cos(pi),Math.sin(pi)]; const X=[f[1],-f[0],0],xl=Math.hypot(...X);X[0]/=xl;X[1]/=xl; const U=[X[1]*f[2]-X[2]*f[1],X[2]*f[0]-X[0]*f[2],X[0]*f[1]-X[1]*f[0]]; V={ps,E,f,X,U,fo,cx:W/2,cy,W,Ht,lw:1}; }
  const pr=p=>{const v=p.map((a,i)=>a-V.E[i]),z=v[0]*V.f[0]+v[1]*V.f[1]+v[2]*V.f[2];return z<(pm()?.002:.02)?null:[V.cx+(v[0]*V.X[0]+v[1]*V.X[1])/z*V.fo,V.cy-(v[0]*V.U[0]+v[1]*V.U[1]+v[2]*V.U[2])/z*V.fo,z];};
  function draw(al,W,Ht,free,out){ if(!ok)return; { const t=performance.now(),b=VI?nuC:0;nuit+=Math.max(-1,Math.min(1,(b-nuit)*1e6))*Math.min(Math.abs(b-nuit),Math.min(100,t-nuT)/1100);nuT=t; } const w0=gl.drawingBufferWidth,h0=gl.drawingBufferHeight,kf=RELIEF.fin,w=Math.max(1,Math.round(w0*kf)),h=Math.max(1,Math.round(h0*kf)); view(W,Ht,free); V.lw=w; fbo(w0,h0); const {E,f,X,U,fo,cx,cy,ps}=V,n=pm()?Math.min(.012,Math.max(.0015,cam.r*.05)):mx(.06,.004,ps),z=110,sx=2*fo/W,sy=2*fo/Ht,ox=2*cx/W-1,oy=1-2*cy/Ht,A=(z+n)/(z-n),B=-2*z*n/(z-n),dt=v=>-(v[0]*E[0]+v[1]*E[1]+v[2]*E[2]);
    const r0=[...X.map((v,i)=>v*sx+f[i]*ox),dt(X)*sx+dt(f)*ox],r1=[...U.map((v,i)=>v*sy+f[i]*oy),dt(U)*sy+dt(f)*oy],r2=[...f.map(v=>v*A),dt(f)*A+B],r3=[...f,dt(f)],m=new Float32Array(16);for(let i=0;i<4;i++){m[i*4]=r0[i];m[i*4+1]=r1[i];m[i*4+2]=r2[i];m[i*4+3]=r3[i];}
    gl.bindFramebuffer(gl.FRAMEBUFFER,F.f);gl.viewport(0,0,w,h);gl.disable(gl.BLEND);gl.disable(gl.DEPTH_TEST);gl.clearColor(0,0,0,1);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
    const ciel=()=>{ gl.enable(gl.DEPTH_TEST);gl.depthFunc(gl.LEQUAL);gl.depthMask(false);gl.bindVertexArray(vao);gl.useProgram(K.p);gl.uniform3fv(K.u.L,LG);gl.uniform1f(K.u.nuit,nuit);gl.uniform3fv(K.u.X,X.map(v=>v/sx));gl.uniform3fv(K.u.Y,U.map(v=>v/sy));gl.uniform3fv(K.u.F,f.map((v,i)=>v-X[i]*ox/sx-U[i]*oy/sy));gl.drawArrays(gl.TRIANGLES,0,3);gl.depthMask(true);gl.depthFunc(gl.LESS); };
    gl.enable(gl.DEPTH_TEST);if(VI){VILLE.draw(VI,V,()=>{ const O=VI.O,S=new Float32Array(m);for(let i=0;i<4;i++){S[12+i]=m[12+i]+m[i]*O[0]+m[4+i]*O[1];S[i]*=.001;S[4+i]*=.001;S[8+i]*=.001;} return S; },nuit,scin(),.0085,ST&&[(ST.O[0]-VI.O[0])*1000,(ST.O[1]-VI.O[1])*1000,ST.c*SX*900],D.k==='ri'&&MT,RELIEF.eco?2:3);gl.enable(gl.DEPTH_TEST);}
    gl.useProgram(P.p);const u=P.u;gl.uniformMatrix4fv(u.m,false,m);gl.uniform2f(u.S,SX,SY);gl.uniform3fv(u.e,E);gl.uniform3fv(u.L,LG);gl.uniform1f(u.nuit,nuit);gl.uniform4f(u.C,(CO[2]-LO[0])/(LO[1]-LO[0]),(LA[1]-CO[1])/(LA[1]-LA[0]),(LO[1]-LO[0])/(CO[3]-CO[2]),(LA[1]-LA[0])/(CO[1]-CO[0]));gl.uniform1f(u.px,W/(fo*w));gl.uniform1f(u.far,SX*.485);gl.uniform1f(u.zf,D.zf);gl.uniform1i(u.ng,M);gl.uniform3fv(u.ec,D.mo&&D.mo.ec||[0,0,0]);{ const on=!!MT&&(!VI||D.k==='ri'); gl.uniform1f(u.nv,D.nv??1); gl.uniform1f(u.mt,on?1:0);gl.uniform1f(u.oc,RELIEF.eco?2:3);gl.uniform1f(u.fal,D.fal||1);gl.uniform3fv(u.rc,D.rc||[0,0,0]);[[u.mA,0,9],[u.mB,1,10]].forEach(([l,j,i])=>{gl.uniform1i(l,i);gl.activeTexture(gl.TEXTURE0+i);gl.bindTexture(gl.TEXTURE_2D,null);gl.bindTexture(gl.TEXTURE_2D_ARRAY,on?MT[j]:null);}); } if(VI)gl.uniform4f(u.Q,VI.O[0]/SX+.5,.5-VI.O[1]/SY,VI.c1/1000/SX*(D.mo.loin?.997:.985),-1);else if(ST)gl.uniform4f(u.Q,ST.uv[0],ST.uv[1],ST.c*.94,-1);else gl.uniform4f(u.Q,0,0,0,0);const TX=l=>l.forEach(([l,t,i])=>{gl.uniform1i(l,i);gl.activeTexture(gl.TEXTURE0+i);gl.bindTexture(gl.TEXTURE_2D_ARRAY,null);gl.bindTexture(gl.TEXTURE_2D,t);});TX([[u.h,tH,11],[u.c,tC,12],[u.n,tN,13],[u.k,tK,14]]);
    { const q=VI&&[VI.O[0]/SX+.5,.5-VI.O[1]/SY,VI.c1/1000/SX*(D.mo.loin?.997:.985)]; DOUX.poser(gl,u,DA,(M-1)/32,E,V,q&&(t=>t.u0>q[0]-q[2]&&t.u1<q[0]+q[2]&&t.v0>q[1]-q[2]&&t.v1<q[1]+q[2]),pm()?9:3.5); }
    if(ST){ gl.uniform1i(u.nt,0);gl.uniform1i(u.ng,ST.g);gl.uniform4f(u.Q,ST.uv[0],ST.uv[1],ST.c,1);TX([[u.h,ST.tH,11],[u.n,ST.tN,13],[u.k,ST.tC,14]]);gl.bindVertexArray(ibs);gl.drawElements(gl.TRIANGLES,(ST.g-1)**2*6,gl.UNSIGNED_INT,0);
      const c=PC.u;gl.useProgram(PC.p);gl.uniformMatrix4fv(c.m,false,m);gl.uniform3fv(c.O,ST.O);gl.uniform3fv(c.e,E);gl.uniform1f(c.nuit,nuit);gl.uniform3fv(c.L,LG);gl.bindVertexArray(ST.va);gl.drawElements(gl.TRIANGLES,ST.n,gl.UNSIGNED_INT,0); }
    for(const i of [9,10]){gl.activeTexture(gl.TEXTURE0+i);gl.bindTexture(gl.TEXTURE_2D_ARRAY,null);}
    ciel(); gl.bindVertexArray(null);gl.disable(gl.DEPTH_TEST);
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER,F.f);gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER,F.r);gl.blitFramebuffer(0,0,w,h,0,0,w,h,gl.COLOR_BUFFER_BIT,gl.NEAREST);gl.invalidateFramebuffer(gl.READ_FRAMEBUFFER,[gl.COLOR_ATTACHMENT0,gl.DEPTH_ATTACHMENT]);gl.bindFramebuffer(gl.FRAMEBUFFER,null); out(F.t,al,w,h); }
  const seen=p=>{for(let i=1;i<60;i++){const t=i/60,q=p.map((a,k)=>a+(V.E[k]-a)*t);if(hAt(q[0],q[1])>q[2]+.03*Math.min(sc,1-V.ps))return false;}return true;};
  // sommet touché, pour recentrer la vue libre
  function peakAt(X,Y){ let b=null,m=44; for(const h of hit){const d=Math.hypot(h[1]-X,Math.max(0,Math.abs(h[2]-14-Y)-16));if(d<m){m=d;b=h[0];b.zh=h[3];}} return b; }
  let hit=[],fade=false; const FA={}; // opacité de chaque nom, en fondu
  function labels(x,al){ if(!ok||!V)return; const B=[]; hit=[]; fade=false; x.textBaseline='middle';x.lineJoin='round';x.textAlign='center'; for(const [n,m,la,lo,big,lieu,zh] of PK){ const [a,b]=xy(la,lo); let t=-1,g=null; for(let i=-6;i<=6;i++)for(let j=-6;j<=6;j++){const X=a+i*SX/G,Y=b+j*SY/G,z=hAt(X,Y);if(lieu?!i&&!j:z>t){t=z;g=[X,Y,z+.05];}} if(zh)g=[a,b,pm()?hAt(a,b)+zh:zh]; const p=pr(g); let vu=true; if(!p){FA[n]=0;continue;} if(p[0]<30||p[0]>V.W-30||p[1]<Math.min(big?96:128,V.Ht*.14)||!seen(g))vu=false; if(pm()&&cam.r>D.r*2.2&&!big)vu=false; const y=p[1]-(big?34:26),f=(big?'600 18px':'500 14px')+' Barlow,system-ui,sans-serif'; x.font=f; const w=Math.max(x.measureText(n).width,46)/2+4,q=[p[0]-w,y-22,p[0]+w,y+14]; if(big&&vu)B.push([p[0]-34,p[1]-6,p[0]+34,p[1]+46]); if(vu&&B.some(c=>c!==B[0]||!big?q[0]<c[2]&&q[2]>c[0]&&q[1]<c[3]&&q[3]>c[1]:false))vu=false; if(vu){B.push(q); hit.push([[la,lo],p[0],p[1],zh]);} const o=FA[n]||0,F=FA[n]=vu?Math.min(1,o+.12):Math.max(0,o-.12); if(F!==(vu?1:0))fade=true; if(!F)continue;
      x.globalAlpha=al*F;x.strokeStyle=big?'#ffd08a':'#fffc';x.lineWidth=1.5;x.beginPath();x.moveTo(p[0],y+13);x.lineTo(p[0],p[1]-2);x.stroke();x.strokeStyle='#0009';x.lineWidth=4;x.fillStyle=big?'#ffd08a':'#fff';x.strokeText(n,p[0],y-10);x.fillText(n,p[0],y-10);x.font='500 13px Barlow,system-ui,sans-serif';x.strokeText(m,p[0],y+5);x.fillStyle='#fff';x.fillText(m,p[0],y+5); } x.globalAlpha=1;x.textAlign='start'; }
  return {get fade(){return fade||VI&&(nuit!==nuC||scin()>0)},get nuit(){return nuC},set nuit(v){v=v?1:0;if(v&&!nuC)sc0=performance.now()+900;nuC=v;},get vi(){return VI},draw,labels,view,get V(){return V},xy,cam,pres,get st(){return ST},peakAt,load,use,eco:false,fin:1,chauffe:(g,pr)=>{gl=g;prg=pr;return chauffe().then(()=>VILLE.chauffe(g,SKY,MAT));},get D(){return D},get k(){return D&&D.k},turn:d=>{ofs+=d},reset(){ofs=0},get ok(){return ok},hAt};
})();
