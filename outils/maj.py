"""Prépare les données en direct de la page : météo, courants, Station spatiale, satellites.
Usage : python maj.py <sortie> <ancien>. Chaque partie qui échoue garde l'ancienne version."""
import datetime as D, json, os, random, re, shutil, sys, tarfile, traceback, urllib.request as R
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
    if old and old['dir'] == d and os.path.isdir(f'{OUT}/{d}'):
        return old
    keys = [':UGRD:10 m above', ':VGRD:10 m above', ':TMP:2 m above', ':PRATE:surface', ':CPRAT:surface']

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
        S[0][3:] = S[1][3:]
    os.makedirs(f'{OUT}/{d}', exist_ok=True)
    q = lambda x: np.clip(np.round(x), 0, 255).astype(np.uint8)
    for i, (u, v, k, pr, cp) in enumerate(S):
        assert 180 < k.min() and k.max() < 335 and np.hypot(u, v).max() < 90
        a = np.dstack([q((k - 273.15 + 70) * 2), q((v + 40) / 80 * 255), q((u + 40) / 80 * 255)])
        b = np.dstack([q(pr * 0), q(np.sqrt(cp * 3600 / 20) * 255), q(np.sqrt(pr * 3600 / 20) * 255)])
        cv2.imwrite(f'{OUT}/{d}/{i}.png', np.vstack([a, b]), PNG)
    return {'dir': d, 't0': ms(t), 'step': 6, 'n': len(fs)}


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


def satellites(old):
    """Éléments orbitaux CelesTrak ; tirage fixe de 1 200 Starlink."""
    if old and NOW.timestamp() * 1000 - old['t'] < 20 * 36e5:
        return old
    L = lambda g: json.loads(get(f'https://celestrak.org/NORAD/elements/gp.php?GROUP={g}&FORMAT=json', n=2))
    s, vus = [], set()

    def add(g, x, n=None):
        if x['NORAD_CAT_ID'] in vus:
            return
        vus.add(x['NORAD_CAT_ID']); e = D.datetime.fromisoformat(x['EPOCH']).replace(tzinfo=UTC)
        s.append([g, n or x['OBJECT_NAME'].strip(), ms(e), round(x['INCLINATION'], 4), round(x['RA_OF_ASC_NODE'], 4), round(x['ECCENTRICITY'], 7), round(x['ARG_OF_PERICENTER'], 4), round(x['MEAN_ANOMALY'], 4), round(x['MEAN_MOTION'], 8)])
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
    st = L('starlink'); random.seed(7); bons = [x for x in st if x['MEAN_MOTION'] < 15.7]
    for x in random.sample(bons, min(1200, len(bons))):
        add(2, x)
    assert len(s) > 1300
    ecrire('sats.json', '{"src":"celestrak","starlink":%d,"s":[\n' % len(st), s)
    return {'f': 'sats.json', 't': ms(NOW), 'starlink': len(st)}


os.makedirs(OUT, exist_ok=True)
idx = {}
if os.path.exists(OLD + '/donnees.json'):
    idx = json.load(open(OLD + '/donnees.json'))
    # la version précédente reste servie : un visiteur déjà sur la page la charge peut-être encore
    for f in [idx.get('meteo', {}).get('dir'), idx.get('mer', {}).get('f'), idx.get('iss', {}).get('f'), idx.get('sats', {}).get('f')]:
        if f and os.path.isdir(f'{OLD}/{f}'):
            shutil.copytree(f'{OLD}/{f}', f'{OUT}/{f}', dirs_exist_ok=True)
        elif f and os.path.exists(f'{OLD}/{f}'):
            shutil.copy(f'{OLD}/{f}', OUT)
rate = 0
for nom, f in (('meteo', meteo), ('iss', station), ('sats', satellites), ('mer', mer)):
    try:
        idx[nom] = f(idx.get(nom)); print(nom, idx[nom], flush=True)
    except Exception:
        rate += 1; traceback.print_exc()
idx['maj'] = ms(NOW)
json.dump(idx, open(OUT + '/donnees.json', 'w'))
sys.exit(1 if rate == 4 else 0)
