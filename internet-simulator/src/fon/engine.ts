import { activity } from '../sim/demand'
import { big, int, plural } from '../sim/format'
import { hash01, nextRand } from '../sim/rng'
import { ADDS, brandsIn, BUGS, BY, costOf, countriesIn, FEAT, FEATS, HW, hoursOf, LIST, nameOf, partOf, phonesIn, PRESET, RG, RGS, rgOf, RIVALS, usual, whoIs, worthOf, yearSales } from './data'
import type { Bug, BugKind, Cfg, Crisis, CrisisKind, Ev, FonState, HwKind, Land, Model, Part, Review, Rg, Spec, Upd, UpdKind } from './types'
import { ANSWERS, FEED, REV, REV_BUG, REV_HW } from './words'

/** A mistake that has not shown itself. A plain number, because Infinity does not survive JSON. */
const NEVER = 9e15
export const MIN = 60000, HOUR = 3600000, DAY = 24 * HOUR, YEAR = 365 * DAY
/** What is written down in the history, in this order. Money is in USD. */
export const KEYS = ['fleet', 'on', 'use', 'day', 'share', 'base', 'fresh', 'safe', 'crash', 'bat', 'stars', 'compl', 'stock', 'traffic', 'queue', 'sold', 'gone', 'back', 'inc', 'out'] as const
export type Key = (typeof KEYS)[number]
export const STEPS = [0.01, 0.05, 0.2, 0.5, 1], GAP = [1, 3, 6, 12]
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v)), sum = (l: number[]) => l.reduce((a, x) => a + x, 0), num = (v: number) => +v.toPrecision(6)
const PARTS: Part[] = ['price', 'bat', 'cam', 'fast', 'upd', 'rel', 'soft'], WEIGHT: Record<Part, number> = { price: 0.16, bat: 0.17, cam: 0.13, fast: 0.13, upd: 0.1, rel: 0.2, soft: 0.11 }
export const newFon = (seed: number, t: number): FonState => ({ v: 1, on: false, nm: '', col: '#4F86E8', sign: 0, os: '', hq: 'DE', at: t, t, rng: seed | 0, next: 1, real: false, mods: [], upds: [], lands: [], svc: 5, agents: 20, auto: true, fixq: 0, calls: 0, gone: 0, inc: 0, out: 0, capex: 0, reps: 0, auth: true, crises: [], plan: [], past: [], nextC: t + 20 * HOUR, rev: [], dist: [0, 0, 0, 0, 0], ev: [], rivals: RIVALS.map((nm, i) => ({ nm, k: 1, next: t + (6 + i * 9) * HOUR, hot: 0, bad: 0 })), paint: [0, 0, 0, 0, 0, 0, 0, 0], h5: [], h1: [], hd: [], cut: [], curve: {} })

/** What the company takes from the rest of the game, and what it gives back. */
export interface Outside {
  now(): number; net(cc: string): number /* share of people whose internet works */
  news(h: string, x: string, lat: number, lon: number): void; say(cc: string, text: string, tone: 'angry' | 'glad' | 'calm' | 'joke' | 'ask'): void; toast(text: string, tone: 'ok' | 'info' | 'bad'): void
}
export interface Now { fleet: number; on: number; use: number; off: number /* switched on, but without internet */; day: number /* sales a day */; share: number; base: number; fresh: number; safe: number; crash: number /* a day per 1000 phones */; bat: number; stars: number; compl: number; stock: number; traffic: number /* Gbit/s */; queue: number /* days in the repair shops */; incD: number; outD: number; costs: [string, number][]; loading: number; perSec: number }
const NIL = (): Now => ({ fleet: 0, on: 0, use: 0, off: 0, day: 0, share: 0, base: 0, fresh: 0, safe: 0, crash: 0, bat: 0, stars: 0, compl: 0, stock: 0, traffic: 0, queue: 0, incD: 0, outD: 0, costs: [], loading: 0, perSec: 0 })
export const verName = (u: Upd) => (u.v[2] ? u.v.join('.') : `${u.v[0]}.${u.v[1]}`)
/** Share of the phones that already took a changed setting: they learn about it when they are online. */
export const spread = (c: Cfg, t: number) => 1 - Math.exp(-Math.max(0, t - c.at) / (2.2 * HOUR))
const DUTY = 60 * MIN

export class Fon {
  now = NIL(); rate = new Map<string, number>() /* "cc:upd" -> phones a second */; private goal: { t: number; step: number } | null = null; private revAt = 0; private sayAt = 0
  constructor(public s: FonState, private out: Outside) {}
  r() { return nextRand(this.s) }
  id() { return this.s.next++ }
  model(i: number) { return this.s.mods.find(m => m.i === i) }
  upd(i: number) { return this.s.upds.find(u => u.i === i) }
  land(cc: string) { return this.s.lands.find(l => l.cc === cc) }
  log(k: Ev['k'], x: string, t = this.s.t) { this.s.ev.push({ t, x, k }); if (this.s.ev.length > 200) this.s.ev.splice(0, this.s.ev.length - 200) }
  /** The company with its system name and firmware, for texts. */
  full(u: Upd) { return `${this.s.os} ${verName(u)}` }

