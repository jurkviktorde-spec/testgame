import { onlineDemand, currentEvent } from './demand'
import { big, duration, int } from './format'
import { km } from './geo'
import { KINDS, type Method } from './kinds'
import { groupOf, inCountry, inCountryCap, SW } from './names'
import { Network, type NetInput, type NetResult } from './net'
import { COMPLAINTS, NICKS, SMALLTALK, THANKS } from './people'
import { hash01, nextRand } from './rng'
import { DAY, inService, Journal, SERVICES } from './journal'
import { Metrics } from './metrics'
import { ACHIEVEMENTS } from './achievements'
import { CONSTELLATIONS } from './sats'
import { SCENARIOS } from './scenarios'
import type { CableState, Cont, Frequency, GameState, HistoryItem, Impact, Incident, IncidentKind, ManualOff, NativeAction, NetNode, NewsItem, NodeState, PlannedIncident, Rule, WorldData } from './types'
import { World } from './world'

export { DAY, SERVICES } from './journal'
/** Average pause between random incidents: seconds while the game is open, hours while it is closed. */
export const FREQ: Record<Frequency, { fg: number; bgH: number }> = { off: { fg: Infinity, bgH: Infinity }, rare: { fg: 260, bgH: 16 }, real: { fg: 120, bgH: 5 }, often: { fg: 55, bgH: 2.2 }, chaos: { fg: 15, bgH: 0.8 } }
export const BG_FIX = 3      // a repair started from a notification takes three times the on-screen seconds
export const BG_AUTO = 45    // with the game closed the duty team works in hours, not minutes
export const PLAN_DAYS = 14

export type SimEvent =
  | { e: 'spawn'; inc: Incident } | { e: 'fixing'; id: string } | { e: 'resolved'; item: HistoryItem } | { e: 'ach'; id: string }
  | { e: 'toast'; text: string; tone?: 'ok' | 'info' | 'bad' } | { e: 'scenario'; result: 'win' | 'lose' } | { e: 'built'; id: string } | { e: 'switched'; label: string }

const NODE0: NodeState = { on: true, boost: 0, cool: 0, shield: 0, redun: 1, wear: 0, sw: 0, swPrev: -1, staff: 0, gens: 2, maint: false, racks: 0, links: 0, prio: 0, bypass: false }
const CABLE0: CableState = { on: true, boost: 0, shield: 0, prio: 0, bypass: false, wear: 0 }

export function newGame(seed: number, time: number, name: string, sandbox = true): GameState {
  return {
    v: 1, seed, rng: seed | 0, time, speed: 1, name, nodes: {}, cables: {}, custom: { nodes: [], cables: [], sites: [], land: [], sats: [] },
    incidents: [], offs: {}, journal: [], old: {}, load: 1, worldEvents: true, history: [], queue: [], nextId: 1, freq: sandbox ? 'real' : 'off', nextIn: 60, trust: 82,
    stats: { since: time, total: 0, fixed: 0, auto: 0, stars3: 0, servedMin: 0, demandMin: 0, lastBad: time, bestGap: 0, biggest: null, byKind: {}, days: [], spent: 0, earned: 0, built: 0, fastest: 0, regained: 0, maxOnline: 0 },
    news: [], rules: [
      { id: 'r1', on: false, metric: 'load', op: '>', value: 85, action: 'reroute', hits: 0 },
      { id: 'r2', on: false, metric: 'temp', op: '>', value: 34, action: 'cool', hits: 0 },
      { id: 'r3', on: false, metric: 'incident', op: '>', value: 5, action: 'repair', hits: 0 },
    ],
    ach: {}, fav: [], scenario: null, sandbox, savedAt: 0, planId: '', intro: sandbox,
  }
}

export class Sim {
  w: World; net: Network; s: GameState
  events: SimEvent[] = []
  demand: Float64Array; offline: Float64Array
  journal: Journal; metrics: Metrics
  private undoStack: { label: string; prev: Record<string, { on: boolean; cut?: string[] } | null>; at: number } | null = null
  private pressure: Float64Array; private netEvery = 0; private cascadeWait = 0
  totalDemand = 0; totalOffline = 0; totalOfflineDev = 0; serversDown = 0
  private dirty = true; private netAt = 0; edgeDown!: Uint8Array
  private ruleClock = 0; private chatClock = 0; private lastPrune = 0
  restarting = new Map<string, number>()
  curves = new Map<string, number[]>()
  /** rolling samples for the live charts: online share, traffic, latency */
  samples: { t: number; online: number; offline: number; tbps: number; lat: number }[] = []; private sampleClock = 0

  constructor(protected data: WorldData, state: GameState, share?: Sim) {
    this.s = state
    this.w = share ? share.w : new World(data, state.custom); this.net = share ? share.net : new Network(this.w)
    this.journal = new Journal(state, this.w); this.metrics = share ? share.metrics : new Metrics(this.entityIds()); this.pressure = new Float64Array(data.countries.length).fill(1)
    this.demand = new Float64Array(data.countries.length); this.offline = new Float64Array(data.countries.length)
    this.recomputeOffs()
  }
  entityIds() { return [...this.w.nodes.map(n => n.id), ...this.w.cables.map(c => c.id), ...this.data.countries.map(c => 'c:' + c.cc), ...SERVICES.map(v => 's:' + v.id)] }
  // ------------------------------------------------------------------ helpers
  private base = new Map<string, NodeState>(); private seedOf = new Map<string, number>()
  private rand() { return nextRand(this.s) }
  private emit(e: SimEvent) { if (this.events.length < 400) this.events.push(e) }
  drain() { const e = this.events; this.events = []; return e }
  ns(id: string): NodeState {
    let b = this.base.get(id)
    if (!b) { const h = hash01(id), srv = this.w.node(id)?.srv ?? 100; b = { ...NODE0, wear: 0.05 + h * 0.3, sw: 4 + Math.floor(hash01(id + 'v') * 6), staff: Math.max(2, Math.round(srv ** 0.45 / 2)), gens: srv > 50000 ? 6 : 2, redun: h > 0.6 ? 2 : 1 }; this.base.set(id, b) }
    const o = this.s.nodes[id]; return o ? { ...b, ...o } : b
  }
  cs(id: string): CableState { return { ...CABLE0, wear: 0.05 + hash01(id) * 0.3, ...this.s.cables[id] } }
  setNode(id: string, p: Partial<NodeState>) { this.s.nodes[id] = { ...this.s.nodes[id], ...p }; this.dirty = true }
  setCable(id: string, p: Partial<CableState>) { this.s.cables[id] = { ...this.s.cables[id], ...p }; this.dirty = true }
  name(id: string) { return this.w.cable(id)?.name ?? this.w.node(id)?.name ?? id }
  incidentAt(target: string) { return this.s.incidents.find(i => i.target === target) }
  addNews(kind: NewsItem['kind'], text: string, who?: string, inc?: string, t = this.s.time) {
    this.s.news.push({ id: this.s.nextId++, t, kind, text, who, inc }); if (this.s.news.length > 90) this.s.news.splice(0, this.s.news.length - 90)
  }
  /** Share of the damage that is felt right now: 1 until the repair gets going, then down to 0. */
  static severity(i: Incident): number { const p = i.progress; return (p < 0.35 ? 1 : 1 - ((p - 0.35) / 0.65) ** 1.3) * (i.bypass ? 0.45 : 1) }

  /** Recomputes demand and offline people for the current moment. All totals shown anywhere come from here. */
  recount() {
    const C = this.data.countries, ev = this.s.worldEvents ? currentEvent(this.s.time) : null, raw = this.offline
    raw.fill(0); this.serversDown = 0
    for (const i of this.s.incidents) { const k = Sim.severity(i); this.serversDown += i.impact.servers * k; for (const [c, p] of i.impact.by) raw[c] += p * k }
    for (const id in this.s.offs) this.serversDown += this.s.offs[id].servers
    this.serversDown = Math.min(this.w.totalServers, Math.round(this.serversDown))
    let d = 0, o = 0, dev = 0
    for (let c = 0; c < C.length; c++) { const x = onlineDemand(C[c], this.s.time, ev); this.demand[c] = x; raw[c] = Math.min(raw[c] + x * this.offShare[c], x * 0.97); d += x; o += raw[c]; dev += raw[c] * C[c].dev }
    this.totalDemand = d; this.totalOffline = o; this.totalOfflineDev = dev
  }
  offShare = new Float64Array(0)
  get online() { return this.totalDemand - this.totalOffline }
  devicesOnline() { let v = 0; this.data.countries.forEach((c, i) => { v += (this.demand[i] - this.offline[i]) * c.dev }); return v }

