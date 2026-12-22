"""Stage 1: raw lists + Natural Earth + PeeringDB extract -> build/base.json, country-id texture, population texture, borders."""
import glob, hashlib, json, math, os, re, warnings
import numpy as np, shapefile
from PIL import Image, ImageDraw
from places import Places, norm, REF, HERE
from datetime import datetime
from zoneinfo import ZoneInfo

warnings.filterwarnings("ignore")
OUT = f"{HERE}/build"; os.makedirs(OUT, exist_ok=True)
ASSETS = f"{HERE}/../../public/assets"; os.makedirs(ASSETS, exist_ok=True)
P = Places()


def rows(name):
    for line in open(f"{HERE}/raw/{name}", encoding="utf8"):
        line = line.rstrip("\n")
        if line and not line.startswith("#"):
            yield line.split("|")


def rnd(*k):
    return int(hashlib.md5("|".join(map(str, k)).encode()).hexdigest()[:8], 16) / 0xFFFFFFFF


def km(a, b):
    la, lo, lb, lp = map(math.radians, (a[0], a[1], b[0], b[1]))
    h = math.sin((lb - la) / 2) ** 2 + math.cos(la) * math.cos(lb) * math.sin((lp - lo) / 2) ** 2
    return 12742 * math.asin(min(1, math.sqrt(h)))


# ---------------------------------------------------------------- countries
SKIP = {"ATA", "ATF", "HMD", "SGS", "IOT", "PCN", "KAS", "ATC", "IOA", "SOL", "CYN"}
MERGE = {"SOL": "SO", "CYN": "CY"}
share = {}
for part in open(f"{HERE}/raw/internet_share.txt", encoding="utf8").read().split("\n", 1)[1].strip().split(";"):
    n, v = part.split("|"); share[n] = float(v)
ALIAS = {"Curaçao": "Curacao", "Dem. Rep. Congo": "DR Congo", "U.S. Virgin Is.": "US Virgin Islands"}
# economies missing from the source table: estimated from comparable neighbours
EST_SHARE = {"MP": 80, "AS": 60, "TC": 85, "IM": 90, "EH": 60, "PM": 88, "MF": 80, "BL": 88, "AX": 94, "NF": 75, "SX": 85, "KP": 1}
ru = json.load(open(glob.glob(f"{REF}/d/x-i18n-iso-countries-*/package/langs/ru.json")[0]))["countries"]
RU_FIX = {"CN": "Китай", "EH": "Западная Сахара", "SC": "Сейшелы", "PG": "Папуа — Новая Гвинея", "XK": "Косово", "US": "США", "GB": "Великобритания", "RU": "Россия", "KR": "Южная Корея", "KP": "КНДР", "IR": "Иран", "SY": "Сирия", "LA": "Лаос", "VN": "Вьетнам", "BO": "Боливия", "VE": "Венесуэла", "TZ": "Танзания", "MD": "Молдова", "MK": "Северная Македония", "CD": "ДР Конго", "CG": "Республика Конго", "TW": "Тайвань", "HK": "Гонконг", "MO": "Макао", "FM": "Микронезия", "PS": "Палестина", "BN": "Бруней", "CI": "Кот-д’Ивуар", "AE": "ОАЭ", "ZA": "ЮАР", "CF": "ЦАР", "VI": "Виргинские о-ва (США)", "VG": "Виргинские о-ва (Брит.)", "MP": "Северные Марианские о-ва", "PM": "Сен-Пьер и Микелон", "BL": "Сен-Бартелеми", "MF": "Сен-Мартен", "SX": "Синт-Мартен", "KY": "Каймановы о-ва", "TC": "Тёркс и Кайкос", "FK": "Фолклендские о-ва", "FO": "Фарерские о-ва", "CK": "Острова Кука", "MH": "Маршалловы о-ва", "SB": "Соломоновы о-ва", "SH": "Остров Святой Елены", "AX": "Аландские о-ва", "NF": "Остров Норфолк", "SJ": "Шпицберген", "VC": "Сент-Винсент и Гренадины", "BA": "Босния и Герцеговина", "VA": "Ватикан", "IM": "Остров Мэн", "CX": "Остров Рождества", "PF": "Французская Полинезия", "SZ": "Эсватини", "CV": "Кабо-Верде", "GF": "Французская Гвиана", "DO": "Доминикана", "CZ": "Чехия", "TL": "Восточный Тимор", "NL": "Нидерланды", "ST": "Сан-Томе и Принсипи"}
GROWTH = {"Africa": .024, "Asia": .009, "Europe": .0, "North America": .006, "South America": .007, "Oceania": .013}
FLAT = {"CN", "JP", "KR", "TW", "TH", "RU"}
CONT = {"Africa": "AF", "Asia": "AS", "Europe": "EU", "North America": "NA", "South America": "SA", "Oceania": "OC", "Seven seas (open ocean)": "OC"}