  // ------------------------------------------------------------------ creation
  create(o: { nm: string; col: string; sign: number; os: string; hq: string; ready: boolean }) {
    const s = this.s, t = s.t; Object.assign(s, { on: true, nm: o.nm.trim() || 'Мой телефон', col: o.col, sign: o.sign, os: o.os.trim() || 'Мой OS', hq: o.hq, at: t }); s.nextC = t + (14 + this.r() * 20) * HOUR
    if (!o.ready) { const u = this.make('base', [1, 0, 0], t); u.at = t; this.enter([o.hq]); this.addModel(`${s.nm} 1`, structuredClone(PRESET.mid.sp), [0, 1, 2], 0, true); this.land(o.hq)!.aw = 0.12; this.log('info', `${s.nm} начинает работу: ${nameOf(o.hq)}`) } else this.ready(o.hq)
    this.step(t + 1000); this.record(this.s.t, true)
  }
  /** A company that already sells phones: four models, millions of phones with firmware of different age. */
  private ready(hq: string) {
    const s = this.s, t = s.t, home = rgOf(hq), old = (v: [number, number, number], days: number, k: UpdKind = 'feat', adds: string[] = []) => { const u = this.make(k, v, t - days * DAY); u.at = u.out = u.sec = t - days * DAY; u.adds = adds; u.stage = -1; return u }
    const us = [old([2, 4, 0], 330), old([3, 0, 0], 190, 'os', ['look', 'cam']), old([3, 1, 0], 45, 'feat', ['speed', 'lock'])]
    const near = [...countriesIn(home)].sort((a, b) => yearSales(b) - yearSales(a)).slice(0, 26), far = LIST.map(c => c.cc).filter(c => !near.includes(c)).sort((a, b) => yearSales(b) - yearSales(a)).slice(0, 34); this.enter([...new Set([hq, ...near, ...far])])
    const mk = (nm: string, p: string, days: number, d: Partial<Spec> = {}) => { const m = this.addModel(nm, { ...structuredClone(PRESET[p].sp), ...d }, [0, 1, 2 + (days % 5)], 0, true, t - days * DAY); m.base = us[days > 330 ? 0 : days > 190 ? 0 : days > 45 ? 1 : 2].i; return m }
    const ms = [mk(`${s.nm} 4`, 'mid', 430, { chip: 2, cam: 2 }), mk(`${s.nm} Лайт`, 'low', 260), mk(`${s.nm} 5`, 'mid', 120), mk(`${s.nm} 5 Макс`, 'top', 60)], part = [0.42, 0.3, 0.2, 0.08], ver = [[0.17, 0.27, 0.56], [0.1, 0.25, 0.65], [0, 0.18, 0.82], [0, 0.09, 0.91]]
    for (const l of s.lands) { const base = l.cc === hq ? 0.15 : rgOf(l.cc) === home ? 0.045 + this.r() * 0.05 : 0.006 + this.r() * 0.016, n = phonesIn(l.cc) * base, rich = usual(l.cc) / 400; l.aw = clamp(base * 4.5 + 0.12, 0, 0.8); l.rep = 52 + this.r() * 14; l.stars = 3.7 + this.r() * 0.4; l.at = t - 700 * DAY; const w = part.map((p, i) => p * (i === 1 ? 1 / Math.max(0.5, rich) : i > 1 ? Math.min(1.7, rich) : 1)), W = sum(w); ms.forEach((m, i) => { l.fleet[m.i] = {}; ver[i].forEach((v, j) => { if (v) l.fleet[m.i][us[j].i] = (n * w[i] * v) / W; m.sold += (n * w[i] * v * 1.12) / W }) }) }
    for (const u of us) { u.mods = ms.map(m => m.i); for (const l of s.lands) u.roll[l.cc] = { p: 1, at: u.at } }
    const next = this.make('os', [4, 0, 0], t - 3 * HOUR); next.at = t; next.sec = t; next.adds = ['look', 'edit', 'bat']; next.mods = ms.slice(1).map(m => m.i); next.mb = 1900; next.test = 6; next.bugs = [this.bug('drain', 0.05)]; s.dist = [90, 70, 160, 420, 610].map(v => v * 40); s.sold0 = sum(ms.map(m => m.sold)); s.paint = [3, 2, 2, 1.6, 1.4, 1, 0.8, 0.5].map(v => (v / 12.3) * s.sold0!)
    this.log('info', `${s.nm}: 4 модели в ${s.lands.length} странах`); this.log('upd', `${this.full(next)} готова к выпуску`); for (const m of ms) { m.stock = 0; m.auto = true } this.adjust(true); for (const m of ms) { m.fab /= 1.45; m.stock = m.fab * 21 }
  }
  enter(ccs: string[]) {
    for (const cc of ccs) { if (this.land(cc) || !BY.has(cc)) continue; const known = Math.max(0, ...this.s.lands.filter(l => rgOf(l.cc) === rgOf(cc)).map(l => l.aw * 0.35)); this.s.lands.push({ cc, at: this.s.t, fleet: {}, aw: Math.max(0.04, known), rep: 55, stars: 4, parts: { price: 0.7, bat: 0.7, cam: 0.7, fast: 0.7, upd: 0.8, rel: 0.85, soft: 0.75 }, compl: 0, cfg: {}, ads: 1, shops: false, ops: true, k: 1, promo: null, gain: 0, lost: 0, day: 0 }) }
  }
  /** The country is left: nothing is sold there, the phones stay with the people and get updates. */
  sell(ccs: string[], on: boolean) { if (on) { this.enter(ccs); for (const cc of ccs) { const l = this.land(cc); if (l) delete l.shut } } else for (const cc of ccs) { const l = this.land(cc); if (l) l.shut = 1 } this.log('info', `${on ? 'Начали' : 'Прекратили'} продажи: ${ccs.length === 1 ? nameOf(ccs[0]) : `стран ${ccs.length}`}`) }
  /** Hours until a new phone is on sale: a simplification of the game, in life it takes about a year. */
  prep(sp: Spec) { return this.s.real ? (240 + sp.chip * 25 + (sp.fold ? 120 : 0)) * DAY : (1 + sp.chip * 0.7 + (sp.fold ? 1.5 : 0)) * HOUR }
  addModel(nm: string, sp: Spec, col: number[], pr = 0, quick = false, at = 0): Model {
    const t = this.s.t, last = this.lastUpd(), i = this.id(), from = at || t, m: Model = { i, nm: nm.trim().slice(0, 22) || `${this.s.nm} ${i}`, sp, col: col.length ? col : [0], pr: pr || Math.round((worthOf(sp) * 0.97) / 10) * 10 - 1, from, at: at || (quick ? t : t + this.prep(sp)), base: last?.i ?? 0, sold: 0, back: 0, stock: 0, fab: 0, auto: true, wait: 0, got: 0 }
    const x = this.r(); if (!at && x < 0.3) m.hw = { k: (['swell', 'screen', 'cam', 'port'] as HwKind[])[Math.floor(this.r() * 4)], sh: 0.012 + this.r() * 0.03, when: m.at + (9 + this.r() * 40) * DAY }
    this.s.mods.push(m); if (last && !last.mods.includes(i)) last.mods.push(i); m.fab = Math.max(200, this.guess(m).day * 1.2); m.stock = m.fab * (at ? 14 : 9); if (!at) { this.pay('Разработка и завод', 4e6 + costOf(sp) * m.stock, true); this.log('model', m.at > t ? `Готовим к выпуску ${m.nm}` : `${m.nm} поступил в продажу`) } return m
  }
  endModel(i: number, on = false) { const m = this.model(i); if (!m) return; if (on) delete m.end; else m.end = this.s.t; this.log('model', on ? `${m.nm} снова выпускается` : `${m.nm} снят с производства`) }
  setModel(i: number, p: Partial<Pick<Model, 'pr' | 'fab' | 'auto' | 'nm' | 'col'>>) { const m = this.model(i); if (!m) return; if (p.pr !== undefined && Math.abs(p.pr - m.pr) >= 1) this.log('price', `${m.nm}: ${int(m.pr)} → ${int(p.pr)} $`); Object.assign(m, p); this.adjust(true) }

