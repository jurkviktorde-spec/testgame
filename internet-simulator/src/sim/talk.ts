import { APPS } from '../data/apps'
import * as T from '../data/phrases'
import { ATK, courseOf, GROUPS, threat } from './attacks'
import { currentEvent } from './demand'
import { big, duration, int, plural } from './format'
import { KINDS } from './kinds'
import { localHour } from './load'
import { DAY } from './journal'
import { inCountry } from './names'
import { forecast, lossAt, MIN, HOUR } from './repair'
import { nextRand } from './rng'
import type { Sim } from './sim'
import type { Answer, Article, AttackKind, HistoryItem, Incident, NetNode, Post, Talk, Tone } from './types'
import { placeTime } from './zones'

/** What the news and the people talk about: a breakage, an attack, something switched off or broken by hand. */
export interface Matter { id: string; o: string /* its name */; k: string; w: string; c: string; at: number; end: number /* 0 = going on */; by: [number, number][] /* country index, people */; lost: number; people: number; left: number /* ms, 0 = unknown */; begun: boolean; atk?: AttackKind; group: number; loot: number; servers: number; devices: number; ent: string; lat: number; lon: number; site: number /* index in APPS or -1 */ }
export const ppl = (n: number) => { n = Math.round(n); return n < 1000 ? `${n} ${plural(n, 'человек', 'человека', 'человек')}` : `${big(n)} ${n < 100000 ? plural(n, 'человек', 'человека', 'человек') : 'человек'}` }
const soften = (ms: number) => duration(ms < 90 * MIN ? Math.max(MIN, Math.round(ms / MIN) * MIN) : ms < 2 * DAY ? Math.round(ms / (30 * MIN)) * 30 * MIN : Math.round(ms / DAY) * DAY)
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v)), low = (s: string) => (s[1] && s[1] === s[1].toLowerCase() ? s[0].toLowerCase() + s.slice(1) : s), cap = (s: string) => s[0].toUpperCase() + s.slice(1)
const SORT: Record<string, string> = { video: 'video', stream: 'video', short: 'video', music: 'video', mail: 'mail', meet: 'mail', drive: 'mail', dev: 'mail', tool: 'mail', chat: 'chat', social: 'chat', game: 'game', shop: 'shop', pay: 'shop', travel: 'shop', maps: 'shop', search: 'search', ai: 'search', wiki: 'search', news: 'search' }
export const PRESS_MAX = 120, FEED_MAX = 150, NEAR = 100
type Slots = Partial<Record<'o' | 's' | 'p' | 'P' | 'c' | 't' | 'n' | 'd' | 'e' | 'k' | 'w' | 'g' | 'l' | 'v' | 'u' | 'h' | 'x', string>>
export const newTalk = (countries: number, seed: number, t: number): Talk => ({ press: [], feed: [], next: t, vows: [], said: {}, rec: { v: 0, at: t }, calmAt: t, rng: seed | 0, arc: {}, mood: Array(countries).fill(74), trust: Array(countries).fill(75), moodA: Array(APPS.length).fill(74), trustA: Array(APPS.length).fill(75) })

/** Writes the news and the messages of people. Every text follows from the state of the world, nothing here changes the world except the trust. */
export class Voice {
  /** Messages of people are written only after this moment: nobody reads what was said three weeks ago. */ from = 0
  private near: string[] = []; private used: string[] = []; private moodAt = 0
  constructor(private sim: Sim) { const q = this.t; for (const x of [...q.press.map(a => [a.id, a.h, a.x] as const), ...q.feed.map(p => [p.id, p.x, ...p.re.map(r => r.x)] as const)].sort((a, b) => (a[0] as number) - (b[0] as number))) this.near.push(...(x.slice(1) as string[])); this.near = this.near.slice(-NEAR * 3) }
  private get t(): Talk { const s = this.sim.s; const q = (s.talk ??= newTalk(this.sim.w.data.countries.length, s.seed, s.time)); while (q.moodA.length < APPS.length) { q.moodA.push(74); q.trustA.push(75) } return q }
  private r() { return nextRand(this.t) }
  private one<X>(l: readonly X[]): X { return l[Math.floor(this.r() * l.length)] }

