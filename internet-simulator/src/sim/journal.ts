import { APP_IDX, APPS } from '../data/apps'
import { KINDS } from './kinds'
import { groupOf } from './names'
import type { GameState, JournalEntry, OldEntity } from './types'
import type { World } from './world'

export const DAY = 86400000
const RAW_DAYS = 90, RAW_MAX = 5000, DAY_KEEP = 400

export interface Service { id: string; name: string; prov: string; nodes: string[]; k: number; dns: number; cdn: number }
export const SERVICES: Service[] = [
  { id: 'video', name: 'Видео', prov: 'google', nodes: ['cloud:gcp:us-central1', 'cloud:gcp:europe-west4'], k: 2.2, dns: 0.5, cdn: 0.8 },
  { id: 'social', name: 'Соцсети', prov: 'meta', nodes: ['cloud:aws:us-east-1'], k: 2.4, dns: 0.6, cdn: 0.5 },
  { id: 'search', name: 'Поиск', prov: '', nodes: ['dc:google:council-bluffs-us', 'dc:google:the-dalles-us', 'dc:google:hamina-fi', 'cloud:gcp:asia-east1', 'cloud:gcp:europe-west1'], k: 1.1, dns: 0.6, cdn: 0.1 },
  { id: 'games', name: 'Игры', prov: '', nodes: ['cloud:aws:eu-central-1', 'cloud:aws:us-east-1', 'cloud:aws:ap-northeast-1', 'cloud:aws:ap-northeast-2', 'cloud:azure:westeurope', 'ix:ix:de-cix-frankfurt'], k: 1.1, dns: 0.4, cdn: 0.4 },
  { id: 'banks', name: 'Банки', prov: '', nodes: ['cloud:azure:northeurope', 'cloud:azure:uksouth', 'cloud:oracle:eu-frankfurt-1', 'cloud:oracle:us-ashburn-1', 'cloud:aws:eu-west-1', 'cloud:alibaba:cn-shanghai'], k: 1.1, dns: 0.7, cdn: 0.1 },
  { id: 'mail', name: 'Почта', prov: 'microsoft', nodes: ['dc:google:dublin-ie', 'cloud:azure:westeurope'], k: 1.6, dns: 0.7, cdn: 0 },
  { id: 'ai', name: 'ИИ', prov: '', nodes: ['cloud:azure:eastus2', 'cloud:gcp:us-central1', 'cloud:aws:us-west-2', 'cloud:azure:swedencentral', 'cloud:aws:us-east-2'], k: 1.1, dns: 0.3, cdn: 0.2 },
]
export const inService = (v: Service, n: { id: string; p: string }) => v.nodes.includes(n.id) || (!!v.prov && n.p === v.prov)

export interface UptimeStats { uptime: number; uptimeAuto: number; n: number; manual: number; down: number; downAuto: number; mttr: number; longest: number; running: number; status: 'ok' | 'warn' | 'down' | 'off'; from: number; to: number }
export interface Bar { a: number; b: number; up: number; auto: number; n: number; list: { i: string; n: string; a: number; b: number; m: boolean }[] }

/**
 * Every uptime figure is calculated from the event journal and nothing else.
 *   object (node, cable): any incident counts in full, a manual switch-off counts by the part that is off, overlaps are not counted twice;
 *   world, country, provider, service: incidents count by the share of people or capacity they took away.
 * Entity ids: node and cable ids, "world", "c:DE", "p:aws", "s:video", "a:youtube".
 */