  // ------------------------------------------------------------------ firmware
  lastUpd(): Upd | undefined { return this.s.upds.filter(u => !u.off && u.at <= this.s.t && (u.out || u.k === 'base')).at(-1) }
  private bug(k: BugKind, sh: number): Bug { return { k, sh, w: 0, when: NEVER, at: this.s.t } }
  private make(k: UpdKind, v: [number, number, number], from: number): Upd { const u: Upd = { i: this.id(), nm: '', v, k, from, at: from, test: 0, adds: [], fixes: [], mb: k === 'os' ? 1800 : k === 'feat' ? 420 : k === 'sec' ? 160 : 90, mods: this.s.mods.map(m => m.i), bugs: [], roll: {}, out: 0, stage: -1, next: 0, guard: true, sec: from }; this.s.upds.push(u); return u }
  /** Number of the next version. */
  nextVer(k: UpdKind): [number, number, number] { const top = this.s.upds.reduce((a, u) => (u.v[0] * 1e6 + u.v[1] * 1e3 + u.v[2] > a[0] * 1e6 + a[1] * 1e3 + a[2] ? u.v : a), [1, 0, 0] as [number, number, number]); return k === 'os' ? [top[0] + 1, 0, 0] : k === 'feat' ? [top[0], top[1] + 1, 0] : [top[0], top[1], top[2] + 1] }
  buildMs(k: UpdKind, adds: number, test: number) { const h = { base: 0, os: 1.6, feat: 0.35, sec: 0.25, fix: 0.3 }[k] + adds * 0.12; return this.s.real ? (h * 24 + 4) * DAY / 4 + test * 6 * HOUR : (h + test) * HOUR }
  /** Known mistakes of the firmware that people have now. */
  known(): BugKind[] { const l = this.lastUpd(); return l ? [...new Set(l.bugs.filter(b => b.seen).map(b => b.k))] : [] }
  order(o: { k: 'os' | 'feat' | 'sec' | 'fix'; nm?: string; adds: string[]; mods: number[]; test: number; go?: string[] }): Upd {
    const s = this.s, t = s.t, old = this.lastUpd(), u = this.make(o.k, this.nextVer(o.k), t), A = ADDS.filter(a => o.adds.includes(a.id)); u.nm = o.nm?.trim().slice(0, 30) ?? ''; u.adds = A.map(a => a.id); u.test = o.test; u.mods = o.mods.slice(); u.mb += sum(A.map(a => a.mb)); u.at = t + this.buildMs(o.k, A.length, o.test); u.sec = t; if (o.go) u.go = o.go
    // mistakes known today are repaired; unknown ones pass on; new ones depend on how long the firmware is tested
    if (old) { u.fixes = [...new Set(old.bugs.filter(b => b.seen).map(b => b.k))]; for (const b of old.bugs) if (b.seen) b.by ??= u.i; else if (!u.fixes.includes(b.k)) u.bugs.push({ ...b, when: NEVER, w: b.w, at: t }) }
    const risk = { os: 2.3, feat: 0.75, sec: 0.22, fix: 0.18 }[o.k] + A.length * 0.24, k = o.test >= 24 ? 0.08 : o.test >= 6 ? 0.22 : o.test >= 1 ? 0.5 : 1, kinds = Object.keys(BUGS) as BugKind[]; let left = risk * k
    while (left > 0) { if (this.r() < Math.min(1, left)) { let W = sum(kinds.map(x => (x === 'boot' && o.test >= 6 ? 0 : BUGS[x].w))), x = this.r() * W, i = 0; while (i < kinds.length - 1 && (x -= kinds[i] === 'boot' && o.test >= 6 ? 0 : BUGS[kinds[i]].w) > 0) i++; const kind = kinds[i]; if (!u.bugs.some(b => b.k === kind)) u.bugs.push(this.bug(kind, kind === 'boot' ? 0.004 + this.r() * 0.02 : 0.04 + this.r() * 0.3)) } left-- }
    this.pay('Программа', { os: 9e6, feat: 1.6e6, sec: 3e5, fix: 2e5 }[o.k] + o.test * 4e4, true); this.log('upd', `${this.full(u)}: ${o.test ? `собираем и проверяем ${o.test} ч` : 'собираем без проверки'}`); return u
  }
  /** The number of phones of the models that this firmware is for, by countries. */
  target(u: Upd, cc?: string) { let n = 0; for (const l of this.s.lands) if (!cc || l.cc === cc) for (const m of u.mods) for (const v in l.fleet[m]) if (!u.only || +v === u.only || +v >= u.i) n += l.fleet[m][v]; return n }
  have(u: Upd, cc?: string) { let n = 0; for (const l of this.s.lands) if (!cc || l.cc === cc) for (const m of u.mods) for (const v in l.fleet[m]) if (+v >= u.i) n += l.fleet[m][v]; return n }
  /** Offers the firmware to a share of phones in these countries. The share never becomes smaller: phones do not go back. */
  roll(i: number, ccs: string[], p?: number, hold?: boolean) {
    const u = this.upd(i), t = this.s.t; if (!u || u.at > t || u.off) return; const first = !u.out
    for (const cc of ccs) { if (!this.land(cc)) continue; const r = (u.roll[cc] ??= { p: 0, at: t }); if (p !== undefined) r.p = clamp(p, 0, 1); if (hold !== undefined) { if (hold) r.hold = 1; else delete r.hold } }
    if (first && Object.values(u.roll).some(r => r.p > 0)) { u.out = t; u.stage = -1; this.log('upd', `Начали выпуск ${this.full(u)}`); if (u.k === 'os' || u.k === 'feat') { const h = BY.get(this.s.hq)!; this.out.news(`${this.s.nm} выпускает ${this.full(u)}`, `Обновление получат ${big(this.target(u))} телефонов, но не все сразу: сначала небольшая часть.`, h.lat, h.lon) } } else if (hold !== undefined) this.log('upd', `${this.full(u)}: ${hold ? 'пауза' : 'продолжаем'}, ${this.where(ccs)}`); else if (p !== undefined) this.log('upd', `${this.full(u)}: доступно ${Math.round(p * 100)}%, ${this.where(ccs)}`)
    this.aim(u)
  }
  where(ccs: string[]) { if (ccs.length >= this.s.lands.length) return 'весь мир'; if (ccs.length === 1) return nameOf(ccs[0]); const r = new Set(ccs.map(rgOf)); return r.size === 1 ? RG[[...r][0]] : `стран ${ccs.length}` }
  /** Safe rollout: 1, 5, 20, 50 and 100% with pauses, in the chosen countries. */
  steps(i: number, ccs: string[], on: boolean) { const u = this.upd(i); if (!u || u.at > this.s.t || u.off) return; if (!on) { u.stage = -1; return } const now = Math.max(0, ...ccs.map(c => u.roll[c]?.p ?? 0)), k = Math.max(0, STEPS.findIndex(x => x > now + 1e-6)); this.roll(i, ccs, Math.max(now, STEPS[k])); u.slow = 1; for (const c of ccs) delete u.roll[c]?.hold; u.stage = k; u.next = this.s.t + (GAP[k] ?? 0) * HOUR; if (k >= STEPS.length - 1) u.stage = -1 }
  /** Nobody gets it any more; phones that have it wait for a repair or a return. */
  withdraw(i: number) { const u = this.upd(i); if (!u || u.off) return; u.off = this.s.t; u.stage = -1; this.log('upd', `${this.full(u)} отозвана`) }
  /** The firmware before it is sent out again with a higher number, as makers do it. */
  back(i: number): Upd | null {
    const u = this.upd(i), old = this.s.upds.filter(x => x.i < i && !x.off && (x.out || x.k === 'base')).at(-1); if (!u || !old) return null; const where = Object.keys(u.roll).filter(c => this.have(u, c) > 0); this.withdraw(i); const n = this.make('fix', this.nextVer('fix'), this.s.t); n.nm = `Возврат к ${verName(old)}`; n.adds = old.adds.slice(); n.mods = u.mods.slice(); n.bugs = old.bugs.map(b => ({ ...b })); n.fixes = u.bugs.filter(b => !old.bugs.some(x => x.k === b.k)).map(b => b.k); n.sec = old.sec; n.mb = 900; n.only = i
    for (const b of u.bugs) b.by ??= n.i; for (const c of this.s.crises) if (c.k === 'bug' && c.u === i) this.finish(c); this.roll(n.i, where, 1); n.stage = -1; return n
  }
  push(i: number) { const u = this.upd(i); if (u) { u.push = this.s.t + 6 * HOUR; this.log('upd', `Напомнили про ${this.full(u)}`) } }
  /** When the hidden mistakes will be noticed: sooner when more phones have them. */
  private aim(u: Upd) {
    const t = this.s.t; let n = 0; for (const cc in u.roll) { const r = u.roll[cc]; if (!r.hold) n += r.p * this.target(u, cc) } if (u.off) n = 0; n = Math.max(n, this.have(u) * 0.8)
    const d = this.cfgOf('data', this.s.hq); for (const b of u.bugs) { if (b.seen) continue; if (b.when < 8e15) b.w = clamp(b.w + ((t - b.at) / Math.max(1, b.when - b.at)) * (1 - b.w), 0, 1); b.at = t; const hit = n * b.sh * (b.k === 'boot' ? 14 : 1), T = clamp(26 * (3e4 / Math.max(1, hit)) ** 0.32, 0.6, 90) * (d === 0 ? 1.7 : d === 2 ? 0.8 : 1) * HOUR; b.when = n < 5 ? NEVER : t + (1 - b.w) * T }
  }
  // ------------------------------------------------------------------ settings on people's phones
  cfgOf(id: string, cc: string): number { return this.land(cc)?.cfg[id]?.v ?? FEAT.get(id)!.d }
  config(id: string, ccs: string[], v: number) { const f = FEAT.get(id)!; for (const cc of ccs) { const l = this.land(cc); if (!l) continue; const c = l.cfg[id]; if ((c?.v ?? f.d) === v) continue; l.cfg[id] = { v, was: c ? (spread(c, this.s.t) > 0.5 ? c.v : c.was) : f.d, at: this.s.t } } this.log('cfg', `${f.n}: ${f.o[v].toLowerCase()}, ${this.where(ccs)}`) }
  /** Sum of one effect of all settings in a country. */
  effect(l: Land, k: 'bat' | 'joy' | 'fast' | 'cam' | 'inc' | 'heat' | 'grab' | 'old' | 'safe'): number { let v = 0; for (const f of FEATS) { const c = l.cfg[f.id]; if (!c) v += f.e[f.d][k] ?? 0; else { const p = spread(c, this.s.t); v += (f.e[c.was][k] ?? 0) * (1 - p) + (f.e[c.v][k] ?? 0) * p } } return v }

