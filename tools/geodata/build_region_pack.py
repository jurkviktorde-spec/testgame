#!/usr/bin/env python3
"""
Builds an offline regional map pack for the Deutschland game.

Input:  Overture Maps GeoParquet on public S3 (OpenStreetMap-derived themes, ODbL), filtered to the
        polygon of one German region (Bundesland) or the whole country.
Output: <out>/<pack_id>.pmtiles  vector tiles (MVT, gzip) in the game's own layer schema
        <out>/<pack_id>.manifest.json  id, version, bbox, zoom range, SHA-256, attribution

Only features whose source dataset is OpenStreetMap are kept, so every geometry is real OSM data.
Game values are NOT part of the pack: the pack is pure geography.

Usage:
  python3 -I build_region_pack.py --region DE-TH --pack-id de-th --name Thüringen --minzoom 0 --maxzoom 14 --out out/
  python3 -I build_region_pack.py --country DE --pack-id de-overview --name Deutschland --minzoom 0 --maxzoom 8 --overview --out out/

Dependencies (PyPI): pyarrow, shapely>=2, mapbox-vector-tile>=2, pmtiles
"""
import argparse, gzip, hashlib, json, math, os, sys, time
from concurrent.futures import ProcessPoolExecutor

import numpy as np
import pyarrow.compute as pc
import pyarrow.dataset as ds
import pyarrow.fs as pafs
import shapely
from shapely import STRtree
import mapbox_vector_tile
from pmtiles.tile import zxy_to_tileid, TileType, Compression
from pmtiles.writer import Writer

RELEASE = "2026-12-16.0"
BUCKET = "overturemaps-us-west-2/release"
SCHEMA_VERSION = 1
EARTH = 20037508.342789244
EXTENT = 4096
BUFFER = 64  # tile units of buffer around each tile for clipping

S3 = pafs.S3FileSystem(anonymous=True, region="us-west-2")


def log(*a):
    print(time.strftime("%H:%M:%S"), *a, flush=True)


def dataset(theme, typ):
    return ds.dataset(f"{BUCKET}/{RELEASE}/theme={theme}/type={typ}/", filesystem=S3, format="parquet")


def bbox_filter(b):
    xmin, ymin, xmax, ymax = b
    return ((pc.field("bbox", "xmax") >= xmin) & (pc.field("bbox", "xmin") <= xmax) &
            (pc.field("bbox", "ymax") >= ymin) & (pc.field("bbox", "ymin") <= ymax))


def to_mercator(geoms):
    def f(c):
        x = c[:, 0] * EARTH / 180.0
        lat = np.clip(c[:, 1], -85.0511, 85.0511)
        y = np.log(np.tan((90 + lat) * math.pi / 360.0)) * EARTH / math.pi
        return np.column_stack([x, y])
    return shapely.transform(geoms, f)


def osm_id(sources):
    """OSM record id like 'w123456' from the Overture source list, or None if not OSM-derived."""
    for s in sources or []:
        if s.get("dataset") == "OpenStreetMap":
            rid = s.get("record_id") or ""
            return rid.split("@")[0]
    return None


def area_minzoom(area_m2, base=4):
    # A polygon becomes visible when it is roughly >= 4 px wide.
    if area_m2 <= 0:
        return 14
    side = math.sqrt(area_m2)
    for z in range(base, 15):
        mpp = 2 * EARTH / (256 * 2 ** z)
        if side / mpp >= 4:
            return z
    return 14


ROAD_MINZOOM = {"motorway": 5, "trunk": 6, "primary": 8, "secondary": 9, "tertiary": 10,
                "unclassified": 12, "residential": 12, "living_street": 13, "service": 13, "pedestrian": 13,
                "footway": 14, "cycleway": 14, "path": 14, "track": 13, "steps": 14, "bridleway": 14}
WATERWAY_MINZOOM = {"river": 8, "canal": 10, "stream": 12}
PLACE_MINZOOM = {"city": 5, "town": 8, "village": 11, "hamlet": 13, "suburb": 12, "neighborhood": 13}
BOUNDARY_MINZOOM = {"country": 0, "region": 0, "county": 7, "macrocounty": 7, "localadmin": 9, "locality": 9}
POI_KEEP = {"transit": 10, "power": 12, "communication": 13, "airport": 9}


