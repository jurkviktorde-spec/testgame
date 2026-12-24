import { hash01 } from '../sim/rng'
import { REGIONS } from './engine'
import { cellKm, type Geo, GN } from './geo'
import { type Chunk, clutter, Cover, IN_OK, indoor, OUT_OK, type Spot, spot } from './radio'
import type { Rival, Station, Tech } from './types'

export type Layer = 'sig' | 'g2' | 'g3' | 'g4' | 'g5' | 'speed' | 'load' | 'holes' | 'compl' | 'rival' | 'people'
export interface Paint { geo: Geo; cover: Cover; st: Map<number, Station>; load: Map<number, number>; t: number; cc: string; rival?: Rival }
type RGBA = [number, number, number, number]
const NO: RGBA = [0, 0, 0, 0]
export const SIZE = 128
/** Colours of the legend, the same ones are used on the screen. */
export const SHADES = {
  sig: [[87, 211, 195, 175], [60, 160, 175, 150], [58, 105, 140, 120], [70, 84, 105, 95]], g: [[79, 134, 232, 175], [79, 134, 232, 105], [79, 134, 232, 50]],
  speed: [[214, 238, 255, 190], [120, 186, 250, 180], [62, 126, 220, 165], [40, 80, 160, 150], [44, 56, 100, 130]], load: [[47, 165, 151, 130], [255, 179, 71, 165], [255, 92, 82, 185]], holes: [[255, 92, 82, 205], [255, 179, 71, 165]], rival: [[161, 140, 255, 150], [161, 140, 255, 80]], people: [161, 140, 255],
} satisfies Record<string, unknown> as { sig: RGBA[]; g: RGBA[]; speed: RGBA[]; load: RGBA[]; holes: RGBA[]; rival: RGBA[]; people: [number, number, number] }
export const SPEEDS = [150, 60, 20, 5, 0]
/** People per km2 that a company with this coverage still serves. An estimate: networks grow from towns to the countryside. */
const least = (cov: number) => 1.5 * 10 ** (Math.pow(1 - Math.min(0.999, cov), 0.62) * 5.2)
/** Whether a real operator probably covers a place: 0 no, 1 phone, 2 4G, 3 5G. */
export function rivalAt(geo: Geo, r: Rival, fx: number, fy: number): 0 | 1 | 2 | 3 {
  let d = 0; for (const [a, b] of [[0, 0], [2, 1], [-1, 2], [-2, -1], [1, -2]]) d = Math.max(d, geo.density(fx + a, fy + b) * (a || b ? 0.5 : 1)); const n = 10 ** ((hash01(r.nm + (Math.floor(fx) >> 3) + '_' + (Math.floor(fy) >> 3)) - 0.5) * 0.9), x = d * n; return r.c5 && x > least(r.c5) * 1.4 ? 3 : x > least(r.cov) ? 2 : x > least(Math.min(0.999, r.cov + 0.02)) * 0.4 ? 1 : 0
}
function ofChunk(c: Chunk, i: number, dens: number): Spot { const o: Spot = { sig: { 2: -200, 3: -200, 4: -200, 5: -200 }, spd: c.spd![i], srv: c.srv![i], any: -200, in4: false, c: clutter(dens) }; for (const t of [2, 3, 4, 5] as Tech[]) { const a = c.sig[t]; if (a) { o.sig[t] = a[i]; if (a[i] > o.any) o.any = a[i] } } for (const l of c.layers.values()) if (l.t >= 4 && l.best[i] - indoor(l.f, o.c) > IN_OK) { o.in4 = true; break } return o }
/** Draws one square of a map layer. */
export function paint(P: Paint, layer: Layer, z: number, x: number, y: number): Uint8ClampedArray | null {
  const k = GN / 2 ** z / SIZE, x0 = x * k * SIZE, y0 = y * k * SIZE, out = new Uint8ClampedArray(SIZE * SIZE * 4); let any = false
  const put = (i: number, c: RGBA) => { if (!c[3]) return; any = true; out[i * 4] = c[0]; out[i * 4 + 1] = c[1]; out[i * 4 + 2] = c[2]; out[i * 4 + 3] = c[3] }
  if (k < 0.6 && layer !== 'people' && layer !== 'rival') {
    // near the ground every point is calculated from the stations themselves
    const S = SIZE / 2, q = k * 2, list = new Set<Station>(); for (const dx of [0, S * q - 0.01]) for (const dy of [0, S * q - 0.01]) for (const s of P.cover.near(x0 + dx, y0 + dy) ?? []) list.add(s); const l = [...list]
    for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) { const fx = x0 + (i + 0.5) * q, fy = y0 + (j + 0.5) * q, s = l.length ? spot(P.geo, l, fx, fy, P.t) : null, ppl = P.geo.density(fx, fy), c = colour(P, layer, s, ppl, fx, fy); if (c[3]) for (const a of [0, 1]) for (const b of [0, 1]) put((j * 2 + a) * SIZE + i * 2 + b, c) }
    return any ? out : null
  }
  const n = Math.max(1, Math.min(4, Math.round(k)))
  for (let j = 0; j < SIZE; j++) { const km = cellKm(y0 + (j + 0.5) * k); for (let i = 0; i < SIZE; i++) {
    let best = NO, d = 0; for (let a = 0; a < n; a++) for (let b = 0; b < n; b++) { const gx = Math.floor(x0 + (i + (b + 0.5) / n) * k), gy = Math.floor(y0 + (j + (a + 0.5) / n) * k), dens = P.geo.people(gx, gy) / km / km; if (layer === 'people') { d = Math.max(d, dens); continue } if (layer === 'rival') { if (!a && !b) best = colour(P, layer, null, dens, gx + 0.5, gy + 0.5); continue } const c = P.cover.chunkAt(gx, gy); if (!c && layer !== 'holes') continue; const q = colour(P, layer, c ? ofChunk(c, (gy & 63) * 64 + (gx & 63), dens) : null, dens, gx, gy); if (q[3] > best[3]) best = q }
    if (layer === 'people') { const v = Math.max(0, Math.log10(d + 1) - 1.1) / 3.1; if (v > 0) put(j * SIZE + i, [...SHADES.people, Math.min(150, v * 150)] as RGBA) } else put(j * SIZE + i, best)
  } }
  return any ? out : null
}
function colour(P: Paint, layer: Layer, s: Spot | null, dens: number, fx: number, fy: number): RGBA {
  if (layer === 'holes') { if (dens < 6 || s?.in4) return NO; if (REGIONS[P.geo.region(fx, fy) - 1]?.[0] !== P.cc) return NO; const c = SHADES.holes[s && s.any > OUT_OK ? 1 : 0]; return [c[0], c[1], c[2], Math.min(c[3], 40 + Math.log10(dens) * 48)] }
  if (layer === 'rival') { if (!P.rival || REGIONS[P.geo.region(fx, fy) - 1]?.[0] !== P.cc) return NO; const v = rivalAt(P.geo, P.rival, fx, fy); return v > 2 ? SHADES.rival[0] : v ? SHADES.rival[1] : NO }
  if (!s || s.any < OUT_OK) return NO
  if (layer === 'sig') return SHADES.sig[s.any > -82 ? 0 : s.any > -95 ? 1 : s.any > -106 ? 2 : 3]
  if (layer === 'speed') { if (s.spd < 0.3) return SHADES.speed[4]; return SHADES.speed[SPEEDS.findIndex(v => s.spd * loss(P, s.srv) >= v)] }
  if (layer === 'load') { const L = P.load.get(s.srv) ?? 0; return SHADES.load[L > 0.85 ? 2 : L > 0.6 ? 1 : 0] }
  if (layer === 'compl') { if (dens < 6) return NO; const L = P.load.get(s.srv) ?? 0, bad = (s.in4 ? 0 : 0.5) + Math.max(0, L - 0.7) * 1.6, v = bad * Math.min(1, Math.log10(dens) / 3.6); return v < 0.08 ? NO : [255, 145, 71, Math.min(215, 40 + v * 240)] }
  const t = +layer[1] as Tech, p = s.sig[t]; return p < OUT_OK ? NO : SHADES.g[p > -92 ? 0 : p > -104 ? 1 : 2]
}
const loss = (P: Paint, srv: number) => 1 / (1 + (Math.max(0, P.load.get(srv) ?? 0) / 0.72) ** 3.2)
