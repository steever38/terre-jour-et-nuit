// Station spatiale (éphéméride officielle NASA) et satellites (éléments orbitaux + dérive due à l'aplatissement de la Terre)
const VS_SAT=`#version 300 es
precision highp float; layout(location=0) in vec4 a; ${CAM} uniform float px,vis[7],ln; uniform vec3 pal[7]; out vec4 c; ${RIB.replace(/vec2 scr[\s\S]*$/,'')}
void main(){ vec3 v=a.xyz-ro; float z=dot(v,cF); int g=int(a.w); if(ln>0.){ gl_Position=proj(v); c=vec4(pal[g],hid(a.xyz)?0.:.55*vis[g]*(1.-2.*fract(a.w))); return; } if(z<.25||vis[g]<.01||hid(a.xyz)){gl_Position=vec4(2.,2.,2.,1.);return;} gl_Position=proj(v); gl_PointSize=px*(g==2?1.:g>=4?2.2:g==3?1.5:2.3)*clamp(4.5/z,.85,2.); c=vec4(pal[g],(g==2?.85:1.)*vis[g]); }`;
const FS_SAT=`#version 300 es
precision mediump float; in vec4 c; uniform highp float ln; out vec4 o; void main(){ if(ln>0.){o=vec4(c.rgb*c.a,0.);return;} float r=length(gl_PointCoord-.5)*2.; o=vec4(c.rgb*c.a*(smoothstep(.55,.25,r)+.35*exp(-r*r*5.)*smoothstep(1.,.7,r)),0.); }`;
const SATG=[['GPS','#ffd257'],['Galileo','#6db7ff'],['Starlink','#e9f1ff'],['Géostationnaires','#ff8f6b'],['Stations','#8dffc4'],['Télescopes, météo','#e59bff'],['Autres','#b9c6dc']];
const SAT=(()=>{
  const A=self.Astronomy,R=Math.PI/180,ER=6378.137,MU=398600.4418,J2=1.08263e-3; let iss=null,IS=[],ES=[],el=null,buf=null,tb=null,src='';
  const gst=ms=>{const n=ms/864e5+2440587.5-2451545;return (((280.46061837+360.98564736629*n)%360+360)%360)*R;};
  const spin=(p,g)=>{const c=Math.cos(g),s=Math.sin(g);return [c*p[0]+s*p[1],c*p[1]-s*p[0],p[2]];};
  let rk=0,rot=null; const eqd=(p,ms)=>{ const k=Math.round(ms/864e5); if(k!==rk||!rot){rk=k;rot=A.Rotation_EQJ_EQD(A.MakeTime(new Date(ms))).rot;} return [0,1,2].map(j=>rot[0][j]*p[0]+rot[1][j]*p[1]+rot[2][j]*p[2]); };
  // éléments moyens -> position inertielle (rayons terrestres)
  function kep(e,ms){ const [inc,ra,ec,ap,M0,n]=e,dt=(ms-e[6])/864e5,nr=n*2*Math.PI/86400,a=Math.cbrt(MU/(nr*nr)),p=a*(1-ec*ec),k=1.5*J2*(ER/p)**2*n*360*dt,ci=Math.cos(inc*R);
    const M=((M0+n*360*dt)%360)*R,O=(ra-k*ci)*R,w=(ap+k*.5*(5*ci*ci-1))*R; let E=M; for(let i=0;i<3;i++)E-=(E-ec*Math.sin(E)-M)/(1-ec*Math.cos(E));
    const x=a*(Math.cos(E)-ec)/6371,y=a*Math.sqrt(1-ec*ec)*Math.sin(E)/6371,cw=Math.cos(w),sw=Math.sin(w),cO=Math.cos(O),sO=Math.sin(O),X=x*cw-y*sw,Y=x*sw+y*cw,si=Math.sin(inc*R);
    return [X*cO-Y*ci*sO,X*sO+Y*ci*cO,Y*si]; }
  // hors éphéméride : orbite déduite du dernier état connu
  function elem(r,v,ms){ const cr=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]],h=cr(r,v),H=Math.hypot(...h),inc=Math.acos(h[2]/H),O=Math.atan2(h[0],-h[1]),cO=Math.cos(O),sO=Math.sin(O),u=Math.atan2((-r[0]*sO+r[1]*cO)*Math.cos(inc)+r[2]*Math.sin(inc),r[0]*cO+r[1]*sO); return [inc/R,O/R,0,0,u/R,15.49,ms]; }
  const away=(o,ms)=>Math.max(0,o.t0-ms,ms-o.t0-o.s[o.s.length-1][0]*1000);
  function issI(ms){ if(!iss)return null; iss=IS.reduce((a,b)=>away(b,ms)<=away(a,ms)?b:a); const s=iss.s,t=(ms-iss.t0)/1000,N=s.length,T=s[N-1][0]; if(t<0||t>T){ const q=t<0?s[0]:s[N-1],m=iss.t0+q[0]*1000,k=t<0?'e0':'e1'; iss[k]=iss[k]||elem(eqd([q[1]/10,q[2]/10,q[3]/10],m),eqd([q[4]/1e4,q[5]/1e4,q[6]/1e4],m),m); return {p:kep(iss[k],ms),est:true}; }
    let a=0,b=N-1; while(b-a>1){const c=a+b>>1; s[c][0]<=t?a=c:b=c;} const P=s[a],Q=s[b],h=Q[0]-P[0]||1,x=(t-P[0])/h,x2=x*x,x3=x2*x,p=[1,2,3].map(i=>((2*x3-3*x2+1)*P[i]/10+(x3-2*x2+x)*h*P[i+3]/1e4+(-2*x3+3*x2)*Q[i]/10+(x3-x2)*h*Q[i+3]/1e4)/6371); return {p:eqd(p,ms),est:false}; }
  function issAt(ms){ const q=issI(ms); if(!q)return null; const p=spin(q.p,gst(ms)),l=Math.hypot(...p); return {p,est:q.est,la:Math.asin(p[2]/l)/R,lo:Math.atan2(p[1],p[0])/R,km:0}; }
  function issInfo(ms){ const a=issAt(ms); if(!a)return null; const l=Math.hypot(...a.p)*6371,s=Math.sin(a.la*R),re=ER*(1-s*s/298.257),q=issI(ms+500).p,o=issI(ms-500).p; a.km=l-re; a.v=Math.hypot(q[0]-o[0],q[1]-o[1],q[2]-o[2])*6371*3600; return a; }
  const ring=ms=>{const g=gst(ms),o=[];for(let i=0;i<=92;i++){const q=issI(ms+(i-46)*6e4);o.push(spin(q.p,g));}return o;};
  const lit=(p,s)=>{const a=p[0]*s[0]+p[1]*s[1]+p[2]*s[2];return a>0||Math.hypot(p[0]-s[0]*a,p[1]-s[1]*a,p[2]-s[2]*a)>1;};
  function pos(ms){ if(!el)return null; if(ES.length>1){ const b=ES.reduce((a,b)=>Math.abs(b.t-ms)<=Math.abs(a.t-ms)?b:a); if(b.el!==el){el=b.el;for(const k in pick)delete pick[k];} } const g=gst(ms),c=Math.cos(g),s=Math.sin(g); for(let i=0;i<el.length;i++){const p=kep(el[i].e,ms),j=i*4;buf[j]=c*p[0]+s*p[1];buf[j+1]=c*p[1]-s*p[0];buf[j+2]=p[2];buf[j+3]=el[i].g;} return buf; }
  // traînées : d'où vient chaque satellite, sur sa trajectoire
  const LAG=[500,500,75,0,75,75,75];
  function trails(ms,ro,F){ if(!buf)return null; const g=gst(ms),c=Math.cos(g),s=Math.sin(g),z=(x,y,w)=>(x-ro[0])*F[0]+(y-ro[1])*F[1]+(w-ro[2])*F[2]; for(let i=0;i<el.length;i++){ const j=i*4,k=i*8,G=el[i].g,l=LAG[G]; let X=buf[j],Y=buf[j+1],Z=buf[j+2]; tb[k]=X;tb[k+1]=Y;tb[k+2]=Z;tb[k+3]=G; if(l){const p=kep(el[i].e,ms-l*1000),x=c*p[0]+s*p[1],y=c*p[1]-s*p[0]; if(z(X,Y,Z)>.3&&z(x,y,p[2])>.3){X=x;Y=y;Z=p[2];}} tb[k+4]=X;tb[k+5]=Y;tb[k+6]=Z;tb[k+7]=G+.499; } return tb; }
  // orbites représentatives d'un groupe : une par plan orbital
  const pick={}; function planes(g){ if(pick[g])return pick[g]; const gap=[34,60,36][g],n=[6,3,10][g],o=[]; for(const e of el){ if(e.g!==g||g===2&&Math.abs(e.e[0]-53)>1.5)continue; const r=((e.e[1]-(g===2?4.98:g?.028:.04)*(e.e[6]-el[0].e[6])/864e5)%360+360)%360; if(o.every(q=>Math.abs(((q.r-r+540)%360)-180)>gap*.9)){o.push({r,e:e.e});if(o.length===n)break;} } return pick[g]=o; }
  function rings(g,ms){ const G=gst(ms); if(g===3)return [Array.from({length:145},(_,i)=>{const a=i*2.5*R;return [6.6184*Math.cos(a),6.6184*Math.sin(a),0];})]; if(!el)return []; return planes(g).map(o=>{const T=864e5/o.e[5];return Array.from({length:101},(_,i)=>spin(kep(o.e,ms+T*(i/100-1)),G));}); }
  const J=u=>fetch(u).then(r=>{if(!r.ok)throw Error(u);return r.json()});
  // jeu du récit (local) et jeu du direct : on prend celui dont la date est la plus proche
  const both=(a,k)=>Promise.all([J(a),DIRECT.idx().then(d=>d&&d[k]?J(DIRECT.base+d[k].f).then(o=>{o.maj=d[k].t;return o;}):null).catch(()=>null)]).then(r=>r.filter(Boolean));
  const loadISS=()=>both('iss.json','iss').then(l=>{IS=l;iss=l[l.length-1];});
  const lire=r=>({g:r[0],n:r[1].replace(/ +/g,' '),e:[r[3],r[4],r[5],r[6],r[7],r[8],r[2]],id:r[9]||r[1],f:r.slice(10)});
  const load=()=>both('sats.json','sats').then(l=>{ ES=l.map(d=>{const e=d.s.map(lire);return {t:Math.max(...d.s.slice(0,40).map(r=>r[2])),el:e,nb:d.starlink};}); const n=Math.max(...ES.map(o=>o.el.length))+1; for(const o of ES)while(o.el.length<n)o.el.push(o.el[o.el.length-1]); src=l[0].src; el=ES[ES.length-1].el; buf=new Float32Array(n*4); tb=new Float32Array(n*8); });
  // un satellite : altitude, vitesse par rapport au centre de la Terre, durée d'un tour, et son trajet sur un tour
  function info(i,ms){ const e=el[i].e,p=kep(e,ms),a=kep(e,ms-500),b=kep(e,ms+500),r=Math.hypot(...p)*6371,s=p[2]*6371/r; return {km:r-ER*(1-s*s/298.257),v:Math.hypot(b[0]-a[0],b[1]-a[1],b[2]-a[2])*6371*3600,tour:1440/e[5]}; }
  function tourDe(i,ms){ const e=el[i].e,T=864e5/e[5],g=gst(ms); return Array.from({length:161},(_,k)=>spin(kep(e,ms+T*(k/160-1)),g)); }
  // la dernière place est réservée à un satellite choisi dans la liste et absent du globe
  const invite=x=>{ for(const o of ES)o.el[o.el.length-1]=x; };
  // catalogue complet des satellites actifs ; sans le direct, ceux du globe
  let cat=null; const catalogue=()=>cat||=DIRECT.idx().then(d=>d&&d.sats&&d.sats.cat?J(DIRECT.base+d.sats.cat).then(o=>o.s.map(lire)):null).catch(()=>null).then(async c=>{ if(c)return c; await ouvrir(); const u=new Set(); return ES[ES.length-1].el.filter(e=>!u.has(e.id)&&u.add(e.id)); }).catch(e=>{cat=null;throw e;});
  const ouvrir=()=>ES.length?Promise.resolve():load();
  const last=()=>{const i=IS[IS.length-1],s=ES[ES.length-1];return {i0:i&&i.t0,i1:i&&i.t0+i.s[i.s.length-1][0]*1000,s:s&&s.t,nb:s&&s.nb};};
  return {invite,catalogue,ouvrir,info,tourDe,issAt,issInfo,ring,lit,pos,trails,rings,loadISS,load,last,get el(){return el},get src(){return src},get iss(){return !!iss}};
})();
// Dessin de la station (vue de dessus), u = taille
function drawISS(x,u,sunlit){ const g=sunlit?['#f3efe6','#d99a3c','#8a5a1e','#c9ced6']:['#7d8492','#5a4a35','#3a2f22','#626a78']; x.lineJoin='miter';
  x.fillStyle=g[3];x.fillRect(-u,-u*.028,u*2,u*.056);
  for(const s of [-1,1])for(const k of [.52,.86])for(const v of [-1,1]){ const X=s*k*u-u*.105,Y=v>0?u*.07:-u*.51; x.fillStyle=g[1];x.fillRect(X,Y,u*.21,u*.44); if(u>18){x.fillStyle=g[2];x.fillRect(X+u*.1,Y,u*.012,u*.44);for(let i=1;i<6;i++)x.fillRect(X,Y+u*.44*i/6,u*.21,u*.008);} }
  x.fillStyle=g[0]; x.fillRect(-u*.06,-u*.36,u*.12,u*.66); x.fillRect(-u*.2,-u*.25,u*.4,u*.1); if(u>18){x.fillStyle=g[3];x.fillRect(-u*.34,u*.06,u*.12,u*.26);x.fillRect(u*.22,u*.06,u*.12,u*.26);x.fillStyle='#0003';x.fillRect(u*.02,-u*.36,u*.04,u*.66);} }
