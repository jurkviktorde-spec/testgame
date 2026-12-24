"""Natural Earth admin-1 -> region number for every cell (1024x1024 u16 per z4 tile), regions.json, cities.json.
Usage: regions.py nedir places.json world.json outdir"""
import sys, os, io, gzip, json, math, warnings
import numpy as np, shapefile
from PIL import Image, ImageDraw
from scipy import ndimage
warnings.simplefilter('ignore')
ne, places, world, out = sys.argv[1:5]
cc = {c['cc']: c for c in json.load(open(world))['countries']}
R = shapefile.Reader(f'{ne}/ne_10m_admin_1_states_provinces/ne_10m_admin_1_states_provinces.shp', encoding='utf8')
N = 16384
def merc(lon, lat): return (lon + 180) / 360 * N, (1 - np.arcsinh(np.tan(np.radians(np.clip(lat, -85.05, 85.05)))) / np.pi) / 2 * N
FIX = {'SOL': 'SO', 'CYN': 'CY', 'KAB': 'KZ', 'KAS': 'PK', 'WSB': 'GB', 'ESB': 'GB', 'USG': 'CU'}
regs = [None]; polys = [[]]; byname = {}
for sr in R.iterShapeRecords():
    r = sr.record; c = r['iso_a2']; i2 = (r['iso_3166_2'] or '')[:5]
    for t in ('GF', 'MQ', 'GP', 'RE', 'YT', 'SJ', 'CX', 'CC'):
        if i2 in (f'FR-{t}', f'NO-{t}', f'{t}-X0', f'AU-{t}') or i2.startswith(t + '-'): c = t
    if i2 in ('NO-21', 'NO-22'): c = 'SJ'
    if r['adm0_a3'] == 'IOA': c = 'CX' if r['name'].startswith('Christ') or r['longitude'] > 100 else 'CC'
    c = FIX.get(r['adm0_a3'], c)
    if c not in cc: continue
    name = (r['name_ru'] or r['name'] or cc[c]['name']).strip()
    k = (c, name)
    if k not in byname: byname[k] = len(regs); regs.append([c, name, 0, 0, 0]); polys.append([])
    pts = sr.shape.points; pa = list(sr.shape.parts) + [len(pts)]
    for a, b in zip(pa, pa[1:]): polys[byname[k]].append(np.array(pts[a:b]))
have = {r[0] for r in regs[1:]}; print('no regions for', set(cc) - have, 'regions', len(regs) - 1)
G = np.zeros((N, N), np.uint16)
area = lambda p: abs(np.sum(p[:-1, 0] * p[1:, 1] - p[1:, 0] * p[:-1, 1])) / 2
todo = []
for i, ps in enumerate(polys):
    for p in ps:
        x, y = merc(p[:, 0], p[:, 1]); todo.append((area(p), i, np.stack([x, y], 1)))
todo.sort(key=lambda t: -t[0])   # big first: enclaves are drawn over holes
for a, i, p in todo:
    x0, y0 = np.floor(p.min(0)).astype(int) - 1; x1, y1 = np.ceil(p.max(0)).astype(int) + 1
    x0, y0 = max(0, x0), max(0, y0); x1, y1 = min(N, x1), min(N, y1)
    m = Image.new('1', (x1 - x0, y1 - y0)); ImageDraw.Draw(m).polygon([(u - x0, v - y0) for u, v in p], fill=1, outline=0 if a > .01 else 1)
    G[y0:y1, x0:x1][np.asarray(m)] = i
os.makedirs(f'{out}/region', exist_ok=True)
pop = np.zeros(len(regs)); sx = np.zeros(len(regs)); sy = np.zeros(len(regs)); lost = 0; size = 0
for by in range(16):
    for bx in range(16):
        f = f'{out}/pop/{bx}_{by}.bin'
        if not os.path.exists(f): continue
        ax, ay = max(0, bx * 1024 - 40), max(0, by * 1024 - 40)
        g = G[ay:by * 1024 + 1064, ax:bx * 1024 + 1064]
        q = np.frombuffer(gzip.decompress(open(f, 'rb').read()), np.uint8).reshape(2048, 2048).astype(np.float32)
        p = (2 ** (q / 6) - 1).reshape(1024, 2, 1024, 2).sum((1, 3))
        if (g == 0).any() and (g > 0).any():   # coast: people outside of the rough outline belong to the nearest region
            d, (iy, ix) = ndimage.distance_transform_edt(g == 0, return_indices=True); pp = np.zeros(g.shape, bool); pp[by * 1024 - ay:, bx * 1024 - ax:][:1024, :1024] = p > 0; g = np.where((d < 30) & (pp | (d < 1.5)), g[iy, ix], 0)
        g = g[by * 1024 - ay:, bx * 1024 - ax:][:1024, :1024].astype(np.uint16)
        lost += p[g == 0].sum()
        pop += np.bincount(g.ravel(), p.ravel(), len(regs)); yy, xx = np.mgrid[0:1024, 0:1024]
        sx += np.bincount(g.ravel(), (p * (xx + bx * 1024)).ravel(), len(regs)); sy += np.bincount(g.ravel(), (p * (yy + by * 1024)).ravel(), len(regs))
        d = np.diff(g.astype(np.int32), axis=1, prepend=0).astype(np.uint16); b = d.view(np.uint8).reshape(1024, 1024, 2)
        z = gzip.compress(b[..., 0].tobytes() + b[..., 1].tobytes(), 9, mtime=0); size += len(z); open(f'{out}/region/{bx}_{by}.bin', 'wb').write(z)
        G[by * 1024:by * 1024 + 1024, bx * 1024:bx * 1024 + 1024] = g
