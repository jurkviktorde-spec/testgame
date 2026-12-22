"""0.5 degree water mask for the repair ships (bit = 1 means water), with narrow straits and canals opened by hand."""
import numpy as np, base64, json, os
from places import HERE
W, H = 720, 360
a = np.fromfile(f"{HERE}/build/landmask.bin", np.uint8).reshape(720, 1440).astype(np.float32)
a = a.reshape(H, 2, W, 2).mean((1, 3))
wet = a < 130
LINES = [
 [(36.0, -7), (35.95, -5.4), (36.1, -3)],                                   # Gibraltar
 [(39.5, 25.2), (40.2, 26.4), (40.7, 28), (41.1, 29.05), (41.8, 29.6)],     # Dardanelles, Bosporus
 [(31.8, 32.4), (30.5, 32.4), (29.8, 32.6), (28.5, 33.2), (27.2, 34.4)],    # Suez
 [(14.5, 42.3), (12.6, 43.3), (11.9, 44.5)],                                # Bab-el-Mandeb
 [(26.0, 55.0), (26.5, 56.5), (25.2, 57.3)],                                # Hormuz
 [(6.2, 97.5), (3.8, 99.8), (2.3, 101.6), (1.2, 103.4), (1.25, 104.3), (2.2, 105.2)], # Malacca, Singapore
 [(10, -80), (9.3, -79.9), (8.9, -79.5), (8, -79.4)],                       # Panama
 [(57.8, 10.9), (56.6, 11.8), (55.4, 11.0), (54.5, 11.0), (54.6, 13), (55.2, 15)], # Danish straits
 [(50.2, -0.5), (51.0, 1.5), (52, 2.8)],                                    # Dover
 [(-5.5, 106), (-6.0, 105.5), (-6.9, 104.6)], [(-7.5, 116), (-8.7, 115.8), (-9.5, 115.6)], # Sunda, Lombok
 [(-10.6, 141), (-10.6, 142.3), (-10.8, 144)], [(34.0, 130.5), (33.9, 130.9), (33.9, 132), (33.6, 133.2)], # Torres, Kanmon
 [(48.4, -124.8), (48.3, -123.3)], [(36.9, -75.6), (38, -76.2), (39.2, -76.4)], # Victoria, Chesapeake
 [(59.3, 21), (59.8, 25), (60, 28)], [(24.6, 119), (23.4, 118.3)], [(31.3, 122.3), (31.4, 121.6)],
]
for l in LINES:
  for (a1, o1), (a2, o2) in zip(l, l[1:]):
    for f in np.linspace(0, 1, 60):
      y, x = int((90 - (a1 + (a2 - a1) * f)) * 2), int((o1 + (o2 - o1) * f + 180) * 2); wet[y, x] = True
# keep only the connected ocean
seen = np.zeros_like(wet); st = [(200, 300)]; assert wet[200, 300]; seen[200, 300] = True
while st:
  y, x = st.pop()
  for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
    yy, xx = y + dy, (x + dx) % W
    if 0 <= yy < H and wet[yy, xx] and not seen[yy, xx]: seen[yy, xx] = True; st.append((yy, xx))
json.dump(base64.b64encode(np.packbits(seen).tobytes()).decode(), open(f"{HERE}/../../src/data/seamask.json", "w"))
print("water share", seen.mean())