  // ------------------------------------------------------------------ impact
  private satHelp() { return Math.max(0.5, 1 - this.s.custom.sats.length * 0.08) }
  private segCut(target: string, seg: number): number[] { const e = this.w.cableEdges[this.w.cableIdx.get(target)!]; return seg < 0 ? e : [e[seg]] }
  landingEdges(n: NetNode): number[] {
    const out: number[] = []
    this.w.cables.forEach((c, ci) => { if (c.lands.includes(n.id)) c.segs.forEach((s, k) => { if (s.a === n.s || s.b === n.s) out.push(this.w.cableEdges[ci][k]) }) })
    return out
  }
  /** Who loses service, by country. Fixed at the moment of detection and never recalculated afterwards. */
  impact(kind: IncidentKind, target: string, seg: number): Impact {
    const C = this.data.countries, share = new Float64Array(C.length), def = KINDS[kind], n = this.w.node(target)
    let srv = 0
    const cut = (edges: number[], k: number) => {
      const lost = new Float64Array(C.length)
      for (const ei of edges) { const e = this.w.edges[ei], a = this.w.siteCountry[e.a], b = this.w.siteCountry[e.b]; if (a >= 0) lost[a] += e.cap * (a === b ? 0.35 : 1); if (b >= 0 && b !== a) lost[b] += e.cap }
      for (let c = 0; c < C.length; c++) if (lost[c]) share[c] += Math.min(0.8, (lost[c] / Math.max(this.w.intl[c], lost[c])) ** 0.8 * 0.42) * k
      for (const s of this.net.isolated(this.edgeDownNow(), edges)) { const c = this.w.siteCountry[s]; if (c >= 0) { const w = C[c].sites.find(x => x[0] === s)?.[1] ?? 0; share[c] = Math.min(0.92, share[c] + w * 0.9 * k) } }
    }
    if (!n) { cut(this.segCut(target, seg), (kind === 'overload' ? 0.4 : 1) * (1 - this.cs(target).shield * 0.15)); for (let c = 0; c < C.length; c++) share[c] *= this.satHelp() }
    else {
      const st = this.ns(target), k = def.k * (1 - 0.12 * (st.redun - 1)) * (1 - 0.12 * st.shield)
      srv = n.srv * k
      if (n.t === 'cloud' || n.t === 'dc') { const w = this.w.serve.get(this.w.nodeIdx.get(target)!)!; for (let c = 0; c < C.length; c++) share[c] = Math.min(0.55, w[c] * 1.35) * k }
      else if (n.t === 'sat') { const c0 = CONSTELLATIONS.find(x => x.id === n.id); if (c0?.users) { let all = 0; const q = C.map(c => { const v = (c.pop * c.share) / 100 * (c.pop / 1e6 < 5 ? 3 : 1); all += v; return v }); for (let c = 0; c < C.length; c++) share[c] = Math.min(0.3, ((c0.users * (q[c] / all)) / Math.max(1, (C[c].pop * C[c].share) / 100))) * k } }
      else if (n.t === 'net') { for (let c = 0; c < C.length; c++) share[c] = (n.reg?.[C[c].cont as Cont] ?? 0) * 0.16 * k + (C[c].cc === n.cc ? 0.12 * k : 0) }
      else if (n.t === 'dns') { const home = n.id.endsWith(':home'); for (let c = 0; c < C.length; c++) share[c] = (Math.exp(-km(n.lat, n.lon, C[c].lat, C[c].lon) / (home ? 4200 : 1300)) * (home ? 0.07 : 0.05)) * k }
      else if (n.t === 'land') cut(this.landingEdges(n), k)
      else { const r = n.t === 'ix' ? 650 : 520, a = n.t === 'ix' ? 0.07 + 0.05 * Math.min(3, (n.tb ?? 1) ** 0.5) : 0.09; for (let c = 0; c < C.length; c++) share[c] = Math.exp(-km(n.lat, n.lon, C[c].lat, C[c].lon) / r) * a * k + (C[c].cc === n.cc ? a * 0.45 * k : 0) }
    }
    const by: [number, number][] = []; let people = 0, devices = 0
    for (let c = 0; c < C.length; c++) {
      const room = Math.max(0, this.demand[c] * 0.88 - this.offline[c]), p = Math.round(Math.min(room, this.demand[c] * share[c]))
      if (p >= Math.max(3, C[c].pop * 0.00002)) { by.push([c, p]); people += p; devices += Math.round(p * C[c].dev) }
    }
    by.sort((a, b) => b[1] - a[1])
    if (!n || n.t === 'land') srv += 12 + people * 0.00038
    return { people, devices, servers: Math.max(1, Math.round(srv)), by }
  }
  private edgeDownNow() { return (this.edgeDown ??= new Uint8Array(this.w.edges.length)) }

