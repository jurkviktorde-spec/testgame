"""Cleans the names of towns: Russian names for big ones that have none in the source, no districts and doubles next to a bigger town. Usage: town_names.py cities.json"""
import sys, json, re, math
p = sys.argv[1]; C = json.load(open(p))
RU = {'Chennai': 'Ченнаи', 'Bogotá': 'Богота', 'Cali': 'Кали', 'Faisalabad': 'Фейсалабад', 'Gujranwala': 'Гуджранвала', 'Peshawar': 'Пешавар', 'Hyderabad': 'Хайдарабад', 'Quetta': 'Кветта', 'Dong Nai': 'Донгнай', "Sana'a": 'Сана', 'Beni': 'Бени', 'Centro Histórico de Tegucigalpa y Comayagüela': 'Тегусигальпа'}
lat = lambda s: bool(re.search('[A-Za-z]', s)); grid, out = {}, []
for t in C:  # from the biggest to the smallest
    t[0] = re.sub(r' (City Tehsil|Metropolitan Area|City Taluka|ciudad|City|Town)$', '', t[0]) if lat(t[0]) and t[3] > 1e5 else t[0]; t[0] = RU.get(t[0], t[0]); k = (int(t[1] * 4), int(t[2] * 4)); near = [q for a in (-1, 0, 1) for b in (-1, 0, 1) for q in grid.get((k[0] + a, k[1] + b), [])]
    d = lambda q: math.hypot(q[1] - t[1], (q[2] - t[2]) * math.cos(math.radians(t[1]))) * 111
    if any(q[0] == t[0] and d(q) < 6 for q in near) or (lat(t[0]) and t[3] > 1e5 and any(not lat(q[0]) and q[3] >= t[3] and d(q) < 22 for q in near)): continue
    out.append(t); grid.setdefault(k, []).append(t)
json.dump(out, open(p, 'w'), ensure_ascii=False, separators=(',', ':')); print(len(C), '->', len(out), [t[0] for t in out if lat(t[0])][:25])
