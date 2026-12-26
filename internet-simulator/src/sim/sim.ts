import { currentEvent, onlineDemand } from './demand'
import { big, duration, int } from './format'
import { km } from './geo'
import { KINDS, LONG, type Method } from './kinds'
import { CACHE, HOURS, LoadModel, localHour, MBPS_PER_USER, type NodeInput } from './load'
import { groupOf, inCountry, inCountryCap, SW } from './names'
import { Network, UP, type NetInput, type NetResult } from './net'
import { Voice } from './talk'
import { GUARD_K, GUARD_KM, MINE_MAX, PRESETS, room, SIZES, spot } from './mine'
import { bypassPlan, HOUR, hwAt, lossAt, MIN, nextMoment, repairEnd, repairStages } from './repair'
import { hash01, nextRand } from './rng'
import { DAY, inService, Journal, SERVICES } from './journal'
import { shiftWorld } from './clock'
import { ATK, ATTACKS, canAct, courseOf, DEFENCE_NAME, GROUPS, lasting, GUARD, isAttack, makeAtk, stageAt, STAGES, valueAt, dutyAct, guardPlan } from './attacks'
import { CH, Metrics } from './metrics'
import { AppModel, APPS } from './apps'
import { Sites } from './sites'
import { fnsOf } from '../data/apps'
import { ACHIEVEMENTS } from './achievements'
import { CONSTELLATIONS } from './sats'
import { SCENARIOS } from './scenarios'
import type { AttackKind, CableState, Cont, Defence, Frequency, Guard, GameState, HistoryItem, Preset, Impact, Incident, IncidentKind, Job, ManualOff, NativeAction, NetNode, NodeState, PlannedIncident, Rule, Stage, WorldData } from './types'
import { World } from './world'

export { DAY, SERVICES } from './journal'
/** Average pause between random incidents, hours. Most of them are small, see `choose`. */
export const FREQ: Record<Frequency, number> = { off: Infinity, rare: 20, real: 3.2, often: 0.9, chaos: 0.15 }
/** The same for attacks. */
export const ATK_FREQ: Record<Frequency, number> = { off: Infinity, rare: 80, real: 15, often: 3.5, chaos: 0.6 }
export const PLAN_DAYS = 14
const PLAN_MAX = 250

export type SimEvent =
  | { e: 'spawn'; inc: Incident } | { e: 'fixing'; id: string } | { e: 'stage'; id: string; text: string } | { e: 'back'; id: string; people: number } | { e: 'warn'; id: string; text: string } | { e: 'job'; id: string; text: string } | { e: 'resolved'; item: HistoryItem } | { e: 'ach'; id: string }
  | { e: 'toast'; text: string; tone?: 'ok' | 'info' | 'bad' } | { e: 'scenario'; result: 'win' | 'lose' } | { e: 'built'; id: string } | { e: 'switched'; label: string }

const NODE0: NodeState = { on: true, boost: 0, cool: 0, shield: 0, redun: 1, wear: 0, sw: 0, swPrev: -1, staff: 0, gens: 2, maint: false, racks: 0, links: 0, prio: 0, bypass: false }
const CABLE0: CableState = { on: true, boost: 0, shield: 0, prio: 0, bypass: false, wear: 0 }

