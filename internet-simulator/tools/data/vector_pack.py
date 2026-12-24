"""Packs vector tiles (z0-8) for the APK: vec/low.bin holds z0-4, vec/{bx}_{by}.bin the tiles z5-8 of one z4 square.
File: length of the index (u32), JSON index "z/x/y": [offset, length], gzipped MVT tiles. Usage: vector_pack.py in.pmtiles out_dir"""
import sys, os, json, struct
from pmtiles.reader import MmapSource, all_tiles
src, out = sys.argv[1:3]; os.makedirs(out, exist_ok=True); F = {}
for (z, x, y), d in all_tiles(MmapSource(open(src, 'rb'))):
    k = 'low' if z < 5 else f'{x >> (z - 4)}_{y >> (z - 4)}'; F.setdefault(k, {})[f'{z}/{x}/{y}'] = d
t = 0
for k, m in F.items():
    ix, off = {}, 0
    for n, d in m.items(): ix[n] = [off, len(d)]; off += len(d)
    j = json.dumps(ix, separators=(',', ':')).encode(); b = struct.pack('<I', len(j)) + j + b''.join(m.values()); t += len(b); open(f'{out}/{k}.bin', 'wb').write(b)
print(len(F), 'files', round(t / 1e6, 1), 'MB, largest', max(len(b''.join(m.values())) for m in F.values()) / 1e6)
