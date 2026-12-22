/**
 * Recorded history of measurements for the charts: two values (0..255) per entity plus four world totals,
 * kept in rings of growing step so that a year of game time stays small.
 */
export const TIERS = [{ step: 60000, len: 90 }, { step: 600000, len: 150 }, { step: 3600000, len: 200 }, { step: 6 * 3600000, len: 130 }, { step: 86400000, len: 420 }, { step: 7 * 86400000, len: 300 }]
interface Tier { step: number; len: number; stamp: Float64Array; buf: Uint8Array; world: Float32Array; acc: Float32Array; wacc: Float64Array; n: number; cur: number }
export interface Point { t: number; v: number }

export class Metrics {
  ids: string[]; idx = new Map<string, number>(); cap: number; tiers: Tier[]
  constructor(ids: string[]) { this.ids = ids; ids.forEach((x, i) => this.idx.set(x, i)); this.cap = ids.length + 40; this.tiers = TIERS.map(t => this.tier(t.step, t.len)) }
  private tier(step: number, len: number): Tier { return { step, len, stamp: new Float64Array(len).fill(-1), buf: new Uint8Array(len * this.cap * 2), world: new Float32Array(len * 4), acc: new Float32Array(this.cap * 2), wacc: new Float64Array(4), n: 0, cur: -1 } }
  addId(id: string) {
    if (this.idx.has(id)) return
    if (this.ids.length >= this.cap) { const old = this.cap; this.cap += 60; for (const t of this.tiers) { const b = new Uint8Array(t.len * this.cap * 2); for (let k = 0; k < t.len; k++) b.set(t.buf.subarray(k * old * 2, (k + 1) * old * 2), k * this.cap * 2); t.buf = b; const a = new Float32Array(this.cap * 2); a.set(t.acc); t.acc = a } }
    this.idx.set(id, this.ids.length); this.ids.push(id)
  }
  record(t: number, v: Float32Array, world: [number, number, number, number]) {
    for (const T of this.tiers) {
      const b = Math.floor(t / T.step)
      if (b !== T.cur) { this.flush(T); T.cur = b }
      const n = Math.min(v.length, T.acc.length); for (let i = 0; i < n; i++) T.acc[i] += v[i]
      for (let i = 0; i < 4; i++) T.wacc[i] += world[i]
      T.n++
    }
  }
  private flush(T: Tier) {
    if (T.n && T.cur >= 0) { const k = T.cur % T.len, o = k * this.cap * 2; T.stamp[k] = T.cur; for (let i = 0; i < T.acc.length; i++) T.buf[o + i] = Math.max(0, Math.min(255, Math.round(T.acc[i] / T.n))); for (let i = 0; i < 4; i++) T.world[k * 4 + i] = T.wacc[i] / T.n }
    T.acc.fill(0); T.wacc.fill(0); T.n = 0
  }
  pickTier(span: number) { return Math.max(0, TIERS.findIndex(t => t.step * t.len >= span * 1.02 && span / t.step <= 420)) }
  /** Series for an entity (metric 0 or 1) or for the world (id "world", metric 0..3). Missing buckets are simply absent. */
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
    for (let k = Math.max(a, T.cur - T.len + 1); k <= Math.min(b, T.cur - 1); k++) { if (k < 0) continue; const s = k % T.len; if (T.stamp[s] === k) out.push({ t: (k + 0.5) * T.step, v: w ? T.world[s * 4 + metric] : T.buf[(s * this.cap + e!) * 2 + metric] }) }
    if (T.n && b >= T.cur) out.push({ t: Math.min(to, (T.cur + 1) * T.step), v: (w ? T.wacc[metric] : T.acc[e! * 2 + metric]) / T.n })
    return out
  }
  /** Only filled buckets are stored. */
  export() {
    return { v: 1, ids: this.ids, tiers: this.tiers.map(T => { this.keep(T); const ks: number[] = []; T.stamp.forEach((s, i) => { if (s >= 0) ks.push(i) }); const n = this.ids.length * 2, buf = new Uint8Array(ks.length * n), world = new Float32Array(ks.length * 4); ks.forEach((k, j) => { buf.set(T.buf.subarray(k * this.cap * 2, k * this.cap * 2 + n), j * n); world.set(T.world.subarray(k * 4, k * 4 + 4), j * 4) }); return { step: T.step, stamps: Float64Array.from(ks, k => T.stamp[k]), buf, world } }) }
  }
  private keep(T: Tier) { if (T.n) { const cur = T.cur; const acc = T.acc.slice(), w = T.wacc.slice(), n = T.n; this.flush(T); T.cur = cur; T.acc = acc; T.wacc = w; T.n = n } }
  static import(d: ReturnType<Metrics['export']>): Metrics {
    const m = new Metrics(d.ids.slice()), n = d.ids.length * 2
    d.tiers.forEach((x, i) => { const T = m.tiers[i]; if (!T || T.step !== x.step) return; x.stamps.forEach((s, j) => { const k = s % T.len; if (T.stamp[k] > s) return; T.stamp[k] = s; T.buf.set(x.buf.subarray(j * n, (j + 1) * n), k * m.cap * 2); T.world.set(x.world.subarray(j * 4, j * 4 + 4), k * 4) }) })
    return m
  }
}
