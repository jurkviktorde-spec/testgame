import { APPS } from '../data/apps'
import { DAY, HOUR, Isp, KEYS, type Key, loadTier, MIN, newIsp, type Now, peopleIn, regionName, REGIONS, slow, isIn, inPoly } from '../isp/engine'
import { Geo, gridX, gridY, latOf, lonOf, type Loader } from '../isp/geo'
import { bandsOf, countryOf, curSign, fair, homeMarket, HOME, licencePrice, licenceRule, mobileMarket, nicePrice, OPS, OPS_AT, similar, STATION, techsOf, WIDTHS } from '../isp/market'
import { type Layer, paint, rivalAt, SIZE } from '../isp/paint'
import { capacity, reach, spot, works } from '../isp/radio'
import { type Brand, GROUPS, type HomeTech, type Land, type Station, type Tariff } from '../isp/types'
import { hash01 } from '../sim/rng'
import type { Track } from '../sim/notify'
import type { Sim } from '../sim/sim'
import type { NativeAction } from '../sim/types'

/** The map lies next to the page; in a build this file is in the folder `assets`. */
const here = (globalThis as { location?: Location }).location, base = here ? new URL(here.pathname.includes('/assets/') ? '../map/' : '/map/', here.href).href : ''
const loader: Loader = async p => { try { const r = await fetch(base + p); if (!r.ok || (r.headers.get('content-type') ?? '').includes('html')) return null; return new Uint8Array(await r.arrayBuffer()) } catch { return null } }
type Town = [name: string, lat: number, lon: number, people: number, region: number, town: 0 | 1]
let sim: Sim, isp: Isp, geo = new Geo(loader), towns: Promise<Town[]> | null = null, acts: NativeAction[] = [], loaded = false, tickAt = 0
export const setLoader = (l: Loader) => { geo = new Geo(l); towns = null; load = l }
let load = loader
const cities = () => (towns ??= load('cities.json').then(b => (b ? (JSON.parse(new TextDecoder().decode(b)) as Town[]) : [])))
/** People see every new game with the same provider state that is kept inside the save. */
export function attach(s: Sim) {
  sim = s; loaded = false; sim.s.isp ??= newIsp(sim.s.seed ^ 0x5bd1e995, sim.s.time); const C = sim.w.data.countries
  isp = new Isp(sim.s.isp, geo, {
    now: () => sim.s.time, net: cc => { const i = C.findIndex(c => c.cc === cc); return i < 0 ? { ok: 1, ms: 40 } : { ok: 1 - Math.min(1, sim.offline[i] / Math.max(1, sim.demand[i])), ms: Math.min(900, sim.net.last?.latency[i] ?? 40) } },
    news: (h, x, lat, lon) => sim.voice?.brief(h, x, '', { lat, lon }), say: (cc, x, tone) => sim.voice?.say(C.findIndex(c => c.cc === cc), x, tone), toast: (text, tone) => sim.emit({ e: 'toast', text, tone }),
  })
  const me = isp; void me.open().then(() => { if (me === isp) { loaded = true; for (const a of acts) isp.fix(a.id, a.at); acts = [] } })
}
/** Presses on notifications of the provider, they are taken out of the list for the world. */
export function takeActions(l: NativeAction[]): NativeAction[] { const own = l.filter(a => a.id.startsWith('isp')); if (loaded && isp) for (const a of own) isp.fix(a.id, a.at); else acts.push(...own); return l.filter(a => !a.id.startsWith('isp')) }
export function ispTick() { if (!loaded || !isp || !isp.s.brands.length) { if (isp && !isp.s.brands.length) isp.s.t = sim.s.time; return } const n = performance.now(); if (n - tickAt < 90) return; tickAt = n; isp.tick(sim.s.time, 45) }
/** Faults of the player's network for the notifications. */
export function ispTracks(until: number, shift: number): Track[] {
  if (!isp) return []; const out: Track[] = []
  for (const b of isp.s.brands) for (const l of b.lands) { isp.prepare(l, Math.min(until, sim.s.time + 30 * DAY)); for (const f of [...l.faults, ...l.plan]) { const all = f.stages.reduce((a, s) => a + s.ms, 0); out.push({ id: f.i, at: f.at + shift, title: `${b.nm}: ${f.nm}`, short: b.nm, text: `${f.why}. ${countryOf(l.cc).name}.`, place: countryOf(l.cc).name, people: f.people, devices: f.devices, servers: 0, towers: Math.max(f.towers, f.zn.length ? 0 : 1), duty: f.duty, dutyBy: f.duty, byMs: all, bk: 0, stages: f.stages, start: f.start ? f.start + shift : 0, by: 0, mine: !!f.mine, lat: f.a, lon: f.o, line: [], sites: '', fav: [] }) } }
  return out
}
const get = (b: number, cc: string): [Brand, Land] => { const x = isp.brand(b), l = x?.lands.find(q => q.cc === cc); if (!x || !l) throw new Error('no such network'); return [x, l] }
const after = (b: Brand, l: Land) => { const v = isp.liveOf(l); v.cover.flush(isp.s.t, 40); isp.balance(b, l, 0) }
const total = (l: Land): Record<string, number> => ({ ...isp.slices(l) })
const names = (l: Land, k: string): string => k[0] === 'r' ? regionName(+k.slice(1)) : k[0] === 't' ? l.tar.find(t => t.i === +k.slice(1))?.nm ?? 'Закрытый тариф' : k[0] === 'g' ? GROUPS[+k.slice(1)] : ({ n5: 'Телефоны в 5G', n4: 'Телефоны в 4G', n2: 'Только звонки и медленный интернет', nf: 'Оптика', nd: 'DSL', nc: 'Кабельное ТВ', nw: 'Дом через 4G/5G', ns: 'Спутник' } as Record<string, string>)[k] ?? k
export type Cut = 'region' | 'city' | 'tech' | 'tariff' | 'group'
export interface LandInfo { cc: string; name: string; cur: string; rate: number; now: Now; stars: number; rep: number; compl: number; queue: number; faults: number; build: number; cow: number; st: number; zn: number; ver: number }
const landInfo = (l: Land): LandInfo => { const v = isp.liveOf(l); return { cc: l.cc, name: countryOf(l.cc).name, cur: curSign(l.cc), rate: OPS[l.cc].rate, now: v.now, stars: l.stars, rep: l.rep, compl: l.compl, queue: l.queue, faults: l.faults.length, build: l.st.filter(s => s.at > isp.s.t).length + l.zn.filter(z => z.at > isp.s.t).length, cow: l.crowds.length, st: l.st.length, zn: l.zn.length, ver: v.cover.ver } }
const tariffOut = (b: Brand, l: Land, t: Tariff, M = isp.market(l.cc)) => { const n = isp.subsOf(l, t.i), f = fair(l.cc, t, l.bundle), r = isp.liveOf(l).rate.get(t.i) ?? [0, 0]; void b; return { t, n, fair: nicePrice(f), like: similar(l.cc, M, t), adds: r[0], churn: r[1] } }

