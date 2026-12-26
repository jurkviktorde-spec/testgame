import { APPS, FNS, APP_IDX } from '../data/apps'
import { AppModel, PROVIDER_MIN, type AppState, type FnValue, type Health, type Status, type Trouble } from './apps'
import { onlineDemand } from './demand'
import { plural } from './format'
import { groupOf, inCountry, PROVIDERS } from './names'
import { MIN } from './repair'
import { hash01 } from './rng'
import type { Sim } from './sim'
import type { Incident } from './types'

export interface Hit { where: string /* the country, if it is only one */; i: number; id: string; name: string; world: Status; worst: Status; n: number /* countries with that worst state */; e: number; hurt: number }
export interface Cause { id: string; kind: Trouble['kind']; inc?: string; ids?: string[]; text: string; score: number }
export interface Link { role: 'user' | 'isp' | 'dns' | 'cdn' | 'cable' | 'dc'; title: string; name: string; id: string; st: 0 | 1 | 2 | 3; note: string; cause?: Cause }
const round3 = (v: number) => Math.round(v * 1000) / 1000
/** Groups that are not a company, so their names are ordinary words inside a sentence. */
const COMMON = new Set(['ix', 'dns', 'net', 'land', 'sat', 'custom'])
const NETLIKE = new Set(['net', 'land', 'ix', 'dns', 'sat'])

/** Those who still have a way feel it too: detours are longer and fuller. */
const SLOW: Record<string, number> = { cable: 4, dns: 7, net: 6, land: 5, ix: 3, sat: 3 }

/** Connects the live world with the model of sites: collects what is wrong, keeps the current state, explains it. */
export class Sites {
  private states: AppState[] = []; private sig = '?'; private minute = NaN; private hp!: Health; private list: Trouble[] = []
  private hits = new Map<string, Hit[]>()
  constructor(private sim: Sim, readonly model: AppModel) {}

