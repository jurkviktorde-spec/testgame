import areas from '../data/areas.json'
import regions from '../data/regions.json'
import { activity } from '../sim/demand'
import { big, int, pct, plural } from '../sim/format'
import { km } from '../sim/geo'
import { hash01, nextRand } from '../sim/rng'
import { cellKm, Geo, gridX, gridY, latOf, lonOf } from './geo'
import { bandsOf, costLevel, countryOf, curSign, fair, fits, GB_NEED, GROUP_SHARE, HOME, homeMarket, licencePrice, MOVE, mobileMarket, newMarket, nicePrice, OPS, PRICE_FEEL, similar, STATION, techsOf } from './market'
import { capacity, clutter, Cover, IN_OK, indoor, reach, works } from './radio'
import type { Brand, Carrier, Crowd, Ev, Fault, FaultKind, HomeTech, IspState, Land, Market, Rival, Sample, Src, Station, StationKind, Tariff, Zone } from './types'

export const MIN = 60000, HOUR = 3600000, DAY = 86400000, MONTH = 30 * DAY
export const REGIONS = regions as unknown as [cc: string, name: string, pop: number, lat: number, lon: number][]
/** Land area of a country, km2. */
const AREAS = areas as unknown as Record<string, number>
export const regionName = (r: number) => REGIONS[r - 1]?.[1] ?? 'Прочее'
const popOf = new Map<string, number>(); for (const r of REGIONS) popOf.set(r[0], (popOf.get(r[0]) ?? 0) + r[2])
export const peopleIn = (cc: string) => Math.max(500, popOf.get(cc) ?? 0)
/** What is written down in the history, in this order. Money is in USD. */
export const KEYS = ['mob', 'home', 'both', 'all', 'online', 'gain', 'lost', 'inc', 'out', 'shareM', 'shareH', 'traffic', 'speed', 'ping', 'drops', 'cov', 'area', 'load', 'up', 'compl', 'stars', 'quality'] as const
export type Key = (typeof KEYS)[number]
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v)), round = (v: number) => +v.toPrecision(5)
export const newIsp = (seed: number, t: number): IspState => ({ v: 1, brands: [], mk: {}, rng: seed | 0, next: 1, real: false, t })

/** What the provider takes from the rest of the game, and what it gives back. */
export interface Outside {
  now(): number; net(cc: string): { ok: number /* share of people whose internet works */; ms: number }
  news(h: string, x: string, lat: number, lon: number): void; say(cc: string, text: string, tone: 'angry' | 'glad' | 'calm' | 'joke' | 'ask'): void; toast(text: string, tone: 'ok' | 'info' | 'bad'): void
}
/** Numbers of one country at this moment; everything on the screens is taken from here. */
export interface Now { mob: number; home: number; both: number; all: number; online: number; shareM: number; shareH: number; marketM: number; marketH: number; traffic: number; speed: number; ping: number; drops: number; cov: number; area: number; load: number; upNow: number; quality: number; incM: number; outM: number; adds: number; churn: number; costs: [string, number][]; passed: number; need: number /* Gbit/s */; hot: number; fwa: number }
interface Live { cover: Cover; load: Map<number, number>; reg: Map<number, { cov: number; spd: number; load: number; c5: number; down: number }>; now: Now; seen: Set<number>; lazy: Set<number> /* stations whose fault is not drawn on the coverage yet: they broke while the game was closed */; rate: Map<number, [adds: number, churn: number]>; flow: { t: number; add: number; lost: number }[]; sayAt: number; ready: boolean }
const NIL = (): Now => ({ mob: 0, home: 0, both: 0, all: 0, online: 0, shareM: 0, shareH: 0, marketM: 0, marketH: 0, traffic: 0, speed: 0, ping: 0, drops: 0, cov: 0, area: 0, load: 0, upNow: 1, quality: 0, incM: 0, outM: 0, adds: 0, churn: 0, costs: [], passed: 0, need: 0, hot: 0, fwa: 0 })
/** GB a month that a customer really uses, and Mbit/s of one customer in the busiest hour. */
const uses = (t: Tariff, g: number) => (t.gb ? Math.min(t.gb * 0.8, GB_NEED[g] * 1.15) : GB_NEED[g] * 2.4) * (t.sp && t.sp < 20 ? 0.6 : 1)
const MBPS_PER_GB = (8000 / (30 * 86400)) * 2.1, HOME_MBPS = 1.9
const FAULTS: Record<FaultKind, { name: string; why: string; h: [number, number]; km: number }> = {
  power: { name: 'Нет электричества', why: 'Пропало питание в районе, батареи на вышках сели', h: [1, 6], km: 7 }, fiber: { name: 'Обрыв оптики к вышкам', why: 'Экскаватор задел кабель, который ведёт к вышкам', h: [5, 14], km: 13 },
  gear: { name: 'Сломалось оборудование', why: 'Вышел из строя радиомодуль', h: [4, 12], km: 0.2 }, soft: { name: 'Неудачное обновление вышек', why: 'После обновления программы станции не запустились', h: [1, 4], km: 45 },
  storm: { name: 'Буря повредила вышки', why: 'Ветер сорвал антенны и повалил деревья на провода', h: [14, 60], km: 38 }, core: { name: 'Авария в центре управления', why: 'Не работает узел, через который идут все звонки и данные', h: [2, 6], km: 9000 }, dig: { name: 'Перебит кабель к домам', why: 'При ремонте дороги порвали кабель', h: [6, 16], km: 0 },
}
export const loadTier = (v: number) => (v > 0.95 ? 2 : v > 0.8 ? 1 : 0)

export class Isp {
  private live = new Map<Land, Live>()
  constructor(public s: IspState, private geo: Geo, private out: Outside) {}
  r() { return nextRand(this.s) }
  id() { return this.s.next++ }
  brand(i: number) { return this.s.brands.find(b => b.i === i) }
  land(i: number, cc: string) { return this.brand(i)?.lands.find(l => l.cc === cc) }
  market(cc: string): Market { return (this.s.mk[cc] ??= newMarket(cc, this.s.t)) }
  /** Loads the parts of the map under the networks and prepares the coverage. */
  async open() { for (const b of this.s.brands) for (const l of b.lands) { await this.load(l); this.liveOf(l).cover.flush(this.s.t) } }
  async load(l: Land) { const done = new Set<string>(); for (const s of [...l.st.map(x => [x.a, x.o]), ...l.zn.map(z => z.node)]) { const k = `${Math.floor(gridX(s[1]) / 512)}_${Math.floor(gridY(s[0]) / 512)}`; if (!done.has(k)) { done.add(k); await this.geo.hold(s[0], s[1]) } } }
  liveOf(l: Land): Live { let v = this.live.get(l); if (!v) { v = { cover: new Cover(this.geo), load: new Map(), reg: new Map(), now: NIL(), seen: new Set(), lazy: new Set(), rate: new Map(), flow: [], sayAt: this.s.t + 4 * MIN, ready: false }; for (const s of l.st) { if (s.at <= this.s.t) v.seen.add(s.i); v.cover.touch(s) } this.live.set(l, v) } return v }
  /** Uses the coverage of another copy of the same network, for forecasts. */
  borrow(l: Land, from: Live) { this.live.set(l, { ...from, load: new Map(from.load), reg: new Map(from.reg), rate: new Map(), flow: [], now: from.now }) }
  log(l: Land, k: Ev['k'], x: string, t = this.s.t) { l.ev.push({ t, x, k }); if (l.ev.length > 160) l.ev.splice(0, l.ev.length - 160) }

