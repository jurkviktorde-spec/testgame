import type { GeoJSONSource, Map as MLMap, MapGeoJSONFeature, RasterTileSource, StyleSpecification } from 'maplibre-gl'
import { sim } from '../../app/client'
import { gunzip, unpack } from '../../isp/geo'
import type { Layer } from '../../isp/paint'
import { isp } from './state'

type FC = { type: 'FeatureCollection'; features: { type: 'Feature'; properties: Record<string, unknown>; geometry: { type: string; coordinates: unknown } }[] }
const none = (): FC => ({ type: 'FeatureCollection', features: [] })
export type Hit = { kind: 'tower' | 'zone' | 'crowd'; id: number } | { kind: 'hole'; lat: number; lon: number } | { kind: 'place'; lat: number; lon: number }
/** Colours of stations by state: fine, busy, crowded, broken, under construction, off. */
export const STATE = ['#57d3c3', '#ffb347', '#ff7a45', '#ff5c52', '#8fb7ff', '#a18cff']

// ---- pieces of the offline map: several tiles in one file
const packs = new Map<string, Promise<Map<string, Uint8Array> | null>>()
function pack(path: string) { let p = packs.get(path); if (p) { packs.delete(path); packs.set(path, p) } else { p = fetch(`./map/${path}`).then(async r => (r.ok && !(r.headers.get('content-type') ?? '').includes('html') ? unpack(new Uint8Array(await r.arrayBuffer())) : null)).catch(() => null); packs.set(path, p); if (packs.size > 9) packs.delete([...packs.keys()].find(k => !k.endsWith('low.bin'))!) } return p }
const part = (u: string) => u.split('://')[1].split('/')
let mod: Promise<typeof import('maplibre-gl')> | null = null
function library() {
  return (mod ??= Promise.all([import('maplibre-gl'), import('maplibre-gl/dist/maplibre-gl-worker.mjs?url')]).then(([m, w]) => {
    m.setWorkerUrl(w.default); m.setWorkerCount(2)
    m.addProtocol('vec', async q => { const [z, x, y] = part(q.url).map(Number), b = await pack(z < 5 ? 'vec/low.bin' : `vec/${x >> (z - 4)}_${y >> (z - 4)}.bin`), t = b?.get(`${z}/${x}/${y}`); return { data: t ? (await gunzip(t)).buffer as ArrayBuffer : new ArrayBuffer(0) } })
    m.addProtocol('shade', async q => { const [z, x, y] = part(q.url).map(Number), b = await pack(z < 5 ? 'shade/low.bin' : `shade/${x >> (z - 4)}_${y >> (z - 4)}.bin`), t = b?.get(`${z}/${x}/${y}`); return { data: t ? await relief(t) : await blank() } })
    m.addProtocol('isp', async q => { const [layer, b, cc, , z, x, y, rival] = part(q.url), r = await sim.ispTile(+b, cc, layer as Layer, +z, +x, +y, rival ? decodeURIComponent(rival) : ''); return { data: r ? await bitmap(r) : await blank() } })
    return m
  }))
}
const bitmap = (d: Uint8ClampedArray) => createImageBitmap(new ImageData(d as Uint8ClampedArray<ArrayBuffer>, Math.sqrt(d.length / 4))), blank = () => createImageBitmap(new ImageData(1, 1))
/** Grey relief becomes light and shadow over any colours. */
async function relief(b: Uint8Array) { const i = await createImageBitmap(new Blob([b as BlobPart], { type: 'image/webp' })), c = new OffscreenCanvas(i.width, i.height), x = c.getContext('2d', { willReadFrequently: true })!; x.drawImage(i, 0, 0); const d = x.getImageData(0, 0, i.width, i.height), p = d.data; for (let k = 0; k < p.length; k += 4) { const v = p[k] - 128, w = v > 0 ? 200 : 0; p[k] = w; p[k + 1] = w ? 225 : 0; p[k + 2] = w ? 235 : 0; p[k + 3] = Math.min(255, Math.abs(v) * (v > 0 ? 0.9 : 2.2)) } return createImageBitmap(d) }

