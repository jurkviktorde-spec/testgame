import { beforeAll, describe, expect, it } from 'vitest'
import { DAY, HOUR, Isp, MIN, newIsp, type Outside } from '../src/isp/engine'
import type { Brand, Land } from '../src/isp/types'
import { newGeo } from './isp-helpers'

const geo = newGeo(), T0 = Date.UTC(2026, 11, 28, 9), log: string[] = []
const out: Outside = { now: () => 0, net: () => ({ ok: 1, ms: 30 }), news: (h, x) => log.push(`N ${h} | ${x}`), say: (_c, x) => log.push('S ' + x), toast: x => log.push('T ' + x) }
const make = (seed = 5) => new Isp(newIsp(seed, T0), geo, out)
const now = (g: Isp, l: Land) => g.liveOf(l).now
const run = (g: Isp, ms: number, step: number) => { const end = g.s.t + ms; while (g.s.t < end) g.step(Math.min(end, g.s.t + step)) }
const POTS: [number, number] = [52.4, 13.05], ring = (a: number, o: number, r: number) => [a - r, o - r * 1.6, a - r, o + r * 1.6, a + r, o + r * 1.6, a + r, o - r * 1.6]
async function town(g: Isp, mob = true, home = true): Promise<[Brand, Land]> { const b = g.create({ nm: 'Тест', col: '#fff', sign: 0, mob, home, cc: 'DE' }), l = b.lands[0]; if (mob) { const p = await g.plan(l, { poly: ring(...POTS, 0.06), max: 60 }); await g.build(l, p.st, true) } if (home) await g.addZone(l, ring(...POTS, 0.05), 'f', '', true); return [b, l] }
beforeAll(async () => { await geo.around(...POTS, 60) })
describe('provider', () => {
  it.each([['mobile', true, false], ['home', false, true], ['both', true, true]] as const)('%s: customers come within minutes and keep growing', async (_n, mob, home) => {
    const g = make(), [b, l] = await town(g, mob, home); run(g, 12 * MIN, 5000); const first = now(g, l).all; run(g, 7 * DAY, 20 * MIN); const n = now(g, l); console.log(b.nm, _n, 'stations', l.st.length, 'after 12 min', first.toFixed(2), 'week', JSON.stringify({ ...n, costs: 0 })); g.catchUp(g.s.t + 60 * DAY); console.log('60 days', JSON.stringify({ ...now(g, l), costs: 0 }), l.stars, l.rep, l.queue, l.compl)
    expect(first).toBeGreaterThan(1); expect(n.all).toBeGreaterThan(first * 10); expect(!!n.mob).toBe(mob); expect(!!n.home).toBe(home)
  })
  it('regions, tariffs and groups add up to the total; the market is never exceeded', async () => {
    const g = make(), [, l] = await town(g); g.catchUp(T0 + 20 * DAY); const n = now(g, l), c = g.slices(l), sum = (k: string) => Object.entries(c).filter(([x]) => x[0] === k).reduce((a, x) => a + x[1], 0); for (const k of 'rtg') expect(Math.abs(sum(k) - n.all)).toBeLessThan(2)
    for (const k of ['m', 'h'] as const) { const s = g.shares('DE', k); expect(s.list.reduce((a, x) => a + x.n, 0)).toBeCloseTo(s.size, -1) }
  })
  it('a higher price drives people away, a lower one attracts them, old customers can keep the old price', async () => {
    const res: Record<string, { all: number; adds: number; churn: number; load: number }> = {}
    for (const [k, f, keep] of [['same', 1, false], ['up', 1.5, false], ['down', 0.6, false], ['kept', 1.5, true]] as const) { const g = make(), [, l] = await town(g, true, false); g.catchUp(T0 + 10 * DAY); if (f !== 1) for (const t of [...l.tar]) g.setTariff(l, { ...t, pr: t.pr * f }, keep); g.step(g.s.t + HOUR); const { adds, churn } = now(g, l); g.catchUp(T0 + 25 * DAY); res[k] = { all: now(g, l).all, adds, churn, load: now(g, l).load } } console.log(res)
    expect(res.up.churn).toBeGreaterThan(res.same.churn * 2); expect(res.up.adds).toBeLessThan(res.same.adds); expect(res.down.adds).toBeGreaterThan(res.same.adds * 1.3); expect(res.down.all).toBeGreaterThan(res.same.all); expect(res.up.all).toBeLessThan(res.same.all); expect(res.kept.all).toBeGreaterThan(res.up.all); expect(res.down.load).toBeGreaterThan(res.same.load)
  })
  it('power, frequency and direction change coverage, speed and complaints', async () => {
    const g = make(), [, l] = await town(g, true, false); g.catchUp(T0 + 5 * DAY); const a = now(g, l), c0 = l.compl; for (const s of l.st) g.editStation(l, s.i, { p: 34 }); g.step(g.s.t + 5 * HOUR); const weak = now(g, l); console.log('power', a.cov * 1e5, weak.cov * 1e5, a.speed, weak.speed, c0, l.compl); expect(weak.cov).toBeLessThan(a.cov * 0.9); expect(l.compl).toBeGreaterThan(c0)
    for (const s of l.st) g.editStation(l, s.i, { p: 46, r: [[700, 4, 5]] }); g.step(g.s.t + 5 * HOUR); const low = now(g, l); expect(low.speed).toBeLessThan(a.speed * 0.5)
  })
  it('faults hit people, are repaired after the button, and the plan is known in advance', async () => {
    const g = make(3), [, l] = await town(g); g.catchUp(T0 + 20 * DAY); g.prepare(l, g.s.t + 30 * DAY); expect(l.plan.length).toBeGreaterThan(0); const first = l.plan[0]; g.catchUp(first.at + MIN); expect(l.faults.some(f => f.i === first.i)).toBe(true); expect(g.fix(first.i)).toBe(true); const end = g.endOf(l.faults.find(f => f.i === first.i)!); expect(end - g.s.t).toBeGreaterThan(30 * MIN); g.catchUp(end + MIN); expect(l.faults.some(f => f.i === first.i)).toBe(false); expect(l.past.at(-1)!.nm).toBeTruthy(); expect(l.st.some(s => s.dn === first.i)).toBe(false)
  })
  it('the money is counted honestly and a loss forbids nothing', async () => { const g = make(), [, l] = await town(g); g.catchUp(T0 + 3 * DAY); expect(l.capex).toBeGreaterThan(1e5); expect(l.out).toBeGreaterThan(l.inc); expect(await g.addStation(l, 52.41, 13.06)).toBeTruthy() })
  it('rivals act by themselves', () => { const s = make(); const b = s.create({ nm: 'A', col: '', sign: 0, mob: true, home: true, cc: 'DE' }); s.catchUp(T0 + 40 * DAY); expect(b.lands[0].ev.filter(e => e.k === 'rival').length).toBeGreaterThan(5); console.log(b.lands[0].ev.slice(-8).map(e => e.x), s.market('DE').mob.map(r => [r.nm, r.s.toFixed(1), r.p.toFixed(2)])) })
  it('building takes the time from the rules', async () => { const g = make(), b = g.create({ nm: 'A', col: '', sign: 0, mob: true, home: false, cc: 'DE' }), l = b.lands[0], roof = (await g.addStation(l, 52.4, 13.05, { k: 'roof' }))!, mast = (await g.addStation(l, 52.3, 12.9, { k: 'mast' }))!; expect(roof.at).toBe(g.s.t); expect(mast.at - g.s.t).toBeGreaterThanOrEqual(HOUR); expect(mast.at - g.s.t).toBeLessThanOrEqual(6 * HOUR); g.s.real = true; const slow = (await g.addStation(l, 52.3, 12.8, { k: 'mast' }))!; expect(slow.at - g.s.t).toBeGreaterThan(30 * DAY); expect(await g.addStation(l, 48.85, 2.35)).toBeNull() })
  it('a big network and a month away', async () => {
    const g = make(), b = g.create({ nm: 'A', col: '', sign: 0, mob: true, home: false, cc: 'DE' }), l = b.lands[0]; await geo.need(16900, 10400, 17850, 11500); let t = performance.now(); for (let i = 0; i < 5000; i++) g.put(l, 47.9 + ((i * 0.618034) % 1) * 6, 7.2 + ((i * 0.7548777) % 1) * 6.4, {}, true); g.liveOf(l).cover.flush(g.s.t); const built = performance.now() - t; t = performance.now(); g.step(g.s.t + 1000); g.step(g.s.t + 1000); const tick = (performance.now() - t) / 2; t = performance.now(); g.catchUp(g.s.t + 30 * DAY); console.log('5000: cover', built.toFixed(0), 'tick', tick.toFixed(1), 'month', (performance.now() - t).toFixed(0), JSON.stringify({ ...now(g, l), costs: 0 }), 'state', JSON.stringify(g.s).length); expect(tick).toBeLessThan(250)
  })
})
