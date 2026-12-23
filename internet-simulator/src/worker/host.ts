import data from '../data/world.json'
import { APP_IDX, APPS, fnsOf } from '../data/apps'
import { ACHIEVEMENTS } from '../sim/achievements'
import { SERVICES, DAY } from '../sim/journal'
import { KINDS } from '../sim/kinds'
import { localHour } from '../sim/load'
import { Metrics } from '../sim/metrics'
import { groupOf, PROVIDERS } from '../sim/names'
import { HOUR } from '../sim/repair'
import { buildNotes } from '../sim/notify'
import type { NotifySettings } from '../sim/settings'
import { newGame, Sim, type SimEvent } from '../sim/sim'
import type { Frequency, GameState, Incident, IncidentKind, Job, ManualOff, NativeAction, NewsItem, Rule, WorldData } from '../sim/types'
import { CLOSED, COMPLAIN } from '../sim/apps'
import { hitLine } from '../sim/sites'
import { getMetrics, putMetrics } from './db'

const world = data as unknown as WorldData
/** Fast picture of the world, sent several times a second. Typed arrays follow the order of world.nodes and of all cable sections. */
export interface Snap {
  time: number; speed: number; online: number; demand: number; offline: number; offlineDev: number; devices: number; serversDown: number; servers: number; trust: number; traffic: number; load: number; latency: number
  nodeLoad: Float32Array; nodeState: Uint8Array /* 0 ok, 1 incident, 2 off by hand, 3 starting, 4 maintenance */
  segLoad: Float32Array; segDown: Uint8Array /* 1 cut, 2 off by hand */
  users: Float32Array; off: Float32Array; latencyBy: Float32Array; loadBy: Float32Array
  apps: Uint8Array /* state of every site in the world: 0 fine, 1 slow, 2 partly down, 3 down */
  skip: { kind: string; id: string; from: number; end: number; fresh: number } | null; nextNote: number
  scenario: GameState['scenario']; events: SimEvent[]
  /** present only when something in them changed */ slow?: Slow
}
export interface Slow { incidents: Incident[]; jobs: Job[]; offs: Record<string, ManualOff>; news: NewsItem[]; fav: string[]; rules: Rule[]; freq: Frequency; mul: number; worldEvents: boolean; ach: Record<string, number>; custom: GameState['custom']; name: string; sandbox: boolean; intro: boolean; canUndo: boolean; bells: string[]; breaks: NonNullable<GameState['breaks']> }
export interface Away { from: number; to: number; items: GameState['history']; spawned: number }

const openSeries = (id: string, from: number, to: number) => { const e = new Map(sim.metrics.series(id, 0, from, to).map(p => [p.t, p.v])); return sim.metrics.series(id, 1, from, to).filter(p => (e.get(p.t) ?? 0) <= CLOSED) }

let sim: Sim, key = '', saveMetricsAt = 0, sig = '', evs: SimEvent[] = []
const uptimeCache = { at: -1, map: new Map<string, number>() }

