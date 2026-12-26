import { APPS, FNS, fnsOf, type AppDef, type FnDef } from '../data/apps'
import { onlineDemand } from './demand'
import { km } from './geo'
import { KINDS } from './kinds'
import { LoadModel } from './load'
import type { NetNode, IncidentKind } from './types'
import type { World } from './world'

/**
 * How sites and apps feel for people, derived from the world and from nothing else. There is no stored status:
 * the same world always gives the same answer, so the list, the map, the forecast and the notifications agree.
 *
 *   user → network of the country → DNS → delivery network (edge) → main servers (core)
 *
 * A `Trouble` is anything that is wrong right now: an incident, something switched off by hand, an overloaded data centre,
 * a crowded network, a function broken in chaos mode. Its effect alone (`solo`) is also how causes are found.
 */
export type Status = 0 | 1 | 2 | 3 // works, slow, partial outage, down
export interface Trouble {
  id: string                       // target: node, cable, "c:DE", "p:aws", "a:youtube:upload", "cables", "net:DE"
  kind: IncidentKind | 'break' | 'load' | 'jam'
  inc?: string                     // incident id
  ids?: string[]                   // everything switched off together
  k: number                        // 0..1, how much of it is still broken
  hit: [node: number, bad: number, slow: number][]
  by?: [country: number, share: number][]   // people who lose the way to the network
  sea?: boolean                    // long-distance only: nearby caches still help
  slow?: number                    // how strongly the rest of the traffic slows down there
}
/** The health of everything between a person and a server. */
export interface Health { bad: Float32Array; slow: Float32Array; sea: Float32Array; loc: Float32Array; ns: Float32Array; dns: number; any: boolean; brk: Map<string, number>; touched: Set<number> }
interface Pool { nodes: number[]; z: Float32Array; s: Float32Array /* country × node */; r: Float32Array; set: Set<number> }
interface PoolState { near: Float32Array; ok: number; rn: Float32Array; rf: Float32Array; sl: Float32Array }
export interface AppState { err: Float32Array; ms: Float32Array; st: Uint8Array; world: Status; e: number /* share of failed requests, weighted by people */; t: number /* average time to open, ms */; users: number /* people for whom it works right now */; want: number /* people who would be there on an ordinary day */; hurt: number /* people who notice a problem */; bad: number /* countries with any problem */; slowC: number; partC: number; downC: number }
export interface FnValue { id: string; name: string; u: FnDef['u']; err: number; v: number; st: Status; txt: string }

const EFFECT: Partial<Record<Trouble['kind'], [err: number, slow: number]>> = { heat: [0.6, 1.4], disk: [0.7, 1.2], ddos: [0.45, 2.4], viral: [0.4, 2.6], overload: [0.4, 2.6], dns: [1.3, 0.4], off: [1, 0], ransom: [1, 0.3], hack: [0.8, 0.6], theft: [0.15, 0.8], hijack: [0.8, 1.4], spoof: [1.2, 0.4], phish: [0.2, 0.5], botnet: [0.5, 2.4], supply: [0.9, 0.6], wiper: [1.1, 0.4], brute: [0.25, 1.2], insider: [0.8, 0.5] }
const PREF: Record<string, string> = { aws: 'cloud:aws:', azure: 'cloud:azure:', gcp: 'cloud:gcp:', oracle: 'cloud:oracle:', alibaba: 'cloud:alibaba:', google: 'dc:google:', meta: 'dc:meta:', apple: 'dc:apple:', microsoft: 'dc:microsoft:', ix: 'ix:ix:', cloudflare: 'cdn:cloudflare:', fastly: 'cdn:fastly:', akamai: 'cdn:akamai:' }
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v))
const LINE: Record<string, number> = { EU: 1, NA: 1, AS: 0.85, OC: 0.9, SA: 0.75, AF: 0.55 }
const SVC: Record<string, string> = { video: 'video', stream: 'video', short: 'video', music: 'social', mail: 'mail', meet: 'mail', drive: 'mail', tool: 'mail', chat: 'social', social: 'social', search: 'search', wiki: 'search', maps: 'search', ai: 'ai', game: 'games', shop: 'banks', pay: 'banks', travel: 'banks', dev: 'mail', news: 'search' }
/** Share of the monthly audience that is online at the same time on average (estimate). */
const SAME: Record<string, number> = { video: 0.05, stream: 0.016, short: 0.055, music: 0.05, mail: 0.02, meet: 0.03, drive: 0.006, tool: 0.012, chat: 0.055, social: 0.045, search: 0.02, wiki: 0.006, maps: 0.015, ai: 0.012, game: 0.035, shop: 0.007, pay: 0.004, travel: 0.004, dev: 0.02, news: 0.008 }
/** Time of one page with everything on it on a good line, s. */
const BASE: Record<string, number> = { video: 0.75, stream: 0.95, short: 0.6, music: 0.6, mail: 0.9, meet: 1, drive: 0.9, tool: 1.1, chat: 0.5, social: 0.8, search: 0.35, wiki: 0.45, maps: 0.8, ai: 0.7, game: 1.1, shop: 0.95, pay: 0.8, travel: 1, dev: 0.7, news: 0.85 }
export const STATUS = ['Работает отлично', 'Медленно', 'Частичный сбой', 'Не работает'] as const
const PROVIDER_MIN = 3
/** From this share of errors on almost nobody gets through, so there is no opening time to show. */
export const CLOSED = 0.9
export const COMPLAIN = (users: number, err: number, slow: number) => users * (2.2e-6 + 0.0011 * err ** 1.15 + 0.00009 * slow)

