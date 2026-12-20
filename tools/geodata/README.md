# Geodata tools

## build_region_pack.py
Builds offline vector-tile packs (PMTiles) from Overture Maps GeoParquet on public S3. Only features whose
source is OpenStreetMap are kept (© OpenStreetMap contributors, ODbL). No API keys, no OSM tile servers.

```bash
pip install pyarrow shapely mapbox-vector-tile pmtiles
# Detailed Bundesland pack (streets, buildings) — installed in the app from a .dpack file
python3 -I build_region_pack.py --region DE-TH --pack-id de-th --name Thüringen --maxzoom 14 --out out/
# Low-zoom packs shipped inside the APK
python3 -I build_region_pack.py --region DE-TH --pack-id de-th-low --name "Thüringen (обзор)" --maxzoom 10 --out out/
python3 -I build_region_pack.py --country DE --pack-id de-overview --name "Deutschland (обзор)" --maxzoom 8 --overview --out out/
# Package for installation on the phone
cd out && cp de-th.manifest.json manifest.json && zip -0 de-th.dpack manifest.json de-th.pmtiles
```

Region codes are ISO 3166-2: DE-BW, DE-BY, DE-BE, DE-BB, DE-HB, DE-HH, DE-HE, DE-MV, DE-NI, DE-NW, DE-RP, DE-SL, DE-SN, DE-ST, DE-SH, DE-TH.
Thüringen z0–14 takes ≈ 5 min on 4 cores and ≈ 8 GB RAM and produces ≈ 125 MB.

### Layer schema (`deutschland-v1`)
| layer | geometry | properties |
|---|---|---|
| boundary | line | kind (country/region/county/locality), admin_level |
| place | point | name, class (city/town/village/hamlet/…), population, osm_id |
| water / waterway | polygon / line | class, name |
| landcover | polygon | class (forest, grass, wetland, …) |
| landuse | polygon | class, subtype, name, osm_id |
| transportation | line | kind (road/rail), class, name, ref, osm_id |
| building | polygon (z14) | osm_id, class, height, levels, name |
| poi | point | subtype (transit, power, airport, …), class, name, osm_id |

## preview/
Renders the app's generated style with MapLibre GL JS in headless Chromium to check tiles and style:
export the style with `./gradlew :core:map:testDebugUnitTest -DstylePreviewDir=<dir-with-packs> --rerun`,
then `npm i maplibre-gl pmtiles && node server.js & node shot.js`.
