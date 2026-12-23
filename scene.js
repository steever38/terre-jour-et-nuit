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
// Une éclipse vue du sol : ciel, montagnes, lac. Soleil et Lune à leur place réelle, grossis ; paysage imaginé
const FS_SOL=FS_SCN.slice(0,FS_SCN.indexOf('const vec3 E=')).replace(/uniform sampler2D[^\n]*/,'uniform vec2 sp,mo; uniform float un,hp,H,wd,fr,rr,red,tw,tm,ds;')+`
float h1(float x){return fract(sin(x*127.1)*43758.5453);}
float n1(float x){float i=floor(x),f=fract(x);f=f*f*(3.-2.*f);return mix(h1(i),h1(i+1.),f);}
float rg(float x){return n1(x)*.5+n1(x*2.13+5.)*.26+n1(x*4.7+9.)*.13+n1(x*10.3)*.07+n1(x*23.)*.04;}
float L,T;
vec3 monde(vec2 f,float net){
  vec2 p=(f-sp)/un; float Y=(f.y-hp)/H,X=(f.x-wd*.5)/H,xn=(f.x-wd*.5)/(wd*.5),v=max(1.-fr,0.),r=length(p),px=1.5/un,up=max(Y,0.);
  // ciel : bleu en plein jour, doré quand le Soleil est bas, nuit bleutée et horizon orangé pendant la totalité
  vec3 zen=mix(vec3(.045,.15,.46),vec3(.07,.13,.33),red),mid=mix(vec3(.16,.36,.72),vec3(.42,.30,.36),red),bas=mix(vec3(.50,.66,.84),vec3(1.05,.48,.17),red);
  vec3 sk=mix(mix(bas,mid,smoothstep(0.,.26,up)),zen,smoothstep(.12,.85,up)); vec3 nuit=mix(vec3(.022,.034,.085),vec3(.006,.011,.036),smoothstep(0.,.6,up))+vec3(.95,.36,.11)*.34*exp(-up*9.)+vec3(.45,.20,.28)*.12*exp(-up*3.2);
  float x=max(r-1.,0.); float halo=pow(v,.5)*(1.-T);
  float ci=fbm(vec3(X*1.5+3.,up*7.+X*.8,2.)); ci=smoothstep(.50,.82,ci)*smoothstep(.02,.2,up)*.5;
  vec3 c=mix(nuit*(tw*.8+.2),sk*L*1.05,clamp(L*1.6,0.,1.)); c+=ci*mix(vec3(.05,.045,.07),mix(vec3(.75,.80,.88),vec3(1.1,.55,.32),red)*L,clamp(L*1.6,0.,1.));
  vec3 fond=c;
  float noir=smoothstep(.012,.0,v)*T; c+=stars(f/ds,1.4)*noir*smoothstep(.05,.3,up)*step(.55,h2(floor(f/ds/26.)+9.));
  c+=mix(vec3(1.,.86,.62),vec3(1.,.46,.15),red)*(.75*exp(-x*2.6)+.22*exp(-x*.7)+.05*exp(-x*.2))*halo;
  // Lune, couronne, Soleil
  vec2 q=p-mo,dir=p/max(r,1e-3); float dm=length(q),m=clamp((rr-dm)/px+.5,0.,1.),tot=smoothstep(.006,.0002,v);
  if(tot>0.){ float a=fbm(vec3(dir*2.2,3.)),b=fbm(vec3(dir*9.,r*.35)),g=fbm(vec3(dir*26.,r*.6+7.)),len=.35+1.5*pow(a,1.6)*(1.+.7*abs(dir.x));
    float cor=(1.3*exp(-x*7.)+.72*exp(-x/len*1.6)*(.35+.9*b)*(.6+.8*g)+.05*exp(-x*.45))*smoothstep(0.,.02,x+.02); c+=vec3(.86,.92,1.)*cor*tot*(1.-m);
    c+=vec3(1.,.16,.26)*smoothstep(.035,.0,abs(r-1.012))*(.25+1.6*smoothstep(.52,.72,fbm(vec3(dir*5.,1.))))*tot*(1.-m); }
  float s=clamp((1.-r)/px+.5,0.,1.),lim=mix(.6,1.,sqrt(max(1.-r*r,0.)));
  c=mix(c,mix(fond*mix(.62,.30,fr)+vec3(.004,.006,.012),vec3(.004,.006,.012),tot),m*max(clamp((1.-r)/px+.5,0.,1.),tot)); c=mix(c,mix(vec3(1.,.90,.66)*4.,vec3(1.,.44,.12)*2.6,red)*lim,s*(1.-m));
  float g=smoothstep(.0,.0012,v)*smoothstep(.03,.004,v)*step(1.,rr); if(g>0.){ vec2 dp=p+normalize(mo+1e-5); float d=length(dp); c+=vec3(1.,.95,.86)*g*(7.*exp(-d*9.)+1.1*exp(-d*2.4)+1.2*exp(-abs(dp.y)*34.)*exp(-abs(dp.x)*2.2)+1.2*exp(-abs(dp.x)*34.)*exp(-abs(dp.y)*2.2)); }
  // montagnes, plus basses au milieu pour laisser voir le Soleil jusqu'à son coucher
  float ou=smoothstep(.0,.95,abs(xn)),e=1.5/H; vec3 brume=mix(nuit*1.1+vec3(.30,.13,.05)*.3,bas*L*.8,clamp(L*1.6,0.,1.));
  float m1=(.010+.155*pow(ou,.8))*(.45+1.1*rg(X*5.+11.)),m2=(.004+.085*pow(ou,1.3))*(.35+1.3*rg(X*8.+37.));
  vec3 roc=vec3(.20,.27,.36)*(L+.02); float neige=smoothstep(.075,.10,Y+.03*n1(X*60.))*.5;
  c=mix(c,mix(mix(roc,vec3(.75,.80,.88)*L*.55,neige),brume,.52-.25*smoothstep(0.,.14,Y)),clamp((m1-Y)/e+.5,0.,1.));
  c=mix(c,mix(vec3(.045,.085,.075)*(L+.03),brume,.22),clamp((m2-Y)/e+.5,0.,1.));
  // village sur l'autre rive : les lampes s'allument quand il fait assez sombre
  float la=smoothstep(.42,.10,L+.0*T); if(la>0.&&Y<.03&&Y>-.002){ for(int k=0;k<2;k++){ float fk=float(k),n=mix(83.,57.,fk),i=floor(X*n),a=h1(i+fk*71.); if(a>.45&&n1(i*.11+fk*7.)>.42){ vec2 o1=vec2((i+.12+.76*h1(i+3.))/n,.002+.020*pow(h1(i+8.),1.6)*(.6+.4*fk)); float d=length((vec2(X,Y)-o1)*H/ds); c+=vec3(1.,.62,.26)*la*(1.6*exp(-d*d*.7)+.22*exp(-d*.45))*(.4+a); } } }
  return c; }
void main(){ vec2 f=gl_FragCoord.xy; float X=(f.x-wd*.5)/H,xn=(f.x-wd*.5)/(wd*.5),v=max(1.-fr,0.),gap=length(mo)-(rr-1.),sens=mo.x/max(length(mo),1e-4);
  // la nuit arrive du côté d'où vient la Lune, et repart de l'autre
  T=rr>=1.?1.-smoothstep(0.,.11*(1.+1.1*clamp(X*sens*1.3,-.85,1.2)),max(gap,0.)):0.; L=tw*mix(max(pow(v,.38),.02),.0,T);
  float Y=(f.y-hp)/H; vec3 c;
  if(Y>=0.)c=monde(f,1.); else { float d=-Y,k=d/(d+.05); float w1=vn(vec3(X*5./(.25+d*2.),d*330./(1.+d*5.),tm*.6))-.5,w2=vn(vec3(X*16./(.25+d*2.),d*900./(1.+d*5.),tm*.9+4.))-.5; vec2 g=vec2(f.x+(w1*.052+w2*.034)*k*H,hp+(d*1.55+max((w1*.050+w2*.040)*k,-d*1.4))*H);
    vec3 b=monde(g,0.); b=b/(1.+max(max(b.r,b.g),b.b)*.18); c=b*mix(.86,.50,smoothstep(0.,.3,d))+vec3(.004,.010,.016)*(L+.1);
    // chemin de lumière
    float wg=.035+d*.30; c+=mix(vec3(1.,.88,.66),vec3(1.,.48,.18),red)*pow(v,.6)*(1.-T)*tw*exp(-pow((f.x-sp.x)/H/wg,2.))*smoothstep(.06,.34,w1+w2*.8)*1.5*smoothstep(0.,.02,d); }
  // premier plan : sapins et rive
  { float a=abs(xn),rive=-.215-.02*rg(X*7.)+.10*smoothstep(.45,1.,a); float t=0.; for(int k=0;k<3;k++){ float fk=float(k),n=mix(15.,30.,fk*.5),i0=floor(X*n+fk*.37); for(int j=-2;j<=2;j++){ float i=i0+float(j),h=h1(i+fk*31.+3.),xc=(i+.5+.5*(h1(i*3.1+fk)-.5)-fk*.37)/n,an=abs(xc*H/(wd*.5)); float ht=(.10+.17*h)*smoothstep(.50,.98,an)*mix(1.25,.7,fk*.5); if(ht<.02)continue; float b=-.235+.10*smoothstep(.45,1.,an),y=(Y-b)/ht; if(y<0.||y>1.)continue; float ec=fract(y*(9.+3.*h)),lg=(1.-y)*ht*.21*(1.08-.55*ec)+.0006; t=max(t,clamp((lg-abs(X-xc-.002*(n1(y*30.+i)-.5)))/(1.5/H)+.5,0.,1.)); } }
    t=max(t,clamp((rive-Y)/(1.5/H)+.5,0.,1.)); c=mix(c,vec3(.010,.016,.015)*(L*1.6+.12)+vec3(.012,.005,.002)*T,t); }
  c*=1.-.22*dot(vec2(xn,0.),vec2(xn,0.)); c=pow(aces(c*.92),vec3(1./2.2))+(h2(f+.7)-.5)/255.; o=vec4(c,1.); }`;
