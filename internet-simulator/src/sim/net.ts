import { RAD } from './geo'
import { onlineDemand } from './demand'
import type { World } from './world'

export interface NetInput {
  time: number; mul?: number   // moment and traffic multiplier
  edgeDown: Uint8Array          // 1 = cut
  edgeCap: Float32Array         // capacity multiplier (upgrades)
  edgeCost: Float32Array        // routing cost multiplier (priorities, routing errors, overload rules)
  hubPower: Float32Array        // per site: how much content it can serve right now (0..)
}
export interface NetResult {
  load: Float32Array            // per edge: flow / capacity
  flow: Float32Array            // per edge: Tbps
  siteLoad: Float32Array        // per site: Tbps passing through
  latency: Float32Array         // per country, ms round trip
  quality: Float32Array         // per country, 0..1 (1 = no congestion on the way)
  reach: Float32Array           // per country, share of people with any route
  total: number                 // Tbps in the whole network
}
const PER_USER = 0.36e-6        // Tbps per person online (estimate: 0.36 Mbps average)
const HUBS = 40

/**
 * Content hubs serve every site. For each hub a shortest-path tree is built (cost = latency * congestion penalty),
 * demand is spread over hubs by proximity and size, flows are averaged over a few rounds so that load moves
 * away from full links and genuinely lands on their neighbours when something is cut.
 */
export class Network {
  private hubs: number[] = []
  private demandSite: Float64Array
  private dist: Float64Array; private prev: Int32Array; private done: Uint8Array
  private landCap: Float32Array | null = null
  last: NetResult | null = null
  constructor(private w: World, calibrated?: { hubs: number[]; cap: Float32Array }) {
    const S = w.sites.length
    this.demandSite = new Float64Array(S); this.dist = new Float64Array(S); this.prev = new Int32Array(S); this.done = new Uint8Array(S)
    if (calibrated) { this.hubs = calibrated.hubs; this.landCap = calibrated.cap } else { this.pickHubs(this.basePower()); this.calibrate() }
  }
  get calibration() { return { hubs: this.hubs, cap: this.landCap! } }
  /** Serving power of each site from its data centres, exchanges and CDN nodes. */
  basePower(alive?: (node: number) => number): Float32Array {
    const p = new Float32Array(this.w.sites.length)
    this.w.nodes.forEach((n, i) => {
      const a = alive ? alive(i) : 1
      const v = n.t === 'cloud' || n.t === 'dc' ? (n.srv / 1e5) ** 0.8 : n.t === 'ix' ? 0.6 * (n.tb ?? 1) ** 0.6 : n.t === 'cdn' ? 0.35 : 0
      p[n.s] += v * a
    })
    return p
  }
  private pickHubs(power: Float32Array) {
    const order = [...power.keys()].sort((a, b) => power[b] - power[a]); const s = this.w.sites
    for (const i of order) {
      if (this.hubs.length >= HUBS || power[i] <= 0) break
      if (!this.hubs.some(h => Math.abs(s[h].lat - s[i].lat) < 3.5 && Math.abs(s[h].lon - s[i].lon) * Math.cos(s[i].lat * RAD) < 3.5)) this.hubs.push(i)
    }
  }
  /** Land links have no public capacity figures: size them so that a normal day fills them to roughly a half. Sea cables never start overloaded. */
  private calibrate() {
    const E = this.w.edges.length
    const inp: NetInput = { time: 1767200400000 - 6 * 3600000, edgeDown: new Uint8Array(E), edgeCap: new Float32Array(E).fill(1), edgeCost: new Float32Array(E).fill(1), hubPower: this.basePower() }
    const cap = new Float32Array(E).fill(1e9), acc = new Float32Array(E)
    for (const h of [0, 8, 16]) { inp.time = 1767200400000 + h * 3600000; const r = this.solve(inp, cap, 1); r.flow.forEach((f, i) => { acc[i] = Math.max(acc[i], f) }) }
    this.landCap = new Float32Array(E)
    this.w.edges.forEach((e, i) => { this.landCap![i] = e.kind === 'land' ? Math.max(4, acc[i] * 1.75) : e.kind === 'sat' ? Math.max(0.05, acc[i] * 1.5) : Math.max(e.cap, acc[i] * 1.6) })
  }
  private dijkstra(src: number, cost: Float64Array) {
    const { dist, prev, done } = this, { adj, edges } = this.w
    dist.fill(Infinity); prev.fill(-1); done.fill(0); dist[src] = 0
    const hi: number[] = [src], hv: number[] = [0], order: number[] = []
    while (hi.length) {
      const u = hi[0], li = hi.pop()!, lv = hv.pop()!
      if (hi.length) { let p = 0; for (;;) { let c = 2 * p + 1; if (c >= hi.length) break; if (c + 1 < hi.length && hv[c + 1] < hv[c]) c++; if (hv[c] >= lv) break; hi[p] = hi[c]; hv[p] = hv[c]; p = c } hi[p] = li; hv[p] = lv }
      if (done[u]) continue
      done[u] = 1; order.push(u)
      for (const ei of adj[u]) {
        const k = cost[ei]; if (k === Infinity) continue
        const e = edges[ei], v = e.a === u ? e.b : e.a, d = dist[u] + k
        if (d < dist[v]) { dist[v] = d; prev[v] = ei; let c = hi.length; hi.push(v); hv.push(d); while (c) { const q = (c - 1) >> 1; if (hv[q] <= d) break; hi[c] = hi[q]; hv[c] = hv[q]; c = q } hi[c] = v; hv[c] = d }
      }
    }
    return order
  }
  compute(inp: NetInput): NetResult { return (this.last = this.solve(inp, this.landCap!, 4)) }