  // ------------------------------------------------------------------ market
  /** Sales a day of every model in a country, and the share of the market. `extra` is a model that does not exist yet. */
  demand(l: Land, extra?: Model): { share: number; by: [Model, number][] } {
    if (l.shut) return { share: 0, by: [] }; const t = this.s.t, A = usual(l.cc), P = A * 0.86, off = l.promo ? l.promo.off : 0, w: [Model, number][] = []
    for (const m of [...this.s.mods, ...(extra ? [extra] : [])]) { if (m.end && m.stock < 1) continue; if (m.at > t && m !== extra) continue; const pr = Math.max(5, m.pr * l.k * (1 - off)), x = Math.log(pr / P), fit = Math.exp(-(x * x) / (x < 0 ? 1.5 : 0.95)), val = clamp((worthOf(m.sp) / pr) ** 2.4, 0.02, 3.2), age = Math.max(0, t - m.at) / DAY; w.push([m, fit * val * Math.exp(-age / 640) * (1 + 1.1 * Math.exp(-age / 7)) * (m.hw?.seen && !m.hw.fix ? 0.35 : 1)]) }
    const X = sum(w.map(x => x[1])); if (!X) return { share: 0, by: [] }; const trust = l.aw * (0.25 + l.rep / 75) * (l.stars / 4) ** 1.6 * (l.ops ? 1.2 : 0.85) * (l.shops ? 1.1 : 1), x = 0.082 * X ** 0.8 * trust / this.rivalry(l.cc), share = (0.85 * x) / (1 + x), day = (yearSales(l.cc) / 365) * share
    return { share, by: w.map(([m, v]) => [m, (day * v) / X]) }
  }
  rivalry(cc: string) { let v = 0; for (const [n, p] of brandsIn(cc).list) { const r = this.s.rivals.find(x => x.nm === n); v += (p / 100) * (r ? r.k * (r.hot > this.s.t ? 1.08 : 1) * (r.bad > this.s.t ? 0.8 : 1) : 1) } return v }
  /** What a phone would bring if it were on sale today. */
  guess(m: Model): { day: number; share: number; cc: number } { let day = 0, all = 0, cc = 0; const x = { ...m, at: this.s.t - 20 * DAY, end: undefined, stock: 1e9 }; for (const l of this.s.lands) { if (l.shut) continue; const had = this.s.mods.includes(m), d = this.demand(l, had ? undefined : x).by.find(q => q[0] === (had ? m : x))?.[1] ?? 0; day += d; if (d > 1) cc++; all += yearSales(l.cc) / 365 } return { day, share: day / Math.max(1, all), cc } }
  /** All brands of a country, %, together 100. */
  market(cc: string) { const B = brandsIn(cc), own = this.land(cc) ? this.demand(this.land(cc)!).share : 0, w = B.list.map(([nm, p]) => { const r = this.s.rivals.find(x => x.nm === nm); return { nm, v: p * (r ? r.k * (r.hot > this.s.t ? 1.08 : 1) * (r.bad > this.s.t ? 0.8 : 1) : 1) } }), W = sum(w.map(x => x.v)); return { own: own * 100, month: B.month, est: B.est, list: w.map(x => ({ nm: x.nm, v: ((1 - own) * 100 * x.v) / W })) } }
  private pay(k: string, usd: number, once = false) { this.s.out += usd; if (once) this.s.capex += usd; void k }

