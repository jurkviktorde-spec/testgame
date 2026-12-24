"""mobile.txt + fixed.txt + prices.txt + broadband.txt + checked.txt -> src/data/operators.json
Usage: build_operators.py currency-api/usd.json countries-list/countries.min.json"""
import sys, re, json, math, os
H = os.path.dirname(os.path.abspath(__file__)); S = f'{H}/../../src/data'
usd = json.load(open(sys.argv[1])); cl = json.load(open(sys.argv[2]))
W = {c['cc']: c for c in json.load(open(f'{S}/world.json'))['countries']}
lines = lambda f: [l.rstrip('\n') for l in open(f'{H}/{f}') if l.strip() and l[0] != '#']
name2 = {v['name'].lower(): k for k, v in cl.items()}
name2.update({'czechia': 'CZ', 'north macedonia': 'MK', 'turkey': 'TR', 'ivory coast': 'CI', "côte d'ivoire": 'CI', "cote d'ivoire": 'CI', 'palestine': 'PS', 'dr congo': 'CD', 'democratic republic of the congo': 'CD', 'congo': 'CG', 'republic of the congo': 'CG', 'myanmar': 'MM', 'vietnam': 'VN', 'south korea': 'KR', 'russia': 'RU', 'cape verde': 'CV', 'cabo verde': 'CV', 'eswatini': 'SZ', 'timor-leste': 'TL', 'macau': 'MO', 'macao': 'MO', 'hong kong': 'HK', 'brunei': 'BN', 'curaçao': 'CW', 'curacao': 'CW', 'réunion': 'RE', 'reunion': 'RE', 'sao tome and principe': 'ST', 'são tomé and príncipe': 'ST', 'sint maarten': 'SX', 'saint martin': 'MF', 'the gambia': 'GM', 'gambia': 'GM', 'bahamas': 'BS', 'the bahamas': 'BS', 'us virgin islands': 'VI', 'virgin islands (u.s.)': 'VI', 'united states virgin islands': 'VI', 'british virgin islands': 'VG', 'virgin islands (british)': 'VG', 'kosovo': 'XK', 'micronesia': 'FM', 'syria': 'SY', 'laos': 'LA', 'iran': 'IR', 'moldova': 'MD', 'tanzania': 'TZ', 'bolivia': 'BO', 'venezuela': 'VE', 'taiwan': 'TW', 'åland islands': 'AX', 'falkland islands': 'FK', 'st lucia': 'LC', 'st. lucia': 'LC', 'saint helena': 'SH', 'turks and caicos islands': 'TC', 'antigua and barbuda': 'AG', 'mayotte': 'YT', 'guinea-bissau': 'GW', 'usa': 'US', 'united states': 'US', 'uk': 'GB', 'united kingdom': 'GB', 'united arab emirates': 'AE', 'bosnia and herzegovina': 'BA', 'st kitts and nevis': 'KN', 'st vincent and the grenadines': 'VC'})
price = {'BB': {}, 'GB': {}}; miss = []
for l in lines('prices.txt'):
    for m in re.finditer(r'([^=,]+)=([\d.]+)', l[3:]):
        c = name2.get(m[1].strip().lower())
        if c: price[l[:2]][c] = float(m[2])
        else: miss.append(m[1].strip())
print('prices without a country', sorted(set(miss)))
per = {}; mil = {}
for l in lines('broadband.txt'):
    d = mil if l.startswith('LINES') else per
    for a, b in re.findall(r'([A-Z]{2})=([\d.]+)', l): d[a] = float(b)
chk = {}
for l in lines('checked.txt'):
    cc, r = l[:2], l[3:].split('|'); chk.setdefault(cc, {})[r[0].strip()] = [r[1], r[2], r[3]]
fixed = {l[:2]: [(a, float(b), c) for a, b, c in (x.split('|') for x in l[3:].split(';'))] for l in lines('fixed.txt')}
MOB = {  # shares of people, where a report gives them or where SIM counts include millions of machines
 'DE': {'Telekom': 32, 'Vodafone': 27, 'O2': 30, '1&1': 11}, 'JP': {'NTT Docomo': 33, 'au (KDDI)': 26.3, 'SoftBank': 19, 'Rakuten Mobile': 3.5, 'виртуальные операторы': 18.2},
 'TR': {'Turkcell': 39.4, 'Türk Telekom': 31, 'Vodafone': 29.6}, 'SE': {'Telia': 30.3, 'Tele2': 25.8, 'Telenor': 20.5, 'Tre': 19.1, 'другие операторы': 4.3},
 'CH': {'Swisscom': 53.1, 'Sunrise': 23.6, 'Salt': 17.7, 'другие операторы': 5.6}, 'NG': {'MTN': 51.2, 'Airtel': 34.6, 'Glo': 12.4, 'T2 (9mobile)': 1.8},
 'IN': {'Jio': 39.3, 'Airtel': 38.1, 'Vi': 15.4, 'BSNL': 7.2}, 'NL': {'KPN': 28, 'Odido': 28, 'Vodafone': 25, 'виртуальные операторы': 19},
 'PL': {'Play': 29.8, 'Orange': 26.5, 'T-Mobile': 23, 'Plus': 20.7}, 'US': {'Verizon': 34, 'T-Mobile': 33, 'AT&T': 28, 'UScellular / C Spire': 1, 'кабельные операторы (MVNO)': 4}}