export class AppModel {
  C: number; private pools = new Map<string, Pool>(); private near = new Map<number, Float32Array>(); private rtt = new Map<number, Float32Array>()
  readonly defs = APPS; private line: Float32Array /* Mbit/s of an ordinary person */; private pop: Float32Array[] = [] /* app → country → share of its audience in the country's people online */
  private base: AppState[]; private none: Health; readonly dnsAll: number; private frame = { t: NaN, on: new Float64Array(0), use: {} as Record<string, Float32Array> }
  constructor(public w: World) {
    const C = w.data.countries; this.C = C.length; let d = 0; for (const n of w.nodes) if (n.t === 'dns') d += n.srv; this.dnsAll = Math.max(1, d)
    this.line = Float32Array.from(C, c => (6 + (c.share / 100) ** 2 * 70) * LINE[c.cont])
    const usual = Date.UTC(2026, 2, 11), day = Array.from({ length: 8 }, (_, h) => usual + h * 3 * 3600000)
    const avg: Record<string, Float32Array> = {}; for (const v of new Set(Object.values(SVC))) avg[v] = Float32Array.from(C, c => day.reduce((s, t) => s + onlineDemand(c, t, null) * LoadModel.use(c, t, v), 0) / day.length)
    for (const a of APPS) {
      const no = new Set((a.no ?? '').split(' ')), only = a.only ? new Set(a.only.split(' ')) : null, cont = a.cont ? new Set(a.cont.split(' ')) : null, p = new Float32Array(C.length), m = avg[SVC[a.kind]]; let q = 0
      C.forEach((c, i) => { if (no.has(c.cc)) return; p[i] = (only ? (only.has(c.cc) ? 1 : 0.004) : cont ? (cont.has(c.cont) ? 1 : 0.06) : 1) * (a.cat === 'work' || a.cat === 'shop' || a.cat === 'games' ? 0.25 + (c.share / 100) : 1); q += p[i] * m[i] })
      const want = a.mau * 1e6 * SAME[a.kind]; for (let i = 0; i < p.length; i++) p[i] = Math.min(0.9, (p[i] * want) / Math.max(1, q)); this.pop.push(p)
    }
    this.none = this.empty(); this.base = APPS.map((_, i) => this.app(i, this.none, usual, null))
  }
  // ------------------------------------------------------------------ places
  private sites(n: NetNode): [near: Float32Array, rtt: Float32Array] {
    const k = this.w.nodeIdx.get(n.id)!; let a = this.near.get(k), r = this.rtt.get(k); if (a && r) return [a, r]
    a = new Float32Array(this.C); r = new Float32Array(this.C)
    this.w.data.countries.forEach((c, i) => { let q = 0, d = 0, s = 0; for (const [x, v] of c.sites) { const S = this.w.sites[x], l = km(n.lat, n.lon, S.lat, S.lon); q += v * Math.exp(-l / 1100); d += v * l; s += v } if (!s) { d = km(n.lat, n.lon, c.lat, c.lon); q = Math.exp(-d / 1100); s = 1 } a![i] = (q / s) * (n.cc === c.cc ? 2.4 : 1) + 0.004; r![i] = 6 + (d / s) / 100 * 1.45 })
    this.near.set(k, a); this.rtt.set(k, r); return [a, r]
  }
  private pool(spec: string): Pool {
    const have = this.pools.get(spec); if (have) return have
    const at = new Map<number, number>()
    for (const tok of spec.split(' ')) {
      const [name, mul] = tok.split(/\*(?=[\d.]+$)/), k = name.indexOf(':'), pre = PREF[name.slice(0, k)], rest = name.slice(k + 1).replace(/\*$/, ''), m = mul ? +mul : 1
      if (rest) { const i = this.w.nodeIdx.get(pre + rest); if (i === undefined) throw new Error('unknown server ' + tok); at.set(i, (at.get(i) ?? 0) + m) }
      else this.w.data.nodes.forEach(n => { if (n.id.startsWith(pre)) { const i = this.w.nodeIdx.get(n.id)!; at.set(i, (at.get(i) ?? 0) + m * (n.t === 'ix' ? (n.tb ?? 1) ** 0.4 : n.t === 'cdn' ? 1 : (n.srv / 1e5) ** 0.5)) } })
    }
    const nodes = [...at.keys()], N = nodes.length, z = Float32Array.from(nodes, i => at.get(i)!), s = new Float32Array(this.C * N), r = new Float32Array(this.C * N), sum = z.reduce((a, b) => a + b, 0)
    for (let j = 0; j < N; j++) { const [a, t] = this.sites(this.w.nodes[nodes[j]]); for (let c = 0; c < this.C; c++) { s[c * N + j] = a[c] * z[j]; r[c * N + j] = t[c] } z[j] /= sum }
    for (let c = 0; c < this.C; c++) { let q = 0; for (let j = 0; j < N; j++) q += s[c * N + j]; for (let j = 0; j < N; j++) s[c * N + j] /= q }
    const p = { nodes, z, s, r, set: new Set(nodes) }; this.pools.set(spec, p); return p
  }
  /** share of people served by objects of the player nearby: use → country → share */ cover: Record<string, Float64Array> = {}
  poolsOf(a: AppDef) { return { core: this.pool(a.core), pin: a.pin ? this.pool(a.pin[0]) : null, edge: a.edge ? this.pool(a.edge) : null, store: a.store ? this.pool(a.store) : null } }
  /** Every node the service depends on. */
  uses(i: number): Set<number> { const p = this.poolsOf(APPS[i]); return new Set([...p.core.nodes, ...(p.pin?.nodes ?? []), ...(p.edge?.nodes ?? []), ...(p.store?.nodes ?? [])]) }

