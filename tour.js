// Visite guidée. Chaque étape : t date UTC, v heures simulées par seconde, s ambiance, o calques, b temps du récit.
// Chaque temps : x texte, c caméra [lat, lon, altitude], a repères dessinés sur le globe :
//   {n nom, c [lat, lon], r rayon en km}   cercle     {n nom, l [[lat, lon]…], f flèche}   tracé
//   y texte lu si différent de x ; r rotation de caméra (degrés/s) ; sc simulation d'éclipse, q sa progression
//   satellites : g groupes visibles (ordre de SATG), rg orbites tracées, bm signaux vers la ville
//   l lieu en 3D (lieux3d.js, 'ev' par défaut), e sa vue [d'où, hauteur, distance] du début à la fin, at lieu visé, h hauteur visée (km), nt de nuit ; p planète suivie (vide : tout le système), top de haut, real vraies distances
// Après toute modification d'un texte, la voix (v/<id>.mp3 et voice.js) est à régénérer.
const STORM=[[0,52,-47],[6,54,-44],[12,55,-43],[18,57,-35],[24,59,-28]];
const stormAt=ms=>{const h=Math.max(0,Math.min(23.9,(ms-Date.UTC(2026,11,22))/36e5)),i=Math.floor(h/6),k=h/6-i,a=STORM[i],b=STORM[i+1];return [a[1]+(b[1]-a[1])*k,a[2]+(b[2]-a[2])*k];};
const ECL=(()=>{let r=null;return ()=>r||(r=Array.from({length:40},(_,i)=>MOON.shadow(Date.UTC(2027,7,2,8,34)+i*5*6e4)).filter(Boolean));})();
const VISITES=[
{k:'terre',n:'La Terre',S:[
 {id:'0',n:'Bienvenue à bord',c:[18,10,'far'],v:.5,s:'earth',o:{aur:1},b:[
  {x:'Voici la Terre telle qu’on la verrait depuis l’espace, avec le vrai Soleil, les vraies villes et la vraie météo.'},
  {x:'Laissez-vous guider pendant quelques minutes. Vous pouvez mettre en pause, ou passer la visite, à tout moment.'}]},
 {id:'1',n:'Vous êtes ici',home:1,v:0,s:'river',o:{},b:[{x:'',y:'Commençons par chez vous. Regardez quelle heure il est, et si le Soleil est encore levé.'}]},
 {id:'2',n:'La nuit fait le tour du monde',c:[20,20,'far'],t:'2026-12-22T10:00Z',v:1.4,s:'earth',o:{},b:[
  {x:'La Terre tourne sur elle-même, de l’ouest vers l’est. La limite entre le jour et la nuit balaie toute la planète en 24 heures.'},
  {x:'À l’équateur, le sol file à près de 1 670 km/h. Personne ne le sent, car tout bouge avec lui.',a:[{n:'Équateur',l:Array.from({length:37},(_,i)=>[0,i*10-180])}]}]},
 {id:'3',n:'L’Europe allumée',t:'2026-12-22T20:30Z',c:[48,5,.72],v:0,s:'city',o:{},b:[
  {x:'Londres et Paris, deux des plus grandes taches de lumière du continent. Les routes dessinent des étoiles autour d’elles.',a:[{n:'Londres',c:[51.5,-.12],r:75},{n:'Paris',c:[48.86,2.35],r:75}]},
  {x:'La Belgique se repère d’un coup d’œil : elle est très peuplée, et ses autoroutes ont longtemps été éclairées toute la nuit.',a:[{n:'Belgique',c:[50.75,4.5],r:125}]},
  {x:'En Italie, la plaine du Pô forme une longue traînée au pied des Alpes, de Turin à Venise en passant par Milan.',c:[46,9,.5],a:[{n:'Turin',c:[45.07,7.69],r:32},{n:'Milan',c:[45.46,9.19],r:48},{n:'Venise',c:[45.46,12.25],r:32}]}]},
 {id:'4',n:'Le Nil, un ruban de lumière',t:'2026-12-22T19:30Z',c:[27.5,31.5,.36],v:0,s:'river',o:{},b:[
  {x:'Près de 95 % des Égyptiens vivent au bord du fleuve. Autour, le désert reste noir.',a:[{n:'Le Nil',l:[[24.09,32.9],[25,32.87],[25.7,32.64],[26.16,32.72],[26.05,32.2],[26.55,31.7],[27.18,31.18],[28.1,30.75],[29.07,31.1],[30.04,31.23]]}]},
  {x:'Le Caire et son agglomération comptent plus de 20 millions d’habitants. Au nord, le delta s’ouvre en éventail.',c:[29.8,31.2,.24],a:[{n:'Le Caire',c:[30.04,31.24],r:32},{n:'Delta',c:[30.95,31.1],r:78}]},
  {x:'Tout au sud, Assouan et son haut barrage, terminé en 1970, qui retient l’immense lac Nasser.',c:[25,32.3,.28],a:[{n:'Assouan',c:[24.05,32.89],r:30}]}]},
 {id:'5',n:'Une Corée dans le noir',t:'2026-12-22T14:00Z',c:[38,127.5,.27],v:0,s:'dark',o:{},b:[
  {x:'Au Sud, Séoul et sa région rassemblent la moitié des habitants du pays.',a:[{n:'Séoul',c:[37.52,126.95],r:48}]},
  {x:'La ligne tracée ici, c’est la zone démilitarisée : 4 km de large, et une frontière presque infranchissable depuis 1953.',a:[{n:'Zone démilitarisée',l:[[37.78,126.68],[37.95,126.72],[38.13,126.95],[38.3,127.2],[38.32,127.8],[38.36,128.1],[38.62,128.36]]}]},
  {x:'Au Nord, presque tout s’éteint. Seule la capitale, Pyongyang, forme un point lumineux isolé.',a:[{n:'Pyongyang',c:[39.03,125.75],r:32}]}]},
 {id:'6',n:'La moitié de l’humanité',t:'2026-12-22T15:30Z',c:[21,99.4,2.8],v:0,s:'city',o:{},b:[
  {x:'Dans ce cercle vit plus de la moitié de l’humanité : la Chine, l’Inde, l’Indonésie, le Japon et leurs voisins.',a:[{n:'Plus de 4 milliards d’habitants',c:[21.7,99.4],r:3300}]},
  {x:'L’île de Java, à elle seule, compte plus de 150 millions d’habitants, plus que toute la Russie.',c:[-5,109,.7],a:[{n:'Java',l:[[-6.1,105.9],[-5.9,106.9],[-6.5,108.5],[-6.4,110.9],[-6.8,112.7],[-7.7,114.5],[-8.7,114.4],[-8.3,112.5],[-8.1,110.3],[-7.7,108.3],[-7.3,106.4],[-6.6,105.3],[-6.1,105.9]]}]}]},
 {id:'hi',n:'L’Himalaya',t:'2026-12-22T05:30Z',c:[31.5,84.5,.5],v:0,s:'ice',o:{},b:[
  {x:'Voici l’Himalaya, la plus haute chaîne de montagnes du monde. Elle s’étire sur 2 400 km, du Pakistan jusqu’à l’est du Tibet.',a:[{n:'Himalaya',l:[[35.24,74.59],[33.98,76.02],[32.2,77.9],[30.9,79.0],[30.38,79.97],[28.7,83.5],[28.1,85.8],[27.99,86.93],[27.7,88.15],[28.0,90.3],[27.9,92.5],[29.63,95.06]]}]},
  {x:'Elle est née d’une collision. Depuis environ 50 millions d’années, l’Inde s’enfonce sous l’Asie, et la roche se soulève encore de quelques millimètres par an.',c:[28,83.5,.31],a:[{n:'L’Inde avance',f:1,l:[[20.5,79.5],[23.5,80.3],[27.2,81.5]]}]},
  {x:'Au nord, le plateau du Tibet, à plus de 4 500 m d’altitude en moyenne. Au sud, les plaines du Gange, presque au niveau de la mer.',c:[29.5,85.5,.33],a:[{n:'Plateau du Tibet',c:[32.6,87],r:400},{n:'Plaine du Gange',l:[[29.4,78],[27.2,80],[25.6,82],[25.4,84.5],[25.3,87]]}]}]},
 {id:'ev',n:'L’Everest, 8 849 m',t:'2026-12-22T05:30Z',c:[27.99,86.93,.035],v:0,s:'ice',o:{},b:[
  {x:'Et voici l’Everest, reconstitué avec son vrai relief. Son sommet est à 8 849 m, presque l’altitude des avions de ligne.',sc:3,e:[[256,5,14],[285,3,11.5]]},
  {x:'À ses côtés, le Lhotse et le Nuptse forment un fer à cheval autour d’une vallée glaciaire. C’est par là que montent la plupart des alpinistes, côté Népal.',sc:3,e:[[285,3,11.5],[272,17,9.5]],at:[27.975,86.9]},
  {x:'Le 29 mai 1953, Edmund Hillary et Tenzing Norgay atteignent le sommet pour la première fois. Là-haut, chaque respiration apporte trois fois moins d’oxygène qu’au bord de la mer.',sc:3,e:[[272,17,9.5],[300,7,7]]}]},
 {id:'7',n:'Les grands vides',t:'2026-12-22T22:00Z',c:[22,9,2.2],v:0,s:'dark',o:{},b:[
  {x:'Le Sahara couvre environ 9 millions de km², presque la taille des États-Unis. La nuit, il n’en reste qu’un trou noir.',a:[{n:'Sahara',l:[[31,-7],[34,0],[33,8],[30.5,15],[29.5,24],[28,31],[21,36],[17,32],[16,22],[15.5,12],[16.5,2],[17,-8],[18,-15.5],[24,-15],[28,-11],[31,-7]]}]},
  {x:'Même silence au cœur du bassin du Congo, couvert par la deuxième forêt tropicale du monde.',c:[4,20,1.2],a:[{n:'Bassin du Congo',c:[-.5,22],r:650}]}]},
 {id:'8',n:'L’Amazonie, géante verte',t:'2026-12-22T16:00Z',c:[-5,-61,1.2],v:0,s:'river',o:{},b:[
  {x:'La plus grande forêt tropicale du monde s’étend sur neuf pays ou territoires et abrite près de 400 milliards d’arbres.',a:[{n:'Amazonie',c:[-4.5,-62.5],r:1150}]},
  {x:'Manaus, plus de 2 millions d’habitants en pleine forêt. On y arrive surtout en bateau ou en avion.',c:[-3,-58,.5],a:[{n:'Manaus',c:[-3.1,-60.02],r:55}]},
  {x:'L’Amazone apporte à lui seul près d’un cinquième de toute l’eau douce que les fleuves versent dans les océans.',c:[-1.5,-52.5,.6],a:[{n:'L’Amazone',f:1,l:[[-3.1,-59.8],[-3.2,-58.4],[-2.5,-56.8],[-2.2,-55],[-1.6,-52.9],[-1.2,-51.7],[-.1,-50.5]]}]}]},
 {id:'9',n:'Les aurores polaires',t:'2026-12-23T01:00Z',c:[60,-18,1.1],v:0,s:'aurora',o:{aur:1},b:[
  {x:'Des particules venues du Soleil font briller la haute atmosphère, en anneau autour des pôles magnétiques.'},
  {x:'L’Islande est presque toujours sous cet anneau. Le vert vient de l’oxygène, à plus de 100 km d’altitude.',c:[62,-14,.8],a:[{n:'Islande',c:[64.95,-18.6],r:290}]}]},
 {id:'10',n:'Tempête sur l’Atlantique',t:'2026-12-22T03:00Z',c:[51,-40,1],v:.8,s:'storm',o:{wind:1},b:[
  {x:'Le 22 décembre, une dépression traverse l’océan. Suivez son centre : l’air tourne autour dans le sens inverse des aiguilles d’une montre.',a:[{n:'Dépression',c:stormAt,r:560}]},
  {x:'Autour d’elle, les prévisions donnent des vents à plus de 110 km/h. Dans l’hémisphère Sud, elle tournerait dans l’autre sens.',a:[{n:'Dépression',c:stormAt,r:560}]}]},
 {id:'11',n:'Le Gulf Stream',t:'2026-12-22T16:00Z',c:[34,-71,.95],v:0,s:'ocean',o:{cur:1,bg:2},b:[
  {x:'Ce courant chaud sort du détroit de Floride et longe la côte américaine, par endroits à près de 9 km/h.',a:[{n:'Floride',c:[26,-79.8],r:130},{n:'Gulf Stream',f:1,l:[[27,-79.7],[30,-79.9],[32.5,-77.8],[35,-75],[37,-71.5],[38.2,-67.5],[39,-62.5]]}]},
  {x:'Il transporte plus d’eau que tous les fleuves du monde réunis, et contribue à la douceur des hivers en Europe de l’Ouest.',c:[45,-42,1.15],a:[{n:'Vers l’Europe',f:1,l:[[38.2,-67.5],[39.3,-60],[41,-52],[44,-44],[48,-36],[51,-26],[54,-15]]}]}]},
 {id:'12',n:'Le soleil de minuit',t:'2026-12-22T00:00Z',c:[-74,40,1.7],v:1.6,s:'ice',o:{},b:[
  {x:'En décembre, le Soleil tourne autour de l’Antarctique sans jamais se coucher. Au même moment, l’Arctique vit la nuit polaire.',a:[{n:'Pôle Sud',c:[-89.9,0],r:170}]},
  {x:'À la station Vostok, on a mesuré −89,2 °C en juillet 1983 : le record de froid au sol.',c:[-76,95,.9],a:[{n:'Vostok',c:[-78.46,106.84],r:130}]}]},
 {id:'13',n:'Le point le plus isolé du monde',t:'2026-12-22T21:00Z',c:[-47,-123.4,2.2],v:0,s:'ocean',o:{},b:[
  {x:'Le point Nemo, dans le Pacifique Sud. La terre la plus proche est à près de 2 700 km. Aucun autre point des océans n’en est aussi éloigné.',a:[{n:'',c:[-48.88,-123.39],r:2688},{n:'Point Nemo',c:[-48.88,-123.39],r:90}]},
  {x:'Les humains les plus proches sont souvent les astronautes de l’ISS, qui passent 420 km au-dessus. On y fait aussi retomber de vieux engins spatiaux.',a:[{n:'Point Nemo',c:[-48.88,-123.39],r:90}]}]},
 {id:'14',n:'Le trafic aérien',t:'2026-12-22T22:00Z',c:[47,-32,1.7],v:0,s:'planes',o:{planes:1},b:[
  {x:'Des avions simulés sur de vraies lignes. Au-dessus de l’Atlantique Nord, plus d’un millier d’avions passent chaque jour.',a:[{n:'New York',c:[40.7,-73.9],r:170},{n:'Londres',c:[51.5,-.12],r:170}]},
  {x:'Pourquoi cette courbe vers le nord ? Sur un globe, c’est le chemin le plus court entre deux villes.',a:[{n:'5 570 km',l:Array.from({length:25},(_,i)=>{const R=Math.PI/180,p=(a,o)=>[Math.cos(a*R)*Math.cos(o*R),Math.cos(a*R)*Math.sin(o*R),Math.sin(a*R)],a=p(40.7,-73.9),b=p(51.5,-.12),w=Math.acos(a[0]*b[0]+a[1]*b[1]+a[2]*b[2]),f=i/24,v=a.map((q,k)=>(q*Math.sin((1-f)*w)+b[k]*Math.sin(f*w))/Math.sin(w));return [Math.asin(v[2])/R,Math.atan2(v[1],v[0])/R];})}]}]},
 {id:'22',n:'À vous de jouer',c:[25,5,'far'],v:.4,s:'earth',o:{aur:1,bolts:1},b:[
  {x:'Glissez pour tourner, pincez pour zoomer, touchez un lieu pour son heure locale. La barre du bas fait avancer le temps.'},
  {x:'Les vents, les courants, les satellites et la Lune vous attendent dans les boutons à droite. Bon voyage.'}]}
]},
{k:'espace',n:'L’espace',S:[
 {id:'ei',n:'Au-dessus de nos têtes',c:[20,10,'far'],v:.3,s:'radio',o:{iss:1,sats:1},b:[
  {x:'Quittons le sol. Au-dessus de nos têtes, des milliers d’engins tournent autour de la Terre, jour et nuit.',r:3},
  {x:'Nous allons monter de plus en plus haut : la Station spatiale, les satellites, la Lune, puis le Soleil et son éclipse.',r:3}]},
 {id:'15',n:'À bord de la Station spatiale',t:'2026-12-24T02:21Z',c:'iss',v:.1,s:'radio',o:{iss:1},b:[
  {x:'À 28 000 km/h, l’ISS fait le tour de la Terre en une heure et demie, à 420 km d’altitude.'},
  {x:'Ses occupants voient 16 levers de Soleil par jour. Ici, elle suit sa vraie trajectoire du 24 décembre au-dessus de l’Europe.'}]},
 {id:'16',n:'Des milliers de satellites',t:'2026-12-22T12:00Z',c:[28,5,'far'],v:.045,s:'sats',o:{sats:1},b:[
  {x:'Chaque point blanc est un vrai satellite Starlink, à sa vraie place. Il y en a plus de 11 000, à environ 500 km au-dessus de nos têtes.',g:[0,0,1,0,0,0],rg:[2],r:3},
  {x:'Ils font le tour de la Terre en une heure et demie. En violet, les satellites météo et les télescopes, dont Hubble.',c:[12,60,1.9],g:[0,0,1,0,1,1],r:3}]},
 {id:'17',n:'Comment le GPS vous trouve',t:'2026-12-22T14:00Z',v:.12,s:'radio',o:{sats:1},b:[
  {x:'Bien plus haut, à plus de 20 000 km, tournent les satellites GPS américains, en jaune, et Galileo, l’européen, en bleu.',c:['home',38,17],g:[1,1,0,0,0,0],rg:[0,1]},
  {x:'Votre téléphone écoute au moins quatre d’entre eux. En mesurant le temps de trajet de chaque signal, il calcule votre position à quelques mètres près.',c:['home',38,13],g:[1,1,0,0,0,0],bm:1}]},
 {id:'18',n:'L’anneau des immobiles',t:'2026-12-22T12:00Z',v:.5,s:'sats',o:{sats:1},b:[
  {x:'À 36 000 km, les satellites géostationnaires tournent exactement au rythme de la Terre. Vus du sol, ils ne bougent jamais.',c:[24,20,19,-1.0],g:[0,0,0,1,0,0],rg:[3],r:-7.5},
  {x:'C’est pour cela qu’une parabole reste pointée vers le même coin du ciel. Et voici tout ce petit monde réuni.',g:[1,1,1,1,1,1],r:-7.5}]},
 {id:'20',n:'La Lune, notre voisine',t:'2026-12-26T18:00Z',c:'moon',v:.8,s:'moon',o:{},b:[
  {x:'Elle est ici à sa vraie place, à 384 000 km en moyenne, mais dessinée quatre fois plus grosse.'},
  {x:'C’est surtout elle qui soulève les marées. Et elle s’éloigne de nous d’environ 3,8 cm par an.'}]},
 {id:'19',n:'Le Soleil, notre étoile',t:'2026-12-22T17:00Z',c:'sun',v:.5,s:'earth',o:{},b:[
  {x:'Derrière la Terre, voici le Soleil. Sa lumière met un peu plus de 8 minutes à nous parvenir.'},
  {x:'On pourrait y loger plus d’un million de Terres. C’est lui qui fait les jours, les saisons, les vents et les courants.'}]},
 {id:'21',n:'Éclipse totale du 2 août 2027',t:'2027-08-02T08:44Z',v:0,s:'eclipse',o:{},b:[
  {x:'Une éclipse totale, c’est un alignement parfait. La Lune passe devant le Soleil, et son ombre vient toucher la Terre.',sc:1,q:[.62,.07]},
  {x:'Le Soleil est environ 400 fois plus large que la Lune, mais aussi 400 fois plus loin. Vus d’ici, ils ont donc la même taille.',sc:1,q:[.07,-.12]},
  {x:'Le 2 août 2027, cette ombre passera sur le sud de l’Espagne et le nord du Maroc, puis filera vers l’Égypte.',t:'2027-08-02T08:44Z',c:[32,14,1.5],w:[8.75,10],a:[{n:'Trajet de l’ombre',f:1,l:ECL},{n:'Louxor',c:[25.69,32.64],r:90}]},
  {x:'À Louxor, la Lune grignotera le Soleil pendant plus d’une heure. Puis, un dernier éclat, et la nuit tombera en plein jour.',sc:2,q:[[0,-72],[.45,-22],[.75,-6],[.93,-3.35],[1,-3.1]]},
  {x:'Pendant plus de 6 minutes, on verra la couronne du Soleil. Ne regardez jamais une éclipse sans lunettes adaptées, sauf pendant ces minutes de totalité.',sc:2,q:[[0,-3.1],[.12,-2.4],[.7,2.6],[.8,3.2],[.88,4.2],[1,14]]}]},
 {id:'eo',n:'Retour sur Terre',c:[25,5,'far'],v:.4,s:'earth',o:{iss:1,aur:1},b:[
  {x:'Voilà pour notre voisinage. La prochaine fois qu’un point brillant traversera le ciel sans clignoter, ce sera peut-être la Station spatiale.',r:3}]}
]},
{k:'planetes',n:'Les planètes',S:[
 {id:'pi',n:'Le système solaire',v:12,s:'sats',o:{},b:[
  {x:'Éloignons-nous de la Terre. Voici le système solaire : une étoile, et huit planètes qui tournent autour d’elle, toutes dans le même sens.',p:''},
  {x:'Chaque planète est dans sa vraie direction du jour. Les distances sont resserrées et les planètes grossies, sinon on ne verrait presque que du noir.',p:''}]},
 {id:'ps',n:'Le Soleil',v:3,s:'earth',o:{},b:[
  {x:'Au centre, le Soleil. À lui seul, il pèse 99,8 % de la masse de tout le système.',p:'Sun'},
  {x:'Dans son cœur, à 15 millions de degrés, l’hydrogène se transforme en hélium. C’est ce qui le fait briller depuis plus de 4 milliards d’années.',p:'Sun'}]},
 {id:'p1',n:'Mercure',v:.45,s:'dark',o:{},b:[
  {x:'Mercure, la plus petite et la plus rapide. Elle fait le tour du Soleil en 88 jours.',p:'Mercury'},
  {x:'Presque sans air pour garder la chaleur, elle passe de 430 °C le jour à −170 °C la nuit.',p:'Mercury'}]},
 {id:'p2',n:'Vénus',v:.45,s:'storm',o:{},b:[
  {x:'Vénus a presque la taille de la Terre, mais c’est une fournaise : 465 °C, partout, le jour comme la nuit.',p:'Venus'},
  {x:'Son épaisse atmosphère retient la chaleur, comme une serre. Et elle tourne à l’envers : là-bas, le Soleil se lève à l’ouest.',p:'Venus'}]},
 {id:'p3',n:'La Terre',v:.45,s:'earth',o:{},b:[
  {x:'Et nous voici chez nous. Vue d’ici, la Terre est une petite bille bleue, avec la Lune à ses côtés.',p:'Earth',z:2.7},
  {x:'C’est le seul endroit connu où il y a de la vie.',p:'Earth'}]},
 {id:'p4',n:'Mars',v:.45,s:'dark',o:{},b:[
  {x:'Mars, la planète rouge. Sa couleur vient de la rouille contenue dans sa poussière. Il y fait −63 °C en moyenne.',p:'Mars'},
  {x:'Elle porte le plus haut volcan connu, le mont Olympe : près de 22 km de haut, deux fois et demie la hauteur de l’Everest.',p:'Mars'}]},
 {id:'p5',n:'Jupiter',v:.45,s:'storm',o:{},b:[
  {x:'Jupiter, la géante. Toutes les autres planètes réunies tiendraient à l’intérieur.',p:'Jupiter'},
  {x:'Sa Tache rouge est une tempête plus large que la Terre. Et tout autour tournent quatre grandes lunes, découvertes par Galilée en 1610.',p:'Jupiter',z:3.6}]},
 {id:'p6',n:'Saturne',v:.45,s:'ice',o:{},b:[
  {x:'Saturne et ses anneaux, faits de milliards de morceaux de glace et de roche.',p:'Saturn'},
  {x:'Ils s’étendent sur 280 000 km, mais ne font que quelques dizaines de mètres d’épaisseur.',p:'Saturn'}]},
 {id:'p7',n:'Uranus',v:.45,s:'aurora',o:{},b:[
  {x:'Uranus roule sur le côté. À ses pôles, le jour dure 42 ans, et la nuit aussi.',p:'Uranus'},
  {x:'Une seule sonde lui a rendu visite : Voyager 2, en 1986.',p:'Uranus'}]},
 {id:'p8',n:'Neptune',v:.45,s:'ocean',o:{},b:[
  {x:'Neptune, la dernière, est 30 fois plus loin du Soleil que nous. Sa lumière met plus de 4 heures à nous parvenir.',p:'Neptune'},
  {x:'Elle avance si lentement que, depuis sa découverte en 1846, elle n’a bouclé qu’un seul tour du Soleil.',p:'Neptune'}]},
 {id:'pd',n:'Les vraies distances',v:12,s:'sats',o:{},b:[
  {x:'Et voici les vraies distances. Les quatre premières planètes se serrent contre le Soleil. Plus loin, tout devient immense et vide.',p:'',top:1,real:1},
  {x:'Regardons-les tourner, en accéléré. Pendant que la Terre enchaîne les tours, Neptune semble presque immobile.',p:'',top:1,real:1,v:5800}]},
 {id:'po',n:'À vous de jouer',v:12,s:'earth',o:{},b:[
  {x:'À vous d’explorer. Touchez une planète pour ouvrir sa fiche, ou rapprochez-vous de la Terre pour rentrer à la maison.',p:''}]}
]},
{k:'lieux',n:'Les merveilles',S:[
 {id:'li',n:'Merveilles de la Terre',c:[25,5,'far'],v:.4,s:'earth',o:{},b:[
  {x:'Six paysages parmi les plus beaux du monde, reconstitués à partir de vraies images satellite.',r:3}]},
 {id:'mb',n:'Le mont Blanc',t:'2026-06-21T10:00Z',c:[45.84,6.87,0.06],v:0,s:'ice',o:{},b:[
  {x:'Le mont Blanc, le plus haut sommet des Alpes : 4 806 m. Sa calotte de neige change d’épaisseur, alors on le remesure tous les deux ans.',sc:3,l:'mb',e:[[322,8,15],[340,5,11.5]]},
  {x:'En bas, la vallée de Chamonix. La mer de Glace, le plus grand glacier de France, a reculé de plus de 2 km depuis 1850.',sc:3,l:'mb',e:[[340,5,11.5],[374,18,10]],at:[45.88, 6.9]}]},
 {id:'ce',n:'Le Cervin',t:'2026-06-21T08:00Z',c:[45.98,7.66,0.06],v:0,s:'ice',o:{},b:[
  {x:'Le Cervin, 4 478 m, à la frontière entre la Suisse et l’Italie. Ses quatre faces regardent presque exactement les quatre points cardinaux.',sc:3,l:'ce',e:[[24,11,9.5],[48,9,7]]},
  {x:'Il a été gravi pour la première fois le 14 juillet 1865. Quatre des sept alpinistes sont morts pendant la descente.',sc:3,l:'ce',e:[[48,9,7],[80,13,5.2]]}]},
 {id:'fu',n:'Le mont Fuji',t:'2026-06-21T03:00Z',c:[35.36,138.73,0.08],v:0,s:'earth',o:{},b:[
  {x:'Le mont Fuji, 3 776 m, la plus haute montagne du Japon. C’est un volcan actif, dont la dernière éruption date de 1707.',sc:3,l:'fu',e:[[300,7,19],[332,9,14.5]]},
  {x:'Tokyo n’est qu’à une centaine de kilomètres. Par temps clair, on voit le Fuji depuis la ville.',sc:3,l:'fu',e:[[332,9,14.5],[358,17,12]]}]},
 {id:'ki',n:'Le Kilimandjaro',t:'2026-06-21T09:00Z',c:[-3.07,37.36,0.1],v:0,s:'storm',o:{},b:[
  {x:'Le Kilimandjaro, 5 895 m, le toit de l’Afrique. C’est un volcan endormi, posé seul au milieu de la savane.',sc:3,l:'ki',e:[[240,10,18],[208,13,13]]},
  {x:'Au sommet, il reste un peu de glace, à seulement 3 degrés de l’équateur. Plus de 80 % a disparu depuis 1912.',sc:3,l:'ki',e:[[208,13,13],[176,24,8]]}]},
 {id:'gc',n:'Le Grand Canyon',t:'2026-06-21T19:00Z',c:[36.1,-112.1,0.07],v:0,s:'dark',o:{},b:[
  {x:'Le Grand Canyon, en Arizona : 446 km de long et plus de 1 800 m de profondeur, creusés par le fleuve Colorado en 5 à 6 millions d’années.',sc:3,l:'gc',e:[[176,30,14],[205,20,8.5]]},
  {x:'Chaque couche de roche est une page d’histoire. Les plus anciennes, tout au fond, ont près de 2 milliards d’années.',sc:3,l:'gc',e:[[205,20,8.5],[232,16,6]]}]},
 {id:'ri',n:'La baie de Rio',t:'2026-06-21T15:00Z',c:[-22.95,-43.18,0.05],v:0,s:'ocean',o:{},b:[
  {x:'Rio de Janeiro, coincée entre l’océan et la montagne. Le Pain de Sucre, 396 m, garde l’entrée de la baie de Guanabara.',sc:3,l:'ri',e:[[88,20,7],[116,12,3.4]]},
  {x:'Au sommet du Corcovado, à 710 m, se dresse le Christ Rédempteur : 30 m de haut, sans compter son socle.',sc:3,l:'ri',e:[[116,12,3.4],[48,7,.08]],at:[-22.95191,-43.21048]}]},
 {id:'lo',n:'À vous de jouer',c:[25,5,'far'],v:.4,s:'earth',o:{},b:[
  {x:'Vous pouvez y retourner quand vous voulez : touchez Lieux en 3D dans le menu.',r:3}]}
]},
{k:'monuments',n:'Les monuments',S:[
 {id:'mn',n:'Monuments du monde',c:[30,15,'far'],v:.4,s:'earth',o:{},b:[
  {x:'Six monuments célèbres, modélisés en 3D à leur vraie taille, dans leur vrai décor.',r:3}]},
 {id:'te',n:'La tour Eiffel',t:'2026-06-21T10:00Z',c:[48.858,2.294,0.05],v:0,s:'city',o:{},b:[
  {x:'La tour Eiffel, 330 m avec ses antennes. Construite en deux ans pour l’Exposition universelle de 1889, elle devait être démontée vingt ans plus tard.',sc:3,l:'te',e:[[345,12,1.15],[318,9,.62]],h:[.13,.16]},
  {x:'Elle compte 18 000 pièces de fer et 2,5 millions de rivets. La nuit, 20 000 ampoules la font scintiller au début de chaque heure.',sc:3,l:'te',e:[[318,9,.62],[262,14,.5]],h:[.16,.15],nt:1}]},
 {id:'gi',n:'Les pyramides de Gizeh',t:'2026-06-21T09:00Z',c:[29.977,31.133,0.05],v:0,s:'dark',o:{},b:[
  {x:'Les pyramides de Gizeh, près du Caire. Celle de Khéops mesurait 146 m : elle est restée la plus haute construction du monde pendant plus de 3 800 ans.',sc:3,l:'gi',e:[[112,20,2.1],[150,11,1.05]],h:[.05,.05]},
  {x:'Le Sphinx, 73 m de long et 20 m de haut, est taillé directement dans la roche. Il a environ 4 500 ans.',sc:3,l:'gi',e:[[128,12,.30],[72,8,.085]],h:[.012,.010],at:[29.97528,31.1378]}]},
 {id:'tj',n:'Le Taj Mahal',t:'2026-06-21T07:00Z',c:[27.175,78.042,0.05],v:0,s:'river',o:{},b:[
  {x:'Le Taj Mahal, en Inde. L’empereur Shah Jahan l’a fait construire en marbre blanc pour son épouse, morte en 1631.',sc:3,l:'tj',e:[[180,7,.62],[186,4,.25]],h:[.03,.034]},
  {x:'Il mesure 73 m de haut, et environ 20 000 ouvriers y ont travaillé. Le marbre change de couleur avec la lumière du jour.',sc:3,l:'tj',e:[[186,4,.25],[222,13,.20]],h:[.034,.036]}]},
 {id:'cl',n:'Le Colisée',t:'2026-06-21T09:00Z',c:[41.89,12.492,0.05],v:0,s:'city',o:{},b:[
  {x:'Le Colisée, à Rome, ouvert en l’an 80. Il mesure 188 m de long et pouvait accueillir environ 50 000 spectateurs.',sc:3,l:'cl',e:[[352,20,.62],[28,9,.30]],h:[.016,.020]},
  {x:'Sous l’arène, des couloirs et des monte-charges faisaient surgir les gladiateurs et les animaux. Une partie du mur s’est effondrée lors d’un tremblement de terre, en 1349.',sc:3,l:'cl',e:[[150,30,.34],[205,37,.19]],h:[.01,.002]}]},
 {id:'cr',n:'Le Christ Rédempteur',t:'2026-06-21T15:00Z',c:[-22.952,-43.21,0.05],v:0,s:'ocean',o:{},b:[
  {x:'Le Christ Rédempteur, à Rio de Janeiro, au Brésil. La statue mesure 30 m de haut, au sommet du Corcovado, à 710 m d’altitude.',sc:3,l:'ri',e:[[95,6,.11],[52,9,.075]],at:[-22.95191,-43.21048]},
  {x:'Inaugurée en 1931 après neuf ans de travaux, elle ouvre les bras sur 28 m, face à la ville, au Pain de Sucre et à la baie.',sc:3,l:'ri',e:[[52,9,.075],[268,13,.30]],at:[-22.95191,-43.21048]}]},
 {id:'sl',n:'La statue de la Liberté',t:'2026-06-21T15:00Z',c:[40.689,-74.044,0.05],v:0,s:'ocean',o:{},b:[
  {x:'La statue de la Liberté, à New York : 46 m, et 93 m avec son socle. C’est un cadeau de la France, inauguré en 1886.',sc:3,l:'sl',e:[[238,9,.62],[208,5,.24]],h:[.055,.058]},
  {x:'Sa peau de cuivre ne fait que 2,4 mm d’épaisseur et elle est devenue verte avec le temps. Son squelette de fer a été conçu par Gustave Eiffel.',sc:3,l:'sl',e:[[178,5,.16],[148,3,.045]],h:[.066,.074]}]},
 {id:'mf',n:'À vous de jouer',c:[30,15,'far'],v:.4,s:'earth',o:{},b:[
  {x:'Vous pouvez les revoir quand vous voulez : touchez Lieux en 3D dans le menu.',r:3}]}
]}];
let TOUR=VISITES[0].S;