export function newGame(seed: number, time: number, name: string, sandbox = true): GameState {
  return {
    v: 1, seed, rng: seed | 0, time, name, nodes: {}, cables: {}, custom: { nodes: [], cables: [], sites: [], land: [], sats: [] },
    incidents: [], jobs: [], offs: {}, journal: [], old: {}, load: 1, worldEvents: true, history: [], queue: [], nextId: 1, freq: sandbox ? 'real' : 'off', nextAt: sandbox ? time + 4000 : Infinity, nextAtk: sandbox ? time + 5 * HOUR : Infinity, planEnd: 0, skew: 0, trust: 82,
    stats: { since: time, total: 0, fixed: 0, auto: 0, stars3: 0, servedMin: 0, demandMin: 0, lastBad: time, bestGap: 0, biggest: null, byKind: {}, rep: {}, days: [], spent: 0, earned: 0, built: 0, fastest: 0, regained: 0, maxOnline: 0 },
    rules: [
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
  journal: Journal; metrics: Metrics; sites: Sites
  private undoStack: { label: string; prev: Prev; at: number } | null = null
  load: LoadModel; private hot = new Map<string, { since: number; warned: number }>(); private watched = 0
  totalDemand = 0; totalOffline = 0; totalOfflineDev = 0; serversDown = 0
  private dirty = true; private netAt = 0; edgeDown!: Uint8Array
  /** The news and the people. A plan of the future has none. */ readonly voice: Voice | null
  private ruleClock = 0; private lastPrune = 0; private loadAt = 0
  /** rolling samples for the live charts: online share, traffic, latency */
  samples: { t: number; online: number; offline: number; tbps: number; lat: number; load: number }[] = []; private sampleClock = 0

  constructor(protected data: WorldData, state: GameState, share?: Sim) {
    this.s = state
    this.w = share ? share.w : new World(data, state.custom); this.load = share ? share.load : new LoadModel(this.w); this.net = share ? share.net : this.newNet()
    this.journal = new Journal(state, this.w); this.metrics = share ? share.metrics : new Metrics(this.entityIds());
    this.demand = new Float64Array(data.countries.length); this.offline = new Float64Array(data.countries.length); this.retry = new Float64Array(data.countries.length)
    this.sites = new Sites(this, share ? share.sites.model : new AppModel(this.w)); this.voice = share ? null : new Voice(this); this.recomputeOffs()
  }
  private newNet() { const day = Date.UTC(2026, 2, 11); return new Network(this.w, HOURS.map(h => this.load.normalAll(day + h * HOUR).traffic.map(v => v * MBPS_PER_USER * 1e-6 * (1 - CACHE)))) }
  entityIds() { return [...new Set(this.w.nodes.map(n => 'p:' + groupOf(n))), ...this.w.nodes.map(n => n.id), ...this.w.cables.map(c => c.id), ...this.data.countries.map(c => 'c:' + c.cc), ...SERVICES.map(v => 's:' + v.id), ...APPS.map(a => 'a:' + a.id), ...APPS.map(a => 'h:' + a.id), 'm:world', ...this.data.countries.map(c => 'm:c:' + c.cc), ...APPS.map(a => 'm:a:' + a.id)] }
  // ------------------------------------------------------------------ helpers
  private base = new Map<string, NodeState>()
  private rand() { return nextRand(this.s) }
  emit(e: SimEvent) { if (this.events.length < 400) this.events.push(e) }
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
  /** Share of the hit people who are still without service, 0..1. */
  loss(i: Incident) { return lossAt(i, this.s.time) }
  hw(i: Incident) { return hwAt(i, this.s.time) }

  /** Recomputes demand and offline people for the current moment. All totals shown anywhere come from here. */
  /** People who lost a service but still have a connection: their requests go to the neighbours of the broken node. */
  retry: Float64Array
  private isServerSide(id: string) { const t = this.w.node(id)?.t; return !!t && t !== 'land' && t !== 'sat' }
  recount() {
    const C = this.data.countries, t = this.s.time, ev = this.s.worldEvents ? currentEvent(t) : null, raw = this.offline
    raw.fill(0); this.retry.fill(0); this.serversDown = 0; if (this.booting) this.recomputeShares()
    for (const i of this.s.incidents) { this.serversDown += i.impact.servers * hwAt(i, t); const k = lossAt(i, t), srv = this.isServerSide(i.target); if (k > 0) for (const [c, p] of i.impact.by) { raw[c] += p * k; if (srv) this.retry[c] += p * k } }
    for (const id in this.s.offs) this.serversDown += this.s.offs[id].servers * this.offFactor(id)
    this.serversDown = Math.min(this.w.totalServers, Math.round(this.serversDown))
    let d = 0, o = 0, dev = 0
    for (let c = 0; c < C.length; c++) { const x = onlineDemand(C[c], t, ev); this.demand[c] = x; raw[c] = Math.min(raw[c] + x * (this.offShare[c] + (this.lost ? this.lost[c] : 0)), x * 0.97); this.retry[c] = Math.min(raw[c], this.retry[c] + x * this.offServe[c]); d += x; o += raw[c]; dev += raw[c] * C[c].dev }
    this.totalDemand = d; this.totalOffline = o; this.totalOfflineDev = dev
  }
  /** Viruses: share of people whose devices do not work, share of servers that are out, both by country; what else moves with the world. */ lost: Float64Array | null = null; sick: Float64Array | null = null; side: ((t: number) => void) | null = null; onAtk: ((i: Incident, e: 'traced' | 'over') => void) | null = null
  offShare = new Float64Array(0); private offServe = new Float64Array(0)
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
      if (n.mine) { const m = this.load.mine.find(x => this.w.nodes[x.i].id === n.id), use = PRESETS[n.mine.preset].use, d = m ? m.by.map(([c, v]) => [c, v * this.demand[c] * LoadModel.use(C[c], this.s.time, use)] as [number, number]).filter(x => x[1] > 0) : [], all = d.reduce((a, x) => a + x[1], 0), took = Math.min(all, room(n.mine) * 0.7) * k; const by = d.map(([c, v]) => [c, Math.round((took * v) / Math.max(1, all))] as [number, number]).filter(x => x[1] > 0).sort((a, b) => b[1] - a[1]), people = by.reduce((a, x) => a + x[1], 0); return { people, devices: Math.round(by.reduce((a, [c, p]) => a + p * C[c].dev, 0)), servers: Math.max(1, Math.round(srv)), by } }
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
  /** Objects that a forecast treats as already off, so that switching off many cables counts the places that lose their last link. */
  private assumed: string[] = []
  private edgeDownNow() {
    const w = this.w, down = new Uint8Array(w.edges.length)
    for (const id of [...Object.keys(this.s.offs), ...this.assumed]) {
      if (id.startsWith('c:')) { const c = this.data.countries.findIndex(x => 'c:' + x.cc === id); w.edges.forEach((e, x) => { if (w.siteCountry[e.a] === c || w.siteCountry[e.b] === c) down[x] = 1 }); continue }
      if (this.isOn(id) && !this.assumed.includes(id)) continue; const ci = w.cableIdx.get(id); if (ci !== undefined) for (const e of w.cableEdges[ci]) down[e] = 1; else { const n = w.node(id); if (n?.t === 'land') for (const e of this.landingEdges(n)) down[e] = 1 }
    }
    for (const i of this.s.incidents) { const n = w.node(i.target); if (!n) { if (i.kind !== 'overload' && this.hw(i) > 0.5) for (const e of this.segCut(i.target, i.seg)) down[e] = 1 } else if (n.t === 'land' && this.hw(i) > 0.3) for (const e of this.landingEdges(n)) down[e] = 1 }
    return down
  }

  // ------------------------------------------------------------------ incidents
  private pick(kindForced?: IncidentKind): { kind: IncidentKind; target: string; seg: number } | null {
    const crowd = !kindForced && this.s.incidents.filter(i => LONG.includes(i.kind)).length >= (this.s.freq === 'chaos' ? 30 : 14) // repairs that last for weeks must not pile up without limit
    const kinds = (Object.keys(KINDS) as IncidentKind[]).filter(k => KINDS[k].weight > 0 && (k !== 'viral' || this.s.worldEvents) && !(crowd && LONG.includes(k)))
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
      if (!st.on || st.maint || this.s.offs[n.id] || this.incidentAt(n.id) || this.rand() < st.shield * 0.25) continue
      if (kind === 'heat' && this.rand() < st.cool * 0.3) continue
      if (kind === 'power' && this.rand() < (st.gens - 2) * 0.05) continue
      if (this.rand() > 0.45 + st.wear) continue
      return { kind, target: n.id, seg: -1 }
    }
    return null
  }
  /** Chooses a random incident. Small ones happen every day, large ones are rare. */
  private choose(): Omit<PlannedIncident, 'at' | 'id'> | null {
    const own = this.w.nodes.filter(n => n.mine && this.ns(n.id).on && !this.incidentAt(n.id)); if (own.length && this.rand() < Math.min(0.14, 0.04 + own.length * 0.01)) { const n = own[Math.floor(this.rand() * own.length)], l = (['power', 'heat', 'disk', 'update', 'cert'] as IncidentKind[]).filter(k => KINDS[k].targets.includes('dc')), kind = l[Math.floor(this.rand() * l.length)]; return { kind, target: n.id, seg: -1, r: this.rand(), impact: this.impact(kind, n.id, -1) } }
    const x = this.rand(), [lo, hi] = x < 0.8 ? [3000, 900000] : x < 0.96 ? [900000, 9e6] : [9e6, Infinity]; let best: Omit<PlannedIncident, 'at' | 'id'> | null = null, bd = Infinity
    for (let i = 0; i < 12 && bd; i++) { const p = this.pick(); if (!p) continue; const impact = this.impact(p.kind, p.target, p.seg), n = Math.max(1, impact.people), d = n < lo ? Math.log(lo / n) * 1.5 : n > hi ? Math.log(n / hi) : 0; if (d < bd) { bd = d; best = { ...p, r: this.rand(), impact } } }
    return best
  }
  make(p: PlannedIncident, bg: boolean): Incident {
    const def = KINDS[p.kind], n = this.w.node(p.target), cable = this.w.cable(p.target), C = this.data.countries
    const cause = def.causes[Math.floor(p.r * def.causes.length)], felt = (b: [number, number]) => b[1] * Math.sqrt(b[1] / Math.max(1, this.demand[b[0]])), top = p.impact.by.slice(0, 40).sort((a, b) => felt(b) - felt(a))[0] /* where it is noticed most */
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
    if (p.atk) {
      const a = ATK[p.kind as AttackKind], act = a.acts.repel ? 'repel' : 'isolate', title = `${a.title} ${n?.name ?? cable!.name}`
      return { id: p.id, kind: p.kind, target: p.target, seg: -1, r: p.r, at: p.at, lat, lon, title, cause, text: p.text ?? `${a.texts[0]}. ${cause}`, place, impact: p.impact, start: 0, stages: [{ id: 'work', name: 'Отбиваем атаку', est: 0, ms: 0 }], route: null, method: act, crews: 3, duty: p.atk.duty, by: p.at, byMs: 0, bk: 0, dutyBy: 0, react: 0, breact: 0, stage: 0, log: [{ t: p.at, text: a.texts[0] }], bg, atk: p.atk }
    }
    const [d0, d1] = def.duty, h = hash01(`${p.r}:${p.id}:duty`), base = { id: p.id, kind: p.kind, target: p.target, seg: p.seg, r: p.r, at: p.at, lat, lon }, by = bypassPlan(base, p.impact, this.demand)
    const inc: Incident = { ...base, title, cause, text: p.text ?? `${cause}, ${tail}`, place, impact: p.impact, start: 0, stages: [], route: null, method: def.methods[0].id, crews: 1, duty: Math.round((d0 + (d1 - d0) * h) * HOUR), by: 0, byMs: by.ms, bk: p.bk ?? by.k, dutyBy: Math.round((Math.min(d0, 0.8) + 0.4 + h * 0.8) * HOUR), react: 0, breact: 0, stage: 0, log: [{ t: p.at, text: cause }], bg }
    Object.assign(inc, this.stagesFor(inc, def.methods[0], 1)); return inc
  }
  stagesFor(i: Incident, m: Method, crews: number): { stages: Stage[]; route: Incident['route'] } {
    const n = this.w.node(i.target), st = n ? this.ns(i.target) : { redun: 1, staff: 20, racks: 0 }, c = this.data.countries[i.impact.by[0]?.[0] ?? 0]
    return repairStages(this.w, i, i.impact, m, st, n ? localHour(this.data.countries.find(x => x.cc === n.cc) ?? c, i.at) : 12, crews)
  }
  /** Which sites an incident hits, for the journal. */
  protected siteShares(i: Incident): [number, number][] | undefined { const l = this.sites.shares(this.sites.ofIncidentHits(i)); return l.length ? l : undefined }
  spawn(p: PlannedIncident, bg = false, manual = false): Incident {
    const inc = this.make(p, bg); inc.manual = manual; this.s.incidents.push(inc)
    const st = this.s.stats
    { st.total++; st.byKind[p.kind] = (st.byKind[p.kind] ?? 0) + 1; st.bestGap = Math.max(st.bestGap, p.at - st.lastBad); st.lastBad = p.at; this.dayStat(p.at).n++ }
    if (!st.biggest || inc.impact.people > st.biggest.people) st.biggest = { title: inc.title, people: inc.impact.people, at: inc.at }
    this.s.journal.push({ i: inc.id, t: inc.target, k: inc.kind, a: inc.at, b: 0, w: 1, eff: 0, h: [], ws: inc.impact.people / Math.max(1, this.totalDemand), c: inc.impact.by.slice(0, 60).map(([c, n]) => [c, round4(n / Math.max(1, this.demand[c]))]), p: inc.impact.people, n: inc.title, ap: this.siteShares(inc) })
    if (this.w.cable(p.target)) this.setCable(p.target, { wear: Math.min(1, this.cs(p.target).wear + 0.1) }); else this.setNode(p.target, { wear: Math.min(1, this.ns(p.target).wear + 0.08) })
    this.dirty = true; this.recount(); this.voice?.born(inc)
    this.emit({ e: 'spawn', inc }); return inc
  }
  trigger(kind: IncidentKind, target?: string, seg = -1): Incident | null {
    let p: { kind: IncidentKind; target: string; seg: number } | null = null
    if (target) { if (this.incidentAt(target)) { this.emit({ e: 'toast', text: 'Здесь уже идёт авария', tone: 'info' }); return null } const c = this.w.cable(target); p = { kind, target, seg: c ? (seg >= 0 ? seg : Math.floor(this.rand() * c.segs.length)) : -1 } }
    else { let best = 0; for (let i = 0; i < 8; i++) { const q = this.pick(kind); if (!q) continue; const im = this.impact(q.kind, q.target, q.seg).people; if (im > best || !p) { best = im; p = q } } }
    if (!p) return null
    const r = this.rand(), impact = this.impact(p.kind, p.target, p.seg); this.invalidate(); return this.spawn({ ...p, id: this.newId(), at: this.s.time, r, impact, ...(isAttack(kind) ? this.arm(kind, p.target, r, impact) : {}) }, false, true)
  }
  private newId() { return `i${this.s.nextId++}` }

  // ------------------------------------------------------------------ attacks
  /** Objects next to the target: the same owner first, then whoever is near. An attack spreads there. */
  neighbours(id: string, n = 6): string[] {
    const a = this.w.node(id); if (!a) return []; const g = groupOf(a), ok = (t: string) => t === 'cloud' || t === 'dc' || t === 'cdn' || t === 'ix'
    return this.w.nodes.filter(x => x.id !== id && ok(x.t)).map(x => ({ id: x.id, d: km(a.lat, a.lon, x.lat, x.lon) + (groupOf(x) === g ? 0 : 2500) })).sort((x, y) => x.d - y.d).slice(0, n).map(x => x.id)
  }
  /** Any object can be attacked: a country, an owner or a site stands for its largest place, a cable for its landing station. */
  victim(id: string): string | null {
    const top = (l: NetNode[]) => l.filter(n => n.t !== 'sat' && n.t !== 'land').sort((a, b) => b.srv - a.srv)[0]?.id ?? l[0]?.id ?? null
    if (id.startsWith('c:')) return top(this.w.nodes.filter(n => 'c:' + n.cc === id)); if (id.startsWith('p:')) return top(this.w.nodes.filter(n => 'p:' + groupOf(n) === id))
    if (id.startsWith('a:')) { const i = APPS.findIndex(a => a.id === id.slice(2)); if (i < 0) return null; const m = this.sites.model, q = m.poolsOf(APPS[i]).core; let b = 0; q.z.forEach((z, k) => { if (z > q.z[b]) b = k }); return this.w.nodes[q.nodes[b]].id }
    return this.w.cable(id)?.lands[0] ?? (this.w.node(id) || this.w.cable(id) ? id : null)
  }
  private arm(kind: AttackKind, target: string, r: number, impact: Impact): { atk: Incident['atk'] } {
    const idle = GROUPS.map((_, k) => k).filter(k => !(this.s.traced?.[k] && this.s.time - this.s.traced[k] < 14 * DAY)), pool = idle.length ? idle : [0]
    return { atk: makeAtk(kind, r, { ...this.ns(target).def }, impact.people, this.neighbours(target), pool[Math.floor(hash01(r + 'group') * pool.length)]) }
  }
  private chooseAttack(): Omit<PlannedIncident, 'at' | 'id'> | null {
    let x = this.rand() * ATTACKS.reduce((s, k) => s + ATK[k].weight, 0); const kind = ATTACKS.find(k => (x -= ATK[k].weight) < 0) ?? 'ddos', def = ATK[kind], big = this.rand(), [lo, hi] = big < 0.75 ? [3000, 2e6] : big < 0.95 ? [2e6, 12e6] : [12e6, Infinity]
    let best: Omit<PlannedIncident, 'at' | 'id'> | null = null, bd = Infinity; const own = this.w.nodes.filter(n => n.mine)
    for (let i = 0; i < 40 && bd; i++) {
      const n = own.length && this.rand() < 0.03 ? own[Math.floor(this.rand() * own.length)] : this.w.nodes[Math.floor(this.rand() * this.w.nodes.length)], st = this.ns(n.id)
      if (!def.targets.includes(n.t) || !st.on || st.maint || this.s.offs[n.id] || this.incidentAt(n.id)) continue
      if (Object.keys(def.guards).some(g => st.def?.[g as Guard]) && this.rand() < 0.45) continue // a protected target is chosen less often
      const impact = this.impact(kind, n.id, -1), p = Math.max(1, impact.people), d = n.mine ? 0 : p < lo ? Math.log(lo / p) * 1.5 : p > hi ? Math.log(p / hi) : 0; if (d < bd) { bd = d; const r = this.rand(); best = { kind, target: n.id, seg: -1, r, impact, ...this.arm(kind, n.id, r, impact) } }
    }
    return best
  }
  /** One press of a defence button. Returns why nothing happened, or an empty string. */
  defend(id: string, a: Defence, duty = false): string {
    const i = this.s.incidents.find(x => x.id === id); if (!i?.atk) return 'Атака закончилась'; const t = Math.max(this.s.time, i.at), no = canAct(i, a, t); if (no) { if (!duty) this.emit({ e: 'toast', text: no, tone: 'info' }); return no }
    const before = courseOf(i); i.atk.acts[a] = t; const c = courseOf(i), kind = ATK[i.kind as AttackKind].acts[a]!.e
    if (!i.start && kind !== 'slow' && !(kind === 'find' && !ATK[i.kind as AttackKind].acts[a]!.ends)) { i.start = t; i.byPlayer = !duty; this.voice?.started(i, duty); this.emit({ e: 'fixing', id }) } else if (!duty && c.end < before.end) i.byPlayer = true
    i.log.push({ t, text: duty ? (i.atk.own ? `Защитники: ${DEFENCE_NAME[a].toLowerCase()}` : 'Дежурная команда отбивает атаку сама') : `${DEFENCE_NAME[a]}: приказ отдан` }); this.dirty = true; this.sites.drop()
    if (!duty) { const left = c.over - t; this.emit({ e: 'toast', tone: 'ok', text: { stop: `Чужих выгоним примерно через ${duration(Math.max(MIN, Math.round(left / MIN) * MIN))}`, cut: 'Объект отрезан от сети: дальше атака не пройдёт', damp: 'Щит поднимается, лишние запросы отсекаются', slow: 'Дверей у атаки стало меньше, она идёт медленнее', heal: c.heal ? `Восстанавливаем, осталось около ${duration(Math.max(MIN, Math.round((c.end - t) / MIN) * MIN))}` : 'Возвращаем всё из копии', find: 'Идём по следу' }[kind] }) }
    return ''
  }
  /** Turns the guards of an object on. It takes a realistic time. */
  protect(ids: string[], g: Guard) {
    let n = 0, last: Job | null = null; for (const id of ids) { if (!this.w.node(id) || this.ns(id).def?.[g] || this.s.jobs.some(j => j.kind === 'guard' && j.target === id && j.data.key === g)) continue; last = this.work('guard', id, GUARD[g].name, this.w.node(id)!.mine ? [0.05, 0.2] : GUARD[g].hours, {}, g, ids.length > 1) ?? last; n++ }
    if (ids.length > 1) this.emit({ e: 'toast', tone: n ? 'ok' : 'info', text: n ? `${GUARD[g].name}: ставим на ${n} ${n === 1 ? 'объект' : 'объектов'}` : 'Там это уже есть' }); void last; return n
  }
  private atkSettle(i: Incident) {
    const o = i.atk!.own; if (o) for (const [a, ms] of o.plan) if (this.s.time >= i.at + ms && !i.atk!.acts[a] && !o.leave) this.defend(i.id, a, true)
    const t = this.s.time; if (!i.start && t >= i.at + i.duty) this.defend(i.id, dutyAct(i), true)
    const c = courseOf(i), k = stageAt(c, t), n = ATK[i.kind as AttackKind]
    while (i.stage < k) { i.stage++; if (!c.stage.some(x => x[1] === i.stage)) continue; const text = i.stage < 4 ? n.texts[i.stage] : c.heal ? 'Чужих выгнали, чиним испорченное' : 'Атака отбита'; i.log.push({ t, text }); this.emit({ e: 'stage', id: i.id, text: i.stage < 4 ? `${STAGES[i.stage]}: ${text.toLowerCase()}` : text }); this.dirty = true; this.voice?.attack(i, i.stage) }
    c.hits.forEach((x, q) => { if (x === t || (x < t && x > t - 1)) { i.log.push({ t, text: `Заражён ещё один узел: ${this.name(i.atk!.inf[q].id)}` }); this.dirty = true } })
    if (c.found === t && i.atk!.me) { if (i.atk!.own) { i.atk!.own.caught = true; i.log.push({ t, text: 'Защитники вышли на ваш след' }); this.emit({ e: 'toast', text: 'Защитники вышли на ваш след', tone: 'bad' }); this.onAtk?.(i, 'traced') } } else if (c.found === t) { (this.s.traced ??= {})[i.atk!.group] = t; i.log.push({ t, text: `Источник найден: это «${GROUPS[i.atk!.group]}»` }); this.emit({ e: 'toast', text: `Источник найден: «${GROUPS[i.atk!.group]}»`, tone: 'ok' }) }
    if (t >= c.end) this.resolve(i)
  }
  /** Course of an attack for the charts: harm and hostile requests. */
  atkCurve(i: { at: number; kind: IncidentKind; atk?: Incident['atk']; r: number }, to: number, n = 80) { const c = courseOf(i), f = (v: number[]) => Array.from({ length: n + 1 }, (_, k) => Math.round(valueAt(c, v, i.at + ((to - i.at) * k) / n) * 1000) / 1000); return { harm: f(c.harm), mal: f(c.mal) } }

  /** An attack that the player starts. The defenders answer on their own. */
  strike(kind: AttackKind, target: string, o: { nm: string; pow: number; hide: number; army: string; bots: number; heat: number }): Incident | null {
    if (this.incidentAt(target) || !this.w.node(target)) return null
    const r = this.rand(), im = this.impact(kind, target, -1), flood = kind === 'ddos' || kind === 'botnet', arm = flood && o.bots > 0 ? 1 + Math.min(0.9, Math.max(0, Math.log10(o.bots / 1e4)) * 0.22) : 1, k = [0.65, 1, 1.4][o.pow - 1] * arm, C = this.data.countries, by = im.by.map(([c, p]) => [c, Math.round(Math.min(this.demand[c] * 0.88 - this.offline[c], p * k))] as [number, number]).filter(x => x[1] > 0), people = by.reduce((a, x) => a + x[1], 0)
    const impact: Impact = { people, devices: Math.round(by.reduce((a, [c, p]) => a + p * C[c].dev, 0)), servers: Math.max(1, Math.round(Math.min(this.w.node(target)!.srv, im.servers * k))), by }, atk = lasting(makeAtk(kind, r, { ...this.ns(target).def }, people, this.neighbours(target, 4 + o.pow * 2), -1), o.pow)
    atk.mal = Math.min(1, atk.mal * k); atk.me = 1; atk.own = { nm: o.nm, pow: o.pow, hide: o.hide, army: o.army, bots: o.bots, plan: guardPlan(kind, atk.d, r, o.hide, o.heat) }; atk.duty = Math.max(atk.duty, atk.own.plan[atk.own.plan.length - 1][1]) + HOUR
    return this.spawn({ kind, target, seg: -1, id: this.newId(), at: this.s.time, r, impact, atk }, this.replaying, true)
  }
  /** Orders of the player to a running attack: stronger, another way in, away. */
  order(id: string, k: 'more' | 'swap' | 'leave'): string {
    const i = this.s.incidents.find(x => x.id === id), o = i?.atk?.own, t = this.s.time; if (!i || !o) return 'Атака закончилась'; const c = courseOf(i); if (t >= c.over) return 'Защитники уже закрыли дверь'; if (o[k]) return 'Уже сделано'
    if (k === 'swap' && !Object.keys(i.atk!.acts).some(a => ATK[i.kind as AttackKind].acts[a as Defence]?.e === 'damp')) return 'Пока вас ничто не сдерживает'
    o[k] = t; if (k === 'more') for (const p of o.plan) if (i.at + p[1] > t) p[1] = Math.round(t - i.at + (i.at + p[1] - t) * 0.6); i.log.push({ t, text: { more: 'Вы бросили в атаку все силы', swap: 'Вы сменили приём, щит помогает хуже', leave: 'Вы уходите и заметаете следы' }[k] }); this.dirty = true; this.sites.drop(); return ''
  }
  /** A virus reaches a real server: an attack like any other, only without orders. */
  infect(kind: AttackKind, target: string, vir: string, nm: string, group: number /* -1 = the player */): Incident | null {
    if (this.incidentAt(target) || !this.isOn(target)) return null; const r = this.rand(), impact = this.impact(kind, target, -1), atk = makeAtk(kind, r, { ...this.ns(target).def }, impact.people, this.neighbours(target), group); atk.vir = vir; if (group < 0) atk.me = 1
    const i = this.spawn({ kind, target, seg: -1, id: this.newId(), at: this.s.time, r, impact, atk }, this.replaying, false); i.title = `Вирус «${nm}»: ${this.name(target)}`; i.cause = `Вирус «${nm}» добрался до серверов`; const e = this.entry(i.id); if (e) e.n = i.title; return i
  }
  methods(i: Incident): Method[] { return KINDS[i.kind].methods }
  /** Starts the repair with one press. The repair itself takes its realistic time. */
  fix(id: string, method?: string, duty = false) {
    const i = this.s.incidents.find(x => x.id === id); if (!i || (i.start && !i.atk)) return
    if (i.atk) { this.defend(id, ATK[i.kind as AttackKind].acts.repel ? 'repel' : 'isolate', duty); return }
    const def = KINDS[i.kind], m = def.methods.find(x => x.id === method) ?? def.methods[0]
    if (m.id !== i.method) { i.method = m.id; Object.assign(i, this.stagesFor(i, m, i.crews)); this.invalidate() }
    i.start = Math.max(this.s.time, i.at); i.byPlayer = !duty; i.stage = 0; i.log.push({ t: i.start, text: duty ? 'Дежурная команда начала ремонт сама' : `Ремонт начат: ${m.name.toLowerCase()}` }, { t: i.start, text: i.stages[0].name })
    this.s.stats.spent += 0.4 + i.impact.servers / 40000; this.voice?.started(i, duty); this.emit({ e: 'fixing', id })
  }
  fixAll() { let n = 0; for (const i of [...this.s.incidents]) { if (i.atk?.me) continue; if (!i.start) { this.fix(i.id); n++ } if (!i.by) { this.detour(i.id); n++ } } return n }
  /** More crews shorten the work that is still ahead; the road, the weather and the tests take as long as before. */
  moreCrews(id: string) {
    const i = this.s.incidents.find(x => x.id === id); if (!i || i.crews >= 3) return
    const m = KINDS[i.kind].methods.find(x => x.id === i.method)!, old = i.stages, next = this.stagesFor(i, m, i.crews + 1).stages; let x = i.start || Infinity
    i.stages = old.map(s => { const end = x + s.ms; const n = next.find(y => y.id === s.id) ?? s, left = clamp((end - Math.max(this.s.time, x)) / s.ms, 0, 1); x = end; return !i.start ? n : left <= 0 ? s : { ...n, est: Math.round(s.est * (1 - left) + Math.min(s.est, n.est) * left), ms: Math.round(s.ms * (1 - left) + Math.min(s.ms, n.ms) * left) } })
    const [lo] = KINDS[i.kind].hours, sum = i.stages.reduce((a, s) => a + s.ms, 0), min = lo * HOUR; if (sum < min) i.stages[k_last(i.stages)].ms += min - sum
    i.crews++; i.log.push({ t: this.s.time, text: i.route?.kind === 'ship' ? 'Отправили ещё одно судно в помощь' : 'Отправили ещё одну бригаду' }); this.invalidate(); this.emit({ e: 'toast', text: 'Помощь выехала. Работа пойдёт быстрее, но дорога и погода займут своё время', tone: 'ok' })
  }
  /** Sends traffic around the broken object: people come back within minutes while the repair goes on. */
  detour(id: string, duty = false) {
    const i = this.s.incidents.find(x => x.id === id); if (!i || i.by) return
    i.by = Math.max(this.s.time, i.at); i.byPlayerBy = !duty; i.log.push({ t: i.by, text: duty ? 'Дежурная команда пускает трафик в обход' : 'Пускаем трафик в обход' }); this.dirty = true
    if (!duty) this.emit({ e: 'toast', text: i.bk < 0.5 ? 'Обход включается. Запасных путей мало, интернет останется медленным' : `Обход заработает примерно через ${duration(Math.round(i.byMs / MIN) * MIN)}`, tone: 'info' })
  }
  bypass(target: string) {
    const i = this.incidentAt(target); if (i) { this.detour(i.id); return }
    const c = this.w.cable(target), on = !(c ? this.cs(target).bypass : this.ns(target).bypass); if (c) this.setCable(target, { bypass: on }); else this.setNode(target, { bypass: on }); this.emit({ e: 'toast', text: on ? 'Трафик идёт в обход этого объекта' : 'Обход снят, трафик снова идёт здесь', tone: 'info' })
  }
  /** Moment when most of the people were back online. */
  backAt(i: Incident) { if (i.atk) { const c = courseOf(i), k = c.harm.findIndex((v, q) => q > 0 && c.t[q] >= c.over && v < 0.3); return k < 0 ? c.end : c.t[k] } const end = repairEnd(i) || Infinity; return Math.min(end, i.by && i.bk >= 0.6 ? i.by + i.byMs : Infinity) }
  private resolve(i: Incident) {
    const s = this.s, st = s.stats, now = s.time, def = KINDS[i.kind], mine = !!(i.byPlayer || i.byPlayerBy), repairMs = now - i.start, back = Math.min(now, this.backAt(i)) - i.at
    s.incidents = s.incidents.filter(x => x !== i); i.endAt = now
    // stars: one for finishing, one for a quick reaction, one for getting people back online quickly; the length of the repair itself does not matter
    const quick = Math.min(i.byPlayer ? i.react : Infinity, i.byPlayerBy ? i.breact : Infinity) <= 5 * MIN, soon = Math.min(i.byPlayerBy && i.bk >= 0.6 ? i.breact + i.byMs : Infinity, i.byPlayer ? i.react + repairMs : Infinity) <= 2 * HOUR
    const run = i.atk ? courseOf(i) : null, stars = !mine ? 1 : run ? (run.peak < 0.2 ? 3 : run.peak < 0.6 ? 2 : 1) : 1 + +quick + +soon, m = def.methods.find(x => x.id === i.method)
    if (run) { i.impact = { ...i.impact, people: Math.round(i.impact.people * run.peak), devices: Math.round(i.impact.devices * run.peak), servers: Math.max(1, Math.round(i.impact.servers * Math.max(run.peak, ...run.hw))), by: i.impact.by.map(([c, p]) => [c, Math.round(p * run.peak)] as [number, number]).filter(x => x[1] > 0) } }
    i.log.push({ t: now, text: run ? 'Атака закончилась, всё работает' : 'Ремонт завершён, всё работает' })
    const item: HistoryItem = { id: i.id, kind: i.kind, target: i.target, title: i.title, cause: i.text, place: i.place, at: i.at, end: now, people: i.impact.people, devices: i.impact.devices, servers: i.impact.servers, countries: i.impact.by.slice(0, 12), stars, byPlayer: mine, method: run ? (Object.keys(i.atk!.acts) as Defence[]).map(k => DEFENCE_NAME[k]).join(', ') : i.byPlayer ? m?.name ?? '' : 'Дежурная команда', repairMs, backMs: back, react: i.byPlayer ? i.react : i.breact, lat: i.lat, lon: i.lon, bg: i.bg, log: i.log, ...(run ? { atk: i.atk, r: i.r, curve: this.atkCurve(i, now).harm.map(v => Math.round((1 - v) * 1000) / 1000), mal: this.atkCurve(i, now).mal, loot: run.loot[run.loot.length - 1] } : { curve: this.curveOf(i, now) }) }
    s.history.push(item); if (s.history.length > 200) s.history.shift()
    const wear = m?.wear ?? 0; if (this.w.cable(i.target)) this.setCable(i.target, { wear: clamp(this.cs(i.target).wear + wear, 0.02, 1) }); else this.setNode(i.target, { wear: clamp(this.ns(i.target).wear + wear, 0.02, 1), ...(m?.id === 'patch' ? { sw: Math.min(SW.length - 1, this.ns(i.target).sw + 1), swPrev: this.ns(i.target).sw } : {}) })
    const je = this.entry(i.id); if (je) je.b = now
    const rep = (st.rep[i.kind] ??= [0, 0, 0]); rep[0]++; rep[1] += run ? now - i.at : repairMs; rep[2] += back
    if (mine) { st.fixed++; this.dayStat(now).fixed++; if (stars === 3) st.stars3++; if (!st.fastest || back < st.fastest) st.fastest = back; if (s.scenario) s.scenario.fixed++ } else st.auto++
    st.regained += i.impact.people; this.voice?.over(item)
    if (i.atk) this.onAtk?.(i, 'over'); this.dirty = true; this.emit({ e: 'resolved', item })
  }
  /** Share of people online over the whole incident, for the drop and recovery chart. Follows from the same formula as the simulation. */
  curveOf(i: Incident, to: number, n = 80): number[] { const out: number[] = []; for (let k = 0; k <= n; k++) out.push(Math.round((1 - lossAt(i, i.at + ((to - i.at) * k) / n)) * 1000) / 1000); return out }
  private open = new Map<string, GameState['journal'][number]>()
  private entry(id: string) { let e = this.open.get(id); if (!e) { e = this.s.journal.find(x => x.i === id); if (e) this.open.set(id, e) } if (this.open.size > 400) this.open.clear(); return e }

  // ------------------------------------------------------------------ time
  dayStat(t: number) {
    const d = Math.floor(t / DAY), a = this.s.stats.days
    let x = a.length && a[a.length - 1].d === d ? a[a.length - 1] : a.find(y => y.d === d)
    if (!x) { x = { d, n: 0, fixed: 0, lost: 0, demand: 0, peak: 0 }; a.push(x); if (a.length > 120) a.shift() }
    return x
  }
  private integrate(dt: number) {
    const st = this.s.stats, min = dt / MIN, t = this.s.time; this.recount(); const on = this.online
    st.demandMin += this.totalDemand * min; st.servedMin += on * min; st.maxOnline = Math.max(st.maxOnline, on)
    const d = this.dayStat(t); d.lost += this.totalOffline * min; d.demand += this.totalDemand * min; d.peak = Math.max(d.peak, this.totalOffline)
    const h = dt / HOUR
    st.earned += on * min * 2.1e-9; st.spent += h * 0.02
    // Simpson's rule is exact here because the loss is a product of two straight ramps between the stops
    for (const i of this.s.incidents) { const e = this.entry(i.id); if (e) e.eff += (dt / 6) * (lossAt(i, t) + 4 * lossAt(i, t + dt / 2) + lossAt(i, t + dt)) }
    for (const id in this.s.offs) { const e = this.entry(this.s.offs[id].j); if (e) e.eff += (dt / 2) * (this.offFactor(id, t) + this.offFactor(id, t + dt)) }
    for (const k in this.s.breaks) { const e = this.entry(this.s.breaks[k].j); if (e) e.eff += (dt / 2) * (this.sites.breakFactor(k, t) + this.sites.breakFactor(k, t + dt)) }
  }
  /** Moves the world to `target`, stopping exactly at every change: stage ends, detours, planned incidents, finished works, button presses. */
  private run(target: number, o: { step?: number; actions?: NativeAction[]; out?: PlannedIncident[]; each?: (dt: number) => void } = {}) {
    const s = this.s, act = o.actions ?? [], step = Math.max(1, Math.round(o.step ?? 15 * MIN)); let ai = 0; target = Math.round(target) // whole milliseconds: fractions of a step would never add up
    if (s.time % 1) s.time = Math.round(s.time)
    while (s.time < target && !(o.out && o.out.length >= PLAN_MAX)) {
      const t = s.time; let next = Math.min(target, t + step - (step >= MIN ? t % step : 0))
      for (const i of s.incidents) next = Math.min(next, nextMoment(i, t))
      for (const j of s.jobs) if (j.end > t) next = Math.min(next, j.end)
      if (this.booting) for (const id in s.offs) { const u = s.offs[id].up; if (u && u.b > t) next = Math.min(next, u.b) }
      for (const k in s.breaks) { const u = s.breaks[k].up; if (u) { if (u.b > t) next = Math.min(next, u.b); const x = Math.round(u.a + (u.b - u.a) * 0.35); if (x > t) next = Math.min(next, x) } }
      next = Math.min(next, Math.max(t, s.queue.length ? s.queue[0].at : Math.min(s.nextAt, s.nextAtk ?? Infinity))); if (ai < act.length) next = Math.min(next, Math.max(t, act[ai].at))
      const dt = next - t; if (dt > 0) { this.integrate(dt); s.time = next }
      this.settle()
      if (s.queue.length) { if (s.queue[0].at <= s.time) { const p = s.queue.shift()!; if (!this.incidentAt(p.target) && this.isOn(p.target)) { this.recount(); this.spawn(p, !!o.actions) } } }
      else {
        const born = (c: Omit<PlannedIncident, 'at' | 'id'> | null) => { if (!c) return; const p: PlannedIncident = { ...c, id: this.newId(), at: s.time }, i = this.spawn(p); o.out?.push({ ...p, ...(p.atk ? { atk: { ...p.atk, acts: {} } } : {}), text: i.text, bk: i.bk }) }
        if (s.nextAt <= s.time) { this.recount(); born(this.choose()); s.nextAt = s.time + this.gap() }
        if ((s.nextAtk ?? Infinity) <= s.time) { this.recount(); born(this.chooseAttack()); s.nextAtk = s.time + this.gapAtk() }
      }
      while (ai < act.length && act[ai].at <= s.time) { const a = act[ai++]; this.press(a); const i = s.incidents.find(x => x.id === a.id); if (i) { i.react ||= Math.max(1, s.time - i.at); i.breact ||= Math.max(1, s.time - i.at) } }
      this.voice?.step(); if (dt > 0) o.each?.(dt)
    }
    this.recount()
  }
  /** Everything that is due at this very moment. */
  private settle() {
    const s = this.s, t = s.time
    for (const i of [...s.incidents]) {
      if (i.atk) { const e = this.entry(i.id); if (e && t > i.at && courseOf(i).t.includes(t)) e.h.push(t, Math.round(e.eff)); this.atkSettle(i); continue }
      if (!i.start && t >= i.at + i.duty) this.fix(i.id, undefined, true)
      if (!i.by && t >= i.at + i.dutyBy) this.detour(i.id, true)
      const e = this.entry(i.id); if (e && t > i.at && this.turning(i, t)) e.h.push(t, Math.round(e.eff))
      if (i.by && t === i.by + i.byMs) { const back = Math.round(i.impact.people * i.bk); i.log.push({ t, text: `Обход работает, связь вернули: ${big(back)} чел.` }); this.dirty = true; this.voice?.back(i); this.emit({ e: 'back', id: i.id, people: back }) }
      if (i.start) {
        let x = i.start, k = 0; while (k < i.stages.length && t >= x + i.stages[k].ms) x += i.stages[k++].ms
        if (k >= i.stages.length) { this.resolve(i); continue }
        while (i.stage < k) { const was = i.stages[i.stage++]; if (was.why) { i.log.push({ t, text: was.why }); this.voice?.delay(i, was.why) } i.log.push({ t, text: i.stages[i.stage].name }); this.emit({ e: 'stage', id: i.id, text: i.stages[i.stage].name }); this.dirty = true }
      }
    }
    if (this.booting) for (const id of Object.keys(s.offs)) { const u = s.offs[id].up; if (u && t >= u.b) this.arrive(id) }
    for (const k of Object.keys(s.breaks ?? {})) { const u = s.breaks![k].up; if (u && t >= u.b) this.healed(k) }
    for (const j of [...s.jobs]) if (t >= j.end) { s.jobs = s.jobs.filter(x => x !== j); this.finish(j) }
  }
  private turning(i: Incident, t: number) { return i.by && (t === i.by + Math.round(i.byMs * 0.35) || t === i.by + i.byMs || t === i.by) || (i.start && (t === repairEnd(i) || t === repairEnd(i) - i.stages[i.stages.length - 1].ms)) || nextMoment(i, t - 1) <= t }
  private gap() {
    const m = FREQ[this.s.freq] * HOUR; if (m === Infinity) return Infinity
    const young = Math.min(1, 0.06 + this.s.stats.total * 0.12) // the first incidents of a new world come sooner
    return Math.round(clamp(-Math.log(1 - this.rand() * 0.985) * m * young, 0.04 * m * young, 4 * m))
  }
  private gapAtk() { const m = ATK_FREQ[this.s.atkFreq ?? 'real'] * HOUR; return m === Infinity ? Infinity : Math.round(clamp(-Math.log(1 - this.rand() * 0.985) * m, 0.08 * m, 3.5 * m)) }
  setFreq(f: Frequency) { this.s.freq = f; this.invalidate(); this.s.nextAt = f === 'off' ? Infinity : this.s.time + this.gap() * 0.5 }
  setAtkFreq(f: Frequency) { this.s.atkFreq = f; this.invalidate(); this.s.nextAtk = f === 'off' ? Infinity : this.s.time + this.gapAtk() * 0.5 }
  /** The planned future no longer fits the world: it will be chosen again, starting at the same moment. */
  invalidate() { const s = this.s; if (s.queue.length) { const a = s.queue.find(p => !p.atk), b = s.queue.find(p => p.atk); if (a) s.nextAt = Math.min(a.at, s.nextAt); if (b) s.nextAtk = Math.min(b.at, s.nextAtk ?? Infinity); s.queue = [] } s.planEnd = 0 }

  /** One frame of an open game: `real` milliseconds have passed on the clock of the device. */
  tick(real: number) {
    const s = this.s, sec = real / 1000; for (const i of s.incidents) { if (!i.start) i.react += real; if (!i.by) i.breact += real }
    this.carry += real; const whole = Math.floor(this.carry); this.carry -= whole; this.run(s.time + whole)
    this.ruleClock += sec; if (this.ruleClock > 1.5) { this.ruleClock = 0; this.applyRules(); this.checkAchievements() }
    this.sampleClock += sec; if (this.sampleClock >= 0.5) { this.sampleClock = 0; this.flow(); this.sample(); this.record() }
    this.side?.(s.time); this.refreshNet(real); this.watch(); if (s.scenario && !s.scenario.done) this.tickScenario()
    this.prune()
  }
  private carry = 0
  /** Step of the replay after an absence, ms: the load and the measurements are calculated this often. */
  flowEvery = 5000; private recEvery = 5000; private recNext = 0; private netStep = HOUR; private netNext = 0
  /** Load, network and measurements while the world runs fast or the game was closed. */
  private away() { const t = this.s.time; this.side?.(t); if (t - this.loadAt >= this.flowEvery) this.flow(); if (t >= this.netNext) { this.netNext = t + this.netStep; this.updateNet() } if (t >= this.recNext) { this.recNext = t + this.recEvery; this.record() } }
  /** Brings the live load up to the current moment. */
  flow() {
    const s = this.s, dt = this.loadAt ? s.time - this.loadAt : 0; if (this.loadAt && dt <= 0) return; this.loadAt = s.time; this.recount()
    if (this.load.mine.length) this.sites.model.cover = this.load.cover
    this.load.step(s.time, dt, this.demand.map((v, c) => v - this.offline[c] + this.retry[c] * 0.92), this.offline, s.load, i => this.nodeInput(i))
  }
  private nodeInput(k: number): NodeInput {
    const n = this.w.nodes[k], id = n.id, st = this.ns(id), off = this.s.offs[id], w = off ? off.w * this.offFactor(id) : 0, inc = this.busy.get(id), hw = inc ? this.hw(inc) : 0, jammed = inc && !inc.atk && (inc.kind === 'ddos' || inc.kind === 'viral' || inc.kind === 'overload')
    const infected = this.infected.get(id) ?? 0, atk = inc?.atk ? courseOf(inc) : null
    return { avail: (1 - infected * 0.4) * (this.sick && n.t !== 'sat' ? 1 - Math.min(0.8, this.sick[this.w.siteCountry[n.s]] ?? 0) : 1) * (1 - w) * (this.s.offs['c:' + n.cc] && n.t !== 'sat' ? 1 - this.offFactor('c:' + n.cc) : 1) * (st.maint ? 0.1 : 1) * (atk ? 1 - (inc!.atk!.acts.isolate ? 0.97 : KINDS[inc!.kind].k) * hw : inc && !jammed ? 1 - KINDS[inc.kind].k * hw : 1), cap: 1 + st.boost * 0.3 + st.racks * 0.1 + st.links * 0.04, jam: atk ? valueAt(atk, atk.mal, this.s.time) * 0.75 * (1 - this.shielded(id)) : jammed ? hw * 0.4 : 0, heat: inc?.kind === 'heat' ? 17 * hw : inc?.kind === 'fire' ? 40 * hw : 0, cool: st.cool, wear: st.wear }
  }
  private get busy(): Map<string, Incident> { if (this.busyFor !== this.s.incidents || this.busyN !== this.s.incidents.length) { this.busyFor = this.s.incidents; this.busyN = this.s.incidents.length; this.busyMap = new Map(this.s.incidents.map(i => [i.target, i])) } return this.busyMap }
  /** Neighbours of attacked objects that are infected right now, and how strongly. */
  get infected(): Map<string, number> {
    const t = this.s.time; if (this.infAt === t && this.infN === this.s.incidents.length) return this.infMap; const m = new Map<string, number>(); this.infAt = t; this.infN = this.s.incidents.length
    for (const i of this.s.incidents) if (i.atk) { const c = courseOf(i); if (t < c.clean) c.hits.forEach((x, k) => { if (x <= t) m.set(i.atk!.inf[k].id, Math.max(m.get(i.atk!.inf[k].id) ?? 0, 0.3 + 0.7 * valueAt(c, c.harm, t))) }) }
    return (this.infMap = m)
  }
  /** How much of an attack the protective objects of the player nearby take away. */
  shielded(id: string): number { const n = this.w.node(id); if (!n) return 0; let k = 0; for (const x of this.s.custom.nodes) if (x.mine?.preset === 'guard' && x.id !== id && this.isOn(x.id) && !this.incidentAt(x.id) && km(x.lat, x.lon, n.lat, n.lon) < GUARD_KM) k = Math.max(k, GUARD_K[x.mine.size]); return k }
  private infAt = -1; private infN = -1; private infMap = new Map<string, number>()
  private busyFor: Incident[] | null = null; private busyN = -1; private busyMap = new Map<string, Incident>()
  /** Network traffic of the whole world, long-distance and local, Tbps. */
  worldTraffic() { let v = 0; for (const x of this.load.traffic) v += x; return v * MBPS_PER_USER * 1e-6 }
  worldLoad() { const l = this.load; let a = 0, s = 0; for (let i = 0; i < l.n; i++) if (l.cls[i] !== 'land') { const k = this.w.nodes[i].srv ** 0.5; a += Math.min(1, l.cpu[i]) * k; s += k } return a / Math.max(1, s) }
  private sample() {
    const r = this.net.last; let l = 0, p = 0
    if (r) this.data.countries.forEach((_, i) => { l += r.latency[i] * this.demand[i]; p += this.demand[i] })
    this.samples.push({ t: this.s.time, online: this.online, offline: this.totalOffline, tbps: this.worldTraffic(), lat: p ? l / p : 0, load: this.worldLoad() }); if (this.samples.length > 240) this.samples.shift()
  }
  private prune() { if (this.s.time - this.lastPrune < 6 * 3600000) return; this.lastPrune = this.s.time; this.journal.compact(); this.open.clear() }

  // ------------------------------------------------------------------ network
  private refreshNet(real: number) { this.netAt += real; if ((this.dirty && this.netAt > 250) || this.netAt > 2500) this.updateNet() }
  updateNet(): NetResult {
    this.netAt = 0; this.dirty = false
    const w = this.w, E = w.edges.length, last = this.net.last
    const down = (this.edgeDown = this.edgeDownNow()), cap = new Float32Array(E).fill(1), cost = new Float32Array(E).fill(1), alive = new Float32Array(w.nodes.length)
    for (const id in this.s.cables) { const ci = w.cableIdx.get(id); if (ci === undefined) continue; const c = this.cs(id); for (const e of w.cableEdges[ci]) { cap[e] = 1 + c.boost * 0.6; cost[e] = c.bypass ? 6 : c.prio > 0 ? 0.55 : c.prio < 0 ? 2 : 1 } }
    for (const id in this.s.nodes) { const n = w.node(id); if (!n) continue; const st = this.ns(id); if (st.links || st.bypass || st.prio) for (const e of w.adj[n.s]) { if (w.edges[e].kind === 'land') cap[e] *= 1 + st.links * 0.15; if (st.bypass) cost[e] *= 2; if (st.prio) cost[e] *= st.prio > 0 ? 0.7 : 1.5 } }
    for (let k = 0; k < w.nodes.length; k++) {
      const x = this.nodeInput(k), n = w.nodes[k]; alive[k] = x.avail * x.cap
      // an operator in trouble makes the long land routes of its continents more expensive
      if (n.t === 'net' && x.avail < 0.8) w.edges.forEach((e, q) => { if (e.kind === 'land') { const c = this.data.countries[w.siteCountry[e.a]]; if (c && (n.reg?.[c.cont] ?? 0) >= 0.2) cost[q] *= 1 + 0.5 * (1 - x.avail) } })
    }
    for (const i of this.s.incidents) if (i.by && this.s.time >= i.by + i.byMs) { const n = w.node(i.target); if (n) for (const e of w.adj[n.s]) cost[e] *= 1.25 }
    const rule = this.s.rules.find(r => r.on && r.metric === 'load' && r.action === 'reroute')
    if (rule && last) for (let e = 0; e < E; e++) if (last.load[e] * 100 > rule.value) cost[e] *= 1.7
    if (!this.load.traffic[0] && !this.loadAt) this.flow()
    const cdn = this.load.lostShare.cdn, need = this.load.traffic.map((v, c) => v * MBPS_PER_USER * 1e-6 * (1 - CACHE * (1 - (cdn?.[c] ?? 0))))
    const inp: NetInput = { need, edgeDown: down, edgeCap: cap, edgeCost: cost, hubPower: this.net.basePower(i => alive[i]) }
    return this.net.compute(inp)
  }
  /** Long overload turns into a warning first and then, with growing probability, into an incident of its own. */
  private watch() {
    const s = this.s, t = s.time; if (t - this.watched < 5 * MIN && t >= this.watched) return; this.watched = t
    const r = this.net.last, now: [string, number, number][] = []; for (let k = 0; k < this.load.n; k++) if (this.load.load[k] > 0.92 && this.load.cls[k] !== 'land') now.push([this.w.nodes[k].id, this.load.load[k], -1])
    if (r) this.w.cables.forEach((c, k) => { let m = 0, at = 0; this.w.cableEdges[k].forEach((e, q) => { if (r.load[e] > m) { m = r.load[e]; at = q } }); if (m > 0.92) now.push([c.id, m, at]) })
    const ids = new Set(now.map(x => x[0])); for (const id of this.hot.keys()) if (!ids.has(id)) this.hot.delete(id)
    let running = s.incidents.filter(i => i.kind === 'overload').length, said = 0
    for (const [id, v, seg] of now.sort((a, b) => b[1] - a[1])) {
      if (this.incidentAt(id) || !this.isOn(id)) continue; let h = this.hot.get(id); if (!h) this.hot.set(id, (h = { since: t, warned: 0 }))
      const hot = t - h.since; if (hot >= 10 * MIN && !h.warned && said < 2) { h.warned = t; said++; const text = `${this.label(id)}: загрузка ${Math.min(100, Math.round(v * 100))}%, скоро может начаться перегрузка`; this.voice?.brief(`${this.label(id)} на пределе`, text + '.', id, undefined, 1); this.emit({ e: 'warn', id, text }) }
      if (hot >= 40 * MIN && running < 6 && this.rand() < Math.min(0.5, (v - 0.9) * 1.6)) { running++; const cable = this.w.cable(id); this.spawn({ id: this.newId(), at: t, kind: 'overload', target: id, seg: cable ? seg : -1, r: this.rand(), impact: this.impact('overload', id, seg) }) }
    }
  }
  label(id: string) { const n = this.w.node(id); return n && !n.custom && (n.t === 'cloud' || n.t === 'dc') ? `${n.name}` : this.name(id) }
  /** The busiest objects right now. */
  busiest(n = 12): { id: string; load: number }[] {
    const o: { id: string; load: number }[] = []; for (let k = 0; k < this.load.n; k++) if (this.load.cls[k] !== 'land') o.push({ id: this.w.nodes[k].id, load: this.load.cpu[k] })
    this.w.cables.forEach(c => o.push({ id: c.id, load: this.cableNow(c.id).load })); return o.sort((a, b) => b.load - a.load).slice(0, n)
  }
  /** Traffic of a cable: the busiest section counts. */
  cableNow(id: string, t = this.s.time) {
    const ci = this.w.cableIdx.get(id)!, r = this.net.last, c = this.w.cables[ci]; let load = 0, best = this.w.cableEdges[ci][0], ms = 0, cut = false
    for (const e of this.w.cableEdges[ci]) { const l = r?.load[e] ?? 0; if (l > load) { load = l; best = e } ms += this.w.edges[e].km / 100; if (r && this.edgeDown?.[e]) cut = true }
    const cap = best === undefined ? 0 : this.net.capOf(best) * (1 + this.cs(id).boost * 0.6), ab = r && best !== undefined ? r.down[best * 2] + UP * r.down[best * 2 + 1] : 0, ba = r && best !== undefined ? r.down[best * 2 + 1] + UP * r.down[best * 2] : 0, one = ms / Math.max(1, c.segs.length)
    const u = Math.min(1, load), lost = load > 1 ? 1 - 1 / load : load > 0.95 ? (load - 0.95) * 0.2 : 0
    return { load: u, asked: load, cap, ab: Math.min(ab, cap), ba: Math.min(ba, cap), latency: one * 1 + 0.6 + (u > 0.8 ? (u - 0.8) * (40 + one) : 0), lost, lostAb: ab > cap ? 1 - cap / ab : ab / cap > 0.95 ? (ab / cap - 0.95) * 0.2 : 0, lostBa: ba > cap ? 1 - cap / ba : ba / cap > 0.95 ? (ba / cap - 0.95) * 0.2 : 0, cut, usual: best === undefined ? 0 : Math.min(1, this.net.usualFlow(best, t) / this.net.capOf(best)) }
  }
  edgeCut(e: number) { return !!this.edgeDown?.[e] }

  // ------------------------------------------------------------------ closing and reopening the game
  /** Chooses the incidents of the next two weeks in advance. The same list feeds the notifications, the open game and the world on return. */
  plan(realNow: number): PlannedIncident[] {
    const s = this.s
    if (!(s.planEnd - s.time > 9 * DAY || (s.planEnd > s.time && s.queue.length > PLAN_MAX * 0.6)) && (s.freq !== 'off' || (s.atkFreq ?? 'real') !== 'off') && !s.scenario) {
      this.invalidate(); const fork = new ForkSim(this, structuredClone({ ...s, lab: undefined, talk: undefined, history: [], journal: [], old: {} })), out: PlannedIncident[] = []; fork.dry(s.time + PLAN_DAYS * DAY, out)
      s.queue = out; s.nextId = fork.s.nextId; s.rng = fork.s.rng; s.nextAt = fork.s.nextAt; s.nextAtk = fork.s.nextAtk; s.planEnd = fork.s.time
    }
    s.savedAt = realNow; s.planId = `${s.seed.toString(36)}-${s.planEnd.toString(36)}-${s.nextId}`; return s.queue
  }
  protected dry(to: number, out: PlannedIncident[]) { this.run(to, { step: 3 * HOUR, out }) }
  /** true while the time the game was closed is being replayed */
  replaying = false
  /** The clock of the device was turned by hand: the whole world moves with it, and nobody gains or loses a minute. */
  turned(skew: number) { const d = skew - (this.s.skew ?? 0); this.s.skew = skew; if (d) this.move(d) }
  private move(d: number) { shiftWorld(this.s, this.metrics, d); this.lastPrune += d; if (this.loadAt) this.loadAt += d; this.netNext = this.recNext = 0; this.watched += d; for (const h of this.hot.values()) { h.since += d; if (h.warned) h.warned += d } if (this.undoStack) this.undoStack.at += d; for (const x of this.samples) x.t += d; this.open.clear(); this.sites.drop() }
  /** Brings the world to the time of the device: lives through everything that happened while the game was closed. */
  resume(now: number, actions: NativeAction[], skew = this.s.skew ?? 0) {
    const s = this.s; now = Math.round(now)
    // worlds of versions before 1.2 had a clock of their own; from now on they live by the clock of the device
    if (s.savedAt && s.time !== s.savedAt) this.move(s.savedAt - s.time)
    this.turned(skew); if (now < s.time) this.move(now - s.time); if (this.voice) this.voice.from = now - 12 * HOUR // the clock went back and nothing noticed it: nothing happens twice
    const from = s.time, mark = s.history.length ? s.history[s.history.length - 1].id : '', total = s.stats.total, span = now - from
    const a = actions.map(x => ({ id: x.id, act: x.act, at: Math.max(from, x.at) })).filter(x => x.at <= now).sort((x, y) => x.at - y.at)
    this.replaying = true; this.netStep = Math.max(HOUR, span / 24); this.netNext = this.recNext = 0; this.loadAt = 0
    // coarse at the beginning, then finer, so that the charts of the last hours and minutes have their usual detail
    const part = (to: number, step: number) => { const t = Math.max(from, to); if (t <= s.time) return; const due = a.filter(x => x.at >= s.time && x.at < t); this.flowEvery = this.recEvery = step; this.run(t, { step, actions: due, each: () => { this.away(); if (s.scenario && !s.scenario.done) this.tickScenario() } }) }
    part(now - 90 * MIN, clamp(span / 110, 5 * MIN, 4 * HOUR)); part(now - 10 * MIN, 2 * MIN); part(now, 15000)
    for (const x of a) if (x.at >= now) this.press(x)
    const cut = s.history.findIndex(h => h.id === mark)
    this.replaying = false; s.savedAt = 0; this.updateNet(); this.flow(); this.checkAchievements(); this.watched = s.time; this.prune()
    return { from, items: s.history.slice(cut + 1), spawned: s.stats.total - total }
  }
  private press(a: NativeAction) { if (a.act === 'by') this.detour(a.id); else this.fix(a.id) }

  // ------------------------------------------------------------------ player commands on objects
  /** Orders work on an object. Every job takes a realistic time. */
  private work(kind: Job['kind'], target: string, name: string, hours: [number, number], data: Record<string, unknown> = {}, key = '', quiet = false) {
    if (this.s.jobs.some(j => j.kind === kind && j.target === target && (j.data.key ?? '') === key)) { this.emit({ e: 'toast', text: 'Эта работа уже идёт', tone: 'info' }); return null }
    const h = hash01(`${target}${kind}${key}${this.s.nextId}`), ms = Math.round((hours[0] + (hours[1] - hours[0]) * h) * 60) * MIN, n = this.w.node(target)
    const j: Job = { id: `w${this.s.nextId++}`, kind, target, name, at: this.s.time, end: this.s.time + ms, data: { ...data, key }, ...(n ? { lat: n.lat, lon: n.lon } : {}) }
    this.s.jobs.push(j); if (!quiet) this.emit({ e: 'toast', text: `${name}: готово примерно через ${duration(ms)}`, tone: 'info' }); return j
  }
  private finish(j: Job) {
    const id = j.target, d = j.data as Record<string, never>, n = this.w.node(id), c = this.w.cable(id)
    if (j.kind === 'dc') { this.addDc(j); return } if (j.kind === 'cable') { this.addCable(j); return } if (j.kind === 'sats') { this.addSats(j); return }
    if (j.kind === 'bulk') { this.doBulk(d.action, d.filter); return }
    if (!n && !c) return
    if (j.kind === 'level') { const k = d.key as 'boost' | 'shield' | 'cool'; if (c) { if (k !== 'cool') this.setCable(id, { [k]: Math.min(3, this.cs(id)[k] + 1) }) } else this.setNode(id, { [k]: Math.min(3, this.ns(id)[k] + 1) }) }
    else if (j.kind === 'guard') { this.setNode(id, { def: { ...this.ns(id).def, [d.key]: true } }); this.invalidate() }
    else if (j.kind === 'adjust') this.setNode(id, { [d.key]: d.to })
    else if (j.kind === 'service') { if (c) this.setCable(id, { wear: 0.02 }); else this.setNode(id, { wear: 0.02 }) }
    else if (j.kind === 'restart') this.setNode(id, { wear: Math.max(0.02, this.ns(id).wear - 0.05) })
    else if (j.kind === 'software') { const was = this.ns(id).sw; this.setNode(id, { sw: d.to, swPrev: (d.to as number) > was ? was : -1 }) }
    this.invalidateSoft(); this.emit({ e: 'job', id: j.id, text: `${this.name(id)}: ${j.name.toLowerCase()}, готово` })
  }
  private invalidateSoft() { this.dirty = true }
  repair(id: string) { const i = this.incidentAt(id); if (i) { this.fix(i.id); return } this.work('service', id, 'Профилактика', this.w.cable(id) ? [48, 120] : [1, 4]) }
  restart(id: string) {
    const i = this.incidentAt(id); if (i) { this.fix(i.id, KINDS[i.kind].methods.some(m => m.id === 'remote') ? 'remote' : undefined); return }
    if (!this.w.cable(id)) this.work('restart', id, 'Перезапуск серверов по очереди', [5 / 60, 0.25])
  }
  level(id: string, key: 'boost' | 'shield' | 'cool') {
    const c = this.w.cable(id), cur = c ? (key === 'cool' ? 3 : this.cs(id)[key]) : this.ns(id)[key]
    if (cur >= 3) { this.emit({ e: 'toast', text: 'Уже на максимуме', tone: 'info' }); return }
    const hours: [number, number] = key === 'cool' ? [2, 8] : key === 'boost' ? (c ? [120, 336] : [24, 72]) : c ? [24, 72] : [1, 4]
    if (this.work('level', id, { boost: c ? 'Новая аппаратура на берегу' : 'Новые стойки', shield: c ? 'Патруль и предупреждения судам' : 'Защитные фильтры', cool: 'Дополнительное охлаждение' }[key], hours, {}, key)) this.s.stats.spent += key === 'boost' ? 25 : 6
  }
  software(id: string, dir: 1 | -1) {
    const n = this.ns(id); if (dir > 0 && n.sw >= SW.length - 1) { this.emit({ e: 'toast', text: 'Уже самая новая версия', tone: 'info' }); return }
    if (dir < 0 && n.swPrev < 0) { this.emit({ e: 'toast', text: 'Откатывать пока нечего', tone: 'info' }); return }
    const i = this.incidentAt(id); if (dir < 0 && i?.kind === 'update') { this.fix(i.id, 'rollback'); return }
    if (dir > 0 && this.rand() < 0.08 && !n.maint && !i && KINDS.update.targets.includes(this.w.node(id)!.t)) { this.trigger('update', id); return }
    this.work('software', id, dir > 0 ? `Обновление до ${SW[n.sw + 1]}` : `Возврат к ${SW[n.swPrev]}`, [0.35, 1.2], { to: dir > 0 ? n.sw + 1 : n.swPrev })
  }
  adjust(id: string, key: 'redun' | 'staff' | 'gens' | 'racks' | 'links' | 'prio', d: number) {
    if (this.w.cable(id)) { if (key === 'prio') this.setCable(id, { prio: clamp(this.cs(id).prio + d, -1, 1) }); return }
    const n = this.ns(id), lim = { redun: [1, 4], staff: [1, 400], gens: [0, 16], racks: [0, 20], links: [0, 10], prio: [-1, 1] }[key], to = clamp(n[key] + d, lim[0], lim[1]); if (to === n[key]) return
    if (key === 'prio') { this.setNode(id, { prio: to }); return }
    const w = { redun: ['Запасные линии питания и связи', [72, 240]], staff: ['Новая смена инженеров', [24, 72]], gens: ['Доставка генераторов', [24, 96]], racks: ['Монтаж стоек', [24, 72]], links: ['Новые каналы связи', [12, 48]] }[key] as [string, [number, number]]
    if (this.work('adjust', id, w[0], w[1], { to }, key)) this.s.stats.spent += d > 0 ? 1 : 0
  }
  maintain(id: string) {
    const on = !this.ns(id).maint; this.setNode(id, { maint: on, ...(on ? { wear: 0.02 } : {}) }); this.invalidate()
    this.emit({ e: 'toast', text: on ? 'Режим обслуживания: людей переводят на соседей' : 'Обслуживание закончено, узел снова в работе', tone: 'info' })
  }
  private bulkList(f: string) { return this.w.nodes.filter(x => f === 'all' || x.t === f || x.p === f || x.cc === f) }
  bulk(action: 'cool' | 'shield' | 'boost' | 'repair' | 'update', filter: string) {
    const n = this.bulkList(filter).length, name = { cool: 'Охлаждение', shield: 'Защита', boost: 'Новые стойки', repair: 'Профилактика', update: 'Обновление ПО' }[action]
    if (this.work('bulk', 'bulk', `${name}: объектов ${int(n)}`, action === 'boost' ? [72, 168] : [12, 48], { action, filter }, action + filter)) this.s.stats.spent += n * 0.8
  }
  private doBulk(action: 'cool' | 'shield' | 'boost' | 'repair' | 'update', filter: string) {
    const l = this.bulkList(filter); for (const x of l) { const st = this.ns(x.id); this.s.nodes[x.id] = { ...this.s.nodes[x.id], ...(action === 'repair' ? { wear: 0.02 } : action === 'update' ? { sw: Math.min(SW.length - 1, st.sw + 1), swPrev: st.sw } : { [action]: Math.min(3, st[action] + 1) }) } }
    this.dirty = true; this.emit({ e: 'job', id: 'bulk', text: `Готово: объектов обработано ${int(l.length)}` })
  }
  setRule(r: Rule) { const k = this.s.rules.findIndex(x => x.id === r.id); if (k < 0) this.s.rules.push(r); else this.s.rules[k] = r; this.dirty = true }
  delRule(id: string) { this.s.rules = this.s.rules.filter(r => r.id !== id); this.dirty = true }
  private applyRules() {
    for (const r of this.s.rules) {
      if (!r.on) continue; const hit = (v: number) => (r.op === '>' ? v > r.value : v < r.value); let n = 0
      if (r.metric === 'incident') { for (const i of this.s.incidents) if (!i.start && hit(i.impact.people / 1e6)) { this.fix(i.id); n++ } }
      else if (r.metric === 'offline') { if (hit((this.totalOffline / Math.max(1, this.totalDemand)) * 100)) for (const i of this.s.incidents) if (!i.start) { this.fix(i.id); n++ } }
      else if (r.metric === 'load') {
        const l = this.net.last?.load; if (l) { const seen = new Set<number>(); l.forEach((v, e) => { const c = this.w.edges[e].cable; if (c >= 0 && hit(v * 100)) seen.add(c) }); if (r.action === 'reroute') n = seen.size ? 1 : 0; else if (r.action === 'boost') for (const c of seen) { const id = this.w.cables[c].id; if (this.cs(id).boost < 3 && !this.s.jobs.some(j => j.target === id)) { this.level(id, 'boost'); n++ } } }
      } else for (const x of this.w.nodes) {
        if (n >= 12) break; if (x.t === 'land' || x.t === 'net') continue
        const v = r.metric === 'temp' ? this.load.temp[this.w.nodeIdx.get(x.id)!] : this.ns(x.id).wear * 100; if (!hit(v)) continue; const st = this.ns(x.id)
        if (this.s.jobs.some(j => j.target === x.id)) continue
        if (r.action === 'maintain') { if (st.wear > 0.03) { this.repair(x.id); n++ } } else if ((r.action === 'cool' || r.action === 'shield' || r.action === 'boost') && st[r.action] < 3) { this.level(x.id, r.action); n++ }
      }
      if (n) r.hits += n
    }
  }
  /** Live technical state of a node. Every figure follows from the requests that reach it. */
  view(id: string) {
    const k = this.w.nodeIdx.get(id)!, n = this.w.nodes[k], L = this.load, st = this.ns(id), inc = this.incidentAt(id), x = this.nodeInput(k), cpu = L.cpu[k], temp = L.temp[k], h = hash01(id + 'm'), c = this.w.siteCountry[n.s], hour = c >= 0 ? localHour(this.data.countries[c], this.s.time) : 12
    const backup = n.t === 'cloud' || n.t === 'dc' ? Math.max(0, 1 - Math.abs(hour - 3) / 2) : 0 // copies are made between one and five at night
    const on = x.avail > 0.001 && L.load[k] > 0, dark = inc?.kind === 'power' && this.hw(inc) > 0.4, cooling = 0.18 + Math.max(0, temp - 26) * 0.012 + st.cool * 0.02
    const net = on ? clamp(cpu * 0.82 + backup * 0.22 + (inc?.atk ? valueAt(courseOf(inc), courseOf(inc).mal, this.s.time) * 0.4 : 0), 0, 1) : 0, peak = n.t === 'ix' ? (n.tb ?? 1) / 0.72 : (n.srv * (n.t === 'cdn' ? 6 : 1.1)) / 1000
    return { load: cpu, asked: L.load[k], cpu, mem: on ? clamp(0.32 + h * 0.18 + cpu * 0.42, 0, 1) : 0, disk: on ? clamp(0.12 + cpu * 0.4 + backup * 0.42 + (inc?.kind === 'disk' ? this.hw(inc) * 0.4 : 0), 0, 1) : 0, net, store: clamp(0.35 + h * 0.45 - st.racks * 0.02, 0.05, 1), rps: n.srv * x.avail * x.cap * cpu * (n.t === 'dns' ? 9000 : n.t === 'cdn' ? 2200 : 650), users: L.users[k], temp, tbps: peak * net * x.cap, peakTbps: peak * x.cap, cut: this.cutShare(id), power: !on || dark ? 0 : 1, mw: +((n.srv * 0.00042 + 0.02) * (on ? (0.42 + cpu * 0.58) * (1.04 + cooling) : 0.03)).toFixed(3), usual: L.normal(k, this.s.time), hw: inc ? this.hw(inc) : 0 }
  }
  services() {
    const live = this.s.journal.filter(e => !e.b), sevOf = new Map([...this.s.incidents.map(i => [i.id, this.loss(i)] as const), ...Object.entries(this.s.offs).map(([id, x]) => [x.j, this.offFactor(id)] as const)])
    return SERVICES.map(v => {
      let lost = 0, best = 0, why = 'всё в порядке'
      for (const e of live) { if (!this.w.node(e.t)) continue; const k = this.journal.weight(e, 's:' + v.id) * (sevOf.get(e.i) ?? 1); lost += k; if (k > best && k > 0.004) { best = k; const n = this.w.node(e.t)!; why = inService(v, n) ? 'сбой в своих дата-центрах' : n.t === 'dns' ? 'не отвечает DNS' : 'сбой у CDN' } }
      return { id: v.id, name: v.name, health: clamp(1 - lost, 0, 1), why }
    })
  }

  // ------------------------------------------------------------------ breaking and mending sites by hand
  /** Breaks a whole site ("youtube") or one function ("youtube:upload"). */
  breakSite(key: string) {
    const [a, f] = key.split(':'), i = APPS.findIndex(x => x.id === a), b = (this.s.breaks ??= {}); if (i < 0) return
    if (b[key]) { if (b[key].up) { delete b[key].up; this.sites.drop() } return }
    const name = f ? `${APPS[i].name}: ${this.fnName(key)}` : APPS[i].name, j = `m${this.s.nextId++}`; b[key] = { at: this.s.time, j }; this.sites.drop(); const e = this.sites.model.app(i, this.sites.model.health([{ id: 'a:' + key, kind: 'break', k: 1, hit: [] }]), this.s.time).e
    this.s.journal.push({ i: j, t: 'a:' + key, k: 'off', a: this.s.time, b: 0, w: 1, m: 1, eff: 0, h: [], ws: 0, c: [], p: 0, n: f ? `Функция сломана вручную: ${name}` : `Сайт сломан вручную: ${name}`, ap: [[i, Math.min(1, round4(e))]] })
    this.voice?.brief(`${name}: ${f ? 'функция сломана' : 'сайт не работает'}`, 'Его сломали нарочно, в режиме «Хаос». Починить можно на экране сайта.'.replace('Его', f ? 'Её' : 'Его'), 'a:' + a)
  }
  fnName(key: string) { const [a, f] = key.split(':'), d = APPS.find(x => x.id === a); return d ? fnsOf(d).find(x => x.id === f)?.name ?? '' : '' }
  /** Mending takes a while and people come back gradually. */
  mendSite(key: string) { const x = this.s.breaks?.[key]; if (!x || x.up) return; const ms = this.sites.repairMs(key); x.up = { a: this.s.time, b: this.s.time + ms }; this.emit({ e: 'toast', text: `Чиним. Всё заработает примерно через ${duration(Math.ceil(ms / MIN) * MIN)}`, tone: 'ok' }) }
  private healed(key: string) {
    const x = this.s.breaks![key], e = this.entry(x.j), [a] = key.split(':'), name = APPS.find(y => y.id === a)?.name ?? a; if (e) e.b = this.s.time; delete this.s.breaks![key]
    this.voice?.brief(`${name} снова в строю`, key.includes(':') ? `Функция «${this.fnName(key)}» снова работает.` : 'Сайт открывается, люди возвращаются.', 'a:' + a); this.emit({ e: 'job', id: 'a:' + a, text: `${name} снова работает` })
  }
  /** Shares of the sites for objects that were just switched off together. */
  private noteSites(ids: string[]) { const l = ids.filter(id => this.s.offs[id]); if (!l.length) return; const m = this.sites.splitOffs(l); for (const [id, ap] of m) { const e = this.entry(this.s.offs[id].j); if (e && ap.length) e.ap = ap } }

  // ------------------------------------------------------------------ switching things off by hand
  isOn(id: string) { return id.startsWith('c:') ? !this.s.offs[id] : this.w.cable(id) ? this.cs(id).on : this.ns(id).on }
  /** Racks hold 40 servers, halls up to 120 racks. */
  layout(id: string) { const srv = this.w.node(id)!.srv, racks = Math.ceil(srv / 40), halls = Math.ceil(racks / 120); return { srv, racks, halls } }
  private cutServers(id: string, cut = this.s.nodes[id]?.cut): number {
    if (!cut?.length) return 0
    const { srv } = this.layout(id), set = new Set(cut); let n = 0
    const size = (from: number, len: number) => Math.max(0, Math.min(srv, from + len) - from)
    for (const k of cut) { const [h, r, x] = k.split('.').map(Number); if (r === undefined) n += size(h * 4800, 4800); else if (set.has(`${h}`)) continue; else if (x === undefined) n += size(h * 4800 + r * 40, 40); else if (!set.has(`${h}.${r}`)) n++ }
    return n
  }
  cutShare(id: string) { return this.cutServers(id) / Math.max(1, this.w.node(id)?.srv ?? 1) }
  private offOf(id: string, w: number): ManualOff {
    const at = this.s.offs[id]?.at ?? this.s.time
    if (id.startsWith('c:')) { const c = this.data.countries.findIndex(x => 'c:' + x.cc === id); return { at, w: 1, servers: 0, by: [[c, 0.97]], j: '' } }
    const keep = this.offline; this.offline = new Float64Array(keep.length); const im = this.impact('off', id, -1); this.offline = keep
    const n = this.w.node(id); return { at, w, servers: n ? Math.round(n.srv * w) : im.servers, by: im.by.map(([c, p]) => [c, round4((p / Math.max(1, this.demand[c])) * w)]), j: '' }
  }
  /** How much of a switched-off object is still off while it starts again, 1..0. */
  offFactor(id: string, t = this.s.time) { const u = this.s.offs[id]?.up; return u ? 1 - u.rel * clamp((t - u.a) / Math.max(1, u.b - u.a), 0, 1) : 1 }
  booting = false
  private recomputeShares() { const o = new Float64Array(this.data.countries.length), q = new Float64Array(o.length); for (const id in this.s.offs) { const k = this.offFactor(id), srv = this.isServerSide(id); for (const [c, v] of this.s.offs[id].by) { o[c] = Math.min(0.97, o[c] + v * k); if (srv) q[c] += v * k } } this.offShare = o; this.offServe = q }
  private recomputeOffs() { this.booting = Object.values(this.s.offs).some(x => x.up); this.recomputeShares(); this.recount() }
  private track(id: string, w: number, title: string) {
    const s = this.s, open = s.journal.find(e => e.m && !e.b && e.t === id); if (open) { if (open.w === w) return; open.b = s.time; if (open.b === open.a) s.journal.splice(s.journal.indexOf(open), 1) }
    if (w <= 0) { delete s.offs[id]; return }
    const off = this.offOf(id, w), j = `m${s.nextId++}`; off.j = j; s.offs[id] = off; let ppl = 0; for (const [c, v] of off.by) ppl += v * this.demand[c]
    s.journal.push({ i: j, t: id, k: 'off', a: s.time, b: 0, w, m: 1, eff: 0, h: [], ws: ppl / Math.max(1, this.totalDemand), c: off.by.slice(0, 60), p: Math.round(ppl), n: title })
  }
  private applySwitch(id: string) {
    if (id.startsWith('c:')) return; const on = this.isOn(id), part = this.w.cable(id) ? 0 : this.cutShare(id), nm = this.name(id)
    this.track(id, on ? part : 1, on ? `Выключена часть: ${nm}` : `Выключено вручную: ${nm}`)
  }
  /** Switching on takes a realistic time: minutes for a server, up to two hours for a large region. */
  bootMs(id: string, key?: string) {
    const h = hash01(id + (key ?? '') + this.s.time), n = this.w.node(id), [a, b] = n?.mine ? [1, 3] : key ? [[20, 40], [8, 18], [5, 12]][key.split('.').length - 1] : id.startsWith('c:') ? [60, 110] : this.w.cable(id) ? [10, 25] : n && (n.t === 'cloud' || n.t === 'dc') ? [30 + 12 * Math.max(0, Math.log10(n.srv) - 3), 60 + 14 * Math.max(0, Math.log10(n.srv) - 3)] : n?.t === 'sat' ? [30, 60] : [10, 35]
    return Math.round((a + (b - a) * h) * MIN)
  }
  private startUp(id: string, ms: number, cut: string[] | undefined, rel: number) { const o = this.s.offs[id]; if (!o) return; const old = o.up, b = Math.max(this.s.time + ms, old?.b ?? 0); o.up = { a: old ? old.a : this.s.time, b, cut, rel }; this.booting = true }
  /** The object has finished starting. */
  private arrive(id: string) {
    const u = this.s.offs[id].up!, nm = id.startsWith('c:') ? this.data.countries.find(c => 'c:' + c.cc === id)?.name ?? '' : this.name(id); delete this.s.offs[id].up; const e = this.entry(this.s.offs[id].j); if (e) e.h.push(u.a, u.a - e.a)
    if (id.startsWith('c:')) this.track(id, 0, ''); else { if (this.w.cable(id)) this.setCable(id, { on: true }); else this.setNode(id, { on: true, cut: u.cut?.length ? u.cut : undefined }); this.applySwitch(id) }
    this.recomputeOffs(); this.dirty = true; this.emit({ e: 'job', id, text: `${nm}: снова работает` })
  }
  /** What will happen if these objects are switched off: people and devices that lose service, on top of current outages. */
  forecast(ids: string[]) {
    const C = this.data.countries, add = new Float64Array(C.length); let servers = 0
    for (const id of ids) { if (!this.isOn(id)) continue; const o = this.offOf(id, 1 - (this.w.node(id) ? this.cutShare(id) : 0)); servers += o.servers; for (const [c, v] of o.by) add[c] += v; this.assumed.push(id) }
    const hits = this.sites.forecast(ids.filter(id => this.isOn(id)).map(id => ({ id, w: 1, by: this.offOf(id, 1).by })))
    this.assumed = []; let people = 0, devices = 0; for (let c = 0; c < C.length; c++) { const p = Math.max(0, Math.min(this.demand[c] * 0.97 - this.offline[c], add[c] * this.demand[c])); people += p; devices += p * C[c].dev }
    return { people: Math.round(people), devices: Math.round(devices), servers, sites: hits.map(({ id, name, world, worst, n, where }) => ({ id, name, world, worst, n, where })) }
  }
  groupIds(g: string): string[] {
    if (g.startsWith('c:')) { const cc = g.slice(2); return [...this.w.nodes.filter(n => n.cc === cc && n.t !== 'sat').map(n => n.id), g] }
    if (g.startsWith('p:')) { const p = g.slice(2); return this.w.nodes.filter(n => groupOf(n) === p).map(n => n.id) }
    if (g === 'cables') return this.w.cables.map(c => c.id)
    return [g]
  }
  switchObjects(ids: string[], on: boolean, label: string) {
    const prev: Prev = {}; let n = 0, longest = 0
    for (const id of ids) {
      const off = this.s.offs[id], full = off && off.w === 1
      if (on ? !off || (off.up && !off.up.cut?.length) : full && !off.up) continue
      prev[id] = this.keep(id); n++
      if (on) { const ms = this.bootMs(id); longest = Math.max(longest, ms); this.startUp(id, ms, undefined, 1) }
      else if (full && off.up) delete off.up
      else if (id.startsWith('c:')) this.track(id, 1, `Страна отключена вручную: ${this.data.countries.find(c => 'c:' + c.cc === id)?.name}`)
      else { if (this.w.cable(id)) this.setCable(id, { on: false }); else this.setNode(id, { on: false }); this.applySwitch(id) }
    }
    if (n && !on) this.noteSites(Object.keys(prev))
    if (n) this.afterSwitch(prev, on ? `${label}: ${n > 1 ? 'всё заработает' : 'заработает'} примерно через ${duration(Math.ceil(longest / MIN) * MIN)}` : label); return n
  }
  private keep(id: string) { const n = this.s.nodes[id]; return { on: this.isOn(id), cut: n?.cut, off: this.s.offs[id] ? structuredClone(this.s.offs[id]) : null } }
  private cutWith(id: string, base: string[] | undefined, key: string, on: boolean): string[] {
    const cut = new Set(base ?? []), bits = key.split('.').map(Number)
    for (const k of [...cut]) if (k === key || k.startsWith(key + '.')) cut.delete(k)
    if (!on) { if (!(bits.length > 1 && cut.has(`${bits[0]}`)) && !(bits.length > 2 && cut.has(`${bits[0]}.${bits[1]}`))) cut.add(key); return [...cut] }
    // switching a part back on inside something larger that is off: split the larger part first
    const { racks, srv } = this.layout(id), split = (parent: string, n: number) => { if (cut.has(parent)) { cut.delete(parent); for (let i = 0; i < n; i++) cut.add(`${parent}.${i}`) } }
    if (bits.length > 1) split(`${bits[0]}`, Math.min(120, racks - bits[0] * 120))
    if (bits.length > 2) split(`${bits[0]}.${bits[1]}`, Math.min(40, srv - (bits[0] * 120 + bits[1]) * 40))
    cut.delete(key); return [...cut]
  }
  /** Switches a hall ("3"), a rack ("3.17") or one server ("3.17.5"). Off is immediate, on takes minutes. */
  switchPart(id: string, key: string, on: boolean, label: string) {
    const prev = { [id]: this.keep(id) }, st = this.ns(id), off = this.s.offs[id], pending = off?.up ? off.up.cut ?? [] : null
    if (!on) { const up = off?.up; this.setNode(id, { cut: this.cutWith(id, st.cut, key, false) }); this.applySwitch(id); this.noteSites([id]); if (up && this.s.offs[id]) this.startUp(id, up.b - this.s.time, this.cutWith(id, pending!, key, false), this.relOf(id, this.cutWith(id, pending!, key, false))); this.afterSwitch(prev, label); return }
    if (!off || !st.on) return
    const next = this.cutWith(id, pending ?? st.cut, key, true), ms = this.bootMs(id, key); this.startUp(id, ms, next, this.relOf(id, next)); this.afterSwitch(prev, `${label}: заработает примерно через ${duration(Math.ceil(ms / MIN) * MIN)}`)
  }
  private relOf(id: string, next: string[]) { return clamp(1 - this.cutServers(id, next) / Math.max(1, this.cutServers(id)), 0, 1) }
  private afterSwitch(prev: Prev, label: string) { this.undoStack = { label, prev, at: this.s.time }; this.invalidate(); this.recomputeOffs(); this.updateNet(); this.emit({ e: 'switched', label }) }
  get canUndo() { return !!this.undoStack }
  /** Takes back the last switch as if it had not been pressed. */
  undo() {
    const u = this.undoStack; if (!u) return; this.undoStack = null
    for (const id in u.prev) {
      const p = u.prev[id], nm = this.s.offs[id] || p.off
      if (!id.startsWith('c:')) { if (this.w.cable(id)) this.setCable(id, { on: p.on }); else this.setNode(id, { on: p.on, cut: p.cut }) }
      if (!nm) continue
      if (!p.off) this.track(id, 0, ''); else if (this.s.offs[id]?.w === p.off.w) this.s.offs[id].up = p.off.up; else { this.track(id, p.off.w, `Выключено вручную: ${id.startsWith('c:') ? id : this.name(id)}`); if (this.s.offs[id]) this.s.offs[id].up = p.off.up }
      if (this.s.offs[id] && !this.s.offs[id].up) delete this.s.offs[id].up
    }
    this.recomputeOffs(); this.updateNet()
  }
  allOn() { return this.switchObjects(Object.keys(this.s.offs), true, 'Всё включается обратно') }

  // ------------------------------------------------------------------ recorded measurements
  private vals = new Float32Array(0)
  record() {
    const w = this.w, r = this.net.last, C = this.data.countries, M = this.metrics, L = this.load; if (M.ids.length * CH !== this.vals.length) this.vals = new Float32Array(M.ids.length * CH)
    const v = this.vals, put = (id: string, a: number, b: number, c: number) => { const i = M.idx.get(id); if (i !== undefined) { v[i * CH] = a; v[i * CH + 1] = b; v[i * CH + 2] = c } }
    for (let i = 0; i < L.n; i++) put(w.nodes[i].id, L.cpu[i], L.temp[i], L.users[i] / L.peakUsers[i])
    for (const c of w.cables) { const x = this.cableNow(c.id); put(c.id, x.load, x.latency, x.cap ? Math.max(x.ab, x.ba) / x.cap : 0) }
    let l = 0; C.forEach((c, i) => { const max = (c.pop * c.share) / 100; put('c:' + c.cc, Math.min(1.3, L.countryLoad(i)), r?.latency[i] ?? 0, (this.demand[i] - this.offline[i]) / Math.max(1, max)); l += (r?.latency[i] ?? 0) * this.demand[i] })
    this.services().forEach((x, k) => put('s:' + x.id, L.svc[k], x.health * 1000, L.svcUsers[k] / 4e9))
    for (const id of M.ids) if (id.startsWith('p:')) { const g = L.groupLoad(id.slice(2)); put(id, g.load, g.temp, Math.min(2, g.users / 1e9)) }
    this.sites.now().forEach((x, i) => put('a:' + APPS[i].id, x.e, x.t, x.users / Math.max(1, APPS[i].mau * 6e4))); this.sites.now().forEach((x, i) => put('h:' + APPS[i].id, x.want ? x.hurt / x.want : 0, x.want / Math.max(1, APPS[i].mau * 6e4), 0))
    if (this.voice) { this.voice.feel(); const q = this.s.talk!; C.forEach((c, i) => put('m:c:' + c.cc, q.mood[i] / 100, q.trust[i], 0)); APPS.forEach((a, i) => put('m:a:' + a.id, q.moodA[i] / 100, q.trustA[i], 0)); put('m:world', this.voice.worldMood() / 100, this.s.trust, 0) }
    M.record(this.s.time, v, [this.online, this.totalOffline, this.worldTraffic(), l / Math.max(1, this.totalDemand), this.worldLoad(), this.serversDown])
  }

  // ------------------------------------------------------------------ building
  /** Only small objects changed: the network and everything measured so far stay. */
  private refit() { this.w = new World(this.data, this.s.custom); this.sites.model.w = this.w; this.sites.drop(); this.load = new LoadModel(this.w, this.load); this.net.w = this.w; this.journal = new Journal(this.s, this.w); for (const n of this.s.custom.nodes) this.metrics.addId(n.id); this.metrics.addId('p:mine'); this.s.rev = (this.s.rev ?? 0) + 1; this.recomputeOffs(); if (this.voice) { this.loadAt = 0; this.flow(); this.updateNet() } }
  /** Puts a small object anywhere: it works at once. */
  place(o: { preset: Preset; size: 0 | 1 | 2; lat: number; lon: number; name?: string }): string {
    const own = this.s.custom.nodes.filter(n => n.mine); if (own.length >= MINE_MAX) { this.emit({ e: 'toast', text: `Больше ${MINE_MAX} своих объектов поставить нельзя`, tone: 'bad' }); return '' }
    const at = spot(this.w, o.lat, o.lon), same = own.filter(n => n.mine!.preset === o.preset).length, id = `my:${this.s.nextId++}`, name = o.name?.trim().slice(0, 40) || `${PRESETS[o.preset].name} ${at.far < 45 ? at.place : same + 1}`
    this.s.custom.nodes.push({ id, t: 'dc', p: 'custom', code: PRESETS[o.preset].name, name, city: at.place, cc: at.cc, s: at.s, lat: o.lat, lon: o.lon, dx: 0, dy: 0, srv: SIZES[o.size].srv, custom: true, mine: { preset: o.preset, size: o.size, link: at.link, at: this.s.time, place: at.place, power: at.link === 'sat' ? 'sun' : 'grid' } })
    this.setNode(id, { wear: 0.02, sw: SW.length - 1, staff: 1, gens: 0, redun: 1 }); this.invalidate(); this.refit(); this.s.stats.built++; this.s.stats.spent += [0.01, 0.4, 0.8][o.size]
    const n = this.w.node(id)!; if (own.filter(x => this.s.time - x.mine!.at < HOUR).length < 3) this.voice?.mine(n)
    this.emit({ e: 'toast', text: `«${name}» уже работает. Связь: ${at.link === 'sat' ? 'через спутник' : at.far < 45 ? at.place : `кабель до ${this.w.sites[at.s].name}, ${Math.round(at.far)} км`}`, tone: 'ok' }); this.emit({ e: 'built', id }); return id
  }
  /** Moving, resizing and renaming are immediate as well. */
  alter(id: string, o: { lat?: number; lon?: number; size?: 0 | 1 | 2; name?: string; preset?: Preset }) {
    const k = this.s.custom.nodes.findIndex(n => n.id === id && n.mine); if (k < 0) return; const n = { ...this.s.custom.nodes[k], mine: { ...this.s.custom.nodes[k].mine! } }
    if (o.lat !== undefined && o.lon !== undefined) { const at = spot(this.w, o.lat, o.lon); Object.assign(n, { lat: o.lat, lon: o.lon, s: at.s, cc: at.cc, city: at.place }); Object.assign(n.mine, { link: at.link, place: at.place, power: at.link === 'sat' ? 'sun' : 'grid' }) }
    if (o.size !== undefined) { n.mine.size = o.size; n.srv = SIZES[o.size].srv } if (o.preset) { n.mine.preset = o.preset; n.code = PRESETS[o.preset].name } if (o.name?.trim()) n.name = o.name.trim().slice(0, 40)
    this.s.custom.nodes[k] = n; this.invalidate(); this.refit(); this.emit({ e: 'toast', text: o.lat !== undefined ? `«${n.name}» переехал и уже работает` : o.size !== undefined ? `Теперь это ${SIZES[o.size].name.toLowerCase()}, работает сразу` : 'Готово', tone: 'ok' })
  }
  /** List of own objects with what they do right now. */
  mine() {
    return this.s.custom.nodes.filter(n => n.mine).map(n => { const k = this.w.nodeIdx.get(n.id)!, L = this.load, inc = this.incidentAt(n.id), m = L.mine.find(x => x.i === k); return { id: n.id, name: n.name, preset: n.mine!.preset, size: n.mine!.size, link: n.mine!.link, power: n.mine!.power, place: n.mine!.place, on: this.isOn(n.id), off: this.s.offs[n.id]?.up?.b ?? 0, load: L.cpu[k], users: L.users[k], room: room(n.mine!), temp: L.temp[k], uptime: this.journal.stats(n.id).uptime, inc: inc?.id ?? '', atk: !!inc?.atk, near: (m?.near ?? []).slice(0, 4).map(([j]) => ({ id: this.w.nodes[j].id, name: this.w.nodes[j].name, load: L.cpu[j], relief: L.relief[j] })) } })
  }
  /** What an own object gives to the people right next to it: opening times of its sites without it and with it. */
  nearby(id: string) {
    const n = this.w.node(id); if (!n?.mine) return []; const c = this.data.countries.findIndex(x => x.cc === n.cc), p = PRESETS[n.mine.preset], L = this.load, k = this.w.nodeIdx.get(id)!, up = this.nodeInput(k).avail > 0.3, busy = Math.min(1, L.load[k]), gain = up ? (n.mine.preset === 'dns' ? 0.06 : n.mine.link === 'sat' ? 0.06 : 0.38) * (busy > 0.92 ? 0.4 : 1) : 0
    return APPS.map((a, i) => ({ a, i, w: c < 0 ? 0 : this.sites.model.want(i, c, this.s.time) })).filter(x => p.kinds.includes(x.a.kind) && x.w > 0).sort((a, b) => b.w - a.w).slice(0, 5).map(({ a, i }) => { const x = this.sites.now()[i]; return { id: 'a:' + a.id, name: a.name, before: x.ms[c], now: x.ms[c] * (1 - gain), st: x.st[c], ok: 1 - x.err[c] } })
  }
  private rebuild() { this.s.rev = (this.s.rev ?? 0) + 1; this.w = new World(this.data, this.s.custom); this.sites.model.w = this.w; this.sites.drop(); this.load = new LoadModel(this.w); this.loadAt = 0; this.net = this.newNet(); this.journal = new Journal(this.s, this.w); for (const id of this.entityIds()) this.metrics.addId(id); this.recomputeOffs(); this.flow(); this.updateNet() }
  private addSite(name: string, cc: string, lat: number, lon: number) {
    const S = this.w.sites.concat(), near = S.map((s, i) => [km(s.lat, s.lon, lat, lon), i]).sort((a, b) => a[0] - b[0])
    if (near[0][0] < 40) return near[0][1]
    const idx = this.data.sites.length + this.s.custom.sites.length; this.s.custom.sites.push({ name, cc, lat, lon })
    for (const [d, i] of near.slice(0, 2)) if (d < 3000) this.s.custom.land.push([idx, i, Math.round(d)])
    return idx
  }
  /** A large project with real stages. It takes years, like in life. */
  private project(kind: 'dc' | 'cable' | 'sats', name: string, years: [number, number], scale: number, stages: [string, number][], data: Record<string, unknown>, where: Partial<Job>) {
    const h = hash01(name + this.s.nextId), total = Math.round((years[0] + (years[1] - years[0]) * clamp(scale * 0.75 + h * 0.25, 0, 1)) * 365) * DAY, id = `w${this.s.nextId++}`
    this.s.jobs.push({ id, kind, target: '', name, at: this.s.time, end: this.s.time + total, stages: stages.map(([n, k], i) => ({ id: `${i}`, name: n, est: total * k, ms: total * k })), data, ...where }); this.voice?.brief(`Начата стройка: «${name}»`, `Работы займут примерно ${duration(total)}.`, '', { lat: where.lat ?? 0, lon: where.lon ?? 0 }); this.emit({ e: 'toast', text: `Стройка началась, готово примерно через ${duration(total)}`, tone: 'ok' }); return id
  }
  buildDc(name: string, city: string, cc: string, lat: number, lon: number, servers: number) { return this.project('dc', name, [1, 3], Math.log10(Math.max(1000, servers) / 1000) / 2.3, [['Участок и разрешения', 0.2], ['Фундамент и стены', 0.3], ['Электричество и охлаждение', 0.3], ['Монтаж серверов', 0.15], ['Проверка', 0.05]], { name, city, cc, lat, lon, servers }, { lat, lon }) }
  buildCable(name: string, a: { id?: string; s: number }, b: { id?: string; s: number }, pts: number[], length: number) { return this.project('cable', name, [2, 4], length / 14000, [['Изучаем дно', 0.2], ['Разрешения стран', 0.3], ['Завод делает кабель', 0.25], ['Судно укладывает кабель', 0.2], ['Проверка', 0.05]], { name, a, b, length }, { p: pts, lat: pts[0] / 100, lon: pts[1] / 100 }) }
  buildSats(name: string) { return this.project('sats', name, [0.4, 0.9], 0.5, [['Собираем спутники', 0.6], ['Готовим запуск', 0.25], ['Выводим на орбиту', 0.15]], { name }, {}) }
  private addDc(j: Job) {
    const { name, city, cc, lat, lon, servers } = j.data as { name: string; city: string; cc: string; lat: number; lon: number; servers: number }
    const s = this.addSite(city, cc, lat, lon), id = `my:${this.s.nextId++}`, k = this.s.custom.nodes.filter(n => n.s === s).length + (this.w.siteNodes[s]?.length ?? 0), r = 0.11 * Math.sqrt(k)
    this.s.custom.nodes.push({ id, t: 'dc', p: 'custom', code: city, name, city, cc, s, lat, lon, dx: r * Math.cos(k * 2.4), dy: r * Math.sin(k * 2.4), srv: servers, custom: true })
    this.done(id, servers / 900, `Открыт новый дата-центр «${name}». ${inCountryCap(cc, this.data.countries.find(c => c.cc === cc)?.name ?? '')} интернет станет быстрее.`)
  }
  private addCable(j: Job) {
    const id = `cable:my-${this.s.nextId++}`, { name, a, b, length } = j.data as { name: string; a: { id?: string; s: number }; b: { id?: string; s: number }; length: number }
    this.s.custom.cables.push({ id, name, year: new Date(this.s.time).getUTCFullYear(), km: length, cap: 400, owner: 'Вы', routed: length, segs: [{ a: a.s, b: b.s, km: length, p: j.p! }], lands: [a.id, b.id].filter(Boolean) as string[], custom: true })
    this.done(id, length * 0.03, `Проложен новый кабель «${name}»: ${int(length)} км.`)
  }
  private addSats(j: Job) { const id = `sat:${this.s.nextId++}`; this.s.custom.sats.push({ id, name: j.name, at: this.s.time, n: 60 }); this.done(id, 95, `На орбиту вышли 60 спутников «${j.name}». Удалённые места теперь лучше защищены от обрывов.`) }
  cancelJob(id: string) { this.s.jobs = this.s.jobs.filter(j => j.id !== id) }
  private done(id: string, cost: number, text: string) { this.s.stats.built++; this.s.stats.spent += cost; this.rebuild(); this.voice?.brief(text.split('.')[0], text, id); this.emit({ e: 'built', id }); this.emit({ e: 'toast', text: 'Построено!', tone: 'ok' }) }
  removeCustom(id: string) {
    this.invalidate()
    const c = this.s.custom, small = !!c.nodes.find(n => n.id === id)?.mine; c.nodes = c.nodes.filter(n => n.id !== id); c.cables = c.cables.filter(n => n.id !== id); c.sats = c.sats.filter(n => n.id !== id)
    this.s.incidents = this.s.incidents.filter(i => i.target !== id); this.s.fav = this.s.fav.filter(f => f !== id); delete this.s.nodes[id]; delete this.s.cables[id]; delete this.s.offs[id]; this.s.journal = this.s.journal.filter(e => e.t !== id); this.s.jobs = this.s.jobs.filter(j => j.target !== id); if (id.startsWith('my:') && small) this.refit(); else this.rebuild()
  }

  // ------------------------------------------------------------------ goals
  private checkAchievements() { if (!this.s.sandbox && !this.s.scenario?.done) return; for (const a of ACHIEVEMENTS) if (!this.s.ach[a.id] && a.check(this)) { this.s.ach[a.id] = this.s.time; this.emit({ e: 'ach', id: a.id }) } }
  startScenario(id: string) {
    const d = SCENARIOS.find(x => x.id === id)!; this.s.scenario = { id, step: 0, from: this.s.time, left: d.limit * MIN, score: 0, peak: 0, fixed: 0, goal: 0 }
    this.s.nextAt = this.s.nextAtk = Infinity; d.setup(this); this.updateNet(); this.recount()
  }
  private tickScenario() {
    const r = this.s.scenario!, d = SCENARIOS.find(x => x.id === r.id)!, passed = this.s.time - r.from
    r.left = d.limit * MIN - passed; r.peak = Math.max(r.peak, this.totalOffline)
    while (d.script[r.step] && d.script[r.step].at * MIN <= passed) d.script[r.step++].run(this)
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
  constructor(src: Sim, state: GameState) { super(src.w.data, state, src) }
  override dry(to: number, out: PlannedIncident[]) { super.dry(to, out) }
  override flow() { /* planning leaves the live load alone */ }
  override record() { /* and the recorded history */ }
  protected override siteShares() { return undefined }
  override updateNet() { return this.net.last! }
}
type Prev = Record<string, { on: boolean; cut?: string[]; off: ManualOff | null }>
const k_last = (s: Stage[]) => s.length - 1
const round4 = (v: number) => Math.round(v * 1e4) / 1e4
export const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v))

