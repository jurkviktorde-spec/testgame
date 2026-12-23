import { km } from './geo'
import { CONSTELLATIONS, satNode } from './sats'
import type { Cable, GameState, NetNode, Site, WorldData } from './types'

export interface Edge { a: number; b: number; km: number; cap: number; cable: number /* index or -1 */; seg: number; kind: 'sea' | 'land' | 'sat' }

/** Static data plus everything the player has built. Rebuilt whenever something new is built or a save is loaded. */
export class World {
  sites: Site[]; nodes: NetNode[]; cables: Cable[]; edges: Edge[] = []; adj: number[][] = []
  nodeIdx = new Map<string, number>(); cableIdx = new Map<string, number>()
  siteNodes: number[][] = []; cableEdges: number[][] = []
  /** per country: international capacity of the edges that touch its sites */
  intl: Float64Array; siteCountry: Int16Array
  /** per service node (cloud, dc): share of each country's requests it serves */
  serve = new Map<number, Float32Array>()
  totalServers = 0

  constructor(public data: WorldData, custom: GameState['custom']) {
    this.sites = data.sites.concat(custom.sites)
    const near = (lat: number, lon: number) => { let b = 0, d = 1e9; data.sites.forEach((s, i) => { const x = km(s.lat, s.lon, lat, lon); if (x < d) { d = x; b = i } }); return b }
    this.nodes = data.nodes.concat(CONSTELLATIONS.map(c => satNode(c, near(c.lat, c.lon))), custom.nodes)
    this.cables = data.cables.concat(custom.cables)
    this.nodes.forEach((n, i) => { this.nodeIdx.set(n.id, i); (this.siteNodes[n.s] ??= []).push(i); this.totalServers += n.srv })
    const C = data.countries, ccIdx = new Map(C.map((c, i) => [c.cc, i]))
    this.siteCountry = Int16Array.from(this.sites, s => ccIdx.get(s.cc) ?? -1)
    this.cables.forEach((c, ci) => {
      this.cableIdx.set(c.id, ci); this.cableEdges[ci] = []
      c.segs.forEach((s, si) => { this.cableEdges[ci].push(this.edges.length); this.edges.push({ a: s.a, b: s.b, km: s.km, cap: Math.max(2, c.cap * 0.42), cable: ci, seg: si, kind: 'sea' }) })
    })
    for (const [a, b, d] of data.land.concat(custom.land)) this.edges.push({ a, b, km: d * 1.25, cap: 60, cable: -1, seg: -1, kind: 'land' })
    for (const [a, b, d] of data.sat) this.edges.push({ a, b, km: d + 1100, cap: 1, cable: -1, seg: -1, kind: 'sat' })
    this.adj = this.sites.map(() => [])
    this.edges.forEach((e, i) => { this.adj[e.a].push(i); this.adj[e.b].push(i) })
    this.intl = new Float64Array(C.length)
    for (const e of this.edges) {
      const a = this.siteCountry[e.a], b = this.siteCountry[e.b]
      if (a === b) continue
      const w = e.kind === 'land' ? 45 : e.cap
      if (a >= 0) this.intl[a] += w
      if (b >= 0) this.intl[b] += w
    }
    this.computeServe()
  }

  private computeServe() {
    const C = this.data.countries, sum = new Float64Array(C.length), list: number[] = []
    this.nodes.forEach((n, i) => { if (n.t === 'cloud' || n.t === 'dc') { if (!n.mine) list.push(i); this.serve.set(i, new Float32Array(C.length)) } })
    for (const i of list) {
      const n = this.nodes[i], w = this.serve.get(i)!
      for (let c = 0; c < C.length; c++) { w[c] = (n.srv / 1000) ** 0.7 * (Math.exp(-km(n.lat, n.lon, C[c].lat, C[c].lon) / 1700) + 0.03) * (C[c].cc === 'CN' && n.cc !== 'CN' ? 0.05 : 1) /* people in China mostly use services hosted at home */; sum[c] += w[c] }
    }
    for (const i of list) { const w = this.serve.get(i)!; for (let c = 0; c < C.length; c++) w[c] /= sum[c] }
  }
  isCable(id: string) { return this.cableIdx.has(id) }
  node(id: string) { const i = this.nodeIdx.get(id); return i === undefined ? undefined : this.nodes[i] }
  cable(id: string) { const i = this.cableIdx.get(id); return i === undefined ? undefined : this.cables[i] }
}
