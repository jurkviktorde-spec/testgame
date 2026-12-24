import { describe, expect, it } from 'vitest'
import { DAY, Fon, HOUR, MIN, newFon, type Outside } from '../src/fon/engine'
import { FEATS, PRESET } from '../src/fon/data'
import { shiftFon } from '../src/fon/shift'

const T0 = Date.UTC(2026, 11, 24, 12)
const out = (log: string[] = []): Outside => ({ now: () => 0, net: () => 1, news: h => log.push('N ' + h), say: () => {}, toast: x => log.push('T ' + x) }) as Outside
const made = (ready = true, seed = 7, log?: string[]) => { const f = new Fon(newFon(seed, T0), out(log)); f.create({ nm: 'Комета', col: '#57d3c3', sign: 1, os: 'Орбита', hq: 'DE', ready }); return f }
const run = (f: Fon, ms: number, step = 20 * MIN) => { const end = f.s.t + ms; while (f.s.t < end) f.step(Math.min(end, f.s.t + step)) }
const sum = (f: Fon, p: string) => Object.entries(f.slices()).filter(([k]) => k[0] === p).reduce((a, [, v]) => a + v, 0)
const every = (f: Fon) => f.s.lands.map(l => l.cc), next = (f: Fon) => f.s.upds.at(-1)!
const clean = (f: Fon) => { const u = next(f); u.bugs = []; return u }
const on = (f: Fon, v: number) => f.s.lands.reduce((a, l) => a + Object.values(l.fleet).reduce((b, x) => b + (x[v] ?? 0), 0), 0)

