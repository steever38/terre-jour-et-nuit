// Le ciel vu du sol : étoiles, constellations, planètes, Lune et Station, à l'heure de la barre de temps.
const CIEL=(()=>{
  const A=self.Astronomy,R=Math.PI/180,cv=document.getElementById('ciel'),x=cv.getContext('2d'),dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
  const PL=[['Venus','Vénus','#fff6dc'],['Jupiter','Jupiter','#ffe2b8'],['Mars','Mars','#ff9a6b'],['Saturn','Saturne','#f3dc9c'],['Mercury','Mercure','#d8d2c8']];
  let on=false,W=1,H=1,D=1,az=180,al=32,fov=78,obs=null,vo=null,data=null,ST=null,obj=[],sel=null,hits=[],dirty=true,ask=null,seg=[],gold=[],list='',sunAl=0;
  const uv=(ra,de)=>{const c=Math.cos(de*R);return [c*Math.cos(ra*R),c*Math.sin(ra*R),Math.sin(de*R)];};
  // Voie lactée : nappes douces le long du plan galactique
  const MW=(()=>{ const Z=uv(192.86,27.13),X=uv(266.4,-28.94),Y=[Z[1]*X[2]-Z[2]*X[1],Z[2]*X[0]-Z[0]*X[2],Z[0]*X[1]-Z[1]*X[0]],o=[],h=i=>{const s=Math.sin(i*127.1)*43758.5;return s-Math.floor(s);};
    for(let i=0;i<230;i++){ const l=i*360/230+h(i)*3,k=.5+.5*Math.cos(l*R),b=(h(i+500)-.5)*(7+9*k),c=Math.cos(b*R),p=[c*Math.cos(l*R),c*Math.sin(l*R),Math.sin(b*R)]; o.push({v:[0,1,2].map(j=>X[j]*p[0]+Y[j]*p[1]+Z[j]*p[2]),a:.05+.085*k*(.4+h(i+90)),r:5+6*h(i+30)+4*k}); } return o; })();
  const puff=document.createElement('canvas'); puff.width=puff.height=64; { const q=puff.getContext('2d'),g=q.createRadialGradient(32,32,0,32,32,32); g.addColorStop(0,'#b9c6ee');g.addColorStop(.4,'#93a4d866');g.addColorStop(1,'#8090c000'); q.fillStyle=g;q.fillRect(0,0,64,64); }
  const mix=(a,b,t)=>a.map((v,i)=>v+(b[i]-v)*t), rgb=c=>`rgb(${c.map(Math.round)})`;
  const TON=[[-18,[4,6,14],[13,18,32]],[-10,[9,16,38],[38,48,78]],[-5,[24,44,86],[176,116,92]],[0,[52,96,156],[240,178,120]],[8,[44,108,186],[158,202,236]],[90,[34,96,178],[150,200,240]]];
  const tone=a=>{let i=1;while(i<TON.length-1&&a>TON[i][0])i++;const [p,u,h]=TON[i-1],[q,u2,h2]=TON[i],t=Math.min(1,Math.max(0,(a-p)/(q-p)));return [mix(u,u2,t),mix(h,h2,t)];};
  const LIM=[[-18,6.3],[-12,4.6],[-6,1.6],[-1,-2],[3,-4.2]], lim=a=>{ if(a<=-18)return 6.3; for(let i=1;i<LIM.length;i++)if(a<LIM[i][0]){const [p,u]=LIM[i-1],[q,w]=LIM[i];return u+(w-u)*(a-p)/(q-p);} return -5; };
  const col=b=>b<-1?'#b9cdff':b<2?'#d5e0ff':b<6?'#ffffff':b<10?'#fff0d2':b<14?'#ffd9a6':'#ffbe85';
  const hill=a=>1.1+.7*Math.sin(a*R*3+1)+.5*Math.sin(a*R*7+2)+.3*Math.sin(a*R*17)+.16*Math.sin(a*R*41);
  const DIR=['nord','nord-est','est','sud-est','sud','sud-ouest','ouest','nord-ouest'],dir=a=>{const d=DIR[Math.round(((a%360+360)%360)/45)%8];return (/^[eo]/.test(d)?'à l’':'au ')+d;};
  let trace=null; const sph=(a,h)=>{const c=Math.cos(h*R);return [c*Math.cos(a*R),-c*Math.sin(a*R),Math.sin(h*R)];}, azal=v=>[((Math.atan2(-v[1],v[0])/R)%360+360)%360,Math.asin(Math.max(-1,Math.min(1,v[2])))/R];
  function size(){ W=innerWidth;H=innerHeight;D=Math.min(devicePixelRatio||1,2);cv.width=W*D;cv.height=H*D;dirty=true; }
  // positions des astres mobiles pour l'instant affiché
  function bodies(ms){ const T=A.MakeTime(new Date(ms)),o=[]; const add=(b,n,c)=>{ const e=A.Equator(b,T,obs,true,true),h=A.Horizon(T,obs,e.ra,e.dec,'normal'); let m=0;try{m=b==='Moon'||b==='Sun'?0:A.Illumination(b,T).mag;}catch(e){} o.push({b,n,c,az:h.azimuth,al:h.altitude,v:sph(h.azimuth,h.altitude),m}); };
    add('Sun','Soleil','#fff3d0');add('Moon','Lune','#f4f1e6');for(const [b,n,c] of PL)add(b,n,c); o[1].f=A.Illumination('Moon',T).phase_fraction;
    const s=SAT.iss&&SAT.issAt(ms); if(s){ const la=obs.latitude*R,lo=obs.longitude*R,d=s.p.map((q,i)=>q-vo[i]),l=Math.hypot(...d),e=[-Math.sin(lo),Math.cos(lo),0],n=[-Math.sin(la)*Math.cos(lo),-Math.sin(la)*Math.sin(lo),Math.cos(la)],v=[dot(d,n)/l,-dot(d,e)/l,dot(d,vo)/l],h=azal(v); if(h[1]>0)o.push({b:'ISS',n:'ISS',c:'#8dffc4',az:h[0],al:h[1],v,m:-2,lit:SAT.lit(s.p,s.sun||sunFix(ms))}); }
    return o; }
  const sunFix=ms=>{ const T=A.MakeTime(new Date(ms)),e=A.Equator('Sun',T,obs,true,true),g=A.SiderealTime(T)*15; return uv(e.ra*15-g,e.dec); };
  function draw(ms){ dirty=false; if(!obs)return; const T=A.MakeTime(new Date(ms)),M=A.Rotation_EQJ_HOR(T,obs).rot; obj=bodies(ms); sunAl=obj[0].al; const L=lim(sunAl);
    const S=W/4/Math.tan(fov/4*R)*(W>H?H/W*1.25:1),cx=W/2,cy=H*.47,F=sph(az,al),Rt=[-Math.sin(az*R),-Math.cos(az*R),0],U=[-Math.sin(al*R)*Math.cos(az*R),Math.sin(al*R)*Math.sin(az*R),Math.cos(al*R)],ppd=S*R;
    const P=(v,far)=>{const z=1+dot(v,F);if(z<(far?.0008:.12))return null;const k=2*S/z;return [cx+dot(v,Rt)*k,cy-dot(v,U)*k];}, hor=v=>[0,1,2].map(j=>M[0][j]*v[0]+M[1][j]*v[1]+M[2][j]*v[2]), inn=(p,m=0)=>p&&p[0]>-m&&p[0]<W+m&&p[1]>-m&&p[1]<H+m;
    x.setTransform(D,0,0,D,0,0); const [top,ho]=tone(sunAl),yh=cy+2*S*Math.tan(al/2*R),g=x.createLinearGradient(0,yh-Math.max(H,60*ppd),0,yh); g.addColorStop(0,rgb(top));g.addColorStop(.62,rgb(mix(top,ho,.28)));g.addColorStop(1,rgb(ho)); x.fillStyle=g;x.fillRect(0,0,W,H);
    if(sunAl>-15){ const p=P(sph(obj[0].az,Math.max(sunAl,-2))); if(p){const r=70*ppd,a=Math.min(1,(sunAl+15)/12)*.55,q=x.createRadialGradient(p[0],p[1],0,p[0],p[1],r);q.addColorStop(0,`rgba(255,206,140,${a})`);q.addColorStop(1,'rgba(255,170,110,0)');x.fillStyle=q;x.fillRect(0,0,W,H);} }
    x.globalCompositeOperation='lighter'; if(L>4)for(const m of MW){ const p=P(hor(m.v)),r=m.r*ppd; if(!inn(p,r))continue; x.globalAlpha=m.a*Math.min(1,(L-4)/2)*1.5; x.drawImage(puff,p[0]-r,p[1]-r,r*2,r*2); }
    x.globalAlpha=1;x.globalCompositeOperation='source-over'; const boxes=[]; hits=[];
    if(data&&L>1.5){ const f=Math.min(1,(L-1.5)/2.5); x.strokeStyle=`rgba(150,178,235,${.3*f})`;x.lineWidth=1;x.beginPath(); for(const l of data.l){ let q=null; for(const v of l){const p=P(hor(v)); if(p&&q&&(inn(p)||inn(q))){x.moveTo(q[0],q[1]);x.lineTo(p[0],p[1]);} q=p;} } x.stroke();
      // constellation choisie : traits et étoiles dorés
      seg=[]; const G=new Set(data.c.map((c,i)=>c.n===sel?i:-1)),V=[]; x.beginPath(); data.l.forEach((l,i)=>{ let q=null; for(const v of l){const p=P(hor(v)); if(p&&q&&(inn(p)||inn(q))){seg.push([q,p,data.g[i]]);if(G.has(data.g[i])){x.moveTo(q[0],q[1]);x.lineTo(p[0],p[1]);}} if(p&&G.has(data.g[i]))V.push(p); q=p;} });
      if(V.length){ x.lineCap='round'; x.strokeStyle=`rgba(255,200,110,${.22*f})`;x.lineWidth=7;x.stroke(); x.strokeStyle=`rgba(255,208,138,${.95*f})`;x.lineWidth=1.8;x.stroke(); gold=V; } else gold=[]; } else {seg=[];gold=[];}
    if(ST)for(const s of ST){ if(s.m>L)break; const p=P(hor(s.v)); if(!inn(p,4))continue; const k=Math.min(1,(L-s.m)/1.3),r=Math.max(.55,2.75-.42*s.m)*Math.min(1.35,Math.sqrt(78/fov)); x.globalAlpha=k*Math.min(1,1.15-.12*s.m); x.fillStyle=s.c; if(r<.9)x.fillRect(p[0]-r,p[1]-r,r*2,r*2); else {x.beginPath();x.arc(p[0],p[1],r,0,7);x.fill(); if(s.m<1.2){x.globalAlpha=k*.16;x.beginPath();x.arc(p[0],p[1],r*3.2,0,7);x.fill();}} }
    x.globalAlpha=1; for(const p of gold){ x.fillStyle='#ffd08a';x.globalAlpha=.25;x.beginPath();x.arc(p[0],p[1],7,0,7);x.fill();x.globalAlpha=1;x.beginPath();x.arc(p[0],p[1],2.8,0,7);x.fill(); }
    x.textBaseline='middle';
    // sol
    const gd=x.createLinearGradient(0,yh,0,yh+36*ppd),d=Math.max(0,Math.min(1,(sunAl+8)/20)); gd.addColorStop(0,rgb(mix([5,7,11],[42,56,46],d)));gd.addColorStop(1,rgb(mix([2,3,5],[20,28,24],d))); 
    const text=(t,X,Y,f,c,a=1,force)=>{ x.font=f; const w=x.measureText(t).width,b=[X-4,Y-9,X+w+4,Y+9]; if(!force&&(b[0]<2||b[2]>W-2||b[1]<70||boxes.some(o=>b[0]<o[2]&&b[2]>o[0]&&b[1]<o[3]&&b[3]>o[1])))return false; boxes.push(b); x.globalAlpha=a; x.lineWidth=3;x.strokeStyle='#0008';x.strokeText(t,X,Y);x.fillStyle=c;x.fillText(t,X,Y);x.globalAlpha=1; return true; };
    // corps du système solaire puis sol par-dessus, puis étiquettes
    const path=new Path2D(); const gp=[]; for(let a=0;a<360;a+=1.5){const p=P(sph(a,hill(a)),1);if(p)gp.push(p);} path.rect(-10,-10,W+20,H+20); gp.forEach((p,i)=>i?path.lineTo(p[0],p[1]):path.moveTo(p[0],p[1])); path.closePath();
    const vis=[]; for(const o of obj){ o.p=P(o.v); if(o.b==='ISS'&&(!o.lit||sunAl>-3))continue; if(o.al<hill(o.az)-.8||o.b!=='Sun'&&o.b!=='Moon'&&o.b!=='ISS'&&o.m>L+.3)continue; vis.push(o); if(!inn(o.p,60))continue; const [X,Y]=o.p;
      if(o.b==='Sun'){ const r=Math.max(9,ppd*.9),q=x.createRadialGradient(X,Y,r*.6,X,Y,r*5);q.addColorStop(0,'#fff8e0');q.addColorStop(.18,'#ffeeb8aa');q.addColorStop(1,'#ffe0a000');x.fillStyle=q;x.fillRect(X-r*5,Y-r*5,r*10,r*10);x.fillStyle='#fffbe8';x.beginPath();x.arc(X,Y,r,0,7);x.fill();o.r=r; }
      else if(o.b==='Moon'){ const r=o.r=Math.max(10,ppd*1.15),s=obj[0].v,k=dot(s,o.v),t=s.map((q,i)=>q-o.v[i]*k),an=Math.atan2(-dot(t,U),dot(t,Rt)),nite=Math.min(1,Math.max(0,-sunAl/8)); if(nite>0){const q=x.createRadialGradient(X,Y,r*.8,X,Y,r*5);q.addColorStop(0,`rgba(220,228,255,${.34*nite*o.f})`);q.addColorStop(1,'rgba(200,214,255,0)');x.fillStyle=q;x.fillRect(X-r*5,Y-r*5,r*10,r*10);}
        x.save();x.translate(X,Y);x.rotate(an); if(nite>.2){x.fillStyle='#1d2436';x.beginPath();x.arc(0,0,r,0,7);x.fill();} x.fillStyle='#f3f0e4';x.beginPath();x.arc(0,0,r,-Math.PI/2,Math.PI/2);const e=r*(1-2*o.f);x.ellipse(0,0,Math.abs(e),r,0,Math.PI/2,-Math.PI/2,e>0);x.fill();x.restore(); }
      else { const r=o.r=o.b==='ISS'?3.2:Math.max(2.4,4.1-.45*o.m);x.fillStyle=o.c;x.globalAlpha=.2;x.beginPath();x.arc(X,Y,r*3,0,7);x.fill();x.globalAlpha=1;x.beginPath();x.arc(X,Y,r,0,7);x.fill(); } }
    x.fillStyle=gd;x.fill(path,'evenodd');
    for(const o of vis)if(inn(o.p,20)){ const s=o.n===sel; text(o.n,o.p[0]+o.r+7,o.p[1],(s?'600 15':'500 14')+'px Barlow,system-ui,sans-serif',s?'#ffd08a':'#fff',1,true); hits.push({n:o.n,p:o.p,o}); }
    if(data){ if(L>.5)for(const e of data.e){ const v=hor(e.v),h=azal(v); if(h[1]<2||e.m>L-.5)continue; const p=P(v); if(!inn(p))continue; hits.push({n:e.n,p,o:{al:h[1],az:h[0]}}); text(e.n,p[0]+8,p[1],(e.n===sel?'600 13':'400 12')+'px Barlow,system-ui,sans-serif',e.n===sel?'#ffd08a':'#dfe6f7',.85,e.n===sel); }
      if(L>3)for(const c of data.c){ if(c.n!==sel&&c.k>(fov>60?2:3))continue; const v=hor(c.v),h=azal(v); if(h[1]<4)continue; const p=P(v); if(!inn(p))continue; x.font='400 13px Barlow,system-ui,sans-serif'; const w=x.measureText(c.n).width/2; if(text(c.n,p[0]-w,p[1],'400 13px Barlow,system-ui,sans-serif',c.n===sel?'#ffd08a':'#9db4e6',c.n===sel?1:.75,c.n===sel))hits.push({n:c.n,p,o:{al:h[1],az:h[0],c:1}}); } }
    x.textAlign='center'; [['N',0],['NE',45],['E',90],['SE',135],['S',180],['SO',225],['O',270],['NO',315]].forEach(([t,a])=>{ const p=P(sph(a,-3.4)); if(inn(p)){x.font=(t.length<2?'600 17':'500 13')+'px Barlow,system-ui,sans-serif';x.fillStyle=t.length<2?'#fff':'#b8c0ce';x.fillText(t,p[0],p[1]);} }); x.textAlign='left';
    if(sel){ const h=hits.find(h=>h.n===sel); if(h){x.strokeStyle='#ffd08a';x.lineWidth=1.5;x.beginPath();x.arc(h.p[0],h.p[1],h.o.c===1?0:(h.o.r||4)+7,0,7);x.stroke();} }
    if(trace){ let q=null; for(const o of trace){ const p=P(sph(o.az,o.al)); if(q&&p&&inn(p,80)&&inn(q,80)){ x.strokeStyle='#8dffc4';x.globalAlpha=o.vis?.95:.3;x.lineWidth=o.vis?2.4:1.4;x.setLineDash(o.vis?[]:[3,6]);x.beginPath();x.moveTo(q[0],q[1]);x.lineTo(p[0],p[1]);x.stroke(); } q=p; } x.setLineDash([]);x.globalAlpha=1; for(const o of trace)if(o.n){ const p=P(sph(o.az,o.al)); if(!inn(p))continue; x.fillStyle='#8dffc4';x.beginPath();x.arc(p[0],p[1],4,0,7);x.fill(); text(o.n,p[0]-16,p[1]+20,'600 14px Barlow,system-ui,sans-serif','#8dffc4',1,true); } }
    list=vis.filter(o=>o.b!=='Sun'&&o.al>4).sort((a,b)=>a.m-b.m).map(o=>o.b==='Moon'?'la Lune':o.b==='ISS'?'l’ISS':o.n).join(', '); }
  function pickAt(X,Y){ let b=null,m=30; for(const h of hits){const d=Math.hypot(h.p[0]-X,h.p[1]-Y)-(h.o.b?6:0);if(d<m){m=d;b=h;}}
    // sinon, le tracé de constellation le plus proche du doigt
    if(!b){ let t=24; for(const [p,q,i] of seg){const a=q[0]-p[0],c=q[1]-p[1],k=Math.max(0,Math.min(1,((X-p[0])*a+(Y-p[1])*c)/(a*a+c*c||1))),d=Math.hypot(p[0]+a*k-X,p[1]+c*k-Y);if(d<t){t=d;b={n:data.c[i].n};}} }
    sel=b&&b.n!==sel?b.n:null; dirty=true; if(sel)BRUIT.jouer(sel==='ISS'?'iss':sel==='Lune'?'lune':'etoile'); }
  // constellation choisie dont le nom est hors de l'écran
  function cons(ms){ const c=data&&data.c.find(c=>c.n===sel); if(!c)return null; const m=A.Rotation_EQJ_HOR(A.MakeTime(new Date(ms)),obs).rot,h=azal([0,1,2].map(j=>m[0][j]*c.v[0]+m[1][j]*c.v[1]+m[2][j]*c.v[2])); return h[1]>0?{n:c.n,o:{az:h[0],al:h[1],c:1}}:null; }
  // phrase sous le nom du lieu
  function say(ms,hm){ if(sel){ const h=hits.find(h=>h.n===sel)||(o=>o&&{o,n:o.n})(obj.find(o=>o.n===sel))||cons(ms); if(h){ let t=(h.o.c===1?'Constellation : '+h.n:h.n)+', '+dir(h.o.az)+', à '+Math.round(h.o.al)+'° de haut'; if(h.o.b&&h.o.b!=='ISS')try{const r=A.SearchRiseSet(h.o.b,obs,-1,A.MakeTime(new Date(ms)),1.2);if(r)t+=', se couche à '+hm(r.date);}catch(e){} return t; } }
    if(sunAl>-1)return 'Il fait jour. Avancez l’heure pour voir les étoiles.'; return list?'À voir : '+list:'Aucune planète visible à cette heure.'; }
  // prochain moment, dans les 24 h, où l'astre est bien visible de nuit
  function when(c,b,ms){ const o=new A.Observer(c.la,c.lo,0); for(let i=0;i<=144;i++){ const T=A.MakeTime(new Date(ms+i*6e5)),h=k=>{const e=A.Equator(k,T,o,true,true);return A.Horizon(T,o,e.ra,e.dec,'normal').altitude;}; if(h('Sun')<-7&&h(b)>8)return ms+i*6e5; } return 0; }
  function open(c,stars,ms,look){ obs=new A.Observer(c.la,c.lo,0);vo=c.v;on=true;sel=null;fov=78;al=32;cv.hidden=false; if(!ST&&stars)ST=stars.map(s=>({v:uv(s[0]/100,s[1]/100),m:s[2]/10,c:col(s[3])})).sort((a,b)=>a.m-b.m);
    ask||=fetch('ciel.json').then(r=>{if(!r.ok)throw 0;return r.json()}).then(d=>{data={g:d.g,l:d.l.map(l=>{const o=[];for(let i=0;i<l.length;i+=2)o.push(uv(l[i]/100,l[i+1]/100));return o;}),c:d.c.map(a=>({n:a[0],v:uv(a[1]/100,a[2]/100),k:a[3]})),e:d.e.map(a=>({n:a[0],v:uv(a[1]/100,a[2]/100),m:a[3]/10}))};dirty=true;}).catch(()=>{ask=null;});
    size(); const all=bodies(ms),b=look&&all.find(o=>o.n===look)||all.filter(o=>o.b!=='Sun'&&o.b!=='ISS'&&o.al>8).sort((p,q)=>(p.b==='Moon'?-4:p.m)-(q.b==='Moon'?-4:q.m))[0]; az=b?b.az:c.la<0?0:180; if(b)al=Math.min(55,Math.max(26,b.al*.8)); if(look)sel=look; }
  function close(){ on=false;cv.hidden=true; }
  // gestes
  const pts=new Map(); let g0=0,mv=0,t0=0; const body=document.body,two=()=>{const [a,b]=[...pts.values()];return Math.hypot(a[0]-b[0],a[1]-b[1])||1;};
  cv.addEventListener('pointerdown',e=>{cv.setPointerCapture(e.pointerId);pts.set(e.pointerId,[e.clientX,e.clientY]);if(pts.size===1){mv=0;t0=e.timeStamp;}else{mv=99;g0=two();}});
  cv.addEventListener('pointermove',e=>{const p=pts.get(e.pointerId);if(!p)return;const dx=e.clientX-p[0],dy=e.clientY-p[1];p[0]=e.clientX;p[1]=e.clientY;mv+=Math.hypot(dx,dy);const k=fov/W/pts.size; if(mv>8){body.classList.add('moving');az=(az-dx*k/Math.max(.25,Math.cos(al*R))+360)%360;al=Math.min(88,Math.max(8,al+dy*k));} if(pts.size===2){const g=two();fov=Math.min(110,Math.max(18,fov*g0/g));g0=g;} dirty=true;});
  const up=e=>{if(!pts.delete(e.pointerId))return;if(pts.size===2)g0=two();if(!pts.size){body.classList.remove('moving');if(e.type==='pointerup'&&mv<8&&e.timeStamp-t0<500)pickAt(e.clientX,e.clientY);}}; cv.addEventListener('pointerup',up);cv.addEventListener('pointercancel',up);
  function zoom(f){ fov=Math.min(110,Math.max(18,fov*f));dirty=true; }
  cv.addEventListener('keydown',e=>{const k={ArrowLeft:[-6,0],ArrowRight:[6,0],ArrowUp:[0,5],ArrowDown:[0,-5]}[e.key];if(!k)return;az=(az+k[0]+360)%360;al=Math.min(88,Math.max(8,al+k[1]));dirty=true;e.preventDefault();});
  addEventListener('resize',()=>{if(on)size();});
  return {set trace(v){trace=v;dirty=true;},zoom,vue(){zoom(78/fov);},open,close,draw,say,when,get on(){return on},get dirty(){return dirty},get sel(){return sel},get list(){return list},pose(a,b,f){az=a;al=b;fov=f;dirty=true;},get view(){return {az,al,fov,obj,sunAl}}};
})();