  // ------------------------------------------------------------------ incidents
  private pick(kindForced?: IncidentKind): { kind: IncidentKind; target: string; seg: number } | null {
    if (!kindForced && this.overloaded.length && this.rand() < 0.3) { const t = this.overloaded[Math.floor(this.rand() * this.overloaded.length)]; if (!this.incidentAt(t) && this.isOn(t)) return { kind: 'overload', target: t, seg: this.w.cable(t) ? 0 : -1 } }
    const kinds = (Object.keys(KINDS) as IncidentKind[]).filter(k => k !== 'viral' || this.s.worldEvents)
    let kind = kindForced
    if (!kind) { let x = this.rand() * kinds.reduce((s, k) => s + KINDS[k].weight, 0); kind = kinds.find(k => (x -= KINDS[k].weight) < 0) ?? 'anchor' }
    const def = KINDS[kind]
    if (def.targets[0] === 'cable') {
      const L = this.w.cables
      for (let i = 0; i < 12; i++) { const c = L[Math.floor(this.rand() * L.length)], st = this.cs(c.id); if (!st.on || this.incidentAt(c.id) || this.rand() < st.shield * 0.28 || (c.cap < 20 && this.rand() < 0.5)) continue; return { kind, target: c.id, seg: Math.floor(this.rand() * c.segs.length) } }
      return null
    }
    const pool = this.w.nodes
    for (let i = 0; i < 60; i++) {
      const n = pool[Math.floor(this.rand() * pool.length)]
      if (!def.targets.includes(n.t)) continue
      const st = this.ns(n.id)
      if (!st.on || st.maint || this.incidentAt(n.id) || this.rand() < st.shield * 0.25) continue
      if (kind === 'heat' && this.rand() < st.cool * 0.3) continue
      if (kind === 'power' && this.rand() < (st.gens - 2) * 0.05) continue
      if (this.rand() > 0.45 + st.wear) continue
      return { kind, target: n.id, seg: -1 }
    }
    return null
  }
  /** Chooses a random incident that is large enough to matter. */
  private choose(minPeople = 40000): Omit<PlannedIncident, 'at' | 'id'> | null {
    let best: Omit<PlannedIncident, 'at' | 'id'> | null = null
    for (let i = 0; i < 6; i++) { const p = this.pick(); if (!p) continue; const impact = this.impact(p.kind, p.target, p.seg); if (!best || impact.people > best.impact.people) best = { ...p, r: this.rand(), impact }; if (impact.people >= minPeople) break }
    return best
  }
  make(p: PlannedIncident, bg: boolean): Incident {
    const def = KINDS[p.kind], n = this.w.node(p.target), cable = this.w.cable(p.target), C = this.data.countries
    const cause = def.causes[Math.floor(p.r * def.causes.length)], top = p.impact.by[0]
    let lat: number, lon: number, place: string
    if (cable) {
      const g = cable.segs[Math.max(0, p.seg)], k = Math.floor((0.25 + p.r * 0.5) * (g.p.length / 2 - 1)) * 2
      lat = g.p[k] / 100; lon = g.p[k + 1] / 100; place = `${this.w.sites[g.a].name} – ${this.w.sites[g.b].name}`
    } else { lat = n!.lat; lon = n!.lon; place = n!.city }
    let tail = 'но почти никто не заметил'
    if (top) {
      const c = C[top[0]], sh = top[1] / Math.max(1, this.demand[top[0]]), where = inCountry(c.cc, c.name)
      const what = sh > 0.3 ? 'почти нет интернета' : p.kind === 'dns' ? 'не открываются сайты' : p.kind === 'cert' ? 'сайты пугают предупреждением' : p.kind === 'viral' || p.kind === 'overload' ? 'всё тормозит' : cable || n?.t === 'land' || sh > 0.06 ? 'медленный интернет' : 'часть сайтов не открывается'
      tail = where.startsWith('(') ? `${what} ${where}` : `${where} ${what}`
    }
    const title = cable ? `${{ anchor: 'Обрыв кабеля', quake: 'Землетрясение порвало кабель', overload: 'Перегружен кабель' }[p.kind as string] ?? def.name} ${cable.name}` : `${def.name}: ${n!.name}`
    return { id: p.id, kind: p.kind, target: p.target, seg: p.seg, at: p.at, title, cause, text: `${cause}, ${tail}`, place, lat, lon, impact: p.impact, progress: 0, mode: 'wait', method: '', boost: 1, bypass: false, autoS: def.auto, fixS: def.fix, played: 0, log: [{ t: p.at, text: `${cause}. ${def.steps[0]}` }], bg }
  }
  spawn(p: PlannedIncident, bg = false, manual = false): Incident {
    const inc = this.make(p, bg); inc.manual = manual; this.s.incidents.push(inc)
    const st = this.s.stats
    { st.total++; st.byKind[p.kind] = (st.byKind[p.kind] ?? 0) + 1; st.bestGap = Math.max(st.bestGap, p.at - st.lastBad); st.lastBad = p.at; this.dayStat(p.at).n++ }
    if (!st.biggest || inc.impact.people > st.biggest.people) st.biggest = { title: inc.title, people: inc.impact.people, at: inc.at }
    this.s.journal.push({ i: inc.id, t: inc.target, k: inc.kind, a: inc.at, b: 0, w: 1, eff: 0, ws: inc.impact.people / Math.max(1, this.totalDemand), c: inc.impact.by.slice(0, 60).map(([c, n]) => [c, round4(n / Math.max(1, this.demand[c]))]), p: inc.impact.people, n: inc.title })
    this.addNews('bad', `${inc.title}. ${inc.text}.`, undefined, inc.id, p.at)
    if (this.w.cable(p.target)) this.setCable(p.target, { wear: Math.min(1, this.cs(p.target).wear + 0.1) }); else this.setNode(p.target, { wear: Math.min(1, this.ns(p.target).wear + 0.08) })
    this.dirty = true; this.recount(); this.curves.set(inc.id, [])
    this.emit({ e: 'spawn', inc }); return inc
  }
  trigger(kind: IncidentKind, target?: string, seg = -1): Incident | null {
    let p: { kind: IncidentKind; target: string; seg: number } | null = null
    if (target) { if (this.incidentAt(target)) { this.emit({ e: 'toast', text: 'Здесь уже идёт авария', tone: 'info' }); return null } const c = this.w.cable(target); p = { kind, target, seg: c ? (seg >= 0 ? seg : Math.floor(this.rand() * c.segs.length)) : -1 } }
    else { let best = 0; for (let i = 0; i < 8; i++) { const q = this.pick(kind); if (!q) continue; const im = this.impact(q.kind, q.target, q.seg).people; if (im > best || !p) { best = im; p = q } } }
    if (!p) return null
    return this.spawn({ ...p, id: this.newId(), at: this.s.time, r: this.rand(), impact: this.impact(p.kind, p.target, p.seg) }, false, true)
  }
  private newId() { return `i${this.s.nextId++}` }

  methods(i: Incident): Method[] { return KINDS[i.kind].methods }
  fix(id: string, method?: string) {
    const i = this.s.incidents.find(x => x.id === id); if (!i || i.mode === 'fix') return
    const m = KINDS[i.kind].methods.find(x => x.id === method) ?? KINDS[i.kind].methods[0]
    i.mode = 'fix'; i.method = m.id; i.byPlayer = true; i.log.push({ t: this.s.time, text: `Ремонт начат: ${m.name.toLowerCase()}` })
    this.s.stats.spent += 0.4 + i.impact.servers / 40000; this.emit({ e: 'fixing', id })
  }
  boostFix(id: string) { const i = this.s.incidents.find(x => x.id === id); if (!i) return; if (i.mode !== 'fix') this.fix(id); if (i.boost < 8) { i.boost *= 2; i.log.push({ t: this.s.time, text: 'Отправили подкрепление' }) } }
  bypass(target: string) {
    const i = this.incidentAt(target)
    if (!i) { const c = this.w.cable(target), on = !(c ? this.cs(target).bypass : this.ns(target).bypass); if (c) this.setCable(target, { bypass: on }); else this.setNode(target, { bypass: on }); this.emit({ e: 'toast', text: on ? 'Трафик идёт в обход этого объекта' : 'Обход снят, трафик снова идёт здесь', tone: 'info' }); return }
    if (i.bypass) return
    i.bypass = true; i.log.push({ t: this.s.time, text: 'Трафик пустили в обход' }); this.dirty = true; this.recount(); this.emit({ e: 'toast', text: 'Часть людей снова в сети через соседей', tone: 'ok' })
  }
  private durMs(i: Incident, bg: boolean): number {
    if (i.mode === 'fix') { const m = KINDS[i.kind].methods.find(x => x.id === i.method); return i.fixS * (m?.dur ?? 1) / i.boost * 1000 * (bg ? BG_FIX : this.s.speed || 1) }
    return i.autoS ? i.autoS * 1000 * (bg ? BG_AUTO : this.s.speed || 1) * (this.s.scenario ? 1.6 : 1) : Infinity
  }
  private resolve(i: Incident) {
    const s = this.s, st = s.stats, now = s.time, def = KINDS[i.kind]
    s.incidents = s.incidents.filter(x => x !== i); i.endAt = now
    const took = now - i.at, fixPart = i.byPlayer ? i.played / Math.max(1, i.autoS) : 9
    const stars = !i.byPlayer ? 1 : fixPart < 0.3 ? 3 : fixPart < 0.7 ? 2 : 1
    i.log.push({ t: now, text: def.steps[2] }); if (!i.byPlayer) i.log.splice(-1, 0, { t: now, text: 'Дежурная команда справилась сама' })
    const m = def.methods.find(x => x.id === i.method)
    const item: HistoryItem = { id: i.id, kind: i.kind, target: i.target, title: i.title, cause: i.text, place: i.place, at: i.at, end: now, people: i.impact.people, devices: i.impact.devices, servers: i.impact.servers, countries: i.impact.by.slice(0, 12), stars, byPlayer: !!i.byPlayer, method: m?.name ?? 'Дежурная команда', lat: i.lat, lon: i.lon, bg: i.bg, log: i.log, curve: this.curves.get(i.id) ?? [] }
    this.curves.delete(i.id)
    s.history.push(item); if (s.history.length > 150) s.history.shift()
    const isCable = !!this.w.cable(i.target)
    if (m) { if (isCable) this.setCable(i.target, { wear: clamp(this.cs(i.target).wear + m.wear, 0.02, 1) }); else this.setNode(i.target, { wear: clamp(this.ns(i.target).wear + m.wear, 0.02, 1), ...(m.id === 'patch' ? { sw: Math.min(SW.length - 1, this.ns(i.target).sw + 1), swPrev: this.ns(i.target).sw } : {}) }) }
    const je = s.journal.find(e => e.i === i.id); if (je) je.b = now
    {
      if (i.byPlayer) { st.fixed++; this.dayStat(now).fixed++; if (stars === 3) st.stars3++; if (!st.fastest || took < st.fastest) st.fastest = took } else st.auto++
      st.regained += i.impact.people; s.trust = clamp(s.trust + (i.byPlayer ? stars * 0.7 : 0.1) + (m?.trust ?? 0), 0, 100)
      this.addNews('good', `${this.name(i.target)}: всё работает. ${i.impact.people > 0 ? `Связь вернули: ${big(i.impact.people)} чел.` : ''}`, undefined, i.id)
      if (i.byPlayer && this.rand() < 0.7) this.addNews('user', THANKS[Math.floor(this.rand() * THANKS.length)], NICKS[Math.floor(this.rand() * NICKS.length)])
    }
    this.dirty = true; this.recount(); this.emit({ e: 'resolved', item })
  }