export const ispApi = {
  ispInfo() { return { ready: loaded && (!isp.s.brands.length || sim.s.time - isp.s.t < 10 * MIN), part: loaded ? isp.progress(sim.s.time) : 0, real: isp.s.real, brands: isp.s.brands.map(b => ({ i: b.i, nm: b.nm, col: b.col, sign: b.sign, mob: b.mob, home: b.home, at: b.at, lands: b.lands.map(landInfo) })) } },
  /** Towns for the start: the biggest ones and good middle ones with a proposal. */
  async ispTowns(cc: string, q = '') { const l = (await cities()).filter(t => REGIONS[t[4] - 1]?.[0] === cc), x = q.trim().toLowerCase().replaceAll('ё', 'е'); return l.filter(t => !x || t[0].toLowerCase().replaceAll('ё', 'е').includes(x)).slice(0, x ? 30 : 24).map(t => ({ nm: t[0], lat: t[1], lon: t[2], people: t[3], region: regionName(t[4]) })) },
  /** Towns for the names on the map: the bigger ones when it is seen from afar. */
  async ispLabels(box: [number, number, number, number], z: number) { const least = [3e6, 3e6, 2e6, 1e6, 4e5, 1.2e5, 4e4, 1.2e4, 3000, 800, 0][Math.min(10, Math.max(0, Math.round(z)))], [s, w, n, e] = box, dx = (e - w) * 0.3, dy = (n - s) * 0.3, out: Town[] = []; for (const t of await cities()) if (t[3] >= least && t[1] > s - dy && t[1] < n + dy && ((t[2] > w - dx && t[2] < e + dx) || (t[2] + 360 > w - dx && t[2] + 360 < e + dx) || (t[2] - 360 > w - dx && t[2] - 360 < e + dx))) { out.push(t); if (out.length > 260) break } return out },
  ispCountries() { return Object.keys(OPS).filter(cc => peopleIn(cc) > 900).map(cc => ({ cc, name: countryOf(cc).name, people: peopleIn(cc), cur: curSign(cc), full: !!OPS[cc].full, chk: !!OPS[cc].chk, mob: OPS[cc].mob.slice(0, 4).map(m => m.n), fix: OPS[cc].fix.slice(0, 4).map(m => m.n) })).sort((a, b) => b.people - a.people) },
  async ispCreate(o: { nm: string; col: string; sign: number; mob: boolean; home: boolean; cc: string; town: { lat: number; lon: number; people: number; nm: string } | null }) {
    const b = isp.create(o), l = b.lands[0]; loaded = true; if (o.town) await ispApi.ispStart(b.i, l.cc, o.town); after(b, l); const x = countryOf(l.cc); sim.voice?.brief(`Новый провайдер: ${b.nm}`, `${b.nm} начинает работать, ${x.name}. ${o.town ? `Первая сеть: ${o.town.nm}.` : 'Сеть ещё предстоит построить.'}`, '', { lat: o.town?.lat ?? x.lat, lon: o.town?.lon ?? x.lon }); return b.i
  },
  /** A ready small network in one town: stations on the roofs start at once. */
  async ispStart(bi: number, cc: string, t: { lat: number; lon: number; people: number; nm: string }) {
    const [b, l] = get(bi, cc), r = Math.min(9, Math.max(2.2, Math.sqrt(t.people / 2600 / Math.PI) * 1.25)) / 111, k = 1 / Math.max(0.2, Math.cos((t.lat * Math.PI) / 180)), ring = (f: number) => Array.from({ length: 14 }, (_, i) => { const a = (i / 14) * 6.2832; return [t.lat + Math.sin(a) * r * f, t.lon + Math.cos(a) * r * f * k] }).flat()
    if (b.mob) { const p = await isp.plan(l, { poly: ring(1), max: 40, want: 0.97 }); for (const q of p.st.length ? p.st : [{ a: t.lat, o: t.lon }]) await isp.addStation(l, q.a, q.o, { k: 'roof', h: 28 }, true); isp.log(l, 'tower', `${t.nm}: запущена готовая сеть, станций ${l.st.length}`) }
    if (b.home) await isp.addZone(l, ring(0.75), 'f', t.nm, true); after(b, l)
  },
  async ispEnter(bi: number, cc: string, town: { lat: number; lon: number; people: number; nm: string } | null) { const b = isp.brand(bi)!; isp.enter(b, cc); if (town) await ispApi.ispStart(bi, cc, town) },
  ispBrand(bi: number, p: { nm?: string; col?: string; sign?: number; mob?: true; home?: true }) { const b = isp.brand(bi)!; Object.assign(b, p, p.nm !== undefined ? { nm: p.nm.trim() || b.nm } : {}); if (p.mob || p.home) for (const l of b.lands) { isp.starter(b, l); after(b, l) } },
  ispClose(bi: number, cc = '') { const b = isp.brand(bi)!; if (cc) b.lands = b.lands.filter(l => l.cc !== cc); if (!cc || !b.lands.length) isp.s.brands = isp.s.brands.filter(x => x !== b) },
  ispReal(on: boolean) { isp.s.real = on },
  ispLand(bi: number, cc: string) {
    const [b, l] = get(bi, cc), v = isp.liveOf(l), t = isp.s.t, hour = v.flow.reduce((a, x) => ({ add: a.add + x.add, lost: a.lost + x.lost }), { add: 0, lost: 0 })
    return { ...landInfo(l), b: { i: b.i, nm: b.nm, col: b.col, sign: b.sign, mob: b.mob, home: b.home }, at: l.at, t, hour, set: { trunk: l.trunk, ix: l.ix, cache: l.cache, roamIn: l.roamIn, roamOut: l.roamOut, esim: l.esim, port: l.port, ads: l.ads, shops: l.shops, friends: l.friends, promo: l.promo, bundle: l.bundle, agents: l.agents, masters: l.masters, auto: l.auto }, orders: isp.waiting(l), won: l.won, gain: l.gain, lost: l.lost, inc: l.inc, out: l.out, capex: l.capex, up: l.up ? 1 - l.down / l.up : 1,
      faults: l.faults.map(f => ({ ...f, end: isp.endOf(f), st: f.st.slice(0, 3) })), past: l.past.slice(-20).reverse(), crowds: l.crowds.map(c => ({ ...c, cows: l.st.filter(s => s.k === 'cow' && Math.abs(s.a - c.a) < 0.02 && Math.abs(s.o - c.o) < 0.03).map(s => s.at) })), ev: l.ev.slice(-60).reverse(), lic: l.lic, building: [...l.st.filter(s => s.at > t).map(s => ({ nm: s.nm, from: s.from, at: s.at, k: s.k as string, i: s.i, lat: s.a, lon: s.o })), ...l.zn.filter(z => z.at > t).map(z => ({ nm: z.nm, from: z.from, at: z.at, k: z.tech as string, i: z.i, lat: z.node[0], lon: z.node[1] }))].sort((a, c) => a.at - c.at).slice(0, 40) }
  },
  ispSet(bi: number, cc: string, p: Partial<Pick<Land, 'trunk' | 'ix' | 'cache' | 'roamIn' | 'roamOut' | 'esim' | 'port' | 'ads' | 'shops' | 'friends' | 'bundle' | 'agents' | 'masters' | 'auto'>> & { promo?: number /* discount, 0 = stop */ }) {
    const [b, l] = get(bi, cc), { promo, ...q } = p, said: Record<string, string> = { trunk: `Канал наружу: ${p.trunk} Гбит/с`, ix: p.ix ? 'Подключились к точке обмена' : 'Отключились от точки обмена', cache: p.cache ? 'Поставили видео-кэш' : 'Убрали видео-кэш', roamIn: p.roamIn ? 'Включили роуминг внутри страны' : 'Выключили роуминг внутри страны', ads: ['Реклама выключена', 'Реклама: немного', 'Реклама: заметно', 'Реклама: везде'][p.ads ?? 0], shops: `Магазинов: ${p.shops}`, friends: p.friends ? 'Бонусы за друзей включены' : 'Бонусы за друзей выключены' }
    Object.assign(l, q); for (const k in q) if (said[k]) isp.log(l, 'ad', said[k]); if (promo !== undefined) { l.promo = promo ? { off: promo, till: isp.s.t + 14 * DAY } : null; isp.log(l, 'ad', promo ? `Акция: скидка ${Math.round(promo * 100)}% на две недели` : 'Акция остановлена') } isp.balance(b, l, 0)
  },
  // ---- stations
  ispStations(bi: number, cc: string) { const [, l] = get(bi, cc), v = isp.liveOf(l), t = isp.s.t; return { ver: v.cover.ver, st: l.st.map(s => [s.i, s.a, s.o, s.at > t ? 4 : s.dn ? 3 : s.off ? 5 : loadTier(v.load.get(s.i) ?? 0), s.k === 'cow' ? 2 : s.k === 'mast' ? 1 : 0] as [number, number, number, number, number]), zn: l.zn.map(z => ({ i: z.i, nm: z.nm, poly: z.poly, node: z.node, tech: z.tech, st: z.at > t ? 4 : z.dn ? 3 : 0 })), crowds: l.crowds.map(c => ({ i: c.i, nm: c.nm, a: c.a, o: c.o })) } },
  ispStation(bi: number, cc: string, i: number) {
    const [, l] = get(bi, cc), s = l.st.find(x => x.i === i); if (!s) return null; const v = isp.liveOf(l), m = v.cover.served.get(i), d = geo.density(gridX(s.o), gridY(s.a)), q = v.cover.quality.get(i) ?? 0.5
    return { s, load: v.load.get(i) ?? 0, people: m ? [...m.values()].reduce((a, x) => a + x, 0) : 0, quality: q, cap: capacity(s, q), reach: s.r.map(c => ({ c, km: reach(s, c, d) })), dens: d, bands: bandsOf(cc).map(f => ({ f, w: WIDTHS[f], own: l.lic.includes(f), price: licencePrice(cc, f) })), techs: techsOf(cc), fault: s.dn ? l.faults.find(f => f.i === s.dn) ?? null : null, on: works(s, isp.s.t), t: isp.s.t, place: regionName(geo.region(gridX(s.o), gridY(s.a))), cost: STATION[s.k].rent + s.r.length * 55 }
  },
  async ispAdd(bi: number, cc: string, a: number, o: number, p: Partial<Station> = {}) { const [b, l] = get(bi, cc), s = await isp.addStation(l, a, o, p); if (s) { isp.log(l, 'tower', `${s.at > isp.s.t ? 'Начали строить' : 'Поставили'}: ${s.nm}`); after(b, l) } return s ? { i: s.i, at: s.at, t: isp.s.t } : null },
  ispEdit(bi: number, cc: string, i: number, p: Partial<Station>) { const [b, l] = get(bi, cc); isp.editStation(l, i, p); after(b, l) },
  ispDrop(bi: number, cc: string, ids: number[]) { const [b, l] = get(bi, cc); isp.dropStations(l, ids); isp.log(l, 'tower', `Убрали станций: ${ids.length}`); after(b, l) },
  /** Where stations are needed, without building them. */
  ispPlan(bi: number, cc: string, o: { poly?: number[]; box?: [number, number, number, number]; max?: number }) { return isp.plan(get(bi, cc)[1], o) },
  async ispBuild(bi: number, cc: string, list: { a: number; o: number }[]) { const [b, l] = get(bi, cc), n = await isp.build(l, list); after(b, l); return n },
  ispHoles(bi: number, cc: string, box?: [number, number, number, number]) { return isp.holes(get(bi, cc)[1], box) },
  ispRelieve(bi: number, cc: string, ids?: number[]) { const [b, l] = get(bi, cc), r = isp.relieve(l, ids); after(b, l); return r },
  ispBoost(bi: number, cc: string, ids?: number[]) { const [b, l] = get(bi, cc), n = isp.boost(l, ids); after(b, l); return n },
  /** Stations inside a drawn area. */
  ispInside(bi: number, cc: string, poly: number[]) { return get(bi, cc)[1].st.filter(s => inPoly(poly, s.a, s.o)).map(s => s.i) },
  ispBounds(bi: number, cc: string) { const [, l] = get(bi, cc), z = l.zn.flatMap(q => [q.poly]), a = [...l.st.map(s => s.a), ...z.flatMap(p => p.filter((_, i) => !(i % 2)))], o = [...l.st.map(s => s.o), ...z.flatMap(p => p.filter((_, i) => i % 2))]; const c = countryOf(cc); return a.length ? { box: [Math.min(...a), Math.min(...o), Math.max(...a), Math.max(...o)] as [number, number, number, number], lat: 0, lon: 0 } : { box: null, lat: c.lat, lon: c.lon } },
  ispCow(bi: number, cc: string, crowd: number) { const [b, l] = get(bi, cc), c = l.crowds.find(x => x.i === crowd); if (!c) return null; const s = isp.put(l, c.a, c.o, { k: 'cow', till: c.to + 2 * HOUR, r: [[bandsOf(cc)[3], 4, 20], [bandsOf(cc)[5], 4, 20], [3500, 5, 100]] }); if (s) isp.log(l, 'crowd', `Отправили временную вышку: ${c.nm}`); after(b, l); return s?.at ?? null },
  // ---- the map
  async ispTile(bi: number, cc: string, layer: Layer, z: number, x: number, y: number, rival = ''): Promise<Uint8ClampedArray | null> {
    const k = 32768 / 2 ** z; if (x < 0 || x >= 2 ** z) return null; await geo.need(x * k, y * k, x * k + k - 1, y * k + k - 1); const l = bi ? isp.land(bi, cc) : null; if (!l && layer !== 'people') return null
    const v = l ? isp.liveOf(l) : null; return paint({ geo, cover: v?.cover as never, st: new Map(), load: v?.load ?? new Map(), t: isp.s.t, cc, rival: rival ? isp.market(cc).mob.find(r => r.nm === rival) : undefined }, layer, z, x, y)
  },
  ispTileSize() { return SIZE },
  async ispPlace(a: number, o: number) { await geo.around(a, o, 5); const x = gridX(o), y = gridY(a), r = geo.region(x, y); return { cc: REGIONS[r - 1]?.[0] ?? '', region: r ? regionName(r) : '', dens: geo.density(x, y), high: Math.round(geo.ground(x, y)) } },
  /** Speed test at one point: the own network and the others. The others are an estimate. */
  async ispTest(bi: number, cc: string, a: number, o: number) {
    const [b, l] = get(bi, cc), v = isp.liveOf(l), t = isp.s.t; await geo.around(a, o, 40); const x = gridX(o), y = gridY(a), s = b.mob ? spot(geo, v.cover.near(x, y) ?? [], x, y, t) : null, net = v.now, load = s ? v.load.get(s.srv) ?? 0 : 0, home = l.zn.find(z => z.at <= t && inPoly(z.poly, a, o)), M = isp.market(cc), r = REGIONS[geo.region(x, y) - 1], dens = geo.density(x, y), jig = (n: string) => 0.85 + hash01(n + a.toFixed(3) + o.toFixed(3)) * 0.3
    const own = s && s.any > -115 ? { bars: s.any > -82 ? 4 : s.any > -95 ? 3 : s.any > -106 ? 2 : 1, dbm: Math.round(s.any), tech: s.sig[5] > -110 && s.spd > 1 ? '5G' : s.sig[4] > -115 ? '4G' : s.sig[3] > -115 ? '3G' : '2G', speed: s.spd * slow(load), ping: net.ping + load * 12, inside: s.in4, tower: l.st.find(q => q.i === s.srv)?.nm ?? '' } : null
    return { place: r ? r[1] : '', out: r?.[0] !== cc, own, home: home ? { nm: home.nm, tech: HOME[home.tech].name, speed: home.dn ? 0 : home.tech === 'd' ? Math.max(6, 105 * Math.exp(-home.km / 1.9)) : HOME[home.tech].speed, ping: Math.max(4, net.ping - 14) } : null, load,
      rivals: M.mob.filter(q => !/^(мест|друг|вирт)/.test(q.nm)).map(q => { const c = rivalAt(geo, q, x, y), bad = q.bad > t; return { nm: q.nm, bars: bad ? 0 : [0, 1, 2 + Math.round(hash01(q.nm + 'b' + x.toFixed(1))), 3 + Math.round(hash01(q.nm + 'c' + y.toFixed(1)))][c], tech: ['', '2G', '4G', '5G'][c], speed: bad || c < 2 ? 0 : (c === 3 ? 190 : 48) * q.q * jig(q.nm) / (1 + Math.max(0, Math.log10(dens + 1) - 3.4)), ping: 26 + (1 - q.q) * 40 * jig('p' + q.nm) } }) }
  },
  // ---- home internet
  async ispZone(bi: number, cc: string, poly: number[], tech: HomeTech, nm: string) { const [b, l] = get(bi, cc), z = await isp.addZone(l, poly, tech, nm); after(b, l); return z ? { i: z.i, homes: z.homes, at: z.at, t: isp.s.t } : null },
  ispZones(bi: number, cc: string) { const [, l] = get(bi, cc), sub = isp.total(l, 'h'), all = l.zn.filter(z => z.at <= isp.s.t).reduce((a, z) => a + z.homes, 0), n = isp.liveOf(l).now; return l.zn.map(z => { const mine = l.zn.filter(q => q.at <= isp.s.t && q.by.some(x => z.by.some(y => y[0] === x[0]))).reduce((a, q) => a + q.homes, 0), subs = z.at > isp.s.t ? 0 : z.by.reduce((a, [r, h]) => { const inR = l.zn.reduce((c, q) => c + (q.at <= isp.s.t ? q.by.find(x => x[0] === r)?.[1] ?? 0 : 0), 0); return a + (isp.count(l, r, 'h') * h) / Math.max(1, inR) }, 0); void sub; void all; void mine; return { ...z, poly: [], subs, share: z.homes ? Math.min(1, subs / z.homes) : 0, name: HOME[z.tech].name, speed: z.tech === 'd' ? Math.round(Math.max(6, 105 * Math.exp(-z.km / 1.9))) : HOME[z.tech].speed, use: Math.min(1.5, (subs * 1.9 * (n.home ? 1 : 0)) / 1000 / z.cap), lat: z.node[0], lon: z.node[1] } }) },
  ispZoneSet(bi: number, cc: string, i: number, p: { cap?: number; nm?: string; drop?: true }) { const [b, l] = get(bi, cc); if (p.drop) isp.dropZone(l, i); else Object.assign(l.zn.find(z => z.i === i) ?? {}, p); isp.balance(b, l, 0) },
  // ---- tariffs
  ispTariffs(bi: number, cc: string) { const [b, l] = get(bi, cc), all = isp.liveOf(l).now.all; return { list: l.tar.map(t => tariffOut(b, l, t)).sort((a, c) => +!!a.t.shut - +!!c.t.shut || c.n - a.n), all, cur: curSign(cc) } },
  ispBlank(bi: number, cc: string, k: Tariff['k']) { void bi; return isp.blank(cc, k) },
  ispPrice(bi: number, cc: string, t: Tariff) { const [, l] = get(bi, cc); return { fair: nicePrice(fair(cc, t, l.bundle)), like: similar(cc, isp.market(cc), t) } },
  /** What a month will bring with this tariff and without it. */
  ispForecast(bi: number, cc: string, t: Tariff, keep: boolean) {
    const [b, l] = get(bi, cc), live = isp.liveOf(l), run = (change: boolean) => {
      const l2: Land = { ...l, tar: structuredClone(l.tar), subs: structuredClone(l.subs), won: { ...l.won }, orders: [...l.orders], ev: [], faults: [], plan: [] }, b2: Brand = { ...b, lands: [l2] }, g = new Isp({ ...isp.s, brands: isp.s.brands.map(x => (x === b ? b2 : x)) }, geo, { now: () => 0, net: () => ({ ok: 1, ms: live.now.ping }), news() {}, say() {}, toast() {} }); g.borrow(l2, live)
      let id = t.i; if (change) { g.setTariff(l2, t, keep); id = l2.tar.find(x => !x.shut && x.nm === (t.nm.trim().slice(0, 24) || 'Тариф') && (x.i === t.i || x.was === t.i || !t.i))?.i ?? t.i } const n0 = g.total(l2, 'm') + g.total(l2, 'h'), gain0 = l2.gain, lost0 = l2.lost; for (let i = 0; i < 15; i++) { g.balance(b2, l2, 2 * DAY); g.s.t += 2 * DAY } const n = g.liveOf(l2).now; return { come: l2.gain - gain0, gone: l2.lost - lost0, profit: n.incM - n.outM, all: n.all, load: n.load, own: g.subsOf(l2, id), n0 }
    }
    return { was: run(false), will: run(true) }
  },
  ispTariff(bi: number, cc: string, t: Tariff, keep: boolean) { const [b, l] = get(bi, cc); isp.setTariff(l, t, keep); isp.balance(b, l, 0) },
  ispTariffShut(bi: number, cc: string, i: number, open: boolean) { const [b, l] = get(bi, cc); isp.closeTariff(l, i, open); isp.balance(b, l, 0) },
  // ---- people, rivals, statistics
  async ispCut(bi: number, cc: string, by: Cut): Promise<{ all: number; list: { id: string; nm: string; n: number; lat?: number; lon?: number }[] }> {
    const [, l] = get(bi, cc), c = total(l), all = isp.liveOf(l).now.all
    if (by !== 'city') { const p = { region: 'r', tech: 'n', tariff: 't', group: 'g' }[by], list = Object.keys(c).filter(k => k[0] === p).map(k => ({ id: k, nm: names(l, k), n: c[k], ...(p === 'r' ? { lat: REGIONS[+k.slice(1) - 1][3], lon: REGIONS[+k.slice(1) - 1][4] } : {}) })).filter(x => x.n >= 0.05).sort((a, b) => b.n - a.n); return { all: by === 'tech' ? isp.total(l, 'm') + isp.total(l, 'h') : all, list } }
    const v = isp.liveOf(l), t = await cities(), left = new Map<number, number>(), sum = new Map<number, number>(), here: [Town, number][] = []; for (const k in c) if (k[0] === 'r') left.set(+k.slice(1), c[k])
    for (const q of t) { if (!left.has(q[4])) continue; const x = gridX(q[2]) | 0, y = gridY(q[1]) | 0, ch = v.cover.chunkAt(x, y), ok = (ch && isIn(ch, x, y, geo)) || l.zn.some(z => z.at <= isp.s.t && inPoly(z.poly, q[1], q[2])); if (!ok) continue; here.push([q, q[3]]); sum.set(q[4], (sum.get(q[4]) ?? 0) + q[3]) }
    const list = here.map(([q, w]) => { const cov = v.cover.reg.get(q[4])?.in4 ?? 0, hm = l.zn.reduce((a, z) => a + (z.by.find(b => b[0] === q[4])?.[1] ?? 0) * OPS[cc].hh, 0), all = Math.max(sum.get(q[4])!, cov, hm); return { id: `${q[1]},${q[2]}`, nm: q[0], n: (left.get(q[4])! * w) / all, lat: q[1], lon: q[2] } }), got = list.reduce((a, x) => a + x.n, 0); if (all - got > 0.5) list.push({ id: 'rest', nm: 'Остальные места', n: all - got, lat: undefined as never, lon: undefined as never }); return { all, list: list.filter(x => x.n >= 0.05).sort((a, b) => b.n - a.n).slice(0, 80) }
  },
  ispMarket(cc: string) { const o = OPS[cc], pop = peopleIn(cc), M = isp.market(cc), t = isp.s.t; return { cc, name: countryOf(cc).name, cur: curSign(cc), mob: isp.shares(cc, 'm'), fix: isp.shares(cc, 'h'), at: OPS_AT, chk: o.chk ?? null, full: !!o.full, avg: nicePrice(o.mp * o.rate), avgHome: nicePrice(o.bb * o.rate), pop, lines: o.hl, marketM: mobileMarket(cc, pop), marketH: homeMarket(cc), rule: licenceRule(cc), techs: techsOf(cc), promo: M.mob.concat(M.fix).filter(r => r.promo > t).map(r => r.nm), bad: M.mob.concat(M.fix).filter(r => r.bad > t).map(r => r.nm), bands: bandsOf(cc).map(f => ({ f, price: licencePrice(cc, f) })) } },
  /** History of one number. `cut`: one slice instead of the whole country. */
  ispSeries(bi: number, cc: string, key: Key, span: number, end = 0, cut = '') {
    const [, l] = get(bi, cc), to = end || isp.s.t, from = span ? Math.max(l.at, to - span) : l.at, k = KEYS.indexOf(key), use = to - from <= 25 * HOUR && from >= (l.h5[0]?.t ?? 0) - 5 * MIN ? l.h5 : to - from <= 40 * DAY ? l.h1 : l.hd.length > 2 ? l.hd : l.h1, inside = (t: number) => t >= from && t <= to, marks = l.ev.filter(e => inside(e.t) && e.k !== 'rival' && e.k !== 'info').map(e => ({ t: e.t, x: e.x, k: e.k })), base = { from: span ? to - span : from, to, since: l.at, marks }
    if (cut) return { ...base, p: [...l.cut.filter(q => inside(q.t)).map(q => ({ t: q.t, v: q.v[cut] ?? 0 })), ...(end ? [] : [{ t: isp.s.t, v: total(l)[cut] ?? 0 }])] }
    const p = use.filter(q => inside(q.t)).map(q => ({ t: q.t, v: q.v[k] ?? 0 })); if (!end) p.push({ t: isp.s.t, v: isp.vector(l)[k] }); return { ...base, p }
  },
  /** How much came or went in every part of the period: differences of a growing counter. */
  ispBars(bi: number, cc: string, key: 'gain' | 'lost' | 'inc' | 'out', span: number, n = 24) { const s = ispApi.ispSeries(bi, cc, key, span), w = (s.to - s.from) / n, at = (t: number) => { let v = s.p[0]?.v ?? 0, a = s.p[0]; for (const q of s.p) { if (q.t > t) { if (a && q.t > a.t) v = a.v + ((q.v - a.v) * Math.max(0, t - a.t)) / (q.t - a.t); return v } v = q.v; a = q } return v }; return { ...s, p: Array.from({ length: n }, (_, i) => ({ t: s.from + (i + 0.5) * w, v: s.from + (i + 1) * w < s.since ? 0 : Math.max(0, at(s.from + (i + 1) * w) - at(s.from + i * w)) })) } },
  ispShareSeries(bi: number, cc: string, k: 'm' | 'h', span: number) { const [b, l] = get(bi, cc), to = isp.s.t, from = span ? to - span : l.at, M = isp.market(cc), list = (k === 'm' ? M.mob : M.fix).filter(r => !/^(мест|друг|вирт)/.test(r.nm)).slice(0, 3), i = KEYS.indexOf(k === 'm' ? 'shareM' : 'shareH'), own = [...l.h1.filter(q => q.t >= from).map(q => ({ t: q.t, v: q.v[i] * 100 })), { t: to, v: isp.vector(l)[i] * 100 }]; return { from, to, since: l.at, lines: [{ nm: b.nm, p: own }, ...list.map(r => { const id = (k === 'm' ? 'M' : 'F') + (k === 'm' ? M.mob : M.fix).indexOf(r); return { nm: r.nm, p: [...l.cut.filter(q => q.t >= from && q.v[id] !== undefined).map(q => ({ t: q.t, v: q.v[id] })), { t: to, v: r.s }] } })] } },
  ispCosts(bi: number, cc: string) { const [, l] = get(bi, cc), n = isp.liveOf(l).now, by = l.tar.map(t => ({ nm: t.nm, v: (isp.subsOf(l, t.i) * t.pr * (1 - (t.off * Math.min(1, t.offM / Math.max(12, t.term || 18))))) / OPS[cc].rate })).filter(x => x.v > 0).sort((a, b) => b.v - a.v), profit = n.incM - n.outM; return { rate: OPS[cc].rate, cur: curSign(cc), inc: n.incM, out: n.outM, costs: n.costs, by, capex: l.capex, sumIn: l.inc, sumOut: l.out, back: profit > 0 ? (l.capex + l.out - l.inc) / profit : null, arpu: n.all ? n.incM / n.all : 0, worth: Math.max(0, l.capex * 0.45 + Math.max(0, profit) * 12 * 5 + n.all * 60 + Math.min(0, profit) * 6) } },
  /** How sites open for the customers and for people of the other operators. */
  ispSites(bi: number, cc: string) {
    const [b, l] = get(bi, cc), n = isp.liveOf(l).now, c = sim.w.data.countries.findIndex(q => q.cc === cc), now = sim.sites.now(), M = isp.market(cc), kind = b.mob ? M.mob : M.fix, rv = kind.filter(r => !/^(мест|друг|вирт)/.test(r.nm)).slice(0, 3), sp = b.mob && n.mob >= 1 ? n.speed : 200, down = n.upNow < 0.02
    const one = (id: string) => { const i = APPS.findIndex(a => a.id === id), a = APPS[i], heavy = { video: 14, stream: 14, short: 10, meet: 6, game: 3, drive: 8 }[a.kind as string] ?? 2.5, page = (ms: number, speed: number) => ms * 5 + (heavy * 8 * 60) / Math.max(0.3, speed), st = now[i].st[c]; return { id: 'a:' + a.id, nm: a.name, st: down ? 3 : st, own: page(now[i].ms[c] - 30 + n.ping * (l.cache && (a.kind === 'video' || a.kind === 'stream') ? 0.6 : 1), sp), rivals: rv.map(r => ({ nm: r.nm, st: r.bad > isp.s.t ? 2 : st, ms: page(now[i].ms[c] + (1 - r.q) * 60, 120 * r.q) })) } }
    return { rivals: rv.map(r => r.nm), list: ['youtube', 'outlook', 'whatsapp', 'google', 'netflix', 'instagram', 'tiktok', 'telegram', 'steam', 'spotify', 'zoom', 'wikipedia'].filter(id => APPS.some(a => a.id === id && now[APPS.indexOf(a)].st[c] !== 9)).map(one) }
  },
  // ---- faults
  ispFix(id = '') { let n = 0; for (const b of isp.s.brands) for (const l of b.lands) for (const f of l.faults) if ((!id || f.i === id) && !f.start && isp.fix(f.i)) n++; return n },
  ispBreak(bi: number, cc: string) { const [b, l] = get(bi, cc), f = isp.breakNow(l); after(b, l); return f?.nm ?? '' },
  ispConst(cc: string) { return { homes: HOME, stations: STATION, techs: techsOf(cc), rule: licenceRule(cc), latlon: [latOf(0), lonOf(0)] } },
}