  // ------------------------------------------------------------------ what is wrong
  empty(): Health { const N = this.w.nodes.length; return { bad: new Float32Array(N), slow: new Float32Array(N), sea: new Float32Array(this.C), loc: new Float32Array(this.C), ns: new Float32Array(this.C), dns: 0, any: false, brk: new Map(), touched: new Set() } }
  /** What an incident of this kind does to the requests of the node it hits. */
  static effect(kind: Trouble['kind'], k: number): [number, number] { const e = EFFECT[kind] ?? [1, 0.5], d = kind === 'off' ? 1 : KINDS[kind as IncidentKind]?.k ?? 1; return [Math.min(0.99, d * e[0] * k), d * e[1] * k] }
  add(h: Health, t: Trouble) {
    h.any = true
    for (const [n, b, s] of t.hit) { h.bad[n] = 1 - (1 - h.bad[n]) * (1 - b); h.slow[n] += s; h.touched.add(n); if (this.w.nodes[n].t === 'dns') h.dns += (b * this.w.nodes[n].srv) / this.dnsAll }
    if (t.by) { const to = t.sea ? h.sea : h.loc, sl = t.slow ?? 1.5; for (const [c, p] of t.by) { const v = Math.min(0.97, p * t.k); to[c] = 1 - (1 - to[c]) * (1 - v); h.ns[c] += v * sl } }
    if (t.kind === 'break') h.brk.set(t.id.slice(2), t.k)
  }
  health(l: Trouble[]): Health { const h = this.empty(); for (const t of l) this.add(h, t); return h }