shp = shapefile.Reader(f"{REF}/ne/ne_50m_admin_0_countries/ne_50m_admin_0_countries.shp", encoding="utf8")
countries, polys = [], {}
for sr in shp.shapeRecords():
    r = sr.record.as_dict(); a3 = r["ADM0_A3"]
    parts = list(sr.shape.parts) + [len(sr.shape.points)]
    rings = [sr.shape.points[parts[i]:parts[i + 1]] for i in range(len(parts) - 1)]
    if a3 in MERGE:
        polys.setdefault(MERGE[a3], []).extend(rings); continue
    if a3 in SKIP: continue
    cc = r["ISO_A2_EH"]
    s = None
    for k in ("NAME", "NAME_LONG", "ADMIN", "NAME_EN", "NAME_SORT"):
        n = ALIAS.get(r[k], r[k])
        if n in share: s = share[n]; break
    est = s is None or cc == "KP"
    if est: s = EST_SHARE[cc]
    g = 0 if cc in FLAT else GROWTH.get(r["CONTINENT"], .005)
    pop = r["POP_EST"] * (1 + g) ** (2026 - int(r["POP_YEAR"] or 2019))
    if cc == "SO": pop += 5096159 * 1.18
    name = RU_FIX.get(cc) or ru.get(cc) or r["NAME_RU"]
    if isinstance(name, list): name = name[0]
    countries.append(dict(cc=cc, a3=a3, name=name, pop=round(pop), share=s, est=est, cont=CONT[r["CONTINENT"]], lat=r["LABEL_Y"], lon=r["LABEL_X"], gdp=r["GDP_MD"] * 1e6 / max(1, r["POP_EST"])))
    polys.setdefault(cc, []).extend(rings)
# French overseas departments and small territories without their own Natural Earth unit
for cc, name, pop, s, cont, lat, lon, box in [
    ("GF", "Французская Гвиана", 310000, 70, "SA", 4.0, -53.0, (-55, 2, -51, 6)),
    ("GP", "Гваделупа", 380000, 80, "NA", 16.2, -61.5, (-62, 15.8, -60.9, 16.6)),
    ("MQ", "Мартиника", 355000, 82, "NA", 14.65, -61.0, (-61.3, 14.3, -60.7, 15)),
    ("RE", "Реюньон", 885000, 84, "AF", -21.13, 55.53, (55, -21.5, 56, -20.8)),
    ("YT", "Майотта", 320000, 55, "AF", -12.82, 45.15, (44.9, -13.1, 45.4, -12.6)),
    ("GI", "Гибралтар", 33000, 94.4, "EU", 36.14, -5.35, None),
    ("SJ", "Шпицберген", 2600, 98, "EU", 78.5, 16, (8, 74, 34, 81.5)),
    ("CX", "Остров Рождества", 1700, 80, "OC", -10.45, 105.65, None)]:
    countries.append(dict(cc=cc, a3=cc, name=name, pop=pop, share=s, est=True, cont=cont, lat=lat, lon=lon, gdp=25000))
    if box:
        src = "NO" if cc == "SJ" else "FR"
        keep, take = [], []
        for ring in polys[src]:
            x = sum(p[0] for p in ring) / len(ring); y = sum(p[1] for p in ring) / len(ring)
            (take if box[0] <= x <= box[2] and box[1] <= y <= box[3] else keep).append(ring)
        polys[src] = keep; polys[cc] = take
countries.sort(key=lambda c: -c["pop"] * c["share"])
assert len(countries) < 255, len(countries)
cidx = {c["cc"]: i for i, c in enumerate(countries)}