  // ------------------------------------------------------------------ what is wrong right now
  /** The trouble that an incident causes; `k` is the share of it that is still felt. */
  ofIncident(i: Incident, k: number): Trouble {
    const sim = this.sim, n = sim.w.nodeIdx.get(i.target), t: Trouble = { id: i.target, kind: i.kind, inc: i.id, k, hit: [] }, node = n === undefined ? null : sim.w.nodes[n], jam = i.kind === 'ddos' || i.kind === 'botnet' || i.kind === 'viral' || i.kind === 'overload'
    if (n !== undefined) t.hit.push([n, ...(i.atk?.acts.isolate && sim.hw(i) > 0.9 ? [0.97, 0.3] as [number, number] : AppModel.effect(i.kind, k))])
    if (i.atk) for (const x of i.atk.inf) { const q = sim.w.nodeIdx.get(x.id), v = k >= 1 ? 1 : sim.infected.get(x.id) ?? 0; if (q !== undefined && v) t.hit.push([q, ...AppModel.effect(i.kind, v * k * 0.5)]) }
    if (!node || NETLIKE.has(node.t)) { const C = sim.w.data.countries, soft = node?.t === 'ix' ? 0.6 : 1; t.by = i.impact.by.map(([c, p]) => [c, Math.min(0.95, (p / Math.max(1, onlineDemand(C[c], i.at))) * (jam ? 0.4 : 1) * soft)]); t.sea = !node; t.slow = jam ? 8 : SLOW[node?.t ?? 'cable'] ?? 4 }
    return t
  }
  private ofOff(id: string, w: number, by: [number, number][]): Trouble {
    const sim = this.sim, n = sim.w.nodeIdx.get(id), t: Trouble = { id, kind: 'off', k: w, hit: [], ids: [id] }, node = n === undefined ? null : sim.w.nodes[n]
    if (id.startsWith('c:')) { sim.w.nodes.forEach((x, k) => { if ('c:' + x.cc === id && x.t !== 'sat') t.hit.push([k, ...AppModel.effect('off', w)]) }); t.by = by }
    else if (n !== undefined) t.hit.push([n, ...AppModel.effect('off', w)])
    if (!id.startsWith('c:') && (!node || NETLIKE.has(node.t))) { const soft = node?.t === 'ix' ? 0.6 : 1; t.by = by.map(([c, v]) => [c, v * soft]); t.sea = !node; t.slow = SLOW[node?.t ?? 'cable'] ?? 4 }
    return t
  }
  /** Three or more objects of one owner that are off together are one cause: "AWS". */
  private grouped(l: Trouble[]): Trouble[] {
    const g = new Map<string, Trouble[]>(), out: Trouble[] = []
    for (const t of l) { const n = this.sim.w.node(t.id), k = t.id.startsWith('c:') ? t.id : n ? 'p:' + groupOf(n) : 'cables'; const x = g.get(k); if (x) x.push(t); else g.set(k, [t]) }
    for (const [k, x] of g) {
      if (x.length < PROVIDER_MIN) { out.push(...x); continue }
      const by = new Map<number, number>(); for (const t of x) for (const [c, v] of t.by ?? []) by.set(c, 1 - (1 - (by.get(c) ?? 0)) * (1 - v * t.k))
      out.push({ id: k, kind: 'off', k: 1, hit: x.flatMap(t => t.hit), by: by.size ? [...by] : undefined, sea: x[0].sea, slow: x[0].slow, ids: x.map(t => t.id) })
    }
    return out
  }
  offTroubles(extra: { id: string; w: number; by: [number, number][] }[] = []): Trouble[] { const s = this.sim.s; return this.grouped([...Object.keys(s.offs).filter(id => !extra.some(x => x.id === id)).map(id => this.ofOff(id, s.offs[id].w * this.sim.offFactor(id), s.offs[id].by.map(([c, v]) => [c, v / Math.max(0.05, s.offs[id].w)]))), ...extra.map(x => this.ofOff(x.id, x.w, x.by))]) }
  breakFactor(key: string, t = this.sim.s.time) { const u = this.sim.s.breaks?.[key]?.up; return u ? 1 - Math.min(1, Math.max(0, ((t - u.a) / Math.max(1, u.b - u.a) - 0.35) / 0.65)) : 1 }
  troubles(extra: { id: string; w: number; by: [number, number][] }[] = []): Trouble[] {
    const sim = this.sim, s = sim.s, out: Trouble[] = [], L = sim.load, busy = new Set<string>()
    for (const i of s.incidents) { busy.add(i.target); const k = sim.loss(i); if (k > 0.002) out.push(this.ofIncident(i, k)) }
    for (const id in s.nodes) if (s.nodes[id].maint) { const n = sim.w.nodeIdx.get(id); if (n !== undefined) out.push({ id, kind: 'off', k: 0.9, hit: [[n, 0.9, 0]], ids: [id] }) }
    out.push(...this.offTroubles(extra))
    for (const key in s.breaks) { const k = this.breakFactor(key); if (k > 0.002) out.push({ id: 'a:' + key, kind: 'break', k, hit: [] }) }
    for (let n = 0; n < L.n; n++) { const v = L.load[n]; if (v > 0.9 && L.cls[n] !== 'land' && L.cls[n] !== 'net' && !busy.has(sim.w.nodes[n].id)) { const x = Math.round(Math.min(1.6, v) * 25) / 25; out.push({ id: sim.w.nodes[n].id, kind: 'load', k: 1, hit: [[n, x > 1 ? Math.min(0.5, (1 - 1 / x) * 0.7) : 0, Math.min(3, (x - 0.88) * 9)]] }) } }
    const q = sim.net.last?.quality, jam: [number, number][] = []; if (q) for (let c = 0; c < q.length; c++) if (q[c] > 0 && q[c] < 0.94) jam.push([c, Math.round((1 / Math.max(0.25, q[c]) - 1) * 20) / 20])
    if (jam.length) out.push({ id: 'jam', kind: 'jam', k: 0.02, hit: [], by: jam, slow: 50 })
    return out
  }