  // ------------------------------------------------------------------ texts
  /** Fills a text. A text that needs something unknown does not fit. */
  private fill(s: string, v: Slots): string {
    let ok = true; const out = s.replace(/\{(\w)\}/g, (_, k: keyof Slots, at: number) => { const x = v[k]; if (!x) { ok = false; return '' } if (k !== 'w' && k !== 'k') return x; const before = s.slice(0, at).trimEnd(); return !before || /[.!?|]$/.test(before) ? cap(x) : low(x) })
    return ok ? out.replace(/\.\./g, '.').replace(/([!?])\./g, '$1').split('|').map(cap).join('|') : ''
  }
  private pick(list: string[], v: Slots, hour = -1): string {
    const l = list.map((s, i) => [this.r(), i, s] as const).sort((a, b) => a[0] - b[0])
    for (const fresh of [true, false]) for (const [, , s] of l) {
      if (fresh && this.used.includes(s)) continue
      if (hour >= 0 && ((/вечер|сном|полуноч/i.test(s) && hour < 17 && hour > 0) || (/рабочий день|до встречи/i.test(s) && (hour < 8 || hour > 18)) || (/не спит/.test(s) && hour > 4 && hour < 23))) continue
      const x = this.fill(s, v); if (!x || x.split('|').some(p => this.near.includes(p))) continue
      this.used.push(s); if (this.used.length > 40) this.used.shift(); return x
    }
    return ''
  }
  private note(...x: string[]) { this.near.push(...x); if (this.near.length > NEAR * 3) this.near.splice(0, this.near.length - NEAR * 3) }
  private place(c: number) { const C = this.sim.w.data.countries[c], p = C ? inCountry(C.cc, C.name) : ''; return p.startsWith('(') ? '' : p }
  private slots(m: Matter, c = m.by[0]?.[0] ?? -1): Slots {
    const t = this.sim.s.time, p = this.place(c), age = (m.end || t) - m.at, C = this.sim.w.data.countries[c]
    return { o: m.o, k: m.k, w: m.w.replace(/\.$/, ''), c: m.c, p, P: p && cap(p), t: C ? placeTime(t, C.cc, C.lat, C.lon) : '', n: m.people > 0 ? ppl(m.people) : '', d: age >= 3 * MIN ? soften(age) : '', e: m.left > 0 ? soften(m.left) : '', g: m.group >= 0 ? GROUPS[m.group] : '', l: m.loot >= 1 ? int(m.loot) : '', v: m.servers ? `${big(m.servers)} ${plural(m.servers >= 1e5 ? 5 : m.servers, 'сервер', 'сервера', 'серверов')}` : '', u: m.devices ? `${big(m.devices)} ${plural(m.devices >= 1e5 ? 5 : m.devices, 'устройство', 'устройства', 'устройств')}` : '', s: m.site >= 0 ? APPS[m.site].name : '' }
  }
  /** Everything known about a subject at this moment. */
  matter(id: string): Matter | null {
    const S = this.sim, s = S.s, C = S.w.data.countries, i = s.incidents.find(x => x.id === id), base = { group: -1, loot: 0, servers: 0, devices: 0, site: -1, left: 0, begun: false, end: 0 }
    if (i) {
      const f = lossAt(i, s.time), n = S.w.node(i.target), a = i.atk ? courseOf(i) : null, stage = a && i.stage < 4 ? ATK[i.kind as AttackKind].texts[i.stage] : i.cause
      return { ...base, id, o: S.name(i.target), k: KINDS[i.kind].name, w: stage, c: n ? (n.t === 'sat' ? '' : n.city) : i.place, at: i.at, by: i.impact.by, lost: i.impact.people * f, people: Math.round(i.impact.people), left: a ? (i.start ? Math.max(0, a.end - s.time) : 0) : forecast(i, s.time)?.left ?? 0, begun: !!i.start, ...(i.atk ? { atk: i.kind as AttackKind, group: i.atk.group } : {}), loot: a ? a.loot[Math.max(0, a.t.findIndex(x => x >= s.time))] ?? 0 : 0, servers: Math.round(i.impact.servers), devices: Math.round(i.impact.devices), ent: i.target, lat: i.lat, lon: i.lon }
    }
    if (s.offs[id]) { const o = s.offs[id], by = o.by.map(([c, v]) => [c, Math.round(v * S.demand[c])] as [number, number]).sort((a, b) => b[1] - a[1]), n = S.w.node(id), c = C.find(x => 'c:' + x.cc === id), p = by.reduce((a, b) => a + b[1], 0); return { ...base, id, o: c ? c.name : S.name(id), k: 'Отключение', w: 'Объект выключили вручную', c: n?.city ?? '', at: o.at, by, lost: p * S.offFactor(id), people: p, left: o.up ? o.up.b - s.time : 0, begun: !!o.up, servers: o.servers, ent: id, lat: n?.lat ?? c?.lat ?? 0, lon: n?.lon ?? c?.lon ?? 0 } }
    const b = id.startsWith('a:') ? s.breaks?.[id.slice(2)] : undefined
    if (b) { const k = APPS.findIndex(a => a.id === id.slice(2).split(':')[0]), x = S.sites.now()[k], by = C.map((_, c) => [c, Math.round(x.err[c] * S.sites.model.want(k, c, s.time))] as [number, number]).filter(q => q[1] > 0).sort((p, q) => q[1] - p[1]).slice(0, 40), c = C[by[0]?.[0] ?? 0]; return { ...base, id, o: APPS[k].name, k: 'Сбой сайта', w: 'Сайт сломали нарочно, в режиме «Хаос»', c: '', at: b.at, by, lost: x.hurt, people: Math.round(x.hurt), left: b.up ? b.up.b - s.time : 0, begun: !!b.up, ent: 'a:' + APPS[k].id, lat: c.lat, lon: c.lon, site: k } }
    const h = s.history.find(x => x.id === id); if (h) return this.past(h); return null
  }
  private past(h: HistoryItem): Matter { const n = this.sim.w.node(h.target); return { id: h.id, o: this.sim.name(h.target), k: KINDS[h.kind].name, w: h.log[0]?.text && !h.atk ? h.log[0].text : h.cause.split('. ').pop() ?? '', c: n ? (n.t === 'sat' ? '' : n.city) : h.place, at: h.at, end: h.end, by: h.countries, lost: 0, people: h.people, left: 0, begun: true, ...(h.atk ? { atk: h.kind as AttackKind, group: h.atk.group } : {}), group: h.atk?.group ?? -1, loot: h.loot ?? 0, servers: h.servers, devices: h.devices, ent: h.target, lat: h.lat, lon: h.lon, site: -1 } }

