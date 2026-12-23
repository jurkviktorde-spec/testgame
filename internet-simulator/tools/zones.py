"""Builds src/data/zones.json: the time zones of every country with their main place, from the public tz database (zone.tab, public domain)."""
import json, re, sys, zoneinfo, datetime
world = json.load(open('src/data/world.json')); want = {c['cc'] for c in world['countries']} | {n['cc'] for n in world['nodes']}
def deg(s): m = re.match(r'([+-])(\d+)$', s); v = m[2]; k = 2 if len(v) in (4, 6) else 3; x = int(v[:k]) + int(v[k:k + 2]) / 60; return round(x if m[1] == '+' else -x, 1)
out = {}
for line in open('/usr/share/zoneinfo/zone.tab'):
    if line[0] == '#': continue
    cc, pos, name = line.rstrip('\n').split('\t')[:3]
    if cc not in want: continue
    lat, lon = re.match(r'([+-]\d+)([+-]\d+)', pos).groups(); out.setdefault(cc, []).append([name, deg(lat), deg(lon)])
def same(l):
    k = {tuple(datetime.datetime(2026, m, 15, tzinfo=datetime.timezone.utc).astimezone(zoneinfo.ZoneInfo(z[0])).utcoffset() for m in range(1, 13)) for z in l}; return len(k) == 1
out = {cc: [l[0][0]] if same(l) else l for cc, l in sorted(out.items())}
print('missing', sorted(want - set(out)), file=sys.stderr); json.dump(out, open('src/data/zones.json', 'w'), separators=(',', ':'))