  // ------------------------------------------------------------------ time
  tick(t: number, ms = 30): boolean { if (!this.s.on) { this.s.t = t; return true } if (this.goal || t - this.s.t > 10 * MIN) return this.catchUp(t, ms); if (t - this.s.t >= 1000) this.step(t); return true }
  catchUp(t: number, ms = Infinity): boolean {
    const end = performance.now() + ms; if (!this.goal || this.goal.t < t) this.goal = { t, step: clamp((t - this.s.t) / 260, 3 * MIN, 3 * HOUR) }
    while (this.s.t < t) { if (performance.now() > end) return false; let n = Math.min(t, this.s.t + this.goal.step); const cut = (x: number) => { if (x > this.s.t && x < n) n = Math.max(x, this.s.t + 1000) }; for (const c of this.s.crises) if (c.start) cut(this.endOf(c)); for (const u of this.s.upds) { cut(u.at); if (u.stage >= 0) cut(u.next); for (const b of u.bugs) if (!b.seen) cut(b.when) } this.step(Math.min(n, t), true) }
    this.goal = null; return true
  }
  progress(t: number) { return this.goal ? clamp(1 - (t - this.s.t) / (this.goal.step * 260), 0, 1) : 1 }
  step(t: number, away = false) {
    const s = this.s, dt = t - s.t; if (dt <= 0) return; const days = dt / DAY; s.t = t
    for (const m of s.mods) if (m.at <= t && !m.got) { m.got = 1; if (m.at > t - dt - 1000 && m.at !== m.from) { this.log('model', `${m.nm} поступил в продажу`, m.at); const h = BY.get(s.hq)!; this.out.news(`${s.nm} показала ${m.nm}`, `Экран ${String(m.sp.scr).replace('.', ',')} дюйма, батарея ${int(m.sp.bat)} мА·ч, цена от ${int(m.pr)} долларов.`, h.lat, h.lon); if (!away) this.out.toast(`${m.nm} уже в магазинах`, 'ok') } }
    for (const u of s.upds) { if (u.at <= t && u.at > t - dt && u.k !== 'base') { this.log('upd', `${this.full(u)} готова к выпуску`, u.at); if (!away) this.out.toast(`${this.full(u)} готова`, 'ok') } if (u.at <= t && u.go && !u.off) { const g = u.go; delete u.go; this.roll(u.i, g, 1); u.stage = -1 } if (u.stage >= 0 && u.out && t >= u.next && !u.off) { const c = Object.keys(u.roll).filter(x => !u.roll[x].hold && u.roll[x].p > 0); if (c.length) { u.stage = Math.min(STEPS.length - 1, u.stage + 1); const p = STEPS[u.stage]; this.roll(u.i, c.filter(x => u.roll[x].p < p), p); u.next = t + (GAP[u.stage] ?? 0) * HOUR; if (u.stage >= STEPS.length - 1) u.stage = -1 } } }
    this.trouble(t, away); this.others(t, away); this.rate.clear(); const n = NIL(), L = this.live(); let made = 0, repairs = 0, income = 0, daily = 0, ads = 0, extra = 0, mbs = 0; const want = new Map<Model, number>(), sold = new Map<Model, number>()
    // ---- demand first: phones in stock are shared between the countries
    const D = s.lands.map(l => { const c = BY.get(l.cc)!, loc = t + (c.tz[0]?.[0] ?? 0) * HOUR, h = (loc % DAY) / HOUR, shop = dt > 6 * HOUR ? 1 : h > 9 && h < 21 ? 1.75 : h > 7 ? 0.7 : 0.15, d = this.demand(l); for (const [m, v] of d.by) want.set(m, (want.get(m) ?? 0) + v * days * shop); return { l, h, shop, d, loc } })
    this.waited = new Map(s.mods.map(m => [m.i, m.wait])); const fire = s.crises.some(c => c.k === 'fab')
    for (const m of s.mods) { if (m.at > t) continue; if (!m.end && !fire) { const q = m.fab * days; m.stock += q; made += q * costOf(m.sp) } const w = (want.get(m) ?? 0) + m.wait, k = Math.min(m.stock, w); sold.set(m, w > 0 ? k / w : 0); const left = w - k; m.stock -= k; m.wait = Math.min(left, m.fab * 25) * Math.exp(-days / 20) }
    for (const { l, h, shop, d, loc } of D) {
      const net = this.out.net(l.cc), act = activity(h, (Math.floor(loc / DAY) + 4) % 7), off = l.promo ? l.promo.off : 0; let N = 0; l.day = 0; if (l.promo && l.promo.till < t) l.promo = null
      for (const [m, v] of d.by) { const w = want.get(m) ?? 0, all = (sold.get(m) ?? 0) * (w + (this.waited.get(m.i) ?? 0)), q = w > 0 ? (all * v * days * shop) / w : 0; if (q > 0) { const f = (l.fleet[m.i] ??= {}); f[m.base] = (f[m.base] ?? 0) + q; m.sold += q; l.gain += q; income += q * m.pr * l.k * (1 - off) * 0.79; const ps = m.col.map(x => [3, 2.4, 1.6, 2, 1.4, 1, 0.9, 0.7][x]), W = sum(ps); m.col.forEach((x, i) => { s.paint[x] += (q * ps[i]) / W }) } const dd = v * Math.min(1, w > 0 ? all / w : 0); l.day += dd; daily += dd * m.pr * l.k * (1 - off) * 0.79 }
      // ---- phones leave: broken, lost, replaced
      const life = (3.4 + l.parts.rel * 0.9) * YEAR, keep = Math.exp(-dt / life); for (const m in l.fleet) for (const v in l.fleet[m]) { const x = l.fleet[m][v], g = x * (1 - keep); l.fleet[m][v] = x - g; l.lost += g; s.gone += g; if (l.fleet[m][v] < 0.01) delete l.fleet[m][v]; else N += l.fleet[m][v] }
      // ---- updates
      for (const u of L) { const r = u.roll[l.cc]; if (!r || r.hold || r.p <= 0) continue; const up = this.move(u, l, r.p, dt, net, h, act); if (up > 0) { this.rate.set(l.cc + ':' + u.i, up / (dt / 1000)); mbs += (up / (dt / 1000)) * u.mb } }
      this.quality(l, N, days, net); repairs += N * (0.075 / 365) * (1.5 - l.parts.rel * 0.6) * days; ads += [0, 1, 3.2, 9][l.ads] * 24000 * Math.sqrt(yearSales(l.cc) / 1e6); extra += N * this.effect(l, 'inc') / 365; if (l.shops) ads += 9000 * Math.sqrt(yearSales(l.cc) / 1e6)
      const onK = 0.955 - 0.05 * (1 - act), use = N * act * 0.5; n.fleet += N; n.on += N * onK; n.use += use * (0.25 + 0.75 * net); n.off += N * onK * (1 - net); n.day += l.day; n.compl += l.compl; n.stars += l.stars * N; n.bat += this.battery(l) * N
    }
    // ---- money, service, factory
    for (const c of s.crises) if (c.k === 'hw' && c.start) { const m = this.model(c.m!); if (m) repairs += c.devices * days * 0.15 }
    s.fixq += repairs; const cap = s.svc * 60 * days, done = Math.min(s.fixq, cap); s.fixq -= done; s.reps += done; s.calls = Math.max(0, s.calls + (n.compl * 0.5 - s.agents * 55) * days); if (s.auto) { s.svc = Math.max(1, Math.ceil(Math.max((repairs / Math.max(1e-9, days)) * 1.1, s.fixq / 3) / 60)); s.agents = Math.max(2, Math.ceil((n.compl * 0.6 + s.calls) / 55)) }
    const costs: [string, number][] = [['Производство', made / days], ['Реклама и магазины', ads], ['Ремонт и гарантия', (done * 38) / days + s.svc * 260], ['Поддержка', s.agents * 95], ['Программисты и серверы', 90000 + n.fleet * 0.0016 + mbs * 8.6], ['Доставка', n.day * 5]]; if (extra < 0) costs.push(['Услуги для людей', -extra])
    n.costs = costs; n.incD = daily + Math.max(0, extra); n.outD = sum(costs.map(c => c[1])); s.inc += income + Math.max(0, extra) * days; s.out += n.outD * days
    this.adjust(); this.gather(n); n.traffic = (mbs * 8) / 1000; n.perSec = sum([...this.rate.values()]); n.loading = n.perSec * 900; this.now = n; this.record(t); this.people(t, dt, away)
  }
  private waited = new Map<number, number>()
  private live() { return this.s.upds.filter(u => u.out && !u.off && u.at <= this.s.t).reverse() }
  /** Phones that are offered a firmware and take it now. */
  private move(u: Upd, l: Land, p: number, dt: number, net: number, h: number, act: number): number {
    let all = 0; const ota = this.s.crises.some(c => c.k === 'ota') ? 0.06 : 1, grab = this.effect(l, 'grab'), charge = dt > 6 * HOUR ? 1 : h < 6.5 ? 1.7 : 0.55 + act * 0.7, rush = (u.push ?? 0) > this.s.t ? 1.9 : 1
    for (const m of u.mods) {
      const f = l.fleet[m]; if (!f) continue; let N = 0, have = 0, low = 0; for (const v in f) { N += f[v]; if (+v >= u.i) have += f[v]; else if (!u.only || +v === u.only) low += f[v] } const P = u.only ? have + low : N, own = u.over ? (f[u.over] ?? 0) : 0, rest = Math.max(0, Math.min(low - own, p * P - have - own)); if (own + rest <= 0.0001) continue; const a = have / (have + rest + own)
      const k0 = ((1 / (13 * HOUR)) * grab * net * ota * charge * rush) / (1 + u.mb / 7000), xo = own * (1 - Math.exp(-k0 * 1.2 * dt)), xr = rest * (1 - Math.exp(-k0 * (0.012 + 0.988 * (1 - a) ** 1.15) * dt)), x = xo + xr; for (const v in f) if (+v < u.i && (!u.only || +v === u.only)) f[v] -= +v === u.over ? xo : (xr * f[v]) / Math.max(1e-9, low - own); f[u.i] = (f[u.i] ?? 0) + x; all += x
    }
    return all
  }
  battery(l: Land) { let N = 0, v = 0; for (const m of this.s.mods) { const f = l.fleet[m.i]; if (!f) continue; let n = 0, k = 0; for (const x in f) { const u = this.upd(+x); n += f[x]; let q = 1; if (u) { for (const b of u.bugs) q += b.sh * (BUGS[b.k].bat ?? 0); for (const a of u.adds) q += ADDS.find(z => z.id === a)?.bat ?? 0 } k += f[x] * q } N += n; v += k * hoursOf(m.sp) } return N ? (v / N) * (1 + this.effect(l, 'bat')) : 0 }
  /** What people in a country think: every part moves slowly towards what they really have. */
  private quality(l: Land, N: number, days: number, net: number) {
    const s = this.s, t = s.t; if (N < 0.5) { l.compl = 0; l.aw += (this.known_(l, 0) - l.aw) * (1 - Math.exp(-days / 30)); return }
    const g: Record<Part, number> = { price: 0, bat: 0, cam: 0, fast: 0, upd: 0, rel: 0, soft: 0 }; let bugs = 0, n = 0, seen = 0; const newest = s.upds.filter(u => u.out && !u.off).at(-1)
    for (const m of s.mods) { const f = l.fleet[m.i]; if (!f) continue; const p = partOf(m.sp); let c = 0, cam = 0, fast = 0, joy = 0, fresh = 0; for (const x in f) { const u = this.upd(+x), k = f[x]; c += k; if (!u) continue; for (const b of u.bugs) { const B = BUGS[b.k]; bugs += k * b.sh * B.sev ** 1.7 * (b.k === 'boot' ? 3 : 1); cam += k * b.sh * (B.cam ?? 0); fast += k * b.sh * (B.fast ?? 0) } for (const id of u.adds) { const A = ADDS.find(z => z.id === id); if (A) { joy += k * A.joy * 0.008; cam += k * (A.cam ?? 0); fast += k * (A.fast ?? 0) } } fresh += k * (newest && u.i >= newest.i ? 1 : Math.max(0.15, Math.exp(-(t - u.sec) / (200 * DAY)))) } n += c; const age = (t - m.at) / YEAR, pr = m.pr * l.k; g.price += c * clamp(0.72 + 0.75 * Math.log(worthOf(m.sp) / pr), 0.05, 1); g.cam += c * (0.42 + p.cam * 0.52) + cam; g.fast += c * (0.4 + p.fast * 0.55 - Math.min(0.12, age * 0.04)) + fast; g.upd += (t - m.at) / YEAR > m.sp.sup ? 0.1 * c : fresh; g.soft += c * 0.62 + joy; if (m.hw && m.hw.when < t && !m.hw.fix) seen += c * m.hw.sh }
    for (const k of PARTS) g[k] /= n; bugs /= n; seen /= n; const cloud = s.crises.some(c => c.k === 'cloud') ? 0.12 : 0, wait = clamp(s.fixq / Math.max(1, s.svc * 60) / 14, 0, 0.3), old = this.effect(l, 'old')
    g.bat = clamp(0.1 + (this.battery(l) / 34) * 0.78 - this.effect(l, 'heat') - Math.max(0, old) * 0.2, 0.05, 1); g.cam = clamp(g.cam + this.effect(l, 'cam'), 0.05, 1); g.fast = clamp(g.fast + this.effect(l, 'fast'), 0.05, 1); g.rel = clamp(0.92 - bugs * 0.8 - seen * 9 - wait - cloud - (1 - net) * 0.1, 0.03, 1); g.soft = clamp(g.soft + 0.12 + this.effect(l, 'joy') * 1.1, 0.03, 1)
    const first = !l.seen; l.seen = 1; let q = 0; for (const k of PARTS) { l.parts[k] += (g[k] - l.parts[k]) * (first ? 1 : 1 - Math.exp(-days / (g[k] < l.parts[k] ? 0.8 : 2.5))); q += WEIGHT[k] * l.parts[k] } const worst = Math.min(l.parts.rel, l.parts.soft, l.parts.bat), S = clamp(1 + 4 * (q * 0.985 - Math.max(0, 0.45 - worst) * 0.55), 1, 5)
    l.stars += (S - l.stars) * (1 - Math.exp(-days / 1.5)); l.rep += (clamp((l.stars - 1.6) * 30, 3, 98) - l.rep) * (1 - Math.exp(-days / 14)); l.aw += (this.known_(l, N) - l.aw) * (1 - Math.exp(-days / (this.known_(l, N) > l.aw ? 24 : 70)))
    l.compl = N * (0.00011 * (5.2 - l.stars) ** 1.5 + bugs * 0.006 + seen * 0.03 + cloud * 0.004 + Math.max(0, 0.5 - l.parts.soft) * 0.002)
  }
  private known_(l: Land, N: number) { return clamp(0.03 + [0, 0.14, 0.34, 0.6][l.ads] + (N / phonesIn(l.cc)) * 2.6 + (l.shops ? 0.07 : 0) + (l.ops ? 0.06 : 0), 0, 0.96) }
  /** The factory follows the demand. */
  private adjust(now = false) { const day = new Map<Model, number>(); for (const l of this.s.lands) for (const [m, v] of this.demand(l).by) day.set(m, (day.get(m) ?? 0) + v); for (const m of this.s.mods) { if (!m.auto || m.end || m.at > this.s.t) continue; const d = day.get(m) ?? 0, goal = d * clamp(1.45 - (m.stock / Math.max(1, d) / 21) * 0.45, 0.4, 1.5) + m.wait / 4; m.fab = now ? goal : m.fab + (goal - m.fab) * 0.02 } }
  private gather(n: Now) {
    const s = this.s, t = s.t, L = this.live(), F = n.fleet || 1; n.stars /= F; n.bat /= F; let fresh = 0, safe = 0, crash = 0, dem = 0, base = 0; const top = new Map<number, number>(); for (const m of s.mods) { const u = L.find(x => !x.only && x.mods.includes(m.i)); top.set(m.i, u?.i ?? m.base) }
    const vuln = [...s.past, ...s.crises].filter(c => c.k === 'vuln').map(c => c.at), V = vuln.length ? Math.max(...vuln) : t - 120 * DAY
    for (const l of s.lands) { base += phonesIn(l.cc); if (!l.shut) dem += yearSales(l.cc) / 365; for (const m in l.fleet) for (const v in l.fleet[m]) { const k = l.fleet[m][v], u = this.upd(+v); if (+v >= (top.get(+m) ?? 0)) fresh += k; if (u) { if (u.sec >= V) safe += k; else if ((u.patch ?? 0) >= V) safe += k * (1 - Math.exp(-(t - u.patch!) / (1.3 * DAY))); let c = 0.7; for (const b of u.bugs) c += b.sh * BUGS[b.k].sev ** 2 * 6; crash += k * c } } }
    n.fresh = fresh / F; n.safe = safe / F; n.crash = crash / F; n.base = n.fleet / Math.max(1, base); n.share = n.day / Math.max(1, dem); n.stock = sum(s.mods.map(m => m.stock)); n.queue = s.fixq / Math.max(1, s.svc * 60)
  }
  vector(): number[] { const n = this.now, s = this.s; return [n.fleet, n.on, n.use, n.day, n.share, n.base, n.fresh, n.safe, n.crash, n.bat, n.stars, n.compl, n.stock, n.traffic, n.queue, sum(s.mods.map(m => m.sold)), s.gone, sum(s.mods.map(m => m.back)), s.inc, s.out] }
  /** Phones by region, country, model and firmware. Every group adds up to the whole. */
  slices(): Record<string, number> { const o: Record<string, number> = {}, add = (k: string, v: number) => { o[k] = (o[k] ?? 0) + v }; for (const l of this.s.lands) { const r = rgOf(l.cc); for (const m in l.fleet) for (const v in l.fleet[m]) { const n = l.fleet[m][v]; add('r' + r, n); add('c' + l.cc, n); add('m' + m, n); add('v' + v, n) } } return o }
  private record(t: number, force = false) {
    const s = this.s, v = this.vector().map(num), put = (q: { t: number; v: number[] }[], gap: number, max: number) => { if (force || !q.length || t - q[q.length - 1].t >= gap) { q.push({ t, v }); if (q.length > max) q.splice(0, q.length - max) } }; put(s.h5, 5 * MIN, 330); put(s.h1, HOUR, 980); put(s.hd, DAY, 1500)
    if (force || !s.cut.length || t - s.cut[s.cut.length - 1].t >= 2 * HOUR) { const c = this.slices(), top = Object.keys(c).filter(k => k[0] === 'c').sort((a, b) => c[b] - c[a]).slice(0, 14), o: Record<string, number> = {}; for (const k in c) if (k[0] !== 'c' || top.includes(k)) o[k] = num(c[k]); s.cut.push({ t, v: o }); if (s.cut.length > 500) s.cut.splice(0, s.cut.length - 500) }
    for (const u of this.live()) { if (t - u.out > 60 * DAY) continue; const c = (s.curve[u.i] ??= [{ t: u.out, v: 0 }]), v = this.have(u) / Math.max(1, this.target(u)), last = c[c.length - 1]; if (t - last.t > 2 * HOUR || (v - last.v > 0.004 && t - last.t > MIN)) c.push({ t, v: num(v) }) }
    if (s.upds.length > 18) { const a = s.upds[0], b = s.upds[1]; for (const l of s.lands) for (const m in l.fleet) if (l.fleet[m][a.i]) { l.fleet[m][b.i] = (l.fleet[m][b.i] ?? 0) + l.fleet[m][a.i]; delete l.fleet[m][a.i] } for (const m of s.mods) if (m.base === a.i) m.base = b.i; delete s.curve[a.i]; s.upds.shift() }
    // the factory puts on the newest firmware when it has gone everywhere without trouble
    const u = this.live().find(x => !x.only && t - x.out > 2 * DAY && !x.bugs.some(b => b.seen) && s.lands.every(l => (x.roll[l.cc]?.p ?? 0) >= 0.99)); if (u) for (const m of s.mods) if (u.mods.includes(m.i) && m.base < u.i) m.base = u.i
  }