def load_layers(region_geom, bounds, overview, maxzoom):
    """Returns {layer: (geoms_wgs84 ndarray, props list, minzoom ndarray)}."""
    prepared = region_geom
    shapely.prepare(prepared)
    out = {}

    def fetch(theme, typ, columns, extra=None, keep=None):
        """Streams record batches (bounded memory); keeps rows inside the region for which keep(row) is true."""
        f = bbox_filter(bounds)
        if extra is not None:
            f = f & extra
        t0 = time.time()
        rows, geoms = [], []
        scanner = dataset(theme, typ).scanner(filter=f, columns=columns + ["geometry", "sources"], batch_size=20_000)
        for batch in scanner.to_batches():
            if batch.num_rows == 0:
                continue
            cols = {c: batch.column(c).to_pylist() for c in columns + ["sources"]}
            g = shapely.from_wkb(batch.column("geometry").to_numpy(zero_copy_only=False))
            inside = shapely.intersects(prepared, g)
            for i in np.nonzero(inside)[0]:
                r = {c: cols[c][i] for c in cols}
                r["osm"] = osm_id(r.pop("sources"))
                if r["osm"] and (keep is None or keep(r)):
                    rows.append(r)
                    geoms.append(g[i])
        log(f"{theme}/{typ}: {len(rows)} OSM features ({time.time()-t0:.0f}s)")
        return rows, np.array(geoms, dtype=object)

    def add(layer, geoms, props, minz):
        if layer in out:
            g, p, m = out[layer]
            out[layer] = (np.concatenate([g, geoms]), p + props, np.concatenate([m, minz]))
        else:
            out[layer] = (np.asarray(geoms), props, np.asarray(minz, dtype=np.int8))

    def name(r):
        n = r.get("names")
        return n.get("primary") if n else None

    # Boundaries (division_boundary is mixed-source: keep OSM ones).
    rows, geoms = fetch("divisions", "division_boundary", ["subtype", "admin_level"],
                        pc.field("country") == "DE")
    sel = [i for i, r in enumerate(rows) if r["subtype"] in BOUNDARY_MINZOOM and r["osm"]]
    add("boundary", geoms[sel], [{"kind": rows[i]["subtype"], "admin_level": rows[i]["admin_level"] or 0} for i in sel],
        [BOUNDARY_MINZOOM[rows[i]["subtype"]] for i in sel])

    # Places (division points).
    rows, geoms = fetch("divisions", "division", ["subtype", "class", "names", "population"], pc.field("country") == "DE")
    sel, props, mz = [], [], []
    for i, r in enumerate(rows):
        cls = r["class"] or r["subtype"]
        if r["subtype"] not in ("locality", "neighborhood", "county") or not name(r):
            continue
        z = PLACE_MINZOOM.get(cls, 10 if r["subtype"] == "county" else 12)
        if overview and z > 8:
            continue
        sel.append(i); mz.append(z)
        props.append({"name": name(r), "class": cls, "population": r["population"] or 0, "osm_id": r["osm"] or ""})
    add("place", geoms[sel], props, mz)

    # Water polygons and waterways.
    rows, geoms = fetch("base", "water", ["subtype", "class", "names"])
    merc_area = shapely.area(to_mercator(geoms))
    for i, r in enumerate(rows):
        if not r["osm"]:
            continue
        g = geoms[i]
        if g.geom_type in ("Polygon", "MultiPolygon"):
            z = area_minzoom(merc_area[i], base=0)
            if overview and z > 8:
                continue
            add("water", [g], [{"class": r["subtype"] or "water", "name": name(r) or ""}], [z])
        elif g.geom_type in ("LineString", "MultiLineString"):
            z = WATERWAY_MINZOOM.get(r["class"] or r["subtype"], 13)
            if overview and z > 8:
                continue
            add("waterway", [g], [{"class": r["class"] or r["subtype"], "name": name(r) or ""}], [z])

    if not overview:
        # Natural land cover from OSM (forest, grass, wetland, ...).
        rows, geoms = fetch("base", "land", ["subtype", "class"])
        poly = shapely.get_type_id(geoms) >= 3
        merc_area = shapely.area(to_mercator(geoms))
        sel = [i for i, r in enumerate(rows) if poly[i] and r["osm"] and r["subtype"] in
               ("forest", "grass", "wetland", "shrub", "rock", "sand", "tree")]
        add("landcover", geoms[sel], [{"class": rows[i]["subtype"]} for i in sel],
            [max(8, area_minzoom(merc_area[i])) for i in sel])

        # Land use (residential, industrial, parks, ...).
        rows, geoms = fetch("base", "land_use", ["subtype", "class", "names"])
        poly = shapely.get_type_id(geoms) >= 3
        merc_area = shapely.area(to_mercator(geoms))
        sel = [i for i, r in enumerate(rows) if poly[i] and r["osm"]]
        add("landuse", geoms[sel], [{"class": rows[i]["class"] or rows[i]["subtype"], "subtype": rows[i]["subtype"] or "",
                                     "name": name(rows[i]) or "", "osm_id": rows[i]["osm"]} for i in sel],
            [max(8, area_minzoom(merc_area[i])) for i in sel])

        # Infrastructure POIs (stations, power plants, ...): stored as points.
        rows, geoms = fetch("base", "infrastructure", ["subtype", "class", "names"],
                            keep=lambda r: r["subtype"] in POI_KEEP)
        sel = [i for i, r in enumerate(rows) if r["subtype"] in POI_KEEP and r["osm"]
               and (r["subtype"] != "power" or r["class"] in ("power_plant", "substation", "plant"))]
        pts = shapely.point_on_surface(geoms[sel]) if sel else np.array([])
        add("poi", pts, [{"subtype": rows[i]["subtype"], "class": rows[i]["class"] or "", "name": name(rows[i]) or "",
                          "osm_id": rows[i]["osm"]} for i in sel],
            [POI_KEEP[rows[i]["subtype"]] if rows[i]["class"] in ("railway_station", "station", "aerodrome", "airport")
             else 13 for i in sel])

    # Transportation (roads and railways).
    classes = [c for c, z in ROAD_MINZOOM.items() if not overview or z <= 8]
    extra = ((pc.field("subtype") == "road") & pc.field("class").isin(classes)) | (pc.field("subtype") == "rail")
    rows, geoms = fetch("transportation", "segment", ["subtype", "class", "names", "routes"], extra)
    sel, props, mz = [], [], []
    for i, r in enumerate(rows):
        if not r["osm"]:
            continue
        if r["subtype"] == "rail":
            z = 8 if r["class"] == "standard_gauge" else 11
            if overview and z > 8:
                continue
            props.append({"kind": "rail", "class": r["class"] or "rail", "name": name(r) or "", "osm_id": r["osm"]})
        else:
            z = ROAD_MINZOOM[r["class"]]
            ref = next((x.get("ref") for x in (r["routes"] or []) if x.get("ref")), "")
            props.append({"kind": "road", "class": r["class"], "name": name(r) or "", "ref": ref or "",
                          "osm_id": r["osm"]})
        sel.append(i); mz.append(z)
    add("transportation", geoms[sel], props, mz)

    if not overview and maxzoom >= 14:
        rows, geoms = fetch("buildings", "building", ["class", "subtype", "height", "num_floors", "names"])
        sel = [i for i, r in enumerate(rows) if r["osm"]]
        add("building", geoms[sel], [{"osm_id": rows[i]["osm"], "class": rows[i]["class"] or rows[i]["subtype"] or "",
                                      "height": rows[i]["height"] or 0.0, "levels": rows[i]["num_floors"] or 0,
                                      "name": name(rows[i]) or ""} for i in sel], [14] * len(sel))
    return out


