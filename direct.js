// Données en direct : seulement sur le site GitHub Pages (un artefact ne peut pas joindre d'autres sites).
// Une tâche du dépôt les refabrique quatre fois par jour sur la branche « donnees ».
const DIRECT=(()=>{ const on=/\.github\.io$/.test(location.hostname), base='https://raw.githubusercontent.com/steever38/terre-jour-et-nuit/donnees/';
  let p=null,q=null,qt=0; const J=u=>fetch(u).then(r=>{if(!r.ok)throw Error(u);return r.json()});
  return { on, base, idx:()=>on?(p||=J(base+'donnees.json').catch(()=>null)):Promise.resolve(null),
    // séismes de magnitude 2,5 et plus des 7 derniers jours, USGS
    async quakes(){ if(!on||Date.now()-qt<6e5)return q; qt=Date.now(); try{ const d=await J('https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/2.5_week.geojson');
      q=d.features.filter(f=>f.properties.type==='earthquake'&&f.properties.mag!=null).map(f=>{const [lo,la,z]=f.geometry.coordinates;return {t:f.properties.time,m:f.properties.mag,la,lo,z:Math.max(0,z||0)};}).sort((a,b)=>b.m-a.m); }catch(e){qt=Date.now()-54e4;} return q; } };
})();
