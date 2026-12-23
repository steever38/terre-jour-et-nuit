"""Prépare les données en direct de la page : météo, prévisions par lieu, courants, Station spatiale, satellites.
Usage : python maj.py <sortie> <ancien>. Chaque partie qui échoue garde l'ancienne version."""
import datetime as D, html, json, os, random, re, shutil, sys, tarfile, traceback, urllib.request as R
from concurrent.futures import ThreadPoolExecutor
import numpy as np, cv2

OUT, OLD = sys.argv[1], sys.argv[2]
UTC = D.timezone.utc
NOW = D.datetime.now(UTC)
GFS = 'https://noaa-gfs-bdp-pds.s3.amazonaws.com/'
RTOFS = 'https://noaa-nws-rtofs-pds.s3.amazonaws.com/'
PNG = [cv2.IMWRITE_PNG_COMPRESSION, 9]
ms = lambda d: round(d.timestamp() * 1000)


def get(u, h=None, n=4):
    for i in range(n):
        try:
            return R.urlopen(R.Request(u, headers={'User-Agent': 'terre-jour-et-nuit', **(h or {})}), timeout=60).read()
        except Exception as e:
            err = e
    raise err


def ecrire(nom, tete, lignes):
    with open(f'{OUT}/{nom}', 'w', encoding='utf8') as f:
        f.write(tete + ',\n'.join(json.dumps(l, separators=(',', ':'), ensure_ascii=False) for l in lignes) + '\n]}')


