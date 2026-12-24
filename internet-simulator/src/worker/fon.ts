import { ADDS, brandsIn, BUGS, BY, costOf, DATA_AT, FEATS, HW, hoursOf, LIST, nameOf, PRESET, RG, rgOf, usual, worthOf, yearSales, countriesIn } from '../fon/data'
import { DAY, Fon, HOUR, KEYS, type Key, MIN, newFon, spread, verName } from '../fon/engine'
import type { Land, Model, Part, Rg, Spec, Upd } from '../fon/types'
import { activity } from '../sim/demand'
import type { Track } from '../sim/notify'
import type { Sim } from '../sim/sim'
import type { NativeAction } from '../sim/types'

let sim: Sim, fon: Fon, tickAt = 0
export function attachFon(s: Sim) {
  sim = s; sim.s.fon ??= newFon(sim.s.seed ^ 0x2f6e2b1, sim.s.time); const C = sim.w.data.countries, ix = new Map(C.map((c, i) => [c.cc, i]))
  fon = new Fon(sim.s.fon, { now: () => sim.s.time, net: cc => { const i = ix.get(cc); return i === undefined ? 1 : 1 - Math.min(1, sim.offline[i] / Math.max(1, sim.demand[i])) }, news: (h, x, lat, lon) => sim.voice?.brief(h, x, '', { lat, lon }), say: (cc, x, tone) => sim.voice?.say(ix.get(cc) ?? -1, x, tone), toast: (text, tone) => sim.emit({ e: 'toast', text, tone }) })
  for (const a of acts) fon.fix(a.id, a.at); acts = []
}
let acts: NativeAction[] = []
/** Presses on notifications of the phone maker, they are taken out of the list for the world. They wait until the new state is read. */
export function takeFon(l: NativeAction[]): NativeAction[] { const own = l.filter(a => a.id.startsWith('fon')); acts.push(...own); return own.length ? l.filter(a => !own.includes(a)) : l }
export function useFon() { if (!fon) return; for (const a of acts) fon.fix(a.id, a.at); acts = [] }
export function fonTick() { if (!fon) return; const n = performance.now(); if (n - tickAt < 90) return; tickAt = n; fon.tick(sim.s.time, 40) }
export function fonTracks(until: number, shift: number): Track[] {
  if (!fon?.s.on) return []; const s = fon.s, h = BY.get(s.hq)!; return fon.ahead(Math.min(until, sim.s.time + 30 * DAY)).filter(c => c.k !== 'ota').map(c => ({ id: c.i, at: c.at + shift, title: `${s.nm}: ${c.nm.startsWith(s.nm) ? c.nm.slice(c.nm.indexOf(':') + 2) : c.nm.toLowerCase()}`, short: s.nm, text: `${c.why}.`, place: c.cc.length === 1 ? nameOf(c.cc[0]) : `Стран: ${c.cc.length}`, people: c.people, devices: c.devices, servers: 0, phones: 1, duty: c.duty, dutyBy: c.duty, byMs: c.stages.reduce((a, x) => a + x.ms, 0), bk: 0, stages: c.stages, start: c.start ? c.start + shift : 0, by: 0, mine: !!c.mine, lat: h.lat, lon: h.lon, line: [], sites: '', fav: [] }))
}
export type Cut = 'region' | 'country' | 'model' | 'version'
const total = (l: Land) => { let n = 0; for (const m in l.fleet) for (const v in l.fleet[m]) n += l.fleet[m][v]; return n }
const label = (k: string) => k[0] === 'r' ? RG[k.slice(1) as Rg] : k[0] === 'c' ? nameOf(k.slice(1)) : k[0] === 'm' ? fon.model(+k.slice(1))?.nm ?? 'Старая модель' : (u => (u ? fon.full(u) : 'Старая версия'))(fon.upd(+k.slice(1)))
const updOut = (u: Upd) => { const want = fon.target(u), have = fon.have(u), t = fon.s.t; let ps = 0; for (const l of fon.s.lands) ps += fon.rate.get(l.cc + ':' + u.i) ?? 0; const R = Object.values(u.roll); return { i: u.i, nm: u.nm, ver: verName(u), k: u.k, from: u.from, at: u.at, test: u.test, adds: u.adds, fixes: u.fixes, mb: u.mb, mods: u.mods, out: u.out, stage: u.stage, next: u.next, guard: u.guard, off: u.off ?? 0, push: u.push ?? 0, only: u.only ?? 0, state: u.at > t ? 'build' as const : u.off ? 'off' as const : !u.out ? 'ready' as const : R.some(r => r.p > 0 && !r.hold) ? 'live' as const : 'hold' as const, want, have, ps, bugs: u.bugs.filter(b => b.seen).map(b => ({ k: b.k, n: BUGS[b.k].n, sh: b.sh, by: b.by ?? 0, on: Object.values(phonesOn(u.i)).reduce((a, x) => a + x, 0) * b.sh })), lands: R.filter(r => r.p > 0).length } }
const phonesOn = (v: number) => { const o: Record<string, number> = {}; for (const l of fon.s.lands) for (const m in l.fleet) if (l.fleet[m][v]) o[l.cc] = (o[l.cc] ?? 0) + l.fleet[m][v]; return o }