  // ------------------------------------------------------------------ news
  private print(phase: Article['phase'], by: 0 | 1 | 2 | 3, texts: T.Press, v: Slots, at: { story?: string; ent: string; lat: number; lon: number }, t = this.sim.s.time) {
    const x = this.pick(texts[by], v); if (!x) return false; const [h, b] = x.split('|'), q = this.t
    q.press.push({ id: this.sim.s.nextId++, t, by, phase, h, x: b, story: at.story ?? '', ent: at.ent, lat: at.lat, lon: at.lon }); if (q.press.length > PRESS_MAX) q.press.splice(0, q.press.length - PRESS_MAX); this.note(h, b); return true
  }
  /** One phase of a story. A large story is told by several outlets, a small one only by the local paper. */
  private tell(m: Matter, phase: Article['phase'], texts: T.Press, extra: Slots = {}) {
    const q = this.t, big = m.atk ? threat(m.people) >= 3 : m.people > 3e6, a = (q.arc[m.id] ??= { ph: '', next: 0 }), home = this.sim.w.data.countries.findIndex(c => c.cc === this.sim.w.node(m.ent)?.cc), v = { ...this.slots(m, home >= 0 ? home : undefined), ...extra }, main: (0 | 1 | 2 | 3)[] = big ? [0, this.one([1, 2, 3])] : [m.people < 150000 ? 2 : this.one([0, 1, 2, 3])]
    a.ph += phase[0]; for (const by of main) if (!this.print(phase, by, texts, v, { story: m.id, ent: m.ent, lat: m.lat, lon: m.lon })) for (const o of [0, 1, 2, 3] as const) if (this.print(phase, o, texts, v, { story: m.id, ent: m.ent, lat: m.lat, lon: m.lon })) break
  }
  private worth(m: Matter) { return m.people >= 40000 || !!m.atk || !!this.sim.w.node(m.ent)?.mine }
  /** Notes about things that are not breakages. */
  brief(h: string, x: string, ent = '', at?: { lat: number; lon: number }, by: 0 | 1 | 2 = 0) { const n = this.sim.w.node(ent); this.print('info', by, T.INFO, { h, x }, { ent, lat: at?.lat ?? n?.lat ?? 0, lon: at?.lon ?? n?.lon ?? 0 }) }
  born(i: Incident) {
    const m = this.matter(i.id)!; this.soon(1.5 * MIN); if (!this.worth(m)) return
    this.tell(m, 'urgent', T.URGENT[i.atk ? 'attack' : this.sim.w.cable(i.target) || this.sim.w.node(i.target)?.t === 'land' ? 'cable' : i.kind === 'viral' || i.kind === 'overload' ? 'crowd' : ['bgp', 'dns', 'cert', 'update', 'disk'].includes(i.kind) ? 'soft' : 'site'], { w: i.cause }); this.t.arc[i.id].next = i.at + (8 + 16 * this.r()) * MIN
  }
  attack(i: Incident, stage: number) { const m = this.matter(i.id)!; if (stage < 4 && stage > 0 && this.worth(m) && (stage !== 1 || threat(m.people) >= 3)) this.tell(m, 'detail', T.DETAIL_ATTACK); this.soon(MIN) }
  started(i: Incident, duty: boolean) {
    const m = this.matter(i.id)!, quick = duty ? -1 : Math.min(i.react || Infinity, this.sim.s.time - i.at) < 6 * MIN ? 2 : 0.8; this.trust(m, quick); if (this.worth(m) && m.left > 0) this.tell(m, 'repair', i.atk ? T.REPAIR_ATTACK : T.REPAIR)
  }
  delay(i: Incident, why: string) { const m = this.matter(i.id)!; if (m.people > 400000 && m.left > 0) this.tell(m, 'detail', T.DELAY, { w: why }) }
  back(i: Incident) { const m = this.matter(i.id)!, back = Math.round(m.people * i.bk); if (this.worth(m) && i.bk > 0.5) this.tell(m, 'back', T.BACK, { n: ppl(back) }); this.soon(MIN) }
  over(h: HistoryItem) {
    const m = this.past(h), q = this.t; if (this.worth(m) && (h.people > 0 || h.atk)) this.tell(m, 'final', h.atk ? T.FINAL_ATTACK : T.FINAL); if (h.byPlayer) this.trust(m, h.stars * 0.8)
    for (const v of q.vows.filter(v => v.inc === h.id)) this.kept(v, true); q.vows = q.vows.filter(v => v.inc !== h.id); this.soon(MIN)
  }
  mine(n: NetNode, first = true) { const v = this.mineSlots(n); if (first) { this.print('mine', this.one([0, 1, 2, 3]), T.MINE, v, { ent: n.id, lat: n.lat, lon: n.lon }); const c = this.sim.w.data.countries.findIndex(x => x.cc === n.cc), x = this.pick(T.PLEASED, v); if (x && c >= 0) this.post(c, x, 'glad', '', this.sim.s.time + (2 + 6 * this.r()) * MIN) } }
  private mineSlots(n: NetNode): Slots { const c = this.sim.w.data.countries.findIndex(x => x.cc === n.cc), p = this.place(c); return { o: n.name, c: n.mine?.place ?? n.city, p, P: p && cap(p), t: placeTime(this.sim.s.time, n.cc, n.lat, n.lon), v: `${n.srv} ${plural(n.srv, 'сервер', 'сервера', 'серверов')}` } }