  // ------------------------------------------------------------------ time
  dayStat(t: number) {
    const d = Math.floor(t / DAY), a = this.s.stats.days
    let x = a.length && a[a.length - 1].d === d ? a[a.length - 1] : a.find(y => y.d === d)
    if (!x) { x = { d, n: 0, fixed: 0, lost: 0, demand: 0, peak: 0 }; a.push(x); if (a.length > 120) a.shift() }
    return x
  }
  private integrate(dt: number) {
    this.recount()
    const st = this.s.stats, min = dt / 60000, on = this.online
    st.demandMin += this.totalDemand * min; st.servedMin += on * min; st.maxOnline = Math.max(st.maxOnline, on)
    const d = this.dayStat(this.s.time); d.lost += this.totalOffline * min; d.demand += this.totalDemand * min; d.peak = Math.max(d.peak, this.totalOffline)
    const f = this.totalOffline / Math.max(1, this.totalDemand), h = dt / 3600000
    this.s.trust = clamp(this.s.trust + (f < 0.001 ? 0.25 * h * (1 - this.s.trust / 101) : -Math.min(2.2, f * 40) * h * 0.5), 0, 100)
    st.earned += on * min * 2.1e-9; st.spent += h * 0.02
    for (const e of this.s.journal) if (!e.b) { const i = e.m ? null : this.s.incidents.find(x => x.id === e.i); e.eff += dt * (i ? Sim.severity(i) : 1) }
  }
  /** Moves the world to `target`, stopping exactly at every repair completion, planned incident and button press. */
  private run(target: number, bg: boolean, actions: NativeAction[] = [], generate = false, planned?: PlannedIncident[]) {
    const s = this.s, maxStep = bg ? 600000 : 900000
    let ai = 0, genAt = generate ? s.time + this.gapBg() : Infinity
    while (s.time < target) {
      let next = Math.min(target, s.time + maxStep - (bg ? s.time % maxStep : 0))
      for (const i of s.incidents) next = Math.min(next, s.time + (1 - i.progress) * this.durMs(i, bg))
      if (bg && s.queue.length) next = Math.min(next, Math.max(s.time, s.queue[0].at))
      if (ai < actions.length) next = Math.min(next, Math.max(s.time, actions[ai].at))
      next = Math.min(next, genAt)
      const dt = next - s.time
      if (dt > 0) {
        this.integrate(dt)
        for (const i of s.incidents) { const p = i.progress; i.progress = Math.min(1, p + dt / this.durMs(i, bg)); i.played += dt / 1000 / (bg ? BG_AUTO : s.speed || 1); if (p < 0.5 && i.progress >= 0.5) i.log.push({ t: next, text: KINDS[i.kind].steps[1] }) }
        s.time = next; if (bg) this.recordBg()
      }
      for (const i of [...s.incidents]) if (i.progress >= 1 - 1e-9) this.resolve(i)
      while (bg && s.queue.length && s.queue[0].at <= s.time) this.spawn(s.queue.shift()!, true)
      while (ai < actions.length && actions[ai].at <= s.time) { const a = actions[ai++]; const i = s.incidents.find(x => x.id === a.id); if (i) this.fix(a.id) }
      if (s.time >= genAt) { const c = this.choose(120000); if (c) { const p = { ...c, id: this.newId(), at: s.time }; planned!.push(p); this.spawn(p, true) } genAt = s.time + this.gapBg() }
    }
    this.recount()
  }
  private gapBg() { const m = FREQ[this.s.freq].bgH * 3600000; return m === Infinity ? Infinity : Math.max(12 * 60000, -Math.log(1 - this.rand() * 0.98) * m) }

  /** One frame of an open game: `real` milliseconds of the player's time. */
  tick(real: number) {
    const s = this.s; if (s.speed <= 0) { this.refreshNet(real, true); return }
    const sec = real / 1000
    if (s.freq !== 'off' && !s.scenario) { s.nextIn -= sec; if (s.nextIn <= 0) { const c = this.choose(); if (c) this.spawn({ ...c, id: this.newId(), at: s.time }); s.nextIn = FREQ[s.freq].fg * (0.45 + this.rand() * 1.1) } }
    this.run(s.time + real * s.speed, false)
    for (const [k, v] of this.restarting) if (v - sec <= 0) this.restarting.delete(k); else this.restarting.set(k, v - sec)
    this.ruleClock += sec; if (this.ruleClock > 1.5) { this.ruleClock = 0; this.applyRules(); this.checkAchievements() }
    this.cascade(sec)
    this.chatClock += sec; if (this.chatClock > 7) { this.chatClock = 0; this.chatter() }
    this.sampleClock += sec; if (this.sampleClock >= 0.5) { this.sampleClock = 0; this.sample(); this.record() }
    if (s.scenario && !s.scenario.done) this.tickScenario(sec)
    this.refreshNet(real, false); this.prune()
  }
  private sample() {
    const r = this.net.last; let l = 0, p = 0
    if (r) this.data.countries.forEach((_, i) => { l += r.latency[i] * this.demand[i]; p += this.demand[i] })
    this.samples.push({ t: this.s.time, online: this.online, offline: this.totalOffline, tbps: r ? r.total * (this.online / Math.max(1, this.totalDemand)) : 0, lat: p ? l / p : 0 }); if (this.samples.length > 240) this.samples.shift()
    for (const i of this.s.incidents) { const c = this.curves.get(i.id) ?? []; c.push(Math.round((1 - Sim.severity(i)) * 1000) / 1000); if (c.length > 160) for (let k = 1; k < c.length; k++) c.splice(k, 1); this.curves.set(i.id, c) }
  }
  private prune() { if (this.s.time - this.lastPrune < 6 * 3600000) return; this.lastPrune = this.s.time; this.journal.compact(); for (const id of this.curves.keys()) if (!this.s.incidents.some(i => i.id === id)) this.curves.delete(id) }
  private chatter() {
    const bad = this.s.incidents.filter(i => i.impact.people > 0)
    if (bad.length) { const i = bad[Math.floor(this.rand() * bad.length)], l = COMPLAINTS[i.kind]; this.addNews('user', l[Math.floor(this.rand() * l.length)].replace('{o}', this.name(i.target)).replace('{p}', i.impact.by[0] ? inCountry(this.data.countries[i.impact.by[0][0]].cc, this.data.countries[i.impact.by[0][0]].name) : 'у нас'), NICKS[Math.floor(this.rand() * NICKS.length)], i.id) }
    else if (this.rand() < 0.16) this.addNews('user', SMALLTALK[Math.floor(this.rand() * SMALLTALK.length)], NICKS[Math.floor(this.rand() * NICKS.length)])
    const ev = this.s.worldEvents ? currentEvent(this.s.time) : null; if (ev && !this.s.news.some(n => n.kind === 'info' && n.text.startsWith(ev.name) && this.s.time - n.t < 6 * 3600000)) this.addNews('info', `${ev.name}: людей в сети заметно больше обычного.`)
  }