  // ------------------------------------------------------------------ the current state
  private fresh() {
    // the hours the game was closed are replayed at once: rarer steps are enough for the charts
    if (this.sim.replaying && Math.abs(Math.floor(this.sim.s.time / 60000) - this.minute) < Math.max(5, this.sim.flowEvery >= 3600000 ? this.sim.flowEvery / 32000 : 0)) return
    const t = this.sim.s.time, l = this.troubles(), sig = l.map(x => `${x.id}${x.kind}${round3(x.k)}${x.ids && x.kind === 'off' ? round3(x.hit.reduce((a, h) => a + h[1], 0)) + ',' + x.ids.length : ''}${x.kind === 'load' ? x.hit[0][2].toFixed(2) : ''}${x.kind === 'jam' ? x.by!.reduce((a, b) => a + b[0] * 7 + b[1], 0).toFixed(1) : ''}`).join('|') + (l.some(x => x.by && x.kind === 'off') ? l.reduce((a, x) => a + (x.by?.reduce((p, b) => p + b[1], 0) ?? 0), 0).toFixed(2) : ''), minute = Math.round(t / 60000)
    if (sig === this.sig && Math.abs(minute - this.minute) < 1) return
    const same = sig === this.sig, m = this.model; this.minute = minute; this.sig = sig; this.list = l; if (!same) this.hp = m.health(l)
    this.states = APPS.map((_, i) => m.app(i, this.hp, t, undefined, same ? { keep: this.states[i] } : {}))
  }
  now(): AppState[] { this.fresh(); return this.states }
  health(): Health { this.fresh(); return this.hp }
  live(): Trouble[] { this.fresh(); return this.list }
  drop() { this.sig = '?' }

  // ------------------------------------------------------------------ effects of one thing
  private hitsOf(h: Health, t: number, before?: AppState[]): Hit[] {
    const out: Hit[] = []
    for (const i of this.model.reached(h)) {
      const x = this.model.app(i, h, t, undefined, { floor: before ? 0 : 0.05 }), b = before?.[i]; let worst = 0, n = 0, one = 0
      for (let c = 0; c < x.st.length; c++) { const s = x.st[c]; if (s > 3 || !s || (b && s <= b.st[c])) continue; if (s > worst) { worst = s; n = 1; one = c } else if (s === worst) n++ }
      if (worst) out.push({ where: n === 1 ? inCountry(this.sim.w.data.countries[one].cc, this.sim.w.data.countries[one].name) : '', i, id: APPS[i].id, name: APPS[i].name, world: b && x.world <= b.world ? 0 : x.world, worst: worst as Status, n, e: x.e, hurt: x.hurt - (b?.hurt ?? 0) })
    }
    return out.sort((a, b) => b.hurt - a.hurt)
  }
  /** Sites that an incident hits, as it looks at the moment of detection. The game and the notification use the same list. */
  ofIncidentHits(i: Incident): Hit[] {
    const key = `${i.id}:${i.at}:${i.target}`, have = this.hits.get(key); if (have) return have
    const l = this.hitsOf(this.model.health([this.ofIncident(i, 1)]), i.at); if (this.hits.size > 600) this.hits.clear(); this.hits.set(key, l); return l
  }
  /** Sites that an attack hits at this very moment: its harm grows step by step. */
  hitNow(i: Incident): Hit[] { const k = this.sim.loss(i); return k > 0.002 ? this.hitsOf(this.model.health([this.ofIncident(i, k)]), this.sim.s.time) : [] }
  /** Whether a site works again as soon as the traffic goes around the breakage, long before the repair ends. */
  backByDetour(i: Incident, app: number): boolean { const x = this.model.app(app, this.model.health([this.ofIncident(i, 1 - i.bk)]), i.at); return !x.world && !x.st.some(s => s === 2 || s === 3) }
  shares(l: Hit[]): [number, number][] { return l.filter(x => x.e > 0.003).map(x => [x.i, round3(x.e)]) }
  /** What switching these objects off adds to the present state. */
  forecast(offs: { id: string; w: number; by: [number, number][] }[]): Hit[] { if (!offs.length) return []; return this.hitsOf(this.model.health(this.troubles(offs)), this.sim.s.time, this.now()) }
  /** Shares for the journal when several objects are switched off at once: their common effect, split between them. */
  splitOffs(ids: string[]): Map<string, [number, number][]> {
    const s = this.sim.s, m = this.model, t = s.time, one = (id: string) => this.ofOff(id, s.offs[id].w, s.offs[id].by.map(([c, v]) => [c, v / Math.max(0.05, s.offs[id].w)])), parts = ids.map(one), out = new Map<string, [number, number][]>(ids.map(id => [id, []]))
    const all = m.health(parts), solo = parts.length > 1 && parts.length <= 40 ? parts.map(p => m.health([p])) : null
    for (const i of m.reached(all)) {
      const e = m.app(i, all, t).e; if (e < 0.003) continue; const uses = m.uses(i)
      const w = parts.map((p, k) => (solo && !p.by ? Math.max(1e-4, m.app(i, solo[k], t).e - 0.0004) : p.hit.some(x => uses.has(x[0])) || p.by ? 1 : 0)), q = w.reduce((a, b) => a + b, 0) || 1
      ids.forEach((id, k) => { const v = round3((e * w[k]) / q); if (v > 0) out.get(id)!.push([i, v]) })
    }
    return out
  }

