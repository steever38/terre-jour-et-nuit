// Ambiance sonore de la visite, entièrement synthétisée (Web Audio), sans fichier audio.
const SOUND=(()=>{
  let c=null,main,out,vox,cur=null,want='',verb,noise,on=true,layer=[],voices=[]; try{on=localStorage.getItem('terre-son')!=='0'}catch(e){}
  const AMB=1.4,LOW=.42; // ambiance seule, ambiance sous la voix
  const hz=n=>440*2**((n-69)/12);
  function init(){ if(c)return; const C=self.AudioContext||self.webkitAudioContext; if(!C)return; c=new C(); main=c.createGain(); main.gain.value=0; const k=c.createDynamicsCompressor(); k.threshold.value=-14; main.connect(k).connect(c.destination); out=c.createGain(); out.gain.value=AMB; out.connect(main); vox=c.createGain(); vox.gain.value=1.15; vox.connect(main); try{navigator.audioSession.type='playback'}catch(e){}
    const n=c.sampleRate*4; noise=c.createBuffer(1,n,c.sampleRate); const d=noise.getChannelData(0); for(let i=0;i<n;i++)d[i]=Math.random()*2-1;
    const ir=c.createBuffer(2,c.sampleRate*3,c.sampleRate); for(let h=0;h<2;h++){const a=ir.getChannelData(h);for(let i=0;i<a.length;i++)a[i]=(Math.random()*2-1)*(1-i/a.length)**3;} verb=c.createConvolver(); verb.buffer=ir; const w=c.createGain(); w.gain.value=.5; verb.connect(w).connect(out); }
  const G=v=>{const g=c.createGain();g.gain.value=v;return g;};
  function nz(type,f,q,vol,lf,depth){ const s=c.createBufferSource(); s.buffer=noise;s.loop=true;s.start(0,Math.random()*3); const b=c.createBiquadFilter(); b.type=type;b.frequency.value=f;b.Q.value=q; const g=G(vol); s.connect(b).connect(g); const st=[s];
    if(lf){const l=c.createOscillator(),d=G(f*depth),v=G(vol*.55);l.frequency.value=lf;l.connect(d).connect(b.frequency);l.connect(v).connect(g.gain);l.start();st.push(l);} return {g,st}; }
  function osc(type,f,vol,det=0){ const o=c.createOscillator();o.type=type;o.frequency.value=f;o.detune.value=det;const g=G(vol);o.connect(g);o.start();return {g,st:[o]}; }
  function ping(f,t,vol,len=1.8,type='sine'){ const o=c.createOscillator(),g=G(0);o.type=type;o.frequency.value=f;o.connect(g);g.connect(out);g.connect(verb);g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(vol,t+.012);g.gain.exponentialRampToValueAtTime(.0001,t+len);o.start(t);o.stop(t+len+.1); }
  function whoosh(ms){ const s=c.createBufferSource(),b=c.createBiquadFilter(),g=G(0),t=c.currentTime,d=ms/1000;s.buffer=noise;s.loop=true;b.type='bandpass';b.Q.value=.9;b.frequency.setValueAtTime(180,t);b.frequency.exponentialRampToValueAtTime(1300,t+d*.5);b.frequency.exponentialRampToValueAtTime(220,t+d);g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(.32,t+d*.45);g.gain.linearRampToValueAtTime(0,t+d);s.connect(b).connect(g).connect(out);g.connect(verb);s.start(t,Math.random()*3);s.stop(t+d+.1); }
  // effets propres à chaque étape
  const FX={
    earth:()=>[nz('lowpass',220,.4,.10,.05,.4)],
    city:()=>[nz('bandpass',420,.5,.05,.09,.3),osc('sine',100,.022),osc('sine',200,.009)],
    river:()=>[nz('bandpass',900,.6,.045,.23,.35),nz('highpass',4200,.5,.008,.6,.1)],
    dark:()=>[nz('lowpass',140,.5,.16,.04,.3),osc('sine',49,.07)],
    aurora:()=>[osc('sine',hz(88),.010,5),osc('sine',hz(91),.008,-6),osc('sine',hz(95),.006,4),nz('bandpass',5200,4,.012,.17,.35)],
    storm:()=>[nz('bandpass',520,1.4,.24,.13,.6),nz('bandpass',950,5,.08,.21,.45),nz('lowpass',110,.6,.32,.07,.3)],
    ocean:()=>[nz('lowpass',620,.4,.17,.11,.6),nz('bandpass',2100,.5,.035,.11,.4)],
    ice:()=>[nz('bandpass',1300,3,.05,.08,.4),osc('sine',hz(86),.007,3)],
    planes:()=>[nz('lowpass',330,.7,.17,.06,.25),osc('sawtooth',74,.010),osc('sawtooth',75.3,.010)],
    radio:()=>[nz('bandpass',1900,1.2,.018,.7,.2),osc('sine',58,.05)],
    sats:()=>[osc('sine',hz(33),.06),nz('bandpass',3000,6,.007,.3,.3)],
    moon:()=>[osc('sine',hz(33),.09),osc('sine',hz(40),.035,4)],
    eclipse:()=>[osc('sine',hz(26),.15),nz('lowpass',170,.8,.2,.05,.4)]
  };
  const CH={earth:[45,52,57,64,71],city:[50,57,62,66,69],river:[47,54,59,62,66],dark:[40,47,52,55,59],aurora:[52,59,64,68,75],storm:[41,48,53,56,60],ocean:[48,55,60,64,67],ice:[53,60,64,67,72],planes:[50,57,61,66,69],radio:[43,50,57,62,66],sats:[45,52,59,64,69],moon:[41,48,55,60,64],eclipse:[38,45,50,53,57]};
  function fadeOut(a,t){ for(const v of a){v.g.gain.cancelScheduledValues(c.currentTime);v.g.gain.setTargetAtTime(0,c.currentTime,t/3);for(const s of v.st)s.stop(c.currentTime+t*2);} }
  let timer=0;
  function bits(k){ clearInterval(timer); const P=CH[k]; timer=setInterval(()=>{ if(!c||document.hidden||c.state!=='running')return; const t=c.currentTime+.05,r=Math.random();
      if(k==='radio'||k==='sats'){ if(r<.5){const f=k==='radio'?1180:900+Math.random()*900;for(let i=0;i<(k==='radio'?3:2);i++)ping(f*(i%2?1.25:1),t+i*.13,.018,.09);} }
      else if(k==='storm'){ if(r<.3){const s=c.createBufferSource(),b=c.createBiquadFilter(),g=G(0);s.buffer=noise;b.type='lowpass';b.frequency.value=130;g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(.6,t+.08);g.gain.exponentialRampToValueAtTime(.001,t+2.8);s.connect(b).connect(g).connect(out);g.connect(verb);s.start(t);s.stop(t+3);} }
      else if(r<.55)ping(hz(P[Math.random()*P.length|0]+(k==='eclipse'||k==='dark'?12:24)),t,k==='aurora'||k==='ice'?.03:.022,2.6); },900); }
  function scene(k){ if(!c||!FX[k])return; fadeOut(layer,1.4);fadeOut(voices,2.2); const t=c.currentTime,rise=(a,d)=>{for(const v of a){const g=v.g,w=G(0);w.gain.linearRampToValueAtTime(1,t+d);g.connect(w);w.connect(out);w.connect(verb);v.g=w;}return a;};
    layer=rise(FX[k](),1.8); voices=rise(CH[k].flatMap((n,i)=>[osc(i<2?'triangle':'sine',hz(n),.034/(1+i*.25),-5),osc('sine',hz(n),.026/(1+i*.25),6)]),2.8); bits(k); [0,1,2].forEach(i=>ping(hz(CH[k][i+1]+24),t+.15+i*.14,.035,2.2)); }
  const vol=v=>{if(c){main.gain.cancelScheduledValues(c.currentTime);main.gain.setTargetAtTime(v,c.currentTime,.2);}}, duck=v=>out.gain.setTargetAtTime(v,c.currentTime,.35);
  // voix off : un fichier par temps du récit
  const lots=new Map(), piste=k=>{ if(!lots.has(k))lots.set(k,fetch('v/'+k+'.mp3').then(r=>{if(!r.ok)throw Error(k);return r.arrayBuffer()}).catch(e=>{lots.delete(k);throw e})); if(lots.size>4)lots.delete(lots.keys().next().value); return lots.get(k); };
  const bufs=new Map(), load=id=>{ if(!bufs.has(id))bufs.set(id,piste(id.replace(/-\d+$/,'')).then(b=>b.slice(...VOIXO[id])).then(b=>c.decodeAudioData(b)).catch(()=>{bufs.delete(id);return null})); if(bufs.size>8)bufs.delete(bufs.keys().next().value); return bufs.get(id); };
  function hush(){ want=''; if(cur){const [s,g]=cur;cur=null;s.onended=null;g.gain.setTargetAtTime(0,c.currentTime,.04);s.stop(c.currentTime+.25);} }
  function say(id,next,cb){ if(!c)return; hush(); want=id; load(id).then(b=>{ if(next)load(next); if(!b||want!==id)return; const s=c.createBufferSource(),g=G(1); s.buffer=b;s.connect(g).connect(vox); cur=[s,g]; duck(LOW); s.onended=()=>{cur=null;duck(AMB);}; s.start(c.currentTime+.12); cb&&cb(); }); }
  return { start(){init();if(!c)return;c.resume();vol(on?1:0);}, say, scene, whoosh:ms=>c&&on&&whoosh(ms), stop(){if(!c)return;clearInterval(timer);hush();duck(AMB);vol(0);fadeOut(layer,.8);fadeOut(voices,.8);layer=[];voices=[];}, end(){if(c){c.resume();hush();duck(AMB);}if(c&&on)[72,67,60].forEach((n,i)=>ping(hz(n),c.currentTime+i*.12,.05,1.6));setTimeout(()=>this.stop(),900);},
    toggle(){on=!on;try{localStorage.setItem('terre-son',on?'1':'0')}catch(e){}vol(on?1:0);return on;}, get on(){return on}, pause(p){if(c)p?c.suspend():c.resume();}, get ctx(){return c}, get out(){return main} };
})();