  // ------------------------------------------------------------------ trouble
  endOf(c: Crisis) { return c.end ?? c.start + sum(c.stages.map(x => x.ms)) }
  private crisis(k: CrisisKind, at: number, p: Partial<Crisis>): Crisis { return { i: `fon${k}${p.i ?? this.id()}`, k, at, nm: '', why: '', people: 0, devices: 0, cc: [], start: 0, duty: at + DUTY, stages: [], ...p, ...(p.i ? { i: p.i } : {}) } }
  private bugCrisis(u: Upd, b: Bug, at: number): Crisis {
    const B = BUGS[b.k], n = this.have(u) * b.sh, h = (x: string) => hash01(u.i + b.k + x); return this.crisis('bug', at, { i: `fonb${u.i}${b.k}`, nm: B.n, why: `${this.full(u)}: ${B.x.toLowerCase()}`, u: u.i, b: b.k, devices: n, people: n, cc: Object.keys(u.roll).filter(c => u.roll[c].p > 0), stages: [{ n: 'Ищем причину', ms: (6 + h('a') * 14) * MIN }, { n: 'Исправляем', ms: (10 + h('b') * 25) * MIN }, { n: 'Проверяем на своих телефонах', ms: (6 + h('c') * 12) * MIN }] })
  }
  /** Troubles that do not depend on the player are drawn in advance, so that Android can tell about them. */
  prepare(until: number) {
    const s = this.s; if (!s.on) return; while (s.nextC < until) {
      const at = s.nextC, x = this.r(), F = Math.max(this.now.fleet, 1); s.nextC += (26 + this.r() * 60) * HOUR; const cc = s.lands.map(l => l.cc)
      if (x < 0.36) s.plan.push(this.crisis('cloud', at, { nm: 'Облако не работает', why: 'Фото и копии телефонов не открываются: отказало хранилище', people: F * 0.32, devices: F * 0.32, cc, stages: [{ n: 'Ищем отказавшие серверы', ms: (15 + this.r() * 30) * MIN }, { n: 'Меняем диски', ms: (40 + this.r() * 100) * MIN }, { n: 'Возвращаем данные', ms: (20 + this.r() * 60) * MIN }] }))
      else if (x < 0.58) s.plan.push(this.crisis('ota', at, { nm: 'Серверы обновлений перегружены', why: 'Обновления почти не скачиваются', people: F * 0.06, devices: F * 0.06, cc, stages: [{ n: 'Подключаем запасные серверы', ms: (20 + this.r() * 40) * MIN }, { n: 'Разбираем очередь', ms: (20 + this.r() * 50) * MIN }] }))
      else if (x < 0.76) s.plan.push(this.crisis('fab', at, { nm: 'Завод остановился', why: ['Не привезли память', 'Пропало электричество', 'Сломалась линия сборки'][Math.floor(this.r() * 3)], stages: [{ n: 'Ищем поставщика и запчасти', ms: (1 + this.r() * 5) * HOUR }, { n: 'Запускаем линии', ms: (3 + this.r() * 16) * HOUR }], cc: [s.hq] }))
      else s.plan.push(this.crisis('vuln', at, { nm: 'Найдена дыра в защите', why: 'Через неё чужие могут прочитать данные. Нужна заплатка', people: F, devices: F, cc, stages: [{ n: 'Изучаем дыру', ms: (25 + this.r() * 50) * MIN }, { n: 'Пишем заплатку', ms: (40 + this.r() * 90) * MIN }, { n: 'Проверяем', ms: (20 + this.r() * 40) * MIN }] }))
    }
  }
  /** All troubles until a moment, also mistakes that nobody knows yet. Only for the notifications. */
  ahead(until: number): Crisis[] { this.prepare(until); const l = [...this.s.crises, ...this.s.plan.filter(c => c.at < until)]; for (const u of this.live()) for (const b of u.bugs) if (!b.seen && !b.by && b.when < until) l.push(this.bugCrisis(u, b, b.when)); return l }
  private trouble(t: number, away: boolean) {
    const s = this.s, open = (c: Crisis) => { s.crises.push(c); this.log('fault', `${c.nm}. ${c.why}`, c.at); if (!away) this.out.toast(`${c.nm}: ${c.why}`, 'bad'); const h = BY.get(s.hq)!; if (c.k !== 'ota') this.out.news(c.k === 'bug' ? `${s.nm}: ${c.nm.toLowerCase()} после обновления` : c.k === 'hw' ? `${s.nm}: брак в партии телефонов` : c.k === 'vuln' ? `В телефонах ${s.nm} нашли дыру в защите` : `${s.nm}: ${c.nm.toLowerCase()}`, `${c.why}.${c.devices > 1 ? ` Телефонов: ${big(c.devices)}.` : ''}`, h.lat, h.lon) }
    this.prepare(t + DAY); for (const c of s.plan.filter(c => c.at <= t)) { const F = this.now.fleet; if (c.k === 'cloud') c.people = c.devices = F * 0.32; if (c.k === 'vuln') c.people = c.devices = F; open(c) } s.plan = s.plan.filter(c => c.at > t)
    for (const u of s.upds) for (const b of u.bugs) if (!b.seen && b.when <= t && u.out) { b.seen = b.when; if (b.by) continue; for (const x of s.upds) if (x.i > u.i) for (const y of x.bugs) if (y.k === b.k && !y.seen) y.seen = b.when; if (s.crises.some(c => c.b === b.k)) continue; const c = this.bugCrisis(u, b, b.when); if (c.devices < 1) continue; open(c); if (u.guard && Object.values(u.roll).some(r => !r.hold && r.p < 1)) { for (const cc in u.roll) if (u.roll[cc].p < 1) u.roll[cc].hold = 1; u.stage = -1; this.log('upd', `Выпуск ${this.full(u)} остановлен защитой: сбоев стало больше`, b.when); if (!away) this.out.toast('Защита остановила выкатку', 'info') } }
    for (const m of s.mods) if (m.hw && !m.hw.seen && m.hw.when <= t) { m.hw.seen = m.hw.when; const n = m.sold * m.hw.sh; if (n < 20) { m.hw.when = t + 9 * DAY; delete m.hw.seen; continue } open(this.crisis('hw', m.hw.when, { i: `fonhw${m.i}`, nm: `${m.nm}: ${HW[m.hw.k].n.toLowerCase()}`, why: HW[m.hw.k].x, m: m.i, devices: n, people: n, cc: s.lands.map(l => l.cc), duty: m.hw.when + 6 * HOUR, stages: [{ n: 'Находим партию', ms: (2 + this.r() * 5) * HOUR }, { n: 'Рассылаем коробки', ms: (20 + this.r() * 20) * HOUR }, { n: 'Меняем телефоны', ms: (60 + this.r() * 60) * HOUR }] })) }
    for (const c of [...s.crises]) { if (!c.start && t >= c.duty) this.start(c, c.duty); if (c.start && this.endOf(c) <= t) { const e = this.endOf(c); this.finish(c, e); if (!away) this.out.toast(c.k === 'bug' ? `Исправление готово и уже рассылается` : `Исправлено: ${c.nm}`, 'ok') } }
  }
  private start(c: Crisis, at: number, mine = false) { if (c.start) return; c.start = at; if (mine) c.mine = true; if (c.k === 'bug') { const u = this.upd(c.u!); if (u) { for (const cc in u.roll) u.roll[cc].hold = 1; u.stage = -1 } } if (c.k === 'hw') { this.pay('Отзыв', c.devices * 130, true) } this.log('info', `${mine ? 'Чиним' : 'Дежурная команда чинит'}: ${c.nm}`, at) }
  /** The player presses "repair". */
  fix(id: string, at = this.s.t): boolean { const c = this.s.crises.find(x => x.i === id) ?? this.s.plan.find(x => x.i === id && x.at <= at); if (!c || c.start) return false; this.start(c, Math.min(this.s.t, Math.max(c.at, at)), true); return true }
  private finish(c: Crisis, at = this.s.t) {
    const s = this.s; c.end = at; s.crises = s.crises.filter(x => x !== c); s.past.push(c); if (s.past.length > 40) s.past.shift(); this.log('info', `Исправлено: ${c.nm}`, at)
    if (c.k === 'hw') { const m = this.model(c.m!); if (m?.hw) { m.hw.fix = at; m.back += c.devices } } if (c.k !== 'bug' && c.k !== 'vuln') return
    if (c.k === 'bug') { const old = this.upd(c.u!); if (!old || old.bugs.find(b => b.k === c.b)?.by) return; const u = this.quick('fix', at, s.lands.map(l => l.cc).filter(cc => this.have(old, cc) > 0)); u.fixes = [...new Set([...u.fixes, c.b!])]; u.bugs = u.bugs.filter(b => b.k !== c.b); for (const x of s.upds) for (const b of x.bugs) if (b.k === c.b) b.by ??= u.i; this.sayFor('fixed', u) } else { this.quick('sec', at, s.auth ? s.lands.map(l => l.cc) : undefined) }
  }
  /** A small firmware without new mistakes, ready at once. */
  private quick(k: 'fix' | 'sec', at: number, go?: string[]): Upd { const old = this.lastUpd()!, u = this.make(k, this.nextVer(k), at); u.at = at; u.sec = Math.max(at, this.s.t); u.adds = old.adds.slice(); u.mods = old.mods.slice(); u.fixes = old.bugs.filter(b => b.seen).map(b => b.k); u.over = old.i; u.bugs = old.bugs.filter(b => !b.seen).map(b => ({ ...b, when: NEVER, at })); for (const b of old.bugs) if (b.seen) b.by ??= u.i; this.log('upd', `${this.full(u)} готова: ${k === 'fix' ? 'исправление' : 'заплатка безопасности'}`, at); if (go) this.follow(u, old, go, at, k === 'fix'); return u }
  /** Those who have the previous firmware get the new one at once, the others in the same shares and steps as before. */
  private follow(u: Upd, old: Upd, go: string[], at: number, on: boolean) {
    const P = (cc: string) => (old.out ? Math.max(1e-4, old.roll[cc]?.p ?? 1e-4) : 1); for (const p of new Set(go.map(P))) this.roll(u.i, go.filter(cc => P(cc) === p), p); if (!on) for (const cc of go) if (old.roll[cc]?.hold && u.roll[cc]) u.roll[cc].hold = 1
    const top = Math.max(...go.map(P)); if (old.slow && top < 1) { u.slow = 1; u.stage = Math.max(0, STEPS.findIndex(x => x >= top - 1e-6)); u.next = at + (GAP[u.stage] ?? 0) * HOUR } if (!on) for (const x of this.s.upds) if (x.i < old.i) x.patch = at
  }
  /** The other makers act by themselves. It is a simulation. */
  private others(t: number, away: boolean) {
    for (const r of this.s.rivals) { if (r.next > t) continue; const at = r.next; r.next += (70 + this.r() * 260) * HOUR; if (r.nm === 'Другие') continue; const x = this.r(); if (x < 0.4) { r.hot = at + (10 + this.r() * 16) * DAY; r.k = Math.min(1.35, r.k * 1.025); this.log('rival', `${r.nm} показывает новый телефон`, at) } else if (x < 0.75) { r.k = Math.min(1.35, r.k * 1.02); this.log('rival', `${r.nm} снижает цены`, at) } else { r.bad = at + (3 + this.r() * 8) * DAY; r.k = Math.max(0.75, r.k * 0.975); this.log('rival', `У ${r.nm} неудачное обновление`, at) } if (!away && this.r() < 0.3) this.out.toast(this.s.ev[this.s.ev.length - 1].x + ' (симуляция)', 'info') }
  }