  // ------------------------------------------------------------------ explanations
  private place(id: string) { const n = this.sim.w.node(id); if (!n) return ''; return n.t === 'cloud' || n.t === 'dc' ? `в дата-центре ${n.name} (${n.city})` : n.t === 'land' ? `на станции ${n.name}` : n.t === 'net' ? `у оператора ${n.name}` : n.t === 'dns' ? `на сервере адресов ${n.name}` : `на узле ${n.name}` }
  say(t: Trouble): string {
    const L = this.place(t.id), n = this.sim.w.node(t.id), nm = t.id.startsWith('p:') ? (COMMON.has(t.id.slice(2)) ? (s => s[0].toLowerCase() + s.slice(1))(PROVIDERS[t.id.slice(2)]) : PROVIDERS[t.id.slice(2)] ?? t.id) : t.id === 'cables' ? 'кабели' : t.id.startsWith('c:') ? this.sim.w.data.countries.find(c => 'c:' + c.cc === t.id)?.name ?? '' : this.sim.name(t.id)
    switch (t.kind) {
      case 'break': { const [a, f] = t.id.slice(2).split(':'), d = APPS[APP_IDX.get(a)!], x = f && FNS[d.kind].find(y => y.id === f)?.name; return t.k < 1 ? 'сайт чинят после поломки, которую вы устроили' : x ? `вы сломали функцию «${x}»` : 'вы сломали этот сайт' }
      case 'off': { const up = (t.ids ?? []).some(id => this.sim.s.offs[id]?.up); return this.sim.s.nodes[t.id]?.maint ? `${L} идёт обслуживание` : up ? `${nm}: ещё не всё включилось после отключения` : t.ids && t.ids.length > 1 ? `вы выключили ${t.id.startsWith('p:') && t.ids.length < this.sim.w.nodes.filter(x => 'p:' + groupOf(x) === t.id).length ? `часть серверов: ${nm}` : nm}` : n?.t === 'dns' ? `вы выключили сервер адресов ${nm}` : t.k < 1 && n ? `вы выключили часть серверов ${L}` : `вы выключили ${nm}` }
      case 'load': return `перегружен дата-центр ${n?.name} (${n?.city})`.replace('дата-центр', n?.t === 'cloud' || n?.t === 'dc' ? 'дата-центр' : 'узел')
      case 'jam': return 'каналы связи на пути забиты'
      case 'anchor': return `оборван кабель ${nm}`; case 'quake': return `землетрясение порвало кабель ${nm}`
      case 'overload': return n ? `${L} слишком большая нагрузка` : `перегружен кабель ${nm}`
      case 'power': return `${L} пропало электричество`; case 'heat': return `${L} перегрелось оборудование`; case 'fire': return `${L} пожар`; case 'flood': return `${L} потоп`
      case 'dig': return `${L} перебит кабель`; case 'bgp': return `${L} ошибка маршрутов, данные идут не туда`; case 'cert': return `${L} истёк сертификат безопасности`; case 'update': return `${L} неудачно обновили программы`
      case 'dns': return `${L} не отвечает DNS: адреса не находятся, хотя серверы работают`; case 'ddos': return `${L} атака ботов`; case 'botnet': return `${L} нападение ботнета`; case 'wiper': return `${L} стирают данные`; case 'brute': return `${L} подбирают пароли`; case 'insider': return `${L} вредит свой же сотрудник`; case 'ransom': return `${L} вирус-вымогатель запер файлы`; case 'hack': return `${L} хозяйничают взломщики`; case 'theft': return `${L} крадут данные`; case 'hijack': return `${L} перехватили маршруты, данные идут не туда`; case 'spoof': return `${L} подменили адреса сайтов`; case 'phish': return `${L} чужие вошли с украденными паролями`; case 'supply': return `${L} заражённое обновление`; case 'disk': return `${L} отказали диски`; case 'viral': return `${L} наплыв людей`
    }
  }
  /** Real causes of the present state, the strongest first. Each one is measured by what it does on its own. */
  causes(i: number, c = -1): Cause[] {
    const m = this.model, l = this.live(), t = this.sim.s.time, now = this.states[i], usual = m.app(i, m.healthy, t); if (!l.length || (c < 0 ? !now.bad && now.e < 0.004 : !(now.st[c] > 0 && now.st[c] < 4))) return []
    const power = (x: AppState) => (c < 0 ? x.e * 4 + Math.max(0, x.t / usual.t - 1) + x.bad / 2000 : x.err[c] * 4 + Math.max(0, x.ms[c] / usual.ms[c] - 1)), zero = power(usual), full = power(now)
    const out = l.map(x => { const h = m.health([x]); return { x, score: m.reached(h).includes(i) ? power(m.app(i, h, t)) - zero : 0 } })
    if (!out.some(o => o.score > 0.05 * (full - zero))) for (const o of out) o.score = full - power(m.app(i, m.health(l.filter(y => y !== o.x)), t))
    const top = Math.max(...out.map(o => o.score)); return out.filter(o => o.score > 0.02 && o.score > top * 0.08).sort((a, b) => b.score - a.score).slice(0, 8).map(({ x, score }) => ({ id: x.id, kind: x.kind, inc: x.inc, ids: x.ids, text: this.say(x), score }))
  }
  /** One plain sentence about the state of a site in the world or in one country. */
  explain(i: number, c = -1, cause = this.causes(i, c)[0]): string {
    const a = this.now()[i], d = APPS[i], C = this.sim.w.data.countries
    if (c >= 0) { const st = a.st[c], where = inCountry(C[c].cc, C[c].name); if (st === 9) return `${d.name} не работает ${where} и без сбоев: сервис здесь не представлен или закрыт.`; if (!st) return `${d.name} работает ${where} как обычно.`; return `${d.name} ${VERB[st]} ${where}, потому что ${cause?.text ?? 'мир ещё восстанавливается после сбоя'}.` }
    if (!a.bad) return `${d.name} открывается быстро во всех странах.`
    const all = a.st.reduce((n, s) => n + (s < 9 ? 1 : 0), 0), w = Math.max(...a.st.filter(s => s < 9)) as Status, st = a.world || w, n = a.world ? a.bad : [...a.st].filter(s => s === w).length, wide = n > all * 0.8, one = n === 1 ? [...a.st].findIndex(s => s === w) : -1
    const why = cause?.text ?? 'мир ещё восстанавливается после сбоя', where = wide ? 'почти во всём мире' : one >= 0 ? inCountry(C[one].cc, C[one].name) : `в ${n} ${plural(n, 'стране', 'странах', 'странах')}`
    return a.world ? `${d.name} ${VERB[st]} ${where}, потому что ${why}.` : `Почти везде ${d.name} открывается быстро, но ${where} ${VERB[st]}, потому что ${why}.`
  }
  functions(i: number, c: number, before = false): FnValue[] { return this.model.functions(i, before ? this.model.healthy : this.health(), c) }