# ---------------------------------------------------------------------------------------- tiling

LAYERS = None  # {layer: (mercator geoms, props, minzoom)} set in worker processes via fork
TREES = {}


def tile_bounds(z, x, y):
    size = 2 * EARTH / 2 ** z
    minx = -EARTH + x * size
    maxy = EARTH - y * size
    return minx, maxy - size, minx + size, maxy


def prepare_zoom(z):
    """Simplified geometries + spatial index per layer for one zoom."""
    global TREES
    TREES = {}
    tol = 2 * EARTH / (256 * 2 ** z) * 0.5
    for name, (geoms, props, minz) in LAYERS.items():
        idx = np.nonzero(minz <= z)[0]
        if len(idx) == 0:
            continue
        g = geoms[idx]
        if z < 14:
            g = shapely.simplify(g, tol, preserve_topology=True)
        TREES[name] = (STRtree(g), g, idx)


def render_tile(zxy):
    z, x, y = zxy
    b = tile_bounds(z, x, y)
    buf = (b[2] - b[0]) * BUFFER / EXTENT
    q = (b[0] - buf, b[1] - buf, b[2] + buf, b[3] + buf)
    box = shapely.box(*q)
    layers = []
    for name, (tree, g, idx) in TREES.items():
        hits = tree.query(box, predicate="intersects")
        if len(hits) == 0:
            continue
        clipped = shapely.clip_by_rect(g[hits], *q)
        props = LAYERS[name][1]
        feats = []
        for h, cg in zip(hits, clipped):
            if cg is None or cg.is_empty:
                continue
            p = {k: v for k, v in props[idx[h]].items() if v not in (None, "")}
            feats.append({"geometry": cg, "properties": p, "id": int(idx[h])})
        if feats:
            layers.append({"name": name, "features": feats})
    if not layers:
        return zxy, None
    data = mapbox_vector_tile.encode(layers, default_options={"quantize_bounds": b, "extents": EXTENT,
                                                             "on_invalid_geometry": mapbox_vector_tile.encoder.on_invalid_geometry_make_valid})
    return zxy, gzip.compress(data, 6)


