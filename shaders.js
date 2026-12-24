// Shaders : un seul triangle plein écran, la Terre est calculée par lancer de rayon.
const FS_GLOBE = `#version 300 es
precision highp float; precision highp sampler2DArray;
out vec4 o;
uniform vec3 ro, cR, cU, cF, sun; uniform vec2 ctr; uniform float foc, moonOn, night4; uniform float cla;
uniform sampler2D tDay, tNight, tRel, tIdx;
uniform sampler2DArray aDay, aNight, aHD, aNR; uniform sampler2D i2, i3;
uniform sampler2D tM0,tM1,tSea; uniform int bgm; uniform float mxm,veil,gmst; uniform vec3 ramp[8];
uniform sampler2D tMoon; uniform vec3 mp,mR,mU,mF; uniform float mL;
const float PI=3.14159265, H=.0026, HM=.0007, RA=1.022;
const vec3 bR=vec3(.046,.108,.265)/H; const float bM=.018/HM;

// profondeur optique vers l'espace (approximation de Chapman, Schuler)
float chap(float x,float mu){
  float c=sqrt(1.5707963*x);
  if(mu>=0.) return c/((c-1.)*mu+1.);
  float s=sqrt(max(0.,1.-mu*mu));
  return 2.*c*sqrt(s)*exp(min(x-x*s,40.)) - c/((c-1.)*-mu+1.);
}
vec3 sunT(vec3 p){
  float r=length(p),mu=dot(p,sun)/r;
  float dr=exp((1.-r)/H)*H*chap(r/H,mu), dm=exp((1.-r)/HM)*HM*chap(r/HM,mu);
  float sh=1.; if(mu<0.){ float q=r*sqrt(1.-mu*mu); sh=smoothstep(.9985,1.0012,q); }
  return exp(-min(bR*dr+bM*1.1*dm,vec3(60.)))*sh;
}
void atmo(vec3 rd,float t0,float t1,out vec3 L,out vec3 T,float j){
  const int N=10; float dt=(t1-t0)/float(N); L=vec3(0); vec3 tau=vec3(0),sR=vec3(0),sM=vec3(0);
  for(int i=0;i<N;i++){
    vec3 p=ro+rd*(t0+(float(i)+j)*dt); float h=length(p)-1.;
    float a=exp(-max(h,0.)/H)*dt, m=exp(-max(h,0.)/HM)*dt;
    vec3 d=bR*a+bM*1.1*m; vec3 st=sunT(p)*exp(-(tau+d*.5)); tau+=d;
    sR+=st*a; sM+=st*m;
  }
  float mu=dot(rd,sun); const float g=.76;
  float pR=.0596831*(1.+mu*mu), pM=.1193662*((1.-g*g)*(1.+mu*mu))/((2.+g*g)*pow(1.+g*g-2.*g*mu,1.5));
  L=(sR*bR*pR+sM*bM*pM)*7.5; T=exp(-tau);
}
float hash(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453);}
vec3 aces(vec3 x){return clamp(x*(2.51*x+.03)/(x*(2.43*x+.59)+.14),0.,1.);}
// lecture lissée (B-spline cubique) des grilles météo à 1 degré
vec4 lisse(sampler2D t,vec2 g){ vec2 s=vec2(360.,362.),e=g*s-.5,f=fract(e),i=e-f,f2=f*f,f3=f2*f,w0=(1.-3.*f+3.*f2-f3)/6.,w1=(4.-6.*f2+3.*f3)/6.,w3=f3/6.,w2=1.-w0-w1-w3,a=w0+w1,b=w2+w3,p=(i-.5+w1/a)/s,q=(i+1.5+w3/b)/s;
  return (textureLod(t,p,0.)*a.x+textureLod(t,vec2(q.x,p.y),0.)*b.x)*a.y+(textureLod(t,vec2(p.x,q.y),0.)*a.x+textureLod(t,q,0.)*b.x)*b.y; }
float h3(vec3 p){p=fract(p*.3183099+.1);p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
float nug(vec3 x){vec3 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);return mix(mix(mix(h3(i),h3(i+vec3(1,0,0)),f.x),mix(h3(i+vec3(0,1,0)),h3(i+vec3(1,1,0)),f.x),f.y),mix(mix(h3(i+vec3(0,0,1)),h3(i+vec3(1,0,1)),f.x),mix(h3(i+vec3(0,1,1)),h3(i+vec3(1,1,1)),f.x),f.y),f.z);}
vec3 rmp(float x){ x=clamp(x,0.,.999)*7.; int i=int(x); return mix(ramp[i],ramp[min(i+1,7)],fract(x)); }
float vn(vec3 p){ vec3 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); vec2 e=vec2(0,1);
  #define H3(o) fract(sin(dot(i+o,vec3(127.1,311.7,74.7)))*43758.5453)
  return mix(mix(mix(H3(e.xxx),H3(e.yxx),f.x),mix(H3(e.xyx),H3(e.yyx),f.x),f.y),mix(mix(H3(e.xxy),H3(e.yxy),f.x),mix(H3(e.xyy),H3(e.yyy),f.x),f.y),f.z); }
float fbm(vec3 p){ return vn(p)*.5+vn(p*2.1)*.27+vn(p*4.3)*.15+vn(p*9.1)*.08; }
// Voie lactée, placée sur le vrai plan de la Galaxie
vec3 milky(vec3 rd){ float c=cos(gmst),s=sin(gmst); vec3 e=vec3(c*rd.x-s*rd.y,s*rd.x+c*rd.y,rd.z);
  float b=dot(e,vec3(-.8677,-.1981,.4560)), l=dot(e,vec3(-.0549,-.8734,-.4838)); float core=smoothstep(-.3,1.,l); float w=.11+.10*core*core;
  float n=fbm(e*16.), n2=fbm(e*6.+3.), d=exp(-b*b/(w*w)); float dust=smoothstep(.42,.62,fbm(e*20.+4.))*exp(-b*b/.006);
  float v=d*(.18+.82*core*core)*pow(n*.65+n2*.75,2.2)*(1.-.85*dust);
  vec3 g=mix(vec3(.34,.46,.95),mix(vec3(.95,.52,.62),vec3(1.,.80,.55),smoothstep(.35,.6,n)),core*.8)*v*.085+vec3(.22,.16,.46)*smoothstep(.48,.8,n2)*.007;
  // poussière d'étoiles, plus dense dans la bande galactique
  for(int k=0;k<2;k++){ vec3 q=e*(k==0?230.:420.), c0=floor(q), f=fract(q)-.5; float h=fract(sin(dot(c0,vec3(12.9898,78.233,37.719)))*43758.5453), h2=fract(h*917.3);
    float on=step(1.-(.035+.16*d*(1.-dust)),h); vec3 o1=(vec3(fract(h*31.7),fract(h*57.1),h2)-.5)*.5; float r=length(f-o1); g+=on*mix(vec3(.65,.78,1.),vec3(1.,.82,.62),h2)*smoothstep(.22,.0,r)*(.05+.22*h2*h2); }
  return g; }
// Lune : vraie direction et distance, rayon grossi 4 fois
const float MK=4., MR=.2725;
vec4 moon(vec3 rd,float px){ vec3 oc=ro-mp; float b=dot(oc,rd),r=MR*MK; if(b>0.)return vec4(0); float d=length(oc-b*rd), a=clamp((r-d)/(-b*px)+.5,0.,1.);
  vec3 halo=vec3(.75,.82,1.)*mL*.05*exp(-max(d-r,0.)*1.6); if(a<=0.) return vec4(halo,0.);
  vec3 n=normalize(oc+rd*(-b-sqrt(max(r*r-d*d,0.)))); float x=dot(n,mR),y=dot(n,mU),z=-dot(n,mF);
  float t=pow(textureLod(tMoon,vec2(.5+atan(x,z)/(2.*PI),.5-asin(clamp(y,-1.,1.))/PI),1.).r*1.28,3.2);
  vec3 c=vec3(t*pow(max(dot(n,sun),0.),.6)); vec3 p=mp+n*MR; float al=-dot(p,sun);
  if(al>0.){ float e=length(p+sun*al); c*=mix(vec3(.45,.11,.035),vec3(1.),smoothstep(.69,.74,e))*mix(.35,1.,smoothstep(.70,1.28,e)); }
  return vec4(c*1.15+t*.006*vec3(.8,1.,1.3)+halo,a); }
// part du Soleil cachée par la Lune, vue du point P
float ecl(vec3 P){ vec3 ds=normalize(sun*23480.-P),v=mp-P; float dm=length(v),s=length(ds-v/dm),rs=.00465,rm=MR/dm; if(s>rs+rm)return 1.; float k=clamp((rs+rm-s)/(2.*min(rs,rm)),0.,1.); return 1.-(k*k*(3.-2.*k))*min(1.,rm*rm/(rs*rs))*.997; }
// image fine : mêle couleur et pentes du niveau donné
void fine(sampler2D ix,vec2 n,vec2 uv,float den,inout vec3 alb,inout vec4 nr){ float w=1.-smoothstep(1.15,1.9,den); if(w<=0.)return; vec2 g=uv*n; ivec2 t=min(ivec2(g),ivec2(n)-1); vec4 k=texelFetch(ix,t,0); if(k.g<=0.)return;
  vec3 tu=vec3(((g-vec2(t))*1008.+8.)/1024.,floor(k.r*255.+.5)); w*=k.g; alb=mix(alb,textureLod(aHD,tu,0.).rgb,w); nr=mix(nr,vec4(textureLod(aNR,tu,0.).rgb,1.),w); }
void main(){
  vec2 q=(gl_FragCoord.xy-ctr)/foc; vec3 rd=normalize(cF+cR*q.x+cU*q.y);
  float b=dot(ro,rd), cc=dot(ro,ro), d2=cc-b*b, dm=sqrt(max(d2,0.));
  float px=-b/foc; vec3 col=vec3(0),T=vec3(1),L=vec3(0);
  float cov = b<0. ? clamp((1.-dm)/px+.5,0.,1.) : 0.;
  float j=.35+.3*hash(gl_FragCoord.xy);
  // Soleil
  float sd=dot(rd,sun); vec3 bg=milky(rd);
  if(sd>0.){ float an=acos(min(sd,1.)); float x=max(an-.0186,0.); bg+=vec3(1.,.90,.70)*40.*smoothstep(.0192,.0180,an)+vec3(1.,.74,.42)*(1.1*exp(-x*70.)+.26*exp(-x*16.)+.035*exp(-x*5.)); }
  { vec4 M=moon(rd,1./foc); bg=mix(bg,vec3(0),M.a)+M.rgb; }
  bool atm=b<0.&&dm<RA; float ta=0.,tb=0.;
  if(atm){ float s=sqrt(RA*RA-d2); ta=max(-b-s,0.); tb=-b+s; }
  if(cov>0.){
    float dh=sqrt(max(1.-d2,0.)), t=-b-dh; vec3 P=normalize(ro+rd*t);
    float mu=dot(P,sun), ndv=max(-dot(P,rd),.0);
    float lat=asin(clamp(P.z,-1.,1.)), lon=atan(P.y,P.x), cl=max(cos(lat),.02);
    vec2 uv=vec2(lon/(2.*PI)+.5,.5-lat/PI);
    float fp=t/foc, f2=fp/sqrt(max(ndv,.06));
    vec2 gx=vec2(f2/(2.*PI*cl),0.), gy=vec2(0.,f2/PI);
    vec3 alb=textureGrad(tDay,uv,gx,gy).rgb; float nl=textureGrad(tNight,uv,gx,gy).r;
    vec3 rel=textureGrad(tRel,uv,gx,gy).rgb;
    // tuiles 16K
    float den=f2/PI*8064.; float w=1.-smoothstep(1.1,2.2,den);
    if(w>0.){
      vec2 g=uv*vec2(16.,8.); ivec2 ti=min(ivec2(g),ivec2(15,7)); vec4 ix=texelFetch(tIdx,ti,0);
      if(ix.g>0.){ vec3 tu=vec3(((g-vec2(ti))*1008.+8.)/1024.,floor(ix.r*255.+.5)); w*=ix.g;
        alb=mix(alb,textureLod(aDay,tu,0.).rgb,w); nl=mix(nl,textureLod(aNight,tu,0.).r,w); }
    }
    vec4 nr=vec4(0); fine(i2,vec2(64.,32.),uv,den*4.,alb,nr); fine(i3,vec2(128.,64.),uv,den*8.,alb,nr);
    alb=pow(alb,vec3(2.0)); nl=pow(nl,1.667);
    vec3 E=normalize(vec3(-P.y,P.x,1e-6)), No=cross(P,E);
    vec2 rn=(rel.rg*255.-128.)/127.; float wat=smoothstep(.3,.7,rel.b);
    if(nr.a>0.){ vec3 h=nr.rgb/nr.a; rn=mix(rn,(h.rg*255.-128.)/127.,nr.a); wat=mix(wat,h.b,nr.a); }
    vec3 n=normalize(P+(E*rn.x+No*rn.y)*.85*(1.-wat));
    float ec=mu>-.05?ecl(P):1.; vec3 St=sunT(P*1.0001)*3.3*ec; float dif=max(dot(n,sun),0.)*smoothstep(-.03,.06,mu);
    // ciel diffus : crépuscule bleuté
    vec3 amb=vec3(.10,.17,.30)*smoothstep(-.16,.35,mu)*smoothstep(-.16,.35,mu)*.9*mix(.12,1.,ec);
    vec3 S=alb*(St*dif+amb+cla*mix(.24,1.,ec)*smoothstep(-.42,.02,mu));
    // reflet du Soleil sur l'eau
    vec3 hv=normalize(sun-rd); float nh=max(dot(P,hv),0.), a=.17*.17; float D=a/(PI*pow(nh*nh*(a-1.)+1.,2.));
    float fr=.02+.98*pow(1.-max(dot(hv,-rd),0.),5.);
    S+=wat*St*min(D*fr*.25/max(ndv*.6+.1,.2),1.2)*smoothstep(0.,.12,mu);
    // nuit : lune + villes
    float nt=smoothstep(-.005,-.13,mu);
    S+=moonOn*nt*(.45+1.1*mL*smoothstep(-.05,.5,dot(P,mF)))*(pow(alb,vec3(.8))*vec3(.35,.5,.9)*.045+vec3(.0008,.0016,.004));
    if(nt>0.){
      float h1=pow(textureLod(tNight,uv,log2(max(f2/PI*2048.,1.))+2.).r,1.667), h2=pow(textureLod(tNight,uv,log2(max(f2/PI*2048.,1.))+3.6).r,1.667);
      vec3 lc=mix(vec3(1.,.47,.13),vec3(1.,.80,.52),smoothstep(.02,.6,nl));
      vec3 li=lc*nl*night4+vec3(1.,.5,.17)*(h1*.55+h2*.35)*(night4*.5);
      S+=li*nt;
    }
    vec3 L1,T1; atmo(rd,ta,t,L1,T1,j); { float hz=mix(.42,1.,smoothstep(.03,.5,length(ro)-1.)); L1*=hz; T1=pow(T1,vec3(hz)); } col=S*T1+L1*mix(.08,1.,ec);
  }
  if(cov<1.){ vec3 bgc=bg; if(atm){ atmo(rd,ta,tb,L,T,j); bgc=bg*T+L; } col=mix(bgc,col,cov); }
  col=aces(col*.92);
  if(cov>0.&&(bgm>0||veil<1.)){ float t=-b-sqrt(max(1.-d2,0.)); vec3 P=normalize(ro+rd*t); float la=degrees(asin(clamp(P.z,-1.,1.))),lo=degrees(atan(P.y,P.x)),k=0.; vec3 r=vec3(0);
    vec2 g=vec2((lo+180.5)/360.,(90.5-la)/362.);
    if(bgm==1){ float T=mix(textureLod(tM0,g,0.).b,textureLod(tM1,g,0.).b,mxm)*127.5-70.; r=rmp((T+40.)/85.); k=.62; }
    else if(bgm==2){ vec2 h=vec2((lo+180.)/360.,(90.-la)/180.); float T=textureLod(tSea,h,0.).b*37.5-3.; r=rmp((T+2.)/34.); k=.72*smoothstep(.35,.65,textureLod(tRel,h,0.).b); }
    else if(bgm==3){ g.y=min(g.y,.4985)+.5; float a=mix(textureLod(tM0,g,0.).r,textureLod(tM1,g,0.).r,mxm); r=rmp(a*1.15-.1); k=smoothstep(.07,.26,a)*.85; }
    // nuages prévus (données à 1 degré, grain ajouté pour l'aspect), pluie en couleur par-dessus
    else if(bgm==4){ g.y=min(g.y,.4985)+.5; vec4 a=mix(lisse(tM0,g),lisse(tM1,g),mxm); vec3 q=(P+40.)*18.; float n=nug(q)*.5+nug(q*2.3+7.)*.3+nug(q*5.1+3.)*.2; if(dot(ro,ro)<4.) n+=((nug(q*13.)-.5)*.34+(nug(q*31.)-.5)*.2)*smoothstep(4.,1.8,dot(ro,ro)); float c=a.b+(n-.5)*.75*smoothstep(.02,.4,a.b);
      float ka=smoothstep(.30,.95,c)*.86*mix(.5,1.,smoothstep(-.12,.2,dot(P,sun))), kr=smoothstep(.10,.30,a.r)*.85; r=mix(vec3(.90,.93,.97),rmp(a.r*1.15-.1),kr); k=max(ka,kr); }
    float dl=.42+.58*smoothstep(-.12,.2,dot(P,sun)); r=pow(r,vec3(2.2))*dl; col=mix(col,mix(col*veil,r+col*.12,k),cov); }
  // lueur d'airglow, très fine
  if(b<0.){ float hh=dm-1.; float s=dot(normalize(ro-rd*b),sun); col+=vec3(.10,.30,.16)*.10*exp(-pow((hh-.0155)/.0022,2.))*smoothstep(.1,-.2,s)*step(0.,hh); }
  col=pow(clamp(col,0.,1.),vec3(1./2.2)); col+=(hash(gl_FragCoord.xy+.7)-.5)/255.;
  o=vec4(col,1.);
}`;
const VS_GLOBE = `#version 300 es
void main(){ vec2 p=vec2(float((gl_VertexID<<1)&2),float(gl_VertexID&2)); gl_Position=vec4(p*2.-1.,0.,1.); }`;
const CAM = `uniform vec3 ro,cR,cU,cF; uniform vec2 ctr,res; uniform float foc;
vec4 proj(vec3 v){ float z=dot(v,cF); if(z<=0.) return vec4(2.,2.,2.,1.);
  vec2 p=ctr+vec2(dot(v,cR),dot(v,cU))/z*foc; return vec4(p/res*2.-1.,0.,1.); }`;