export const fonApi = {
  fonInfo() {
    const s = fon.s, n = fon.now, t = s.t; return { on: s.on, ready: !s.on || sim.s.time - t < 10 * MIN, part: fon.progress(sim.s.time), t, nm: s.nm, col: s.col, sign: s.sign, os: s.os, hq: s.hq, at: s.at, now: n, real: s.real, auth: s.auth, auto: s.auto, svc: s.svc, agents: s.agents, fixq: s.fixq, reps: s.reps, calls: s.calls, inc: s.inc, out: s.out, capex: s.capex, gone: s.gone, lands: s.lands.filter(l => !l.shut).length, sold: s.mods.reduce((a, m) => a + m.sold, 0) - (s.sold0 ?? 0), dist: s.dist, paint: s.paint,
      crises: s.crises.map(c => ({ ...c, end: c.start ? fon.endOf(c) : 0 })), past: s.past.slice(-15).reverse(), ev: s.ev.slice(-70).reverse(), upds: s.on ? s.upds.filter(u => u.k !== 'base').slice(-10).reverse().map(updOut) : [], mods: s.mods.map(m => ({ i: m.i, nm: m.nm, at: m.at, from: m.from, end: m.end ?? 0, col: m.col, sp: m.sp, pr: m.pr, sold: m.sold })), hour: [...s.lands].reduce((a, l) => a + l.day, 0) / 24 }
  },
  fonCreate(o: Parameters<Fon['create']>[0]) { Object.assign(fon.s, newFon(fon.s.rng, sim.s.time)); fon.create(o); const h = BY.get(o.hq)!; sim.voice?.brief(`Новый производитель: ${fon.s.nm}`, `${fon.s.nm} с системой ${fon.s.os} выпускает телефоны, ${h.name}.`, '', { lat: h.lat, lon: h.lon }) },
  fonClose() { sim.s.fon = newFon(fon.s.rng, sim.s.time); attachFon(sim) },
  fonSet(p: Partial<{ nm: string; col: string; sign: number; os: string; real: boolean; auth: boolean; auto: boolean; svc: number; agents: number }>) { const { nm, os, ...q } = p; Object.assign(fon.s, q); if (nm?.trim()) fon.s.nm = nm.trim(); if (os?.trim()) fon.s.os = os.trim() },
  fonCountries() { return LIST.filter(c => yearSales(c.cc) > 0).map(c => ({ cc: c.cc, name: c.name, r: rgOf(c.cc), year: yearSales(c.cc), on: !!fon.land(c.cc) && !fon.land(c.cc)!.shut, top: brandsIn(c.cc).list.filter(x => x[0] !== 'Другие').slice(0, 3).map(x => x[0]) })).sort((a, b) => b.year - a.year) },
  // ---- the map
  /** One number for every country, for the colours of the map. */
  fonMap(k: 'fleet' | 'upd' | 'share' | 'stars' | 'compl' | 'on', u = 0) {
    const U = u ? fon.upd(u) : fon.s.upds.filter(x => x.out && !x.off).at(-1), o: Record<string, [n: number, v: number]> = {}
    for (const l of fon.s.lands) { const n = total(l), c = BY.get(l.cc)!; let v = 0; if (k === 'fleet') v = n / Math.max(1, c.pop) * 1000; else if (k === 'on') { const loc = sim.s.time + (c.tz[0]?.[0] ?? 0) * HOUR; v = activity((loc % DAY) / HOUR, (Math.floor(loc / DAY) + 4) % 7) * 0.5 * (1 - (sim.offline[sim.w.data.countries.indexOf(c)] ?? 0) / Math.max(1, sim.demand[sim.w.data.countries.indexOf(c)] ?? 1)) } else if (k === 'upd') v = U ? fon.have(U, l.cc) / Math.max(1e-9, fon.target(U, l.cc)) : 0; else if (k === 'share') v = fon.demand(l).share; else if (k === 'stars') v = l.stars; else v = n ? (l.compl / n) * 1000 : 0; o[l.cc] = [n, v] }
    const pulse: [string, number][] = fon.s.lands.map(l => { let r = l.day / 86400; for (const [key, x] of fon.rate) if (key.startsWith(l.cc + ':')) r += x; return [l.cc, r] }); return { o, ver: U ? fon.full(U) : '', pulse }
  },
  fonLand(cc: string) {
    const l = fon.land(cc), c = BY.get(cc)!, M = fon.market(cc), n = l ? total(l) : 0, t = fon.s.t, vers: Record<string, number> = {}, mods: Record<string, number> = {}; if (l) for (const m in l.fleet) for (const v in l.fleet[m]) { vers[v] = (vers[v] ?? 0) + l.fleet[m][v]; mods[m] = (mods[m] ?? 0) + l.fleet[m][v] }
    const d = l ? fon.demand(l) : null; return { cc, name: c.name, r: rgOf(cc), year: yearSales(cc), usual: usual(cc), have: !!l && !l.shut, n, day: l?.day ?? 0, stars: l?.stars ?? 0, parts: l?.parts ?? null, aw: l?.aw ?? 0, rep: l?.rep ?? 0, compl: l?.compl ?? 0, ads: l?.ads ?? 1, shops: l?.shops ?? false, ops: l?.ops ?? false, k: l?.k ?? 1, promo: l?.promo ?? null, gain: l?.gain ?? 0, lost: l?.lost ?? 0, bat: l ? fon.battery(l) : 0, market: M, t,
      vers: Object.entries(vers).map(([v, n]) => ({ i: +v, nm: label('v' + v), n })).sort((a, b) => b.i - a.i), mods: Object.entries(mods).map(([m, n]) => ({ i: +m, nm: label('m' + m), n, day: d?.by.find(x => x[0].i === +m)?.[1] ?? 0 })).sort((a, b) => b.n - a.n) }
  },
  fonLandSet(ccs: string[], p: Partial<{ ads: Land['ads']; shops: boolean; ops: boolean; k: number; promo: number /* discount, 0 = stop */ }>) { const { promo, ...q } = p; for (const cc of ccs) { const l = fon.land(cc); if (!l) continue; Object.assign(l, q); if (promo !== undefined) l.promo = promo ? { off: promo, till: fon.s.t + 14 * DAY } : null } const w = fon.where(ccs); if (promo !== undefined) fon.log('ad', promo ? `Скидка ${Math.round(promo * 100)}% на две недели, ${w}` : `Скидка закончилась, ${w}`); if (p.ads !== undefined) fon.log('ad', `Реклама: ${['нет', 'обычная', 'много', 'везде'][p.ads]}, ${w}`); if (p.k !== undefined) fon.log('price', `Цены ${p.k === 1 ? 'обычные' : `${p.k > 1 ? 'выше' : 'ниже'} на ${Math.round(Math.abs(p.k - 1) * 100)}%`}, ${w}`); if (p.shops) fon.log('ad', `Открыты фирменные магазины, ${w}`) },
  fonSell(ccs: string[], on: boolean) { fon.sell(ccs, on) },
  fonRegions() { return (Object.keys(RG) as Rg[]).map(r => { const ls = fon.s.lands.filter(l => rgOf(l.cc) === r), n = ls.reduce((a, l) => a + total(l), 0); return { r, nm: RG[r], all: countriesIn(r).length, ccs: ls.map(l => l.cc), sell: ls.filter(l => !l.shut).length, n, day: ls.reduce((a, l) => a + l.day, 0), stars: n ? ls.reduce((a, l) => a + l.stars * total(l), 0) / n : 0, list: ls.map(l => ({ cc: l.cc, nm: nameOf(l.cc), n: total(l), day: l.day, stars: l.stars })).sort((a, b) => b.n - a.n) } }) },
  // ---- models
  fonModel(i: number) {
    const m = fon.model(i); if (!m) return null; const g = fon.guess(m), c = costOf(m.sp); let n = 0; const where: Record<string, number> = {}, vers: Record<string, number> = {}; for (const l of fon.s.lands) for (const v in l.fleet[m.i]) { const x = l.fleet[m.i][v]; n += x; where[rgOf(l.cc)] = (where[rgOf(l.cc)] ?? 0) + x; vers[v] = (vers[v] ?? 0) + x }
    return { ...m, hw: m.hw?.seen ? { n: HW[m.hw.k].n, sh: m.hw.sh, fix: m.hw.fix ?? 0 } : null, n, cost: c, worth: Math.round(worthOf(m.sp)), hours: hoursOf(m.sp), day: g.day, share: g.share, profit: g.day * (m.pr * 0.79 - c - 6), t: fon.s.t, sup: m.at + m.sp.sup * 365 * DAY, where: Object.entries(where).map(([r, v]) => ({ nm: RG[r as Rg], v })).sort((a, b) => b.v - a.v), vers: Object.entries(vers).map(([v, x]) => ({ i: +v, nm: label('v' + v), v: x })).sort((a, b) => b.i - a.i), rev: fon.s.rev.filter(r => r.m === i).slice(-6).reverse() }
  },
  /** What a new phone with this price would bring. */
  fonGuess(sp: Spec, pr: number, i = 0) { const old = i ? fon.model(i) : undefined, c = costOf(sp), was = old ? fon.guess(old).day : 0, m = { i: -1, nm: '', sp, col: [0], pr, from: 0, at: 0, base: 0, sold: 0, back: 0, stock: 1e9, fab: 0, auto: true, wait: 0, got: 1 } as Model; let g; if (old) { const p = old.pr; old.pr = pr; g = fon.guess(old); old.pr = p } else g = fon.guess(m); return { cost: c, worth: Math.round(worthOf(sp)), hours: hoursOf(sp), day: g.day, was, cc: g.cc, profit: g.day * 30 * (pr * 0.79 - c - 6), prep: fon.prep(sp) } },
  fonAddModel(nm: string, sp: Spec, col: number[], pr: number) { return fon.addModel(nm, sp, col, pr).i },
  fonSetModel(i: number, p: Parameters<Fon['setModel']>[1]) { fon.setModel(i, p) },
  fonEnd(i: number, on: boolean) { fon.endModel(i, on) },
  // ---- firmware
  fonUpd(i: number) {
    const u = fon.upd(i); if (!u) return null; const s = fon.s, L = s.lands, regs = (Object.keys(RG) as Rg[]).map(r => { const list = L.filter(l => rgOf(l.cc) === r).map(l => { const want = fon.target(u, l.cc), R = u.roll[l.cc]; return { cc: l.cc, nm: nameOf(l.cc), want, have: fon.have(u, l.cc), p: R?.p ?? 0, hold: !!R?.hold, ps: fon.rate.get(l.cc + ':' + u.i) ?? 0 } }).filter(x => x.want > 0.5).sort((a, b) => b.want - a.want), want = list.reduce((a, x) => a + x.want, 0); return { r, nm: RG[r], want, have: list.reduce((a, x) => a + x.have, 0), p: want ? list.reduce((a, x) => a + x.p * x.want, 0) / want : 0, hold: list.length > 0 && list.every(x => x.hold || !x.p) && list.some(x => x.hold), ps: list.reduce((a, x) => a + x.ps, 0), list } }).filter(x => x.want > 0)
    // why the others do not have it yet: parts of the same whole
    const x = updOut(u); let wait = 0, off = 0, open = 0; for (const g of regs) for (const l of g.list) { const n = l.want - l.have, q = Math.min(n, Math.max(0, l.hold ? n : l.want * (1 - l.p))), i = sim.w.data.countries.findIndex(c => c.cc === l.cc), dead = Math.min(1, sim.offline[i] / Math.max(1, sim.demand[i])); wait += q; off += (n - q) * Math.min(1, dead + 0.045); open += (n - q) * (1 - Math.min(1, dead + 0.045)) }
    const small = u.mods.reduce((a, m) => a + (fon.model(m)?.sp.mem ?? 256 <= 128 ? 1 : 0), 0) / Math.max(1, u.mods.length), load = Math.min(open, x.ps * 900), rest = open - load, full = Math.min(0.3, (u.mb / 1900) * 0.12 * (0.5 + small)), old = [...s.mods].filter(m => !u.mods.includes(m.i)).reduce((a, m) => a + L.reduce((b, l) => b + Object.values(l.fleet[m.i] ?? {}).reduce((c, v) => c + v, 0), 0), 0)
    const next = s.upds.filter(q => q.i !== i && q.out && !q.off && q.i > i && !q.only).at(-1)
    return { ...x, t: s.t, regs, why: [['Ждут своей очереди', wait], ['Скачивают и ставят сейчас', load], ['Обновятся ночью на зарядке', rest * 0.58], ['Отложили на потом', rest * (0.42 - full)], ['Не хватает места', rest * full], ['Выключены или без интернета', off]] as [string, number][], unsup: old, curve: s.curve[i] ?? [], other: s.upds.filter(q => q.i < i && s.curve[q.i]?.length > 2).slice(-1).map(q => ({ nm: fon.full(q), at: q.out, p: s.curve[q.i] })), full: fon.full(u), models: u.mods.map(m => ({ i: m, nm: label('m' + m), want: L.reduce((a, l) => a + Object.values(l.fleet[m] ?? {}).reduce((c, v) => c + v, 0), 0), have: L.reduce((a, l) => a + Object.entries(l.fleet[m] ?? {}).reduce((c, [v, z]) => c + (+v >= i ? z : 0), 0), 0) })), newer: next ? fon.full(next) : '', backTo: (q => (q ? fon.full(q) : ''))(s.upds.filter(q => q.i < i && !q.off && (q.out || q.k === 'base')).at(-1)), crash: 0.7 + u.bugs.filter(b => b.seen || (b.w > 0 && b.when - s.t < 4 * HOUR)).reduce((a, b) => a + b.sh * BUGS[b.k].sev ** 2 * 6, 0) }
  },
  fonBuild(k: 'os' | 'feat' | 'sec' | 'fix', adds: string[], test: number) { return { ms: fon.buildMs(k, adds.length, test), ver: fon.nextVer(k).filter((x, i) => i < 2 || x).join('.'), mb: { os: 1800, feat: 420, sec: 160, fix: 90 }[k] + ADDS.filter(a => adds.includes(a.id)).reduce((a, x) => a + x.mb, 0), known: fon.known().map(b => BUGS[b].n), have: [...new Set(fon.s.upds.flatMap(u => u.adds))] } },
  fonOrder(o: Parameters<Fon['order']>[0]) { return fon.order(o).i },
  fonRoll(i: number, ccs: string[], p?: number, hold?: boolean) { fon.roll(i, ccs, p, hold) },
  fonSteps(i: number, ccs: string[], on: boolean) { fon.steps(i, ccs, on) },
  fonGuard(i: number, on: boolean) { const u = fon.upd(i); if (u) u.guard = on },
  fonPull(i: number) { fon.withdraw(i) }, fonBack(i: number) { return fon.back(i)?.i ?? 0 }, fonPush(i: number) { fon.push(i) },
  // ---- settings on the phones
  /** The value in the chosen countries (-1 when they differ), and how many phones already took it. */
  fonCfg(ccs: string[]) { const t = fon.s.t, L = fon.s.lands.filter(l => !ccs.length || ccs.includes(l.cc)); return FEATS.map(f => { const vs = new Set(L.map(l => l.cfg[f.id]?.v ?? f.d)); let n = 0, ok = 0; const by = f.o.map(() => 0); for (const l of L) { const k = total(l), c = l.cfg[f.id]; n += k; if (!c) { ok += k; by[f.d] += k } else { const p = spread(c, t); ok += k * p; by[c.v] += k * p; by[c.was] += k * (1 - p) } } return { id: f.id, v: vs.size === 1 ? [...vs][0] : -1, part: n ? ok / n : 1, by, n } }) },
  fonConfig(id: string, ccs: string[], v: number) { fon.config(id, ccs.length ? ccs : fon.s.lands.map(l => l.cc), v) },
  // ---- people
  fonReviews(st = 0, m = 0) { return fon.s.rev.filter(r => (!st || (st === 1 ? r.st <= 2 : st === 3 ? r.st === 3 : r.st >= 4)) && (!m || r.m === m)).slice(-40).reverse().map(r => ({ ...r, land: nameOf(r.cc), model: label('m' + r.m), ver: r.u ? label('v' + r.u) : '' })) },
  fonAnswer(i: number, id: string) { fon.answer(i, id) },
  /** Marks by reasons, over all countries; what people complain about. */
  fonOpinion() { const P: Record<Part, number> = { price: 0, bat: 0, cam: 0, fast: 0, upd: 0, rel: 0, soft: 0 }; let N = 0; for (const l of fon.s.lands) { const n = total(l); N += n; for (const k in P) P[k as Part] += l.parts[k as Part] * n } for (const k in P) P[k as Part] /= Math.max(1e-9, N); const w = (Object.keys(P) as Part[]).map(k => [k, Math.max(0.02, 1.02 - P[k]) ** 2] as [Part, number]), W = w.reduce((a, x) => a + x[1], 0); return { parts: P, compl: w.map(([k, v]) => ({ k, v: (fon.now.compl * v) / W })).sort((a, b) => b.v - a.v), all: fon.now.compl } },
  fonFix(id = '') { let n = 0; for (const c of [...fon.s.crises]) if ((!id || c.i === id) && fon.fix(c.i)) n++; return n },
  // ---- statistics
  fonSeries(key: Key, span: number, end = 0, cut = '') {
    const s = fon.s, to = end || s.t, from = span ? Math.max(s.at, to - span) : s.at, k = KEYS.indexOf(key), use = to - from <= 25 * HOUR && from >= (s.h5[0]?.t ?? 0) - 6 * MIN ? s.h5 : to - from <= 40 * DAY || s.hd.length < 4 ? s.h1 : s.hd, inside = (t: number) => t >= from && t <= to, marks = s.ev.filter(e => inside(e.t) && e.k !== 'rival' && e.k !== 'info' && e.k !== 'cfg').map(e => ({ t: e.t, x: e.x, k: e.k })), base = { from, to, since: s.at, marks: marks.slice(-24) }
    if (cut) return { ...base, p: [...s.cut.filter(q => inside(q.t)).map(q => ({ t: q.t, v: q.v[cut] ?? 0 })), ...(end ? [] : [{ t: s.t, v: fon.slices()[cut] ?? 0 }])] }
    const p = use.filter(q => inside(q.t)).map(q => ({ t: q.t, v: q.v[k] ?? 0 })); if (!end) p.push({ t: s.t, v: fon.vector()[k] }); return { ...base, p }
  },
  /** Growth of a counter in every part of the period. */
  fonBars(key: 'sold' | 'gone' | 'inc' | 'out', span: number, n = 24) { const s = fonApi.fonSeries(key, span), w = (s.to - s.from) / n, at = (t: number) => { let a = s.p[0]; for (const q of s.p) { if (q.t > t) return a && q.t > a.t ? a.v + ((q.v - a.v) * Math.max(0, t - a.t)) / (q.t - a.t) : q.v; a = q } return a?.v ?? 0 }; return { ...s, p: Array.from({ length: n }, (_, i) => ({ t: s.from + w * (i + 0.5), v: Math.max(0, at(s.from + w * (i + 1)) - at(s.from + w * i)) })) } },
  fonCut(by: Cut) { const c = fon.slices(), p = { region: 'r', country: 'c', model: 'm', version: 'v' }[by], list = Object.keys(c).filter(k => k[0] === p).map(k => ({ id: k, nm: label(k), n: c[k] })).filter(x => x.n >= 0.5); list.sort((a, b) => by === 'version' ? +b.id.slice(1) - +a.id.slice(1) : b.n - a.n); return { all: fon.now.fleet, list } },
  fonMarket(cc: string) { return { ...fon.market(cc), at: DATA_AT, t: fon.s.t, hot: fon.s.rivals.filter(r => r.hot > fon.s.t).map(r => r.nm), bad: fon.s.rivals.filter(r => r.bad > fon.s.t).map(r => r.nm) } },
  /** Phones that are switched on in every hour of the day, all time zones together. */
  fonDay() { const L = fon.s.lands.map(l => ({ n: total(l), tz: BY.get(l.cc)!.tz[0]?.[0] ?? 0 })), t0 = Math.floor(fon.s.t / HOUR) * HOUR - 23 * HOUR; return Array.from({ length: 25 }, (_, i) => { const t = Math.min(fon.s.t, t0 + i * HOUR); let on = 0, use = 0; for (const l of L) { const loc = t + l.tz * HOUR, a = activity((loc % DAY) / HOUR, (Math.floor(loc / DAY) + 4) % 7); on += l.n * (0.955 - 0.05 * (1 - a)); use += l.n * a * 0.5 } return { t, on, use } }) },
  fonTypes() { return PRESET },
}