  // ------------------------------------------------------------------ network
  private refreshNet(real: number, paused: boolean) {
    this.netAt += real
    if (!(this.dirty && this.netAt > 250) && !(this.netAt > (paused ? 1e9 : 2500))) return
    this.updateNet()
  }
  updateNet(): NetResult {
    this.netAt = 0; this.dirty = false
    const w = this.w, E = w.edges.length, last = this.net.last
    const down = (this.edgeDown = new Uint8Array(E)), cap = new Float32Array(E).fill(1), cost = new Float32Array(E).fill(1)
    for (const id in this.s.cables) { const ci = w.cableIdx.get(id); if (ci === undefined) continue; const c = this.cs(id); for (const e of w.cableEdges[ci]) { if (!c.on) down[e] = 1; cap[e] = 1 + c.boost * 0.6; cost[e] = c.bypass ? 6 : c.prio > 0 ? 0.55 : c.prio < 0 ? 2 : 1 } }
    for (const id in this.s.nodes) { const n = w.node(id); if (!n) continue; const st = this.ns(id); if (st.links || st.bypass || st.prio) for (const e of w.adj[n.s]) { if (w.edges[e].kind === 'land') cap[e] *= 1 + st.links * 0.15; if (st.bypass) cost[e] *= 2; if (st.prio) cost[e] *= st.prio > 0 ? 0.7 : 1.5 } if (!st.on && n.t === 'land') for (const e of this.landingEdges(n)) down[e] = 1 }
    const alive = new Float32Array(w.nodes.length).fill(1)
    for (const id in this.s.nodes) { const k = w.nodeIdx.get(id); if (k !== undefined) { const st = this.ns(id); alive[k] = !st.on ? 0 : (1 - this.cutShare(id)) * (st.maint ? 0.1 : 1 + st.boost * 0.3 + st.racks * 0.1); if (!st.on && w.nodes[k].t === 'net') w.edges.forEach((e, x) => { if (e.kind === 'land') { const c = this.data.countries[w.siteCountry[e.a]]; if (c && (w.nodes[k].reg?.[c.cont] ?? 0) >= 0.2) cost[x] *= 1.5 } }) } }
    for (const id in this.s.offs) if (id.startsWith('c:')) { const c = this.data.countries.findIndex(x => 'c:' + x.cc === id); w.edges.forEach((e, x) => { if ((w.siteCountry[e.a] === c || w.siteCountry[e.b] === c)) down[x] = 1 }) }
    for (const i of this.s.incidents) {
      const sev = Sim.severity(i), n = w.node(i.target)
      if (!n) { if (i.kind !== 'overload' && i.progress < 0.97) for (const e of this.segCut(i.target, i.seg)) down[e] = 1; continue }
      alive[w.nodeIdx.get(n.id)!] *= 1 - KINDS[i.kind].k * sev
      if (n.t === 'land' && sev > 0.3) for (const e of this.landingEdges(n)) down[e] = 1
      if (n.t === 'net' && sev > 0.2) w.edges.forEach((e, k) => { if (e.kind === 'land') { const c = this.data.countries[w.siteCountry[e.a]]; if (c && (n.reg?.[c.cont] ?? 0) >= 0.2) cost[k] *= 1.35 } })
    }
    const rule = this.s.rules.find(r => r.on && r.metric === 'load' && r.action === 'reroute')
    if (rule && last) for (let e = 0; e < E; e++) if (last.load[e] * 100 > rule.value) cost[e] *= 1.7
    const inp: NetInput = { time: this.s.time, mul: this.s.load, edgeDown: down, edgeCap: cap, edgeCost: cost, hubPower: this.net.basePower(i => alive[i]) }
    const res = this.net.compute(inp), over: string[] = []
    w.cables.forEach((c, ci) => { if (w.cableEdges[ci].some(e => res.load[e] > 1.12)) over.push(c.id) })
    if (Object.keys(this.s.offs).length || this.s.load > 1.2) for (const n of w.nodes) if ((n.t === 'cloud' || n.t === 'dc') && this.view(n.id).cpu > 0.97) over.push(n.id)
    this.overloaded = over; return res
  }
  overloaded: string[] = []
  /** Too much traffic on the survivors turns into ordinary incidents of their own. */
  private cascade(sec: number) {
    this.cascadeWait -= sec; if (this.cascadeWait > 0 || this.s.freq === 'off' && !this.s.scenario || this.s.incidents.length > 6 || !this.overloaded.length) return
    this.cascadeWait = Object.keys(this.s.offs).length ? 9 : 45
    const t = this.overloaded[Math.floor(this.rand() * this.overloaded.length)]; if (this.incidentAt(t) || !this.isOn(t) || this.rand() > 0.6) return
    const seg = this.w.cable(t) ? Math.max(0, this.w.cable(t)!.segs.findIndex((_, k) => (this.net.last?.load[this.w.cableEdges[this.w.cableIdx.get(t)!][k]] ?? 0) > 1.12)) : -1
    this.spawn({ id: this.newId(), at: this.s.time, kind: 'overload', target: t, seg, r: 0, impact: this.impact('overload', t, seg) })
  }
  edgeCut(e: number) { return !!this.edgeDown?.[e] }

  // ------------------------------------------------------------------ closing and reopening the game
  /** Fixes the future: chooses every incident for the next two weeks. The same list feeds the notifications and the world on return. */
  plan(realNow: number): PlannedIncident[] {
    const fork = new ForkSim(this, structuredClone({ ...this.s, queue: [], news: [], history: [], journal: [], old: {} }))
    const planned = fork.planTo(this.s.time + PLAN_DAYS * DAY)
    this.s.queue = planned; this.s.savedAt = realNow; this.s.nextId = fork.s.nextId + 1; this.s.planId = `${realNow.toString(36)}-${this.s.nextId}`
    this.rand(); return planned
  }
  /** Replays the time the game was closed at normal speed, with the buttons pressed in notifications. */
  resume(realNow: number, actions: NativeAction[]) {
    const s = this.s; if (!s.savedAt) return { from: s.time, items: [] as HistoryItem[], spawned: 0 }
    const from = s.time, shift = s.time - s.savedAt, target = Math.max(from, realNow + shift), mark = s.history.length ? s.history[s.history.length - 1].id : '', total = s.stats.total
    const a = actions.map(x => ({ id: x.id, at: Math.max(from, x.at + shift) })).filter(x => x.at <= target).sort((x, y) => x.at - y.at)
    this.bgNetStep = Math.max(3600000, (target - from) / 24); this.bgRecStep = target - from > 1.5 * DAY ? 3600000 : 0; this.recNext = 0; this.netEvery = 0; const speed = s.speed; s.speed = 1; this.run(target, true, a); s.speed = speed
    const cut = s.history.findIndex(h => h.id === mark)
    s.queue = []; s.savedAt = 0; this.updateNet(); this.checkAchievements()
    return { from, items: s.history.slice(cut + 1), spawned: s.stats.total - total }
  }
  planTo(t: number) { const out: PlannedIncident[] = []; this.run(t, true, [], true, out); return out }