  // ------------------------------------------------------------------ creation
  create(o: { nm: string; col: string; sign: number; mob: boolean; home: boolean; cc: string }): Brand { const b: Brand = { i: this.id(), nm: o.nm.trim() || 'Моя связь', col: o.col, sign: o.sign, mob: o.mob, home: o.home, at: this.s.t, lands: [] }; this.s.brands.push(b); this.enter(b, o.cc); return b }
  enter(b: Brand, cc: string): Land {
    const had = b.lands.find(l => l.cc === cc); if (had) return had; const t = this.s.t; this.market(cc)
    const l: Land = { cc, at: t, lic: [], st: [], zn: [], tar: [], subs: {}, trunk: 10, ix: false, cache: false, roamIn: false, roamOut: true, esim: true, port: true, ads: 1, shops: 0, friends: false, promo: null, bundle: 0.12, agents: 2, masters: 2, auto: true, orders: [], queue: 0, compl: 0, stars: 4, rep: 55, won: { self: 0, ads: 0, shops: 0, friends: 0, promo: 0, port: 0 }, gain: 0, lost: 0, inc: 0, out: 0, capex: 0, up: 0, down: 0, faults: [], past: [], nextF: t + (10 + this.r() * 30) * HOUR, nextC: t + (20 + this.r() * 50) * HOUR, crowds: [], h5: [], h1: [], hd: [], cut: [], ev: [], plan: [] }
    b.lands.push(l); this.log(l, 'info', `${b.nm} выходит на рынок: ${countryOf(cc).name}`); this.starter(b, l); return l
  }
  /** Ready tariffs that suit the country, so that the first start takes less than a minute. */
  starter(b: Brand, l: Land) {
    if (b.mob && !l.tar.some(t => t.k === 'm')) for (const [nm, gb, aud, min, term, k] of [['Старт', 8, 'all', 300, 0, 0.86], ['Город', 30, 'all', -1, 12, 0.9], ['Безлимит', 0, 'all', -1, 24, 0.96], ['Студент', 40, 'youth', -1, 0, 0.88]] as const) this.addTariff(l, { k: 'm', nm, gb, aud, min, term }, k)
    if (b.home && !l.tar.some(t => t.k === 'h')) for (const [nm, hs, k] of [['Дом 100', 100, 0.88], ['Дом 300', 300, 0.9], ['Дом 1000', 1000, 0.9]] as const) this.addTariff(l, { k: 'h', nm, hs, term: 12, router: 1 }, k)
    if (b.mob && b.home && !l.tar.some(t => t.k === 'b')) this.addTariff(l, { k: 'b', nm: 'Всё вместе', gb: 50, hs: 300, min: -1, term: 24, router: 1 }, 0.92)
  }
  blank(cc: string, k: Tariff['k']): Tariff { const t: Tariff = { i: 0, k, nm: 'Новый тариф', pr: 0, gb: k === 'h' ? 0 : 20, sp: 0, hs: k === 'm' ? 0 : 200, min: k === 'h' ? 0 : -1, sms: k === 'h' ? 0 : 100, roam: 0, term: 0, fee: 0, off: 0, offM: 0, aud: 'all', at: this.s.t }; t.pr = nicePrice(fair(cc, t, 0.12) * 0.95); return t }
  addTariff(l: Land, p: Partial<Tariff>, k = 1): Tariff { const t = { ...this.blank(l.cc, p.k ?? 'm'), ...p, i: this.id(), at: this.s.t } as Tariff; if (p.pr === undefined) t.pr = nicePrice(fair(l.cc, t, l.bundle) * k); l.tar.push(t); return t }
  /** Saves a changed tariff. `keep`: old customers stay with the old conditions. */
  setTariff(l: Land, t: Tariff, keep: boolean) {
    const old = l.tar.find(x => x.i === t.i); t = { ...t, nm: t.nm.trim().slice(0, 24) || 'Тариф', pr: Math.max(0, +t.pr || 0) }; if (!old) { this.addTariff(l, t); this.log(l, 'price', `Новый тариф «${t.nm}»`); return }
    const d = old.pr ? t.pr / old.pr - 1 : 0, name = `«${t.nm}»: ${int(old.pr)} → ${int(t.pr)} ${curSign(l.cc)}`
    if (keep && this.subsOf(l, old.i) > 0.5) { old.shut = 1; old.nm += /, прежний$/.test(old.nm) ? '' : ', прежний'; this.addTariff(l, { ...t, was: old.i }) } else Object.assign(old, t, Math.abs(d) > 0.004 ? { hike: { at: this.s.t, d: clamp((old.hike && this.s.t - old.hike.at < 30 * DAY ? old.hike.d : 0) + d, -0.9, 3) } } : {})
    if (Math.abs(d) > 0.004) this.log(l, 'price', `${d > 0 ? 'Подняли' : 'Снизили'} цену ${name}`); else this.log(l, 'price', `Изменили тариф «${t.nm}»`)
  }
  /** Nobody new can take the tariff; without customers it disappears. */
  closeTariff(l: Land, i: number, open = false) { const t = l.tar.find(x => x.i === i); if (!t) return; if (open) delete t.shut; else if (this.subsOf(l, i) < 0.5) { l.tar = l.tar.filter(x => x !== t); for (const r in l.subs) delete l.subs[r][i] } else t.shut = 1 }
  subsOf(l: Land, tariff: number) { let v = 0; for (const r in l.subs) { const a = l.subs[r][tariff]; if (a) for (const x of a) v += x } return v }

  // ------------------------------------------------------------------ stations
  /** Hours of building work. */
  buildMs(kind: StationKind | HomeTech, homes = 0) {
    const x = this.r(), real = this.s.real; if (kind === 'roof') return real ? (18 + x * 40) * DAY : 0; if (kind === 'mast') return real ? (90 + x * 150) * DAY : (1 + x * 5) * HOUR; if (kind === 'cow') return (real ? 4 + x * 6 : 0.4 + x * 0.6) * HOUR
    if (kind === 'w' || kind === 's') return real ? 5 * DAY : 0; const size = clamp(Math.log10(1 + homes / 300) / 2.6, 0, 1); return kind === 'f' ? (real ? (60 + size * 240) * DAY : (2 + size * 20 + x * 2) * HOUR) : (real ? (20 + size * 70) * DAY : (2 + size * 10) * HOUR)
  }
  license(l: Land, f: number) { if (l.lic.includes(f) || !bandsOf(l.cc).includes(f)) return; l.lic.push(f); l.lic.sort((a, b) => a - b); l.capex += licencePrice(l.cc, f); this.log(l, 'law', `Получена лицензия: ${f} МГц`) }
  /** A set of carriers that suits the place: broad low frequencies in the country, fast high ones in a city. */
  suit(l: Land, perKm2: number): { k: StationKind; h: number; r: Carrier[]; t: number } {
    const B = bandsOf(l.cc), low = B.includes(800) ? 800 : 700, mid = B.includes(1800) ? 1800 : 1700, hi = B.includes(2600) ? 2600 : 2500, two: Carrier[] = techsOf(l.cc).includes(2) ? [[B.includes(900) ? 900 : 850, 2, 5]] : [], city = perKm2 > 2500, town = perKm2 > 350
    return city ? { k: 'roof', h: 28, t: 6, r: [[low, 4, 10], [mid, 4, 20], [hi, 4, 20], [3500, 5, 80], ...two] } : town ? { k: 'roof', h: 25, t: 4, r: [[low, 4, 10], [mid, 4, 20], [3500, 5, 80], ...two] } : { k: 'mast', h: 48, t: 1, r: [[low, 4, 10], [700, 5, 10], ...(perKm2 > 60 ? [[mid, 4, 20] as Carrier] : []), ...two].filter((c, i, a) => a.findIndex(x => x[0] === c[0]) === i) as Carrier[] }
  }
  async addStation(l: Land, a: number, o: number, p: Partial<Station> = {}, instant = false): Promise<Station | null> { await this.geo.hold(a, o); return this.put(l, a, o, p, instant) }
  put(l: Land, a: number, o: number, p: Partial<Station> = {}, instant = false): Station | null {
    if (this.countryAt(a, o) !== l.cc) return null; const d = this.geo.density(gridX(o), gridY(a)), x = this.suit(l, d), t = this.s.t, k = p.k ?? x.k, i = this.id()
    const s: Station = { i, a: +a.toFixed(5), o: +o.toFixed(5), k, h: k === 'cow' ? 18 : p.k && p.k !== x.k ? (k === 'mast' ? 45 : 26) : x.h, az: Math.floor(hash01('az' + i) * 12) * 10, n: 3, t: x.t, p: 46, r: x.r, from: t, at: t, nm: '', ...p }; s.nm ||= `${k === 'cow' ? 'Грузовик' : k === 'mast' ? 'Мачта' : 'Станция'} ${l.st.length + 1}`
    s.at = instant ? t : t + this.buildMs(k); if (k === 'cow') s.till = p.till ?? s.at + 3 * DAY; for (const c of s.r) this.license(l, c[0]); l.capex += (STATION[k].capex + s.r.length * 9000) * costLevel(l.cc); l.st.push(s); const v = this.liveOf(l); v.cover.touch(s); if (s.at <= t) v.seen.add(i); return s
  }
  countryAt(a: number, o: number) { return REGIONS[this.geo.region(gridX(o), gridY(a)) - 1]?.[0] ?? '' }
  editStation(l: Land, i: number, p: Partial<Station>) { const s = l.st.find(x => x.i === i); if (!s) return; if (p.r) for (const c of p.r) this.license(l, c[0]); if (p.off === undefined && 'off' in p) delete s.off; const { off, ...q } = p; Object.assign(s, q, off ? { off } : {}); this.liveOf(l).cover.touch(s) }
  dropStations(l: Land, ids: number[]) { const g = new Set(ids), v = this.liveOf(l); for (const s of l.st) if (g.has(s.i)) { v.cover.touch(s, true); v.load.delete(s.i) } l.st = l.st.filter(s => !g.has(s.i)) }

