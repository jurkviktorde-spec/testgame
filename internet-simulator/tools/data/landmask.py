"""Land coverage per 0.25 degree cell from Natural Earth 1:50m land."""
import numpy as np, shapefile, os
from PIL import Image, ImageDraw
from places import REF, HERE
K = 6
im = Image.new("L", (1440 * K, 720 * K), 0); d = ImageDraw.Draw(im)
def area(r): return sum(r[i][0] * r[i + 1][1] - r[i + 1][0] * r[i][1] for i in range(len(r) - 1))
holes = []
for s in shapefile.Reader(f"{REF}/ne/ne_50m_land/ne_50m_land.shp").shapes():
    p = list(s.parts) + [len(s.points)]
    for i in range(len(p) - 1):
        r = s.points[p[i]:p[i + 1]]
        q = [((x + 180) * 4 * K, (90 - y) * 4 * K) for x, y in r]
        (holes.append(q) if area(r) > 0 else d.polygon(q, fill=255))
for h in holes: d.polygon(h, fill=0)
a = np.asarray(im, np.float32).reshape(720, K, 1440, K).mean((1, 3))
a.astype(np.uint8).tofile(f"{HERE}/build/landmask.bin")