  // ------------------------------------------------------------------ player commands on objects
  repair(id: string) {
    const inc = this.incidentAt(id); if (inc) { this.fix(inc.id); return }
    if (this.w.cable(id)) this.setCable(id, { wear: 0.02 }); else this.setNode(id, { wear: 0.02 })
    this.s.stats.spent += 0.1; this.emit({ e: 'toast', text: 'Профилактика готова: объект как новый', tone: 'ok' })
  }
  restart(id: string) {
    const inc = this.incidentAt(id); this.restarting.set(id, 5)
    if (inc) { this.fix(inc.id, KINDS[inc.kind].methods.some(m => m.id === 'remote') ? 'remote' : undefined); return }
    if (!this.w.cable(id)) this.setNode(id, { wear: Math.max(0.02, this.ns(id).wear - 0.05) })
    this.emit({ e: 'toast', text: 'Перезапускаем, это займёт пару секунд', tone: 'info' })
  }
  level(id: string, key: 'boost' | 'shield' | 'cool') {
    const c = this.w.cable(id), cur = c ? (key === 'cool' ? 0 : this.cs(id)[key]) : this.ns(id)[key]
    if (cur >= 3) { this.emit({ e: 'toast', text: 'Уже на максимуме', tone: 'info' }); return }
    if (c) { if (key !== 'cool') this.setCable(id, { [key]: cur + 1 }) } else this.setNode(id, { [key]: cur + 1 })
    this.s.stats.spent += key === 'boost' ? 25 : 6
    this.emit({ e: 'toast', text: { boost: 'Мощность выросла', shield: 'Защита стала крепче', cool: 'Стало прохладнее' }[key] + `: уровень ${cur + 1} из 3`, tone: 'ok' })
  }
  software(id: string, dir: 1 | -1) {
    const n = this.ns(id); if (dir > 0 && n.sw >= SW.length - 1) { this.emit({ e: 'toast', text: 'Уже самая новая версия', tone: 'info' }); return }
    if (dir < 0 && n.swPrev < 0) { this.emit({ e: 'toast', text: 'Откатывать пока нечего', tone: 'info' }); return }
    if (dir > 0) { this.setNode(id, { sw: n.sw + 1, swPrev: n.sw }); if (this.rand() < 0.08 && !n.maint && !this.incidentAt(id) && KINDS.update.targets.includes(this.w.node(id)!.t)) { this.trigger('update', id); return } this.emit({ e: 'toast', text: `Установлена версия ${SW[n.sw + 1]}`, tone: 'ok' }) }
    else { this.setNode(id, { sw: n.swPrev, swPrev: -1 }); this.emit({ e: 'toast', text: `Вернули версию ${SW[n.swPrev]}`, tone: 'ok' }); const i = this.incidentAt(id); if (i?.kind === 'update') this.fix(i.id, 'rollback') }
  }
  adjust(id: string, key: 'redun' | 'staff' | 'gens' | 'racks' | 'links' | 'prio', d: number) {
    if (this.w.cable(id)) { if (key === 'prio') this.setCable(id, { prio: clamp(this.cs(id).prio + d, -1, 1) }); return }
    const n = this.ns(id), lim = { redun: [1, 4], staff: [1, 400], gens: [0, 16], racks: [0, 20], links: [0, 10], prio: [-1, 1] }[key]
    this.setNode(id, { [key]: clamp(n[key] + d, lim[0], lim[1]) }); if (d > 0) this.s.stats.spent += 1
  }
  maintain(id: string) {
    const on = !this.ns(id).maint; this.setNode(id, { maint: on, ...(on ? { wear: 0.02 } : {}) })
    this.emit({ e: 'toast', text: on ? 'Режим обслуживания: людей переводят на соседей' : 'Обслуживание закончено, узел снова в работе', tone: 'info' })
  }
  bulk(action: 'cool' | 'shield' | 'boost' | 'repair' | 'update', filter: string) {
    let n = 0
    for (const x of this.w.nodes) if (filter === 'all' || x.t === filter || x.p === filter || x.cc === filter) {
      const st = this.ns(x.id); n++
      if (action === 'repair') this.s.nodes[x.id] = { ...this.s.nodes[x.id], wear: 0.02 }
      else if (action === 'update') this.s.nodes[x.id] = { ...this.s.nodes[x.id], sw: Math.min(SW.length - 1, st.sw + 1), swPrev: st.sw }
      else this.s.nodes[x.id] = { ...this.s.nodes[x.id], [action]: Math.min(3, st[action] + 1) }
    }
    this.dirty = true; this.s.stats.spent += n * 0.8; this.emit({ e: 'toast', text: `Готово: объектов обработано ${int(n)}`, tone: 'ok' })
  }
  setRule(r: Rule) { const k = this.s.rules.findIndex(x => x.id === r.id); if (k < 0) this.s.rules.push(r); else this.s.rules[k] = r; this.dirty = true }
  delRule(id: string) { this.s.rules = this.s.rules.filter(r => r.id !== id); this.dirty = true }
  private applyRules() {
    for (const r of this.s.rules) {
      if (!r.on) continue; const hit = (v: number) => (r.op === '>' ? v > r.value : v < r.value); let n = 0
      if (r.metric === 'incident') { for (const i of this.s.incidents) if (i.mode === 'wait' && hit(i.impact.people / 1e6)) { this.fix(i.id); n++ } }
      else if (r.metric === 'offline') { if (hit((this.totalOffline / Math.max(1, this.totalDemand)) * 100)) for (const i of this.s.incidents) if (i.mode === 'wait') { this.fix(i.id); n++ } }
      else if (r.metric === 'load') {
        const l = this.net.last?.load; if (l) { const seen = new Set<number>(); l.forEach((v, e) => { const c = this.w.edges[e].cable; if (c >= 0 && hit(v * 100)) seen.add(c) }); if (r.action === 'reroute') n = seen.size ? 1 : 0; else if (r.action === 'boost') for (const c of seen) { const id = this.w.cables[c].id; if (this.cs(id).boost < 3) { this.setCable(id, { boost: this.cs(id).boost + 1 }); n++ } } }
      } else for (const x of this.w.nodes) {
        if (n >= 12) break; if (x.t === 'land' || x.t === 'net') continue
        const v = r.metric === 'temp' ? this.view(x.id).temp : this.ns(x.id).wear * 100; if (!hit(v)) continue; const st = this.ns(x.id)
        if (r.action === 'cool' && st.cool < 3) { this.setNode(x.id, { cool: st.cool + 1 }); n++ } else if (r.action === 'maintain' && st.wear > 0.03) { this.setNode(x.id, { wear: 0.02 }); n++ } else if (r.action === 'shield' && st.shield < 3) { this.setNode(x.id, { shield: st.shield + 1 }); n++ } else if (r.action === 'boost' && st.boost < 3) { this.setNode(x.id, { boost: st.boost + 1 }); n++ }
      }
      if (n) r.hits += n
    }
  }
  /** Live technical state of a node, derived from load, incidents and what the player has installed. */
  view(id: string) {
    const n = this.w.node(id)!, st = this.ns(id), inc = this.incidentAt(id), sev = inc ? Sim.severity(inc) : 0; let h = this.seedOf.get(id); if (h === undefined) { h = hash01(id + 'm'); this.seedOf.set(id, h) }
    const site = this.net.last?.siteLoad[n.s] ?? 0, tz = this.data.countries[this.w.siteCountry[n.s]], act = tz ? this.demand[this.w.siteCountry[n.s]] / Math.max(1, (tz.pop * tz.share) / 100) : 0.4
    const cut = this.cutShare(id), off = !st.on, k = off ? 0 : (((0.42 + act * 0.75 + h * 0.18) * this.s.load * (this.pressure[this.w.siteCountry[n.s]] ?? 1)) / (1 + st.boost * 0.35 + st.racks * 0.05)) / Math.max(0.15, 1 - cut * 0.7)
    const hot = inc?.kind === 'heat' || inc?.kind === 'fire' ? sev : 0, jam = inc?.kind === 'ddos' || inc?.kind === 'viral' ? sev : 0, dead = inc && !hot && !jam ? sev * KINDS[inc.kind].k : 0
    const cpu = off || st.maint ? 0.04 * +!off : clamp(k * 0.92 * (1 - dead) + jam * 0.4, 0, 1), net = off ? 0 : clamp((k * 0.8 + Math.min(0.2, site / 400)) / (1 + st.links * 0.1) * (1 - dead) + jam * 0.5, 0, 1)
    const store = clamp(0.35 + h * 0.45 - st.racks * 0.02 + (inc?.kind === 'disk' ? sev * 0.3 : 0), 0.05, 1)
    const temp = off ? 18 : 21 + cpu * 14 + st.wear * 4 - st.cool * 3.2 + hot * (inc?.kind === 'fire' ? 48 : 24)
    return { cpu, net, store, temp, cut, power: off ? 0 : inc?.kind === 'power' && sev > 0.4 ? 0 : 1, mw: +((n.srv * 0.00042 + 0.02) * (off ? 0.02 : 0.45 + cpu * 0.55)).toFixed(2), sev }
  }
  services() {
    const live = this.s.journal.filter(e => !e.b), sevOf = new Map(this.s.incidents.map(i => [i.id, Sim.severity(i)]))
    return SERVICES.map(v => {
      let lost = 0, best = 0, why = 'всё в порядке'
      for (const e of live) { const k = this.journal.weight(e, 's:' + v.id) * (sevOf.get(e.i) ?? 1); lost += k; if (k > best && k > 0.004) { best = k; const n = this.w.node(e.t)!; why = inService(v, n) ? 'сбой в своих дата-центрах' : n.t === 'dns' ? 'не отвечает DNS' : 'сбой у CDN' } }
      return { id: v.id, name: v.name, health: clamp(1 - lost, 0, 1), why }
    })
  }

