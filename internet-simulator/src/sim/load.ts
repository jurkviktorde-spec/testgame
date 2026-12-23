import { onlineDemand, restDay } from './demand'
import { km } from './geo'
import { SERVICES } from './journal'
import { around, PRESETS, room } from './mine'
import { groupOf } from './names'
import { hash01 } from './rng'
import { CONSTELLATIONS } from './sats'
import type { Country, NetNode } from './types'
import type { World } from './world'

/** What people do online by local hour, relative to the average person online (estimates; the evening belongs to video and games, the day to work). */
const P: Record<string, number[]> = {
  video: [0.95, 0.85, 0.75, 0.65, 0.55, 0.5, 0.5, 0.55, 0.6, 0.62, 0.65, 0.7, 0.8, 0.82, 0.82, 0.85, 0.92, 1.05, 1.25, 1.45, 1.6, 1.65, 1.5, 1.2],
  social: [0.9, 0.8, 0.7, 0.6, 0.6, 0.7, 0.9, 1.05, 1.05, 1, 1, 1.05, 1.15, 1.1, 1, 1, 1.05, 1.1, 1.15, 1.2, 1.2, 1.2, 1.1, 1],
  search: [0.6, 0.5, 0.45, 0.4, 0.45, 0.6, 0.8, 1, 1.15, 1.25, 1.25, 1.2, 1.1, 1.15, 1.2, 1.2, 1.15, 1.1, 1.05, 1.05, 1.05, 1, 0.9, 0.75],
  games: [1.1, 0.9, 0.7, 0.5, 0.4, 0.35, 0.35, 0.4, 0.45, 0.5, 0.55, 0.6, 0.7, 0.75, 0.85, 1, 1.15, 1.25, 1.35, 1.5, 1.6, 1.6, 1.5, 1.3],
  banks: [0.25, 0.2, 0.18, 0.18, 0.22, 0.35, 0.6, 0.95, 1.4, 1.65, 1.7, 1.65, 1.5, 1.55, 1.6, 1.5, 1.35, 1.15, 0.95, 0.8, 0.7, 0.6, 0.45, 0.35],
  mail: [0.3, 0.25, 0.2, 0.2, 0.25, 0.4, 0.75, 1.15, 1.6, 1.7, 1.65, 1.55, 1.35, 1.45, 1.5, 1.45, 1.35, 1.15, 0.9, 0.75, 0.65, 0.6, 0.5, 0.4],
  ai: [0.5, 0.4, 0.35, 0.3, 0.35, 0.45, 0.65, 0.95, 1.35, 1.55, 1.6, 1.5, 1.35, 1.4, 1.5, 1.45, 1.35, 1.2, 1.1, 1.05, 1.05, 1, 0.85, 0.65],
}
const REST: Record<string, number> = { video: 1.12, social: 1.05, search: 0.92, games: 1.25, banks: 0.45, mail: 0.45, ai: 0.7 }
/** Share of each activity in bytes (video dominates public traffic reports) and in requests to servers. */
const BYTES: Record<string, number> = { video: 0.62, social: 0.15, search: 0.04, games: 0.09, banks: 0.01, mail: 0.04, ai: 0.05 }
const ASKS: Record<string, number> = { video: 0.12, social: 0.24, search: 0.14, games: 0.12, banks: 0.12, mail: 0.12, ai: 0.14 }
const at = (a: number[], h: number) => { const i = Math.floor(h) % 24, f = h - Math.floor(h); return a[i] * (1 - f) + a[(i + 1) % 24] * f }
export const localHour = (c: Country, t: number) => { let o = 0; for (const [off, w] of c.tz) o += off * w; return (((t / 3600000 + o) % 24) + 24) % 24 }
/** ITU: 7.5 ZB fixed + 1.7 ZB mobile a year is about 2300 Tbps on average, or roughly 1 Mbps per person online. */
export const MBPS_PER_USER = 1.0
export const CACHE = 0.62 // share answered by caches close to the user (estimate)

export type Cls = 'mine' | 'srv' | 'cdn' | 'ix' | 'dns' | 'net' | 'sat' | 'land'
const CLS: Record<string, Cls> = { cloud: 'srv', dc: 'srv', cdn: 'cdn', ix: 'ix', dns: 'dns', net: 'net', sat: 'sat', land: 'land' }
/** What the load model needs to know about each node right now. */
export interface NodeInput { avail: number /* share of the node that takes requests */; cap: number /* capacity multiplier from upgrades */; jam: number /* extra hostile or viral requests, share of capacity */; heat: number /* extra degrees from broken cooling */; cool: number; wear: number }
export const HOURS = [0, 3, 6, 9, 12, 15, 18, 21]

