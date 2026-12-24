// Ce qu'on peut voir cette nuit depuis un lieu : Soleil, Lune, planètes et prochaine éclipse visible.
const SOIR=(()=>{
  const A=self.Astronomy,PL=[['Venus','Vénus',-4],['Jupiter','Jupiter',-5],['Mars','Mars',-7],['Saturn','Saturne',-8],['Mercury','Mercure',-7]];
  const haut=(b,o,ms)=>{const T=A.MakeTime(new Date(ms)),e=A.Equator(b,T,o,true,true),h=A.Horizon(T,o,e.ra,e.dec,'normal');return {al:h.altitude,az:h.azimuth};};
  const bord=(b,o,s,ms,j=1)=>{const r=A.SearchRiseSet(b,o,s,new Date(ms),j);return r?+r.date:0;};
  // la nuit en cours, ou la prochaine s'il fait jour (ou presque)
  function nuit(la,lo,ms){ const o=new A.Observer(la,lo,0),s=haut('Sun',o,ms).al; let lever=bord('Sun',o,1,ms),coucher=0;
    if(s<-.3&&lever&&lever-ms>27e5){ let c=bord('Sun',o,-1,ms-864e5); if(c&&c<ms)coucher=c; else return {o,coucher:ms,lever,de:ms,flou:1}; }
    else { coucher=bord('Sun',o,-1,ms); if(!coucher)return {o,polaire:s<0?'nuit':'jour',de:ms,lever:ms+432e5}; lever=bord('Sun',o,1,coucher); if(!lever)return {o,coucher,polaire:'nuit',de:coucher,lever:coucher+432e5}; }
    const n=A.SearchAltitude('Sun',o,-1,new Date(coucher-6e4),1,-9); return {o,coucher,lever,noir:n&&+n.date<lever?+n.date:0,de:Math.max(ms,coucher)}; }
  // heures où un astre est visible, et bon moment pour le regarder : au plus haut des trois premières heures
  function visible(N,b,sol,mini){ const V=[]; for(let t=N.de;t<=N.lever;t+=6e5){ if(haut('Sun',N.o,t).al>sol)continue; const h=haut(b,N.o,t); if(h.al>=mini)V.push({t,...h}); } if(!V.length)return null;
    const a=V[0],z=V[V.length-1],q=V.filter(v=>v.t<=a.t+108e5).reduce((x,y)=>y.al>x.al?y:x); return {a,z,q}; }
  function planetes(N){ return PL.map(([b,n,s])=>{ const v=visible(N,b,s,8); if(!v)return null; const m=A.Illumination(b,new Date(v.q.t)).mag; return m>1.6?null:{b,n,m,...v}; }).filter(Boolean); }
  function lune(N){ const v=visible(N,'Moon',0,3); return v&&{...v,lever:bord('Moon',N.o,1,N.de,.7),coucher:bord('Moon',N.o,-1,N.de,.7)}; }
  // première éclipse visible d'ici, de Soleil ou de Lune
  function eclipse(la,lo,ms){ const L=ECLIPSE.lieu(la,lo),o=new A.Observer(la,lo,0); let s=null,l=A.SearchLunarEclipse(new Date(ms)); for(let i=0;i<40&&(l.kind==='penumbral'||haut('Moon',o,+l.peak.date).al<5);i++)l=A.NextLunarEclipse(l.peak);
    for(const e of ECLIPSE.liste()){ if(e.t<ms)continue; if(e.t>+l.peak.date)break; const x=ECLIPSE.local(L,e.t); if(x&&x.fv>.02){s={t:e.t,quand:x.tv,x};break;} }
    return s?{sol:1,...s}:{t:+l.peak.date,quand:+l.peak.date,tot:l.kind==='total'}; }
  return {nuit,planetes,lune,eclipse,haut};
})();
