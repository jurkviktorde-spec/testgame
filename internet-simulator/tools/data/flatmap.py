"""The flat map of the world for "Вирусы" and "Ущерб": Robinson projection, shared borders.  python3 -I flatmap.py <repo> <folder with ne_10m_admin_0_countries>"""
import json, math, sys
import shapefile, shapely
from shapely.geometry import shape
from shapely.ops import transform
repo, ne = sys.argv[1:3]
C = {c['cc'] for c in json.load(open(repo + '/src/data/world.json'))['countries']}
RX = [1, .9986, .9954, .99, .9822, .973, .96, .9427, .9216, .8962, .8679, .835, .7986, .7597, .7186, .6732, .6213, .5722, .5322]
RY = [0, .062, .124, .186, .248, .31, .372, .434, .4958, .5571, .6176, .6769, .7346, .7903, .8435, .8936, .9394, .9761, 1]
def rob(x, y):
    a = min(89.999, abs(y)) / 5; i = int(a); f = a - i; kx = RX[i] + (RX[i + 1] - RX[i]) * f; ky = RY[i] + (RY[i + 1] - RY[i]) * f
    return (kx * x / 180 * 1000, -math.copysign(ky * 507.2, y))
rd = shapefile.Reader(ne + '/ne_10m_admin_0_countries'); G = {}; F = [f[0] for f in rd.fields[1:]]
for sr in rd.iterShapeRecords():
    q = dict(zip(F, sr.record)); cc = q['ISO_A2_EH'] if q['ISO_A2_EH'] in C else q['ISO_A2'] if q['ISO_A2'] in C else {'Kosovo': 'XK', 'N. Cyprus': 'CY', 'Somaliland': 'SO'}.get(q['NAME'], '')
    if q['NAME'] == 'Antarctica': continue
    g = shape(sr.shape.__geo_interface__).segmentize(2); g = shapely.make_valid(transform(lambda x, y: tuple(zip(*[rob(a, b) for a, b in zip(x, y)])), g)); G.setdefault(cc or '?' + q['NAME'], []).append(g)
ks = list(G); gs = [shapely.union_all(G[k]) for k in ks]; gs = shapely.coverage_simplify(gs, 1.1)
m = {}
for k, g in zip(ks, gs):
    rings = []
    ps = sorted([p for p in getattr(g, 'geoms', [g]) if p.geom_type == 'Polygon'], key=lambda p: -p.area)
    for i, p in enumerate(ps):
        if i and p.area < 1.2: continue
        for q in [p.exterior, *p.interiors]:
            pts = [(round(x * 10), round(y * 10)) for x, y in q.coords]; d = [pts[0][0], pts[0][1]]
            for a, b in zip(pts, pts[1:]):
                if a != b: d += [b[0] - a[0], b[1] - a[1]]
            if len(d) > 6: rings.append(d)
    if rings: m[k] = rings
print('countries on the map', len(m), 'missing', [c for c in C if c not in m]); s = json.dumps(m, separators=(',', ':')); print(len(s)); open(repo + '/src/data/flat.json', 'w').write(s)
