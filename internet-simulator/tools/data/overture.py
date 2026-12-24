"""Reads only the needed columns of Overture Maps (OpenStreetMap data, ODbL) and keeps what the flat map shows.
Usage: overture.py roads|water|places outdir part parts"""
import sys, pickle, os
import numpy as np, shapely, pyarrow.fs as fs, pyarrow.parquet as pq, pyarrow.compute as pc
kind, out, part, parts = sys.argv[1], sys.argv[2], int(sys.argv[3]), int(sys.argv[4])
s = fs.S3FileSystem(anonymous=True, region='us-west-2', request_timeout=60, connect_timeout=20)
R = 'overturemaps-us-west-2/release/2026-12-16.0/'
P = {'roads': 'theme=transportation/type=segment', 'water': 'theme=base/type=water'}[kind]
ROAD = {'motorway': 1, 'trunk': 2, 'primary': 3, 'secondary': 4}
files = sorted(f.path for f in s.get_file_info(fs.FileSelector(R + P)))[part::parts]
os.makedirs(out, exist_ok=True)
for n, path in enumerate(files):
    dst = f'{out}/{kind}_{os.path.basename(path)[:10]}.pkl'
    if os.path.exists(dst): continue
    for attempt in range(5):
        try:
            res = []
            f = pq.ParquetFile(path, filesystem=s, pre_buffer=True)
            for i in range(f.metadata.num_row_groups):
                if kind == 'roads':
                    a = f.read_row_group(i, columns=['class'])['class']
                    m = pc.is_in(a, value_set=__import__('pyarrow').array(list(ROAD)))
                    if not pc.any(m).as_py(): continue
                    c = np.array([ROAD[x] for x in a.filter(m).to_pylist()], np.uint8)
                    g = f.read_row_group(i, columns=['geometry'])['geometry'].filter(m)
                    k = shapely.simplify(shapely.from_wkb(g.to_numpy()), .0006, preserve_topology=False)
                else:
                    t = f.read_row_group(i, columns=['subtype', 'bbox'])
                    b = t['bbox'].combine_chunks(); w = np.maximum(b.field('xmax').to_numpy() - b.field('xmin').to_numpy(), b.field('ymax').to_numpy() - b.field('ymin').to_numpy())
                    st = np.array(t['subtype'].to_pylist(), object)
                    m = (w > .012) & np.isin(st, ['river', 'lake', 'reservoir', 'water', 'canal'])
                    if not m.any(): continue
                    g = f.read_row_group(i, columns=['geometry'])['geometry'].to_numpy()[m]
                    k = shapely.from_wkb(g); ok = np.isin(shapely.get_type_id(k), [3, 6]); k = shapely.simplify(k[ok], .0008, preserve_topology=False); c = np.ones(len(k), np.uint8)
                ok = ~shapely.is_empty(k)
                res.append((c[ok], shapely.to_wkb(k[ok])))
            pickle.dump(res, open(dst, 'wb')); break
        except OSError as e:
            print('retry', path[-30:], str(e)[:100], flush=True)
    print(kind, part, n + 1, len(files), flush=True)
