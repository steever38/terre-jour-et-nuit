// L'appli installée : réserve hors connexion, bouton d'installation, touche retour d'Android
(()=>{ const $=i=>document.getElementById(i), seule=matchMedia('(display-mode:standalone)').matches||navigator.standalone===true, ios=/iPhone|iPad|iPod/.test(navigator.userAgent)||navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1;
  if('serviceWorker' in navigator&&(/\.github\.io$/.test(location.hostname)||location.search.includes('sw')))addEventListener('load',()=>{ const f=()=>navigator.serviceWorker.register('sw.js',{updateViaCache:'none'}).catch(()=>{}); const i=setInterval(()=>{if($('load').classList.contains('off')){clearInterval(i);setTimeout(f,2500);}},700); });
  let inv=null; const montre=v=>{for(const b of ['bi','gi2'])$(b).hidden=!v;};
  if(!seule){ if(ios)montre(true); addEventListener('beforeinstallprompt',e=>{e.preventDefault();inv=e;montre(true);}); addEventListener('appinstalled',()=>{inv=null;montre(false);}); }
  const pose=async()=>{ if(inv){ const e=inv; inv=null; e.prompt(); const r=await e.userChoice.catch(()=>null); if(r&&r.outcome==='accepted')montre(false); else inv=null; } else { $('in').hidden=false; $('inx').focus({preventScroll:true}); } };
  $('bi').onclick=$('gi2').onclick=pose; $('inx').onclick=()=>{$('in').hidden=true;}; $('in').onclick=e=>{if(e.target===$('in'))$('in').hidden=true;};
  $('int').innerHTML=ios?'Dans Safari, touchez <b>Partager</b>, puis <b>Sur l’écran d’accueil</b>.':'Ouvrez le menu <b>⋮</b> du navigateur, puis touchez <b>Installer l’application</b> ou <b>Ajouter à l’écran d’accueil</b>.';
  // appli installée : les petites cartes anciennes (5 Mo) d'avance, une à une, pour les voir hors connexion
  if(seule&&'serviceWorker' in navigator)navigator.serviceWorker.ready.then(()=>setTimeout(async()=>{ const c=navigator.connection; if(c&&(c.saveData||/2g|3g/.test(c.effectiveType)))return; try{ const D=await(await fetch('an/index.json')).json(); for(const a of D.a){ while(document.hidden)await new Promise(r=>setTimeout(r,3000)); await(await fetch('an/s'+String(Math.round(a)).padStart(3,'0')+'.webp')).blob(); await new Promise(r=>setTimeout(r,250)); } }catch(e){} },20000));
  // retour : ferme d'abord ce qui est ouvert, puis quitte
  let gardeH=false; const ouvert=()=>document.querySelector('.dlg:not([hidden]),#pl:not([hidden]),#ec:not([hidden]),#tour:not([hidden]),#an:not([hidden]),#fin:not([hidden])')||/\b(ev|sys|sky)\b/.test(document.body.className);
  const pose1=()=>{ if(!gardeH&&ouvert()){gardeH=true;history.pushState({retour:1},'');} };
  addEventListener('click',()=>setTimeout(pose1,60)); addEventListener('popstate',()=>{ if(!gardeH)return; gardeH=false; if(!ouvert()){return history.back();} if(!$('in').hidden)$('in').hidden=true; else if(!$('tour').hidden)$('tq').click(); else document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true})); setTimeout(pose1,400); });
})();