  // ------------------------------------------------------------------ people
  private soon(ms: number) { this.t.next = Math.min(this.t.next, this.sim.s.time + ms) }
  /** A message about something that lives outside of the incidents, for example the player's own provider. */
  say(c: number, x: string, tone: Tone) { if (c >= 0) this.post(c, x, tone, '') }
  private post(c: number, x: string, tone: Tone, topic: string, t = this.sim.s.time, size = 1) {
    const q = this.t, re: Post['re'] = [], n = tone === 'own' ? 0 : Math.floor(this.r() ** 1.6 * 3.6), pool = T.RE[tone as keyof typeof T.RE], m = topic ? this.matter(topic) : null, v: Slots = m ? this.slots(m, c) : {}
    this.note(x); for (let k = 0; k < n && pool; k++) { const y = this.pick(pool, v); if (!y) break; this.note(y); re.push({ who: T.nick(this.r()), t: Math.round(t + (0.6 + this.r() * 14) * (k + 1) * MIN), x: y }) }
    const p: Post = { id: this.sim.s.nextId++, t: Math.round(t), who: c < 0 ? '' : T.nick(this.r()), c, x, tone, topic, k: Math.round((3 + this.r() ** 3 * 900) * size), re }; q.feed.push(p); if (q.feed.length > FEED_MAX) q.feed.splice(0, q.feed.length - FEED_MAX); return p
  }
  /** What people can talk about now: what hurts, and what has just been mended. */
  private subjects(): { id: string; w: number; over: boolean }[] {
    const s = this.sim.s, l: { id: string; w: number; over: boolean }[] = []
    for (const i of s.incidents) { const f = lossAt(i, s.time), p = i.impact.people * Math.max(f, i.atk ? 0.1 : 0), healed = i.by && f < 0.35 && s.time - i.by - i.byMs < 40 * MIN && s.time > i.by + i.byMs; if (healed) l.push({ id: i.id, w: Math.sqrt(i.impact.people) * 0.7, over: true }); else if (p > 20000) l.push({ id: i.id, w: Math.sqrt(p) * (s.time - i.at < 3 * HOUR ? 1.5 : s.time - i.at > DAY ? 0.3 : 1), over: false }) }
    for (const id in s.offs) if (id.startsWith('c:') || s.offs[id].servers > 5000 || !this.sim.w.node(id)) l.push({ id, w: 900, over: false }); for (const k in s.breaks) l.push({ id: 'a:' + k, w: 2500, over: false })
    for (const h of s.history.slice(-12)) if (s.time - h.end < 45 * MIN && h.people > 20000) l.push({ id: h.id, w: Math.sqrt(h.people), over: true })
    return l
  }
  private speak() {
    const S = this.sim, t = S.s.time, C = S.w.data.countries, l = this.subjects(), all = l.reduce((a, x) => a + x.w, 0)
    if (!all || this.r() < 0.12) {
      const awake = C.map((c, i) => S.demand[i] * (localHour(c, t) > 6 ? 1 : 0.1)); let x = this.r() * awake.reduce((a, b) => a + Math.sqrt(b), 0); const c = Math.max(0, awake.findIndex(v => (x -= Math.sqrt(v)) < 0)), a = this.one(APPS), p = this.place(c), y = this.pick(T.QUIET, { s: S.sites.now()[APPS.indexOf(a)].st[c] ? '' : a.name, p, t: placeTime(t, C[c].cc, C[c].lat, C[c].lon) }, localHour(C[c], t)); if (y) this.post(c, y, 'calm', ''); return
    }
    let x = this.r() * all; const sub = l.find(q => (x -= q.w) < 0) ?? l[0], m = this.matter(sub.id); if (!m?.by.length) return
    const w = m.by.slice(0, 30).map(([c, n]) => Math.sqrt(n) * (localHour(C[c], t) > 6 ? 1 : 0.15)); let y = this.r() * w.reduce((a, b) => a + b, 0); const c = m.by[Math.max(0, w.findIndex(v => (y -= v) < 0))][0], hour = localHour(C[c], t), now = S.sites.now()
    // the site this person misses: one that is really in trouble in this country
    const bad = APPS.map((_, i) => ({ i, st: now[i].st[c] })).filter(q => q.st >= (sub.over ? 0 : 1) && q.st < 4), worst = bad.filter(q => q.st >= 2), pool = sub.over ? [] : worst.length ? worst : bad, wants = pool.map(q => Math.sqrt(S.sites.model.want(q.i, c, t))); let z = this.r() * wants.reduce((a, b) => a + b, 0); const site = m.site >= 0 ? m.site : pool.length ? pool[Math.max(0, wants.findIndex(v => (z -= v) < 0))].i : -1
    const v = { ...this.slots(m, c), s: site >= 0 ? APPS[site].name : '' }, age = t - m.at, said = this.t.said[m.id], r = this.r(), size = clamp(Math.log10(Math.max(10, m.people)) - 3, 0.6, 5)
    let tone: Tone, list: string[]
    if (sub.over) { tone = 'glad'; list = T.GLAD } else if (m.atk && r < 0.35) { tone = r < 0.15 ? 'panic' : 'angry'; list = T.SCARED[m.atk] }
    else { const q = this.r(), [a, b, c1, d, e] = age < 12 * MIN ? [0.52, 0.66, 0.78, 0.9, 0.9] : m.begun || said?.eta ? [0.05, 0.27, 0.57, 0.72, 0.95] : [0.1, 0.46, 0.76, 0.9, 0.9]; [tone, list] = q < a ? ['ask', T.ASK] : q < b ? ['angry', []] : q < c1 ? ['joke', T.JOKE] : q < d ? ['tip', T.TIP] : q < e ? ['calm', T.WAIT] : ['panic', T.PANIC] }
    if (!list.length) { const sort = site >= 0 ? SORT[APPS[site].kind] ?? 'any' : 'any', idle = sort === 'mail' && (hour < 8 || hour > 18); list = idle || this.r() < 0.25 ? T.ANGRY.any : T.ANGRY[sort] }
    const text = this.pick(list, v, hour); if (text) this.post(c, text, tone, m.id, t, size)
  }
  /** Called after every step of the world. */
  step() {
    const q = this.t, S = this.sim, t = S.s.time
    for (const i of S.s.incidents) { const a = q.arc[i.id]; if (a?.next && t >= a.next) { a.next = 0; if (!i.atk && lossAt(i, t) > 0.15 && i.impact.people > 150000) { const m = this.matter(i.id)!; this.tell({ ...m, people: Math.round(m.lost) }, 'detail', T.DETAIL) } } }
    for (const v of [...q.vows]) if (t > v.until + 5 * MIN) { q.vows.splice(q.vows.indexOf(v), 1); this.kept(v, false) }
    if (S.online > q.rec.v) { if (q.rec.v && t - q.rec.at > 20 * HOUR && S.online > q.rec.v * 1.002) { q.rec.at = t; this.print('record', this.one([0, 1, 2, 3]), T.RECORD, { n: ppl(S.online), t: placeTime(t, 'GB', 51.5, 0) }, { ent: '', lat: 30, lon: 10 }) } q.rec.v = S.online }
    if (S.s.incidents.some(i => i.impact.people * lossAt(i, t) > 3e6) || S.totalOffline > S.totalDemand * 0.02) q.calmAt = t; else if (t - q.calmAt > 3 * DAY && Math.floor((t - q.calmAt) / DAY) % 3 === 0 && !q.press.some(a => a.phase === 'calm' && t - a.t < 2 * DAY)) { const p = this.place(Math.floor(this.r() * 30)); this.print('calm', this.one([0, 1, 2, 3]), T.CALM, { d: soften(Math.floor((t - q.calmAt) / DAY) * DAY), p, P: p && cap(p) }, { ent: '', lat: 30, lon: 10 }) }
    const ev = S.s.worldEvents ? currentEvent(t) : null; if (ev && !q.press.some(a => a.phase === 'info' && a.h.startsWith(ev.name) && t - a.t < 20 * HOUR)) this.brief(`${ev.name}: в сети людно`, 'Людей в интернете заметно больше обычного, нагрузка выше привычной.')
    if (q.next < this.from) q.next = this.from
    if (t >= q.next) { this.speak(); const hot = this.subjects().reduce((a, x) => a + x.w, 0); q.next = t + (0.5 + this.r()) * (hot > 1500 ? 1.1 : hot > 500 ? 1.8 : hot > 0 ? 4 : 40) * MIN }
    if (Object.keys(q.arc).length > 400) { const live = new Set(S.s.incidents.map(i => i.id)); for (const k in q.arc) if (!live.has(k)) delete q.arc[k]; for (const k in q.said) if (!live.has(k) && !S.s.history.some(h => h.id === k)) delete q.said[k] }
  }

