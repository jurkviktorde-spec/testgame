"""Downloads terrarium elevation tiles (AWS Terrain Tiles) of one zoom. Usage: dem_fetch.py outdir zoom"""
import sys, os, subprocess
from concurrent.futures import ThreadPoolExecutor
out, z = sys.argv[1], int(sys.argv[2])
n = 2 ** z
def get(t):
    x, y = t; f = f'{out}/{x}_{y}.png'
    if os.path.exists(f) and os.path.getsize(f): return 0
    r = subprocess.run(['curl', '-sf', '--retry', '4', '--max-time', '60', '-o', f, f'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png'])
    return r.returncode != 0
land = set(tuple(map(int, l.split())) for l in open(sys.argv[3])) if len(sys.argv) > 3 else {(x, y) for x in range(n) for y in range(n)}
with ThreadPoolExecutor(24) as p: print('failed', sum(p.map(get, sorted(land))), 'of', len(land))
