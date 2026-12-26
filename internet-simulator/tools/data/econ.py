"""Economy of the countries for the damage in money: World Bank, latest known year of each indicator.  python3 -I econ.py <repo> <folder with the answers of api.worldbank.org>
https://api.worldbank.org/v2/country/all/indicator/<ID>?format=json&per_page=400&mrnev=1"""
import json, sys, statistics as st
repo, raw = sys.argv[1:3]
W = json.load(open(repo + '/src/data/world.json'))['countries']
def get(i): return {x['country']['id']: x['value'] for x in json.load(open(f'{raw}/{i}.json'))[1] if x['value'] is not None}
gdp, air, town, srv, acc, bed = (get(i) for i in ('NY.GDP.MKTP.CD', 'IS.AIR.PSGR', 'SP.URB.TOTL.IN.ZS', 'IT.NET.SECR', 'FX.OWN.TOTL.ZS', 'SH.MED.BEDS.ZS'))
gdp['TW'] = 884e9  # not a member of the World Bank: IMF, 2025
def near(d, c, per):  # the median of the continent, a head or as it is
    l = [d[x['cc']] / (x['pop'] if per else 1) for x in W if x['cc'] in d and x['cont'] == c['cont'] and x['pop'] > 1e5]; return st.median(l) * (c['pop'] if per else 1)
out, est = {}, []
for c in W:
    k = c['cc']; r = []
    for d, per in ((gdp, 1), (air, 1), (town, 0), (srv, 1), (acc, 0), (bed, 0)):
        if k not in d and d is gdp: est.append(k)
        r.append(d.get(k, near(d, c, per)))
    out[k] = [float(f'{r[0] / 1e9:.4g}'), float(f'{r[1] / 1e6:.3g}'), round(r[2]), float(f'{r[3] / 1e3:.3g}'), round(r[4]), round(r[5], 1)]
print('world: GDP, trillion', round(sum(v[0] for v in out.values()) / 1e3, 1), 'passengers, billion', round(sum(v[1] for v in out.values()) / 1e3, 2), 'servers, million', round(sum(v[3] for v in out.values()) / 1e3), 'estimated', est)
json.dump({'est': est, 'c': out}, open(repo + '/src/data/econ.json', 'w'), separators=(',', ':'))
