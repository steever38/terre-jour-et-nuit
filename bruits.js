// Petits sons de l'interface, synthétisés (Web Audio). BRUIT.on se règle dans le menu, puce « Sons ».
const BRUIT=(()=>{
  let c=null,out,noise,verb,on=true,zg=null,zb,zt=0,last={}; try{on=localStorage.getItem('terre-bruits')!=='0'}catch(e){}
  const hz=n=>440*2**((n-69)/12);
  function init(){ if(!on)return false; if(!c){ const C=self.AudioContext||self.webkitAudioContext; if(!C)return false; c=new C(); out=c.createGain();out.gain.value=.8; const k=c.createDynamicsCompressor();k.threshold.value=-16;out.connect(k).connect(c.destination);
      const n=c.sampleRate*2;noise=c.createBuffer(1,n,c.sampleRate);const d=noise.getChannelData(0);for(let i=0;i<n;i++)d[i]=Math.random()*2-1; const ir=c.createBuffer(2,c.sampleRate*1.8,c.sampleRate);for(let h=0;h<2;h++){const a=ir.getChannelData(h);for(let i=0;i<a.length;i++)a[i]=(Math.random()*2-1)*(1-i/a.length)**3;} verb=c.createConvolver();verb.buffer=ir;const w=c.createGain();w.gain.value=.35;verb.connect(w).connect(out); }
    if(c.state!=='running')c.resume(); return true; }
  // note : hauteur (Hz), départ, volume, durée, forme, hauteur finale
  function note(f,t,v,d,type='sine',f2=0,wet=1){ const o=c.createOscillator(),g=c.createGain(),T=c.currentTime+t; o.type=type;o.frequency.setValueAtTime(f,T);if(f2)o.frequency.exponentialRampToValueAtTime(f2,T+d*.8); g.gain.setValueAtTime(0,T);g.gain.linearRampToValueAtTime(v,T+Math.min(.012,d/4));g.gain.exponentialRampToValueAtTime(.0004,T+d); o.connect(g);g.connect(out);if(wet)g.connect(verb);o.start(T);o.stop(T+d+.05); }
  function air(f,f2,d,v,q=1.2,t=0){ const s=c.createBufferSource(),b=c.createBiquadFilter(),g=c.createGain(),T=c.currentTime+t; s.buffer=noise;s.loop=true;b.type='bandpass';b.Q.value=q;b.frequency.setValueAtTime(f,T);b.frequency.exponentialRampToValueAtTime(f2,T+d); g.gain.setValueAtTime(0,T);g.gain.linearRampToValueAtTime(v,T+d*.4);g.gain.linearRampToValueAtTime(0,T+d); s.connect(b).connect(g);g.connect(out);g.connect(verb);s.start(T,Math.random());s.stop(T+d+.05); }
  const cloche=(n,v=.16,d=1.6)=>{note(hz(n),0,v,d);note(hz(n)*2.01,0,v*.35,d*.6);note(hz(n)*3.02,0,v*.14,d*.35);};
  const AST={Sun:43,Mercury:79,Venus:74,Earth:67,Mars:69,Jupiter:48,Saturn:55,Uranus:62,Neptune:58};
  const S={
    clic(){note(1150,0,.07,.06,'sine',700,0);}, oui(){note(740,0,.08,.08,'sine',0,0);note(1110,.055,.08,.11,'sine',0,0);}, non(){note(1000,0,.07,.08,'sine',0,0);note(660,.055,.07,.11,'sine',0,0);},
    ouvre(){note(420,0,.09,.12,'sine',780,0);}, ferme(){note(700,0,.08,.11,'sine',380,0);},
    lieu(){note(hz(76),0,.15,.4);note(hz(83),.07,.12,.55);}, ville(){air(500,2200,.7,.12);note(hz(72),.35,.1,.5);note(hz(79),.45,.1,.9);},
    ciel(){[72,76,79,83,88].forEach((n,i)=>note(hz(n),i*.075,.07,1.5));air(3000,7000,1.1,.035,2);}, sol(){[83,79,72].forEach((n,i)=>note(hz(n),i*.07,.06,.7));}, etoile(){note(hz(91+[0,2,4,7][Math.random()*4|0]),0,.08,1.2);note(hz(103),.03,.025,.7);},
    iss(){note(2525,0,.11,.22,'sine',0,0);air(1800,2300,.55,.07,3,.24);note(2475,.62,.1,.2,'sine',0,0);}, sat(){note(1500,0,.06,.07,'triangle',0,0);note(2000,.1,.05,.09,'triangle',0,0);},
    lune(){cloche(57,.15,2.4);note(hz(64),.12,.07,2);}, seisme(){note(62,0,.5,.9,'sine',34);air(90,60,1,.6,.8);},
    espace(){air(260,1900,1.5,.2);note(70,0,.28,1.6,'sine',140);[60,67,74].forEach((n,i)=>note(hz(n),.55+i*.12,.06,1.8));}, terre(){air(1700,240,1.3,.18);note(150,0,.22,1.3,'sine',68);note(hz(67),.75,.08,1.2);},
    vole(){air(380,1300,.65,.11);}, lecture(){note(hz(67),0,.08,.12,'triangle',0,0);note(hz(74),.07,.08,.16,'triangle',0,0);}, pause(){note(hz(74),0,.07,.1,'triangle',0,0);note(hz(67),.07,.07,.16,'triangle',0,0);}, cran(){note(1700,0,.05,.035,'sine',0,0);}, haut(){note(hz(62),0,.07,.5,'sine',hz(74));}, bas(){note(hz(74),0,.07,.5,'sine',hz(62));}
  };
  return { S, get on(){return on}, get ctx(){return c}, get out(){return out},
    set(v){on=v;try{localStorage.setItem('terre-bruits',v?'1':'0')}catch(e){}if(!v&&zg)zg.gain.value=0;},
    jouer(k,gap=60){ const t=performance.now(); if(t-(last[k]||-1e9)<gap||!S[k]||!init())return; last[k]=last.any=t; S[k](); },
    // un clic générique ne double pas un son plus précis joué au même instant
    clicSi(k,t){ setTimeout(()=>{if(!(last.any>=t))this.jouer(k);},0); },
    planete(k){ if(!init())return; last.any=performance.now(); const n=AST[k]; air(300,1100,.6,.07); cloche(n,n<56?.24:.15,n<56?2.6:1.7); if(k==='Saturn')[67,71,74].forEach((m,i)=>note(hz(m),.18+i*.07,.05,1.4)); if(k==='Jupiter')note(hz(36),0,.3,2); if(k==='Earth')note(hz(74),.14,.09,1.5); if(k==='Sun')air(110,75,1.6,.45,.7); },
    // souffle continu qui suit le pincement : plus aigu vers le sol, plus grave vers l'espace
    zoom(f,h){ if(!init())return; if(!zg){const s=c.createBufferSource();s.buffer=noise;s.loop=true;zb=c.createBiquadFilter();zb.type='bandpass';zb.Q.value=1.6;zg=c.createGain();zg.gain.value=0;s.connect(zb).connect(zg).connect(out);s.start();} const t=c.currentTime,v=Math.min(.42,Math.abs(Math.log(f))*5); zb.frequency.setTargetAtTime(Math.min(2600,Math.max(170,620*h**-.42)),t,.05); zg.gain.cancelScheduledValues(t);zg.gain.setTargetAtTime(v,t,.04);zg.gain.setTargetAtTime(0,t+.09,.13); } };
})();