print('people outside of regions', lost, 'bytes', size)
tot = {}
for i, r in enumerate(regs):
    if not i: continue
    r[2] = int(pop[i]); tot[r[0]] = tot.get(r[0], 0) + r[2]
    if pop[i] > 0:
        x, y = sx[i] / pop[i] / N, sy[i] / pop[i] / N
        r[3], r[4] = round(math.degrees(math.atan(math.sinh(math.pi * (1 - 2 * y)))), 2), round(x * 360 - 180, 2)
    else:
        p = polys[i][0]; r[3], r[4] = round(float(p[:, 1].mean()), 2), round(float(p[:, 0].mean()), 2)
bad = {c: (tot.get(c, 0), cc[c]['pop']) for c in cc if not .7 < tot.get(c, 0) / max(1, cc[c]['pop']) < 1.4}
print('population differs', len(bad), bad)
json.dump([[r[0], r[1], r[2], r[3], r[4]] for r in regs[1:]], open(f'{out}/regions.json', 'w'), ensure_ascii=False, separators=(',', ':'))
# towns
latin = lambda s: all(ord(ch) < 0x590 for ch in s)
C = []
for sub, cl, c, reg, pp, lon, lat, name, ru, en in json.load(open(places)):
    if sub != 'locality' or not name: continue
    n = ru or (name if latin(name) else en)
    if not n or (cl not in ('city', 'town') and (pp or 0) < 8000): continue
    x, y = merc(np.float64(lon), np.float64(lat)); r = int(G[min(N - 1, int(y)), min(N - 1, int(x))])
    if not r: continue
    # without a census number: people within about 3 cells
    C.append([n, lat, lon, int(pp or 0), r, 0 if cl == 'city' else 1])
cache = {}
def near(lat, lon):
    x, y = merc(np.float64(lon), np.float64(lat)); x, y = int(x * 2), int(y * 2); k = (x // 2048, y // 2048)
    if k not in cache:
        f = f'{out}/pop/{k[0]}_{k[1]}.bin'; cache[k] = np.frombuffer(gzip.decompress(open(f, 'rb').read()), np.uint8).reshape(2048, 2048) if os.path.exists(f) else None
        if len(cache) > 140: cache.pop(next(iter(cache)))
    b = cache[k]
    if b is None: return 0
    u, v = x % 2048, y % 2048
    return float((2 ** (b[max(0, v - 2):v + 3, max(0, u - 2):u + 3] / 6.0) - 1).sum())
for t in C:
    e = near(t[1], t[2])
    if not t[3] or t[3] > 40 * e + 20000: t[3] = int(e)
C = [t for t in C if t[3] >= 3000]
C.sort(key=lambda t: -t[3])
res = []; grid = set()
for t in C:
    k = (t[0], round(t[1], 1), round(t[2], 1))
    if k in grid: continue
    grid.add(k); res.append(t)
km = (40075.017 / N / np.cosh(np.pi * (1 - 2 * (np.arange(N) + .5) / N))) ** 2; ar = np.zeros(len(regs))
for y in range(0, N, 1024): ar += np.bincount(G[y:y + 1024].ravel(), np.repeat(km[y:y + 1024], N), len(regs))
A = {}
for i, r in enumerate(regs):
    if i: A[r[0]] = A.get(r[0], 0) + ar[i]
json.dump({k: round(v) for k, v in A.items() if v}, open(f'{out}/areas.json', 'w'), separators=(',', ':')); print({k: round(A[k]) for k in ('DE', 'RU', 'US', 'FR', 'LU')})
print('towns', len(res), res[:12])
json.dump(res, open(f'{out}/cities.json', 'w'), ensure_ascii=False, separators=(',', ':'))