  // ------------------------------------------------------------------ switching things off by hand
  isOn(id: string) { return id.startsWith('c:') ? !this.s.offs[id] : this.w.cable(id) ? this.cs(id).on : this.ns(id).on }
  /** Racks hold 40 servers, halls up to 120 racks. */
  layout(id: string) { const srv = this.w.node(id)!.srv, racks = Math.ceil(srv / 40), halls = Math.ceil(racks / 120); return { srv, racks, halls } }
  private cutServers(id: string): number {
    const cut = this.s.nodes[id]?.cut; if (!cut?.length) return 0
    const { srv } = this.layout(id), set = new Set(cut); let n = 0
    const size = (from: number, len: number) => Math.max(0, Math.min(srv, from + len) - from)
    for (const k of cut) { const [h, r, x] = k.split('.').map(Number); if (r === undefined) n += size(h * 4800, 4800); else if (set.has(`${h}`)) continue; else if (x === undefined) n += size(h * 4800 + r * 40, 40); else if (!set.has(`${h}.${r}`)) n++ }
    return n
  }
  cutShare(id: string) { return this.cutServers(id) / Math.max(1, this.w.node(id)?.srv ?? 1) }
  private offOf(id: string, w: number): ManualOff {
    const at = this.s.offs[id]?.at ?? this.s.time
    if (id.startsWith('c:')) { const c = this.data.countries.findIndex(x => 'c:' + x.cc === id); return { at, w: 1, servers: 0, by: [[c, 0.97]] } }
    const keep = this.offline; this.offline = new Float64Array(keep.length); const im = this.impact('off', id, -1); this.offline = keep
    const n = this.w.node(id); return { at, w, servers: n ? Math.round(n.srv * w) : im.servers, by: im.by.map(([c, p]) => [c, round4((p / Math.max(1, this.demand[c])) * w)]) }
  }
  private recomputeOffs() {
    const C = this.data.countries.length, o = new Float64Array(C), lostServe = new Float64Array(C)
    for (const id in this.s.offs) { const x = this.s.offs[id]; for (const [c, v] of x.by) o[c] = Math.min(0.97, o[c] + v); const sv = this.w.serve.get(this.w.nodeIdx.get(id) ?? -1); if (sv) for (let c = 0; c < C; c++) lostServe[c] += sv[c] * x.w }
    this.offShare = o; for (let c = 0; c < C; c++) this.pressure[c] = 1 / (1 - Math.min(0.6, lostServe[c] * 0.9)); this.recount()
  }
  private track(id: string, w: number, title: string) {
    const s = this.s, open = s.journal.find(e => e.m && !e.b && e.t === id); if (open) { if (open.w === w) return; open.b = s.time; if (open.b === open.a) s.journal.splice(s.journal.indexOf(open), 1) }
    if (w <= 0) { delete s.offs[id]; return }
    const off = this.offOf(id, w); s.offs[id] = off; let ppl = 0; for (const [c, v] of off.by) ppl += v * this.demand[c]
    s.journal.push({ i: `m${s.nextId++}`, t: id, k: 'off', a: s.time, b: 0, w, m: 1, eff: 0, ws: ppl / Math.max(1, this.totalDemand), c: off.by.slice(0, 60), p: Math.round(ppl), n: title })
  }
  private applySwitch(id: string) {
    const c = id.startsWith('c:') ? this.data.countries.find(x => 'c:' + x.cc === id) : null
    if (c) return
    const on = this.isOn(id), part = this.w.cable(id) ? 0 : this.cutShare(id), nm = this.name(id)
    this.track(id, on ? part : 1, on ? `Выключена часть: ${nm}` : `Выключено вручную: ${nm}`)
  }
  /** What will happen if these objects are switched off: people and devices that lose service, on top of current outages. */
  forecast(ids: string[]) {
    const C = this.data.countries, add = new Float64Array(C.length); let servers = 0
    for (const id of ids) { if (!this.isOn(id)) continue; const o = this.offOf(id, 1 - (this.w.node(id) ? this.cutShare(id) : 0)); servers += o.servers; for (const [c, v] of o.by) add[c] += v }
    let people = 0, devices = 0; for (let c = 0; c < C.length; c++) { const p = Math.max(0, Math.min(this.demand[c] * 0.97 - this.offline[c], add[c] * this.demand[c])); people += p; devices += p * C[c].dev }
    return { people: Math.round(people), devices: Math.round(devices), servers }
  }
  groupIds(g: string): string[] {
    if (g.startsWith('c:')) { const cc = g.slice(2); return [...this.w.nodes.filter(n => n.cc === cc && n.t !== 'sat').map(n => n.id), g] }
    if (g.startsWith('p:')) { const p = g.slice(2); return this.w.nodes.filter(n => groupOf(n) === p).map(n => n.id) }
    if (g === 'cables') return this.w.cables.map(c => c.id)
    return [g]
  }
  switchObjects(ids: string[], on: boolean, label: string) {
    const prev: Record<string, { on: boolean; cut?: string[] } | null> = {}; let n = 0
    for (const id of ids) {
      if (this.isOn(id) === on && !(on && this.s.nodes[id]?.cut?.length)) continue
      prev[id] = { on: this.isOn(id), cut: this.s.nodes[id]?.cut }; n++
      if (id.startsWith('c:')) this.track(id, on ? 0 : 1, `Страна отключена вручную: ${this.data.countries.find(c => 'c:' + c.cc === id)?.name}`)
      else { if (this.w.cable(id)) this.setCable(id, { on }); else this.setNode(id, on ? { on, cut: undefined } : { on }); this.applySwitch(id) }
    }
    if (n) this.afterSwitch(prev, label); return n
  }
  /** Switches a hall ("3"), a rack ("3.17") or one server ("3.17.5"). */
  switchPart(id: string, key: string, on: boolean, label: string) {
    const st = this.ns(id), prev = { [id]: { on: st.on, cut: st.cut } }; let cut = new Set(st.cut ?? []); const bits = key.split('.').map(Number)
    if (!on) { for (const k of [...cut]) if (k.startsWith(key + '.')) cut.delete(k); cut.add(key) }
    else {
      for (const k of [...cut]) if (k === key || k.startsWith(key + '.')) cut.delete(k)
      // switching a part back on inside something larger that is off: split the larger part first
      const { racks, srv } = this.layout(id), split = (parent: string, n: number) => { if (cut.has(parent)) { cut.delete(parent); for (let i = 0; i < n; i++) cut.add(`${parent}.${i}`) } }
      if (bits.length > 1) split(`${bits[0]}`, Math.min(120, racks - bits[0] * 120))
      if (bits.length > 2) split(`${bits[0]}.${bits[1]}`, Math.min(40, srv - (bits[0] * 120 + bits[1]) * 40))
      cut.delete(key)
    }
    this.setNode(id, { cut: cut.size ? [...cut] : undefined }); this.applySwitch(id); this.afterSwitch(prev, label)
  }
  private afterSwitch(prev: Record<string, { on: boolean; cut?: string[] } | null>, label: string) { this.undoStack = { label, prev, at: this.s.time }; this.cascadeWait = Math.min(this.cascadeWait, 6); this.recomputeOffs(); this.updateNet(); this.emit({ e: 'switched', label }) }
  undo() {
    const u = this.undoStack; if (!u) return; this.undoStack = null
    for (const id in u.prev) { const p = u.prev[id]!; if (id.startsWith('c:')) this.track(id, p.on ? 0 : 1, `Страна отключена вручную: ${this.data.countries.find(c => 'c:' + c.cc === id)?.name}`); else { if (this.w.cable(id)) this.setCable(id, { on: p.on }); else this.setNode(id, { on: p.on, cut: p.cut }); this.applySwitch(id) } }
    this.recomputeOffs(); this.updateNet()
  }
  allOn() { return this.switchObjects(Object.keys(this.s.offs), true, 'Всё включено обратно') }

