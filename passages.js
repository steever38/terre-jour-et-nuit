// Passages de la Station au-dessus d'un lieu, d'après la trajectoire NASA. Visible à l'œil nu : il fait nuit au sol et la Station est au soleil.
const PASSAGES=(()=>{
  const R=Math.PI/180,E2=.00669438,dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
  function sol(la,lo){ const s=Math.sin(la*R),c=Math.cos(la*R),N=6378.137/Math.sqrt(1-E2*s*s)/6371,x=Math.cos(lo*R),y=Math.sin(lo*R); return {p:[N*c*x,N*c*y,N*(1-E2)*s],h:[c*x,c*y,s],n:[-s*x,-s*y,c],e:[-y,x,0]}; }
  // hauteur et direction de la Station, éclairée ou non, et hauteur du Soleil
  function vue(o,ms,tout){ const q=SAT.issAt(ms),d=q.p.map((v,i)=>v-o.p[i]),l=Math.hypot(...d),r={t:ms,al:Math.asin(dot(d,o.h)/l)/R,est:q.est}; if(tout){ const s=MOON.at(ms).s,k=Math.hypot(...s),u=s.map(v=>v/k); r.az=(Math.atan2(dot(d,o.e),dot(d,o.n))/R+360)%360; r.sol=Math.asin(dot(o.h,u))/R; r.lit=SAT.lit(q.p,u); r.vis=r.lit&&r.sol<-6&&r.al>=10; } return r; }
  const coupe=(f,a,b)=>{ const A=f(a); for(let i=0;i<9;i++){const m=(a+b)/2; if(f(m)===A)a=m;else b=m;} return (a+b)/2; };
  // un passage commence et finit à 10° au-dessus de l'horizon ; a et z sont le début et la fin de la partie visible si elle existe
  async function liste(la,lo,de,fin){ const o=sol(la,lo),L=[],haut=t=>vue(o,t).al>=10; let t=de,rep=performance.now();
    while(t<fin){ if(performance.now()-rep>12){await new Promise(r=>setTimeout(r));rep=performance.now();} const v=vue(o,t); if(v.est)break;
      if(v.al<10){ t+=v.al<-35?6e5:v.al<-12?12e4:2e4; continue; }
      const a=t>de?coupe(haut,t-12e4,t):t; let z=t; while(haut(z)&&z<t+15*6e4)z+=2e4; z=coupe(haut,z-2e4,z);
      const P=[]; for(let k=0;k<=60;k++)P.push(vue(o,a+(z-a)*k/60,1)); const m=P.reduce((x,y)=>y.al>x.al?y:x),V=P.filter(p=>p.vis),p={a,z,m,p:P,vis:false,jour:m.sol>=-6};
      if(V.length>5){ const h=V.reduce((x,y)=>y.al>x.al?y:x); Object.assign(p,{vis:true,va:V[0],vz:V[V.length-1],vm:h}); if(h.al<15)p.vis=false; }
      if(m.al>=15)L.push(p); t=z+30*6e4; }
    return L; }
  return {liste,sol,vue};
})();
