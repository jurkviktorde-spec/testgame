import { cellKm, Geo, GN, gridX, gridY } from './geo'
import type { Carrier, Station, Tech } from './types'

/** Simplified Hata / COST 231 model: enough for the right relations between frequency, power, height, terrain and buildings, not for planning a real network. */
export const NONE = -200, OUT_OK = -115, IN_OK = -118
const log = Math.log10
/** 0 open country, 0.5 suburb, 1 dense city. */
export const clutter = (perKm2: number) => Math.max(0, Math.min(1, (log(perKm2 + 1) - 1.7) / 2.4))
/** What is lost on the way into a building, dB. High frequencies pass walls worse. */
export const indoor = (f: number, c: number) => 6 + 5.2 * Math.log2(Math.max(1, f / 500)) + c * 4
/** Bits per second and Hz that an average antenna system gives with a good signal. */
export const gain = (c: Carrier) => (c[1] === 2 ? 0.12 : c[1] === 3 ? 0.55 : c[1] === 4 ? 1.75 : c[0] >= 3300 ? 5.2 : 2.2)
interface Band { f: number; t: Tech; bw: number; ref: number; a: number; sub: number; open: number; li: number; noise: number }
export const layerOf = (f: number, t: Tech) => f * 10 + t
function band(s: Station, c: Carrier): Band {
  const [f, t, bw] = c, lf = log(f), ant = f >= 3300 ? 23.5 : f > 1500 ? 17.5 : 15.5, omni = s.n === 0 ? 7 : 0, re = 10 * log(Math.max(12, bw * (f >= 3300 ? 30 : 60))) - (f >= 3300 ? 5 : 0) /* wide channels get stronger radios */
  return { f, t, bw, li: layerOf(f, t), ref: s.p + ant - omni - re, a: f <= 1500 ? 69.55 + 26.16 * lf : 46.3 + 33.9 * Math.min(lf, 3.301) + 20 * Math.max(0, lf - 3.301), sub: 2 * log(f / 28) ** 2 + 5.4, open: (4.78 * lf * lf - 18.33 * lf + 40.94) * 0.86, noise: -125 }
}
/** Loss between a mast and a place, dB. */
const loss = (b: Band, d: number, hb: number, c: number, rough: number) => lossAt(b, d > 0.7, log(Math.max(0.06, d)), log(hb), c, rough > 25 ? 7 * log(rough / 25) : 0)
function lossAt(b: Band, far: boolean, ld: number, lh: number, c: number, hill: number) {
  const l = b.a - 13.82 * lh + (44.9 - 6.55 * lh) * ld, soft = c < 0.5 ? b.open + (b.sub - b.open) * c * 2 : b.sub * (2 - c * 2)
  const hills = far && hill ? Math.min(26, hill * (1 + 0.35 * ld)) * (b.f > 1500 ? 1.15 : 0.9) : 0
  return l - soft + hills
}
function shape(s: Station, brg: number, d: number, hb: number, high: boolean) {
  let a = 0
  if (s.n) { let best = 1e9; for (let k = 0; k < s.n; k++) { let x = Math.abs(((brg - s.az - (k * 360) / s.n) % 360 + 540) % 360 - 180); if (x < best) best = x } a = Math.min(12 * (best / 65) ** 2, 24) }
  const v = (Math.atan2(hb / 1000, d) * 180) / Math.PI - s.t; return a + Math.min(12 * (v / (high ? 11 : 8.5)) ** 2, 17)
}
/** How far a station can be heard, km. */
export function reach(s: Station, c: Carrier, dens: number) {
  const b = band(s, c), u = clutter(dens) * 0.7, cap = c[0] < 1000 ? 32 : c[0] < 2000 ? 22 : c[0] < 3000 ? 14 : 8; let d = 0.4
  while (d < cap && b.ref - loss(b, d, Math.max(10, s.h), u, 0) > -118) d *= 1.18
  return Math.min(cap, d)
}
export const works = (s: Station, t: number) => s.at <= t && !s.off && !s.dn && !(s.till && s.till < t)