function slowSig() { const s = sim.s; return [s.incidents.map(i => `${i.id}${i.start}${i.by}${i.crews}${i.stage}${i.method}${i.log.length}`), s.jobs.map(j => j.id), Object.keys(s.offs).map(k => k + (s.offs[k].up?.b ?? '') + s.offs[k].w), s.news.at(-1)?.id, s.fav, JSON.stringify(s.rules), s.freq, s.load, s.worldEvents, Object.keys(s.ach).length, s.custom.nodes.length, s.custom.cables.length, s.custom.sats.length, s.name, s.intro, sim.canUndo, s.bells, Object.entries(s.breaks ?? {}).map(([k, b]) => k + (b.up?.b ?? ''))].join('|') }
export function snap(force = false): Snap {
  const s = sim.s, w = sim.w, r = sim.net.last!, N = w.nodes.length, nodeState = new Uint8Array(N), E = w.edges.length, segLoad: number[] = [], segDown: number[] = []
  for (const id in s.offs) { const o = s.offs[id], k = w.nodeIdx.get(id); if (k !== undefined) nodeState[k] = o.up ? 3 : o.w === 1 ? 2 : 0; else if (id.startsWith('c:')) w.nodes.forEach((n, i) => { if ('c:' + n.cc === id && n.t !== 'sat') nodeState[i] = o.up ? 3 : 2 }) }
  for (const id in s.nodes) if (s.nodes[id].maint) nodeState[w.nodeIdx.get(id)!] = 4
  for (const i of s.incidents) { const k = w.nodeIdx.get(i.target); if (k !== undefined) nodeState[k] = 1 }
  for (let e = 0; e < E && w.edges[e].cable >= 0; e++) { const ed = w.edges[e], c = w.cables[ed.cable], off = s.offs[c.id]; segLoad.push(Math.min(1.2, r.load[e])); segDown.push(off ? (off.up ? 3 : 2) : sim.edgeCut(e) ? 1 : 0) }
  const C = world.countries, users = new Float32Array(C.length), off = new Float32Array(C.length); C.forEach((c, i) => { users[i] = (sim.demand[i] - sim.offline[i]) / Math.max(1, (c.pop * c.share) / 100); off[i] = sim.offline[i] / Math.max(1, sim.demand[i]) })
  let lat = 0; for (let i = 0; i < C.length; i++) lat += r.latency[i] * sim.demand[i]
  const now = slowSig(), slow: Slow | undefined = force || now !== sig ? { incidents: s.incidents, jobs: s.jobs, offs: s.offs, news: s.news, fav: s.fav, rules: s.rules, freq: s.freq, mul: s.load, worldEvents: s.worldEvents, ach: s.ach, custom: s.custom, name: s.name, sandbox: s.sandbox, intro: s.intro, canUndo: sim.canUndo, bells: s.bells ?? [], breaks: s.breaks ?? {} } : undefined
  sig = now; const events = evs.concat(sim.drain()); evs = []
  return { time: s.time, speed: s.speed, online: sim.online, demand: sim.totalDemand, offline: sim.totalOffline, offlineDev: sim.totalOfflineDev, devices: sim.devicesOnline(), serversDown: sim.serversDown, servers: w.totalServers, trust: s.trust, traffic: sim.worldTraffic(), load: sim.worldLoad(), latency: lat / Math.max(1, sim.totalDemand), nodeLoad: sim.load.cpu.slice(), nodeState, segLoad: Float32Array.from(segLoad), segDown: Uint8Array.from(segDown), users, off, latencyBy: r.latency.slice(), loadBy: Float32Array.from(C, (_, i) => Math.min(1, sim.load.countryLoad(i))), skip: sim.skip ? { kind: sim.skip.kind, id: sim.skip.id, from: sim.skip.from, end: sim.skipEnd(), fresh: s.stats.total - sim.skip.seen } : null, apps: Uint8Array.from(sim.sites.now(), a => a.world), nextNote: s.queue[0]?.at ?? s.nextAt, scenario: s.scenario, events, slow }
}
export function tick(real: number) { sim.tick(real) }
export const running = () => !!sim && !paused
let paused = true

