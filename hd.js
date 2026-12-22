// Images fines (Sentinel-2) et relief, chargés de près. Deux niveaux : 600 m puis 300 m par pixel, couleur en haut, pentes et eau en bas.
// Variante de l'artefact : {images:[…]}, images h/<x>_<y>.webp de 2 × 2 tuiles du niveau 600 m.
// h/index.json liste, par bloc de 22,5°, les tuiles rangées dans h/<bloc>.bin : [niveau*1e6+ligne*1000+colonne, octets]…
const HD=(()=>{
  const N=18,G={2:[64,32],3:[128,64]}; let gl,aC,aN,ready=false,busy=0,want=[],whole=false,cb=()=>{},dirty=0; const at=new Map(),ko=new Map(),tiles=new Map(),slots=Array(N).fill(null),ix={},tx={},packs=new Map();
  const cv=document.createElement('canvas'); cv.width=cv.height=1024; const c=cv.getContext('2d',{willReadFrequently:true}), c2=document.createElement('canvas'); c2.width=1024;c2.height=1024; const d=c2.getContext('2d',{willReadFrequently:true}), nr=new Uint8Array(512*512*4);
  const par=(t,f)=>{for(const [k,v] of [[gl.TEXTURE_MIN_FILTER,f],[gl.TEXTURE_MAG_FILTER,f],[gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE],[gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE]])gl.texParameteri(t,k,v);};
  function init(g,u,f){ gl=g;cb=f; gl.uniform1i(u.aHD,11);gl.uniform1i(u.aNR,12);gl.uniform1i(u.i2,13);gl.uniform1i(u.i3,14);
    for(const [l,un] of [[2,13],[3,14]]){ ix[l]=new Uint8Array(G[l][0]*G[l][1]*4); tx[l]=gl.createTexture();gl.activeTexture(gl.TEXTURE0+un);gl.bindTexture(gl.TEXTURE_2D,tx[l]);gl.texStorage2D(gl.TEXTURE_2D,1,gl.RGBA8,...G[l]);par(gl.TEXTURE_2D,gl.NEAREST); }
    fetch('h/index.json').then(r=>{if(!r.ok)throw 0;return r.json()}).then(j=>{ if(j.images){ for(const n of j.images){const [X,Y]=n.split('_').map(Number);for(let i=0;i<4;i++)at.set(2e6+(Y*2+(i>>1))*1000+X*2+(i&1),[n,i]);} ready=true;cb();return; } for(const k in j){let o=0;for(let i=0;i<j[k].length;i+=2){at.set(j[k][i],[k,o,j[k][i+1]]);o+=j[k][i+1];}} ready=true;cb(); }).catch(()=>{}); }
  function alloc(){ if(aC)return; const mk=(un,s)=>{const t=gl.createTexture();gl.activeTexture(gl.TEXTURE0+un);gl.bindTexture(gl.TEXTURE_2D_ARRAY,t);gl.texStorage3D(gl.TEXTURE_2D_ARRAY,1,gl.RGBA8,s,s,N);par(gl.TEXTURE_2D_ARRAY,gl.LINEAR);return t;}; aC=mk(11,1024);aN=mk(12,512); }
  const pack=k=>{ if(!packs.has(k)){ if(packs.size>3)packs.delete(packs.keys().next().value); packs.set(k,fetch('h/'+k+'.bin').then(r=>{if(!r.ok)throw Error(r.status);return r.arrayBuffer()}).catch(e=>{packs.delete(k);throw e})); } return packs.get(k); };
  async function bytes(id){ const [k,o,n]=at.get(id); if(!whole){ const r=await fetch('h/'+k+'.bin',{headers:{Range:`bytes=${o}-${o+n-1}`}}); if(r.status===206){const b=await r.arrayBuffer();if(b.byteLength===n)return b;} else r.body&&r.body.cancel().catch(()=>{}); whole=true; } return (await pack(k)).slice(o,o+n); }
  const mos=new Map(), image=n=>{ if(!mos.has(n)){ if(mos.size>3)mos.delete(mos.keys().next().value); mos.set(n,fetch('h/'+n+'.webp').then(r=>{if(!r.ok)throw Error(r.status);return r.blob()}).catch(e=>{mos.delete(n);throw e})); } return mos.get(n); };
  const load=id=>{ const a=at.get(id); return a.length===2?image(a[0]).then(b=>createImageBitmap(b,(a[1]&1)*1024,(a[1]>>1)*2048,1024,2048)):bytes(id).then(b=>createImageBitmap(new Blob([b],{type:'image/avif'}))); };
  function pump(){ for(const id of want){ if(busy>=4)return; if(tiles.has(id))continue; let i=slots.indexOf(null); if(i<0)i=slots.findIndex(s=>!want.includes(s)&&tiles.get(s).on); if(i<0)return;
      if(slots[i]!==null){const o=slots[i];tiles.delete(o);set(o,0,0);} slots[i]=id; const T={i,on:0,f:0}; tiles.set(id,T);busy++;
      load(id).then(im=>{ alloc(); c.drawImage(im,0,0);d.drawImage(im,0,-1024);im.close(); const q=(x,y)=>d.getImageData(x,y,512,512).data,A=q(0,0),B=q(512,0),C=q(0,512); for(let p=0;p<nr.length;p+=4){nr[p]=A[p];nr[p+1]=B[p];nr[p+2]=C[p];}
        gl.pixelStorei(gl.UNPACK_ALIGNMENT,1); gl.activeTexture(gl.TEXTURE11);gl.bindTexture(gl.TEXTURE_2D_ARRAY,aC);gl.texSubImage3D(gl.TEXTURE_2D_ARRAY,0,0,0,i,1024,1024,1,gl.RGBA,gl.UNSIGNED_BYTE,cv); gl.activeTexture(gl.TEXTURE12);gl.bindTexture(gl.TEXTURE_2D_ARRAY,aN);gl.texSubImage3D(gl.TEXTURE_2D_ARRAY,0,0,0,i,512,512,1,gl.RGBA,gl.UNSIGNED_BYTE,nr); T.on=1;cb(); })
      .catch(()=>{ slots[i]=null; if((ko.set(id,(ko.get(id)||0)+1),ko.get(id))>2)at.delete(id); setTimeout(()=>tiles.delete(id),6000); }).finally(()=>{busy--;pump();}); } }
  function set(id,i,f){ const l=Math.floor(id/1e6),p=(Math.floor(id%1e6/1000)*G[l][0]+id%1000)*4; ix[l][p]=i;ix[l][p+1]=f;dirty|=l; }
  // pick(x,y) → [lat, lon] ; px : taille d'un pixel d'écran au sol, en rayons terrestres
  function see(pick,W,H,cx,cy,px){ if(!ready)return; const L=[]; if(px/Math.PI*32256<2)L.push(2); if(px/Math.PI*64512<1.75)L.push(3); if(!L.length){want=[];return;} const s=new Map();
    for(let j=0;j<=16;j++)for(let i=0;i<=8;i++){ const x=W*i/8,y=H*j/16,g=pick(x,y); if(!g)continue; for(const l of L){ const [a,b]=G[l],id=l*1e6+Math.min(b-1,Math.max(0,Math.floor((90-g[0])/180*b)))*1000+Math.min(a-1,Math.max(0,Math.floor((g[1]+180)/360*a))),d=Math.hypot(x-cx,y-cy)+(l===3?W*.12:0); if(at.has(id)&&!(s.get(id)<=d))s.set(id,d); } }
    want=[...s].sort((a,b)=>a[1]-b[1]).slice(0,N).map(a=>a[0]); pump(); }
  function bind(dt){ let go=false; for(const [id,T] of tiles)if(T.on&&T.f<1){T.f=Math.min(1,T.f+dt/320);set(id,T.i,T.f*255);go=true;}
    for(const [l,un] of [[2,13],[3,14]]){ gl.activeTexture(gl.TEXTURE0+un);gl.bindTexture(gl.TEXTURE_2D,tx[l]); if(dirty){gl.pixelStorei(gl.UNPACK_ALIGNMENT,1);gl.texSubImage2D(gl.TEXTURE_2D,0,0,0,...G[l],gl.RGBA,gl.UNSIGNED_BYTE,ix[l]);} } dirty=0;
    gl.activeTexture(gl.TEXTURE11);gl.bindTexture(gl.TEXTURE_2D,null);gl.bindTexture(gl.TEXTURE_2D_ARRAY,aC||null);gl.activeTexture(gl.TEXTURE12);gl.bindTexture(gl.TEXTURE_2D,null);gl.bindTexture(gl.TEXTURE_2D_ARRAY,aN||null); return go; }
  return {init,see,bind,get tiles(){return tiles},get want(){return want},get whole(){return whole},get ready(){return ready}};
})();