export class Journal {
  private srvSum = new Map<string, number>(); private svc = new Map<string, number>()
  constructor(private s: GameState, private w: World) {
    for (const n of w.nodes) {
      const g = groupOf(n); this.srvSum.set(g, (this.srvSum.get(g) ?? 0) + n.srv)
      for (const v of SERVICES) if (inService(v, n)) this.svc.set(v.id, (this.svc.get(v.id) ?? 0) + n.srv ** 0.6)
      if (n.t === 'dns' || n.t === 'cdn') this.svc.set(n.t, (this.svc.get(n.t) ?? 0) + n.srv ** 0.6)
    }
  }
  isObject(id: string) { return !(id === 'world' || id.startsWith('c:') || id.startsWith('p:') || id.startsWith('s:') || id.startsWith('a:')) }
  /** Which part of an entity a journal entry takes away, 0..1. */
  weight(e: JournalEntry, id: string): number {
    if (this.isObject(id)) return e.t === id ? e.w : 0
    if (id === 'world') return e.ws
    if (id.startsWith('a:')) { const k = APP_IDX.get(id.slice(2)); return e.ap?.find(x => x[0] === k)?.[1] ?? 0 }
    if (id.startsWith('c:')) { const ci = this.w.data.countries.findIndex(c => c.cc === id.slice(2)); return e.c.find(x => x[0] === ci)?.[1] ?? 0 }
    const n = this.w.node(e.t); if (!n) return 0
    if (id.startsWith('p:')) { const g = id.slice(2); return groupOf(n) === g ? (e.w * n.srv) / (this.srvSum.get(g) || 1) : 0 }
    const v = SERVICES.find(x => x.id === id.slice(2)); if (!v) return 0
    const k = (e.m ? e.w : KINDS[e.k].k) * n.srv ** 0.6, own = inService(v, n) ? (k / (this.svc.get(v.id) || 1)) * v.k : 0
    return Math.min(1, own + (n.t === 'dns' ? (k / (this.svc.get('dns') || 1)) * 3.2 * v.dns : n.t === 'cdn' ? (k / (this.svc.get('cdn') || 1)) * 2.4 * v.cdn : 0))
  }
  private end(e: JournalEntry) { return e.b || this.s.time }
  /** Severity collected by an entry up to moment t; exact at every change of course, linear in between. */
  effAt(e: JournalEntry, t: number): number {
    const x = this.end(e); if (t <= e.a) return 0; if (t >= x) return e.eff
    let a = e.a, v = 0; const h = e.h; for (let i = 0; i < h.length; i += 2) { if (h[i] >= t) return v + ((h[i + 1] - v) * (t - a)) / Math.max(1, h[i] - a); a = h[i]; v = h[i + 1] }
    return v + ((e.eff - v) * (t - a)) / Math.max(1, x - a)
  }
  /** Lost milliseconds within [a, b]. `manual` chooses whether manual switch-offs are counted. */
  private lost(list: [JournalEntry, number][], obj: boolean, a: number, b: number, manual: boolean): number {
    if (!obj) { let v = 0; for (const [e, w] of list) { if (e.m && !manual) continue; if (Math.min(b, this.end(e)) > Math.max(a, e.a)) v += (this.effAt(e, b) - this.effAt(e, a)) * w } return Math.min(b - a, v) }
    const pts: number[] = [], act: [number, number, number][] = []
    for (const [e, w] of list) { if (e.m && !manual) continue; const x = Math.max(a, e.a), y = Math.min(b, this.end(e)); if (y > x) { act.push([x, y, w]); pts.push(x, y) } }
    if (!act.length) return 0
    if (act.length === 1) return (act[0][1] - act[0][0]) * act[0][2]
    pts.sort((p, q) => p - q); let v = 0
    for (let i = 1; i < pts.length; i++) { const p = pts[i - 1], q = pts[i]; if (q === p) continue; let m = 0; for (const [x, y, w] of act) if (x <= p && y >= q && w > m) m = w; v += (q - p) * m }
    return v
  }
  private relevant(id: string): [JournalEntry, number][] { const o: [JournalEntry, number][] = [], min = this.isObject(id) ? 0 : 0.0002; for (const e of this.s.journal) { const w = this.weight(e, id); if (w > min) o.push([e, w]) } return o }