def meteo(old):
    """Prévision NOAA GFS à 1 degré : une image toutes les 6 h pendant 5 jours."""
    import eccodes as E
    t = NOW.replace(hour=NOW.hour // 6 * 6, minute=0, second=0, microsecond=0)
    base = lambda c: f'{GFS}gfs.{c:%Y%m%d}/{c:%H}/atmos/gfs.t{c:%H}z.pgrb2.1p00.f'
    for _ in range(6):
        try:
            get(base(t) + '120.idx', n=1); break
        except Exception:
            t -= D.timedelta(hours=6)
    else:
        raise RuntimeError('aucune prévision disponible')
    d = f'm{t:%Y%m%d%H}'
    if old and old['dir'] == d and old.get('nuages') and os.path.isdir(f'{OUT}/{d}'):
        return old
    keys = [':UGRD:10 m above', ':VGRD:10 m above', ':TMP:2 m above', ':PRATE:surface', ':CPRAT:surface', ':TCDC:entire atmosphere:']

    def pas(f):
        u = base(t) + '%03d' % f
        idx = get(u + '.idx').decode().split('\n')[:-1]; o = []
        for k in keys:
            i = next((i for i, l in enumerate(idx) if k in l and 'ave' not in l), None)
            if i is None:
                o.append(np.zeros((181, 360))); continue
            a, b = int(idx[i].split(':')[1]), idx[i + 1].split(':')[1] if i + 1 < len(idx) else ''
            g = E.codes_new_from_message(get(u, {'Range': f'bytes={a}-{int(b) - 1 if b else ""}'}))
            v = E.codes_get_values(g).reshape(181, 360)
            assert E.codes_get(g, 'latitudeOfFirstGridPointInDegrees') == 90
            E.codes_release(g); o.append(np.roll(v, 180, 1))
        return o
    fs = list(range(0, 121, 6))
    with ThreadPoolExecutor(8) as p:
        S = list(p.map(pas, fs))
    if S[0][3].max() == 0:
        S[0][3:5] = S[1][3:5]
    if S[0][5].max() == 0:
        S[0][5] = S[1][5]
    os.makedirs(f'{OUT}/{d}', exist_ok=True)
    q = lambda x: np.clip(np.round(x), 0, 255).astype(np.uint8)
    for i, (u, v, k, pr, cp, nu) in enumerate(S):
        assert 180 < k.min() and k.max() < 335 and np.hypot(u, v).max() < 90
        a = np.dstack([q((k - 273.15 + 70) * 2), q((v + 40) / 80 * 255), q((u + 40) / 80 * 255)])
        b = np.dstack([q(nu * 2.55), q(np.sqrt(cp * 3600 / 20) * 255), q(np.sqrt(pr * 3600 / 20) * 255)])
        cv2.imwrite(f'{OUT}/{d}/{i}.png', np.vstack([a, b]), PNG)
    return {'dir': d, 't0': ms(t), 'step': 6, 'n': len(fs), 'nuages': 1}


def previsions(old):
    """Prévision NOAA GFS à un demi-degré, toutes les 3 h pendant 5 jours, découpée en cases de 10 degrés :
    le téléphone ne charge que la case du lieu touché. Trois étages : température, pluie, nuages ; vent, direction, orage ; altitude du modèle (premier pas seulement).
    Deux calculs par jour, valeurs arrondies à ce que la page affiche, pour que le tout reste léger."""
    import eccodes as E
    t = NOW.replace(hour=NOW.hour // 12 * 12, minute=0, second=0, microsecond=0)
    base = lambda c: f'{GFS}gfs.{c:%Y%m%d}/{c:%H}/atmos/gfs.t{c:%H}z.pgrb2.0p50.f'
    for _ in range(3):
        try:
            get(base(t) + '120.idx', n=1); break
        except Exception:
            t -= D.timedelta(hours=12)
    else:
        raise RuntimeError('aucune prévision disponible')
    d = f'p{t:%Y%m%d%H}'
    if old and old['dir'] == d and old.get('villes') and os.path.isdir(f'{OUT}/{d}'):
        return old
    keys = [r':TMP:2 m above', r':APCP:surface:0-', r':TCDC:entire atmosphere:(anl|\d+ hour fcst)', r':UGRD:10 m above', r':VGRD:10 m above', r':CPRAT:surface:(anl|\d+ hour fcst)', r':HGT:surface:']

    def pas(f):
        u = base(t) + '%03d' % f
        idx = get(u + '.idx').decode().split('\n')[:-1]; o = []
        for k in keys:
            l = [i for i, l in enumerate(idx) if re.search(k, l)]
            if not l or k.startswith(':HGT') and f:
                o.append(np.zeros((361, 720), np.float32)); continue
            i = l[-1]; a, b = int(idx[i].split(':')[1]), idx[i + 1].split(':')[1] if i + 1 < len(idx) else ''
            g = E.codes_new_from_message(get(u, {'Range': f'bytes={a}-{int(b) - 1 if b else ""}'}))
            v = E.codes_get_values(g).reshape(361, 720).astype(np.float32)
            assert E.codes_get(g, 'latitudeOfFirstGridPointInDegrees') == 90
            E.codes_release(g); o.append(np.roll(v, 360, 1))
        return o
    fs = list(range(0, 121, 3))
    with ThreadPoolExecutor(8) as p:
        S = np.array(list(p.map(pas, fs)))  # pas de temps, grandeur, latitude, longitude
    assert 180 < S[:, 0].min() and S[:, 0].max() < 335 and S[:, 6].max() > 4000
    S[1:, 1] = np.maximum(np.diff(S[:, 1], axis=0), 0)  # cumul depuis le début : on garde la pluie des 3 dernières heures
    S[0, 1] = S[1, 1]; S[0, 5] = S[1, 5]
    if S[0, 2].max() == 0:
        S[0, 2] = S[1, 2]
    q = lambda x: np.clip(np.round(x), 0, 255).astype(np.uint8)
    h = np.zeros(S[:, 0].shape, int); h[0] = np.round(S[0, 6] + 500).clip(0, 65535)
    T, P, N, U, V, C = (S[:, i] for i in range(6)); o = np.zeros(T.shape, np.uint8)
    P = np.where(P < .1, 0, np.round(np.sqrt(np.minimum(P, 90)) * 10) * 2)  # racine de la pluie en 3 h, zéro sous 0,1 mm
    Z = np.stack([np.stack([q(np.round(N / 10) * 20), q(P), q(np.round(T - 273.15 + 70) * 2)], -1),
                  np.stack([q((C * 3600 > 1.5) * 200), q(np.round(np.degrees(np.arctan2(-U, -V)) % 360 / 22.5) % 16 * 15), q(np.hypot(U, V)) * 4], -1),
                  np.stack([o, q(h % 256), q(h // 256)], -1)])
    Z = np.concatenate([Z, Z[:, :, :, :1]], 3)  # le méridien 180 des deux côtés
    os.makedirs(f'{OUT}/{d}', exist_ok=True)
    for y in range(18):
        for x in range(36):
            c = Z[:, :, y * 20:y * 20 + 21, x * 20:x * 20 + 21]  # étage, temps, latitude, longitude, couleur
            cv2.imwrite(f'{OUT}/{d}/{y}_{x}.png', c.transpose(0, 2, 1, 3, 4).reshape(63, -1, 3), PNG)
    # température de chaque ville de la carte, corrigée de son altitude (6,5 °C par km) : une colonne par ville, une ligne par pas
    with open(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'cities.json'), encoding='utf8') as f:
        c = json.load(f)
    y = np.array([(90 - x[1]) * 2 for x in c]); x = np.array([(x[2] + 180) * 2 % 720 for x in c]); a = np.array([x[9] for x in c])
    y0 = np.minimum(y.astype(int), 359); x0 = x.astype(int) % 720; x1 = (x0 + 1) % 720; fx = x - x.astype(int); fy = y - y0
    pt = lambda g: (g[..., y0, x0] * (1 - fx) + g[..., y0, x1] * fx) * (1 - fy) + (g[..., y0 + 1, x0] * (1 - fx) + g[..., y0 + 1, x1] * fx) * fy
    cv2.imwrite(f'{OUT}/{d}/villes.png', q((pt(T) - 273.15 + (pt(S[0, 6]) - a) * .0065 + 70) * 2), PNG)
    return {'dir': d, 't0': ms(t), 'step': 3, 'n': len(fs), 'villes': len(c)}


def mer(old):
    """Courants et température de surface : analyse NOAA RTOFS, une fois par jour."""
    import netCDF4
    for k in range(3):
        j = NOW - D.timedelta(days=k); nom = f'mer{j:%Y%m%d}.png'
        if old and old['f'] == nom and os.path.exists(f'{OUT}/{nom}'):
            return old
        u = f'{RTOFS}rtofs.{j:%Y%m%d}/'
        try:
            get(u + 'rtofs_glo.t00z.n-01.archs.b', n=1); get(u + 'rtofs_glo_2ds_n000_ice.nc', {'Range': 'bytes=0-9'}, 1); break
        except Exception:
            continue
    else:
        raise RuntimeError('aucune analyse disponible')
    T = os.environ.get('RUNNER_TEMP', '/tmp')
    R.urlretrieve(u + 'rtofs_glo.t00z.n-01.archs.a.tgz', T + '/a.tgz'); R.urlretrieve(u + 'rtofs_glo_2ds_n000_ice.nc', T + '/ice.nc')
    I, J = 4500, 3298; rec = ((I * J + 4095) // 4096) * 4096 * 4; W, H = 1440, 720; X = {}
    with tarfile.open(T + '/a.tgz') as z:
        f = z.extractfile(next(m for m in z if m.name.endswith('.a'))); at = 0
        for n in (10, 11, 12, 13, 15):  # vitesses moyennes puis de surface, température
            while at < n * rec:
                at += len(f.read(min(1 << 24, n * rec - at)))
            a = np.frombuffer(f.read(I * J * 4), '>f4').astype(np.float32).reshape(J, I); at += I * J * 4
            a[a > 1e20] = np.nan; X[n] = a
    os.remove(T + '/a.tgz')
    u, v, t = X[10] + X[12], X[11] + X[13], X[15]
    with np.errstate(all='ignore'):
        u = np.nanmean([u, np.roll(u, -1, 1)], 0); v = np.nanmean([v, np.vstack([v[1:], v[-1:]])], 0)
    d = netCDF4.Dataset(T + '/ice.nc'); la = np.ma.filled(d['Latitude'][:], np.nan).astype(float); lo = np.ma.filled(d['Longitude'][:], np.nan).astype(float)
    dl = (np.roll(lo, -1, 1) - lo + 540) % 360 - 180; an = np.arctan2(np.roll(la, -1, 1) - la, dl * np.cos(np.radians(la)))
    e = u * np.cos(an) - v * np.sin(an); n = u * np.sin(an) + v * np.cos(an)
    ok = np.isfinite(e + n + t) & np.isfinite(la) & (np.abs(la) <= 90)
    x = (((lo[ok] + 180) % 360) / 360 * W).astype(int) % W; y = ((90 - la[ok]) / 180 * H).astype(int).clip(0, H - 1); k = y * W + x
    c = np.bincount(k, minlength=W * H).astype(float)
    g = [(np.bincount(k, a[ok], W * H) / np.maximum(c, 1)).reshape(H, W).astype(np.float32) for a in (e, n, t)]
    m = (c.reshape(H, W) > 0).astype(np.float32); assert .5 < m.mean() < .85
    b = cv2.blur(m, (3, 3)); trou = (m == 0) & (b > .45)
    for i in range(3):
        g[i] = np.where(trou, cv2.blur(g[i] * m, (3, 3)) / np.maximum(b, 1e-6), g[i])
    m = np.maximum(m, trou); T2 = g[2].copy(); mm = m.copy()
    for s in (3, 7, 15):
        b = cv2.blur(mm, (s, s)); q = cv2.blur(T2 * mm, (s, s)) / np.maximum(b, 1e-6); z = (mm == 0) & (b > 0); T2[z] = q[z]; mm[z] = 1
    enc = lambda a: np.clip(np.round(128 + np.sign(a) * np.sqrt(np.abs(a) / 2.5) * 127), 1, 255)
    o = np.dstack([np.where(mm > 0, np.clip((T2 + 3) * 6.8, 1, 255), 0), np.where(m > 0, enc(g[1]), 0), np.where(m > 0, enc(g[0]), 0)]).astype(np.uint8)
    cv2.imwrite(f'{OUT}/{nom}', o, PNG)
    return {'f': nom, 't': ms(j.replace(hour=0, minute=0, second=0, microsecond=0))}


def station(old):
    """Trajectoire officielle NASA de la Station spatiale."""
    r = []
    for l in get('https://nasa-public-data.s3.amazonaws.com/iss-coords/current/ISS_OEM/ISS.OEM_J2K_EPH.txt').decode().splitlines():
        m = re.match(r'(20\d\d-\d\d-\d\dT[\d:.]+) (.+)$', l.strip())
        v = [float(x) for x in m[2].split()] if m else []
        if len(v) == 6:
            r.append((D.datetime.fromisoformat(m[1]).replace(tzinfo=UTC).timestamp(), v))
    assert len(r) > 500
    ecrire('iss.json', '{"t0":%d,"s":[\n' % (r[0][0] * 1000), [[round(t - r[0][0])] + [round(x * 10) for x in v[:3]] + [round(x * 1e4) for x in v[3:]] for t, v in r])
    return {'f': 'iss.json', 't': ms(NOW)}


def une_grille(u, cle):
    """Un seul champ d'un fichier GFS à un demi-degré, longitudes de -180 à 179,5."""
    import eccodes as E
    idx = get(u + '.idx').decode().split('\n')[:-1]
    i = next(i for i, l in enumerate(idx) if cle in l); a, b = int(idx[i].split(':')[1]), idx[i + 1].split(':')[1] if i + 1 < len(idx) else ''
    g = E.codes_new_from_message(get(u, {'Range': f'bytes={a}-{int(b) - 1 if b else ""}'}))
    v = E.codes_get_values(g).reshape(361, 720).astype(np.float32); E.codes_release(g)
    return np.roll(v, 360, 1)


def km(a, b, c, d):
    a, b, c, d = map(np.radians, (a, b, c, d))
    return 6371 * 2 * np.arcsin(np.sqrt(np.clip(np.sin((c - a) / 2) ** 2 + np.cos(a) * np.cos(c) * np.sin((d - b) / 2) ** 2, 0, 1)))


def cyclones(old):
    """Cyclones en cours : fiches officielles « tcvitals » (NHC, JTWC) des 6 derniers jours, puis trajet suivi dans le modèle GFS."""
    t0 = NOW.replace(hour=NOW.hour // 6 * 6, minute=0, second=0, microsecond=0)

    def lire(t):
        try:
            return t, get(f'{GFS}gfs.{t:%Y%m%d}/{t:%H}/atmos/gfs.t{t:%H}z.syndata.tcvitals.tm00', n=2).decode()
        except Exception:
            return t, None
    with ThreadPoolExecutor(8) as p:
        L = list(p.map(lire, [t0 - D.timedelta(hours=6 * k) for k in range(25)]))
    lus = [t for t, x in L if x is not None]
    if not lus:
        raise RuntimeError('aucune fiche de cyclone lisible')
    C = {}
    for t, x in L:
        for l in (x or '').splitlines():
            f = l.replace(':', ' ').split()
            if len(f) < 14 or not re.fullmatch(r'\d\d[A-Z]', f[1]) or int(f[1][:2]) >= 80:
                continue
            if not re.fullmatch(r'\d{8}', f[3]) or not re.fullmatch(r'\d+[NS]', f[5]) or not re.fullmatch(r'\d+[EW]', f[6]):
                continue
            la, lo = (float(v[:-1]) / 10 * (-1 if v[-1] in 'SW' else 1) for v in f[5:7])
            q = D.datetime.strptime(f[3] + f[4], '%Y%m%d%H%M').replace(tzinfo=UTC)
            C.setdefault(f[1], {'n': f[2]})
            if t == max(lus): C[f[1]]['actif'] = 1
            C[f[1]].setdefault('p', {})[ms(q)] = [ms(q), la, lo, max(0, int(f[12])), int(f[9]) if int(f[9]) > 800 else 0]
            if q == max(D.datetime.fromtimestamp(k / 1000, UTC) for k in C[f[1]]['p']):
                C[f[1]]['n'] = f[2]
    C = {k: c for k, c in C.items() if c.get('actif')}
    c = NOW.replace(hour=NOW.hour // 6 * 6, minute=0, second=0, microsecond=0)
    base = lambda c: f'{GFS}gfs.{c:%Y%m%d}/{c:%H}/atmos/gfs.t{c:%H}z.pgrb2.0p50.f'
    G = None
    if C:
        for _ in range(6):
            try:
                get(base(c) + '120.idx', n=1); break
            except Exception:
                c -= D.timedelta(hours=6)
        with ThreadPoolExecutor(8) as p:
            G = list(p.map(lambda f: une_grille(base(c) + '%03d' % f, ':PRMSL:mean sea level:') / 100, range(0, 121, 3)))
    LA, LO = np.meshgrid(90 - np.arange(361) / 2, np.arange(720) / 2 - 180, indexing='ij'); s = []
    for k, x in C.items():
        P = [x['p'][t] for t in sorted(x['p'])]; prev = []; fin = 0
        # dépression la plus creuse près de la position attendue, de 3 h en 3 h
        la, lo = P[-1][1:3]; v = (0, 0); tt = P[-1][0]
        if len(P) > 1 and P[-1][0] > P[-2][0]:
            u = 3 * 36e5 / (P[-1][0] - P[-2][0]); v = ((la - P[-2][1]) * u, ((lo - P[-2][2] + 540) % 360 - 180) * u)
        for i, g in enumerate(G):
            t = ms(c) + i * 3 * 3600000
            if t <= P[-1][0]:
                continue
            n = (t - tt) / 108e5; a, b = la + v[0] * n, (lo + v[1] * n + 540) % 360 - 180
            d = km(a, b, LA, LO); z = np.where(d < 260, g, 9999); j = np.unravel_index(z.argmin(), z.shape); creux = float(np.median(g[(d > 550) & (d < 750)]) - z.min())
            if creux < 2.5 or abs(a) > 62:
                fin = t; break
            m = km(LA[j], LO[j], LA, LO) < 90; w = (g[m].max() - g[m]) + .05
            na = float((LA[m] * w).sum() / w.sum()); nb = float(LO[j] + (((LO[m] - LO[j] + 540) % 360 - 180) * w).sum() / w.sum()); nb = (nb + 540) % 360 - 180
            v = (.5 * v[0] + .5 * (na - la) / n, .5 * v[1] + .5 * ((nb - lo + 540) % 360 - 180) / n); la, lo, tt = na, nb, t; prev.append([t, round(la, 2), round(lo, 2), round(creux)])
        s.append({'id': k, 'n': x['n'], 'p': P, 'f': prev, 'fin': fin})
    ecrire('cyclones.json', '{"t":%d,"c":%d,"s":[\n' % (ms(max(lus)), ms(c)), s)
    return {'f': 'cyclones.json', 't': ms(NOW), 'n': len(s)}


PAYS = {'United States': 'États-Unis', 'Japan': 'Japon', 'Indonesia': 'Indonésie', 'Russia': 'Russie', 'Peru': 'Pérou', 'Ecuador': 'Équateur', 'Colombia': 'Colombie', 'Chile': 'Chili', 'Mexico': 'Mexique', 'Italy': 'Italie', 'Iceland': 'Islande', 'Papua New Guinea': 'Papouasie-Nouvelle-Guinée', 'New Zealand': 'Nouvelle-Zélande', 'DR Congo': 'République démocratique du Congo', 'Ethiopia': 'Éthiopie', 'Tanzania': 'Tanzanie', 'France': 'France', 'Spain': 'Espagne', 'Portugal': 'Portugal', 'Greece': 'Grèce', 'Antarctica': 'Antarctique', 'India': 'Inde', 'Solomon Islands': 'Îles Salomon', 'Cameroon': 'Cameroun', 'Cape Verde': 'Cap-Vert', 'Eritrea': 'Érythrée', 'Saint Vincent and the Grenadines': 'Saint-Vincent-et-les-Grenadines', 'Turkey': 'Turquie', 'Iran': 'Iran', 'Argentina': 'Argentine', 'Comoros': 'Comores', 'South Korea': 'Corée du Sud', 'China': 'Chine', 'Undersea Features': 'fond de l’océan', 'United Kingdom': 'Royaume-Uni'}


def volcans(old):
    """Rapport hebdomadaire Smithsonian / USGS : seuls quelques faits sûrs sont repris, en français."""
    x = get('https://volcano.si.edu/news/WeeklyVolcanoRSS.xml').decode('latin1'); s = []
    faits = [(r'lava (flow|fountain|effusion)|effusion of|effusive', 'Coulées ou fontaines de lave'), (r'ash plume|ash-and|ash emission|gas-and-ash|ash from', 'Panaches de cendres'), (r'\bexplosions?\b|explosive', 'Explosions'), (r'pyroclastic', 'Nuées ardentes'), (r'avalanche', 'Avalanches de roches brûlantes'),
             (r'incandescen', 'Lueurs visibles au sommet'), (r'\bsteam|gas-and-steam|white plume|discolou?red water', 'Vapeur et gaz'), (r'lahar', 'Coulées de boue'), (r'earthquake|seismic (event|network)|tremor', 'Secousses')]
    for i in re.findall('<item>(.*?)</item>', x, re.S):
        t = html.unescape(re.search('<title>(.*?)</title>', i, re.S)[1]); m = re.match(r'(.+?) \(([^)]+)\) - Report for (.+?) - (.+)$', t); g = re.search(r'<georss:point>\s*([-\d.]+)\s+([-\d.]+)', i)
        if not m or not g:
            continue
        b = re.sub('<[^>]+>', ' ', html.unescape(re.search('<description>(.*?)</description>', i, re.S)[1])).split('Source')[0]
        oui = ' '.join(p for p in re.split(r'(?<=[.;])\s', b) if not re.search(r'\b(no|not|none|without|warned|advised)\b', p, re.I))
        F = [f for k, f in faits if re.search(k, oui, re.I)][:3]
        c = re.findall(r'Aviation Color Code (?:was |is )?(?:\w+ ){0,3}?(?:at |to |from \w+ to )?(Green|Yellow|Orange|Red)\b', b); h = re.findall(r'(?:rose|rising)(?: as high as| to| up to)? ([\d.,]+-)?([\d.,]+) (k?m) (?:\([^)]*\) )?above the (?:summit|crater|vent|dome)', oui)
        hm = max([float(v.replace(',', '')) * (1000 if w == 'km' else 1) for _, v, w in h] or [0])
        nom = {'Aira': 'Sakurajima', 'Ioto': 'Iwo Jima', 'Krakatau': 'Krakatoa'}.get(m[1], m[1])
        s.append({'n': nom, 'p': PAYS.get(m[2], m[2]), 'la': float(g[1]), 'lo': float(g[2]), 'e': 0 if 'Eruptive' in m[4] else 1, 'nv': int(m[4].startswith('New')), 'f': F, 'c': c[-1][0] if c else '', 'h': round(hm)})
    assert s
    ecrire('volcans.json', '{"s":[\n', s)
    return {'f': 'volcans.json', 't': ms(NOW), 'n': len(s)}


def feux(old):
    """Points chauds NASA FIRMS (VIIRS, 24 h), regroupés en foyers ; seuls les plus étendus et les plus puissants sont gardés."""
    x = [l.split(',') for l in get('https://firms.modaps.eosdis.nasa.gov/data/active_fire/noaa-20-viirs-c2/csv/J1_VIIRS_C2_Global_24h.csv').decode().splitlines()]
    k = {n: i for i, n in enumerate(x[0])}; x = [l for l in x[1:] if len(l) == len(x[0]) and l[k['confidence']] != 'low']
    a = np.array([[float(l[k['latitude']]), float(l[k['longitude']]), float(l[k['frp']])] for l in x]); t = np.array([ms(D.datetime.strptime(l[k['acq_date']] + l[k['acq_time']].zfill(4), '%Y-%m-%d%H%M').replace(tzinfo=UTC)) for l in x])
    R0 = 50; g = np.zeros((180 * R0, 360 * R0), np.uint8); y = ((90 - a[:, 0]) * R0).astype(int).clip(0, 180 * R0 - 1); X = ((a[:, 1] + 180) * R0).astype(int) % (360 * R0); g[y, X] = 1
    n, lab = cv2.connectedComponents(cv2.dilate(g, np.ones((3, 3), np.uint8))); lab = lab[y, X]; o = np.argsort(lab); s = []
    V = []
    try:
        V = [(v['la'], v['lo']) for v in json.load(open(OUT + '/volcans.json'))['s']]
    except Exception:
        pass
    for j in np.split(o, np.flatnonzero(np.diff(lab[o])) + 1):
        if len(j) < 25:
            continue
        p = a[j]; w = p[:, 2] + .1; la, lo = (p[:, 0] * w).sum() / w.sum(), (p[:, 1] * w).sum() / w.sum(); aire = len(set(zip((p[:, 0] * 200).astype(int), (p[:, 1] * 200 * np.cos(np.radians(la))).astype(int)))) * .31
        r = float(km(la, lo, p[:, 0], p[:, 1]).max()); f = float(p[:, 2].sum())
        if r < 2 or f < 250 or any(km(la, lo, *q) < 15 for q in V):  # torchères, usines et volcans écartés
            continue
        s.append([round(la, 3), round(lo, 3), len(j), round(f), round(aire), int(t[j].max())])
    s.sort(key=lambda q: -q[3]); s = s[:350]; assert s
    ecrire('feux.json', '{"s":[\n', s)
    return {'f': 'feux.json', 't': ms(NOW), 'n': len(s)}


def fusees(old):
    """Prochains lancements : Launch Library 2 (The Space Devs)."""
    s = []
    for x in json.loads(get('https://ll.thespacedevs.com/2.3.0/launches/upcoming/?limit=40&mode=normal', n=2))['results']:
        m, p = x.get('mission') or {}, x['pad']; k = p.get('country') or {}
        s.append({'id': x['id'], 'r': x['rocket']['configuration'].get('full_name') or x['rocket']['configuration']['name'], 'm': m.get('name') or x['name'].split('|')[-1].strip(), 't': x['net'], 'q': (x.get('net_precision') or {}).get('abbrev', ''), 'e': x['status']['abbrev'], 'a': x['launch_service_provider']['name'],
                  'g': m.get('type') or '', 'o': (m.get('orbit') or {}).get('name') or '', 'b': p['location']['name'], 'c': k.get('alpha_2_code', '') if isinstance(k, dict) else '', 'la': round(float(p['latitude']), 4), 'lo': round(float(p['longitude']), 4)})
    assert s
    ecrire('fusees.json', '{"s":[\n', s)
    return {'f': 'fusees.json', 't': ms(NOW), 'n': len(s)}


def satellites(old):
    """Éléments orbitaux CelesTrak ; tirage fixe de 1 200 Starlink."""
    if old and old.get('cat') and NOW.timestamp() * 1000 - old['t'] < 20 * 36e5:
        return old
    L = lambda g: json.loads(get(f'https://celestrak.org/NORAD/elements/gp.php?GROUP={g}&FORMAT=json', n=2))
    s, vus, cat = [], set(), {}
    # identité : pays ou exploitant, date et base de lancement, état
    for x in json.loads(get('https://celestrak.org/satcat/records.php?GROUP=active&FORMAT=json', n=2)):
        cat[x['NORAD_CAT_ID']] = [x['OWNER'], x['LAUNCH_DATE'], x['LAUNCH_SITE'], x['OPS_STATUS_CODE']]

    def add(g, x, n=None):
        if x['NORAD_CAT_ID'] in vus:
            return
        vus.add(x['NORAD_CAT_ID']); e = D.datetime.fromisoformat(x['EPOCH']).replace(tzinfo=UTC)
        s.append([g, n or x['OBJECT_NAME'].strip(), ms(e), round(x['INCLINATION'], 4), round(x['RA_OF_ASC_NODE'], 4), round(x['ECCENTRICITY'], 7), round(x['ARG_OF_PERICENTER'], 4), round(x['MEAN_ANOMALY'], 4), round(x['MEAN_MOTION'], 8), x['NORAD_CAT_ID']] + cat.get(x['NORAD_CAT_ID'], []))
    for x in L('stations'):
        if 'TIANHE' in x['OBJECT_NAME']:
            add(4, x, 'Station chinoise Tiangong')
    noms = {'HST': 'Télescope Hubble', 'TERRA': 'Terra', 'AQUA': 'Aqua'}
    for x in L('science') + L('weather'):
        if x['MEAN_MOTION'] > 1.1 or x['OBJECT_NAME'] == 'HST':
            add(5, x, noms.get(x['OBJECT_NAME']))
    for g, n in ((0, 'gps-ops'), (1, 'galileo'), (3, 'geo')):
        for x in L(n):
            add(g, x)
    tous = L('active'); assert len(tous) > 10000
    st = [x for x in tous if x['OBJECT_NAME'].startswith('STARLINK')]; random.seed(7); bons = [x for x in st if x['MEAN_MOTION'] < 15.7]
    for x in random.sample(bons, min(1200, len(bons))):
        add(2, x)
    assert len(s) > 1300
    # catalogue complet des satellites actifs, chargé seulement quand on ouvre la liste
    tir, s, fam = s, [], {x[9]: x for x in s}; vus.clear()
    for x in tous:
        f = fam.get(x['NORAD_CAT_ID'])
        add(f[0] if f else 2 if x['OBJECT_NAME'].startswith('STARLINK') else 6, x, f and f[1])
    ecrire('catalogue.json', '{"s":[\n', s); s = tir
    ecrire('sats.json', '{"src":"celestrak","starlink":%d,"s":[\n' % len(st), s)
    return {'f': 'sats.json', 't': ms(NOW), 'starlink': len(st), 'fiches': 1, 'cat': 'catalogue.json'}


os.makedirs(OUT, exist_ok=True)
idx = {}
if os.path.exists(OLD + '/donnees.json'):
    idx = json.load(open(OLD + '/donnees.json'))
    # la version précédente reste servie : un visiteur déjà sur la page la charge peut-être encore
    for f in [idx.get('meteo', {}).get('dir'), idx.get('prev', {}).get('dir'), idx.get('mer', {}).get('f'), idx.get('iss', {}).get('f'), idx.get('sats', {}).get('f'), idx.get('sats', {}).get('cat')] + [idx.get(k, {}).get('f') for k in ('cyclones', 'volcans', 'feux', 'fusees')]:
        if f and os.path.isdir(f'{OLD}/{f}'):
            shutil.copytree(f'{OLD}/{f}', f'{OUT}/{f}', dirs_exist_ok=True)
        elif f and os.path.exists(f'{OLD}/{f}'):
            shutil.copy(f'{OLD}/{f}', OUT)
rate = 0
for nom, f in (('meteo', meteo), ('prev', previsions), ('iss', station), ('sats', satellites), ('mer', mer), ('cyclones', cyclones), ('volcans', volcans), ('feux', feux), ('fusees', fusees)):
    if len(sys.argv) > 3 and nom not in sys.argv[3:]:
        continue
    try:
        idx[nom] = f(idx.get(nom)); print(nom, idx[nom], flush=True)
    except Exception:
        rate += 1; traceback.print_exc()
idx['maj'] = ms(NOW)
json.dump(idx, open(OUT + '/donnees.json', 'w'))
sys.exit(1 if rate == 9 else 0)