  // ------------------------------------------------------------------ people
  private fill(x: string, m: Model, u: Upd | undefined, b = '') { return x.replaceAll('{m}', m.nm).replaceAll('{o}', this.s.os).replaceAll('{v}', u ? this.full(u) : this.s.os).replaceAll('{n}', this.s.nm).replaceAll('{x}', b) }
  private pick<T>(l: T[]): T { return l[Math.floor(this.r() * l.length)] }
  /** One real phone: a country, a model and a firmware by their numbers. */
  private phone(): { l: Land; m: Model; u?: Upd } | null { const L = this.s.lands, w = L.map(l => { let n = 0; for (const m in l.fleet) for (const v in l.fleet[m]) n += l.fleet[m][v]; return Math.sqrt(n) }), W = sum(w); if (W < 1) return null; let x = this.r() * W, i = 0; while (i < L.length - 1 && (x -= w[i]) > 0) i++; const l = L[i], p: [number, number, number][] = []; for (const m in l.fleet) for (const v in l.fleet[m]) p.push([+m, +v, l.fleet[m][v]]); if (!p.length) return null; x = this.r() * sum(p.map(q => q[2])); let k = 0; while (k < p.length - 1 && (x -= p[k][2]) > 0) k++; const m = this.model(p[k][0]); return m ? { l, m, u: this.upd(p[k][1]) } : null }
  review(t = this.s.t): Review | null {
    const q = this.phone(); if (!q) return null; const { l, m, u } = q; let k: Part = 'rel', st = 3, x = ''; const bug = u?.bugs.filter(b => this.r() < Math.min(0.85, b.sh * (b.k === 'boot' ? 14 : 2.6)))[0]
    if (bug && u) { k = BUGS[bug.k].part; st = this.r() < 0.7 ? 1 : 2; x = this.pick(REV_BUG[bug.k]) } else if (m.hw && m.hw.when <= t && !m.hw.fix && this.r() < 0.3) { st = 1; x = this.pick(REV_HW[m.hw.k]) }
    else { let W = 0; const w = PARTS.map(p => { const d = 0.35 + Math.abs(l.parts[p] - 0.66) * 3; W += d; return d }); let y = this.r() * W, i = 0; while (i < PARTS.length - 1 && (y -= w[i]) > 0) i++; k = PARTS[i]; const v = l.parts[k] + (this.r() - 0.5) * 0.42; st = v > 0.86 ? 5 : v > 0.64 ? 4 : v > 0.48 ? 3 : v > 0.32 ? 2 : 1; const R = REV[k]; x = this.pick(st >= 4 ? R.good : st === 3 ? R.mid : R.bad) }
    const i = this.id(), r: Review = { i, t, cc: l.cc, who: whoIs(i), m: m.i, st, x: this.fill(x, m, u), k, u: u?.i ?? 0, up: 0 }; this.s.rev.push(r); if (this.s.rev.length > 90) this.s.rev.shift(); return r
  }
  answer(i: number, id: string) { const r = this.s.rev.find(x => x.i === i), a = ANSWERS.find(x => x.id === id); if (!r || !a || r.ans) return; r.ans = a.x; const l = this.land(r.cc); const good = id === 'back' ? 1.2 : id === 'help' ? 0.8 : id === 'fix' ? 0.6 : r.st >= 4 ? 0.5 : -0.2; if (l) l.rep = clamp(l.rep + good * 0.4, 0, 100); if (id === 'back') { this.pay('Возврат', this.model(r.m)?.pr ?? 300); const m = this.model(r.m); if (m) m.back++ } if (good > 0.5 && r.st < 4 && this.r() < good * 0.6) { this.s.dist[r.st - 1] = Math.max(0, this.s.dist[r.st - 1] - 1); r.st += id === 'back' ? 2 : 1; this.s.dist[r.st - 1]++ } }
  private sayFor(k: keyof typeof FEED, u?: Upd, m?: Model, x = '', tone: 'angry' | 'glad' | 'calm' | 'joke' | 'ask' = 'glad') { const q = this.phone(); if (q) this.out.say(q.l.cc, this.fill(this.pick(FEED[k]), m ?? q.m, u ?? q.u, x), tone) }
  private people(t: number, dt: number, away: boolean) {
    const s = this.s, k = (this.now.day * 0.05 + this.now.compl * 0.05) * (dt / DAY), S = this.now.stars || 4, w = [1, 2, 3, 4, 5].map(x => Math.exp(-((x - S) ** 2) / 1.5) + (x === 1 ? 0.12 : x === 5 ? 0.2 : 0)), W = sum(w); w.forEach((x, i) => { s.dist[i] += (k * x) / W })
    for (const r of s.rev) if (t - r.t < DAY && r.up < 900) r.up += (dt / HOUR) * 6 * hash01('u' + r.i) * (r.st < 3 ? 2 : 1); if (away) { if (this.r() < dt / (5 * HOUR)) this.review(t); return }
    if (t >= this.revAt) { this.review(t); this.revAt = t + clamp(180000 / Math.log10(10 + this.now.fleet / 1000), 25000, 240000) * (0.6 + this.r()) }
    if (t < this.sayAt) return; this.sayAt = t + (4 + this.r() * 9) * MIN; const c = s.crises.find(x => x.k === 'bug'), fresh = s.mods.find(m => t - m.at < 3 * DAY && m.at <= t), u = this.live()[0]
    if (c) this.sayFor('bug', this.upd(c.u!), undefined, c.nm, 'angry'); else if (s.crises.some(x => x.k === 'cloud')) this.sayFor('cloud', undefined, undefined, '', 'angry'); else if (s.mods.some(m => m.wait > m.fab * 4 && m.fab > 50)) this.sayFor('wait', undefined, s.mods.find(m => m.wait > m.fab * 4), '', 'ask'); else if (fresh && this.r() < 0.6) this.sayFor('fresh', undefined, fresh, '', 'ask'); else if (this.cfgOf('ad', s.hq) === 2 && this.r() < 0.5) this.sayFor('ad', undefined, undefined, '', 'angry'); else if (u && this.now.perSec > 0.5) this.sayFor('good', u)
  }
  regions(): { r: Rg; cc: string[] }[] { return RGS.map(r => ({ r, cc: this.s.lands.filter(l => rgOf(l.cc) === r).map(l => l.cc) })).filter(x => x.cc.length) }
}
export const word = (n: number) => `${big(n)} ${plural(Math.round(n), 'телефон', 'телефона', 'телефонов')}`