  // ------------------------------------------------------------------ recorded measurements
  private vals = new Float32Array(0)
  private record() {
    const w = this.w, r = this.net.last, C = this.data.countries, N = w.nodes.length, K = w.cables.length, M = this.metrics
    if (this.vals.length !== M.ids.length * 2) this.vals = new Float32Array(M.ids.length * 2)
    const v = this.vals, put = (id: string, a: number, b: number) => { const i = M.idx.get(id); if (i !== undefined) { v[i * 2] = clamp(a, 0, 255); v[i * 2 + 1] = clamp(b, 0, 255) } }
    for (let i = 0; i < N; i++) { const x = this.view(w.nodes[i].id); put(w.nodes[i].id, x.cpu * 200, x.temp * 2.5) }
    for (let i = 0; i < K; i++) { let l = 0, ms = 0; for (const e of w.cableEdges[i]) { l = Math.max(l, r?.load[e] ?? 0); ms += w.edges[e].km / 100 } put(w.cables[i].id, l * 100, w.cables[i].segs.length ? (ms / w.cables[i].segs.length) * (1 + Math.max(0, l - 0.8)) : 0) }
    let l = 0; C.forEach((c, i) => { const max = (c.pop * c.share) / 100; put('c:' + c.cc, ((this.demand[i] - this.offline[i]) / Math.max(1, max)) * 250, r?.latency[i] ?? 0); l += (r?.latency[i] ?? 0) * this.demand[i] })
    for (const x of this.services()) put('s:' + x.id, x.health * 250, 0)
    M.record(this.s.time, v, [this.online, this.totalOffline, (r?.total ?? 0) * (this.online / Math.max(1, this.totalDemand)), l / Math.max(1, this.totalDemand)])
  }
  protected recordBg() { if (this.s.time >= this.netEvery) { this.netEvery = this.s.time + this.bgNetStep; this.updateNet() } if (this.s.time >= this.recNext) { this.recNext = this.s.time + this.bgRecStep; this.record() } }
  private bgNetStep = 3600000; private bgRecStep = 0; private recNext = 0

  // ------------------------------------------------------------------ building
  rebuild() { this.w = new World(this.data, this.s.custom); this.net = new Network(this.w); this.journal = new Journal(this.s, this.w); for (const id of this.entityIds()) this.metrics.addId(id); this.recomputeOffs(); this.updateNet() }
  private addSite(name: string, cc: string, lat: number, lon: number) {
    const S = this.w.sites.concat(), near = S.map((s, i) => [km(s.lat, s.lon, lat, lon), i]).sort((a, b) => a[0] - b[0])
    if (near[0][0] < 40) return near[0][1]
    const idx = this.data.sites.length + this.s.custom.sites.length; this.s.custom.sites.push({ name, cc, lat, lon })
    for (const [d, i] of near.slice(0, 2)) if (d < 3000) this.s.custom.land.push([idx, i, Math.round(d)])
    return idx
  }
  buildDc(name: string, city: string, cc: string, lat: number, lon: number, servers: number) {
    const s = this.addSite(city, cc, lat, lon), id = `my:${this.s.nextId++}`, k = this.s.custom.nodes.filter(n => n.s === s).length + this.w.siteNodes[s]?.length || 0, r = 0.11 * Math.sqrt(k)
    this.s.custom.nodes.push({ id, t: 'dc', p: 'custom', code: city, name, city, cc, s, lat, lon, dx: r * Math.cos(k * 2.4), dy: r * Math.sin(k * 2.4), srv: servers, custom: true })
    this.done(id, servers / 900, `Открыт новый дата-центр «${name}». ${inCountryCap(cc, this.data.countries.find(c => c.cc === cc)?.name ?? '')} интернет станет быстрее.`)
  }
  buildCable(name: string, a: { id?: string; s: number }, b: { id?: string; s: number }, pts: number[], length: number) {
    const id = `cable:my-${this.s.nextId++}`
    this.s.custom.cables.push({ id, name, year: new Date(this.s.time).getUTCFullYear(), km: length, cap: 400, owner: 'Вы', routed: length, segs: [{ a: a.s, b: b.s, km: length, p: pts }], lands: [a.id, b.id].filter(Boolean) as string[], custom: true })
    this.done(id, length * 0.03, `Проложен новый кабель «${name}»: ${int(length)} км.`)
  }
  buildSats(name: string) { const id = `sat:${this.s.nextId++}`; this.s.custom.sats.push({ id, name, at: this.s.time, n: 60 }); this.done(id, 95, `На орбиту вышли 60 спутников «${name}». Удалённые места теперь лучше защищены от обрывов.`) }
  private done(id: string, cost: number, text: string) { this.s.stats.built++; this.s.stats.spent += cost; this.s.trust = Math.min(100, this.s.trust + 1); this.rebuild(); this.addNews('good', text); this.emit({ e: 'built', id }); this.emit({ e: 'toast', text: 'Построено!', tone: 'ok' }) }
  removeCustom(id: string) {
    const c = this.s.custom; c.nodes = c.nodes.filter(n => n.id !== id); c.cables = c.cables.filter(n => n.id !== id); c.sats = c.sats.filter(n => n.id !== id)
    this.s.incidents = this.s.incidents.filter(i => i.target !== id); this.s.fav = this.s.fav.filter(f => f !== id); delete this.s.nodes[id]; delete this.s.cables[id]; delete this.s.offs[id]; this.s.journal = this.s.journal.filter(e => e.t !== id); this.rebuild()
  }

  // ------------------------------------------------------------------ goals
  private checkAchievements() { if (!this.s.sandbox && !this.s.scenario?.done) return; for (const a of ACHIEVEMENTS) if (!this.s.ach[a.id] && a.check(this)) { this.s.ach[a.id] = this.s.time; this.emit({ e: 'ach', id: a.id }) } }
  startScenario(id: string) {
    const d = SCENARIOS.find(x => x.id === id)!; this.s.scenario = { id, step: 0, startReal: 0, left: d.limit, score: 0, peak: 0, fixed: 0, goal: 0 }
    d.setup(this); this.updateNet(); this.recount()
  }
  private tickScenario(sec: number) {
    const r = this.s.scenario!, d = SCENARIOS.find(x => x.id === r.id)!
    r.left -= sec; r.startReal += sec; r.peak = Math.max(r.peak, this.totalOffline); r.fixed = this.s.stats.fixed
    while (d.script[r.step] && d.script[r.step].at <= r.startReal) d.script[r.step++].run(this)
    r.goal = clamp(d.progress(this, r), 0, 1)
    const pending = r.step < d.script.length
    if (r.goal >= 1 && !pending) { r.done = 'win'; r.stars = d.stars(this, r) } else if (r.left <= 0 || d.fail?.(this, r)) { r.done = 'lose'; r.stars = 0 }
    if (r.done) { r.left = Math.max(0, r.left); this.emit({ e: 'scenario', result: r.done }) }
  }
  summaryLine(i: { impact: Impact }) { return `Серверов: ${big(i.impact.servers)} · Устройств: ${big(i.impact.devices)} · Людей: ${big(i.impact.people)}` }
  describeDuration(ms: number) { return duration(ms) }
}
/** A copy that shares the heavy immutable parts (graph, network) with the running game; used only for planning. */
class ForkSim extends Sim {
  constructor(src: Sim, state: GameState) { super(src.w.data, state, src); this.overloaded = src.overloaded.slice(); this.edgeDown = src.edgeDown }
  protected override recordBg() { /* planning leaves the recorded history and the live network alone */ }
  override updateNet() { return this.net.last! }
}
const round4 = (v: number) => Math.round(v * 1e4) / 1e4
export const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v))