/**
 * Live load of every object. Nothing here is random: requests come from the people online in each country and from what they do at that hour,
 * they go to nearby nodes of each kind, and when a node disappears its share moves to the remaining ones.
 */
export class LoadModel {
  n: number; cls: Cls[]; W: Float32Array; ref: Float32Array /* requests that mean 100% */; peakUsers: Float32Array
  load: Float32Array; cpu: Float32Array; temp: Float32Array; users: Float32Array; reserve: Float32Array; asked: Float32Array
  /** per country: activity mix of the moment */ bytes: Float64Array; asks: Float64Array; traffic: Float64Array; surge: Float64Array; private prevOff: Float64Array
  lostShare: Record<string, Float64Array> = {}; countryPeak: Float64Array; svcPeak: Float64Array; svc: Float64Array; svcUsers: Float64Array
  /** Satellites serve only their own subscribers, everything else serves whoever comes. */ private own: Float32Array
  private started = false; private C: Country[]
  /** small objects of the player */ mine: { i: number; by: [number, number][]; near: [number, number][] /* neighbours that it relieves, weight */; use: string; top: number }[] = []
  relief: Float32Array /* share of the requests that own objects take from a neighbour */; cover: Record<string, Float64Array> = {} /* use → country → share of the people served by own objects */
  /** `old`: only small objects changed, everything else keeps its state. */
  constructor(private w: World, old?: LoadModel) {
    const C = (this.C = w.data.countries), N = (this.n = w.nodes.length); this.cls = w.nodes.map(n => (n.mine ? 'mine' : CLS[n.t])); this.relief = new Float32Array(N); this.findMine()
    if (old) { this.W = new Float32Array(N * C.length); const mv = <X extends Float32Array>(a: X, one = 1, d = 0): X => { const b = new Float32Array(N * one).fill(d) as X; w.nodes.forEach((n, i) => { const k = old.w.nodeIdx.get(n.id); if (k !== undefined) b.set(a.subarray(k * one, (k + 1) * one), i * one) }); return b }; this.W = mv(old.W, C.length); this.own = mv(old.own, 1, 1); this.load = mv(old.load); this.cpu = mv(old.cpu); this.temp = mv(old.temp, 1, 24); this.users = mv(old.users); this.reserve = mv(old.reserve, 1, 1); this.asked = mv(old.asked); this.ref = mv(old.ref, 1, 1); this.peakUsers = mv(old.peakUsers, 1, 1); this.bytes = old.bytes; this.asks = old.asks; this.traffic = old.traffic; this.surge = old.surge; this.prevOff = old.prevOff; this.countryPeak = old.countryPeak; this.svcPeak = old.svcPeak; this.svc = old.svc; this.svcUsers = old.svcUsers; this.lostShare = old.lostShare; this.started = old.started; this.sizeMine(); return }
    this.W = new Float32Array(N * C.length); const sum: Record<string, Float64Array> = {}
    w.nodes.forEach((n, i) => { const k = this.cls[i], s = (sum[k] ??= new Float64Array(C.length)); for (let c = 0; c < C.length; c++) { const v = this.pull(n, i, C[c], c); this.W[i * C.length + c] = v; s[c] += v } })
    for (let i = 0; i < N; i++) { const s = sum[this.cls[i]]; for (let c = 0; c < C.length; c++) if (s[c]) this.W[i * C.length + c] /= s[c] }
    const all = C.reduce((s, c) => s + (c.pop * c.share) / 100, 0); this.own = new Float32Array(N).fill(1); w.nodes.forEach((n, i) => { if (this.cls[i] === 'sat') this.own[i] = (CONSTELLATIONS.find(x => x.id === n.id)?.users ?? 0) / (this.W[i * C.length] * all) })
    this.load = new Float32Array(N); this.cpu = new Float32Array(N); this.temp = new Float32Array(N).fill(24); this.users = new Float32Array(N); this.reserve = new Float32Array(N).fill(1); this.asked = new Float32Array(N); this.ref = new Float32Array(N).fill(1); this.peakUsers = new Float32Array(N).fill(1)
    this.bytes = new Float64Array(C.length); this.asks = new Float64Array(C.length); this.traffic = new Float64Array(C.length); this.surge = new Float64Array(C.length); this.prevOff = new Float64Array(C.length)
    this.countryPeak = new Float64Array(C.length).fill(1); this.svcPeak = new Float64Array(SERVICES.length).fill(1); this.svc = new Float64Array(SERVICES.length); this.svcUsers = new Float64Array(SERVICES.length)
    // size every node for the evening peak of an ordinary Wednesday: published peaks are peaks of 52 to 78 percent
    const day = Date.UTC(2026, 2, 11), peak = new Float32Array(N), pu = new Float32Array(N)
    for (let h = 0; h < 24; h++) { const o = this.normalAll(day + h * 3600000); for (let i = 0; i < N; i++) { peak[i] = Math.max(peak[i], o.ask[i]); pu[i] = Math.max(pu[i], o.users[i]) } for (let c = 0; c < C.length; c++) this.countryPeak[c] = Math.max(this.countryPeak[c], o.traffic[c]); o.svc.forEach((v, k) => (this.svcPeak[k] = Math.max(this.svcPeak[k], v))) }
    for (let i = 0; i < N; i++) { this.ref[i] = Math.max(1e-9, peak[i]) / (0.52 + 0.26 * hash01(w.nodes[i].id + 'q')); this.peakUsers[i] = Math.max(1, pu[i]) }
    this.sizeMine()
  }
  private findMine() {
    this.w.nodes.forEach((n, i) => { if (!n.mine) return; const p = PRESETS[n.mine.preset], near = this.w.nodes.flatMap((x, k) => { if (x.mine || !p.relieves.includes(CLS[x.t])) return []; const d = km(n.lat, n.lon, x.lat, x.lon); return d < 900 ? [[k, Math.exp(-d / 220)] as [number, number]] : [] }).sort((a, b) => b[1] - a[1]).slice(0, 6), sum = near.reduce((s, x) => s + x[1], 0) || 1; this.mine.push({ i, by: around(this.w, n), near: near.map(([k, v]) => [k, v / sum]), use: p.use, top: Math.max(...P[p.use]) * Math.max(1, REST[p.use]) }) })
  }
  private sizeMine() { for (const m of this.mine) { this.ref[m.i] = 1; this.peakUsers[m.i] = Math.max(1, room(this.w.nodes[m.i].mine!) * 0.72) } }
  private pull(n: NetNode, i: number, c: Country, ci: number): number {
    const k = this.cls[i]; if (k === 'mine') return 0; if (k === 'srv') return this.w.serve.get(i)![ci]
    const d = k === 'net' ? 0 : km(n.lat, n.lon, c.lat, c.lon), own = n.cc === c.cc ? 1 : 0
    if (k === 'cdn') return Math.exp(-d / 900) + own * 0.6 + 1e-4
    if (k === 'ix') return (n.tb ?? 1) ** 0.75 * (Math.exp(-d / 900) + own * 0.4 + 2e-4)
    if (k === 'dns') return (n.id.endsWith(':home') ? 1.4 : 1) * (Math.exp(-d / 2200) + 0.004)
    if (k === 'net') return (n.reg?.[c.cont] ?? 0) + own * 0.3 + 0.01
    if (k === 'sat') return n.sat ?? 1
    return Math.exp(-d / 700) * (1 + (n.cables ?? 1) * 0.4) + own * 0.5 + 1e-5
  }
  /** Activity mix of a country: bytes and requests per person online, and optionally the use of one service. */
  static mix(c: Country, t: number, table = BYTES): number { const h = localHour(c, t), r = restDay(c, t); let v = 0; for (const k in table) v += table[k] * at(P[k], h) * (r ? REST[k] : 1); return v }
  static use(c: Country, t: number, svc: string): number { return at(P[svc], localHour(c, t)) * (restDay(c, t) ? REST[svc] : 1) }
  normalAll(t: number) {
    const C = this.C, ask = new Float32Array(this.n), users = new Float32Array(this.n), traffic = new Float64Array(C.length), ev = null, on = new Float64Array(C.length), a = new Float64Array(C.length), b = new Float64Array(C.length), svc = new Float64Array(SERVICES.length)
    for (let c = 0; c < C.length; c++) { on[c] = onlineDemand(C[c], t, ev); a[c] = on[c] * LoadModel.mix(C[c], t, ASKS); b[c] = on[c] * LoadModel.mix(C[c], t); traffic[c] = b[c]; SERVICES.forEach((v, k) => { svc[k] += on[c] * LoadModel.use(C[c], t, v.id) }) }
    for (let i = 0; i < this.n; i++) { const x = this.cls[i] === 'srv' || this.cls[i] === 'dns' ? a : b, o = i * C.length; let q = 0, u = 0; for (let c = 0; c < C.length; c++) { const v = this.W[o + c]; q += v * x[c]; u += v * on[c] } ask[i] = q; users[i] = u * this.own[i] }
    return { ask, users, traffic, svc }
  }
  /** Ordinary load of one node at this hour, without outages, upgrades or special events. */
  normal(i: number, t: number): number { const own = this.mine.find(m => m.i === i); if (own) { let D = 0; for (const [c, v] of own.by) D += v * onlineDemand(this.C[c], t, null) * LoadModel.use(this.C[c], t, own.use); const R = room(this.w.nodes[i].mine!); return (this.rhythm(own, t) * 0.74 * Math.min(1, D / R)) } const C = this.C, x = this.cls[i] === 'srv' || this.cls[i] === 'dns' ? ASKS : BYTES; let q = 0; for (let c = 0; c < C.length; c++) { const v = this.W[i * C.length + c]; if (v > 1e-4) q += v * onlineDemand(C[c], t, null) * LoadModel.mix(C[c], t, x) } return Math.min(1, q / this.ref[i]) }
  /** How busy the evening or the working day around an own object is, 0..1. */
  private rhythm(m: LoadModel['mine'][number], t: number) { let v = 0, s = 0; for (const [c, k] of m.by.slice().sort((a, b) => b[1] - a[1]).slice(0, 4)) { v += k * LoadModel.use(this.C[c], t, m.use); s += k } return s ? v / s / m.top : 0 }
  normalCountry(c: number, t: number) { return (onlineDemand(this.C[c], t, null) * LoadModel.mix(this.C[c], t)) / this.countryPeak[c] * 0.64 }
  normalService(k: number, t: number) { let v = 0; for (const c of this.C) v += onlineDemand(c, t, null) * LoadModel.use(c, t, SERVICES[k].id); return (v / this.svcPeak[k]) * 0.66 }
  /** Smooth natural breathing of the traffic, a few percent, the same every time for the same moment. */
  static breathe(i: number, t: number, calm: number): number { const a = i * 12.9898, m = t / 60000; return 1 + calm * (0.012 * Math.sin(m / 1.7 + a) + 0.011 * Math.sin(m / 4.3 + a * 1.7) + 0.013 * Math.sin(m / 11 + a * 2.3)) }