  /** Everything between a person in a country and the site. */
  chain(i: number, c: number): Link[] {
    const sim = this.sim, w = sim.w, m = this.model, h = this.health(), a = APPS[i], C = w.data.countries[c], all = this.live(), own = this.causes(i, c), find = (f: (id: string, x: Cause) => boolean) => own.find(x => (x.ids ?? [x.id]).some(id => f(id, x))), out: Link[] = []
    const typ = (id: string) => w.node(id)?.t ?? (w.cable(id) ? 'cable' : id.startsWith('c:') ? 'c' : ''), sev = (v: number): Status => (v > 0.6 ? 3 : v > 0.1 ? 2 : v > 0.02 ? 1 : 0), st = this.now()[i].st[c]
    // the main reason looks as bad as the site itself
    const lit = (x: Cause | undefined, v: number) => Math.max(1, sev(v), x && x === own[0] && st < 4 ? st : 0) as Status
    out.push({ role: 'user', title: 'Человек', name: C.name, id: 'c:' + C.cc, st: st > 3 ? 0 : (st as Status), note: 'Отсюда открывают сайт' })
    const isp = find(id => ['net', 'land', 'ix', 'sat', 'c'].includes(typ(id)) && !(typ(id) === 'ix' && m.poolsOf(a).core.set.has(w.nodeIdx.get(id)!))), jam = find((_, x) => x.kind === 'jam')
    out.push({ role: 'isp', title: 'Провайдер', name: isp ? this.title(isp) : jam ? 'Каналы забиты' : 'Местная сеть', id: isp ? isp.id : 'c:' + C.cc, st: isp ? lit(isp, h.loc[c]) : jam ? 1 : 0, note: isp?.text ?? jam?.text ?? 'Передаёт данные без задержек', cause: isp ?? jam })
    const dns = find(id => typ(id) === 'dns'), root = w.nodes.reduce((b, n, k) => (n.t === 'dns' && (b < 0 || m.w.nodes[b].t !== 'dns' || dist(n, C) < dist(w.nodes[b], C)) ? k : b), -1)
    out.push({ role: 'dns', title: 'DNS', name: dns ? this.title(dns) : w.nodes[root].name, id: dns ? dns.id : w.nodes[root].id, st: dns ? lit(dns, Math.max(h.dns, h.loc[c])) : 0, note: dns?.text ?? 'Адреса находятся сразу', cause: dns })
    if (a.edge) { const q = m.mainNode(a.edge, h, c), x = q.worst >= 0 && q.loss > 0.03 ? w.nodes[q.worst] : null, k = x && (own.find(y => (y.ids ?? [y.id]).includes(x.id)) ?? this.asCause(all.find(y => (y.ids ?? [y.id]).includes(x.id)))), y = w.nodes[q.best >= 0 ? q.best : m.poolsOf(a).edge!.nodes[0]]; out.push({ role: 'cdn', title: a.edge.startsWith('ix') ? 'Ближний кэш' : 'Сеть доставки', name: (x ?? y).name, id: (x ?? y).id, st: x ? lit(k ?? undefined, q.loss) : 0, note: k?.text ?? (a.edge.startsWith('ix') ? 'Копии популярного хранятся рядом с людьми' : 'Раздаёт страницы и картинки'), cause: k ?? undefined }) }
    const main = m.mainNode(a.core, h, c), pin = a.pin ? m.mainNode(a.pin[0], h, c) : null, store = a.store ? m.mainNode(a.store, h, c) : null, bad = main.worst >= 0 && main.loss > 0.03 ? main : pin && pin.worst >= 0 && pin.loss > 0.1 ? pin : store && store.worst >= 0 && store.loss > 0.1 ? store : null, target = main.best >= 0 ? main.best : m.poolsOf(a).core.nodes[0]
    const cut = find(id => typ(id) === 'cable'), way = m.route(c, target, e => sim.edgeCut(e))
    out.push({ role: 'cable', title: 'Кабели', name: cut ? this.title(cut) : way.length ? w.cable(way[0])!.name : 'Наземные линии', id: cut ? cut.id : way[0] ?? 'c:' + C.cc, st: cut ? lit(cut, h.sea[c]) : 0, note: cut?.text ?? (way.length > 1 ? `По дну моря, кабелей на пути: ${way.length}` : way.length ? 'Один морской кабель на пути' : 'До серверов можно дойти по суше'), cause: cut })
    const n = w.nodes[bad ? bad.worst : target], k = bad ? own.find(x => (x.ids ?? [x.id]).includes(n.id)) ?? this.asCause(all.find(x => (x.ids ?? [x.id]).includes(n.id))) : undefined, brk = own.find(x => x.kind === 'break')
    out.push({ role: 'dc', title: bad && bad === store ? 'Хранилище файлов' : n.t === 'ix' ? 'Свои серверы' : 'Дата-центр', name: brk && !k ? a.name : n.name, id: brk && !k ? 'a:' + a.id : n.id, st: k ? lit(k, bad!.loss) : brk ? 3 : 0, note: k?.text ?? brk?.text ?? `${n.city}, отвечает на запросы отсюда чаще других`, cause: k ?? brk })
    // whatever the main reason is, one link has to show it
    if (own.length && !out.some(l => l.cause)) { const l = out[out.length - 1]; Object.assign(l, { name: this.title(own[0]), id: own[0].id, note: own[0].text, cause: own[0], st: lit(own[0], 0) }) }
    // a broken link that others stand in for is only a warning: the colour shows what people feel
    for (const l of out) if (l.role !== 'user' && st < 4 && l.st > Math.max(1, st)) { l.st = Math.max(1, st) as Status; if (!st) l.note += '. Пока выручает резерв' }
    return out
  }
  private title(x: Cause) { return x.id.startsWith('p:') ? PROVIDERS[x.id.slice(2)] ?? x.id : x.id === 'cables' ? 'Выключенные кабели' : x.id.startsWith('c:') ? this.sim.w.data.countries.find(c => 'c:' + c.cc === x.id)?.name ?? '' : this.sim.name(x.id) }
  private asCause(t?: Trouble): Cause | undefined { return t && { id: t.id, kind: t.kind, inc: t.inc, ids: t.ids, text: this.say(t), score: 0 } }

