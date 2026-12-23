// Simulation de l'éclipse : 1 = vue de l'espace (schéma en relief), 2 = ciel vu du sol (positions réelles)
const FS_SCN=`#version 300 es
precision highp float; out vec4 o;
uniform sampler2D tDay,tNight,tMoon; uniform vec2 ctr; uniform float un,al,tm,th,fr,rr; uniform vec3 hz; uniform vec2 mo; uniform int md;
const float PI=3.14159265;
float h2(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453);}
float h3(vec3 p){return fract(sin(dot(p,vec3(127.1,311.7,74.7)))*43758.5453);}
float vn(vec3 p){ vec3 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); vec2 e=vec2(0,1);
  return mix(mix(mix(h3(i+e.xxx),h3(i+e.yxx),f.x),mix(h3(i+e.xyx),h3(i+e.yyx),f.x),f.y),mix(mix(h3(i+e.xxy),h3(i+e.yxy),f.x),mix(h3(i+e.xyy),h3(i+e.yyy),f.x),f.y),f.z); }
float fbm(vec3 p){ return vn(p)*.5+vn(p*2.1)*.27+vn(p*4.3)*.15+vn(p*9.1)*.08; }
vec3 aces(vec3 x){return clamp(x*(2.51*x+.03)/(x*(2.43*x+.59)+.14),0.,1.);}
vec3 stars(vec2 f,float k){ vec2 c=floor(f/26.),q=fract(f/26.)-.5; float h=h2(c); vec2 d=q-(vec2(h2(c+3.1),h2(c+7.7))-.5)*.7; return mix(vec3(.7,.82,1.),vec3(1.,.84,.65),h2(c+1.3))*step(.72,h)*exp(-dot(d,d)*mix(900.,260.,h2(c+5.)))*k; }
const vec3 E=vec3(0.,-.85,0.),S=vec3(0.,1.1,2.6); const float RE=.52,RS=.42,RM=.215;
// part du Soleil cachée par la Lune, vue du point Q
float shade(vec3 Q,vec3 M){ vec3 a=S-Q,b=M-Q; float la=length(a),lb=length(b); if(lb>la)return 0.; float s=acos(clamp(dot(a,b)/(la*lb),-1.,1.)),rs=RS/la,rm=RM/lb; float k=clamp((rs+rm-s)/(2.*min(rs,rm)),0.,1.); return k*k*(3.-2.*k)*min(1.,rm*rm/(rs*rs)); }
vec3 sunC(float r,vec2 q,float R){ float z=sqrt(max(1.-r*r,0.)); float n=fbm(vec3(q/R*5.,z*5.+tm*.12)); return mix(vec3(1.,.42,.10),vec3(1.,.90,.62),pow(z,.55))*(.62+.95*n); }
vec3 space(vec2 p){
  vec3 L=normalize(S-E),M=E+1.62*(cos(th)*L+sin(th)*vec3(1.,0.,0.)); vec3 c=stars(gl_FragCoord.xy,.8); float px=1.5/un;
  float ds=length(p-S.xy); c+=vec3(1.,.55,.20)*(.55*exp(-max(ds-RS,0.)*7.)+.16*exp(-max(ds-RS,0.)*2.2)); vec2 sd=(p-S.xy)/max(ds,1e-3);
  c+=vec3(1.,.6,.25)*.35*fbm(vec3(sd*3.,tm*.1+ds*1.5))*exp(-max(ds-RS,0.)*5.);
  c=mix(c,sunC(ds/RS,p-S.xy,RS),clamp((RS-ds)/px+.5,0.,1.));
  float zf=-9.; vec2 e=p-E.xy; float re=length(e);
  if(re<RE*1.2){ float rim=exp(-max(re-RE,0.)*34.)*smoothstep(-.35,.6,dot(vec3(e/RE,.0),L)); c+=vec3(.22,.45,1.)*rim*.8; }
  float ae=clamp((RE-re)/px+.5,0.,1.);
  if(ae>0.){ float z=sqrt(max(RE*RE-re*re,0.)); vec3 n=vec3(e,z)/RE,P=E+vec3(e,z); zf=z; float a=-.196; float la=asin(clamp(n.y*cos(a)+n.z*sin(a),-1.,1.)),lo=.569+atan(n.x,n.z*cos(a)-n.y*sin(a)); vec2 uv=vec2(lo/(2.*PI)+.5,.5-la/PI);
    float lod=log2(4096./(un*RE*3.14))+.3; vec3 d=pow(textureLod(tDay,uv,max(lod,0.)).rgb,vec3(2.)); float nl=pow(textureLod(tNight,uv,max(lod,0.)).r,1.667); vec3 l=normalize(S-P); float m=dot(n,l),k=shade(P,M);
    vec3 g=d*(max(m,0.)*3.+.05)*(1.-k*.985)+vec3(1.,.6,.25)*nl*3.*smoothstep(.06,-.12,m)+vec3(.12,.28,.7)*pow(1.-n.z,2.5)*smoothstep(-.3,.5,m)*.8*(1.-k*.8); c=mix(c,g,ae); }
  // cône d'ombre : intégré le long de la ligne de vue
  float j=h2(gl_FragCoord.xy); vec3 ax=normalize(M-S); float z0=max(zf,-.35),dz=(1.75-z0)/26.,pen=0.,umb=0.; for(int i=0;i<26;i++){ vec3 Q=vec3(p,z0+(float(i)+j)*dz); if(dot(Q-M,ax)<0.)continue; float k=shade(Q,M); pen+=k*dz; umb+=smoothstep(.93,1.,k)*dz; }
  c+=vec3(.20,.30,.75)*pen*mix(.42,.10,ae); c=mix(c,vec3(.30,.22,.75),clamp(umb*.95,0.,.55)*(1.-ae));
  vec2 q=p-M.xy; float rm=length(q),am=clamp((RM-rm)/px+.5,0.,1.); if(am>0.){ float z=sqrt(max(RM*RM-rm*rm,0.)); vec3 n=vec3(q,z)/RM; float t=pow(textureLod(tMoon,vec2(.5+atan(n.x,n.z)/(2.*PI),.5-asin(clamp(n.y,-1.,1.))/PI),1.5).r*1.2,2.2); c=mix(c,vec3(t)*(max(dot(n,normalize(S-M)),0.)*1.5+.015),am); }
  return c; }
// Ciel de Louxor : le rayon du Soleil vaut 1
vec3 sky(vec2 p){ p/=.36; float r=length(p),v=max(1.-fr,0.),px=1.5/(un*.36); vec2 dir=p/max(r,1e-3),q=p-mo; float dm=length(q);
  // hz : hauteur de l'horizon (en rayons du Soleil), rougeur du Soleil bas, clarté du crépuscule
  float day=pow(v,.55)*hz.z; vec3 sk=mix(vec3(.004,.007,.022),mix(vec3(.10,.24,.55),vec3(.045,.14,.42),clamp(p.y*.12+.5,0.,1.)),day); sk+=vec3(.20,.085,.03)*exp(-(p.y+4.2)*(p.y+4.2)*.22)*(1.-day)*.5; sk=mix(sk,mix(vec3(.62,.26,.09),vec3(.46,.34,.30),clamp((p.y-hz.x)*.07,0.,1.))*(.25+.75*day),hz.y*.8*smoothstep(0.,.05,hz.z));
  vec3 c=sk+stars(gl_FragCoord.xy,1.)*smoothstep(.015,.0,v);
  float tot=smoothstep(.006,.0002,v);
  float m=clamp((rr-dm)/px+.5,0.,1.);
  // couronne : grandes plumes et filaments
  float a=fbm(vec3(dir*2.2,3.)),b=fbm(vec3(dir*9.,r*.35)),f=fbm(vec3(dir*26.,r*.6+7.)); float x=max(r-1.,0.); float len=.35+1.5*pow(a,1.6)*(1.+.7*abs(dir.x));
  float cor=(1.1*exp(-x*7.)+.62*exp(-x/len*1.7)*(.35+.9*b)*(.6+.8*f))*smoothstep(0.,.02,x+.02); c+=vec3(.86,.92,1.)*cor*tot*(1.-m);
  c+=vec3(1.,.16,.26)*smoothstep(.035,.0,abs(r-1.012))*(.25+1.6*smoothstep(.52,.72,fbm(vec3(dir*5.,1.))))*tot*(1.-m);
  // Soleil
  float s=clamp((1.-r)/px+.5,0.,1.),lim=mix(.55,1.,sqrt(max(1.-r*r,0.))); vec3 su=mix(vec3(1.,.86,.55)*3.2,vec3(1.,.42,.12)*2.4,hz.y)*lim;
  c+=mix(vec3(1.,.80,.50),vec3(1.,.45,.16),hz.y)*(.55*exp(-x*2.6)+.16*exp(-x*.7))*pow(v,.6)*smoothstep(-1.,1.,1.-hz.x);
  float mt=pow(textureLod(tMoon,vec2(.5+asin(clamp(q.x/rr,-1.,1.))/(2.*PI),.5-asin(clamp(q.y/rr,-1.,1.))/PI),1.).r,2.);
  c=mix(c,mix(sk,vec3(.006,.008,.014)+mt*.008,tot),m*max(step(r,1.+px),tot)); c=mix(c,su,s*(1.-m));
  // anneau de diamant
  float g=smoothstep(.0,.0012,v)*smoothstep(.03,.004,v); if(g>0.){ vec2 dp=p+normalize(mo+1e-5)*1.; float d=length(dp); c+=vec3(1.,.95,.86)*g*(2.6*exp(-d*9.)+.5*exp(-d*2.4)+1.1*exp(-abs(dp.y)*34.)*exp(-abs(dp.x)*2.6)+1.1*exp(-abs(dp.x)*34.)*exp(-abs(dp.y)*2.6)); }
  // horizon : collines lointaines
  if(hz.x>-9.){ float y=hz.x+.5*fbm(vec3(p.x*.33+4.,2.,5.))-.25+.05*vn(vec3(p.x*7.,1.,3.)); c=mix(c,vec3(.010,.013,.020)+vec3(.022,.018,.02)*day,clamp((y-p.y)/px+.5,0.,1.)); }
  return c; }
void main(){ vec2 p=(gl_FragCoord.xy-ctr)/un; vec3 c=md==1?space(p):sky(p); c=pow(aces(c*.95),vec3(1./2.2))+(h2(gl_FragCoord.xy+.7)-.5)/255.; o=vec4(c,al); }`;
const ECLIPSE=(()=>{
  const D=Math.PI/180,la=25.69*D,lo=32.64*D,e2=.00669438,N=1/Math.sqrt(1-e2*Math.sin(la)**2)*6378.137/6371,O=[N*Math.cos(la)*Math.cos(lo),N*Math.cos(la)*Math.sin(lo),N*(1-e2)*Math.sin(la)],dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
  // Lune et Soleil vus de Louxor : décalage et rayon de la Lune en rayons solaires, part cachée
  function seen(ms){ const {m,s}=MOON.at(ms),S=s.map((v,i)=>v-O[i]),M=m.map((v,i)=>v-O[i]),B=MOON.basis(S),z=dot(M,B.f),rs=695700/6371/Math.hypot(...S),mo=[dot(M,B.r)/z/rs,dot(M,B.u)/z/rs],rr=.2725/Math.hypot(...M)/rs,d=Math.hypot(...mo); let fr=0;
    if(d<1+rr){ if(d<=Math.abs(rr-1))fr=rr>=1?1:rr*rr; else { const a=Math.acos((d*d+1-rr*rr)/(2*d)),b=Math.acos((d*d+rr*rr-1)/(2*d*rr)); fr=(a+rr*rr*b-.5*Math.sqrt((1+rr-d)*(d+1-rr)*(d-1+rr)*(d+1+rr)))/Math.PI; } } return {mo,rr,fr,d}; }
  let pk=0; const peak=()=>{ if(!pk){ let a=Date.UTC(2027,7,2,9,30),b=Date.UTC(2027,7,2,10,40); while(b-a>200){const x=a+(b-a)/3,y=b-(b-a)/3; seen(x).d<seen(y).d?b=y:a=x;} pk=(a+b)/2; } return pk; };
  const lerp=(P,x)=>{ let i=1; while(i<P.length-1&&x>P[i][0])i++; const [a,u]=P[i-1],[b,v]=P[i],k=Math.max(0,Math.min(1,(x-a)/(b-a))); return u+(v-u)*k; };
  // Observateur quelconque : l'image est droite pour lui (haut = zénith)
  const nz=v=>{const l=Math.hypot(...v);return v.map(x=>x/l);},cr=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
  function lieu(La,Lo){ const a=La*D,o=Lo*D,n=1/Math.sqrt(1-e2*Math.sin(a)**2)*6378.137/6371; return {la:La,lo:Lo,O:[n*Math.cos(a)*Math.cos(o),n*Math.cos(a)*Math.sin(o),n*(1-e2)*Math.sin(a)],U:[Math.cos(a)*Math.cos(o),Math.cos(a)*Math.sin(o),Math.sin(a)],E:[-Math.sin(o),Math.cos(o),0],N:[-Math.sin(a)*Math.cos(o),-Math.sin(a)*Math.sin(o),Math.cos(a)]}; }
  function part(d,rr){ if(d>=1+rr)return 0; if(d<=Math.abs(rr-1))return rr>=1?1:rr*rr; const a=Math.acos((d*d+1-rr*rr)/(2*d)),b=Math.acos((d*d+rr*rr-1)/(2*d*rr)); return (a+rr*rr*b-.5*Math.sqrt((1+rr-d)*(d+1-rr)*(d-1+rr)*(d+1+rr)))/Math.PI; }
  // alt : hauteur apparente du Soleil en degrés (réfraction comprise) ; az : direction, depuis le nord vers l'est ; hr : horizon, en rayons du Soleil
  function vu(ms,L){ const {m,s}=MOON.at(ms),S=s.map((v,i)=>v-L.O[i]),M=m.map((v,i)=>v-L.O[i]),f=nz(S),r=nz(cr(f,L.U)),u=cr(r,f),z=dot(M,f),rs=695700/6371/Math.hypot(...S),mo=[dot(M,r)/z/rs,dot(M,u)/z/rs],rr=.2725/Math.hypot(...M)/rs,d=Math.hypot(...mo),h=Math.asin(dot(f,L.U))/D,alt=h>-2?h+1.02/Math.tan((h+10.3/(h+5.11))*D)/60:h; return {mo,rr,d,fr:part(d,rr),alt,az:(Math.atan2(dot(f,L.E),dot(f,L.N))/D+360)%360,hr:-alt*D/rs}; }
  // l'éclipse vue d'un lieu : contacts c1 à c4, maximum t, et meilleur moment visible (Soleil levé) tv, fv ; null si elle n'y passe pas
  function local(L,pk){ const g=t=>vu(t,L),H=36e5; let b=null; for(let t=pk-3.4*H;t<=pk+3.4*H;t+=H/6){const e=g(t);if(!b||e.d<b.d)b={d:e.d,t};} let a=b.t-H/6,z=b.t+H/6; while(z-a>400){const x=a+(z-a)/3,y=z-(z-a)/3;g(x).d<g(y).d?z=y:a=x;} const t=(a+z)/2,e=g(t); if(e.d>=1+e.rr)return null;
    const bis=(p,q,k)=>{ for(let i=0;i<26;i++){const m=(p+q)/2;k(g(m))?q=m:p=m;} return (p+q)/2; }, dans=x=>x.d<1+x.rr, plein=x=>x.d<Math.abs(x.rr-1); const c1=bis(t-3.4*H,t,dans),c4=bis(t+3.4*H,t,dans),pl=plein(e),c2=pl?bis(t-H/5,t,plein):0,c3=pl?bis(t+H/5,t,plein):0;
    let fv=0,tv=0; for(let i=0;i<=60;i++){const x=i===60?t:c1+(c4-c1)*i/59,v=g(x);if(v.alt>-.25&&v.fr>fv){fv=v.fr;tv=x;}}
    let co=0,le=0; const A=x=>x.alt>0; if(A(g(c1))&&!A(g(c4)))co=bis(c4,c1,A); else if(!A(g(c1))&&A(g(c4)))le=bis(c1,c4,A);
    return {t,c1,c2,c3,c4,fr:e.fr,tot:pl&&e.rr>=1,ann:pl&&e.rr<1,alt:e.alt,fv,tv,co,le}; }
  // contour au sol de l'ombre totale (sg 1) ou de la pénombre (sg −1) : points sur la sphère, ou null hors de la Terre
  function contour(ms,sg,n=48){ const {m,s}=MOON.at(ms),B=MOON.basis(m.map((v,i)=>v-s[i])),o=[]; for(let i=0;i<=n;i++){ const a=i/n*2*Math.PI,u=B.r.map((v,k)=>v*Math.cos(a)+B.u[k]*Math.sin(a)),p=m.map((v,k)=>v+.2725*u[k]),d=nz(p.map((v,k)=>v-s[k]-sg*109.2*u[k])),b=dot(p,d),q=b*b-dot(p,p)+1; o.push(q<0?null:p.map((v,k)=>v+d[k]*(-b-Math.sqrt(q)))); } return o; }
  // bande de totalité (ou de l'anneau) : bord gauche, bord droit et centre, toutes les 2 minutes
  function bande(pk){ const l=[]; let w=null; for(let t=pk-2.7*36e5;t<=pk+2.7*36e5;t+=3e4){ const c=MOON.shadow(t),c2=c&&MOON.shadow(t+3e3),v=x=>[Math.cos(x[0]*D)*Math.cos(x[1]*D),Math.cos(x[0]*D)*Math.sin(x[1]*D),Math.sin(x[0]*D)]; if(c&&c2){const a=v(c),b=v(c2);w=nz(cr(a,b.map((q,i)=>q-a[i])));} if(!w)continue;
      const C=contour(t,1,60),n=60; let g=null,d=null,gm=-9,dm=9,k=0,o=[0,0,0]; for(let i=0;i<n;i++){const p=C[i];if(!p)continue;k++;o=o.map((q,z)=>q+p[z]);if(!C[(i+1)%n]||!C[(i+n-1)%n])continue;const e=dot(p,w);if(e>gm){gm=e;g=[p,i];}if(e<dm){dm=e;d=[p,i];}} if(!k)continue; // près du bord de la Terre, un des deux côtés peut manquer
      const vrai=q=>{if(!q)return null;const a=C[(q[1]+1)%n],b=C[(q[1]+n-1)%n],e=dot(q[0],w);return (dot(a,w)-e)*(dot(b,w)-e)>=0?q[0]:null;}; l.push({t,c:c?v(c):nz(o),g:vrai(g),d:vrai(d)}); } return l; }
  let tout=null; // toutes les éclipses de Soleil de 1950 à 2100
  function liste(){ if(tout)return tout; const A=self.Astronomy; tout=[]; let e=A.SearchGlobalSolarEclipse(new Date(Date.UTC(1950,0,1))); while(e.peak.date<Date.UTC(2101,0,1)){tout.push({t:+e.peak.date,k:e.kind,la:e.latitude,lo:e.longitude});e=A.NextGlobalSolarEclipse(e.peak);} return tout; }
  return {seen,peak,lerp,lieu,vu,local,contour,bande,liste};
})();
