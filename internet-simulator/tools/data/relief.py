"""Terrarium tiles z7 -> relief pictures (WebP, z0..z6) in packs per z4 tile + low.bin, and heights for radio (512x512 per z4 tile, two planes: height code, roughness).
height = code*code*0.14 m, roughness (local height difference) = 10*(2^(code/4)-1) m. Usage: relief.py demdir outdir"""
import sys, os, io, gzip, struct, json
import numpy as np
from PIL import Image
from multiprocessing import Pool
dem, out = sys.argv[1], sys.argv[2]
def tile(x, y):
    f = f'{dem}/{x % 128}_{y}.png'
    if y < 0 or y > 127 or not os.path.exists(f): return None
    a = np.asarray(Image.open(f).convert('RGB')).astype(np.float32)
    return a[..., 0] * 256 + a[..., 1] + a[..., 2] / 256 - 32768
def pack(d):
    """{(z,x,y): bytes} -> u32 length of json index, index {"z/x/y":[offset,length]}, data"""
    ix, b, o = {}, [], 0
    for k, v in sorted(d.items()): ix['%d/%d/%d' % k] = [o, len(v)]; b.append(v); o += len(v)
    j = json.dumps(ix, separators=(',', ':')).encode()
    return struct.pack('<I', len(j)) + j + b''.join(b)
def webp(a, q=50):
    f = io.BytesIO(); Image.fromarray(a).save(f, 'webp', quality=q, method=4); return f.getvalue()
def block(k):
    bx, by = k
    H = np.zeros((2048 + 16, 2048 + 16), np.float32); any_ = False
    for ty in range(-1, 9):
        for tx in range(-1, 9):
            t = tile(bx * 8 + tx, by * 8 + ty)
            if t is None: continue
            if 0 <= tx < 8 and 0 <= ty < 8: any_ = True
            y0, x0 = ty * 256 + 8, tx * 256 + 8
            ys, xs = max(0, y0), max(0, x0); ye, xe = min(2064, y0 + 256), min(2064, x0 + 256)
            H[ys:ye, xs:xe] = t[ys - y0:ye - y0, xs - x0:xe - x0]
    if not any_: return k, None
    H = np.maximum(H, 0)
    yy = (np.arange(2064) - 8 + by * 2048 + .5) / 32768
    res = 40075016.7 / 32768 / np.cosh(np.pi * (1 - 2 * yy))
    dy, dx = np.gradient(H); dy /= res[:, None]; dx /= res[:, None]
    ex = 5.0; nx, ny = -dx * ex, -dy * ex; l = np.sqrt(nx * nx + ny * ny + 1)
    s = (nx * -.55 + ny * -.55 + .63) / l
    S = np.clip(128 + (s - .63) * 200, 0, 255)[8:-8, 8:-8].astype(np.uint8)
    d = {}; im = S
    for z in (7, 6, 5, 4):
        n = 2 ** (z - 4)
        for y in range(n if z < 7 else 0):
            for x in range(n):
                t = im[y * 256:y * 256 + 256, x * 256:x * 256 + 256]
                if t.max() - t.min() < 5: continue
                d[(z, bx * n + x, by * n + y)] = webp(t)
        im = np.asarray(Image.fromarray(im).resize((im.shape[1] // 2,) * 2, Image.BOX))
    low = {k: d.pop(k) for k in [k for k in d if k[0] == 4]}
    if d: open(f'{out}/shade/{bx}_{by}.bin', 'wb').write(pack(d))
    h = H[8:-8, 8:-8]
    m = h.reshape(512, 4, 512, 4).mean((1, 3))
    g = np.pad(h, 1, mode='edge'); hi = lo = None
    for a in (0, 1, 2):
        for b in (0, 1, 2):
            v = g[a:a + 2048, b:b + 2048]; hi = v if hi is None else np.maximum(hi, v); lo = v if lo is None else np.minimum(lo, v)
    r = (hi - lo).reshape(512, 4, 512, 4).mean((1, 3))
    if h.max() > 1:
        c = np.clip(np.round(np.sqrt(m / .14)), 0, 255).astype(np.uint8); q = np.clip(np.round(4 * np.log2(1 + r / 10)), 0, 255).astype(np.uint8)
        dl = np.diff(c, axis=1, prepend=0).astype(np.uint8)   # difference from the left neighbour compresses better
        open(f'{out}/height/{bx}_{by}.bin', 'wb').write(gzip.compress(dl.tobytes() + q.tobytes(), 9, mtime=0))
    return k, (im, low)
if __name__ == '__main__':
    for s in ('shade', 'height'): os.makedirs(f'{out}/{s}', exist_ok=True)
    W = np.full((16 * 128, 16 * 128), 128, np.uint8); low = {}
    with Pool(3) as p:
        for (bx, by), r in p.imap_unordered(block, [(x, y) for x in range(16) for y in range(16)]):
            if r: W[by * 128:by * 128 + 128, bx * 128:bx * 128 + 128] = r[0]; low.update(r[1])
    for z in (3, 2, 1, 0):
        n = 2 ** z; im = np.asarray(Image.fromarray(W).resize((n * 256,) * 2, Image.BOX))
        for y in range(n):
            for x in range(n): low[(z, x, y)] = webp(im[y * 256:y * 256 + 256, x * 256:x * 256 + 256])
    open(f'{out}/shade/low.bin', 'wb').write(pack(low))
