"""Kontur Population (H3 r8, about 400 m) -> Web Mercator grid 32768x32768, one gzip block of 2048x2048 bytes per z4 tile.
Byte = round(6*log2(1+people)); 0 is empty. Where a hexagon is larger than a cell, the cells inside it share one value
(density of the hexagon), so the file stays small; near the equator people are summed. Each block keeps its true total.
Usage: python3 pop_grid.py kontur_population.gpkg outdir"""
import sqlite3, sys, gzip, os
import numpy as np
src, out = sys.argv[1], sys.argv[2]
N = 32768; W = 20037508.342789244; PX = 2 * W / N; K = 6
g = np.zeros(N * N, np.float32); true = np.zeros(256)
c = sqlite3.connect(src)
cur = c.execute('select geom, population from population')
off = [(0, 0)] + [(np.cos(a) * d, np.sin(a) * d) for d, k in ((.42, 6), (.82, 12)) for a in np.arange(k) * 2 * np.pi / k + .3]
off7 = [(0, 0)] + [(np.cos(a) * .62, np.sin(a) * .62) for a in np.arange(6) * np.pi / 3 + .3]
total = 0
def cell(x, y): return np.clip(((W - y) / PX).astype(np.int64), 0, N - 1) * N + np.clip(((x + W) / PX).astype(np.int64), 0, N - 1)
while True:
    rows = cur.fetchmany(400000)
    if not rows: break
    # fixed-size GeoPackage blob: 8 bytes header, then the envelope minx,maxx,miny,maxy
    e = np.frombuffer(b''.join(r[0][8:40] for r in rows), '<f8').reshape(-1, 4)
    p = np.array([r[1] for r in rows], np.float64); total += p.sum()
    x = (e[:, 0] + e[:, 1]) / 2; y = (e[:, 2] + e[:, 3]) / 2; r = np.minimum(e[:, 1] - e[:, 0], e[:, 3] - e[:, 2]) / 2
    r = np.where(r > 1e5, 500, r)
    k = cell(x, y); true += np.bincount(k // N // 2048 * 16 + k % N // 2048, weights=p, minlength=256)
    area = 2.75 * (r / PX) ** 2
    big = area > 1.25
    for dx, dy in off7: np.add.at(g, cell(x[~big] + dx * r[~big], y[~big] + dy * r[~big]), (p[~big] / 7).astype(np.float32))
    for dx, dy in off[::-1]: g[cell(x[big] + dx * r[big], y[big] + dy * r[big])] = (p[big] / area[big]).astype(np.float32)
g = g.reshape(N, N)
print('people in source', total, 'in grid before scaling', float(g.sum(dtype=np.float64)))
size = 0; left = 0
os.makedirs(out, exist_ok=True)
for by in range(16):
    for bx in range(16):
        b = g[by * 2048:by * 2048 + 2048, bx * 2048:bx * 2048 + 2048]; t = true[by * 16 + bx]
        if not b.any(): continue
        b = b * (t / b.sum(dtype=np.float64))
        q = np.clip(np.round(K * np.log2(1 + b)), 0, 255).astype(np.uint8); left += (2 ** (q / K) - 1).sum()
        d = gzip.compress(q.tobytes(), 9, mtime=0); size += len(d)
        open(f'{out}/{bx}_{by}.bin', 'wb').write(d)
print('bytes', size, 'people after rounding', left)