const VS_STAR = `#version 300 es
precision highp float; layout(location=0) in vec4 a; ${CAM} uniform float gmst,dpr; uniform vec3 mp; out vec4 c;
void main(){ float ra=a.x-gmst; vec3 d=vec3(cos(a.y)*cos(ra),cos(a.y)*sin(ra),sin(a.y));
  gl_Position=proj(d); float b=dot(ro,d); if(b<0.&&dot(ro,ro)-b*b<1.02) gl_Position=vec4(2.,2.,2.,1.);
  vec3 mv=mp-ro; if(dot(d,mv)>0.&&length(cross(d,mv))<1.12) gl_Position=vec4(2.,2.,2.,1.);
  float l=pow(10.,-.4*(a.z-1.)); float s=clamp(1.35+2.9*pow(l,.32),1.6,8.); gl_PointSize=s*dpr;
  float k=clamp(a.w,-.3,1.6); c=vec4(mix(vec3(.62,.76,1.),vec3(1.,.74,.48),(k+.3)/1.9),clamp(.24+1.5*pow(l,.34),0.,1.)); }`;
const FS_STAR = `#version 300 es
precision mediump float; in vec4 c; out vec4 o;
void main(){ float r=length(gl_PointCoord-.5)*2.; o=vec4(c.rgb*c.a*exp(-r*r*4.)*smoothstep(1.,.7,r),1.); }`;
const VS_LINE = `#version 300 es
precision highp float; layout(location=0) in vec2 a; ${CAM} out float v;
void main(){ vec2 r=radians(a*.01); vec3 p=vec3(cos(r.y)*cos(r.x),cos(r.y)*sin(r.x),sin(r.y));
  v=dot(p,ro)-1.; gl_Position=proj(p-ro); }`;
const FS_LINE = `#version 300 es
precision mediump float; in float v; out vec4 o;
void main(){ if(v<0.) discard; o=vec4(vec3(.8,.82,.86)*.34*smoothstep(0.,.1,v),1.); }`;
const FS_COPY = `#version 300 es
precision highp float; uniform sampler2D t; uniform vec2 k,m; uniform float s; out vec4 o;
// s > 0 : image agrandie, contours raffermis sans dépasser les couleurs voisines
void main(){ vec2 p=min(gl_FragCoord.xy*k,m); vec3 c=textureLod(t,p,0.).rgb; if(s>0.){ vec2 d=1./vec2(textureSize(t,0)); vec3 a=textureLod(t,min(p+vec2(d.x,0.),m),0.).rgb,b=textureLod(t,p-vec2(d.x,0.),0.).rgb,e=textureLod(t,min(p+vec2(0.,d.y),m),0.).rgb,f=textureLod(t,p-vec2(0.,d.y),0.).rgb; c=clamp(c+(c-(a+b+e+f)*.25)*s,min(c,min(min(a,b),min(e,f))),max(c,max(max(a,b),max(e,f)))); } o=vec4(c,1.); }`;