  // ------------------------------------------------------------------ feelings
  /** Mood follows what people feel now, trust remembers how they were treated. */
  feel() {
    const q = this.t, S = this.sim, t = S.s.time, h = this.moodAt ? Math.min(DAY, t - this.moodAt) / HOUR : 0; this.moodAt = t; if (h <= 0) return
    const go = (v: number, to: number) => to + (v - to) * Math.exp(-h / (to < v ? 0.4 : 5)), keep = (v: number, f: number) => clamp(75 + (v - 75) * Math.exp(-h / 90) - Math.min(1, f * 2.5) * 4 * h, 0, 100)
    let d = 0, w = 0; for (let c = 0; c < q.mood.length; c++) { const f = S.offline[c] / Math.max(1, S.demand[c]); q.mood[c] = go(q.mood[c], 78 - 75 * Math.min(1, 3 * f)); q.trust[c] = keep(q.trust[c], f); d += S.demand[c]; w += S.demand[c] * q.trust[c] }
    S.sites.now().forEach((x, i) => { const f = x.want ? x.hurt / x.want : 0; q.moodA[i] = go(q.moodA[i], 78 - 75 * Math.min(1, 3 * f)); q.trustA[i] = keep(q.trustA[i], f) }); S.s.trust = clamp(w / Math.max(1, d), 0, 100)
  }
  worldMood() { const q = this.t, S = this.sim; let d = 0, w = 0; q.mood.forEach((m, c) => { d += S.demand[c]; w += S.demand[c] * m }); return w / Math.max(1, d) }
  /** Changes the trust where people noticed the matter, the more the larger the share of people it touched. */
  private trust(m: Matter, v: number, mood = 0) {
    const q = this.t, S = this.sim; for (const [c, p] of m.by) { const k = Math.min(1, 0.25 + (p / Math.max(1, S.demand[c])) * 8); q.trust[c] = clamp(q.trust[c] + v * k, 0, 100); q.mood[c] = clamp(q.mood[c] + mood * k, 0, 100) }
    const i = S.s.incidents.find(x => x.id === m.id), hit = m.site >= 0 ? [m.site] : i ? S.sites.ofIncidentHits(i).filter(x => x.worst > 1).map(x => x.i) : []; for (const a of hit) { q.trustA[a] = clamp(q.trustA[a] + v * 0.8, 0, 100); q.moodA[a] = clamp(q.moodA[a] + mood * 0.8, 0, 100) }
  }
  private kept(v: Talk['vows'][number], ok: boolean) { const m = this.matter(v.inc); if (!m) return; this.trust(m, ok ? 4 : -8, ok ? 3 : -8); this.echo(m, ok ? 'kept' : 'broken', 2); if (!ok) this.sim.events.push({ e: 'toast', text: `${v.name}: обещанное время прошло, люди верят меньше`, tone: 'bad' }) }
  private echo(m: Matter, k: keyof typeof T.REACT, n: number) { for (let j = 0; j < n; j++) { const c = m.by[Math.floor(this.r() * Math.min(8, m.by.length))]?.[0]; if (c === undefined) return; const now = this.sim.sites.now(), bad = APPS.findIndex((_, i) => now[i].st[c] >= 2 && now[i].st[c] < 4), x = this.pick(T.REACT[k], { ...this.slots(m, c), s: bad >= 0 ? APPS[bad].name : '' }); if (x) this.post(c, x, k === 'lie' || k === 'broken' || k === 'silent' ? 'angry' : 'glad', m.id, this.sim.s.time + (0.2 + 1.5 * j + this.r()) * MIN, 2) } }
  /** Whether an answer would be true or make sense, for the hint under the button. */
  answers(id: string) { const m = this.matter(id); if (!m) return null; const said = this.t.said[id] ?? {}; return { id, name: m.o, over: !!m.end, left: m.left, people: m.people, lost: m.lost, said, vow: this.t.vows.find(v => v.inc === id) ?? null } }
  /** The player answers with one button. */
  answer(id: string, a: Answer): string {
    const m = this.matter(id), q = this.t, t = this.sim.s.time; if (!m) return 'Об этом уже забыли'; const said = (q.said[id] ??= {}); if (said[a] && a !== 'eta') return 'Вы это уже говорили'
    if (a === 'eta' && (m.end || m.left <= 0)) return m.end ? 'Всё уже починили' : 'Сначала начните ремонт, тогда будет известен срок'
    const again = !!said.eta; said[a] = t; const working = !!m.end || m.lost < Math.max(20000, m.people * 0.1)
    if (a !== 'silent') { const x = this.pick(T.OWN[a], this.slots(m)) || { known: 'Мы знаем о проблеме.', eta: `Чиним. Осталось примерно ${soften(m.left)}.`, sorry: 'Извините.', fine: 'Всё работает.' }[a]; this.post(-1, x, 'own', id, t, 6) }
    if (a === 'known') { this.trust(m, t - m.at < 15 * MIN ? 3 : 1.5, 3); this.echo(m, 'known', 2) }
    else if (a === 'eta') { q.vows = q.vows.filter(v => v.inc !== id); q.vows.push({ inc: id, at: t, until: t + m.left, name: m.o }); this.trust(m, again ? -2 : 1.5, 3); this.echo(m, 'eta', 2) }
    else if (a === 'sorry') { this.trust(m, 1, 5); this.echo(m, 'sorry', 2) }
    else if (a === 'fine') { if (working) this.trust(m, 2, 4); else this.trust(m, -7, -8); this.echo(m, working ? 'fine' : 'lie', working ? 2 : 3) }
    else { this.trust(m, -2, -3); this.echo(m, 'silent', 1) }
    return ''
  }
  /** What is discussed most in the last hours. */
  topics() {
    const t = this.sim.s.time, m = new Map<string, { n: number; w: number }>(); for (const p of this.t.feed) if (p.topic && p.t <= t && t - p.t < 6 * HOUR) { const x = m.get(p.topic) ?? { n: 0, w: 0 }; x.n += 1 + p.re.length; x.w += (1 + p.re.length + p.k / 200) * Math.exp(-(t - p.t) / (2 * HOUR)); m.set(p.topic, x) }
    return [...m].sort((a, b) => b[1].w - a[1].w).slice(0, 8).flatMap(([id, x]) => { const y = this.matter(id); return y ? [{ id, name: `${y.k}: ${y.o}`, n: x.n, over: !!y.end, ent: y.ent }] : [] })
  }
}