  stats(id: string, from = 0, list = this.relevant(id)): UptimeStats {
    const s = this.s, to = s.time, start = Math.max(from, s.stats.since), age = Math.max(1, to - start), obj = this.isObject(id), old = s.old[id]
    let down = this.lost(list, obj, start, to, true), auto = this.lost(list, obj, start, to, false), n = 0, manual = 0, longest = 0, fix = 0, closed = 0, last = s.stats.since
    let status: UptimeStats['status'] = 'ok'
    for (const [e, w] of list) {
      const x = this.end(e); last = Math.max(last, x)
      if (!e.b) { if (e.m && obj) status = 'off'; else if (status !== 'off') status = w > (obj ? 0.3 : 0.12) ? 'down' : status === 'down' ? 'down' : 'warn' }
      if (x < start) continue
      if (e.m) manual++; else { n++; longest = Math.max(longest, x - e.a); if (e.b) { fix += x - e.a; closed++ } }
    }
    if (old) for (const k in old.days) { const d = +k * DAY; if (d + DAY > start) { down += old.days[k][0]; auto += old.days[k][0] - old.days[k][1]; n += old.days[k][2] } }
    if (old && start <= s.stats.since) { const days = Object.values(old.days).reduce((q, x) => [q[0] + x[0], q[1] + x[1], q[2] + x[2]], [0, 0, 0]); down += old.down - days[0]; auto += old.down - old.manual - (days[0] - days[1]); n += old.n - days[2]; manual += old.m; longest = Math.max(longest, old.longest); fix += old.fixSum; closed += old.n }
    down = Math.min(age, down); auto = Math.max(0, Math.min(down, auto))
    return { uptime: 1 - down / age, uptimeAuto: 1 - auto / age, n, manual, down, downAuto: auto, mttr: closed ? fix / closed : 0, longest, running: status === 'ok' ? to - last : 0, status, from: start, to }
  }
  bars(id: string, from: number, to: number, count: number): Bar[] {
    const list = this.relevant(id), obj = this.isObject(id), step = (to - from) / count, since = this.s.stats.since, old = this.s.old[id], out: Bar[] = []
    for (let i = 0; i < count; i++) {
      const a = from + i * step, b = a + step
      if (b <= since || a >= this.s.time) { out.push({ a, b, up: -1, auto: -1, n: 0, list: [] }); continue }
      const x = Math.max(a, since), y = Math.min(b, this.s.time), len = Math.max(1, y - x), near = list.filter(([e]) => e.a < y && this.end(e) > x)
      let d = this.lost(near, obj, x, y, true), m = this.lost(near, obj, x, y, false), n = near.filter(([e]) => !e.m).length
      if (old) for (let k = Math.floor(x / DAY); k * DAY < y; k++) { const o = old.days[k]; if (!o) continue; const f = Math.max(0, Math.min(y, (k + 1) * DAY) - Math.max(x, k * DAY)) / DAY; d += o[0] * f; m += (o[0] - o[1]) * f; n += k * DAY >= x ? o[2] : 0 }
      out.push({ a, b, up: Math.max(0, 1 - d / len), auto: Math.max(0, 1 - m / len), n, list: near.sort((p, q) => q[1] - p[1]).slice(0, 5).map(([e]) => ({ i: e.i, n: e.n, a: e.a, b: e.b, m: !!e.m })) })
    }
    return out
  }
  marks(id: string, from: number) { return this.relevant(id).filter(([e]) => this.end(e) >= from).sort((a, b) => b[1] - a[1]).slice(0, 60).map(([e]) => ({ a: e.a, b: e.b, m: !!e.m, n: e.n })) }

  /** Overall reliability of every object, for ratings and the globe layer. One pass over the journal. */
  allObjects(): Map<string, number> {
    const by = new Map<string, [JournalEntry, number][]>(), out = new Map<string, number>()
    for (const e of this.s.journal) { const l = by.get(e.t); if (l) l.push([e, e.w]); else by.set(e.t, [[e, e.w]]) }
    for (const id of new Set([...by.keys(), ...Object.keys(this.s.old)])) if (this.isObject(id)) out.set(id, this.stats(id, 0, by.get(id) ?? []).uptime)
    return out
  }
  /** Entries older than 90 days become daily sums, days older than 400 days become totals. */
  compact() {
    const s = this.s, limit = s.time - RAW_DAYS * DAY, over = s.journal.length - RAW_MAX
    const go = s.journal.filter((e, i) => e.b && (e.b < limit || i < over)); if (!go.length) return
    const set = new Set(go), ids = ['world', ...SERVICES.map(v => 's:' + v.id)]
    for (const e of go) {
      const n = this.w.node(e.t), targets = [e.t, ...ids, ...(n ? ['p:' + groupOf(n)] : []), ...e.c.map(([c]) => 'c:' + this.w.data.countries[c].cc), ...(e.ap ?? []).map(([k]) => 'a:' + APPS[k].id)].filter(x => !x.startsWith('a:') || APP_IDX.has(x.slice(2)))
      for (const id of new Set(targets)) {
        const w = this.weight(e, id); if (w <= (this.isObject(id) ? 0 : 0.0002)) continue
        const o: OldEntity = (s.old[id] ??= { n: 0, m: 0, down: 0, manual: 0, longest: 0, fixSum: 0, days: {} }), len = e.b - e.a, total = (this.isObject(id) ? len : e.eff) * w
        o.down += total; if (e.m) { o.m++; o.manual += total } else { o.n++; o.longest = Math.max(o.longest, len); o.fixSum += len }
        for (let d = Math.floor(e.a / DAY); d * DAY < e.b; d++) { const p0 = Math.max(e.a, d * DAY), p1 = Math.min(e.b, (d + 1) * DAY), part = !len ? 0 : this.isObject(id) ? total * ((p1 - p0) / len) : (this.effAt(e, p1) - this.effAt(e, p0)) * w, x = (o.days[d] ??= [0, 0, 0]); x[0] = Math.round(x[0] + part); if (e.m) x[1] = Math.round(x[1] + part); else if (d === Math.floor(e.a / DAY)) x[2]++ }
      }
    }
    s.journal = s.journal.filter(e => !set.has(e)); const cutDay = Math.floor(s.time / DAY) - DAY_KEEP
    for (const id in s.old) for (const d in s.old[id].days) if (+d < cutDay) delete s.old[id].days[d]
  }
}