  // ------------------------------------------------------------------ what people feel
  private poolState(p: Pool, h: Health): PoolState {
    const N = p.nodes.length, C = this.C, near = new Float32Array(C), rn = new Float32Array(C), rf = new Float32Array(C), sl = new Float32Array(C); let ok = 0, hurt = false
    const a = new Float32Array(N); for (let j = 0; j < N; j++) { const b = h.bad[p.nodes[j]]; a[j] = 1 - b; ok += p.z[j] * a[j]; if (b > 0.0005 || h.slow[p.nodes[j]] > 0.0005) hurt = true }
    if (!hurt) ok = 1
    for (let c = 0; c < C; c++) { let n = 0, r = 0, f = 0, q = 0; const o = c * N; for (let j = 0; j < N; j++) { const v = p.s[o + j] * a[j], d = p.r[o + j]; n += v; r += v * d; f += p.z[j] * a[j] * d; q += v * h.slow[p.nodes[j]] } near[c] = Math.min(1, n); rn[c] = n > 1e-4 ? r / n : 300; rf[c] = ok > 1e-4 ? f / ok : 300; sl[c] = (n > 1e-4 ? q / n : 0) + (1 - ok) * 1.1 }
    return { near, ok, rn, rf, sl }
  }
  private cache = new WeakMap<Health, Map<string, PoolState>>()
  private stateOf(spec: string, h: Health): PoolState {
    const p = this.pool(spec); let clean = true; if (h.touched.size) for (const n of h.touched) if (p.set.has(n)) { clean = false; break }
    const key = clean ? this.none : h; let m = this.cache.get(key); if (!m) this.cache.set(key, (m = new Map())); let s = m.get(spec); if (!s) m.set(spec, (s = this.poolState(p, key))); return s
  }
  /** Failed share, extra slowness and round trip of one pool as a country sees it, with other places helping out. */
  private seen(s: PoolState, c: number, fo: number): [err: number, slow: number, rtt: number] {
    // while most places are fine they easily carry one lost region; when many are gone nobody has room any more
    const n = s.near[c], g = clamp((s.ok - 0.08) / 0.42, 0, 1), spare = fo >= 0.1 ? Math.max(0, 0.92 - fo) * 0.4 * clamp((s.ok - 0.65) / 0.25, 0, 1) : 0, far = (1 - n) * (fo * g + spare), a = n + far
    return [1 - a, s.sl[c] + far * 3, a > 1e-4 ? (n * s.rn[c] + far * s.rf[c]) / a : 300]
  }
  /** Share of requests that never reach the internet, and how slow the network of the country is. */
  private access(h: Health, c: number, cached: number): number {
    if (!h.loc[c] && !h.sea[c] && h.dns < 0.35) return 0
    const dns = h.dns < 0.35 ? 0 : Math.min(0.97, ((h.dns - 0.35) / 0.6) ** 1.6)
    return 1 - (1 - h.loc[c]) * (1 - h.sea[c] * (1 - 0.6 * cached)) * (1 - dns)
  }
  private parts(i: number, h: Health, c: number) {
    const a = APPS[i], core = this.seen(this.stateOf(a.core, h), c, a.fo), pin = a.pin ? this.seen(this.stateOf(a.pin[0], h), c, 0) : null
    if (pin) { core[0] = 1 - (1 - core[0]) * (1 - pin[0] * a.pin![1]); core[1] += pin[1] * a.pin![1] }
    const edge = a.edge ? this.seen(this.stateOf(a.edge, h), c, 0.92) : null, store = a.store ? this.seen(this.stateOf(a.store, h), c, 0.6) : null
    const soft = a.soft ?? 1, eE = edge ? edge[0] * (1 - soft * (1 - core[0])) : core[0], sE = edge ? edge[1] + edge[0] * soft * 1.6 : core[1], rE = edge ? edge[2] : core[2]
    return { core, eE, sE, rE, front: soft <= 0.3 && (a.edge === 'cloudflare:*' || a.edge === 'fastly:*'), store, net: h.ns[c] + Math.min(2.5, h.dns * 1.8) }
  }
  private fn(i: number, f: FnDef, h: Health, c: number, p: ReturnType<AppModel['parts']>): [err: number, slow: number, rtt: number] {
    const a = APPS[i], hasEdge = !!a.edge, wE = f.edge, wC = f.core
    // a cached thing comes from the edge; if a site has a protective network in front, everything passes through it
    let err = 1 - (1 - wC * p.core[0]) * (1 - (hasEdge ? (p.front ? Math.max(wE, 0.9) : wE) : wE * 0.5) * p.eE); if (f.store && p.store) err = 1 - (1 - err) * (1 - f.store * p.store[0])
    const acc = this.access(h, c, hasEdge && h.sea[c] ? clamp(wE - wC * 0.5, 0, 1) * Math.exp(-p.rE / 60) : 0), broken = h.brk.size > 0, all = broken ? h.brk.get(a.id) ?? 0 : 0, one = broken ? h.brk.get(a.id + ':' + f.id) ?? 0 : 0
    err = 1 - (1 - err) * (1 - acc) * (1 - all) * (1 - one)
    const q = wC + wE || 1, slow = (wC * p.core[1] + wE * p.sE) / q + p.net + (f.store && p.store ? p.store[1] * f.store : 0) + (one > 0 && one < 1 ? one * 2 : 0) + (all > 0 && all < 1 ? all * 2 : 0)
    return [err, slow, (wC * p.core[2] + wE * p.rE) / q]
  }
  private at(t: number) { t = Math.round(t / 60000) * 60000; if (this.frame.t !== t) { const C = this.w.data.countries; this.frame = { t, on: Float64Array.from(C, c => onlineDemand(c, t)), use: {} }; for (const v of new Set(Object.values(SVC))) this.frame.use[v] = Float32Array.from(C, c => LoadModel.use(c, t, v)) } return this.frame }
  /** People using the service in a country if everything works. */
  want(i: number, c: number, t: number) { const f = this.at(t); return this.pop[i][c] * f.on[c] * f.use[SVC[APPS[i].kind]][c] }
  serves(i: number, c: number) { return this.pop[i][c] > 0 }