const F = ['Golos Text Variable'], vec = (id: string, layer: string, type: 'line' | 'fill', paint: object, minzoom = 0, filter?: unknown, layout?: object) => ({ id, type, source: 'vec', 'source-layer': layer, paint, minzoom, ...(filter ? { filter } : {}), ...(layout ? { layout } : {}) })
const byZoom = (...s: number[]) => ['interpolate', ['exponential', 1.5], ['zoom'], ...s]
function style(): StyleSpecification {
  const line = { 'line-cap': 'round', 'line-join': 'round' }, gj = (extra = {}) => ({ type: 'geojson', data: none(), ...extra })
  return {
    version: 8, sources: { vec: { type: 'vector', tiles: ['vec://{z}/{x}/{y}'], maxzoom: 8, attribution: '' }, shade: { type: 'raster', tiles: ['shade://{z}/{x}/{y}'], maxzoom: 6, tileSize: 512 }, people: { type: 'raster', tiles: ['isp://people/0/0/0/{z}/{x}/{y}/'], minzoom: 4, maxzoom: 9, tileSize: 256 }, towns: gj(), zones: gj(), st: gj(), holes: gj(), crowds: gj(), draft: gj() },
    layers: [
      { id: 'sea', type: 'background', paint: { 'background-color': '#0a151c' } }, vec('land', 'land', 'fill', { 'fill-color': '#1b2730', 'fill-antialias': true }), { id: 'shade', type: 'raster', source: 'shade', paint: { 'raster-opacity': 0.55, 'raster-fade-duration': 0 } },
      { id: 'people', type: 'raster', source: 'people', minzoom: 4, layout: { visibility: 'none' }, paint: { 'raster-opacity': 0.9, 'raster-fade-duration': 120 } },
      vec('water', 'water', 'fill', { 'fill-color': '#0d1d27' }), vec('river', 'river', 'line', { 'line-color': '#153140', 'line-width': byZoom(4, 0.5, 9, 2) }, 4, undefined, line),
      vec('r4', 'road', 'line', { 'line-color': '#33434d', 'line-width': byZoom(8, 0.4, 12, 1.8, 15, 4) }, 8, ['==', ['get', 'k'], 4], line), vec('r3', 'road', 'line', { 'line-color': '#43545e', 'line-width': byZoom(7, 0.4, 12, 2.4, 15, 6) }, 7, ['==', ['get', 'k'], 3], line),
      vec('r2', 'road', 'line', { 'line-color': '#566a75', 'line-width': byZoom(6, 0.4, 12, 3, 15, 7) }, 6, ['==', ['get', 'k'], 2], line), vec('r1', 'road', 'line', { 'line-color': '#7b8f99', 'line-width': byZoom(5, 0.4, 9, 1.4, 12, 3.4, 15, 8) }, 5, ['==', ['get', 'k'], 1], line),
      vec('region', 'region', 'line', { 'line-color': '#5b727f', 'line-width': 0.8, 'line-dasharray': [3, 3] }, 5), vec('border', 'border', 'line', { 'line-color': '#a9bbc0', 'line-width': byZoom(2, 0.6, 8, 1.8) }, 0, undefined, line),
      { id: 'zone', type: 'fill', source: 'zones', paint: { 'fill-color': ['match', ['get', 'st'], 3, '#ff5c52', 4, '#8fb7ff', '#C98500'], 'fill-opacity': 0.16 } }, { id: 'zone-l', type: 'line', source: 'zones', paint: { 'line-color': ['match', ['get', 'st'], 3, '#ff5c52', 4, '#8fb7ff', '#e0a63a'], 'line-width': 1.6 } },
      { id: 'draft', type: 'fill', source: 'draft', paint: { 'fill-color': '#57d3c3', 'fill-opacity': 0.14 } }, { id: 'draft-l', type: 'line', source: 'draft', paint: { 'line-color': '#57d3c3', 'line-width': 2.4 }, layout: { 'line-join': 'round' } },
      { id: 'st', type: 'circle', source: 'st', paint: { 'circle-radius': ['interpolate', ['linear'], ['zoom'], 3, 1.6, 7, 2.6, 10, 5, 13, 8], 'circle-color': ['match', ['get', 's'], 1, STATE[1], 2, STATE[2], 3, STATE[3], 4, STATE[4], 5, STATE[5], STATE[0]], 'circle-stroke-color': '#05080b', 'circle-stroke-width': ['interpolate', ['linear'], ['zoom'], 6, 0.4, 10, 1.6] } },
      { id: 'st-k', type: 'circle', source: 'st', minzoom: 9, filter: ['>', ['get', 'k'], 0], paint: { 'circle-radius': ['interpolate', ['linear'], ['zoom'], 9, 1.5, 13, 3], 'circle-color': ['match', ['get', 'k'], 2, '#ffffff', '#05211d'] } }, { id: 'st-on', type: 'circle', source: 'st', filter: ['==', ['get', 'i'], -1], paint: { 'circle-radius': 14, 'circle-color': 'rgba(0,0,0,0)', 'circle-stroke-color': '#e8f1f2', 'circle-stroke-width': 2.4 } },
      { id: 'draft-p', type: 'circle', source: 'draft', filter: ['==', ['geometry-type'], 'Point'], paint: { 'circle-radius': 6, 'circle-color': '#e8f1f2', 'circle-stroke-color': '#57d3c3', 'circle-stroke-width': 3 } },
      { id: 'crowd', type: 'circle', source: 'crowds', paint: { 'circle-radius': 11, 'circle-color': '#D55181', 'circle-stroke-color': '#fff', 'circle-stroke-width': 1.5 } },
      { id: 'hole', type: 'circle', source: 'holes', paint: { 'circle-radius': 13, 'circle-color': '#ff5c52', 'circle-stroke-color': '#fff', 'circle-stroke-width': 1.5 } }, { id: 'hole-t', type: 'symbol', source: 'holes', layout: { 'text-field': '+', 'text-font': F, 'text-size': 20, 'text-allow-overlap': true, 'text-offset': [0, -0.08] }, paint: { 'text-color': '#fff' } }, { id: 'hole-n', type: 'symbol', source: 'holes', minzoom: 6, layout: { 'text-field': ['get', 'n'], 'text-font': F, 'text-size': 12, 'text-anchor': 'top', 'text-offset': [0, 1.3], 'text-optional': true }, paint: { 'text-color': '#ffd2ce', 'text-halo-color': '#05080b', 'text-halo-width': 1.4 } },
      { id: 'town', type: 'symbol', source: 'towns', layout: { 'text-field': ['get', 'n'], 'text-font': F, 'text-size': ['interpolate', ['linear'], ['get', 'p'], 1e4, 11.5, 1e6, 15, 1e7, 17], 'text-padding': 6, 'symbol-sort-key': ['-', 0, ['get', 'p']], 'text-max-width': 8 }, paint: { 'text-color': '#d5e3e5', 'text-halo-color': '#0a0f14', 'text-halo-width': 1.5 } },
      { id: 'crowd-t', type: 'symbol', source: 'crowds', layout: { 'text-field': ['get', 'n'], 'text-font': F, 'text-size': 12.5, 'text-anchor': 'top', 'text-offset': [0, 1.1] }, paint: { 'text-color': '#ffd0e0', 'text-halo-color': '#05080b', 'text-halo-width': 1.4 } },
    ] as unknown as StyleSpecification['layers'],
  } as unknown as StyleSpecification
}
/** The flat map of the provider. It is never tilted or turned. */
export class FlatMap {
  map!: MLMap; ready: Promise<void>; onHit: (h: Hit) => void = () => {}; private key = ''; private stKey = ''; private gone = false; private townsOf = ''; frames = 0; private padded = ''; private flying = 0
  constructor(box: HTMLElement) {
    this.ready = library().then(m => new Promise<void>(ok => {
      if (this.gone) return ok(); const map = (this.map = new m.Map({ container: box, style: style(), center: [12, 48], zoom: 4, minZoom: 1.6, maxZoom: 14.5, maxPitch: 0, pitchWithRotate: false, dragRotate: false, attributionControl: false, fadeDuration: 150, renderWorldCopies: true, localIdeographFontFamily: '"Golos Text Variable",sans-serif', canvasContextAttributes: { antialias: false, powerPreference: 'low-power' } }))
      map.touchZoomRotate.disableRotation(); map.keyboard.disableRotation(); map.on('render', () => this.frames++); map.on('error', e => console.warn('map', e.error?.message ?? e)); map.on('click', e => this.tap(e.point.x, e.point.y, e.lngLat.lat, e.lngLat.lng)); map.once('load', () => ok()); map.on('moveend', () => void this.labels())
    }))
  }
  private tap(x: number, y: number, lat: number, lon: number) {
    if (isp.v.draw) return; const near = (l: string[], r: number) => { const f = this.map.queryRenderedFeatures([[x - r, y - r], [x + r, y + r]], { layers: l }); let b: MapGeoJSONFeature | null = null, d = 1e9; for (const q of f) { if (q.geometry.type !== 'Point') { b ??= q; continue } const p = this.map.project(q.geometry.coordinates as [number, number]), e = Math.hypot(p.x - x, p.y - y); if (e < d) { d = e; b = q } } return b }
    const c = near(['crowd'], 18); if (c) return this.onHit({ kind: 'crowd', id: c.properties.i }); const h = near(['hole'], 18); if (h) return this.onHit({ kind: 'hole', lat: h.properties.a, lon: h.properties.o }); const s = this.map.getZoom() > 6 ? near(['st'], 20) : null; if (s) return this.onHit({ kind: 'tower', id: s.properties.i })
    this.onHit({ kind: 'place', lat, lon })
  }
  /** Zone under a point, for the card of a place. */
  zoneAt(lat: number, lon: number): number { const p = this.map.project([lon, lat]), f = this.map.queryRenderedFeatures([p.x, p.y], { layers: ['zone'] }); return f[0]?.properties.i ?? 0 }
  private src(id: string) { return this.map.getSource(id) as GeoJSONSource }
  /** Stations, zones and layers as they are in the simulation now. */
  async sync() {
    await this.ready; if (this.gone) return; const { b, cc, people } = isp.v; this.map.setLayoutProperty('people', 'visibility', people ? 'visible' : 'none'); if (!b) { this.src('st').setData(none() as never); this.src('zones').setData(none() as never); this.layer(0, '', 0); return }
    const s = await sim.ispStations(b, cc); if (this.gone) return; const key = b + cc + s.st.length + s.st.reduce((h, x) => (h * 31 + x[0] * 7 + x[3] * 13 + Math.round(x[1] * 1e4) + Math.round(x[2] * 1e4)) | 0, 7) + s.zn.map(z => z.i + '' + z.st).join() + s.crowds.map(c => c.i).join()
    if (key !== this.stKey) {
      this.stKey = key; const pt = (lon: number, lat: number, properties: Record<string, unknown>) => ({ type: 'Feature' as const, properties, geometry: { type: 'Point', coordinates: [lon, lat] } })
      this.src('st').setData({ type: 'FeatureCollection', features: s.st.map(x => pt(x[2], x[1], { i: x[0], s: x[3], k: x[4] })) } as never); this.src('crowds').setData({ type: 'FeatureCollection', features: s.crowds.map(c => pt(c.o, c.a, { i: c.i, n: c.nm })) } as never)
      this.src('zones').setData({ type: 'FeatureCollection', features: s.zn.map(z => ({ type: 'Feature', properties: { i: z.i, st: z.st }, geometry: { type: 'Polygon', coordinates: [ring(z.poly)] } })) } as never)
    }
    this.layer(b, cc, s.ver); void this.labels()
  }
  private layer(b: number, cc: string, ver: number) {
    const { layer, rival } = isp.v, time = layer === 'load' || layer === 'speed' || layer === 'compl' ? Math.floor(Date.now() / 120000) : 0, key = b && layer !== 'none' ? `isp://${layer}/${b}/${cc}/${ver}.${time}/{z}/{x}/{y}/${layer === 'rival' ? encodeURIComponent(rival) : ''}` : ''; if (key === this.key) return; const had = this.key; this.key = key
    if (!key) { if (had) this.map.setLayoutProperty('cover', 'visibility', 'none'); return }
    const s = this.map.getSource('cover') as RasterTileSource | undefined; if (s) { s.setTiles([key]); this.map.setLayoutProperty('cover', 'visibility', 'visible') } else { this.map.addSource('cover', { type: 'raster', tiles: [key], minzoom: 4, maxzoom: 11, tileSize: 256 }); this.map.addLayer({ id: 'cover', type: 'raster', source: 'cover', minzoom: 4, paint: { 'raster-opacity': 0.85, 'raster-fade-duration': 0 } }, 'river') }
  }
  /** Names of towns around the middle of the screen, more of them near the ground. */
  private async labels() {
    const z = this.map.getZoom(), b = this.map.getBounds(), k = [z.toFixed(0), b.getWest().toFixed(z > 7 ? 1 : 0), b.getNorth().toFixed(z > 7 ? 1 : 0)].join(); if (k === this.townsOf) return; this.townsOf = k
    const l = await sim.ispLabels([b.getSouth(), b.getWest(), b.getNorth(), b.getEast()], z); if (this.gone || k !== this.townsOf) return; this.src('towns').setData({ type: 'FeatureCollection', features: l.map(t => ({ type: 'Feature', properties: { n: t[0], p: t[3] }, geometry: { type: 'Point', coordinates: [t[2], t[1]] } })) } as never)
  }
  mark(i: number) { void this.ready.then(() => { if (!this.gone) this.map.setFilter('st-on', ['==', ['get', 'i'], i || -1]) }) }
  /** Shows an area or a point that is being planned. */
  draft(poly: number[] | null, pt?: { lat: number; lon: number } | null) { void this.ready.then(() => { if (this.gone) return; const f: FC['features'] = []; if (poly && poly.length > 5) f.push({ type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [ring(poly)] } }); if (pt) f.push({ type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: [pt.lon, pt.lat] } }); this.src('draft').setData({ type: 'FeatureCollection', features: f } as never) }) }
  holes(l: { a: number; o: number; people: number }[], text: (n: number) => string) { void this.ready.then(() => { if (!this.gone) this.src('holes').setData({ type: 'FeatureCollection', features: l.map(h => ({ type: 'Feature', properties: { a: h.a, o: h.o, n: text(h.people) }, geometry: { type: 'Point', coordinates: [h.o, h.a] } })) } as never) }) }
  box(): [number, number, number, number] { const b = this.map.getBounds(); return [b.getSouth(), b.getWest(), b.getNorth(), b.getEast()] }
  centre() { const c = this.map.getCenter(); return { lat: c.lat, lon: c.lng } }
  zoom() { return this.map.getZoom() }
  toGeo(x: number, y: number) { const p = this.map.unproject([x, y]); return [p.lat, p.lng] }
  pad(p: { top: number; bottom: number; left: number; right: number }) { const k = Object.values(p).join(); if (k === this.padded) return; this.padded = k; if (performance.now() < this.flying) { setTimeout(() => { this.padded = ''; this.pad(p) }, this.flying - performance.now() + 60); return } void this.ready.then(() => { if (!this.gone) this.map.easeTo({ padding: p, duration: 250 }) }) }
  fly(lat: number, lon: number, zoom = 11) { this.flying = performance.now() + 1000; void this.ready.then(() => { if (!this.gone) this.map.flyTo({ center: [lon, lat], zoom: Math.max(zoom, Math.min(13, this.map.getZoom())), duration: 900, essential: true }) }) }
  /** Moves to the whole network of the player. */
  async home(jump = false) { await this.ready; const { b, cc } = isp.v; if (!b || this.gone) return; const q = await sim.ispBounds(b, cc); if (this.gone) return; this.flying = performance.now() + (jump ? 0 : 900); if (!q.box) { this.map.easeTo({ center: [q.lon, q.lat], zoom: 5, duration: jump ? 0 : 700 }); return } const [s, w, n, e] = q.box; this.map.fitBounds([[w - 0.03, s - 0.02], [e + 0.03, n + 0.02]], { maxZoom: 11.5, duration: jump ? 0 : 800, padding: 40 }) }
  resize() { if (this.map) this.map.resize() }
  stop() { this.gone = true; void this.ready.then(() => this.map?.remove()) }
}
const ring = (p: number[]) => { const l: [number, number][] = []; for (let i = 0; i < p.length; i += 2) l.push([p[i + 1], p[i]]); if (l.length) l.push(l[0]); return l }
