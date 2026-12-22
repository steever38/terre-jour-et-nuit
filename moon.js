// Lune et éclipses. Positions : bibliothèque Astronomy Engine (MIT, Don Cross).
const MOON=(()=>{
  const A=self.Astronomy,D=180/Math.PI,ER=6371,AU=149597870.7; let ck=null,cv=null;
  // Lune et Soleil dans le repère terrestre tournant, en rayons terrestres
  function at(ms){ if(ck===ms)return cv; const t=A.MakeTime(new Date(ms)),r=A.Rotation_EQJ_EQD(t),g=A.SiderealTime(t)*Math.PI/12,c=Math.cos(g),s=Math.sin(g);
    const f=v=>{const q=A.RotateVector(r,v),k=AU/ER;return [(c*q.x+s*q.y)*k,(c*q.y-s*q.x)*k,q.z*k];};
    ck=ms; return cv={m:f(A.GeoMoon(t)),s:f(A.GeoVector(A.Body.Sun,t,true))}; }
  function info(ms){ const d=new Date(ms),ph=A.MoonPhase(d),fr=A.Illumination(A.Body.Moon,d).phase_fraction,v=at(ms).m;
    const n=ph<7||ph>353?'Nouvelle lune':ph<83?'Premier croissant':ph<97?'Premier quartier':ph<173?'Gibbeuse croissante':ph<187?'Pleine lune':ph<263?'Gibbeuse décroissante':ph<277?'Dernier quartier':'Dernier croissant';
    return {ph,fr,n,km:Math.hypot(...v)*ER}; }
  let ev=null;
  function events(ms){ if(ev&&ms>=ev.from&&ms<ev.until)return ev; const d=new Date(ms),full=+A.SearchMoonPhase(180,d,40).date,nw=+A.SearchMoonPhase(0,d,40).date;
    let l=A.SearchLunarEclipse(d); while(l.kind==='penumbral')l=A.NextLunarEclipse(l.peak); let s=A.SearchGlobalSolarEclipse(d); while(s.latitude===undefined)s=A.NextGlobalSolarEclipse(s.peak);
    ev={from:ms,full,nw,lun:{k:l.kind,t:+l.peak.date},sol:{k:s.kind,t:+s.peak.date,la:s.latitude,lo:s.longitude}}; ev.until=Math.min(full,nw,ev.lun.t,ev.sol.t); return ev; }
  // Disque lunaire vu de la Terre, nord en haut
  let px=null,pw=0,ph=0; const load=src=>{const i=new Image();i.src=src;return i.decode().then(()=>{const c=document.createElement('canvas');pw=c.width=256;ph=c.height=128;const x=c.getContext('2d');x.drawImage(i,0,0,256,128);px=x.getImageData(0,0,256,128).data;return i;});};
  const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2],nz=a=>{const l=Math.hypot(...a);return a.map(v=>v/l)},cr=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
  function basis(m){ const f=nz(m),r=nz(cr(f,[0,0,1])); return {f,r,u:cr(r,f)}; }
  function disk(c,ms){ if(!px)return; const N=c.width,x=c.getContext('2d'),im=x.createImageData(N,N),{m,s}=at(ms),B=basis(m),sd=nz(s.map((v,i)=>v-m[i])),L=[dot(sd,B.r),dot(sd,B.u),dot(sd,B.f)],ax=nz(s).map(v=>-v);
    for(let j=0;j<N;j++)for(let i=0;i<N;i++){ const X=(i+.5)/N*2.06-1.03,Y=1.03-(j+.5)/N*2.06,q=X*X+Y*Y,o=(j*N+i)*4; if(q>1.05)continue; const Z=Math.sqrt(Math.max(0,1-q));
      const u=Math.min(255,(.5+Math.atan2(X,Z)/(2*Math.PI))*pw|0),v=Math.min(127,(.5-Math.asin(Math.max(-1,Math.min(1,Y)))/Math.PI)*ph|0),t=Math.pow(px[(v*pw+u)*4]/200,1.7);
      const l=Math.max(0,X*L[0]+Y*L[1]-Z*L[2]); let b=t*Math.pow(l,.55),R=b,G=b,U=b;
      const p=m.map((w,k)=>w+.2725*(B.r[k]*X+B.u[k]*Y-B.f[k]*Z)),al=dot(p,ax); if(al>0){ const e=Math.hypot(...p.map((w,k)=>w-ax[k]*al)),k=Math.max(0,Math.min(1,(e-.70)/.58)),um=e<.72; const z=um?.03:.25+.75*k; R=b*(z+(um?.42:0));G=b*(z+(um?.10:0));U=b*(z+(um?.03:0)); }
      const es=t*.028; im.data[o]=255*Math.min(1,R+es);im.data[o+1]=255*Math.min(1,G+es*1.1);im.data[o+2]=255*Math.min(1,U+es*1.4);im.data[o+3]=255*Math.max(0,Math.min(1,(1-Math.sqrt(q))*N/2+.5)); }
    x.putImageData(im,0,0); }
  // point au sol où tombe l'axe de l'ombre de la Lune (éclipse de Soleil)
  function shadow(ms){ const {m,s}=at(ms),d=nz(m.map((v,i)=>v-s[i])),b=dot(m,d),q=b*b-dot(m,m)+1; if(q<0)return null; const t=-b-Math.sqrt(q),p=m.map((v,i)=>v+d[i]*t); return [Math.asin(p[2])*D,Math.atan2(p[1],p[0])*D]; }
  return {shadow,at,info,events,load,disk,basis,ok:!!A};
})();
