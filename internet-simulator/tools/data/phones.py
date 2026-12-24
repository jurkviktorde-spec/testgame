"""Phones: shares of brands, sales by country and a flat map of the world.  python3 -I phones.py <repo> <folder with ne_10m_admin_0_countries>"""
import json, math, sys
import shapefile, shapely
from shapely.geometry import shape
from shapely.ops import transform
repo, ne = sys.argv[1:3]
W = json.load(open(repo + '/src/data/world.json'))['countries']; C = {c['cc']: c for c in W}
share, at = {}, {}
for l in open(repo + '/tools/data/phones.txt'):
    if l[0] == '#': continue
    k, m, r = l.strip().split(' ', 2); share[k] = [[p.rsplit(' ', 1)[0], float(p.rsplit(' ', 1)[1])] for p in r.split(', ')]; at[k] = m
# parts of the world for updates
CIS = 'RU UA BY KZ UZ KG TJ TM AM AZ GE MD MN'.split(); ME = 'TR SA AE QA KW BH OM YE IQ IR SY LB JO IL PS CY'.split()
SAs = 'IN PK BD LK NP BT MV AF'.split(); SEA = 'ID VN PH TH MY SG MM KH LA BN TL'.split(); EA = 'CN JP KR KP TW HK MO'.split()
def reg(c):
    cc = c['cc']
    for k, l in (('cis', CIS), ('me', ME), ('sa', SAs), ('sea', SEA), ('ea', EA)):
        if cc in l: return k
    if cc in ('US', 'CA', 'GL', 'PM', 'BM'): return 'na'
    return {'EU': 'eu', 'AF': 'af', 'OC': 'oc', 'NA': 'la', 'SA': 'la', 'AS': 'me'}[c['cont']]
# Sales in a year, millions. Omdia Q3 2026 x 4.1: India 35.8, China 59.3, Latin America 26.2, Africa 13.7, South-East Asia 16.5, Middle East without Turkey 10.7;
# Russia: 15.2 in 37 weeks (M.Video). The rest are estimates that keep the world near 1.1 billion.
fixed = {'IN': 142, 'CN': 245, 'RU': 21.5, 'US': 122, 'JP': 29, 'KR': 13, 'TR': 11}
total = {'eu': 122, 'cis': 40, 'na': 132, 'la': 107, 'me': 55, 'af': 56, 'sa': 190, 'sea': 70, 'ea': 300, 'oc': 10}
R = {c['cc']: reg(c) for c in W}; w = {c['cc']: c['pop'] * c['share'] / 100 * (0.4 + c['dev'] / 3) for c in W}; sale = {}
for r, t in total.items():
    l = [cc for cc in R if R[cc] == r]; left = t - sum(fixed.get(cc, 0) for cc in l); s = sum(w[cc] for cc in l if cc not in fixed)
    for cc in l: sale[cc] = fixed.get(cc) or left * w[cc] / s
out = {cc: [R[cc], round(sale[cc], 4 if sale[cc] < 1 else 2)] for cc in R}
print('world, million a year', round(sum(sale.values())), {cc: out[cc] for cc in ('DE', 'NG', 'BR', 'GB', 'UA')})
json.dump({'at': '24.12.2026', 'share': share, 'month': at, 'c': out}, open(repo + '/src/data/phones.json', 'w'), ensure_ascii=False, separators=(',', ':'))
# the map: Robinson projection, a common simplification so that borders stay shared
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