const nameOf = (id: string) => id === 'world' ? 'Весь мир' : id.startsWith('c:') ? world.countries.find(c => 'c:' + c.cc === id)?.name ?? id : id.startsWith('p:') ? PROVIDERS[id.slice(2)] ?? id : id.startsWith('s:') ? SERVICES.find(v => 's:' + v.id === id)?.name ?? id : id.startsWith('a:') ? APPS[siteIdx(id)]?.name ?? id : sim.name(id)
const siteIdx = (id: string) => APP_IDX.get(id.startsWith('a:') ? id.slice(2) : id) ?? -1
/** What the load of an object is on an ordinary day at time `t`. */
function usualAt(id: string, t: number): number {
  const L = sim.load
  if (id === 'world' || id.startsWith('a:')) return -1
  if (id.startsWith('c:')) return L.normalCountry(world.countries.findIndex(x => 'c:' + x.cc === id), t)
  if (id.startsWith('s:')) return L.normalService(SERVICES.findIndex(v => 's:' + v.id === id), t)
  if (id.startsWith('p:')) { let u = 0, q = 0; sim.w.nodes.forEach((n, i) => { if (groupOf(n) === id.slice(2)) { const k = n.srv ** 0.5; u += L.normal(i, t) * k; q += k } }); return q ? u / q : 0 }
  return sim.w.cable(id) ? sim.cableNow(id, t).usual : L.normal(sim.w.nodeIdx.get(id)!, t)
}
/** Load, users and the usual value for anything that has a load. */
function live(id: string) {
  const t = sim.s.time, L = sim.load
  if (id === 'world') return { load: sim.worldLoad(), usual: -1, users: sim.online, traffic: sim.worldTraffic() }
  if (id.startsWith('a:')) { const a = sim.sites.now()[siteIdx(id)]; return { load: 0, usual: -1, users: a.users, traffic: 0 } }
  if (id.startsWith('c:')) { const c = world.countries.findIndex(x => 'c:' + x.cc === id); return { load: Math.min(1, L.countryLoad(c)), usual: usualAt(id, t), users: sim.demand[c] - sim.offline[c], traffic: L.traffic[c] * 1e-6 } }
  if (id.startsWith('s:')) { const k = SERVICES.findIndex(v => 's:' + v.id === id); return { load: Math.min(1, L.svc[k]), usual: usualAt(id, t), users: L.svcUsers[k], traffic: 0 } }
  if (id.startsWith('p:')) { const g = L.groupLoad(id.slice(2)); return { load: g.load, usual: usualAt(id, t), users: g.users, traffic: 0 } }
  if (sim.w.cable(id)) { const c = sim.cableNow(id); return { load: c.load, usual: c.usual, users: 0, traffic: Math.max(c.ab, c.ba) } }
  const v = sim.view(id); return { load: v.load, usual: v.usual, users: v.users, traffic: v.tbps }
}
function trend(id: string): number { const p = sim.metrics.series(id, id === 'world' ? 4 : 0, sim.s.time - 6 * 60000, sim.s.time); if (p.length < 4) return 0; const k = Math.max(1, p.length >> 2), a = p.slice(0, k).reduce((s, x) => s + x.v, 0) / k, b = p.slice(-k).reduce((s, x) => s + x.v, 0) / k; return b - a > 0.006 ? 1 : a - b > 0.006 ? -1 : 0 }
/** A world younger than a day has no full day of records yet, so the missing hours come from an ordinary day. */
const quiet = new Map<string, number>()
function usualPeak(id: string, until: number): number {
  const key = `${id}|${Math.floor(until / HOUR)}`, known = quiet.get(key); if (known !== undefined) return known
  let m = 0; for (let t = sim.s.time - DAY; t < until; t += 2 * HOUR) m = Math.max(m, usualAt(id, t)); if (quiet.size > 400) quiet.clear(); quiet.set(key, m); return m
}
const peak = (id: string) => { let m = sim.s.stats.since > sim.s.time - DAY ? usualPeak(id, sim.s.stats.since) : 0; for (const p of sim.metrics.series(id, id === 'world' ? 4 : 0, sim.s.time - DAY, sim.s.time)) m = Math.max(m, p.v); return Math.max(m, live(id).load) }
function allUptime() { if (Math.abs(sim.s.time - uptimeCache.at) > 60000 * 5 || uptimeCache.at < 0) { uptimeCache.at = sim.s.time; uptimeCache.map = sim.journal.allObjects() } return uptimeCache.map }

