"""Prepares sources for the vector map: joins short pieces of roads, writes GeoJSON lines for tippecanoe.
Usage: vector_export.py geo_dir out_dir part parts   (part 0 also writes borders, land, rivers and lakes of Natural Earth)"""
import sys, os, glob, json, pickle, zipfile, io
import numpy as np, shapely, shapefile
geo, out, part, parts = sys.argv[1], sys.argv[2], int(sys.argv[3]), int(sys.argv[4]); os.makedirs(out, exist_ok=True)
MINZ = {1: 4, 2: 6, 3: 7, 4: 9}
def write(f, geoms, props, minz, layer):
    shapely.set_precision
    tail = '","properties":' + json.dumps(props) + ',"tippecanoe":{"minzoom":%d,"layer":"%s"}}\n' % (minz, layer)
    head = '{"type":"Feature","geometry":'
    for g in geoms:
        if not shapely.is_empty(g): f.write(head + shapely.to_geojson(g) + tail[1:])
for p in sorted(glob.glob(f'{geo}/ov/*.pkl'))[part::parts]:
    dst = f'{out}/{os.path.basename(p)[:-4]}.json'
    if os.path.exists(dst): continue
    kind = os.path.basename(p).split('_')[0]; rows = pickle.load(open(p, 'rb'))
    with open(dst + '.tmp', 'w') as f:
        if kind == 'roads' and rows:
            c = np.concatenate([r[0] for r in rows]); g = shapely.from_wkb(np.concatenate([r[1] for r in rows]))
            for k in (1, 2, 3, 4):
                m = g[c == k]
                if not len(m): continue
                m = shapely.get_parts(shapely.line_merge(shapely.multilinestrings(shapely.get_parts(m)))); m = shapely.set_precision(shapely.simplify(m, .0008, preserve_topology=False), 1e-4, mode='pointwise')
                m = m[shapely.length(m) > (.002 if k < 3 else .004)]; write(f, m, {'k': k}, MINZ[k], 'road')
        elif rows:
            g = shapely.set_precision(shapely.from_wkb(np.concatenate([r[1] for r in rows])), 1e-4, mode='pointwise'); s = np.sqrt(shapely.area(g))
            for lo, hi, z in ((.5, 99, 3), (.12, .5, 5), (.03, .12, 7), (.008, .03, 9)): write(f, g[(s >= lo) & (s < hi)], {}, z, 'water')
    os.rename(dst + '.tmp', dst)
if part == 0:
    def shp(name): return shapefile.Reader(f'{geo}/ne/{name}/{name}')
    with open(f'{out}/ne.json', 'w') as f:
        for r in shp('ne_10m_rivers_lake_centerlines').iterShapeRecords():
            if r.shape.points and r.record['scalerank'] <= 9: write(f, [shapely.from_geojson(json.dumps(r.shape.__geo_interface__))], {}, max(3, min(8, int(r.record['scalerank']))), 'river')
        def edges(name, layer, z):
            seen = {}
            for r in shp(name).iterShapes():
                P = r.points; S = list(r.parts) + [len(P)]
                for a, b in zip(S, S[1:]):
                    for u, v in zip(P[a:b], P[a + 1:b]):
                        u = (round(u[0], 5), round(u[1], 5)); v = (round(v[0], 5), round(v[1], 5)); k = (u, v) if u < v else (v, u); seen[k] = seen.get(k, 0) + 1
            # only the lines between two neighbours: the coast is drawn by the land itself
            l = shapely.line_merge(shapely.multilinestrings([list(k) for k, n in seen.items() if n > 1])); write(f, shapely.get_parts(l), {}, z, layer)
        edges('ne_10m_admin_0_countries', 'border', 0); edges('ne_10m_admin_1_states_provinces', 'region', 4)
    z = zipfile.ZipFile(f'{geo}/simplified-land-polygons-complete-3857.zip'); n = [x for x in z.namelist() if x.endswith('.shp')][0][:-4]
    r = shapefile.Reader(shp=io.BytesIO(z.read(n + '.shp')), shx=io.BytesIO(z.read(n + '.shx'))); R = 6378137.
    def ll(p): x = p[:, 0] / R * 180 / np.pi; return np.stack([x, np.degrees(np.arctan(np.sinh(p[:, 1] / R)))], 1)
    with open(f'{out}/land.json', 'w') as f:
        for s in r.iterShapes():
            g = shapely.transform(shapely.from_geojson(json.dumps(s.__geo_interface__)), ll); g = shapely.set_precision(shapely.simplify(g, .0008, preserve_topology=True), 1e-4, mode='pointwise'); a = shapely.area(g); write(f, [g], {}, 0 if a > .3 else 4 if a > .01 else 6 if a > .001 else 8, 'land')
print('done', part)