  private solve(inp: NetInput, caps: Float32Array, rounds: number): NetResult {
    const w = this.w, E = w.edges.length, S = w.sites.length, C = w.data.countries
    this.demandSite.fill(0); let total = 0
    C.forEach(c => { const o = onlineDemand(c, inp.time) * PER_USER * (inp.mul ?? 1); for (const [s, k] of c.sites) this.demandSite[s] += o * k; total += o })
    const base = new Float64Array(E), cost = new Float64Array(E), flow = new Float32Array(E), cap = new Float32Array(E)
    for (let i = 0; i < E; i++) { const e = w.edges[i]; cap[i] = caps[i] * inp.edgeCap[i]; base[i] = (e.km / 100 + 0.7) * (e.kind === 'sat' ? 3 : 1) * inp.edgeCost[i] }
    const H = this.hubs.length, D: Float64Array[] = [], P: Int32Array[] = [], O: number[][] = [], score = new Float64Array(H)
    const lat = new Float64Array(S), slow = new Float64Array(S)
    for (let r = 0; r < rounds; r++) {
      for (let i = 0; i < E; i++) { const u = r ? flow[i] / cap[i] : 0; cost[i] = inp.edgeDown[i] ? Infinity : base[i] * (1 + (u > 0.6 ? (u - 0.6) * 2.2 : 0) + (u > 0.95 ? (u - 0.95) * 9 : 0)) }
      const add = new Float32Array(E)
      for (let h = 0; h < H; h++) { O[h] = this.dijkstra(this.hubs[h], cost); D[h] = Float64Array.from(this.dist); P[h] = Int32Array.from(this.prev) }
      const need: Float64Array[] = Array.from({ length: H }, () => new Float64Array(S))
      lat.fill(0); slow.fill(0)
      for (let s = 0; s < S; s++) {
        let sum = 0
        for (let h = 0; h < H; h++) { const d = D[h][s]; score[h] = d === Infinity ? 0 : (inp.hubPower[this.hubs[h]] + 1e-3) * (Math.exp(-d / 22) + 0.012); sum += score[h] }
        if (!sum) { lat[s] = -1; continue }
        for (let h = 0; h < H; h++) { const k = score[h] / sum; if (k > 0) { need[h][s] = this.demandSite[s] * k; lat[s] += k * D[h][s] } }
      }
      for (let h = 0; h < H; h++) { const o = O[h], n = need[h], p = P[h]; for (let i = o.length - 1; i > 0; i--) { const s = o[i], e = p[s]; if (e < 0) continue; add[e] += n[s]; const ed = w.edges[e]; n[ed.a === s ? ed.b : ed.a] += n[s] } }
      const k = 1 / (r + 1); for (let i = 0; i < E; i++) flow[i] += (add[i] - flow[i]) * k
    }
    const load = new Float32Array(E), siteLoad = new Float32Array(S)
    for (let i = 0; i < E; i++) { load[i] = inp.edgeDown[i] ? 0 : flow[i] / cap[i]; if (inp.edgeDown[i]) flow[i] = 0; siteLoad[w.edges[i].a] += flow[i]; siteLoad[w.edges[i].b] += flow[i] }
    // worst congestion on the way from each site to its nearest hubs
    for (let h = 0; h < H; h++) { const o = O[h], p = P[h], worst = new Float64Array(S); for (let i = 1; i < o.length; i++) { const s = o[i], e = w.edges[p[s]], q = e.a === s ? e.b : e.a; worst[s] = Math.max(worst[q], load[p[s]]) } for (const s of o) { const k = Math.exp(-D[h][s] / 22) + 0.012; slow[s] += k * worst[s]; (this.kSum ??= new Float64Array(S))[s] += k } }
    const ks = this.kSum!; for (let s = 0; s < S; s++) { slow[s] = ks[s] ? slow[s] / ks[s] : 9; ks[s] = 0 }
    const latency = new Float32Array(C.length), quality = new Float32Array(C.length), reach = new Float32Array(C.length)
    C.forEach((c, i) => { let l = 0, q = 0, k = 0; for (const [s, x] of c.sites) if (lat[s] >= 0) { l += (lat[s] + 8) * x; q += x * Math.min(1, 1.02 / Math.max(1.02, slow[s])); k += x } latency[i] = k ? l / k : 0; quality[i] = k ? q / k : 0; reach[i] = k })
    return { load, flow, siteLoad, latency, quality, reach, total }
  }
  private kSum?: Float64Array

  /** Sites that lose every route when the given edges are cut in addition to those already down. */
  isolated(down: Uint8Array, cut: number[]): number[] {
    const S = this.w.sites.length, bfs = (extra: Set<number>) => {
      const seen = new Uint8Array(S), st = [...this.hubs.slice(0, 3)]; st.forEach(s => (seen[s] = 1))
      while (st.length) { const u = st.pop()!; for (const ei of this.w.adj[u]) { if (down[ei] || extra.has(ei)) continue; const e = this.w.edges[ei], v = e.a === u ? e.b : e.a; if (!seen[v]) { seen[v] = 1; st.push(v) } } }
      return seen
    }
    const a = bfs(new Set()), b = bfs(new Set(cut)), out: number[] = []
    for (let s = 0; s < S; s++) if (a[s] && !b[s]) out.push(s)
    return out
  }
}