# time zones: standard offsets; several weighted zones for very wide countries (weights: estimate of population share)
zone_of = {}
for line in open("/usr/share/zoneinfo/zone.tab"):
    if line[0] != "#":
        f = line.split("\t"); zone_of.setdefault(f[0], f[2].strip())
MULTI = {"US": [(-5, .47), (-6, .29), (-7, .07), (-8, .17)], "CA": [(-5, .62), (-8, .14), (-7, .13), (-6, .06), (-4, .05)], "RU": [(3, .66), (5, .16), (7, .09), (8, .03), (4, .03), (10, .03)],
         "BR": [(-3, .92), (-4, .08)], "AU": [(10, .80), (8, .11), (9.5, .09)], "ID": [(7, .83), (8, .16), (9, .01)], "MX": [(-6, .92), (-7, .05), (-8, .03)], "KZ": [(5, 1)]}
for c in countries:
    if c["cc"] in MULTI: c["tz"] = MULTI[c["cc"]]; continue
    z = {"XK": "Europe/Belgrade", "ES": "Europe/Madrid", "PT": "Europe/Lisbon", "CL": "America/Santiago", "NZ": "Pacific/Auckland", "CN": "Asia/Shanghai", "UA": "Europe/Kyiv", "AR": "America/Argentina/Buenos_Aires", "CD": "Africa/Kinshasa", "MN": "Asia/Ulaanbaatar", "GL": "America/Nuuk", "PF": "Pacific/Tahiti", "FM": "Pacific/Pohnpei", "MY": "Asia/Kuala_Lumpur", "DE": "Europe/Berlin", "PG": "Pacific/Port_Moresby", "EC": "America/Guayaquil"}.get(c["cc"]) or zone_of.get(c["cc"], "UTC")
    offs = [ZoneInfo(z).utcoffset(datetime(2026, m, 15)).total_seconds() / 3600 for m in (1, 7)]
    c["tz"] = [(min(offs), 1)]

# ---------------------------------------------------------------- textures
W, H = 4096, 2048
ids = Image.new("L", (W, H), 0); d = ImageDraw.Draw(ids)
def px(p): return ((p[0] + 180) / 360 * W, (90 - p[1]) / 180 * H)
def area(r): return sum(r[i][0] * r[i + 1][1] - r[i + 1][0] * r[i][1] for i in range(len(r) - 1)) / 2
for c in sorted(countries, key=lambda c: -sum(abs(area(r)) for r in polys.get(c["cc"], []))):
    for r in polys.get(c["cc"], []):
        if len(r) > 2 and area(r) < 0: d.polygon([px(p) for p in r], fill=cidx[c["cc"]] + 1)
# enclaves (LS, SM, VA) are smaller, so painting order from large to small already restores them
ids.resize((2048, 1024), Image.NEAREST).save(f"{ASSETS}/country-id.png")
idarr = np.array(ids)

pp = shapefile.Reader(f"{REF}/ne/ne_10m_populated_places/ne_10m_populated_places.shp", encoding="utf8")
cities = []
heat = np.zeros((512, 1024), np.float32)
for sr in pp.iterShapeRecords():
    r = sr.record.as_dict(); lon, lat = sr.shape.points[0]; pop = max(r["POP_MAX"], 0)
    cities.append(dict(name=r["NAME"], ru=r.get("NAME_RU") or r["NAME"], cc=r["ISO_A2"], lat=lat, lon=lon, pop=pop, cap=r["ADM0CAP"]))
    x, y = (lon + 180) / 360 * 1024, (90 - lat) / 180 * 512
    s = 1.1 + 1.5 * min(1, pop / 1.2e7); R = 8; k = 1 / max(.2, math.cos(math.radians(lat)))
    amp = (pop / 1e6) ** .55 if pop else 0
    for j in range(int(y) - R, int(y) + R + 1):
        if 0 <= j < 512:
            for i in range(int(x) - int(R * k), int(x) + int(R * k) + 1):
                heat[j, i % 1024] += amp * math.exp(-(((i - x) / k) ** 2 + (j - y) ** 2) / (2 * s * s))
heat = np.clip(heat / 3.2, 0, 1) ** .7
Image.fromarray((heat * 255).astype(np.uint8)).save(f"{ASSETS}/population.png")