describe('phone maker', () => {
  it('a known brand starts with millions of phones and an honest market share', () => {
    const f = made(), n = f.now; expect(n.fleet).toBeGreaterThan(5e7); expect(n.on).toBeLessThan(n.fleet); expect(n.use).toBeLessThan(n.on); expect(n.share).toBeGreaterThan(0.01); expect(n.share).toBeLessThan(0.08); expect(n.stars).toBeGreaterThan(3.4); expect(n.stars).toBeLessThan(4.5)
    const m = f.market('DE'); expect(m.own + m.list.reduce((a, x) => a + x.v, 0)).toBeCloseTo(100, 0)
  })
  it('from scratch the first buyers come within minutes and the fleet grows', () => {
    const f = made(false); expect(f.now.fleet).toBeLessThan(1); run(f, HOUR, 5 * MIN); const a = f.now.fleet; expect(a).toBeGreaterThan(5); run(f, 3 * DAY); expect(f.now.fleet).toBeGreaterThan(a * 20); expect(f.s.lands.length).toBe(1)
  })
  it('regions, countries, models and firmware add up to all phones', () => {
    const f = made(); f.roll(clean(f).i, every(f), 1); f.catchUp(T0 + 9 * DAY); for (const k of 'rcmv') expect(Math.abs(sum(f, k) / f.now.fleet - 1)).toBeLessThan(1e-9)
  })
  it('one percent is one percent, only in the chosen region, and the rest wait', () => {
    const f = made(), u = clean(f), eu = f.regions().find(x => x.r === f.regions()[0].r)!.cc; f.roll(u.i, eu, 0.01); run(f, 5 * DAY)
    let e = 0, all = 0, other = 0; for (const l of f.s.lands) { if (eu.includes(l.cc)) { e += f.have(u, l.cc); all += f.target(u, l.cc) } else other += f.have(u, l.cc) } expect(e / all).toBeGreaterThan(0.005); expect(e / all).toBeLessThan(0.0101); expect(other).toBeLessThan(1)
  })
  it('a full release goes like in life: most phones within days, the last ones wait; a pause stops it', () => {
    const f = made(), u = clean(f); f.roll(u.i, every(f), 1); const p = () => f.have(u) / f.target(u); run(f, 6 * HOUR); const a = p(); expect(a).toBeGreaterThan(0.1); expect(a).toBeLessThan(0.55)
    f.roll(u.i, every(f), undefined, true); const h = f.have(u); run(f, 6 * HOUR); expect(f.have(u)).toBeLessThanOrEqual(h * 1.001); f.roll(u.i, every(f), undefined, false); run(f, 3 * DAY); expect(p()).toBeGreaterThan(0.75); expect(p()).toBeLessThan(0.99); expect(f.now.fresh).toBeGreaterThan(0.4)
  })
  it('the careful release climbs 1, 5, 20, 50, 100% by itself', () => { const f = made(), u = clean(f), seen = new Set<number>(); f.steps(u.i, every(f), true); for (let i = 0; i < 24 * 9; i++) { seen.add(u.roll.DE.p); run(f, HOUR, HOUR) } expect([...seen]).toEqual([0.01, 0.05, 0.2, 0.5, 1]) })
  it('a mistake is noticed, the guard stops the release, the repair reaches everybody', () => {
    const log: string[] = [], f = made(true, 7, log), u = next(f); u.bugs = [{ k: 'drain', sh: 0.3, w: 0, when: 9e15, at: T0 }]; f.steps(u.i, every(f), true); let t = 0; while (!f.s.crises.some(c => c.k === 'bug') && t++ < 24 * 72) run(f, 10 * MIN, 10 * MIN)
    const c = f.s.crises.find(c => c.k === 'bug')!; expect(c).toBeTruthy(); expect(c.devices).toBeGreaterThan(1); expect(Object.values(u.roll).every(r => r.hold)).toBe(true); const h = on(f, u.i); run(f, 20 * MIN); expect(on(f, u.i)).toBeLessThanOrEqual(h * 1.001)
    expect(f.fix(c.i)).toBe(true); expect(f.fix(c.i)).toBe(false); const end = f.endOf(c); expect(end - f.s.t).toBeGreaterThan(30 * MIN); run(f, end - f.s.t + 5 * DAY); const n = next(f); expect(n.k).toBe('fix'); expect(n.fixes).toContain('drain'); expect(n.bugs.some(b => b.k === 'drain')).toBe(false); const left = on(f, u.i); expect(left).toBeLessThan(h * 0.25); expect(n.stage).toBeGreaterThanOrEqual(-1); expect(Math.max(...Object.values(n.roll).map(r => r.p))).toBeGreaterThan(0.05); expect(f.s.crises.some(x => x.i === c.i)).toBe(false); expect(log.some(x => x.startsWith('N '))).toBe(true)
  })
  it('a bad firmware lowers the marks and raises complaints; withdrawal stops it, a return brings the old one back', () => {
    const a = made(), b = made(), ua = clean(a), ub = clean(b); ub.bugs = [{ k: 'drain', sh: 0.9, w: 0, when: T0 + 900 * DAY, at: T0, seen: 1 }]; for (const [f, u] of [[a, ua], [b, ub]] as const) { f.roll(u.i, every(f), 1); run(f, 4 * DAY) } expect(b.now.stars).toBeLessThan(a.now.stars - 0.1); expect(b.now.compl).toBeGreaterThan(a.now.compl * 1.2); expect(b.now.bat).toBeLessThan(a.now.bat); expect(b.now.crash).toBeGreaterThan(a.now.crash)
    b.withdraw(ub.i); const h = on(b, ub.i); run(b, DAY); expect(on(b, ub.i)).toBeLessThanOrEqual(h * 1.001)
    const f = made(), u = clean(f); f.roll(u.i, every(f), 1); run(f, DAY); const had = f.have(u), r = f.back(u.i)!; expect(r).toBeTruthy(); run(f, 6 * DAY); expect(f.have(r)).toBeGreaterThan(had * 0.6)
  })
  it('price, advertising and new countries change sales', () => {
    const day = (go: (f: Fon) => void) => { const f = made(); go(f); run(f, 12 * DAY, HOUR); return f.now.day }, base = day(() => {}); expect(day(f => f.s.mods.forEach(m => f.setModel(m.i, { pr: m.pr * 1.4 })))).toBeLessThan(base * 0.8); expect(day(f => f.s.mods.forEach(m => f.setModel(m.i, { pr: m.pr * 0.8 })))).toBeGreaterThan(base * 1.15); expect(day(f => f.s.lands.forEach(l => (l.ads = 3)))).toBeGreaterThan(base * 1.1)
    const f = made(false), a = f.s.lands.length; f.sell(['FR', 'PL'], true); expect(f.s.lands.length).toBe(a + 2); run(f, 2 * DAY); expect(f.land('PL')!.gain).toBeGreaterThan(1); f.sell(['PL'], false); const g = f.land('PL')!.gain; run(f, DAY); expect(f.land('PL')!.gain).toBe(g)
  })
  it('a new phone and a new firmware take time to make', () => {
    const f = made(), m = f.addModel('Комета 6', structuredClone(PRESET.mid.sp), [0]); expect(m.at - f.s.t).toBeGreaterThan(HOUR); const u = f.order({ k: 'feat', adds: ['bat'], mods: [m.i], test: 1 }); f.roll(u.i, every(f), 1); expect(u.out).toBe(0); run(f, m.at - f.s.t + DAY); expect(m.sold).toBeGreaterThan(100); f.roll(u.i, every(f), 1); expect(u.out).toBeGreaterThan(0)
    f.s.real = true; expect(f.prep(PRESET.top.sp)).toBeGreaterThan(200 * DAY); expect(f.buildMs('os', 3, 24)).toBeGreaterThan(5 * DAY)
  })
  it('every setting works by region, spreads over hours and changes something', () => {
    const f = made(), eu = f.regions()[0].cc; for (const x of FEATS) { const l = f.land(eu[0])!; const v = x.o.findIndex((_, i) => i !== x.d); f.config(x.id, eu, v); expect(l.cfg[x.id].v).toBe(v); expect(f.s.lands.find(q => !eu.includes(q.cc))!.cfg[x.id]).toBeUndefined(); expect(JSON.stringify(x.e[v])).not.toBe(JSON.stringify(x.e[x.d])) }
    const g = made(), l = g.land('DE')!, bat = g.battery(l); const saver = FEATS.find(x => x.e.some(e => (e.bat ?? 0) > (x.e[x.d].bat ?? 0) + 0.01))!, k = saver.e.reduce((a, e, i) => ((e.bat ?? 0) > (saver.e[a].bat ?? 0) ? i : a), 0); g.config(saver.id, ['DE'], k); const b0 = g.battery(l); run(g, 2 * DAY); expect(Math.abs(b0 - bat)).toBeLessThan(0.3); expect(g.battery(l)).toBeGreaterThan(bat)
  })
  it('the money is counted and a loss forbids nothing', () => { const f = made(); run(f, 2 * DAY); expect(f.s.inc).toBeGreaterThan(1e6); expect(f.s.out).toBeGreaterThan(1e6); f.s.out = 1e12; f.addModel('X', structuredClone(PRESET.fold.sp), [1]); expect(f.s.mods.at(-1)!.nm).toBe('X') })
  it('reviews come from real phones, an answer is kept', () => { const f = made(); run(f, 6 * HOUR); expect(f.s.rev.length).toBeGreaterThan(3); for (const r of f.s.rev) { expect(r.x).not.toMatch(/[{}]|undefined|NaN/); expect(f.land(r.cc)).toBeTruthy() } const r = f.s.rev.at(-1)!; f.answer(r.i, 'help'); expect(r.ans).toBeTruthy() })
  it('a month away is counted, trouble is solved by the staff, nothing is lost', () => {
    const f = made(true, 3); f.roll(next(f).i, every(f), 1); const t = performance.now(); f.catchUp(T0 + 30 * DAY); console.log('month', Math.round(performance.now() - t), 'ms, state', JSON.stringify(f.s).length); expect(f.s.t).toBe(T0 + 30 * DAY); expect(f.s.past.length).toBeGreaterThan(2); expect(f.now.fleet).toBeGreaterThan(5e7); for (const k of 'rcmv') expect(Math.abs(sum(f, k) / f.now.fleet - 1)).toBeLessThan(1e-9)
    for (const v of f.vector()) expect(Number.isFinite(v)).toBe(true); expect(f.s.ev.every(e => !/undefined|NaN/.test(e.x))).toBe(true)
  })
  it('saving and loading, also with a sleeping mistake, goes on the same way', () => {
    const f = made(); f.roll(next(f).i, every(f), 0.05); run(f, HOUR); const g = new Fon(JSON.parse(JSON.stringify(f.s)), out()); run(f, 3 * HOUR); run(g, 3 * HOUR); expect(g.now.fleet).toBeCloseTo(f.now.fleet, 0); expect(g.s.crises.map(c => c.i)).toEqual(f.s.crises.map(c => c.i))
  })
  it('a moved clock moves everything together', () => { const a = made(), b = made(); shiftFon(b.s, 5 * DAY); a.catchUp(T0 + 4 * DAY); b.catchUp(T0 + 9 * DAY); expect(b.now.fleet / a.now.fleet).toBeCloseTo(1, 3); expect(b.s.t - a.s.t).toBe(5 * DAY) })
  it('trouble is known in advance for notifications', () => { const f = made(), l = f.ahead(T0 + 20 * DAY); expect(l.length).toBeGreaterThan(2); const c = l[0]; f.catchUp(c.at + MIN); expect([...f.s.crises, ...f.s.past].some(x => x.i === c.i)).toBe(true) })
})