/** Everything the interface can ask for or order. */
export const api = {
  async start(o: { slot: string; state: string | null; now: number; actions: NativeAction[]; name: string; scenario?: string; away?: boolean }): Promise<Away | null> {
    let st: GameState | null = null; try { st = o.state ? JSON.parse(o.state) : null } catch { st = null }
    const fresh = !st; key = o.slot; st ??= newGame((o.now % 2147483647) | 0, o.scenario ? scenarioStart(o.scenario, o.now) : o.now, o.name, !o.scenario)
    let m: Metrics | null = null; if (!fresh) { const d = (await getMetrics(key)) as ReturnType<Metrics['export']> | undefined; if (d?.v === 2) try { m = Metrics.import(d) } catch { m = null } }
    sim = new Sim(world, st); if (m) { for (const id of sim.entityIds()) m.addId(id); sim.metrics = m } uptimeCache.at = -1; sig = ''; evs = []; saveMetricsAt = Date.now()
    sim.flow(); sim.updateNet(); let away: Away | null = null
    if (o.scenario) sim.startScenario(o.scenario)
    else if (sim.s.savedAt) { const r = sim.resume(o.now, o.actions); sim.events = []; away = { from: r.from, to: sim.s.time, items: r.items, spawned: r.spawned } }
    sim.record(); paused = false; return away
  },
  /** The game goes to the background: choose the future, return what has to be stored. */
  save(o: { now: number; set: NotifySettings; pause: boolean }): { state: string; plan: string } {
    const s = sim.s; if (o.pause) { paused = true; if (sim.skip) sim.stopSkip() }
    if (!s.sandbox) return { state: '', plan: '' }
    const planned = sim.plan(o.now), plan = JSON.stringify(buildNotes(sim, planned, o.set, o.now)), state = JSON.stringify(s)
    if (!o.pause) s.savedAt = 0
    if (o.pause || Date.now() - saveMetricsAt > 150000) { saveMetricsAt = Date.now(); void putMetrics(key, sim.metrics.export()) }
    return { state, plan }
  },
  back(o: { now: number; actions: NativeAction[] }): Away | null { paused = false; if (!sim.s.savedAt) return null; const r = sim.resume(o.now, o.actions); sim.events = []; return { from: r.from, to: sim.s.time, items: r.items, spawned: r.spawned } },
  speed(v: number) { sim.s.speed = v; if (sim.skip) sim.stopSkip() },
  skip(kind: 'inc' | 'job' | 'boot' | 'next' | 'by', id = '') { sim.startSkip(kind, id) }, stopSkip() { sim.stopSkip() },
  fix(id: string, method?: string) { sim.fix(id, method) }, fixAll() { return sim.fixAll() }, crews(id: string) { sim.moreCrews(id) }, bypass(target: string) { sim.bypass(target) },
  repair(id: string) { sim.repair(id) }, restart(id: string) { sim.restart(id) }, level(id: string, k: 'boost' | 'shield' | 'cool') { sim.level(id, k) },
  adjust(id: string, k: Parameters<Sim['adjust']>[1], d: number) { sim.adjust(id, k, d) }, software(id: string, d: 1 | -1) { sim.software(id, d) }, maintain(id: string) { sim.maintain(id) }, bulk(a: Parameters<Sim['bulk']>[0], f: string) { sim.bulk(a, f) },
  cancelJob(id: string) { sim.cancelJob(id) }, setRule(r: Rule) { sim.setRule(r) }, delRule(id: string) { sim.delRule(id) }, removeCustom(id: string) { sim.removeCustom(id) },
  group(g: string) { return sim.groupIds(g) }, forecast(ids: string[]) { return sim.forecast(ids) },
  switch(ids: string[], on: boolean, label: string) { return sim.switchObjects(ids, on, label) }, part(id: string, k: string, on: boolean, label: string) { sim.switchPart(id, k, on, label) }, undo() { sim.undo() }, allOn() { return sim.allOn() },
  trigger(kind: IncidentKind, target?: string) { return !!sim.trigger(kind, target) },
  fav(id: string) { const f = sim.s.fav, k = f.indexOf(id); if (k < 0) f.push(id); else { f.splice(k, 1); if (id.startsWith('a:')) sim.s.bells = (sim.s.bells ?? []).filter(x => 'a:' + x !== id) } },
  /** Own notifications of a favourite site. */
  bell(id: string) { const a = id.slice(2), b = sim.s.bells ?? []; if (b.includes(a)) sim.s.bells = b.filter(x => x !== a); else { sim.s.bells = [...b, a]; if (!sim.s.fav.includes(id)) sim.s.fav.push(id) } },
  breakSite(key: string) { sim.breakSite(key) }, mendSite(key: string) { sim.mendSite(key) },
  // ---- sites: everything below reads the same state of the model
  sites() {
    const t = sim.s.time, m = sim.sites.model, now = sim.sites.now()
    return APPS.map((a, i) => { const x = now[i], u = m.app(i, m.healthy, t); return { id: 'a:' + a.id, name: a.name, cat: a.cat, st: x.world, ms: x.t, usual: u.t, err: x.e, users: x.users, want: x.want, bad: x.bad, down: x.downC, spark: sim.metrics.series('a:' + a.id, 1, Math.max(sim.s.stats.since, t - HOUR), t).map(p => p.v) } })
  },
  /** One site in the whole world, and in one country if `cc` is given. */
  site(id: string, cc = '') {
    const i = siteIdx(id), t = sim.s.time, S = sim.sites, m = S.model, x = S.now()[i], a = APPS[i], usual = m.app(i, m.healthy, t), causes = S.causes(i), c = cc ? world.countries.findIndex(q => q.cc === cc) : -1, u = sim.journal.stats('a:' + a.id), slow = Math.max(0, x.t / usual.t - 1)
    const here = c < 0 ? null : (() => { const k = S.causes(i, c); return { cc, name: world.countries[c].name, st: x.st[c], err: x.err[c], ms: x.ms[c], usual: usual.ms[c], users: m.want(i, c, t) * (1 - x.err[c]), text: S.explain(i, c, k[0]), causes: k } })()
    return { id: 'a:' + a.id, name: a.name, by: a.by, est: !!a.est, mau: a.mau, st: x.world, ms: x.t, usual: usual.t, err: x.e, users: x.users, want: x.want, hurt: x.hurt, uptime: u.uptime, fails: u.n, slowC: x.slowC, partC: x.partC, downC: x.downC, text: S.explain(i, -1, causes[0]), causes, complaints: COMPLAIN(x.want, x.e, slow), map: x.st.slice(), msBy: x.ms.slice(), errBy: x.err.slice(), here }
  },
  siteFns(id: string, cc: string) { const i = siteIdx(id), c = world.countries.findIndex(q => q.cc === cc); return sim.sites.functions(i, c) },
  siteChain(id: string, cc: string) { return sim.sites.chain(siteIdx(id), world.countries.findIndex(q => q.cc === cc)) },
  /** History of one number of a site: open time, failures, people online, people affected, complaints a minute. */
  siteSeries(id: string, what: SiteMetric, span: number, end = 0) {
    const i = siteIdx(id), a = APPS[i], to = end || sim.s.time, from = Math.max(to - span, sim.s.stats.since), S = (x: string, k: number) => sim.metrics.series(x + a.id, k, from, to), users = (v: number) => v * a.mau * 6e4
    const usual = sim.sites.model.app(i, sim.sites.model.healthy, sim.s.time).t, out = { from: to - span, to, since: sim.s.stats.since }
    if (what === 'ms') return { ...out, p: openSeries(id, from, to) }; if (what === 'err') return { ...out, p: S('a:', 0) }; if (what === 'users') return { ...out, p: S('a:', 2).map(p => ({ t: p.t, v: users(p.v) })) }
    // charts recorded before 1.1.1 kept the people of an ordinary day in place of those online
    const want = new Map(S('h:', 1).map(p => [p.t, p.v])), e = new Map(S(what === 'hurt' ? 'h:' : 'a:', 0).map(p => [p.t, p.v])), ms = what === 'hurt' ? null : new Map(S('a:', 1).map(p => [p.t, p.v]))
    return { ...out, p: S('a:', 2).filter(p => e.has(p.t)).map(p => ({ t: p.t, v: want.get(p.t) || p.v })).map(p => ({ t: p.t, v: ms ? COMPLAIN(users(p.v), e.get(p.t)!, Math.max(0, (ms.get(p.t) ?? usual) / usual - 1)) : users(p.v) * e.get(p.t)! })) }
  },
  /** How the site opens for an ordinary person in a country, now or on a day without breakages. */
  probe(id: string, cc: string, before = false) {
    const i = siteIdx(id), c = world.countries.findIndex(q => q.cc === cc), S = sim.sites, m = S.model, x = before ? m.app(i, m.healthy, sim.s.time) : S.now()[i], k = before ? [] : S.causes(i, c), st = x.st[c]
    return { id: 'a:' + APPS[i].id, name: APPS[i].name, kind: APPS[i].kind, cc, country: world.countries[c].name, st, err: st === 9 ? 1 : x.err[c], ms: x.ms[c], usual: m.usualMs(i, c), fns: st === 9 ? [] : S.functions(i, c, before), text: before ? 'Так сайт открывается в обычный день, без поломок.' : S.explain(i, c, k[0]), dns: k[0]?.id.startsWith('p:dns') || k[0]?.kind === 'dns' }
  },
  /** Sites hit by an incident: what it did at first and how they feel now. */
  siteHits(inc: string) { const i = sim.s.incidents.find(x => x.id === inc); if (!i) return null; const l = sim.sites.ofIncidentHits(i), now = sim.sites.now(); return { line: hitLine(l), list: l.map(h => ({ id: 'a:' + h.id, name: h.name, world: h.world, worst: h.worst, n: h.n, where: h.where, now: now[h.i].world, bad: now[h.i].bad })) } },
  siteFnList(id: string) { return fnsOf(APPS[siteIdx(id)]).map(f => ({ id: f.id, name: f.name })) },
  world(o: { freq?: Frequency; load?: number; events?: boolean; name?: string; intro?: boolean }) { if (o.freq) sim.setFreq(o.freq); if (o.load) { sim.s.load = o.load; sim.invalidate(); sim.updateNet() } if (o.events !== undefined) { sim.s.worldEvents = o.events; sim.invalidate() } if (o.name) sim.s.name = o.name; if (o.intro !== undefined) sim.s.intro = o.intro },
  buildDc(name: string, city: string, cc: string, lat: number, lon: number, srv: number) { return sim.buildDc(name, city, cc, lat, lon, srv) },
  buildCable(name: string, a: string, b: string, p: number[], km: number) { const s = (id: string) => ({ id, s: sim.w.node(id)!.s }); return sim.buildCable(name, s(a), s(b), p, km) }, buildSats(name: string) { return sim.buildSats(name) },
  /** The card of a node, cable, country, provider or service. */
  card(id: string) {
    const l = live(id), cable = sim.w.cable(id), node = sim.w.node(id), u = sim.journal.stats(id)
    return { id, name: nameOf(id), ...l, trend: trend(id), peak: peak(id), on: node || cable || id.startsWith('c:') ? sim.isOn(id) : true, node: node ? { ...sim.view(id), st: sim.ns(id), layout: sim.layout(id), part: sim.cutShare(id) } : null, cable: cable ? { ...sim.cableNow(id), st: sim.cs(id) } : null, health: id.startsWith('s:') ? sim.services().find(v => 's:' + v.id === id)! : null, uptime: u.uptime, status: u.status, latency: id.startsWith('c:') ? sim.net.last!.latency[world.countries.findIndex(c => 'c:' + c.cc === id)] : 0, hour: node && node.t !== 'sat' ? localHour(world.countries.find(c => c.cc === node.cc)!, sim.s.time) : -1 }
  },
  cut(id: string) { return { cut: sim.ns(id).cut ?? [], on: sim.isOn(id), up: sim.s.offs[id]?.up ?? null, ...sim.layout(id) } },
  /** Measurements for the charts. metric: load, second, users; the world has online, offline, traffic, latency, load, servers. */
  series(ids: string[], metric: number, span: number, end = 0) { const to = end || sim.s.time, from = Math.max(to - span, sim.s.stats.since); return { from: to - span, to, since: sim.s.stats.since, lines: ids.map(id => ({ id, name: nameOf(id), p: metric === 1 && id.startsWith('a:') ? openSeries(id, from, to) : sim.metrics.series(id, metric, from, to) })) } },
  uptimeSeries(ids: string[], span: number, end = 0) { const to = end || sim.s.time, n = 60; return { from: to - span, to, since: sim.s.stats.since, lines: ids.map(id => ({ id, name: nameOf(id), p: sim.journal.bars(id, to - span, to, n).filter(b => b.up >= 0).map(b => ({ t: Math.min(to, (b.a + b.b) / 2), v: b.up })) })) } },
  uptime(id: string, span: number, bars: number) { const t = sim.s.time, from = span ? t - span : sim.s.stats.since; return { name: nameOf(id), stats: sim.journal.stats(id, from), total: sim.journal.stats(id), bars: sim.journal.bars(id, span ? from : sim.s.stats.since, t, bars), since: sim.s.stats.since } },
  marks(id: string, from: number) { return sim.journal.marks(id, from) },
  ranking(kind: 'sites' | 'nodes' | 'cables' | 'providers' | 'countries' | 'services') {
    const one = (id: string) => ({ id, name: nameOf(id), up: sim.journal.stats(id).uptime, n: sim.journal.stats(id).n })
    if (kind === 'nodes' || kind === 'cables') { const m = allUptime(), cable = kind === 'cables', all = (cable ? sim.w.cables : sim.w.nodes).map(x => ({ id: x.id, up: m.get(x.id) ?? 1 })).sort((a, b) => a.up - b.up); return { worst: all.slice(0, 15).filter(x => x.up < 1).map(x => one(x.id)), best: all.filter(x => x.up === 1).slice(0, 400).sort((a, b) => a.id.localeCompare(b.id)).slice(0, 10).map(x => one(x.id)), perfect: all.filter(x => x.up === 1).length, total: all.length } }
    const ids = kind === 'providers' ? [...new Set(sim.w.nodes.map(n => 'p:' + groupOf(n)))] : kind === 'sites' ? APPS.map(a => 'a:' + a.id) : kind === 'services' ? SERVICES.map(v => 's:' + v.id) : world.countries.map(c => 'c:' + c.cc), all = ids.map(one).sort((a, b) => a.up - b.up); return { worst: all.slice(0, 15).filter(x => x.up < 1), best: all.slice().reverse().slice(0, 10), perfect: all.filter(x => x.up === 1).length, total: all.length }
  },
  uptimeLayer() { const m = allUptime(); return { nodes: Float32Array.from(sim.w.nodes, n => m.get(n.id) ?? 1), cables: Float32Array.from(sim.w.cables, c => m.get(c.id) ?? 1), countries: Float32Array.from(world.countries, c => sim.journal.stats('c:' + c.cc).uptime) } },
  busiest() { return sim.busiest(30).map(x => ({ ...x, name: sim.label(x.id), usual: live(x.id).usual, trend: trend(x.id) })) },
  services() { return sim.services().map(v => ({ ...v, ...live('s:' + v.id) })) },
  statistics() {
    const s = sim.s, st = s.stats, d = Math.floor(s.time / DAY), day = (n: number) => st.days.filter(x => x.d > d - n), week = s.time - 7 * DAY, by = new Map<number, number>()
    for (const h of [...s.history.filter(h => h.end > week).map(h => h.countries), ...s.incidents.map(i => i.impact.by)]) for (const [c, p] of h) by.set(c, (by.get(c) ?? 0) + p)
    return { ...st, now: s.time, today: day(1)[0] ?? null, week: day(7), month: day(30), worldUptime: sim.journal.stats('world'), online: sim.online, devices: sim.devicesOnline(), servers: sim.w.totalServers, down: sim.serversDown, active: s.incidents.length, trust: s.trust, worst: [...by].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([c, p]) => ({ id: 'c:' + world.countries[c].cc, name: world.countries[c].name, people: p })), calm: s.time - st.lastBad, samples: sim.samples.slice(-120), rep: Object.entries(st.rep).map(([k, [n, r, b]]) => ({ kind: k as IncidentKind, name: KINDS[k as IncidentKind].name, n, repair: r / n, back: b / n })).sort((a, b) => b.n - a.n), history: s.history.slice(-60).reverse().map(h => ({ id: h.id, title: h.title, at: h.at, end: h.end, people: h.people, stars: h.stars, kind: h.kind, byPlayer: h.byPlayer })) }
  },
  historyItem(id: string) { return sim.s.history.find(h => h.id === id) ?? null },
  curve(id: string) { const i = sim.s.incidents.find(x => x.id === id); return i ? sim.curveOf(i, Math.max(sim.s.time, i.at + 60000)) : [] },
  achievements() { return ACHIEVEMENTS.map(a => ({ id: a.id, name: a.name, text: a.text, icon: a.icon, at: sim.s.ach[a.id] ?? 0 })) },
  grantAch(a: Record<string, number>) { Object.assign(sim.s.ach, a) },
  testNote() { return sim.s.time },
}
export type Api = typeof api
export type SiteMetric = 'ms' | 'err' | 'users' | 'hurt' | 'complain'
function scenarioStart(id: string, now: number) { const d = new Date(now); void id; const h = HOUR_OF[id] ?? 12; return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), h) }
import { SCENARIOS } from '../sim/scenarios'
const HOUR_OF: Record<string, number> = Object.fromEntries(SCENARIOS.map(s => [s.id, s.hour]))
