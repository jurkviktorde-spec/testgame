"""Resolves "Town CC" strings to coordinates using GeoNames (cities.json) plus raw/places.txt."""
import glob, json, os, unicodedata

REF = os.environ.get("REF_DIR", "/tmp/ref")
HERE = os.path.dirname(os.path.abspath(__file__))


def norm(s):
    s = unicodedata.normalize("NFD", s)
    s = "".join(c for c in s if unicodedata.category(c) != "Mn")
    for a in "‘’'ʻ`´.":
        s = s.replace(a, "")
    return s.replace("ß", "ss").replace("ı", "i").replace("ð", "d").replace("ø", "o").replace("Þ", "Th").replace("-", " ").lower().strip()


class Places:
    def __init__(self):
        path = glob.glob(f"{REF}/d/x-cities.json-*/package/cities.json")[0]
        self.idx = {}
        for c in json.load(open(path)):
            self.idx.setdefault((norm(c["name"]), c["country"]), []).append((float(c["lat"]), float(c["lng"]), c["admin1"]))
        self.extra = {}
        for line in open(f"{HERE}/raw/places.txt", encoding="utf8"):
            line = line.strip()
            if line and not line.startswith("#"):
                name, cc, lat, lon = line.split("|")
                self.extra[(norm(name), cc)] = (float(lat), float(lon))
        self.missing = set()
        self.ambiguous = {}

    def find(self, name, cc, admin=""):
        k = (norm(name), cc)
        if k in self.extra:
            return self.extra[k]
        r = self.idx.get(k)
        if not r:
            self.missing.add(f"{name}|{cc}")
            return None
        if admin:
            r2 = [x for x in r if x[2] == admin]
            if r2:
                r = r2
        spread = max(max(abs(x[0] - r[0][0]), abs(x[1] - r[0][1])) for x in r)
        if spread > 0.7:
            self.ambiguous[f"{name}|{cc}|{admin}"] = r[:6]
        return r[0][:2]

    def parse(self, s):
        name, cc = s.strip().rsplit(" ", 1)
        return name, cc, self.find(name, cc)