  /** One service in every country. `usual` null = this is the ordinary day itself. */
  app(i: number, h: Health, t: number, usual: AppState | null = this.base?.[i] ?? null, o: { floor?: number; keep?: AppState } = {}): AppState {
    const a = APPS[i], F = FNS[a.kind], C = this.C, err = o.keep?.err ?? new Float32Array(C), ms = o.keep?.ms ?? new Float32Array(C), st = new Uint8Array(C), fr = this.at(t), use = fr.use[SVC[a.kind]], pop = this.pop[i], floor = o.floor ?? 0
    const calm = !h.any || (usual && h.dns < 0.02 && !h.brk.size && !this.touches(i, h)) // only the network of some countries can differ then
    const near = usual ? this.cover[SVC[a.kind]] : undefined
    let U = 0, on = 0, E = 0, T = 0, hurt = 0, sU = 0, pU = 0, slowC = 0, partC = 0, downC = 0
    for (let c = 0; c < C; c++) {
      if (!pop[c]) { st[c] = 9; continue }
      let e: number, m: number
      if (o.keep) { e = err[c]; m = ms[c] }
      else if (usual && calm && h.loc[c] + h.sea[c] <= floor && h.ns[c] <= floor) { e = usual.err[c]; m = usual.ms[c] * (1 - 0.35 * Math.min(1, near?.[c] ?? 0)) }
      else {
        const p = this.parts(i, h, c); e = 0; let sl = 0, r = 0, w = 0
        for (const f of F) { const [x, y, z] = this.fn(i, f, h, c, p); e += x * f.w; sl += y * f.w; r += z * f.w; w += f.w }
        e = Math.max(0.0004, e / w); m = (BASE[a.kind] * (0.62 + 22 / (22 + this.line[c]) * 1.2) * 1000 + 4 * (r / w)) * (1 + (sl / w)) * (1 + e * 0.8) * (1 - 0.35 * Math.min(1, near?.[c] ?? 0))
      }
      err[c] = e; ms[c] = m; const u = pop[c] * fr.on[c] * use[c]; U += u; on += u * (1 - e); E += e * u; T += m * u
      const s: Status = usual ? judge(e, m, usual.ms[c]) : 0; st[c] = s
      if (s) { hurt += u * (s === 1 ? 0.35 : clamp(e * 1.25, 0.05, 1)); if (s === 1) { sU += u; slowC++ } else { pU += u; if (s === 2) partC++; else downC++ } }
    }
    const e = U ? E / U : 0, world: Status = e > 0.6 ? 3 : pU > 0.03 * U ? 2 : sU + pU > 0.04 * U ? 1 : 0
    return { err, ms, st, world, e, t: U ? T / U : 0, users: on, want: U, hurt, bad: slowC + partC + downC, slowC, partC, downC }
  }
  usualMs(i: number, c: number) { return this.base[i].ms[c] }
  /** The functions of a service in one country as a person would notice them. */
  functions(i: number, h: Health, c: number): FnValue[] {
    const a = APPS[i], p = this.parts(i, h, c), p0 = this.parts(i, this.none, c), line = this.line[c]
    return fnsOf(a).map(f => {
      const [err, sl, r] = this.fn(i, f, h, c, p), [e0, s0, r0] = this.fn(i, f, this.none, c, p0), slow = (1 + sl) * (1 + err * 0.6), far = r - r0, sec = (f.t * (0.75 + 9 / (12 + line)) + (r * 3) / 1000) * slow, was = f.t * (0.75 + 9 / (12 + line)) + (r0 * 3) / 1000, dead = err > 0.9
      let v = sec, st: Status = judge(err, sec, was), txt = ''
      const tput = line / (slow * slow) / (1 + Math.max(0, far) / 250)
      if (f.u === 'quality') { const usual = lines(line / ((1 + s0) * (1 + e0 * 0.6)) ** 2); v = dead ? 0 : lines(tput); st = dead ? 3 : v * 4 <= usual || err > 0.1 ? 2 : v < usual ? 1 : 0; txt = dead ? 'нет видео' : v === 2160 ? '4K' : v === 1440 ? '1440p' : v + 'p' }
      else if (f.u === 'buffer') { v = dead ? 1 : clamp(0.003 + 0.05 * (slow - 1) ** 1.5 + err * 0.5 + Math.max(0, 1.4 - tput) * 0.12, 0, 0.95); st = dead ? 3 : v > 0.25 || err > 0.1 ? 2 : v > 0.04 + Math.max(0, 1.4 - line) * 0.12 ? 1 : 0; txt = dead ? 'не играет' : (v * 100).toFixed(v < 0.1 ? 1 : 0).replace('.', ',') + '% времени' }
      else if (f.u === 'ping') { v = (r + 9) * (1 + sl * 0.8) * (1 + err * 0.5); st = judge(err, v, r0 + 9); txt = dead ? 'нет связи' : Math.round(v) + ' мс' }
      else if (f.u === 'speed') { v = line * 0.6 / slow / (1 + Math.max(0, far) / 300) * (1 - err * 0.6); txt = dead ? 'не идёт' : (v < 10 ? v.toFixed(1).replace('.', ',') : Math.round(v)) + ' Мбит/с' }
      else if (f.u === 'call') { v = clamp(1 - err * 1.6 - (slow - 1) * 0.28 - Math.max(0, r - 180) / 900, 0, 1); st = dead || v < 0.12 ? 3 : v < 0.5 ? 2 : v < 0.95 - Math.max(0, r0 - 180) / 900 - 0.15 ? 1 : 0; txt = dead || v < 0.12 ? 'не соединяет' : v > 0.8 ? 'чистая связь' : v > 0.5 ? 'есть помехи' : 'связь рвётся' }
      else if (f.u === 'delay') { v = sec / Math.max(0.08, 1 - err) ** 1.5; txt = dead ? 'не доходит' : secs(v) }
      else txt = dead ? 'не работает' : secs(v)
      return { id: f.id, name: f.name, u: f.u, err: Math.max(0.0004, err), v, st, txt }
    })
  }
  /** What a trouble does on its own to an otherwise healthy world. */
  /** Services that a trouble can reach at all; everything else is certainly fine. */
  reached(h: Health): number[] {
    let wide = h.dns > 0.02; if (!wide) for (let c = 0; c < this.C; c++) if (h.sea[c] > 0.004 || h.loc[c] > 0.004) { wide = true; break }
    const brk = new Set([...h.brk.keys()].map(x => x.split(':')[0]))
    return APPS.map((_, i) => i).filter(i => wide || brk.has(APPS[i].id) || this.touches(i, h))
  }
  private touches(i: number, h: Health) { if (!h.touched.size) return false; const p = this.poolsOf(APPS[i]); for (const n of h.touched) if (p.core.set.has(n) || p.pin?.set.has(n) || p.edge?.set.has(n) || p.store?.set.has(n)) return true; return false }
  get healthy() { return this.none }

