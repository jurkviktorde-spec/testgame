import { RAD } from './geo'
import type { World } from './world'

export interface NetInput {
  need: Float64Array            // per country: long-distance traffic its people ask for, Tbps
  edgeDown: Uint8Array          // 1 = cut
  edgeCap: Float32Array         // capacity multiplier (upgrades)
  edgeCost: Float32Array        // routing cost multiplier (priorities, routing errors, overload rules)
  hubPower: Float32Array        // per site: how much content it can serve right now (0..)
}
export interface NetResult {
  load: Float32Array            // per edge: flow / capacity
  flow: Float32Array            // per edge: Tbps in the busier direction
  down: Float32Array            // per edge: Tbps of answers going from a to b (index 2e) and from b to a (2e + 1)
  sent: Float32Array            // per site: Tbps leaving the hub there
  asked: number                 // Tbps asked for by all reachable people
  siteLoad: Float32Array        // per site: Tbps passing through
  latency: Float32Array         // per country, ms round trip
  quality: Float32Array         // per country, 0..1 (1 = no congestion on the way)
  reach: Float32Array           // per country, share of people with any route
  total: number                 // Tbps in the whole network
}
export const UP = 0.16                  // requests and uploads going the other way, share of the answers (estimate)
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
  // neighbours of every site in flat arrays, and the heap of the path search: this is the hottest loop of the game
  private adjAt: Int32Array; private adjEdge: Int32Array; private adjTo: Int32Array; private heapAt: Int32Array; private heapV: Float64Array
  private landCap: Float32Array | null = null
  last: NetResult | null = null
  /** ordinary flows at eight moments of the day, for "usual at this hour" */ usual: Float32Array[] = []
  constructor(private w: World, private typical: Float64Array[]) {
    const S = w.sites.length
    this.demandSite = new Float64Array(S); this.dist = new Float64Array(S); this.prev = new Int32Array(S); this.done = new Uint8Array(S)
    const { adj, edges } = this.w, at = (this.adjAt = new Int32Array(S + 1)); for (let s = 0; s < S; s++) at[s + 1] = at[s] + adj[s].length
    this.adjEdge = new Int32Array(at[S]); this.adjTo = new Int32Array(at[S]); adj.forEach((l, s) => l.forEach((e, q) => { this.adjEdge[at[s] + q] = e; this.adjTo[at[s] + q] = edges[e].a === s ? edges[e].b : edges[e].a }))
    this.heapAt = new Int32Array(at[S] + 2); this.heapV = new Float64Array(at[S] + 2)
    this.pickHubs(this.basePower()); this.calibrate()
  }
  capOf(e: number) { return this.landCap![e] }
  usualFlow(e: number, t: number) { const x = ((t / 3600000) % 24) / 24 * this.usual.length, i = Math.floor(x), f = x - i, n = this.usual.length; return this.usual[i % n][e] * (1 - f) + this.usual[(i + 1) % n][e] * f }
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
    const cap = new Float32Array(E).fill(1e9), acc = new Float32Array(E)
    for (const [k, need] of this.typical.entries()) { const r = this.solve({ need, edgeDown: new Uint8Array(E), edgeCap: new Float32Array(E).fill(1), edgeCost: new Float32Array(E).fill(1), hubPower: this.basePower() }, cap, 1); void k; r.flow.forEach((f, i) => { acc[i] = Math.max(acc[i], f) }) }
    this.landCap = new Float32Array(E)
    this.w.edges.forEach((e, i) => { this.landCap![i] = e.kind === 'land' ? Math.max(4, acc[i] * 1.75) : e.kind === 'sat' ? Math.max(0.05, acc[i] * 1.5) : Math.max(e.cap, acc[i] * 1.8) /* weekends and holidays are up to a third busier */ })
    this.typical.forEach((need, k) => { this.usual[k] = this.solve({ need, edgeDown: new Uint8Array(E), edgeCap: new Float32Array(E).fill(1), edgeCost: new Float32Array(E).fill(1), hubPower: this.basePower() }, this.landCap!, 4).flow })
    // congestion moves some traffic onto small cables: give them room for that as well
    for (const f of this.usual) for (let i = 0; i < E; i++) this.landCap[i] = Math.max(this.landCap[i], f[i] * 1.8, this.w.edges[i].kind === 'sea' ? 5 : 0)
  }
  private dijkstra(src: number, cost: Float64Array) {
    const { dist, prev, done, adjAt, adjEdge, adjTo, heapAt: hi, heapV: hv } = this, order: number[] = []
    dist.fill(Infinity); prev.fill(-1); done.fill(0); dist[src] = 0; hi[0] = src; hv[0] = 0
    let len = 1
    while (len) {
      const u = hi[0], li = hi[--len], lv = hv[len]
      if (len) { let p = 0; for (;;) { let c = 2 * p + 1; if (c >= len) break; if (c + 1 < len && hv[c + 1] < hv[c]) c++; if (hv[c] >= lv) break; hi[p] = hi[c]; hv[p] = hv[c]; p = c } hi[p] = li; hv[p] = lv }
      if (done[u]) continue
      done[u] = 1; order.push(u); const du = dist[u]
      for (let q = adjAt[u], z = adjAt[u + 1]; q < z; q++) {
        const ei = adjEdge[q], d = du + cost[ei], v = adjTo[q]
        if (d < dist[v]) { dist[v] = d; prev[v] = ei; let c = len++; while (c) { const h = (c - 1) >> 1; if (hv[h] <= d) break; hi[c] = hi[h]; hv[c] = hv[h]; c = h } hi[c] = v; hv[c] = d }
      }
    }
    return order
  }
  compute(inp: NetInput): NetResult { return (this.last = this.solve(inp, this.landCap!, 4)) }

  private solve(inp: NetInput, caps: Float32Array, rounds: number): NetResult {
    const w = this.w, E = w.edges.length, S = w.sites.length, C = w.data.countries
    this.demandSite.fill(0); let total = 0
    C.forEach((c, i) => { const o = inp.need[i]; for (const [s, k] of c.sites) this.demandSite[s] += o * k; total += o })
    const base = new Float64Array(E), cost = new Float64Array(E), flow = new Float32Array(E), cap = new Float32Array(E), down = new Float32Array(E * 2), sent = new Float32Array(S); let asked = 0
    for (let i = 0; i < E; i++) { const e = w.edges[i]; cap[i] = caps[i] * inp.edgeCap[i]; base[i] = (e.km / 100 + 0.7) * (e.kind === 'sea' ? 1 + 7 / e.cap : 1) /* old thin cables carry little and only locally */ * (e.kind === 'sat' ? 3 : 1) * inp.edgeCost[i] }
    const H = this.hubs.length, D: Float64Array[] = [], P: Int32Array[] = [], O: number[][] = [], score = new Float64Array(H)
    const lat = new Float64Array(S), slow = new Float64Array(S)
    for (let r = 0; r < rounds; r++) {
      for (let i = 0; i < E; i++) { const u = r ? flow[i] / cap[i] : 0; cost[i] = inp.edgeDown[i] ? Infinity : base[i] * (1 + (u > 0.6 ? (u - 0.6) * 2.2 : 0) + (u > 0.95 ? (u - 0.95) * 9 : 0)) }
      const add = new Float32Array(E * 2); sent.fill(0); asked = 0
      for (let h = 0; h < H; h++) { O[h] = this.dijkstra(this.hubs[h], cost); D[h] = Float64Array.from(this.dist); P[h] = Int32Array.from(this.prev) }
      const need: Float64Array[] = Array.from({ length: H }, () => new Float64Array(S))
      lat.fill(0); slow.fill(0)
      for (let s = 0; s < S; s++) {
        let sum = 0
        for (let h = 0; h < H; h++) { const d = D[h][s]; score[h] = d === Infinity ? 0 : (inp.hubPower[this.hubs[h]] + 1e-3) * (Math.exp(-d / 22) + 0.012); sum += score[h] }
        if (!sum) { lat[s] = -1; continue } asked += this.demandSite[s]
        for (let h = 0; h < H; h++) { const k = score[h] / sum; if (k > 0) { need[h][s] = this.demandSite[s] * k; lat[s] += k * D[h][s] } }
      }
      for (let h = 0; h < H; h++) { const o = O[h], n = need[h], p = P[h]; for (let i = o.length - 1; i > 0; i--) { const s = o[i], e = p[s]; if (e < 0) continue; const ed = w.edges[e]; add[ed.a === s ? e * 2 + 1 : e * 2] += n[s]; n[ed.a === s ? ed.b : ed.a] += n[s] } sent[this.hubs[h]] = n[this.hubs[h]] }
      const k = 1 / (r + 1); for (let i = 0; i < E * 2; i++) down[i] += (add[i] - down[i]) * k
      for (let i = 0; i < E; i++) flow[i] = Math.max(down[2 * i] + UP * down[2 * i + 1], down[2 * i + 1] + UP * down[2 * i])
    }
    const load = new Float32Array(E), siteLoad = new Float32Array(S)
    for (let i = 0; i < E; i++) { load[i] = inp.edgeDown[i] ? 0 : flow[i] / cap[i]; if (inp.edgeDown[i]) flow[i] = down[2 * i] = down[2 * i + 1] = 0; siteLoad[w.edges[i].a] += flow[i]; siteLoad[w.edges[i].b] += flow[i] }
    // worst congestion on the way from each site to its nearest hubs
    for (let h = 0; h < H; h++) { const o = O[h], p = P[h], worst = new Float64Array(S); for (let i = 1; i < o.length; i++) { const s = o[i], e = w.edges[p[s]], q = e.a === s ? e.b : e.a; worst[s] = Math.max(worst[q], load[p[s]]) } for (const s of o) { const k = Math.exp(-D[h][s] / 22) + 0.012; slow[s] += k * worst[s]; (this.kSum ??= new Float64Array(S))[s] += k } }
    const ks = this.kSum!; for (let s = 0; s < S; s++) { slow[s] = ks[s] ? slow[s] / ks[s] : 9; ks[s] = 0 }
    const latency = new Float32Array(C.length), quality = new Float32Array(C.length), reach = new Float32Array(C.length)
    C.forEach((c, i) => { let l = 0, q = 0, k = 0; for (const [s, x] of c.sites) if (lat[s] >= 0) { l += (lat[s] + 8) * x; q += x * Math.min(1, 1.02 / Math.max(1.02, slow[s])); k += x } latency[i] = k ? l / k : 0; quality[i] = k ? q / k : 0; reach[i] = k })
    return { load, flow, down, sent, asked, siteLoad, latency, quality, reach, total }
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