NO2 = set('AU CL CN CO HK IS JP KR MO MX NZ SG CH TW AE US VN PR VI VE'.split())
NO3 = set('AU AT BE CN CZ DK EE FI DE GR HU IS IN ID IT JP LV LT LU MO MY NL NZ NO PH PL PT QA RO SA SG SK SI KR SE TW GB US PR VI PK HR ES'.split())
val = lambda v, pop: float(v[:-1]) / 100 * pop / 1e6 if v.endswith('%') else float(v or 0)
OUT = {}; det = 0
for l in lines('mobile.txt'):
    c = l[:2]
    if c not in W: print('?', c); continue
    w = W[c]; ops = [x.split('|') for x in l[3:].split(';')]
    M = [[o[0], o[1], val(o[2], w['pop']), o[3] if len(o) > 3 else ''] for o in ops]
    kn = [m[2] for m in M if m[2] > 0]; est = 0
    if len(kn) < len(M):
        est = 1; base = min(kn) if kn else 1
        for i, m in enumerate(M):
            if not m[2]: m[2] = base * (.6 if kn else .8 ** i)
    tot = sum(m[2] for m in M); sh = {m[0]: m[2] / tot * 100 for m in M}
    if c in MOB:
        t4 = '45'
        for n in MOB[c]:
            if n not in sh: M.append([n, t4, 0, ''])
        assert set(MOB[c]) == {m[0] for m in M}, (c, set(MOB[c]) ^ {m[0] for m in M}); sh = MOB[c]
    s = sum(sh.values())
    mob = []
    for m in sorted(M, key=lambda m: -sh[m[0]]):
        t = ''.join(k for k in m[1] if not (k == '2' and c in NO2) and not (k == '3' and c in NO3)) or '4'
        e = {'n': m[0], 't': t, 's': round(sh[m[0]] / s * 100, 1)}
        if m[2] and m[3]: e['m'] = m[2]; e['d'] = m[3]
        if est or c not in chk or 'm' not in chk[c]: e['e'] = 1
        mob.append(e)
    F = fixed.get(c); fe = 0 if c in chk and 'f' in chk[c] else 1
    if F:
        r = 100 - sum(f[1] for f in F)
        if r > .5: F = F + [('другие операторы', round(r, 1), 'fdw')]
        t = sum(f[1] for f in F); fix = [{'n': n, 's': round(v / t * 100, 1), 'k': k, **({'e': 1} if fe else {})} for n, v, k in sorted(F, key=lambda f: (f[0].startswith(('местн', 'друг')), -f[1]))]
    else: fix = [{'n': m['n'], 's': m['s'], 'k': 'fw' if w['dev'] > 2.2 else 'w', 'e': 1} for m in mob]
    cur = (cl.get(c) or {}).get('currency') or ['USD']; cur = next((k for k in cur if k.lower() in usd), 'USD')
    if c == 'XK': cur = 'EUR'
    if c in ('BG',): cur = 'EUR'
    if c == 'ZW': cur = 'USD'
    bb = price['BB'].get(c); gb = price['GB'].get(c)
    dev = w['dev']; f0 = math.exp(-.75 + 1.04 * dev)
    b0 = bb or round(min(70, 12 + 12 * dev + (18 if dev < 1.9 else 0)), 2)
    mo = round(math.sqrt(f0 * min(b0, 90) * .5), 2)
    if c in mil: hl = mil[c] * 1e6
    else:
        p = per.get(c, 6 * (dev - 1.4) ** 2); p *= 1.08 if p > 30 else 1.2 if p > 20 else 1.45 if p > 5 else 2; hl = w['pop'] * min(p, 48) / 100
    hh = 2.2 if dev > 3.3 else 2.7 if dev > 2.4 else 3.6 if dev > 2.1 else 4.6
    d = {'cur': cur, 'rate': float('%.5g' % usd[cur.lower()]), 'mob': mob, 'fix': fix, 'bb': round(b0, 2), 'mp': mo, 'hl': round(hl), 'hh': hh}
    if gb: d['gb'] = gb
    if not bb: d['be'] = 1
    if c in fixed: d['full'] = 1; det += 1
    if c in chk: d['chk'] = chk[c]
    OUT[c] = d
print('countries', len(OUT), 'missing', set(W) - set(OUT), 'detailed', det, 'checked', len(chk))
print({c: (OUT[c]['cur'], OUT[c]['bb'], OUT[c]['mp'], round(OUT[c]['hl'] / 1e6, 1)) for c in ('DE', 'US', 'RU', 'IN', 'NG', 'KE', 'JP', 'CH', 'CD')})
json.dump({'at': usd and '2026-12-24', 'c': OUT}, open(f'{S}/operators.json', 'w'), ensure_ascii=False, separators=(',', ':'))
print(os.path.getsize(f'{S}/operators.json'))