  /** Chooses places for stations inside an area (`poly`: lat, lon, ...) or around the network. */
  async plan(l: Land, o: { poly?: number[]; box?: [number, number, number, number] /* south, west, north, east */; max?: number; want?: number }): Promise<{ st: { a: number; o: number; d: number }[]; people: number; left: number }> {
    const max = o.max ?? 150, P = o.poly, b = o.box ?? (P ? [Math.min(...P.filter((_, i) => !(i % 2))), Math.min(...P.filter((_, i) => i % 2)), Math.max(...P.filter((_, i) => !(i % 2))), Math.max(...P.filter((_, i) => i % 2))] : this.bounds(l, 12)); if (!b) return { st: [], people: 0, left: 0 }
    let x0 = Math.floor(gridX(b[1])), x1 = Math.ceil(gridX(b[3])), y0 = Math.floor(gridY(b[2])), y1 = Math.ceil(gridY(b[0])); const big = Math.max(x1 - x0, y1 - y0); if (big > 1400) { const mx = (x0 + x1) / 2, my = (y0 + y1) / 2; x0 = mx - 700; x1 = mx + 700; y0 = my - 700; y1 = my + 700; x0 |= 0; x1 |= 0; y0 |= 0; y1 |= 0 }
    await this.geo.need(x0 - 40, y0 - 40, x1 + 40, y1 + 40); const v = this.liveOf(l); v.cover.flush(this.s.t); const W = x1 - x0 + 1, H = y1 - y0 + 1, left = new Float32Array(W * H), cells: number[] = []; let total = 0, now = 0
    const building = l.st.filter(s => s.at > this.s.t), inside = (x: number, y: number) => !P || inPoly(P, latOf(y + 0.5), lonOf(x + 0.5))
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const X = x + x0, Y = y + y0, p = this.geo.people(X, Y); if (!p || !inside(X, Y) || REGIONS[this.geo.region(X, Y) - 1]?.[0] !== l.cc) continue; total += p; const c = v.cover.chunkAt(X, Y); if (c && isIn(c, X, Y, this.geo)) { now += p; continue } left[y * W + x] = p; cells.push(y * W + x) }
    const mark = (a: number, oo: number) => { const fx = gridX(oo), fy = gridY(a), d = this.geo.density(fx, fy), k = this.suit(l, d), c = k.r.find(q => q[1] === 4)!, r = Math.max(0.55, reachIn(k, c, d) * 0.82) / cellKm(fy); let got = 0; for (let y = Math.max(0, Math.floor(fy - r) - y0); y <= Math.min(H - 1, Math.ceil(fy + r) - y0); y++) for (let x = Math.max(0, Math.floor(fx - r) - x0); x <= Math.min(W - 1, Math.ceil(fx + r) - x0); x++) if ((x + x0 + 0.5 - fx) ** 2 + (y + y0 + 0.5 - fy) ** 2 <= r * r) { got += left[y * W + x]; left[y * W + x] = 0 } return got }
    for (const s of building) mark(s.a, s.o); cells.sort((p, q) => left[q] - left[p]); const st: { a: number; o: number; d: number }[] = []; let got = 0; const least = Math.max(P ? 3 : 25, total * 0.00002), want = (o.want ?? 0.985) * total
    for (const c of cells) { if (st.length >= max || now + got >= want) break; const p = left[c]; if (p < Math.min(least, 25)) { if (p <= 0) continue; if (!P || p < 1) break } const x = (c % W) + x0 + 0.5, y = Math.floor(c / W) + y0 + 0.5, a = latOf(y), oo = lonOf(x), g = mark(a, oo); if (g < least && !P) continue; got += g; st.push({ a, o: oo, d: this.geo.density(x, y) }) }
    return { st, people: got, left: Math.max(0, total - now - got) }
  }
  async build(l: Land, list: { a: number; o: number }[], instant = false) { let n = 0; for (const p of list) if (await this.addStation(l, p.a, p.o, {}, instant)) n++; if (n) { this.log(l, 'tower', `Заказано станций: ${n}`) } return n }
  bounds(l: Land, extra = 0): [number, number, number, number] | null { if (!l.st.length) return null; const a = l.st.map(s => s.a), o = l.st.map(s => s.o), d = extra / 111, m = Math.min(...a), k = d / Math.max(0.2, Math.cos((m * Math.PI) / 180)); return [m - d, Math.min(...o) - k, Math.max(...a) + d, Math.max(...o) + k] }
  /** The largest places without a good signal around the network or in the visible part of the map. */
  async holes(l: Land, box?: [number, number, number, number], n = 12): Promise<{ a: number; o: number; people: number; any: boolean }[]> {
    const b = box ?? this.bounds(l, 15); if (!b) return []; let x0 = Math.floor(gridX(b[1])), x1 = Math.ceil(gridX(b[3])), y0 = Math.floor(gridY(b[2])), y1 = Math.ceil(gridY(b[0])); if (Math.max(x1 - x0, y1 - y0) > 1600) { const mx = ((x0 + x1) / 2) | 0, my = ((y0 + y1) / 2) | 0; x0 = mx - 800; x1 = mx + 800; y0 = my - 800; y1 = my + 800 }
    await this.geo.need(x0, y0, x1, y1); const v = this.liveOf(l); v.cover.flush(this.s.t); const S = Math.max(3, Math.round(Math.max(x1 - x0, y1 - y0) / 60)), m = new Map<number, { p: number; x: number; y: number; w: number; any: boolean }>()
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { const p = this.geo.people(x, y); if (p < 2) continue; const c = v.cover.chunkAt(x, y); if (c && isIn(c, x, y, this.geo)) continue; if (REGIONS[this.geo.region(x, y) - 1]?.[0] !== l.cc) continue; const k = Math.floor((y - y0) / S) * 4096 + Math.floor((x - x0) / S), q = m.get(k) ?? { p: 0, x: 0, y: 0, w: 0, any: false }; q.p += p; if (c && c.srv![(y & 63) * 64 + (x & 63)]) q.any = true; if (p > q.w) { q.w = p; q.x = x; q.y = y } m.set(k, q) }
    const soon = l.st.filter(s => s.at > this.s.t); return [...m.values()].sort((a, b) => b.p - a.p).map(q => ({ a: latOf(q.y + 0.5), o: lonOf(q.x + 0.5), people: Math.round(q.p), any: q.any })).filter(q => !soon.some(s => km(s.a, s.o, q.a, q.o) < 3)).slice(0, n)
  }
  /** Adds frequencies where there is no reserve, and a new station next to the most crowded ones. */
  relieve(l: Land, only?: number[]): { up: number; add: number } {
    const v = this.liveOf(l), B = bandsOf(l.cc); let up = 0, add = 0
    for (const s of [...l.st]) { if (only ? !only.includes(s.i) : (v.load.get(s.i) ?? 0) < 0.72) continue; const have = new Set(s.r.map(c => c[0])), next = ([[B[4] > 2000 ? B[4] : 1900, 4, 20], [B[5], 4, B[5] === 2500 ? 40 : 40], [3500, 5, 100], [B[3], 4, 20]] as Carrier[]).filter(c => B.includes(c[0]) && !have.has(c[0])).slice(0, 2), wide = s.r.map(c => (c[0] === 3500 && c[2] < 100 ? [3500, 5, 100] : (c[0] === 2600 || c[0] === 2500) && c[2] < 40 ? [c[0], c[1], 40] : c) as Carrier)
      if (next.length || wide.some((c, i) => c !== s.r[i])) { this.editStation(l, s.i, { r: [...wide, ...next] }); l.capex += (next.length + 1) * 9000 * costLevel(l.cc); up++ } else { const g = hash01('g' + s.i + l.st.length) * 6.28, d = 0.45 / 111; const n = this.put(l, s.a + Math.sin(g) * d, s.o + (Math.cos(g) * d) / Math.max(0.2, Math.cos((s.a * Math.PI) / 180)), {}); if (n) add++ } }
    if (up || add) this.log(l, 'tower', `Разгрузили сеть: усилено ${up}, новых станций ${add}`); return { up, add }
  }
  /** More power, height and one more frequency for chosen stations or for all that leave people with a weak signal. */
  boost(l: Land, only?: number[]) { const v = this.liveOf(l), low = bandsOf(l.cc)[1]; let n = 0; for (const s of l.st) { if (s.k === 'cow' || (only ? !only.includes(s.i) : (v.cover.quality.get(s.i) ?? 0.5) > 0.62)) continue; const r = s.r.some(c => c[0] === low) ? s.r : [...s.r, [low, 4, 10] as Carrier]; if (s.p >= 49 && r === s.r) continue; this.editStation(l, s.i, { p: Math.min(49, s.p + 2), h: Math.min(s.k === 'mast' ? 90 : 40, s.h + 5), r }); n++ } if (n) this.log(l, 'tower', `Усилены станции: ${n}`); return n }

  // ------------------------------------------------------------------ homes
  async addZone(l: Land, poly: number[], tech: HomeTech, nm = '', instant = false): Promise<Zone | null> {
    const lat = poly.filter((_, i) => !(i % 2)), lon = poly.filter((_, i) => i % 2), x0 = Math.floor(gridX(Math.min(...lon))), x1 = Math.ceil(gridX(Math.max(...lon))), y0 = Math.floor(gridY(Math.max(...lat))), y1 = Math.ceil(gridY(Math.min(...lat))); if (Math.max(x1 - x0, y1 - y0) > 2500) return null
    await this.geo.need(x0, y0, x1, y1); const by = new Map<number, number>(); let sx = 0, sy = 0, sum = 0, d = 0; const c: [number, number, number][] = [], step = tech === 's' ? 2 : 1
    for (let y = y0; y <= y1; y += step) for (let x = x0; x <= x1; x += step) { const p = this.geo.people(x, y) * step * step; if (!p) continue; const f = share(poly, x, y); if (!f) continue; const r = this.geo.region(x, y); if (REGIONS[r - 1]?.[0] !== l.cc) continue; const h = (p * f) / OPS[l.cc].hh; if (l.zn.some(z => z.tech === tech && tech !== 's' && inPoly(z.poly, latOf(y + 0.5), lonOf(x + 0.5)))) continue; by.set(r, (by.get(r) ?? 0) + h); sx += x * h; sy += y * h; sum += h; c.push([x, y, h]) }
    if (sum < 5) return null; sx /= sum; sy /= sum; const k = cellKm(sy); for (const q of c) d += Math.hypot(q[0] - sx, q[1] - sy) * k * q[2]; const reachKm = HOME[tech].reach, node: [number, number] = [+latOf(sy + 0.5).toFixed(5), +lonOf(sx + 0.5).toFixed(5)], t = this.s.t
    const nodes = Math.max(1, Math.ceil(((d / sum) * 1.6 * 2) / reachKm)) ** 2, z: Zone = { i: this.id(), nm: nm || `Район ${l.zn.length + 1}`, poly: poly.map(v => +v.toFixed(5)), tech, from: t, at: t, homes: Math.round(sum), by: [...by].map(([r, h]) => [r, Math.round(h)]), node, km: +Math.min(reachKm * 0.7, d / sum / Math.sqrt(nodes)).toFixed(2), cap: Math.max(10, Math.ceil((sum * 0.0009) / 10) * 10) }
    z.at = instant ? t : t + this.buildMs(tech, z.homes); l.capex += (HOME[tech].per * z.homes + 60000 * nodes) * costLevel(l.cc); l.zn.push(z); this.log(l, 'home', `${z.at > t ? 'Начали подключать' : 'Подключили'} ${z.nm}: ${big(z.homes)} ${plural(z.homes, 'дом', 'дома', 'домов')}, ${HOME[tech].short}`); return z
  }
  dropZone(l: Land, i: number) { l.zn = l.zn.filter(z => z.i !== i) }

  // ------------------------------------------------------------------ time
  /** Moves all networks to the moment `t`. Large steps are used after a long absence. */
  step(t: number, away = false) {
    const from = this.s.t; if (t <= from) return
    for (const cc in this.s.mk) if (this.s.brands.some(b => b.lands.some(l => l.cc === cc))) this.rivals(cc, t)
    for (const b of this.s.brands) for (const l of b.lands) this.run(b, l, from, t, away)
    this.s.t = t
  }
  /** After an absence: everything in larger steps, with faults and buildings at their own moments. Stops when `ms` of work are over; the rest is done by the next call. */
  catchUp(t: number, ms = Infinity): boolean {
    const end = performance.now() + ms; if (!this.goal || this.goal.t < t) this.goal = { t, step: clamp((t - this.s.t) / 160, 5 * MIN, 4 * HOUR), fine: t - this.s.t < 3 * DAY }
    while (this.s.t < t) { if (performance.now() > end) return false; let n = Math.min(t, this.s.t + this.goal.step); for (const b of this.s.brands) for (const l of b.lands) { if (this.goal.fine) for (const s of l.st) if (s.at > this.s.t && s.at < n) n = Math.max(s.at, this.s.t + MIN); for (const f of l.faults) if (f.start) { const e = this.endOf(f); if (e > this.s.t && e < n) n = Math.max(e, this.s.t + MIN) } } this.step(Math.min(n, t), true) }
    this.goal = null; for (const b of this.s.brands) for (const l of b.lands) { const v = this.liveOf(l); for (const s of l.st) if (v.lazy.has(s.i)) v.cover.touch(s); v.lazy.clear() } return this.warm(end)
  }
  private goal: { t: number; step: number; fine: boolean } | null = null
  /** Prepares the coverage after a start; false when there is still work. */
  warm(end = Infinity): boolean { for (const b of this.s.brands) for (const l of b.lands) { const v = this.liveOf(l); while (!v.cover.flush(this.s.t, 1)) if (performance.now() > end) return false; if (!v.ready) { v.ready = true; this.balance(b, l, 0) } } return true }
  /** One call from the clock of the game. */
  tick(t: number, ms = 40): boolean { if (!this.warm(performance.now() + ms)) return false; if (this.goal || t - this.s.t > 10 * MIN) return this.catchUp(t, ms); if (t - this.s.t >= 1000) this.step(t); return true }
  /** How much of the work after a start is done, 0..1. */
  progress(t: number) { let n = 0; for (const b of this.s.brands) for (const l of b.lands) n += this.liveOf(l).cover.waiting; return n > 3 ? Math.max(0, 0.5 - n / 400) : this.goal ? clamp(0.5 + 0.5 * (1 - (t - this.s.t) / (this.goal.step * 160)), 0.5, 1) : 1 }

  private run(b: Brand, l: Land, from: number, t: number, away: boolean) {
    const v = this.liveOf(l), dt = t - from
    let built = 0, last: Station | null = null; for (const s of l.st) if (!v.seen.has(s.i) && s.at <= t) { v.seen.add(s.i); v.cover.touch(s); built++; last = s } if (built) { this.log(l, 'tower', built > 1 ? `Заработали новые станции: ${built}` : `Заработала ${last!.nm}`); if (!away) this.out.toast(built > 1 ? `Построено станций: ${built}` : `${last!.nm} построена и работает`, 'ok') }
    for (const z of l.zn) if (z.at > from && z.at <= t) { this.log(l, 'home', `${z.nm} подключён: ${big(z.homes)} домов`); if (!away) this.out.toast(`${z.nm} подключён к вашей сети`, 'ok') }
    if (l.st.some(s => s.till && s.till < t)) this.dropStations(l, l.st.filter(s => s.till && s.till < t).map(s => s.i))
    this.trouble(b, l, t, away); this.party(l, t, away); if (l.promo && l.promo.till < t) { l.promo = null; this.log(l, 'ad', 'Акция закончилась') }
    v.cover.flush(t, away ? 6 : 10); v.ready = true
    // long absences are cut into parts of a day, so that the growth stays smooth
    this.balance(b, l, dt); this.record(l, t); if (!away) this.talk(b, l, t)
  }
  private usage(l: Land, r: number): number { let v = 0; const s = l.subs[r]; for (const t of l.tar) if (t.k !== 'h') { const a = s?.[t.i]; if (a) for (let g = 0; g < 6; g++) v += a[g] * uses(t, g) } return v * MBPS_PER_GB }
  /** Everything that follows from the present state, and the flow of customers during `dt`. */
  balance(b: Brand, l: Land, dt: number) {
    const t = this.s.t + dt, v = this.liveOf(l), c = countryOf(l.cc), o = OPS[l.cc], M = this.market(l.cc), n = NIL(), days = dt / DAY, local = t + (c.tz[0]?.[0] ?? 0) * HOUR, act = activity((local % DAY) / HOUR, (Math.floor(local / DAY) + 4) % 7), busy = act / 0.6, world = this.out.net(l.cc), pop = peopleIn(l.cc), K = costLevel(l.cc)
    n.marketM = mobileMarket(l.cc, pop); n.marketH = homeMarket(l.cc)
    const others = this.s.brands.filter(x => x !== b).flatMap(x => x.lands.filter(y => y.cc === l.cc)), taken = (k: 'm' | 'h', r: number) => others.reduce((a, y) => a + this.count(y, r, k), 0)
    // ---- homes: what is ready in every region
    const homes = new Map<number, { n: number; sp: number; ok: number; w: number; rel: number }>(); let homeUse = 0, homeCap = 0, fwa = 0
    for (const z of l.zn) if (z.at <= t) { const h = HOME[z.tech], sp = z.tech === 'd' ? Math.max(6, 105 * Math.exp(-z.km / 1.9)) : z.tech === 'w' ? 160 : h.speed; homeCap += z.cap; for (const [r, k] of z.by) { const cov = z.tech === 'w' ? Math.min(1, (v.cover.reg.get(r)?.in4 ?? 0) / Math.max(1, REGIONS[r - 1][2]) * 1.05) : 1, q = homes.get(r) ?? { n: 0, sp: 0, ok: 0, w: 0, rel: 0 }; q.n += k * cov; q.sp += k * cov * Math.log2(1 + sp); q.rel += k * cov * (z.dn ? 0 : 1); q.w += z.tech === 'w' ? k * cov : 0; homes.set(r, q) } n.passed += z.homes }
    const allHomes = pop / o.hh, scaleH = Math.min(1, n.marketH / Math.max(1, allHomes))
    // ---- load of the stations
    const useBy = new Map<number, number>(), sum = new Map<number, number>(); for (const m of v.cover.served.values()) for (const [r, p] of m) sum.set(r, (sum.get(r) ?? 0) + p)
    for (const [r] of v.cover.reg) { const h = homes.get(r), ws = h?.w ? (this.count(l, r, 'h') * h.w) / h.n : 0; fwa += ws; useBy.set(r, this.usage(l, r) + ws * HOME_MBPS * 0.6) }
    v.load.clear(); const regLoad = new Map<number, [number, number]>(); let used = 0, asked = 0
    for (const s of l.st) { if (!works(s, t)) continue; const m = v.cover.served.get(s.i), k = capacity(s, v.cover.quality.get(s.i)); let d = 0; if (m) for (const [r, p] of m) d += ((useBy.get(r) ?? 0) * p) / Math.max(1, sum.get(r)!); d *= busy; for (const q of l.crowds) if (q.from <= t && q.to > t && Math.abs(q.a - s.a) < 0.05) { const far = km(q.a, q.o, s.a, s.o); if (far < 2.2) d += (q.n * Math.max(0.004, n.marketM ? this.total(l, 'm') / n.marketM : 0) * 1.4) / (1 + l.st.filter(y => works(y, t) && Math.abs(y.a - q.a) < 0.03 && km(q.a, q.o, y.a, y.o) < 2.2).length) } const L = d / Math.max(1, k); v.load.set(s.i, L); asked += d; used += Math.min(d, k * 1.05); n.load += Math.min(1.3, L) * d; n.hot += L > 0.85 ? 1 : 0; if (m) for (const [r, p] of m) { const q = regLoad.get(r) ?? [0, 0]; q[0] += Math.min(2, L) * p; q[1] += p; regLoad.set(r, q) } }
    n.load = asked ? n.load / asked : 0
    const homeSubs = this.total(l, 'h'), cableSubs = Math.max(0, homeSubs - fwa); homeUse = (cableSubs * HOME_MBPS * busy) / 1000; const homeLoad = homeCap ? homeUse / homeCap : 0
    n.traffic = used / 1000 + homeUse; n.need = n.traffic * (l.cache ? 0.55 : 1) * (l.ix ? 0.9 : 1); if (l.auto) { l.trunk = Math.max(l.trunk, Math.ceil(((n.need / Math.max(0.3, busy)) * 1.6) / 10) * 10); const want = Math.max(2, Math.ceil(l.compl / 90)); if (l.agents < want) l.agents = want; const mw = Math.max(2, Math.ceil(this.waiting(l) / 25)); if (l.masters < mw) l.masters = mw } const choke = clamp(l.trunk / Math.max(0.01, n.need), 0.05, 1), back = l.ix ? 1 : 0.94
    // ---- what the network is worth in every region
    v.reg.clear(); let spd = 0, ppl = 0
    for (const [r, x] of v.cover.reg) { const p = Math.max(1, REGIONS[r - 1][2]), L = regLoad.get(r), load = L ? L[0] / L[1] : 0, own = Math.min(1, x.in4 / p), sp = (x.in4 ? x.spd / x.in4 : 0) * slow(load) * choke * back; v.reg.set(r, { cov: l.roamIn ? own + (1 - own) * 0.9 : own, spd: sp, load, c5: Math.min(1, x.c5 / p), down: 0 }); n.cov += x.in4; n.area += x.km2; spd += sp * x.in4; ppl += x.in4 }
    let lostServed = 0; for (const f of l.faults) if (f.start === 0 || this.endOf(f) > t) lostServed += f.people
    const mobAll = this.total(l, 'm'); n.upNow = clamp(1 - lostServed / Math.max(1, mobAll + homeSubs), 0, 1) * (0.2 + 0.8 * world.ok); if (dt) { l.up += dt; l.down += dt * (1 - n.upNow) }
    n.cov /= pop; const land = AREAS[l.cc] ?? Math.max(50, pop / 90); n.area = Math.min(1, n.area / land); n.speed = ppl ? spd / ppl : 0; n.ping = world.ms * 0.35 + (l.ix ? 8 : 17) + (l.cache ? 0 : 4) + 22 * Math.max(0, n.load - 0.6) * 3 + (1 - choke) * 90; n.drops = mobAll ? clamp(0.25 + 2.6 * Math.max(0, n.load - 0.75) + (1 - n.upNow) * 6 + (1 - this.avgCov(v)) * 1.6, 0.1, 25) : 0
    // ---- customers
    const wait = l.queue / Math.max(1, l.agents * 7), qual = (l.rep - 55) / 55 + (l.stars - 3.7) * 0.4 - Math.min(1, wait) * 0.5, ads = [0, 0.35, 0.75, 1.2][l.ads], shops = Math.min(0.6, l.shops * 0.05), port = l.port ? 0.16 : 0, friends = l.friends ? 0.14 : 0, promo = l.promo ? 0.25 + l.promo.off * 1.4 : 0, esim = l.esim ? 0.05 : 0, boost = 1 + ads + shops + port + friends + promo + esim
    const age = (t - l.at) / DAY, fresh = (age: number) => (0.034 * Math.exp(-age / 2.5)) / 2.5 + (age < 0.06 ? 0.05 : 0), adds = { m: 0, h: 0 }, regs = new Set([...v.cover.reg.keys(), ...homes.keys(), ...Object.keys(l.subs).map(Number)]); let satisfaction = 0, weight = 0, priceMood = 0, addAll = 0, churnAll = 0, hikeC = 0; v.rate.clear()
    const open = l.tar.filter(x => !x.shut && (x.k === 'm' ? b.mob : x.k === 'h' ? b.home : b.mob && b.home)), F = new Map(l.tar.map(x => [x.i, fair(l.cc, x, l.bundle)])), rate = o.rate
    for (const r of regs) {
      const reg = REGIONS[r - 1]; if (!reg) continue; const w = v.reg.get(r), h = homes.get(r), part = reg[2] / pop, mM = n.marketM * part, mH = n.marketH * part, subs = (l.subs[r] ??= {}), usedM = this.count(l, r, 'm') + taken('m', r), usedH = this.count(l, r, 'h') + taken('h', r)
      const freeM = Math.max(0, mM * (w?.cov ?? 0) * 0.985 - usedM), passed = h ? Math.min(mH, h.n * scaleH) : 0, freeH = Math.max(0, passed * 0.985 - usedH), hs = h && h.n ? 2 ** (h.sp / h.n) - 1 : 0, mood = 0.8 * M.mob.reduce((a, q) => a + (q.promo > t ? 0.02 : 0) - (q.bad > t ? 0.05 : 0), 0)
      const qm = w ? 1.35 * (Math.min(1, Math.log2(1 + w.spd) / 6) - 0.74) + 0.35 * w.c5 - 2.4 * Math.max(0, w.load - 0.75) - 0.8 * (1 - w.cov) - mood : -3, qh = h ? 1.1 * (Math.min(1, Math.log2(1 + hs) / 9.5) - 0.72) - 2.2 * Math.max(0, homeLoad - 0.85) - 2.5 * (1 - h.rel / h.n) : -3, bad = (1 - n.upNow) * 3
      const U: { x: Tariff; u: number; g: number }[] = []; const W = 4.4
      for (let g = 0; g < 6; g++) {
        let em = 0, eh = 0; const list: { x: Tariff; e: number; u: number }[] = []
        for (const x of l.tar) { const f = F.get(x.i)!, eff = x.pr * (1 - x.off * Math.min(1, x.offM / Math.max(6, x.term || 12)) * 0.8) * (l.promo ? 1 - l.promo.off * 0.5 : 1) + x.fee / Math.max(12, x.term || 12), lack = x.k !== 'h' && x.gb ? Math.max(0, 1 - x.gb / GB_NEED[g]) : 0, slowH = x.k !== 'm' ? Math.max(0, Math.log2(x.hs / Math.max(1, hs))) * 0.35 : 0, q = x.k === 'm' ? qm : x.k === 'h' ? qh : (qm + qh) / 2 + 0.25; const u = -PRICE_FEEL[g] * Math.log(clamp(eff / f, 0.05, 8)) + q + qual - bad - lack * 1.5 - slowH + (g === 3 && (l.roamOut || x.roam) ? 0.15 : 0); U.push({ x, u, g }); if (!open.includes(x)) continue; const e = Math.exp(clamp(u, -9, 4)) * fits(x, g); if (x.k !== 'h') em += e; if (x.k !== 'm') eh += e; list.push({ x, e, u }) }
        const poolM = freeM * GROUP_SHARE[g], poolH = freeH * GROUP_SHARE[g], go = (MOVE[g] / 30) * boost + fresh(age) * boost
        for (const { x, e } of list) {
          const pool = x.k === 'm' ? poolM : x.k === 'h' ? poolH : Math.min(poolM, poolH) * 0.7, den = (x.k === 'm' ? em : x.k === 'h' ? eh : Math.max(em, eh)) + W; let a = (pool * e) / den * go * (x.k === 'm' ? 1 : 0.8); if (days > 0) { const lim = (pool * e) / den * 0.92; a = days > 0.02 ? (lim * (1 - Math.exp(-(a * days) / Math.max(1e-9, lim)))) / days : a } if (!(a > 0)) continue
          const q = v.rate.get(x.i) ?? [0, 0]; q[0] += a; v.rate.set(x.i, q); addAll += a; if (dt) { const k = a * days; if (x.k === 'm') adds.m += k; else adds.h += k; (subs[x.i] ??= [0, 0, 0, 0, 0, 0])[g] += k; l.inc += (k * x.fee) / rate; if (l.promo) l.out += (k * x.pr * l.promo.off * 2) / rate }
        }
      }
      for (const { x, u, g } of U) {
        const a = subs[x.i]; if (!a || a[g] <= 0) continue; const hike = x.hike && t - x.hike.at < 45 * DAY ? x.hike.d * Math.exp(-(t - x.hike.at) / (12 * DAY)) : 0, bound = x.term >= 24 ? 0.4 : x.term >= 12 ? 0.6 : 1, gone = x.k === 'm' ? (w ? 0 : 0.35) : x.k === 'h' ? (h ? 0 : 0.35) : w && h ? 0 : 0.2
        const c0 = clamp((MOVE[g] / 30) * Math.exp(-0.85 * (u - 0.1)) * bound + Math.max(0, hike) * 0.055 * PRICE_FEEL[g] * (bound + 0.15) * 0.5 + gone, 0.0001, 0.6), q = v.rate.get(x.i) ?? [0, 0]; q[1] += a[g] * c0; v.rate.set(x.i, q); churnAll += a[g] * c0; if (hike > 0) hikeC += a[g] * hike
        satisfaction += a[g] * clamp(3.7 + u * 0.55, 1, 5); priceMood += a[g] * Math.max(0, -Math.log(F.get(x.i)! / Math.max(0.01, x.pr))); weight += a[g]; if (dt) { const k = a[g] * (1 - Math.exp(-c0 * days)); a[g] -= k; l.lost += k }
      }
    }
    if (dt) { const k = adds.m + adds.h; l.gain += k; const w = { self: 1, ads, shops, friends, promo, port } as Record<Src, number>; for (const x in w) l.won[x as Src] += (k * w[x as Src]) / (boost - esim); if (adds.h) this.orders(l, adds.h); const done = l.masters * 5 * days; l.orders = l.orders.length ? [Math.max(0, l.orders[0] - done)] : [] }
    // the market has an end: rounding or a loss of coverage must never leave more customers than people
    for (const k of ['m', 'h'] as const) { const T = this.total(l, k) + others.reduce((a, y) => a + this.total(y, k), 0), lim = k === 'm' ? n.marketM : n.marketH; if (T > lim) this.shrink(l, k, lim / T) }
    n.adds = addAll; n.churn = churnAll
    // ---- totals
    const T = { m: 0, h: 0, b: 0 }; let income = 0; for (const x of l.tar) { const q = this.subsOf(l, x.i); T[x.k] += q; income += (q * x.pr * (1 - x.off * Math.min(1, x.offM / Math.max(12, x.term || 18)))) / rate } n.mob = T.m + T.b; n.home = T.h + T.b; n.both = T.b; n.all = T.m + T.h + T.b; n.shareM = n.mob / n.marketM; n.shareH = n.home / n.marketH; n.online = n.all * act * n.upNow; n.fwa = fwa
    const towers = l.st.reduce((a, s) => a + (s.at <= t ? (STATION[s.k].rent + STATION[s.k].watt * 0.73 * 0.16 * 24 * 1.25 / 24 * 1.4 + s.r.length * 55) : 0), 0) * K, wage = 2900 * K, C: [string, number][] = [['Вышки: аренда и электричество', towers], ['Каналы связи и магистраль', (l.trunk * (l.ix ? 170 : 260) + (l.cache ? 1800 : 0) + (l.ix ? 1500 : 0)) * Math.max(0.5, K)], ['Обслуживание домов', n.home * 2.6 * K + l.zn.length * 900 * K], ['Поддержка и мастера', (l.agents + l.masters) * wage], ['Магазины', l.shops * 9000 * K], ['Реклама', [0, 0.012, 0.035, 0.08][l.ads] * pop * 0.02 * K * Math.min(1, Math.max(0.02, n.cov))], ['Роуминг у соседей', l.roamIn ? n.mob * 0.9 * K : 0], ['Подарки за друзей', l.friends ? addAll * 30 * 0.1 * 12 * K : 0], ['Офис и программы', 6000 * K + n.all * 0.35 * K]]
    n.incM = income; n.costs = C.filter(x => x[1] > 0); n.outM = C.reduce((a, x) => a + x[1], 0); if (dt) { l.inc += (income * dt) / MONTH; l.out += (n.outM * dt) / MONTH }
    // ---- support and feelings
    const covGap = 1 - this.avgCov(v), perDay = n.all * (0.0012 + 0.006 * covGap + 0.02 * Math.max(0, n.load - 0.8) + 0.12 * (1 - n.upNow) + (weight ? 0.02 * (hikeC / weight) + 0.002 * (priceMood / weight) : 0)); l.compl = dt ? l.compl + (perDay - l.compl) * (1 - Math.exp(-dt / (2 * HOUR))) : perDay
    if (dt) { const calls = l.compl * 2.2 + addAll * 0.4, can = l.agents * 7 * 24; l.queue = clamp(l.queue + (calls - can) * days, 0, Math.max(4, calls * 0.3)); const aim = weight ? clamp(satisfaction / weight - Math.min(1.1, (l.queue / Math.max(1, l.agents * 7)) * 0.5) - (1 - n.upNow) * 2.2, 1, 4.9) : 4; l.stars += (aim - l.stars) * (1 - Math.exp(-days / 1.6)); l.rep = clamp(l.rep + (l.stars * 20 - l.rep + Math.min(12, l.ads * 3)) * (1 - Math.exp(-days / 12)), 0, 100) }
    n.quality = weight || n.cov ? Math.round(100 * clamp(0.34 * (b.mob && n.mob >= 1 ? this.avgCov(v) : 0.9) + 0.26 * (b.mob ? Math.min(1, Math.log2(1 + n.speed) / 7) : clamp(1.2 - homeLoad, 0, 1)) + 0.22 * n.upNow + 0.18 * (1 - clamp(n.load - 0.5, 0, 1)), 0, 1)) : 0
    v.now = n; if (dt) { v.flow.push({ t, add: adds.m + adds.h, lost: churnAll * days }); while (v.flow.length > 400 || (v.flow[0] && v.flow[0].t < t - HOUR)) v.flow.shift() }
  }
  private orders(l: Land, n: number) { l.orders = [(l.orders[0] ?? 0) + n] }
  waiting(l: Land) { return l.orders[0] ?? 0 }
  /** Average coverage in the regions where the customers live. */
  avgCov(v: Live) { let a = 0, b = 0; for (const x of v.cover.reg.values()) { a += x.in4; b += x.in4 + x.weak } return b ? a / b : 0 }
  count(l: Land, r: number, k: 'm' | 'h') { let v = 0; const s = l.subs[r]; if (s) for (const t of l.tar) if (t.k === 'b' || t.k === k) { const a = s[t.i]; if (a) for (const x of a) v += x } return v }
  total(l: Land, k: 'm' | 'h') { let v = 0; for (const r in l.subs) v += this.count(l, +r, k); return v }
  private shrink(l: Land, k: 'm' | 'h', f: number) { for (const r in l.subs) for (const t of l.tar) if (t.k === 'b' || t.k === k) { const a = l.subs[r][t.i]; if (a) for (let g = 0; g < 6; g++) { l.lost += a[g] * (1 - f); a[g] *= f } } }

  // ------------------------------------------------------------------ faults and crowds
  endOf(f: Fault) { return f.start ? f.start + f.stages.reduce((a, s) => a + s.ms, 0) : Infinity }
  private dice(l: Land, at: number): Fault | null {
    const ok = l.st.filter(s => s.at <= at && s.k !== 'cow'), zn = l.zn.filter(z => z.at <= at && z.tech !== 'w' && z.tech !== 's'), x = this.r(); if (!ok.length && !zn.length) return null
    let k: FaultKind = zn.length && (!ok.length || this.r() < 0.35) ? 'dig' : x < 0.3 ? 'gear' : x < 0.55 ? 'power' : x < 0.76 ? 'fiber' : x < 0.87 ? 'soft' : x < 0.95 ? 'storm' : 'core'; if (k === 'core' && ok.length < 25) k = 'gear'
    const d = FAULTS[k], z = k === 'dig' ? zn[Math.floor(this.r() * zn.length)] : null, c = z ? { a: z.node[0], o: z.node[1] } : ok[Math.floor(this.r() * ok.length)], R = d.km * (0.6 + this.r() * 0.8), st = z ? [] : ok.filter(s => (k === 'core' ? hash01('core' + s.i + at) < 0.7 : k === 'soft' ? hash01('sw' + s.i + at) < 0.6 && km(s.a, s.o, c.a, c.o) < R : km(s.a, s.o, c.a, c.o) < R)).slice(0, 1500), ids = st.length || z ? st.map(s => s.i) : [(c as Station).i]
    const v = this.liveOf(l), mob = this.total(l, 'm'); let served = 0, all = 0; for (const [i, m] of v.cover.served) { let q = 0; for (const p of m.values()) q += p; all += q; if (ids.includes(i)) served += q } const homes = z ? (this.total(l, 'h') * z.homes) / Math.max(1, zn.reduce((a, y) => a + y.homes, 0)) * 0.8 : 0
    const people = Math.round(all ? (mob * served) / all * (ids.length > 3 ? 0.9 : 0.45) : 0) + Math.round(homes * OPS[l.cc].hh), ms = (d.h[0] + this.r() * (d.h[1] - d.h[0])) * HOUR
    return { i: `isp${this.id()}`, k, at, st: ids, zn: z ? [z.i] : [], nm: z ? `${d.name}: ${z.nm}` : ids.length > 1 ? d.name : `${d.name}: ${ok.find(s => s.i === ids[0])?.nm ?? ''}`, why: d.why, people, devices: Math.round(people * 1.35), towers: ids.length, start: 0, duty: (25 + this.r() * 50) * MIN, stages: [{ n: 'Ищем причину', ms: ms * 0.14 }, { n: 'Бригада едет на место', ms: ms * 0.2 }, { n: k === 'soft' || k === 'core' ? 'Возвращаем прежнюю программу' : 'Чиним', ms: ms * 0.5 }, { n: 'Проверяем связь', ms: ms * 0.16 }].map(s => ({ ...s, ms: Math.round(s.ms) })), a: +c.a.toFixed(4), o: +c.o.toFixed(4) }
  }
  private gapF(l: Land) { const perDay = Math.min(5, 0.09 + l.st.length * 0.0022 + l.zn.length * 0.012); return (-Math.log(1 - this.r() * 0.98) / perDay) * DAY }
  /** Draws the faults of the next days in advance: the same ones will happen in the game and in the notifications. */
  prepare(l: Land, until: number) { while (l.nextF < until && l.plan.length < 60) { const f = this.dice(l, l.nextF); l.nextF += Math.max(20 * MIN, this.gapF(l)); if (f) l.plan.push(f) } }
  strike(l: Land, f: Fault, away = false) { l.faults.push(f); const v = this.liveOf(l), hit = new Set(f.st); for (const s of l.st) if (hit.has(s.i) && !s.dn) { s.dn = f.i; if (away) v.lazy.add(s.i); else v.cover.touch(s) } for (const z of l.zn) if (f.zn.includes(z.i)) z.dn = f.i; this.log(l, 'fault', f.nm, f.at) }
  /** A fault on demand, for the player who wants to see how it goes. */
  breakNow(l: Land): Fault | null { const f = this.dice(l, this.s.t); if (f) this.strike(l, f); return f }
  fix(id: string, at = this.s.t, mine = true) { for (const b of this.s.brands) for (const l of b.lands) { const f = l.faults.find(x => x.i === id) ?? l.plan.find(x => x.i === id); if (f && !f.start) { f.start = Math.max(f.at, at); if (mine) f.mine = true; return true } } return false }
  private trouble(b: Brand, l: Land, t: number, away: boolean) {
    this.prepare(l, t); const v = this.liveOf(l)
    while (l.plan.length && l.plan[0].at <= t) { const f = l.plan.shift()!; f.st = f.st.filter(i => l.st.some(s => s.i === i && !s.dn)); f.zn = f.zn.filter(i => l.zn.some(z => z.i === i)); if (!f.st.length && !f.zn.length) continue; f.towers = f.st.length; this.strike(l, f, away); const c = countryOf(l.cc); if (!away) this.out.toast(`${b.nm}: ${f.nm}. Людей без связи: ${big(f.people)}`, 'bad'); if (f.people > 4000 || f.towers > 12) this.out.news(`${b.nm}: ${f.nm[0].toLowerCase() + f.nm.slice(1)}`, `${f.why}. Без связи примерно ${big(f.people)} человек, ${c.name}.${f.towers > 1 ? ` Не работает вышек: ${f.towers}.` : ''}`, f.a, f.o) }
    for (const f of [...l.faults]) {
      if (!f.start && t >= f.at + f.duty) f.start = f.at + f.duty; const end = this.endOf(f); if (end > t) continue
      l.faults = l.faults.filter(x => x !== f); for (const s of l.st) if (s.dn === f.i) { delete s.dn; if (!v.lazy.delete(s.i)) v.cover.touch(s) } for (const z of l.zn) if (z.dn === f.i) delete z.dn; l.past.push({ at: f.at, end, nm: f.nm, people: f.people, towers: f.towers }); if (l.past.length > 80) l.past.shift(); this.log(l, 'fault', `Починили: ${f.nm}`, end); if (!away) this.out.toast(`Починили: ${f.nm}`, 'ok'); if (f.people > 4000) this.out.news(`${b.nm} восстановил связь`, `${f.nm}: всё работает. На ремонт ушло ${Math.max(1, Math.round((end - f.start) / HOUR))} ч.`, f.a, f.o)
    }
  }
  private party(l: Land, t: number, away: boolean) {
    l.crowds = l.crowds.filter(c => c.to > t); if (t < l.nextC) return; l.nextC = t + (30 + this.r() * 110) * HOUR; const v = this.liveOf(l); if (l.st.length < 3 || away) return
    const top = [...v.cover.served].map(([i, m]) => ({ i, p: [...m.values()].reduce((a, x) => a + x, 0) })).sort((a, b) => b.p - a.p).slice(0, 12), s = l.st.find(x => x.i === top[Math.floor(this.r() * top.length)]?.i); if (!s) return; const x = this.r(), from = t + (5 + this.r() * 22) * HOUR, k: Crowd['kind'] = x < 0.45 ? 'fest' : x < 0.8 ? 'match' : 'day'
    const c: Crowd = { i: this.id(), kind: k, nm: { fest: 'Большой концерт', match: 'Футбольный матч', day: 'Городской праздник' }[k], a: +(s.a + 0.004).toFixed(4), o: +(s.o + 0.004).toFixed(4), n: Math.round((8 + this.r() ** 2 * 70)) * 1000, from, to: from + (3 + this.r() * 5) * HOUR }; l.crowds.push(c); this.log(l, 'crowd', `${c.nm}: ждут ${big(c.n)} человек`); this.out.toast(`${c.nm} рядом со станцией «${s.nm}». Можно привезти временную вышку`, 'info')
  }

  // ------------------------------------------------------------------ rivals
  /** Real companies with invented behaviour: they change prices, run promotions, build and have accidents. */
  private rivals(cc: string, t: number) {
    const M = this.market(cc), mine = this.s.brands.flatMap(b => b.lands.filter(l => l.cc === cc).map(l => ({ b, l }))); if (!mine.length) return; const dt = t - M.at; if (dt < 5 * MIN) return; M.at = t
    for (const kind of ['mob', 'fix'] as const) {
      const list = M[kind], share = mine.reduce((a, x) => a + (kind === 'mob' ? this.liveOf(x.l).now.shareM : this.liveOf(x.l).now.shareH), 0), say = (text: string) => { for (const { l } of mine) this.log(l, 'rival', text) }
      // customers move slowly to those who are cheaper and better
      const u = (r: Rival) => -1.6 * Math.log(r.p * (r.promo > t ? 0.85 : 1)) + 1.5 * (r.q - 0.8) - (r.bad > t ? 0.5 : 0), avg = list.reduce((a, r) => a + r.s * u(r), 0) / 100; let sum = 0; for (const r of list) { r.s = Math.max(0.05, r.s * Math.exp((u(r) - avg) * 0.018 * (dt / MONTH))); sum += r.s } for (const r of list) r.s = (r.s / sum) * 100
      for (const r of list) {
        if (r.promo && r.promo < t) r.promo = 0; if (r.bad && r.bad < t) r.bad = 0; if (t < r.next || /^(мест|друг|вирт)/.test(r.nm)) continue; r.next = t + (2.5 + this.r() * 12) * DAY; const x = this.r(), press = share * 9
        if (x < 0.27 + Math.min(0.3, press)) { if (press > 0.25 && this.r() < 0.6) { const d = 0.02 + this.r() * 0.05; r.p = Math.max(0.7, r.p * (1 - d)); say(`${r.nm} отвечает на ваши цены: дешевле на ${pct(d)}`) } else { r.promo = t + (6 + this.r() * 20) * DAY; say(`${r.nm} запускает акцию: скидка новым клиентам`) } }
        else if (x < 0.6) { const d = 0.01 + this.r() * 0.05, up = r.p < 1.2 && this.r() < 0.6; r.p *= up ? 1 + d : 1 - d; say(`${r.nm} ${up ? 'поднимает' : 'снижает'} цены на ${pct(d)}`) }
        else if (x < 0.86) { if (kind === 'mob') { r.c5 = Math.min(0.99, r.c5 + 0.01 + this.r() * 0.03); r.cov = Math.min(0.999, r.cov + (1 - r.cov) * 0.1) } r.q = Math.min(0.98, r.q + 0.006); say(kind === 'mob' ? `${r.nm} расширяет сеть 5G` : `${r.nm} подключает новые районы`) }
        else { r.bad = t + (2 + this.r() * 9) * HOUR; r.q = Math.max(0.4, r.q - 0.004); say(`Сбой у ${r.nm}: часть клиентов без связи`); const c = countryOf(cc); if (r.s > 12) this.out.news(`Сбой у ${r.nm}: клиенты жалуются на связь`, `${c.name}. Событие придумано игрой: поведение компаний здесь является симуляцией.`, c.lat, c.lon) }
      }
    }
  }
  /** Shares of everybody in the country. Together they are the whole market. */
  shares(cc: string, k: 'm' | 'h') {
    const M = this.market(cc), pop = peopleIn(cc), size = k === 'm' ? mobileMarket(cc, pop) : homeMarket(cc), own = this.s.brands.flatMap(b => b.lands.filter(l => l.cc === cc).map(l => ({ nm: b.nm, col: b.col, id: b.i, n: this.total(l, k) }))).filter(x => x.n > 0), rest = Math.max(0, size - own.reduce((a, x) => a + x.n, 0))
    return { size, list: [...own.map(x => ({ nm: x.nm, n: x.n, s: x.n / size, own: x.id, col: x.col, r: null as Rival | null })), ...(k === 'm' ? M.mob : M.fix).map(r => ({ nm: r.nm, n: (rest * r.s) / 100, s: (rest * r.s) / 100 / size, own: 0, col: '', r }))] }
  }

  // ------------------------------------------------------------------ history
  private record(l: Land, t: number) {
    const v = this.liveOf(l), n = v.now, put = (a: Land['h5'], step: number, keep: number) => { const last = a[a.length - 1]; if (last && t - last.t < step) return false; a.push({ t, v: this.vector(l, n) }); if (a.length > keep) a.splice(0, a.length - keep); return true }
    put(l.h5, 5 * MIN, 300); if (put(l.h1, HOUR, 900)) { const c = l.cut, last = c[c.length - 1]; if (!last || t - last.t >= (c.length > 120 ? DAY : 6 * HOUR)) { c.push({ t, v: this.slices(l) }); if (c.length > 420) c.splice(0, c.length - 420) } } put(l.hd, DAY, 4000)
  }
  vector(l: Land, n = this.liveOf(l).now): Sample { return [n.mob, n.home, n.both, n.all, n.online, l.gain, l.lost, l.inc, l.out, n.shareM, n.shareH, n.traffic, n.speed, n.ping, n.drops, n.cov, n.area, n.load, n.upNow, l.compl, l.stars, n.quality].map(round) }
  /** Customers by region, tariff and group. Every kind of slice adds up to the same total. */
  slices(l: Land): Record<string, number> { const o: Record<string, number> = {}; for (const r in l.subs) for (const t in l.subs[r]) l.subs[r][t].forEach((x, g) => { if (x < 0.01) return; for (const k of ['r' + r, 't' + t, 'g' + g]) o[k] = (o[k] ?? 0) + x }); for (const k in o) o[k] = +o[k].toFixed(1); const M = this.market(l.cc); M.mob.forEach((r, i) => (o['M' + i] = +r.s.toFixed(2))); M.fix.forEach((r, i) => (o['F' + i] = +r.s.toFixed(2))); Object.assign(o, this.byTech(l)); return o }
  /** Customers by the kind of connection: phones by the best network where they live, homes by the line. */
  byTech(l: Land): Record<string, number> { const v = this.liveOf(l), o: Record<string, number> = {}, dev = 0.62, zone = new Map<number, [string, number][]>(); for (const z of l.zn) if (z.at <= this.s.t) for (const [r, h] of z.by) (zone.get(r) ?? zone.set(r, []).get(r)!).push([z.tech, h]); for (const r in l.subs) { const m = this.count(l, +r, 'm'), w = v.reg.get(+r), h = this.count(l, +r, 'h'), c = v.cover.reg.get(+r), any = c ? c.in4 + c.weak : 0, five = m * (w?.c5 ?? 0) * dev, weak = any ? (m * (c!.weak / any)) * 0.8 : 0; if (m) { o.n5 = (o.n5 ?? 0) + five; o.n2 = (o.n2 ?? 0) + Math.min(m - five, weak); o.n4 = (o.n4 ?? 0) + Math.max(0, m - five - weak) } const q = zone.get(+r), sum = q?.reduce((a, x) => a + x[1], 0) ?? 0; if (h) for (const [t, n] of q ?? []) o['n' + t] = (o['n' + t] ?? 0) + (h * n) / sum } for (const k in o) o[k] = +o[k].toFixed(1); return o }

  // ------------------------------------------------------------------ people
  private talk(b: Brand, l: Land, t: number) {
    const v = this.liveOf(l), n = v.now; if (t < v.sayAt || n.all < 3) return; v.sayAt = t + (4 + this.r() * 14 + 30 / Math.log10(10 + n.all)) * MIN; const x = this.r(), one = (a: string[]) => a[Math.floor(this.r() * a.length)].replaceAll('{b}', b.nm)
    const hike = l.tar.find(q => q.hike && q.hike.d > 0.03 && t - q.hike.at < 4 * DAY), cut = l.tar.find(q => q.hike && q.hike.d < -0.03 && t - q.hike.at < 3 * DAY)
    if (l.faults.length && x < 0.7) this.out.say(l.cc, one(SAY.down), 'angry'); else if (hike && x < 0.5) this.out.say(l.cc, one(SAY.hike), 'angry'); else if (n.load > 0.85 && x < 0.6) this.out.say(l.cc, one(SAY.slow), 'angry'); else if (l.queue > l.agents * 10 && x < 0.6) this.out.say(l.cc, one(SAY.queue), 'angry'); else if (b.mob && n.mob > 3 && this.avgCov(v) < 0.8 && x < 0.5) this.out.say(l.cc, one(SAY.hole), 'angry'); else if (cut && x < 0.5) this.out.say(l.cc, one(SAY.cheap), 'glad'); else if (l.stars > 3.9) this.out.say(l.cc, one(b.mob ? SAY.good : SAY.goodHome), 'glad'); else this.out.say(l.cc, one(SAY.plain), 'calm')
  }
}
const SAY = {
  down: ['У {b} опять нет сети. Кто-нибудь ещё?', '{b}, телефон показывает «нет сети» уже давно. Что случилось?', 'Не могу дозвониться маме, у {b} авария', 'У {b} ничего не грузится, сижу на вайфае у соседей', 'Связь {b} пропала прямо посреди разговора', 'Кто на {b}, у вас тоже пусто?'],
  hike: ['{b} поднял цену. Пойду смотреть, что у других', 'Пришло письмо от {b}: теперь дороже. За что?', 'Ну вот, и {b} подорожал', 'Если {b} ещё раз поднимет цену, уйду с номером', 'Плачу {b} больше, а интернет такой же'],
  slow: ['Вечером у {b} всё еле грузится', 'Видео на {b} тормозит после семи вечера', '{b}, поставьте ещё вышку, в центре невозможно', 'Днём {b} летает, вечером ползёт', 'Пять палок сети у {b}, а страница открывается минуту'],
  queue: ['Полчаса жду ответа поддержки {b}', 'Поддержка {b}: «ваш звонок очень важен». Сороковая минута', 'Написал в чат {b} утром, ответа нет', 'До {b} проще дойти пешком, чем дозвониться'],
  hole: ['У {b} дома ловит только на балконе', 'За городом у {b} совсем нет сети', '{b}, когда будет связь в нашем посёлке?', 'В подвале у {b} ноль, у друга на другом операторе ловит', 'По дороге на работу {b} пропадает в одном и том же месте'],
  cheap: ['{b} снизил цену, приятно', 'Перешёл на {b}: вышло дешевле', 'У {b} теперь дешевле, чем у моего старого оператора', 'Не ожидал, {b} сам сделал тариф дешевле'],
  good: ['Перешёл на {b}, номер сохранил, всё работает', 'У {b} неожиданно быстрый интернет', '{b} ловит даже в лифте', 'Месяц с {b}, пока без нареканий', 'Советую {b}: просто и недорого', 'Качаю фильм через {b} за пару минут'],
  goodHome: ['Провели интернет от {b}, мастер всё сделал за полчаса', 'Дома теперь {b}: игры без задержек', '{b} подключил наш дом, скорость честная', 'У {b} дома ни одного обрыва за месяц'],
  plain: ['Думаю, остаться ли с {b}', 'У кого {b}, как вам?', '{b} как {b}: иногда хорошо, иногда нет', 'Поставил eSIM от {b} на пробу', 'Сравниваю {b} с соседями по цене'],
}
/** How much of the ordinary speed is left under this load. */
export const slow = (load: number) => 1 / (1 + (Math.max(0, load) / 0.72) ** 3.2)
const reachIn = (k: { h: number; r: Carrier[]; t: number }, c: Carrier, d: number) => { const s: Station = { i: 0, a: 0, o: 0, k: 'roof', h: k.h, az: 0, n: 3, t: k.t, p: 46, r: [c], at: 0, from: 0, nm: '' }, u = clutter(d), full = reach(s, c, d); return Math.min(full, full * 10 ** (-indoor(c[0], u) / 36) * 1.35) }
/** Whether people in this cell have fast internet at home. */
export function isIn(c: { x: number; y: number; layers: Map<number, { best: Float32Array; f: number; t: number }> }, x: number, y: number, geo: Geo): boolean { const i = (y - c.y) * 64 + (x - c.x), k = clutter(geo.people(x, y) / cellKm(y) ** 2); for (const l of c.layers.values()) if (l.t >= 4 && l.best[i] - indoor(l.f, k) > IN_OK) return true; return false }
export function inPoly(p: number[], a: number, o: number): boolean { let r = false; for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) if (p[i] > a !== p[j] > a && o < ((p[j + 1] - p[i + 1]) * (a - p[i])) / (p[j] - p[i]) + p[i + 1]) r = !r; return r }
/** Share of a cell that lies inside an area. */
function share(p: number[], x: number, y: number) { let n = 0; for (const u of [0.17, 0.5, 0.83]) for (const v of [0.17, 0.5, 0.83]) if (inPoly(p, latOf(y + v), lonOf(x + u))) n++; return n / 9 }
export { similar }