// pose cette image dans un cadre arrondi (bx), avec au besoin une fenêtre ouverte sur le globe (tr)
const FS_POSE=`#version 300 es
precision highp float; out vec4 o; uniform sampler2D t; uniform vec4 bx,tr; uniform vec2 k; uniform float ra,rt,al;
float cadre(vec2 p,vec4 b,float r){ vec2 q=abs(p-b.xy-b.zw*.5)-b.zw*.5+r; return length(max(q,0.))+min(max(q.x,q.y),0.)-r; }
void main(){ vec2 p=gl_FragCoord.xy; float a=ra>0.?clamp(.5-cadre(p,bx,ra),0.,1.):1.; if(tr.z>1.)a*=clamp(.5+cadre(p,tr,min(rt,tr.z*.5)),0.,1.); o=vec4(textureLod(t,(p-bx.xy)*k,0.).rgb,a*al); }`;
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
  function contour(ms,sg,n=48,bord=false){ const {m,s}=MOON.at(ms),B=MOON.basis(m.map((v,i)=>v-s[i])),o=[]; let tou=0; for(let i=0;i<=n;i++){ const a=i/n*2*Math.PI,u=B.r.map((v,k)=>v*Math.cos(a)+B.u[k]*Math.sin(a)),p=m.map((v,k)=>v+.2725*u[k]),d=nz(p.map((v,k)=>v-s[k]-sg*109.2*u[k])),b=dot(p,d),q=b*b-dot(p,p)+1; if(q>=0){tou++;o.push(p.map((v,k)=>v+d[k]*(-b-Math.sqrt(q))));} else o.push(bord?nz(p.map((v,k)=>v-d[k]*b)):null); } o.part=tou<=n; return tou?o:bord?null:o; }
  // bande de totalité (ou de l'anneau) : bord gauche, bord droit et centre, toutes les 2 minutes
  function bande(pk){ const l=[]; let w=null; for(let t=pk-2.7*36e5;t<=pk+2.7*36e5;t+=3e4){ const c=MOON.shadow(t),c2=c&&MOON.shadow(t+3e3),v=x=>[Math.cos(x[0]*D)*Math.cos(x[1]*D),Math.cos(x[0]*D)*Math.sin(x[1]*D),Math.sin(x[0]*D)]; if(c&&c2){const a=v(c),b=v(c2);w=nz(cr(a,b.map((q,i)=>q-a[i])));} if(!w)continue;
      const C=contour(t,1,60),n=60; let g=null,d=null,gm=-9,dm=9,k=0,o=[0,0,0]; for(let i=0;i<n;i++){const p=C[i];if(!p)continue;k++;o=o.map((q,z)=>q+p[z]);if(!C[(i+1)%n]||!C[(i+n-1)%n])continue;const e=dot(p,w);if(e>gm){gm=e;g=[p,i];}if(e<dm){dm=e;d=[p,i];}} if(!k)continue; // près du bord de la Terre, un des deux côtés peut manquer
      const vrai=q=>{if(!q)return null;const a=C[(q[1]+1)%n],b=C[(q[1]+n-1)%n],e=dot(q[0],w);return (dot(a,w)-e)*(dot(b,w)-e)>=0?q[0]:null;}; l.push({t,c:c?v(c):nz(o),g:vrai(g),d:vrai(d)}); }
    // extrémités : l'ombre y dépasse le bord éclairé de la Terre
    l.bouts=[[],[]]; if(l.length){ const m=l.length/2; l.forEach((q,i)=>{if(!q.g||!q.d||i===0||i===l.length-1||!l[i-1].g||!l[i-1].d||!l[i+1].g||!l[i+1].d){const c=contour(q.t,1,40,true);if(c)l.bouts[i<m?0:1].push(c);}}); l.a=l[0].t;l.z=l[l.length-1].t; } return l; }
  let tout=null; // toutes les éclipses de Soleil de 1950 à 2100
  function liste(){ if(tout)return tout; const A=self.Astronomy; tout=[]; let e=A.SearchGlobalSolarEclipse(new Date(Date.UTC(1950,0,1))); while(e.peak.date<Date.UTC(2101,0,1)){tout.push({t:+e.peak.date,k:e.kind,la:e.latitude,lo:e.longitude});e=A.NextGlobalSolarEclipse(e.peak);} return tout; }
  return {seen,peak,lerp,lieu,vu,local,contour,bande,liste};
})();