  /** Moves the load to the moment t. dt is game ms since the previous step; inertia uses it. */
  step(t: number, dt: number, online: Float64Array, offline: Float64Array, mul: number, input: (i: number) => NodeInput, calm = 1) {
    const C = this.C, nC = C.length, sec = dt / 1000, first = !this.started; this.started = true
    for (let c = 0; c < nC; c++) {
      // when service comes back everybody reconnects at once: a short surge that fades in about ten minutes
      const back = this.prevOff[c] - offline[c]; this.surge[c] = this.surge[c] * Math.exp(-sec / 500) + (back > 0 && !first ? back * 0.35 : 0); this.prevOff[c] = offline[c]
      const on = online[c] + Math.min(this.surge[c], online[c] * 0.35); this.bytes[c] = on * LoadModel.mix(C[c], t) * mul; this.asks[c] = on * LoadModel.mix(C[c], t, ASKS) * mul; this.traffic[c] = this.bytes[c]
    }
    const inp: NodeInput[] = new Array(this.n), norm: Record<string, Float64Array> = {}
    for (let i = 0; i < this.n; i++) { const x = (inp[i] = input(i)), s = (norm[this.cls[i]] ??= new Float64Array(nC)); if (x.avail > 0) for (let c = 0, o = i * nC; c < nC; c++) s[c] += this.W[o + c] * x.avail }
    for (const k in norm) { const l = (this.lostShare[k] ??= new Float64Array(nC)); for (let c = 0; c < nC; c++) l[c] = Math.max(0, 1 - norm[k][c]) }
    const taken = this.stepMine(t, online, mul, inp)
    const tau = (s: number) => (first ? 1 : 1 - Math.exp(-sec / s)), kc = tau(35), kt = tau(1300)
    for (let i = 0; i < this.n; i++) {
      const x = inp[i], k = this.cls[i]; if (k === 'mine') continue; const src = k === 'srv' || k === 'dns' ? this.asks : this.bytes, s = norm[k], o = i * nC; let q = 0, u = 0
      if (x.avail > 0) for (let c = 0; c < nC; c++) { const v = this.W[o + c]; if (v < 1e-5) continue; const f = (v * x.avail) / Math.max(0.02, s[c]); q += f * src[c]; u += (k === 'sat' ? v * x.avail : f) * online[c] }
      u *= this.own[i]; const rel = taken[i] ? Math.min(0.35, taken[i] / Math.max(1, u)) : 0; this.relief[i] = rel; q *= 1 - rel; this.asked[i] = q; this.users[i] = u * (1 - rel)
      const raw = x.avail > 0 ? (q / this.ref[i] / (x.cap * x.avail)) * LoadModel.breathe(i, t, calm) + x.jam : 0
      // spare servers join when it gets busy, with a delay, and leave slowly
      const want = raw > 0.72 ? Math.min(1.3, raw / 0.72) : 1; this.reserve[i] += (want - this.reserve[i]) * tau(want > this.reserve[i] ? 700 : 2400)
      this.load[i] = raw / this.reserve[i]; this.cpu[i] += (Math.min(1, this.load[i]) - this.cpu[i]) * kc
      const goal = x.avail > 0 ? 20.5 + this.cpu[i] * 14 + x.wear * 3 - x.cool * 2.4 + x.heat : 19 + x.heat; this.temp[i] += (goal - this.temp[i]) * kt
    }
    for (const m of this.mine) { const i = m.i, x = inp[i], w = this.want[i]; this.load[i] = x.avail > 0 ? w * LoadModel.breathe(i, t, calm) / Math.max(0.05, x.cap * x.avail) + x.jam : 0; this.cpu[i] += (Math.min(1, this.load[i]) - this.cpu[i]) * (this.users[i] < 0 ? 1 : kc); const goal = x.avail > 0 ? 21 + this.cpu[i] * 15 + x.wear * 3 - x.cool * 2.4 + x.heat : 19 + x.heat; this.temp[i] += (goal - this.temp[i]) * kt; this.users[i] = x.avail > 0 ? w * room(this.w.nodes[i].mine!) * Math.min(1, x.avail / Math.max(0.05, w)) : 0; this.asked[i] = w }
    SERVICES.forEach((v, k) => { let q = 0; for (let c = 0; c < nC; c++) q += online[c] * LoadModel.use(C[c], t, v.id); this.svcUsers[k] = q; this.svc[k] = (q * mul) / this.svcPeak[k] * 0.66 })
  }
  private want: Record<number, number> = {}
  /** Requests that own objects take from their neighbours, in people. Several objects at one place share the same people. */
  private stepMine(t: number, online: Float64Array, mul: number, inp: NodeInput[]): Float32Array {
    const out = this.relief.length === this.n ? new Float32Array(this.n) : this.relief, left: Record<string, Float64Array> = {}; this.cover = {}
    for (const m of this.mine) {
      const n = this.w.nodes[m.i], x = inp[m.i], R = room(n.mine!), free = (left[m.use] ??= new Float64Array(this.C.length).fill(1)); let D = 0, lost = 0, s = 0
      for (const [c, v] of m.by) { D += v * free[c] * online[c] * LoadModel.use(this.C[c], t, m.use) * mul; lost += v * (this.lostShare.srv?.[c] ?? 0); s += v }
      const w = (this.want[m.i] = Math.min(1.25, this.rhythm(m, t) * 0.74 * mul * (1 + 0.6 * (s ? lost / s : 0))) * Math.min(1, D / R)), took = x.avail > 0 ? Math.min(w, x.cap * x.avail) * R : 0
      if (took > 0) { const cov = (this.cover[m.use] ??= new Float64Array(this.C.length)); for (const [c, v] of m.by) { const part = (took * ((v * free[c] * online[c] * LoadModel.use(this.C[c], t, m.use) * mul) / Math.max(1, D))) / Math.max(1, online[c]); cov[c] += part; free[c] = Math.max(0, free[c] - part) } for (const [k, v] of m.near) out[k] += took * v }
    }
    return out
  }
  countryLoad(c: number) { return (this.traffic[c] / this.countryPeak[c]) * 0.64 }
  groupLoad(g: string): { load: number; users: number; temp: number } { let a = 0, s = 0, u = 0, t = 0; this.w.nodes.forEach((n, i) => { if (groupOf(n) !== g) return; const k = n.srv ** 0.5; a += Math.min(1, this.cpu[i]) * k; t += this.temp[i] * k; s += k; u += this.users[i] }); return { load: s ? a / s : 0, users: u, temp: s ? t / s : 0 } }
  /** Used by tests: everything asked for by users is answered by some node of each kind. */
  balance(cls: Cls) { let got = 0, want = 0; for (let i = 0; i < this.n; i++) if (this.cls[i] === cls) got += this.asked[i]; const src = cls === 'srv' || cls === 'dns' ? this.asks : this.bytes; for (let c = 0; c < src.length; c++) want += src[c]; return { got, want } }
}