  // ------------------------------------------------------------------ the chain from a person to the server
  /** The server that answers most people of a country, and the one that is missed most. */
  mainNode(spec: string, h: Health, c: number): { best: number; worst: number; loss: number } {
    const p = this.pool(spec), N = p.nodes.length; let best = -1, bv = -1, worst = -1, wv = 0.004
    for (let j = 0; j < N; j++) { const n = p.nodes[j], s = p.s[c * N + j], v = s * (1 - h.bad[n]), x = s * (h.bad[n] + h.slow[n] * 0.3); if (v > bv) { bv = v; best = n } if (x > wv) { wv = x; worst = n } }
    return { best, worst, loss: wv }
  }
  /** Sea cables on the way between a country and a server. */
  route(c: number, node: number, down: (e: number) => boolean): string[] {
    const w = this.w, src = w.data.countries[c].sites[0]?.[0], dst = w.nodes[node].s; if (src === undefined || src === dst) return []
    const S = w.sites.length, dist = new Float64Array(S).fill(Infinity), prev = new Int32Array(S).fill(-1), done = new Uint8Array(S), heap: [number, number][] = [[0, src]]; dist[src] = 0
    while (heap.length) {
      let m = 0; for (let k = 1; k < heap.length; k++) if (heap[k][0] < heap[m][0]) m = k
      const [d, u] = heap[m]; heap[m] = heap[heap.length - 1]; heap.pop(); if (done[u]) continue; done[u] = 1; if (u === dst) break
      for (const e of w.adj[u]) { if (down(e)) continue; const x = w.edges[e], v = x.a === u ? x.b : x.a, q = d + (x.km / 100 + 0.7) * (x.kind === 'sea' ? 1 + 7 / x.cap : x.kind === 'sat' ? 3 : 1); if (q < dist[v]) { dist[v] = q; prev[v] = e; heap.push([q, v]) } }
    }
    const out: string[] = []; let u = dst; while (u !== src && prev[u] >= 0) { const x = w.edges[prev[u]]; if (x.cable >= 0 && !out.includes(w.cables[x.cable].id)) out.push(w.cables[x.cable].id); u = x.a === u ? x.b : x.a } return out.reverse()
  }
}
export function judge(err: number, ms: number, usual: number): Status { return err > 0.6 ? 3 : err > 0.1 ? 2 : ms > usual * 1.45 && ms - usual > (usual < 120 ? 25 : 200) * (usual < 20 ? 0.001 : 1) ? 1 : 0 }
const lines = (mbit: number) => (mbit > 22 ? 2160 : mbit > 14 ? 1440 : mbit > 6.5 ? 1080 : mbit > 3.6 ? 720 : mbit > 1.9 ? 480 : mbit > 1.1 ? 360 : mbit > 0.5 ? 240 : 144)
const NB = '\u00a0'
export function secs(v: number): string { return v < 0.95 ? Math.max(1, Math.round(v * 100) * 10) + NB + 'мс' : v < 10 ? v.toFixed(1).replace('.', ',') + NB + 'с' : v < 90 ? Math.round(v) + NB + 'с' : v < 5400 ? Math.round(v / 60) + NB + 'мин' : 'больше' + NB + 'часа' }
export { APPS, PROVIDER_MIN }