def tiles_for(z, merc_bounds):
    n = 2 ** z
    size = 2 * EARTH / n
    x0 = max(0, int((merc_bounds[0] + EARTH) // size)); x1 = min(n - 1, int((merc_bounds[2] + EARTH) // size))
    y0 = max(0, int((EARTH - merc_bounds[3]) // size)); y1 = min(n - 1, int((EARTH - merc_bounds[1]) // size))
    return [(z, x, y) for x in range(x0, x1 + 1) for y in range(y0, y1 + 1)]


def main():
    global LAYERS
    ap = argparse.ArgumentParser()
    ap.add_argument("--region", help="ISO 3166-2 region code, e.g. DE-TH")
    ap.add_argument("--country", help="ISO country code for whole-country packs, e.g. DE")
    ap.add_argument("--pack-id", required=True)
    ap.add_argument("--name", required=True)
    ap.add_argument("--minzoom", type=int, default=0)
    ap.add_argument("--maxzoom", type=int, default=14)
    ap.add_argument("--overview", action="store_true", help="only major features (for low zoom national packs)")
    ap.add_argument("--version", type=int, default=1)
    ap.add_argument("--out", default="out")
    ap.add_argument("--workers", type=int, default=os.cpu_count())
    a = ap.parse_args()
    os.makedirs(a.out, exist_ok=True)

    # Region polygon from Overture divisions (OSM boundary relation).
    if a.region:
        f = (pc.field("region") == a.region) & (pc.field("subtype") == "region")
    else:
        f = (pc.field("country") == a.country) & (pc.field("subtype") == "country")
    areas = dataset("divisions", "division_area").to_table(filter=f, columns=["names", "geometry", "is_land"]).to_pylist()
    land = [r for r in areas if r.get("is_land") is not False] or areas
    region = shapely.union_all(shapely.from_wkb([r["geometry"] for r in land]))
    bounds = region.bounds
    log("region", a.name, bounds)

    layers = load_layers(region, bounds, a.overview, a.maxzoom)
    LAYERS = {k: (to_mercator(g), p, m) for k, (g, p, m) in layers.items()}
    merc_bounds = to_mercator(np.array([shapely.box(*bounds)]))[0].bounds

    tiles = {}
    for z in range(a.minzoom, a.maxzoom + 1):
        prepare_zoom(z)
        todo = tiles_for(z, merc_bounds)
        t0 = time.time()
        with ProcessPoolExecutor(a.workers) as ex:  # fork: workers inherit LAYERS/TREES
            for zxy, data in ex.map(render_tile, todo, chunksize=16):
                if data:
                    tiles[zxy_to_tileid(*zxy)] = data
        log(f"z{z}: {len(todo)} tiles ({time.time()-t0:.0f}s)")

    path = os.path.join(a.out, f"{a.pack_id}.pmtiles")
    with open(path, "wb") as fh:
        w = Writer(fh)
        for tid in sorted(tiles):
            w.write_tile(tid, tiles[tid])
        attribution = "© OpenStreetMap contributors (ODbL), via Overture Maps Foundation"
        cx, cy = region.centroid.x, region.centroid.y
        w.finalize(
            {"tile_type": TileType.MVT, "tile_compression": Compression.GZIP,
             "min_zoom": a.minzoom, "max_zoom": a.maxzoom,
             "min_lon_e7": int(bounds[0] * 1e7), "min_lat_e7": int(bounds[1] * 1e7),
             "max_lon_e7": int(bounds[2] * 1e7), "max_lat_e7": int(bounds[3] * 1e7),
             "center_zoom": min(a.maxzoom, 8), "center_lon_e7": int(cx * 1e7), "center_lat_e7": int(cy * 1e7)},
            {"name": a.name, "attribution": attribution, "schema": f"deutschland-v{SCHEMA_VERSION}",
             "vector_layers": [{"id": k, "fields": {}} for k in LAYERS]},
        )
    sha = hashlib.sha256(open(path, "rb").read()).hexdigest()
    manifest = {
        "id": a.pack_id, "name": a.name, "version": a.version, "schema": SCHEMA_VERSION,
        "kind": "overview" if a.overview else "region", "region": a.region or a.country,
        "bounds": list(bounds), "minZoom": a.minzoom, "maxZoom": a.maxzoom,
        "file": os.path.basename(path), "sizeBytes": os.path.getsize(path), "sha256": sha,
        "source": f"Overture Maps {RELEASE} (OpenStreetMap-derived features only)",
        "attribution": "© OpenStreetMap contributors (ODbL)", "builtAt": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
    }
    with open(os.path.join(a.out, f"{a.pack_id}.manifest.json"), "w") as fh:
        json.dump(manifest, fh, ensure_ascii=False, indent=1)
    log("written", path, manifest["sizeBytes"] // 1024, "KiB")


if __name__ == "__main__":
    main()
