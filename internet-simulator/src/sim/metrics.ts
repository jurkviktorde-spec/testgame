/**
 * Recorded history of measurements for the charts: three values per entity plus six world totals,
 * kept in rings of growing step so that a year of game time stays small.
 */
export const CH = 3, WCH = 6
/** Scales of the three channels: load 0..1.3, degrees or ms up to 6500, users or traffic as a share of the usual peak 0..2. */
const SCALE = [50000, 10, 30000]
export const TIERS = [{ step: 5000, len: 150 }, { step: 60000, len: 90 }, { step: 600000, len: 150 }, { step: 3600000, len: 200 }, { step: 6 * 3600000, len: 130 }, { step: 86400000, len: 420 }, { step: 7 * 86400000, len: 300 }]
interface Tier { step: number; len: number; stamp: Float64Array; buf: Uint16Array; world: Float32Array; acc: Float32Array; wacc: Float64Array; n: number; cur: number }
export interface Point { t: number; v: number }

export class Metrics {
  ids: string[]; idx = new Map<string, number>(); cap: number; tiers: Tier[]
  constructor(ids: string[]) { this.ids = ids; ids.forEach((x, i) => this.idx.set(x, i)); this.cap = ids.length + 40; this.tiers = TIERS.map(t => this.tier(t.step, t.len)) }
  private tier(step: number, len: number): Tier { return { step, len, stamp: new Float64Array(len).fill(-1), buf: new Uint16Array(len * this.cap * CH), world: new Float32Array(len * WCH), acc: new Float32Array(this.cap * CH), wacc: new Float64Array(WCH), n: 0, cur: -1 } }
  addId(id: string) {
    if (this.idx.has(id)) return
    if (this.ids.length >= this.cap) { const old = this.cap; this.cap += 60; for (const t of this.tiers) { const b = new Uint16Array(t.len * this.cap * CH); for (let k = 0; k < t.len; k++) b.set(t.buf.subarray(k * old * CH, (k + 1) * old * CH), k * this.cap * CH); t.buf = b; const a = new Float32Array(this.cap * CH); a.set(t.acc); t.acc = a } }
    this.idx.set(id, this.ids.length); this.ids.push(id)
  }
  record(t: number, v: Float32Array, world: number[]) {
    for (const T of this.tiers) {
      const b = Math.floor(t / T.step)
      if (b !== T.cur) { this.flush(T); T.cur = b }
      const n = Math.min(v.length, T.acc.length); for (let i = 0; i < n; i++) T.acc[i] += v[i]
      for (let i = 0; i < WCH; i++) T.wacc[i] += world[i]
      T.n++
    }
  }
  private flush(T: Tier) {
    if (T.n && T.cur >= 0) { const k = T.cur % T.len, o = k * this.cap * CH; T.stamp[k] = T.cur; for (let i = 0; i < T.acc.length; i++) T.buf[o + i] = Math.max(0, Math.min(65535, Math.round((T.acc[i] / T.n) * SCALE[i % CH]))); for (let i = 0; i < WCH; i++) T.world[k * WCH + i] = T.wacc[i] / T.n }
    T.acc.fill(0); T.wacc.fill(0); T.n = 0
  }
  /** Moves the whole record in time, bucket by bucket. */
  shift(d: number) {
    for (const T of this.tiers) {
      const k = Math.round(d / T.step); if (!k) continue; const stamp = T.stamp, buf = T.buf, world = T.world, n = this.cap * CH
      T.stamp = new Float64Array(T.len).fill(-1); T.buf = new Uint16Array(buf.length); T.world = new Float32Array(world.length)
      stamp.forEach((s, i) => { if (s < 0 || s + k < 0) return; const j = (s + k) % T.len; T.stamp[j] = s + k; T.buf.set(buf.subarray(i * n, (i + 1) * n), j * n); T.world.set(world.subarray(i * WCH, (i + 1) * WCH), j * WCH) })
      if (T.cur >= 0) T.cur += k
    }
  }
  pickTier(span: number) { return Math.max(0, TIERS.findIndex(t => t.step * t.len >= span * 1.02 && span / t.step <= 420)) }
  /** Series for an entity (metric 0..2) or for the world (id "world", metric 0..5). Missing buckets are simply absent. */
  series(id: string, metric: number, from: number, to: number): Point[] {
    const span = to - from; let ti = this.pickTier(span); if (ti < 0) ti = TIERS.length - 1
    let out = this.read(ti, id, metric, from, to)
    // a young world has little data in the wide steps: use the finest step that still covers its whole life
    while (ti > 0 && out.length < 40) { const finer = this.read(ti - 1, id, metric, from, to); if (finer.length <= out.length || (out.length && finer.length && finer[0].t > out[0].t + TIERS[ti].step * 2)) break; out = finer; ti-- }
    return out
  }
  private read(ti: number, id: string, metric: number, from: number, to: number): Point[] {
    const T = this.tiers[ti], e = this.idx.get(id), out: Point[] = [], a = Math.floor(from / T.step), b = Math.floor(to / T.step), w = id === 'world'
    if (!w && e === undefined) return out
    for (let k = Math.max(a, T.cur - T.len + 1); k <= Math.min(b, T.cur - 1); k++) { if (k < 0) continue; const s = k % T.len; if (T.stamp[s] === k) out.push({ t: (k + 0.5) * T.step, v: w ? T.world[s * WCH + metric] : T.buf[(s * this.cap + e!) * CH + metric] / SCALE[metric] }) }
    if (T.n && b >= T.cur) out.push({ t: Math.min(to, (T.cur + 1) * T.step), v: (w ? T.wacc[metric] : T.acc[e! * CH + metric]) / T.n })
    return out
  }
  /** Only filled buckets are stored. */
  export() {
    return { v: 2, ids: this.ids, tiers: this.tiers.map(T => { this.keep(T); const ks: number[] = []; T.stamp.forEach((s, i) => { if (s >= 0) ks.push(i) }); const n = this.ids.length * CH, buf = new Uint16Array(ks.length * n), world = new Float32Array(ks.length * WCH); ks.forEach((k, j) => { buf.set(T.buf.subarray(k * this.cap * CH, k * this.cap * CH + n), j * n); world.set(T.world.subarray(k * WCH, k * WCH + WCH), j * WCH) }); return { step: T.step, stamps: Float64Array.from(ks, k => T.stamp[k]), buf, world } }) }
  }
  private keep(T: Tier) { if (T.n) { const cur = T.cur; const acc = T.acc.slice(), w = T.wacc.slice(), n = T.n; this.flush(T); T.cur = cur; T.acc = acc; T.wacc = w; T.n = n } }
  static import(d: ReturnType<Metrics['export']>): Metrics {
    const m = new Metrics(d.ids.slice()), n = d.ids.length * CH
    d.tiers.forEach((x, i) => { const T = m.tiers[i]; if (!T || T.step !== x.step) return; x.stamps.forEach((s, j) => { const k = s % T.len; if (T.stamp[k] > s) return; T.stamp[k] = s; T.buf.set(x.buf.subarray(j * n, (j + 1) * n), k * m.cap * CH); T.world.set(x.world.subarray(j * WCH, j * WCH + WCH), k * WCH) }) })
    for (const T of m.tiers) { let last = -1; for (const s of T.stamp) last = Math.max(last, s); if (last >= 0) T.cur = last + 1 }
    return m
  }
}