const CH = 64
export interface Layer { best: Float32Array; sum: Float32Array; srv: Int32Array; bw: Float32Array; g: number; f: number; t: Tech }
export interface Chunk { x: number; y: number; layers: Map<number, Layer>; sig: Record<Tech, Float32Array | null>; spd: Float32Array | null; srv: Int32Array | null; reg: Map<number, RegCov>; load: Map<number, Map<number, number>>; q: Map<number, [number, number]> }
/** Coverage of people of a region: indoors with fast data, with 5G, with any call, area in km2, speed x people. */
export interface RegCov { in4: number; c5: number; any: number; km2: number; spd: number; weak: number }
const milli = (dbm: number) => Math.exp(dbm * 0.2302585092994046)
/** Everything the stations of one operator in one country give. Recomputed only where something has changed. */
export class Cover {
  chunks = new Map<number, Chunk>(); private byChunk = new Map<number, Set<Station>>(); private where = new Map<number, number[]>(); private dirty = new Set<number>()
  reg = new Map<number, RegCov>(); served = new Map<number, Map<number, number>>(); quality = new Map<number, number>(); ver = 0; private stale = true
  constructor(private geo: Geo) {}
  private span(s: Station): number[] {
    const x = gridX(s.o), y = gridY(s.a), d = this.geo.density(x, y); let r = 0; for (const c of s.r) r = Math.max(r, reach(s, c, d)); r = r / cellKm(y) + 1
    const l: number[] = []; for (let cy = Math.max(0, Math.floor((y - r) / CH)); cy <= Math.min(511, Math.floor((y + r) / CH)); cy++) for (let cx = Math.max(0, Math.floor((x - r) / CH)); cx <= Math.min(511, Math.floor((x + r) / CH)); cx++) l.push(cy * 512 + cx); return l
  }
  /** Tells that a station was added, changed or removed. */
  touch(s: Station, gone = false) {
    for (const k of this.where.get(s.i) ?? []) { this.dirty.add(k); this.byChunk.get(k)?.delete(s) } this.where.delete(s.i); this.stale = true; if (gone) return
    const l = this.span(s); this.where.set(s.i, l); for (const k of l) { this.dirty.add(k); let q = this.byChunk.get(k); if (!q) this.byChunk.set(k, (q = new Set())); q.add(s) }
  }
  get waiting() { return this.dirty.size }
  /** Recomputes at most `max` pieces; returns whether everything is ready. */
  flush(t: number, max = Infinity) {
    if (!this.dirty.size && !this.stale) return true
    for (const k of [...this.dirty]) { if (max-- <= 0) return false; this.dirty.delete(k); this.build(k, t) }
    this.sum(); this.stale = false; this.ver++; return true
  }
  private build(k: number, t: number) {
    const q = this.byChunk.get(k), cx = (k % 512) * CH, cy = Math.floor(k / 512) * CH, live = q ? [...q].filter(s => works(s, t)) : []; if (!live.length) { this.chunks.delete(k); return }
    const n = CH * CH, dens = new Float32Array(n), cl = new Float32Array(n), gr = new Float32Array(n), hill = new Float32Array(n), ppl = new Float32Array(n), geo = this.geo, layers = new Map<number, Layer>()
    for (let y = 0; y < CH; y++) { const km = cellKm(cy + y); for (let x = 0; x < CH; x++) { const i = y * CH + x; ppl[i] = geo.people(cx + x, cy + y); dens[i] = ppl[i] / km / km; cl[i] = clutter(dens[i]); const rough = geo.rough(cx + x, cy + y); hill[i] = rough > 25 ? 7 * log(rough / 25) : 0; gr[i] = geo.ground(cx + x, cy + y) } }
    for (const s of live) {
      const sx = gridX(s.o), sy = gridY(s.a), km = cellKm(sy), g0 = geo.ground(sx | 0, sy | 0), d0 = geo.density(sx, sy), bands: { b: Band; r: number; l?: Layer }[] = s.r.map(c => ({ b: band(s, c), r: reach(s, c, d0) })), R = Math.max(...bands.map(b => b.r)) / km
      for (let y = Math.max(0, Math.floor(sy - R) - cy); y < Math.min(CH, Math.ceil(sy + R) - cy); y++) for (let x = Math.max(0, Math.floor(sx - R) - cx); x < Math.min(CH, Math.ceil(sx + R) - cx); x++) {
        const dx = (cx + x + 0.5 - sx) * km, dy = (sy - cy - y - 0.5) * km, d = Math.max(0.18, Math.sqrt(dx * dx + dy * dy)), i = y * CH + x, hb = Math.max(8, s.h + Math.max(-s.h * 0.5, Math.min(250, g0 - gr[i]))), lh = log(hb), ld = log(d), brg = s.n ? (Math.atan2(dx, dy) * 180) / Math.PI : 0; if (d > R * km) continue
        let lo = -1, hi = -1
        for (const q of bands) {
          const b = q.b; if (d > q.r) continue; const p0 = b.ref - lossAt(b, d > 0.7, ld, lh, cl[i], hill[i]); if (p0 < -124) continue; const high = b.f >= 3300, sh = high ? (hi < 0 ? (hi = shape(s, brg, d, hb, true)) : hi) : lo < 0 ? (lo = shape(s, brg, d, hb, false)) : lo, p = p0 - sh; if (p < -124) continue
          let l = q.l ?? layers.get(b.li); if (!l) layers.set(b.li, (l = { best: new Float32Array(n).fill(NONE), sum: new Float32Array(n), srv: new Int32Array(n), bw: new Float32Array(n), g: gain([b.f, b.t, b.bw]), f: b.f, t: b.t })); q.l = l
          l.sum[i] += milli(p); if (p > l.best[i]) { l.best[i] = p; l.srv[i] = s.i; l.bw[i] = b.bw }
        }
      }
    }
    const c: Chunk = { x: cx, y: cy, layers, sig: { 2: null, 3: null, 4: null, 5: null }, spd: new Float32Array(n), srv: new Int32Array(n), reg: new Map(), load: new Map(), q: new Map() }
    for (const l of layers.values()) { const a = (c.sig[l.t] ??= new Float32Array(n).fill(NONE)); for (let i = 0; i < n; i++) if (l.best[i] > a[i]) a[i] = l.best[i] }
    for (let i = 0; i < n; i++) {
      let any = NONE, in4 = false, in5 = false, top = 0, tot = 0, srv = 0, quality = 0
      for (const l of layers.values()) {
        const p = l.best[i]; if (p <= NONE) continue; if (p > any) any = p; const inside = p - indoor(l.f, cl[i]); if (l.t < 3) { if (!srv) srv = l.srv[i]; continue }
        if (inside > IN_OK && l.t >= 4) { in4 = true; if (l.t === 5) in5 = true } if (inside < IN_OK - 3) continue
        const v = speedOf(l, i, inside); tot += v; if (v > top) { top = v; srv = l.srv[i]; quality = Math.min(1, v / (l.bw[i] * l.g * 1.9)) }
      }
      if (any <= NONE) continue; c.spd![i] = tot; c.srv![i] = srv; if (any < OUT_OK) continue
      const x = cx + (i % CH), y = cy + ((i / CH) | 0), g = geo.region(x, y); if (!g) continue; let r = c.reg.get(g); if (!r) c.reg.set(g, (r = { in4: 0, c5: 0, any: 0, km2: 0, spd: 0, weak: 0 }))
      const p = ppl[i]; r.any += p; r.km2 += cellKm(y) ** 2; if (in4) { r.in4 += p; r.spd += p * tot } else r.weak += p; if (in5) r.c5 += p
      if (srv && p) { let m = c.load.get(srv); if (!m) c.load.set(srv, (m = new Map())); m.set(g, (m.get(g) ?? 0) + p * (in4 ? 1 : 0.35)); const q = c.q.get(srv) ?? [0, 0]; q[0] += p * quality; q[1] += p; c.q.set(srv, q) }
    }
    this.chunks.set(k, c)
  }
  private sum() {
    this.reg = new Map(); this.served = new Map(); const q = new Map<number, [number, number]>()
    for (const c of this.chunks.values()) {
      for (const [g, r] of c.reg) { const a = this.reg.get(g); if (!a) this.reg.set(g, { ...r }); else { a.in4 += r.in4; a.c5 += r.c5; a.any += r.any; a.km2 += r.km2; a.spd += r.spd; a.weak += r.weak } }
      for (const [s, m] of c.load) { let a = this.served.get(s); if (!a) this.served.set(s, (a = new Map())); for (const [g, p] of m) a.set(g, (a.get(g) ?? 0) + p) }
      for (const [s, v] of c.q) { const a = q.get(s) ?? [0, 0]; a[0] += v[0]; a[1] += v[1]; q.set(s, a) }
    }
    this.quality = new Map([...q].map(([s, v]) => [s, v[1] ? v[0] / v[1] : 0.5]))
  }
  chunkAt(x: number, y: number) { return this.chunks.get(((y | 0) >> 6) * 512 + ((x | 0) >> 6)) }
  /** Stations that can be heard around a cell. */
  near(x: number, y: number) { return this.byChunk.get(((y | 0) >> 6) * 512 + ((x | 0) >> 6)) }
}
function speedOf(l: { sum: Float32Array; best: Float32Array; bw: Float32Array; g: number }, i: number, inside: number) {
  const s = milli(inside), wall = milli(inside - l.best[i]), noise = milli(-125), sinr = s / (Math.max(0, l.sum[i] - milli(l.best[i])) * wall * 0.45 + noise); return l.bw[i] * l.g * Math.min(1.9, Math.log2(1 + sinr) * 0.34)
}
export interface Spot { sig: Record<Tech, number>; spd: number; srv: number; any: number; in4: boolean; c: number }
/** Signal of the given stations at one exact place, the same formulas as above. `inside` takes the walls into account. */
export function spot(geo: Geo, list: Iterable<Station>, fx: number, fy: number, t: number): Spot {
  const c = clutter(geo.density(fx, fy)), ro = geo.rough(fx, fy), g1 = geo.ground(fx, fy), L = new Map<number, { sum: number; best: number; bw: number; srv: number; f: number; t: Tech; g: number }>()
  for (const s of list) {
    if (!works(s, t)) continue; const sx = gridX(s.o), sy = gridY(s.a), km = cellKm(sy), dx = (fx - sx) * km, dy = (sy - fy) * km, d2 = dx * dx + dy * dy; if (d2 > 1100) continue
    const d = Math.sqrt(d2), hb = Math.max(8, s.h + Math.max(-s.h * 0.5, Math.min(250, geo.ground(sx, sy) - g1))), brg = (Math.atan2(dx, dy) * 180) / Math.PI
    for (const q of s.r) { const b = band(s, q); if (d > (q[0] < 1000 ? 32 : q[0] < 2000 ? 22 : q[0] < 3000 ? 14 : 8)) continue; const p = b.ref - loss(b, d, hb, c, ro) - shape(s, brg, d, hb, b.f >= 3300); if (p < -124) continue; const l = L.get(b.li); if (!l) L.set(b.li, { sum: milli(p), best: p, bw: b.bw, srv: s.i, f: b.f, t: b.t, g: gain(q) }); else { l.sum += milli(p); if (p > l.best) { l.best = p; l.srv = s.i; l.bw = b.bw } } }
  }
  const o: Spot = { sig: { 2: NONE, 3: NONE, 4: NONE, 5: NONE }, spd: 0, srv: 0, any: NONE, in4: false, c }; let top = 0
  for (const l of L.values()) { o.sig[l.t] = Math.max(o.sig[l.t], l.best); o.any = Math.max(o.any, l.best); const i = l.best - indoor(l.f, c); if (l.t < 3) { o.srv ||= l.srv; continue } if (l.t >= 4 && i > IN_OK) o.in4 = true; if (i < IN_OK - 3) continue; const s = milli(i), sinr = s / (Math.max(0, l.sum - milli(l.best)) * milli(i - l.best) * 0.45 + milli(-125)), v = l.bw * l.g * Math.min(1.9, Math.log2(1 + sinr) * 0.34); o.spd += v; if (v > top) { top = v; o.srv = l.srv } }
  return o
}
/** Mbit/s that all sectors of a station can give together. */
export const capacity = (s: Station, quality = 0.7) => { let v = 0; for (const c of s.r) v += c[2] * gain(c); return v * Math.max(1, s.n) * (0.45 + 0.75 * quality) }
export { GN }