  // ------------------------------------------------------------------ chaos: breaking a site by hand
  repairMs(key: string) { return Math.round((12 + 40 * hash01(key + this.sim.s.time)) * MIN) }
}
export const VERB = ['работает', 'медленно открывается', 'работает с перебоями', 'не работает'] as const
const dist = (a: { lat: number; lon: number }, b: { lat: number; lon: number }) => (a.lat - b.lat) ** 2 + ((((a.lon - b.lon + 540) % 360) - 180) * Math.cos((b.lat * Math.PI) / 180)) ** 2

export const whereOf = (x: { n: number; where: string }) => x.where || `в ${x.n} ${plural(x.n, 'стране', 'странах', 'странах')}`
/** The place to name beside a state: empty when the trouble is spread over the world. */
export const placeOf = (x: Hit) => (x.world && (x.world !== x.worst || x.n > 30) ? '' : ' ' + whereOf(x))
/** An attack that has just been noticed has not broken these sites yet. */
export const threatLine = (l: Hit[], max = 3) => (!l.length ? '' : l.length > APPS.length * 0.7 ? 'Под угрозой почти все сайты' : `Под угрозой: ${l.slice(0, max).map(x => x.name).join(', ')}${l.length > max ? ` и ещё ${l.length - max}` : ''}`)
/** "Не работают: Outlook, Teams": one line about the most noticeable sites, the same everywhere. */
export function hitLine(l: Hit[], max = 3): string {
  if (!l.length) return ''
  // sites in the same condition form a group; the group that bothers most people is named
  const key = (x: Hit) => (x.world ? 10 + x.world : x.worst), sum = new Map<number, number>(); for (const x of l) sum.set(key(x), (sum.get(key(x)) ?? 0) + x.hurt * (key(x) % 10))
  const k = [...sum].sort((p, q) => q[1] - p[1] || q[0] - p[0])[0][0], s = k % 10, g = l.filter(x => key(x) === k), names = g.slice(0, max).map(x => x.name).join(', ') + (g.length > max ? ` и ещё ${g.length - max}` : ''), one = g.length === 1
  const far = g.reduce((a, b) => (b.n > a.n ? b : a)), at = g.every(placeOf) ? placeOf(far) : ''
  if (g.length > APPS.length * 0.7) return `Почти все сайты ${s === 1 ? 'медленно открываются' : s === 2 ? 'работают с перебоями' : 'не работают'}${at}`
  const what = s === 3 ? (one ? 'Не работает' : 'Не работают') : s === 2 ? 'Работают с перебоями' : one ? 'Медленно открывается' : 'Медленно открываются'
  return `${s === 2 && one ? 'Работает с перебоями' : what}${at}: ${names}`
}