# borders: polyline list, int16 in 1/100 degree
from shapely.geometry import LineString
lines = []
for cc, rings in polys.items():
    for r in rings:
        if len(r) < 4: continue
        s = LineString(r).simplify(.06)
        pts = list(s.coords)
        if len(pts) < 4 and abs(area(r)) < .02: continue
        lines.append(pts)
buf = []
for l in lines:
    buf.append(len(l)); [buf.extend((round(x * 90), round(y * 90))) for x, y in l]
np.array(buf, np.int16).tofile(f"{ASSETS}/borders.bin")
print("borders", len(lines), len(buf) * 2 // 1024, "KB")

# ---------------------------------------------------------------- nodes
def city_ru(name, lat, lon):
    best = None
    for c in cities:
        if abs(c["lat"] - lat) < .5 and abs(c["lon"] - lon) < .8:
            dd = km((lat, lon), (c["lat"], c["lon"]))
            same = norm(c["name"]) == norm(name) or norm(name).startswith(norm(c["name"]))
            if (same and dd < 60) and (best is None or dd < best[0]): best = (dd, c["ru"])
    return best[1] if best else name
RU_CITY = {}
for line in open(f"{HERE}/raw/city_ru.txt", encoding="utf8") if os.path.exists(f"{HERE}/raw/city_ru.txt") else []:
    if "|" in line: a, b = line.strip().split("|"); RU_CITY[a] = b

nodes = []
SCALE = {"aws": (90, 420), "azure": (70, 330), "gcp": (60, 280), "oracle": (12, 60), "alibaba": (30, 190), "hetzner": (25, 90), "ovh": (15, 90), "google": (90, 320), "meta": (110, 340), "microsoft": (100, 330), "apple": (40, 130), "cloudflare": (.4, 3), "akamai": (.6, 5), "fastly": (.2, 1.2)}
def add(t, prov, code, name, city, cc, lat, lon, servers, est=True, **kw):
    nodes.append(dict(id=f"{t}:{prov}:{code}".lower().replace(" ", "-"), t=t, p=prov, code=code, name=name, city=city, cc=cc, lat=round(lat, 4), lon=round(lon, 4), srv=int(servers), **kw))
BIG = {"us-east-1": 2.2, "us-east-2": 1.4, "us-west-2": 1.5, "eu-west-1": 1.3, "eastus": 1.8, "eastus2": 1.6, "westeurope": 1.4, "us-central1": 1.5, "cn-hangzhou": 1.6, "cn-shanghai": 1.5, "cn-beijing": 1.5, "us-ashburn-1": 1.5}
LABEL = {"aws": "AWS", "gcp": "Google Cloud", "azure": "Microsoft Azure", "oracle": "Oracle Cloud", "alibaba": "Alibaba Cloud", "hetzner": "Hetzner", "ovh": "OVHcloud", "google": "Google", "meta": "Meta", "microsoft": "Microsoft", "apple": "Apple", "cloudflare": "Cloudflare", "akamai": "Akamai", "fastly": "Fastly"}
for prov, code, city, cc, adm in rows("cloud_regions.txt"):
    ll = P.find(city, cc, adm); lo, hi = SCALE[prov]
    add("cloud", prov, code, f"{LABEL[prov]} {code}", city, cc, *ll, (lo + (hi - lo) * rnd(prov, code)) * 1000 * BIG.get(code, 1) // 100 * 100)
for prov, city, cc, adm in rows("own_dc.txt"):
    ll = P.find(city, cc, adm); lo, hi = SCALE[prov]
    add("dc", prov, city + "-" + cc, f"{LABEL[prov]} {city}", city, cc, *ll, (lo + (hi - lo) * rnd(prov, city)) * 1000 // 100 * 100)
for prov, lst in rows("cdn.txt"):
    for s in lst.split(";"):
        city, cc, ll = P.parse(s); lo, hi = SCALE[prov]
        add("cdn", prov, city + "-" + cc, f"{LABEL[prov]} {city}", city, cc, *ll, (lo + (hi - lo) * rnd(prov, city)) * 1000 // 10 * 10)
pdb = [f for f in json.load(open(glob.glob(f"{REF}/d/x-worldwide*/package/data/data.json")[0]))["features"] if f["properties"]["type"] == "ixp"]
for want, cc, city, tb in rows("ix.txt"):
    c = [f for f in pdb if f["properties"]["country"] == cc and norm(f["properties"]["name"]).startswith(norm(want))]
    c = [f for f in c if norm(f["properties"]["name"]) == norm(want)] or [f for f in c if norm(city)[:4] in norm(f["properties"]["city"])] or c[:1]
    if not c: print("IX not in PeeringDB extract, dropped:", want, cc); continue
    ll = P.find(city, cc)  # the extract shifts exchanges by up to 100 km, so the city itself is the honest position
    if not ll: print("IX city unknown:", want, city, cc, c[0]["geometry"]["coordinates"]); lon, lat = c[0]["geometry"]["coordinates"]
    else: lat, lon = ll
    nm = re.sub(r"\s*(--.*|\(.*\)|BLUE.*|GREEN.*)$", "", c[0]["properties"]["name"].replace("::", " ").replace("(PTT.br) ", ""))
    if any(n["name"] == nm and n["t"] == "ix" for n in nodes): continue
    add("ix", "ix", nm, nm, city, cc, lat, lon, 8 + float(tb) * 14, tb=float(tb))
for L, op, ip, city, cc, adm, any_ in rows("dns_roots.txt"):
    host = f"{L.lower()}.root-servers.net"
    ll = P.find(city, cc, adm); add("dns", L, "home", host, city, cc, *ll, 24 + 40 * rnd(L), op=op, ip=ip)
    for s in any_.split(";"):
        city, cc, ll = P.parse(s); add("dns", L, city, f"{host} · {city}", city, cc, *ll, 4 + 12 * rnd(L, city), op=op, ip=ip)
for nm, asn, city, cc, adm, reg in rows("operators.txt"):
    ll = P.find(city, cc, adm)
    add("net", "net", "AS" + asn, nm, city, cc, *ll, 3000 + 22000 * rnd(nm), asn=int(asn), reg={k: float(v) for k, v in (x.split(":") for x in reg.split(","))})

# ---------------------------------------------------------------- cables (landing chains; geometry is routed in stage 2)
cables, landings = [], {}
for name, year, length, cap, owner, paths in rows("cables.txt"):
    chains = []
    for br in paths.split(";"):
        ch = []
        for s in br.split(">"):
            town, cc, ll = P.parse(s); k = f"{town} {cc}"
            landings.setdefault(k, dict(name=town, cc=cc, lat=ll[0], lon=ll[1], cables=[]))
            if name not in landings[k]["cables"]: landings[k]["cables"].append(name)
            ch.append(k)
        chains.append(ch)
    cables.append(dict(name=name, year=int(year), km=int(length), cap=float(cap), owner=owner, chains=chains))
for k, l in landings.items():
    add("land", "land", k, l["name"], l["name"], l["cc"], l["lat"], l["lon"], 20 + 25 * len(l["cables"]) + 30 * rnd(k), cables=l["cables"], key=k)

for n in nodes:
    n["cityRu"] = RU_CITY.get(n["city"]) or city_ru(n["city"], n["lat"], n["lon"])
seen = {}
for n in nodes:
    assert n["id"] not in seen, n["id"]; seen[n["id"]] = 1
    assert n["cc"] in cidx, (n["name"], n["cc"])
print("missing places:", P.missing)
print("ambiguous places:", *(f"{k} -> {v[0]}" for k, v in P.ambiguous.items()), sep="\n  ")
json.dump(dict(countries=countries, nodes=nodes, cables=cables, cities=[c for c in cities if c["pop"] > 150000 or c["cap"]]), open(f"{OUT}/base.json", "w"), ensure_ascii=False)
from collections import Counter
print(len(countries), "countries", round(sum(c["pop"] for c in countries) / 1e9, 2), "bn;", Counter(n["t"] for n in nodes), len(nodes), "nodes", len(cables), "cables")
print("servers", sum(n["srv"] for n in nodes) / 1e6)
print("no RU:", sorted({n["city"] for n in nodes if re.search("[A-Za-z]", n["cityRu"])}))
print([c["name"] for c in countries])
